'use strict';
// turn-core.test.js — the shared single-turn decisions (phase 3, KI-04).
//
// These pin the rules both drivers used to duplicate inline: own-kan
// availability, the call-candidate window, and call priority. Scoring is only
// involved for ron; the other cases are shape checks.
const test = require('node:test');
const assert = require('node:assert');
const TC = require('../turn-core');
const { RULES } = require('../rules-config');

const CTX = {
  dora: [],
  bakaze: 1,
  jikaze: 1,
  riichi: false,
  doubleRiichi: false,
  ippatsu: false,
  kanFlag: false,
  lastFlag: false,
  tenhou: false,
};

function pl(hand, extra = {}) {
  return {
    hand: [...hand],
    melds: [],
    discards: [],
    riichi: false,
    doubleRiichi: false,
    ippatsu: false,
    tempFuriten: false,
    ...extra,
  };
}

// The seat after `from` has a complete ittsu waiting on 2p. The other seats
// hold unrelated tiles unless a test overrides them.
const RON_HAND = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '1p', '1p', '2p'];
const FILLER = ['1z', '2z', '3z', '4z', '1z', '2z', '3z', '4z', '6s', '7s', '8s', '9s', '9s'];

function players(overrides = {}) {
  const out = [0, 1, 2, 3].map((seat) => pl(FILLER, { seat }));
  for (const [seat, p] of Object.entries(overrides)) out[Number(seat)] = p;
  return out;
}

function call(overrides, extra = {}) {
  return TC.callCandidates({
    from: 0,
    tile: '2p',
    players: players(overrides),
    dead: [],
    scoreCtxFor: () => CTX,
    ...extra,
  });
}

test('beginTurn: first draw window, last draw, and tsumo flags', () => {
  const me = pl(['1m']);

  const open = TC.beginTurn(me, { callsMade: 0, drawsThisKyoku: 1, wallLeft: 69 });
  assert.equal(open.firstDraw, true);
  assert.equal(open.isLastDraw, false);
  assert.deepEqual(open.tsumoFlags, { tsumo: true, kan: false, last: false, tenhou: true });

  const last = TC.beginTurn(me, { callsMade: 0, drawsThisKyoku: 4, wallLeft: 1 });
  assert.equal(last.firstDraw, true);
  assert.equal(last.isLastDraw, true);
  assert.deepEqual(last.tsumoFlags, { tsumo: true, kan: false, last: true, tenhou: true });

  const late = TC.beginTurn(me, { callsMade: 0, drawsThisKyoku: 5, wallLeft: 1 });
  assert.equal(late.firstDraw, false);
  assert.deepEqual(late.tsumoFlags, { tsumo: true, kan: false, last: true, tenhou: false });

  assert.equal(TC.beginTurn(pl([], { discards: ['1m'] }), { drawsThisKyoku: 1 }).firstDraw, false);
  assert.equal(TC.beginTurn(pl([], { melds: [{ type: 'pon' }] }), { drawsThisKyoku: 1 }).firstDraw, false);
  assert.equal(TC.beginTurn(me, { callsMade: 1, drawsThisKyoku: 1 }).firstDraw, false);
});

test('resolveDiscard: first-lap tracking and ippatsu expiry', () => {
  assert.equal(TC.resolveDiscard({ callsMade: 0, discardsCount: 1, suufonDone: false }).firstLap, true);
  assert.equal(TC.resolveDiscard({ callsMade: 1, discardsCount: 1 }).firstLap, false);
  assert.equal(TC.resolveDiscard({ callsMade: 0, discardsCount: 2 }).firstLap, false);
  assert.equal(TC.resolveDiscard({ callsMade: 0, discardsCount: 1, suufonDone: true }).firstLap, false);

  // The declaring discard keeps ippatsu; the declarer's next discard clears it.
  const declaring = TC.resolveDiscard({ ippatsu: true, ippatsuJustDeclared: true });
  assert.equal(declaring.ippatsu, true);
  assert.equal(declaring.ippatsuJustDeclared, false);
  const next = TC.resolveDiscard({ ippatsu: true, ippatsuJustDeclared: false });
  assert.equal(next.ippatsu, false);

  // A call already cleared it; a later discard must not resurrect it.
  const afterCall = TC.resolveDiscard({ ippatsu: false, ippatsuJustDeclared: false });
  assert.equal(afterCall.ippatsu, false);
});

test('kanOptions: ankan from four copies, kakan from a pon plus the fourth', () => {
  const ankan = TC.kanOptions(pl(['1m', '1m', '1m', '1m', '2p']), {});
  assert.equal(ankan.ankanTile, '1m');
  assert.equal(ankan.canKan, true);

  const kakan = TC.kanOptions(
    pl(['1m', '2p'], { melds: [{ type: 'pon', tiles: ['1m', '1m', '1m'], open: true }] }),
    {}
  );
  assert.equal(kakan.ponUp.type, 'pon');
  assert.equal(kakan.kakanTile, '1m');
  assert.equal(kakan.canKan, true);
});

test('kanOptions: the kan budget and the rinshan budget suppress the offer', () => {
  const hand = pl(['1m', '1m', '1m', '1m']);
  assert.equal(TC.kanOptions(hand, { kanCount: RULES.maxKan }).blocked, 'kan-limit');
  assert.equal(TC.kanOptions(hand, { kanCount: RULES.maxKan }).canKan, false);
  assert.equal(TC.kanOptions(hand, { rinshanIdx: RULES.rinshanSlots }).blocked, 'rinshan-exhausted');
  assert.equal(TC.kanOptions(hand, { rinshanIdx: RULES.rinshanSlots }).canKan, false);
  assert.equal(TC.kanOptions(pl(['1z', '2z']), {}).canKan, false);
});

test('callCandidates: ron, pon, daiminkan and shimocha-only chi', () => {
  const out = call({
    1: pl(RON_HAND),
    2: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)]),
    3: pl(['1p', '3p', ...FILLER.slice(0, 11)]),
  });
  const bySeat = new Map(out.map((c) => [c.seat, c]));
  assert.ok(bySeat.get(1).ron, 'seat 1 can ron the ittsu wait');
  assert.equal(bySeat.get(2).pon.length, 3, 'three copies give three pon pairs');
  assert.equal(bySeat.get(2).daiminkan, true);
  assert.equal(bySeat.get(3).chi, null, 'chi is only offered to the shimocha (seat 1)');
  assert.equal(bySeat.get(3).pon, null);
});

test('callCandidates: a riichi seat is offered no open call', () => {
  const out = call({
    1: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)], { riichi: true }),
  });
  const c = out.find((x) => x.seat === 1);
  assert.equal(c.pon, null);
  assert.equal(c.chi, null);
  assert.equal(c.daiminkan, false);
});

test('callCandidates: chi options keep normal 5 and red 0 as separate hand-tile pairs', () => {
  const hand = ['4m', '5m', '0m', '1p', '9p', '1s', '9s', '1z', '2z', '3z', '4z', '5z', '6z'];
  const out = TC.callCandidates({
    from: 0,
    tile: '6m',
    players: players({ 1: pl(hand) }),
    dead: [],
    ron: false,
  });
  const c = out.find((x) => x.seat === 1);
  assert.deepEqual(c.chi, [
    ['4m', '5m'],
    ['4m', '0m'],
  ]);
  assert.equal(c.ron, null);
});

test('callCandidates: canOpen suppresses open calls for the seats it rejects', () => {
  const out = call(
    {
      1: pl(RON_HAND),
      2: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)]),
    },
    { canOpen: () => false }
  );
  assert.ok(out.find((x) => x.seat === 1).ron);
  assert.equal(out.find((x) => x.seat === 2).pon, null);
  assert.equal(out.find((x) => x.seat === 2).daiminkan, false);
});

test('callCandidates: canOpen is per seat, so the CLI can keep human calls open', () => {
  const out = call(
    {
      2: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)]),
      3: pl(['2p', '2p', ...FILLER.slice(0, 11)]),
    },
    { canOpen: (seat) => seat === 2 }
  );
  assert.ok(out.find((x) => x.seat === 2).pon);
  assert.equal(out.find((x) => x.seat === 3).pon, null);
});

test('callCandidates: a ronPredicate can restrict a ron window', () => {
  const out = call({ 1: pl(RON_HAND) }, { ronPredicate: () => false });
  assert.equal(out.find((x) => x.seat === 1).ron, null);
  const allowed = call({ 1: pl(RON_HAND) }, { ronPredicate: () => true });
  assert.ok(allowed.find((x) => x.seat === 1).ron);
});

test('callCandidates: chankan opens ron only', () => {
  const out = call(
    {
      1: pl(RON_HAND),
      2: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)]),
    },
    { chankan: true }
  );
  assert.ok(out.find((x) => x.seat === 1).ron);
  assert.equal(out.find((x) => x.seat === 2).pon, null);
  assert.equal(out.find((x) => x.seat === 2).daiminkan, false);
});

test('callCandidates: the daiminkan needs kan and rinshan budget', () => {
  const hand = call({
    2: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)]),
  });
  assert.equal(hand.find((x) => x.seat === 2).daiminkan, true);
  assert.equal(
    call({ 2: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)]) }, { kanCount: RULES.maxKan }).find((x) => x.seat === 2)
      .daiminkan,
    false
  );
  assert.equal(
    call({ 2: pl(['2p', '2p', '2p', ...FILLER.slice(0, 10)]) }, { rinshanIdx: RULES.rinshanSlots }).find(
      (x) => x.seat === 2
    ).daiminkan,
    false
  );
});

test('arbitrateCalls: ron beats pon and chi regardless of response order', () => {
  const candidates = new Map([
    [1, { seat: 1, ron: { win: true }, pon: null, chi: null }],
    [2, { seat: 2, ron: null, pon: [[], []], chi: null }],
    [3, { seat: 3, ron: null, pon: null, chi: [['1', '2']] }],
  ]);
  const responses = [
    { seat: 3, type: 'Chi', tiles: ['1', '2'] },
    { seat: 2, type: 'Pon' },
    { seat: 1, type: 'Ron' },
  ];
  assert.deepEqual(TC.arbitrateCalls({ from: 0, candidates, responses }), {
    type: 'ron',
    claims: [{ seat: 1 }],
    passers: [],
  });
});

test('arbitrateCalls: the nearest pon claimant wins, not the first response', () => {
  const candidates = new Map([
    [1, { seat: 1, ron: null, pon: [[], []], chi: null }],
    [2, { seat: 2, ron: null, pon: [[], []], chi: null }],
  ]);
  const responses = [
    { seat: 2, type: 'Pon' },
    { seat: 1, type: 'Pon' },
  ];
  assert.equal(TC.arbitrateCalls({ from: 0, candidates, responses }).seat, 1);
});

test('arbitrateCalls: a passed ron is reported as temporary furiten', () => {
  const candidates = new Map([
    [1, { seat: 1, ron: { win: true }, pon: null, chi: null }],
    [2, { seat: 2, ron: null, pon: [[], []], chi: null }],
  ]);
  const responses = [
    { seat: 2, type: 'Pon' },
    { seat: 1, type: 'Pass' },
  ];
  assert.deepEqual(TC.arbitrateCalls({ from: 0, candidates, responses }), {
    type: 'pon',
    seat: 2,
    passers: [1],
  });
});

test('arbitrateCalls: a chi without tiles falls back to the first legal option', () => {
  const candidates = new Map([[1, { seat: 1, ron: null, pon: null, chi: [['1', '3']] }]]);
  assert.deepEqual(TC.arbitrateCalls({ from: 0, candidates, responses: [{ seat: 1, type: 'Chi' }] }), {
    type: 'chi',
    seat: 1,
    tiles: ['1', '3'],
    passers: [],
  });
});

test('arbitrateCalls: chi keeps the claimed red 0m or normal 5m pair instead of folding them', () => {
  const chi = [
    ['4m', '5m'],
    ['4m', '0m'],
  ];
  const candidates = new Map([[1, { seat: 1, ron: null, pon: null, chi }]]);
  const claim = (tiles) => TC.arbitrateCalls({ from: 0, candidates, responses: [{ seat: 1, type: 'Chi', tiles }] });

  assert.deepEqual(claim(['4m', '0m']), { type: 'chi', seat: 1, tiles: ['4m', '0m'], passers: [] });
  assert.deepEqual(claim(['0m', '4m']), {
    type: 'chi',
    seat: 1,
    tiles: ['4m', '0m'],
    passers: [],
  });
  assert.deepEqual(claim(['4m', '5m']), { type: 'chi', seat: 1, tiles: ['4m', '5m'], passers: [] });
  assert.deepEqual(claim(['4m', '5p']), { type: null, passers: [] }, 'an illegal pair is not replaced');
  // Bare ranks are the old CPU representation. Unambiguous ones still map to
  // the single matching physical pair; an ambiguous 4+5 request does not guess.
  assert.deepEqual(claim([4, 5]), { type: null, passers: [] });
  assert.deepEqual(claim(['4', '0']), { type: null, passers: [] });
  const plainOnly = new Map([[1, { seat: 1, ron: null, pon: null, chi: [['4m', '5m']] }]]);
  assert.deepEqual(
    TC.arbitrateCalls({ from: 0, candidates: plainOnly, responses: [{ seat: 1, type: 'Chi', tiles: [4, 5] }] }),
    { type: 'chi', seat: 1, tiles: ['4m', '5m'], passers: [] }
  );
});

test('arbitrateCalls: responses without a matching candidate are ignored', () => {
  const candidates = new Map([[1, { seat: 1, ron: null, pon: [[], []], chi: null }]]);
  assert.deepEqual(TC.arbitrateCalls({ from: 0, candidates, responses: [{ seat: 1, type: 'Ron' }] }), {
    type: null,
    passers: [],
  });
  assert.deepEqual(TC.arbitrateCalls({ from: 0, candidates, responses: [{ seat: 1, type: 'Kan' }] }), {
    type: null,
    passers: [],
  });
});
