'use strict';
// furiten-ron.test.js — regression evidence for the "ron unavailable despite
// yaku" report. Drives the real Table call window and the real headless turn
// loop across closed/open/riichi/red-five/houtei/chankan/double-ron windows and
// the furiten cases that legitimately deny Ron. A legal, non-furiten claim must
// win; the only denial here is one the rules actually require.

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createHeadlessTable } = require('./helpers/headless-table');
const H = require('../../engine/helpers');

// A discarder hand that cannot ron/pon/chi anything relevant; supplies the 0p
// feed for full turn-loop tests without exceeding four copies.
const JUNK0 = ['1z', '1z', '1z', '1z', '2z', '2z', '2z', '9s', '9s', '9s', '9s', '4z', '4z'];
const FEED_RED = ['1m', '1m', '1m', '1s', '1s', '1s', '3p', '3p', '3p', '4p', '4p', '4p', '0p'];
const OPEN_FEED_RED = ['1m', '1m', '1m', '1s', '1s', '1s', '9p', '9p', '9p', '8p', '8p', '8p', '0p'];

// Closed all-simples: 234m 456m 567m 678s + 5p (tanki 5p, tanyao).
const CLOSED_5P_WAIT = ['2m', '3m', '4m', '4m', '5m', '6m', '5m', '6m', '7m', '6s', '7s', '8s', '5p'];
// Open tanyao: chi 567p + pon 333s + 234m 678s + 2p (tanki 2p).
const OPEN_TANYAO_HAND = ['2m', '3m', '4m', '6s', '7s', '8s', '2p'];
const OPEN_TANYAO_MELDS = [
  { tiles: ['5p', '6p', '7p'], open: true, type: 'chi' },
  { tiles: ['3s', '3s', '3s'], open: true, type: 'pon' },
];
// Open red-five tanki: chi 234p + pon 333s + 234m 678s + 5p, ron on red 0p.
const OPEN_RED_HAND = ['2m', '3m', '4m', '6s', '7s', '8s', '5p'];
const OPEN_RED_MELDS = [
  { tiles: ['2p', '3p', '4p'], open: true, type: 'chi' },
  { tiles: ['3s', '3s', '3s'], open: true, type: 'pon' },
];
// Open, complete on 3z/4z, no yaku unless houtei/chankan supplies one.
const OPEN_NO_YAKU_HAND = ['2m', '3m', '4m', '3z', '3z', '4z', '4z'];
const OPEN_NO_YAKU_MELDS = [
  { tiles: ['2p', '3p', '4p'], open: true, type: 'chi' },
  { tiles: ['6s', '7s', '8s'], open: true, type: 'chi' },
];

async function directWindow({
  hand,
  melds = [],
  win,
  flags = {},
  riichi = false,
  doubleRiichi = false,
  discards = [],
  seed = 100,
  seats = null,
}) {
  const hands = seats ? { 0: JUNK0, ...seats } : { 0: JUNK0, 1: hand };
  const h = createHeadlessTable({
    seed,
    hands,
    melds: melds.length ? { 1: melds } : {},
    discards: discards.length ? { 1: discards } : {},
    riichi: riichi ? { 1: true } : {},
    humans: [0, 1, 2, 3],
  });
  const p = h.ctx.players[1];
  if (riichi) p.ippatsu = true;
  if (doubleRiichi) p.doubleRiichi = true;
  return { h, p };
}

test('legal closed / riichi / double-riichi / red-five / houtei / chankan ron all win via the real Table window', async () => {
  const cases = [
    { name: 'closed tanyao ron on normal 5p', win: '5p', flags: {} },
    { name: 'closed tanyao ron on red 0p (aka adds han)', win: '0p', flags: {} },
    { name: 'riichi + ippatsu ron on red 0p', win: '0p', flags: {}, riichi: true },
    { name: 'double riichi ron on red 0p', win: '0p', flags: {}, riichi: true, doubleRiichi: true },
    { name: 'houtei ron on red 0p', win: '0p', flags: { houtei: true } },
    { name: 'chankan ron on red 0p', win: '0p', flags: { chankan: true } },
  ];
  for (const c of cases) {
    const { h, p } = await directWindow({
      hand: CLOSED_5P_WAIT,
      win: c.win,
      flags: c.flags,
      riichi: !!c.riichi,
      doubleRiichi: !!c.doubleRiichi,
    });
    h.queue(1, { type: 'Ron' });
    const out = await h.table.resolveCallWindow(0, c.win, c.flags);
    assert.ok(out && out.end, `${c.name}: window must resolve as a win`);
    assert.equal(out.winner, 1, `${c.name}: seat 1 wins`);
    assert.equal(out.winBy.type, 'ron', `${c.name}: ron result`);
    assert.equal(out.winBy.tile, c.win, `${c.name}: physical winning tile preserved`);
    assert.deepEqual(
      out.winBy.hits.map((hit) => hit.seat),
      [1],
      `${c.name}: single hit`
    );
    assert.equal(p.tempFuriten, false, `${c.name}: no furiten invented`);
    const offered = h.sent(1, 'CallAvailable');
    assert.ok(offered, `${c.name}: seat 1 was offered a call window`);
    assert.ok(offered.calls.includes('Ron'), `${c.name}: Ron was on the wire`);
  }
});

test('legal open tanyao ron works on a normal tanki and on the red-five tanki', async () => {
  const cases = [
    { name: 'open tanyao on normal 2p', hand: OPEN_TANYAO_HAND, melds: OPEN_TANYAO_MELDS, win: '2p' },
    { name: 'open tanyao + aka on red 0p', hand: OPEN_RED_HAND, melds: OPEN_RED_MELDS, win: '0p' },
  ];
  for (const c of cases) {
    const { h } = await directWindow({ hand: c.hand, melds: c.melds, win: c.win });
    h.queue(1, { type: 'Ron' });
    const out = await h.table.resolveCallWindow(0, c.win, {});
    assert.ok(out && out.end, `${c.name}: open hand can ron`);
    assert.equal(out.winner, 1);
    assert.equal(out.winBy.type, 'ron');
    assert.equal(out.winBy.tile, c.win);
  }
});

test('open no-yaku shape cannot ron normally, but houtei or chankan supplies a legal yaku', async () => {
  for (const flags of [{ houtei: true }, { chankan: true }]) {
    const { h } = await directWindow({
      hand: OPEN_NO_YAKU_HAND,
      melds: OPEN_NO_YAKU_MELDS,
      win: '3z',
      flags,
    });
    h.queue(1, { type: 'Ron' });
    const out = await h.table.resolveCallWindow(0, '3z', flags);
    assert.ok(out && out.end, `${JSON.stringify(flags)} is a real yaku on the open shape`);
    assert.equal(out.winner, 1);
    assert.equal(out.winBy.type, 'ron');
  }
  const plain = await directWindow({ hand: OPEN_NO_YAKU_HAND, melds: OPEN_NO_YAKU_MELDS, win: '3z' });
  plain.h.queue(1, { type: 'Pass' }); // decline the pon; no Ron may be offered
  const out = await plain.h.table.resolveCallWindow(0, '3z', {});
  assert.equal(out, null, 'plain open shape has no yaku and must not win');
  assert.equal(plain.h.ctx.players[1].tempFuriten, false, 'not a passer because Ron was never legal');
});

test('multi-winner: two non-furiten claimants both get legal double ron on the same red five', async () => {
  // Second winner uses a different 5p tanki so both hands together stay within
  // the three normal 5m copies in the physical pool.
  const CLOSED_TANKI_5P = ['2m', '3m', '4m', '6m', '7m', '8m', '2p', '3p', '4p', '6s', '7s', '8s', '5p'];
  const h = createHeadlessTable({
    seed: 101,
    hands: { 0: JUNK0, 1: CLOSED_5P_WAIT, 3: CLOSED_TANKI_5P },
    humans: [0, 1, 3],
  });
  h.queue(1, { type: 'Ron' });
  h.queue(3, { type: 'Ron' });
  const out = await h.table.resolveCallWindow(0, '0p', {});
  assert.ok(out && out.end);
  assert.equal(out.winBy.type, 'ron');
  assert.equal(out.winBy.tile, '0p');
  assert.deepEqual(
    out.winBy.hits.map((hit) => hit.seat),
    [1, 3],
    'both claimants hit, in turn order'
  );
  assert.equal(out.winner, 1);
  assert.equal(h.ctx.players[1].tempFuriten, false);
  assert.equal(h.ctx.players[3].tempFuriten, false);
});

test('legitimate furiten: discard furiten blocks even with yaku; passing a legal ron blocks until the next own draw', async () => {
  const discardFuri = await directWindow({ hand: CLOSED_5P_WAIT, win: '5p', discards: ['5p'] });
  assert.equal(await discardFuri.h.table.resolveCallWindow(0, '0p', {}), null, 'red 0p also matches the 5p wait');
  assert.equal(discardFuri.h.table.furitenReason(discardFuri.p), 'discard');
  assert.equal(discardFuri.p.tempFuriten, false);

  const temp = createHeadlessTable({
    seed: 102,
    hands: { 0: JUNK0, 1: CLOSED_5P_WAIT },
    humans: [0, 1],
  });
  temp.queue(1, { type: 'Pass' });
  assert.equal(await temp.table.resolveCallWindow(0, '5p', {}), null);
  assert.equal(temp.ctx.players[1].tempFuriten, true, 'passing the legal ron marked temp furiten');
  assert.equal(await temp.table.resolveCallWindow(0, '5p', {}), null, 'next discard of a wait is blocked');

  // The player's own real turn draws and clears temp furiten (non-riichi).
  temp.queue(1, () => ({ type: 'Discard', tile: temp.ctx.players[1].lastDrawn }));
  const ownTurn = await temp.runTurn(1);
  assert.equal(ownTurn.end, false);
  assert.equal(temp.ctx.players[1].tempFuriten, false, 'own draw cleared temporary furiten');
  assert.equal(temp.table.furitenReason(temp.ctx.players[1]), null);
  temp.queue(1, { type: 'Ron' });
  const afterDraw = await temp.table.resolveCallWindow(0, '5p', {});
  assert.ok(afterDraw && afterDraw.end, 'the same wait is a legal ron again after the own draw');
  assert.equal(afterDraw.winner, 1);
  assert.equal(afterDraw.winBy.type, 'ron');
});

test('legitimate riichi furiten: a riichi passer remains blocked through draws and calls', async () => {
  const { h, p } = await directWindow({ hand: CLOSED_5P_WAIT, win: '5p', riichi: true });
  h.queue(1, { type: 'Pass' });
  assert.equal(await h.table.resolveCallWindow(0, '5p', {}), null);
  assert.equal(p.tempFuriten, true);
  H.clearTempFuritenOnDraw(p);
  H.clearTempFuritenOnCall(p);
  assert.equal(p.tempFuriten, true, 'permanent riichi furiten survives');
  assert.equal(h.table.furitenReason(p), 'temp');
  assert.equal(await h.table.resolveCallWindow(0, '0p', {}), null, 'later wait physical tile still denied');
});

test('full headless turn loop: closed, riichi and open red-five ron all reach the Table from a discarded 0p', async () => {
  const cases = [
    { name: 'closed red-five ron', hand: CLOSED_5P_WAIT, feed: FEED_RED, riichi: false },
    { name: 'riichi red-five ron', hand: CLOSED_5P_WAIT, feed: FEED_RED, riichi: true },
    { name: 'open red-five ron', hand: OPEN_RED_HAND, melds: OPEN_RED_MELDS, feed: OPEN_FEED_RED, riichi: false },
  ];
  for (const c of cases) {
    const h = createHeadlessTable({
      seed: 103,
      hands: { 0: c.feed, 1: c.hand },
      melds: c.melds ? { 1: c.melds } : {},
      riichi: c.riichi ? { 1: true } : {},
      humans: [0, 1],
    });
    h.queue(0, { type: 'Discard', tile: '0p' });
    h.queue(1, { type: 'Ron' });

    const out = await h.runTurn(0);

    assert.ok(out && out.end, `${c.name}: turn loop resolves as a win`);
    assert.equal(out.winner, 1, `${c.name}: seat 1 wins`);
    assert.equal(out.winBy.type, 'ron', `${c.name}: ron, not a draw or tsumo`);
    assert.equal(out.winBy.tile, '0p', `${c.name}: the physical red five was discarded/claimed`);
    const call = h.sent(1, 'CallAvailable');
    assert.ok(call && call.calls.includes('Ron'), `${c.name}: Ron offered to the human`);
    assert.equal(h.ctx.players[1].tempFuriten, false);
    assert.deepEqual(h.conservationProblems(), [], `${c.name}: tile pool consistent`);
  }
});
