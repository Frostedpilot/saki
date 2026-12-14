// power-wiring.test.js — the seam between the Table and the character hooks.
//
// The roster hooks have their own unit tests; what was missing is proof that the
// Table actually calls them, with the arguments they document, and that their
// return values change the game. Several hooks were dead in production while
// their unit tests passed (onDeclareRiichi, onFlowGeneration, onEnterTenpai,
// onOpponentMeld, settlement modifiers), and ankan kokushi chankan was missing
// from the server entirely.

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { Table } = require('../table');
const { PowerDispatcher } = require('../../engine/powers');
const { FlowManager } = require('../../engine/powers/flowManager');
const { createYuukiHooks } = require('../../engine/powers/rosters/yuuki');
const { createKoromoHooks } = require('../../engine/powers/rosters/koromo');
const { createHisaHooks } = require('../../engine/powers/rosters/hisa');
const { createRNG } = require('../../engine/rng');

const RON_HAND = ['1m', '2m', '3m', '5m', '6m', '7m', '5z', '5z', '5z', '6s', '7s', '8s', '2p'];
const TENPAI_HAND = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '1p', '1p', '2p'];

function makeTable({ registers = [], bakaze = 1, dealer = 0, flow = 50 } = {}) {
  const room = {
    code: 'POWERS',
    powerSeats: ['none', 'none', 'none', 'none'],
    sendTo() {},
    broadcastRoomState() {},
  };
  const t = new Table(room, 123);
  t.broadcast = () => {};
  t.broadcastMessage = () => {};
  t.broadcastPowerStatus = () => {};
  t.playerHandsInfo = () => [];
  t.recordJournal = () => {};
  t.assertConserved = () => {};
  t.room.sendTo = () => {};

  const players = [0, 1, 2, 3].map((s) => ({
    seat: s,
    hand: [],
    melds: [],
    discards: [],
    discardsCalled: 0,
    riichi: false,
    doubleRiichi: false,
    ippatsu: false,
    tempFuriten: false,
    riichiWaits: [],
    lastDrawn: null,
    wasTenpai: false,
    isCpu: true,
  }));
  const state = {
    powers: new PowerDispatcher(),
    flow: new FlowManager(4),
    players,
    scores: t.scores,
    dealer,
    bakaze,
    doraIndicators: [],
    deadWall: [],
    pool: { total: () => 10, counts: {}, get: () => 0 },
  };
  for (const [seat, hooks] of registers) state.powers.register(seat, hooks);
  for (let s = 0; s < 4; s++) {
    state.flow.setMode(s, 'flow');
    state.flow.set(s, flow);
  }
  t.ctx = {
    players,
    dealer,
    bakaze,
    doraInd: [],
    uraInd: [],
    dead: [],
    kanCount: 0,
    rinshanIdx: 0,
    kansBy: [0, 0, 0, 0],
    callsMade: 0,
    drawsThisKyoku: 1,
    firstLapDiscards: [],
    suufonDone: false,
    riichiPool: 0,
    state,
    baseDora: () => [],
    uraDora: () => [],
    poolTotal: () => 10,
    revealKanDora() {
      this.kanCount++;
    },
  };
  t.decide = createRNG(1);
  return t;
}

test('flow generation and the discard hook replace/add to the base income', async () => {
  let seenHand = null;
  const t = makeTable({
    registers: [
      [
        0,
        {
          onFlowGeneration: () => 4.0,
          onDiscard: (discard, state, opts) => {
            seenHand = opts.hand;
            return { flowDelta: 2.0 };
          },
        },
      ],
    ],
  });
  t.ctx.players[0].hand = ['1m', '2m', '3m', '9m'];
  t.ctx.players[0].lastDrawn = '9m';
  t.ctx.state.flow.set(0, 10);

  await t.executeDiscard(0, '9m');

  assert.deepEqual(seenHand, ['1m', '2m', '3m', '9m'], 'hook sees the pre-discard 14-tile hand');
  assert.equal(t.ctx.state.flow.get(0), 16, 'generation replaces the 1.5 base, discard delta adds');
});

test('onDeclareRiichi is called and its flow delta applies', () => {
  const t = makeTable({
    registers: [
      [
        0,
        {
          onDeclareRiichi: () => ({ flowDelta: 5 }),
        },
      ],
    ],
  });
  t.ctx.players[0].hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '1p', '1p', '2p'];
  t.ctx.state.flow.set(0, 10);
  t.scores[0] = 25000;

  t.declareRiichi(0, false);

  assert.equal(t.ctx.state.flow.get(0), 15);
  assert.equal(t.ctx.players[0].riichi, true);
  assert.equal(t.scores[0], 24000);
});

test('open calls notify the caller and every opponent', () => {
  let opponentCalls = 0;
  const t = makeTable({
    registers: [
      [0, { onOpenMeld: () => ({ flowDelta: 10 }) }],
      [
        1,
        {
          onOpponentMeld: () => {
            opponentCalls++;
            return { flowDelta: 1 };
          },
        },
      ],
    ],
  });

  t.applyOpenCallPowerHooks(0, 3, 'pon');

  assert.equal(t.ctx.state.flow.get(0), 60, 'caller gained the open-meld bonus');
  assert.equal(t.ctx.state.flow.get(1), 51, 'opponent hook ran and applied its delta');
  assert.equal(opponentCalls, 1);
});

test('onEnterTenpai fires once on the transition, not every discard', async () => {
  let calls = 0;
  let wallSeen = null;
  const t = makeTable({
    registers: [
      [
        0,
        {
          onEnterTenpai: (state, wallLeft) => {
            calls++;
            wallSeen = wallLeft;
            return { flowDelta: 25 };
          },
        },
      ],
    ],
  });
  t.ctx.players[0].hand = TENPAI_HAND.slice();

  await t.afterDiscard(0, { action: { type: 'Discard' } });
  assert.equal(calls, 1, 'first tenpai discard triggers');
  assert.equal(wallSeen, 10);
  assert.equal(t.ctx.state.flow.get(0), 75);
  assert.equal(t.ctx.players[0].wasTenpai, true);

  await t.afterDiscard(0, { action: { type: 'Discard' } });
  assert.equal(calls, 1, 'remaining in tenpai must not re-trigger');
});

test('an onSettlement score multiplier changes the actual payment', async () => {
  const t = makeTable({
    registers: [
      [
        0,
        {
          onSettlement: (result) => (result.type === 'ron' && result.from === 0 ? { scoreMultiplier: 0.5 } : {}),
        },
      ],
    ],
  });
  t.ctx.players[1].hand = RON_HAND.slice();
  const before = t.scores.slice();

  await t.finishHand(1, {
    type: 'ron',
    from: 0,
    tile: '2p',
    flags: { chankan: false, houtei: false },
    hits: [{ seat: 1 }],
  });

  // The base hand is a 1-han 40-fu ron worth 1300; half is 650.
  assert.equal(t.scores[1] - before[1], 650, 'winner receives the mitigated payment');
  assert.equal(t.scores[0] - before[0], -650, 'discarder pays the same mitigated amount');
  assert.equal(
    t.scores.reduce((a, b) => a + b, 0),
    100000,
    'conservation survives the modifier'
  );
});

test('a payout cap bounds an opponent ron without breaking conservation', async () => {
  const t = makeTable({
    registers: [[0, { onSettlement: () => ({ payoutCap: 1000 }) }]],
  });
  t.ctx.players[1].hand = RON_HAND.slice();
  const before = t.scores.slice();

  await t.finishHand(1, {
    type: 'ron',
    from: 2,
    tile: '2p',
    flags: { chankan: false, houtei: false },
    hits: [{ seat: 1 }],
  });

  assert.equal(t.scores[1] - before[1], 1000, 'payout is capped');
  assert.equal(t.scores[2] - before[2], -1000, 'payer pays the capped amount');
  assert.equal(
    t.scores.reduce((a, b) => a + b, 0),
    100000
  );
});

test('Hisa T4 settlement mitigation reaches the Table through the real dispatcher', async () => {
  const hisa = createHisaHooks(0);
  // Activate T4 directly (hell wait, wall <= 25), then settle a ron from Hisa.
  hisa._state();
  const t = makeTable({ registers: [[0, hisa]] });
  t.ctx.players[0].hand = ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '5z', '5z', '5z', '5p'];
  const state = t.ctx.state;
  state.flow.set(0, 150);
  // ClassifyWait sees 5p tanki, but there are copies live; force the hell branch
  // by exhausting the pool for that wait.
  state.pool.get = (tile) => (tile === '5p' ? 1 : 0);
  const act = hisa.tryActivateTier4(state, 10);
  assert.equal(act.ok, true, JSON.stringify(act));

  t.ctx.players[1].hand = RON_HAND.slice();
  const before = t.scores.slice();
  await t.finishHand(1, {
    type: 'ron',
    from: 0,
    tile: '2p',
    flags: { chankan: false, houtei: false },
    hits: [{ seat: 1 }],
  });
  assert.equal(t.scores[0] - before[0], -650, 'Hisa pays half when she deals in during T4');
});

test('Yuuki shortens the table clock in East and restores it in South', () => {
  const yuu = createYuukiHooks(3);
  const east = makeTable({ registers: [[3, yuu]], bakaze: 1 });
  assert.equal(east.turnClockFor(0), 6, 'East round Yuuki sets 6s for the whole table');
  const south = makeTable({ registers: [[3, yuu]], bakaze: 2 });
  assert.equal(south.turnClockFor(0), 10, 'South round returns the default clock');
});

test('Koromo counterplay receives opponent open calls', () => {
  const koromo = createKoromoHooks(0, {});
  const t = makeTable({ registers: [[0, koromo]] });
  t.ctx.players[0].hand = TENPAI_HAND.slice();
  t.ctx.state.flow.set(0, 150);
  t.ctx.state.pool.total = () => 10;
  const act = koromo.tryActivateTier4(t.ctx.state, 10);
  assert.equal(act.ok, true, JSON.stringify(act));

  t.applyOpenCallPowerHooks(1, 3, 'pon');
  assert.equal(koromo._state().counterplayCalls, 1);
});

test('a rinshan win settles the power hook exactly once, in finishHand', async () => {
  let settlements = 0;
  const t = makeTable({
    registers: [
      [
        0,
        {
          onSettlement: () => {
            settlements++;
            return {};
          },
        },
      ],
    ],
  });
  t.ctx.dead = ['2s', '3s', '4s', '5s'];
  const me = t.ctx.players[0];
  me.isCpu = true;
  me.hand = ['1m', '1m', '1m', '1m', '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '2s'];

  const out = await t.doOwnKan(0, me, { kind: 'ankan', tile: '1m' });
  assert.equal(out.end, true);
  assert.equal(out.winBy.type, 'tsumo');
  assert.equal(out.winBy.rinshan, true);
  assert.equal(settlements, 0, 'doOwnKan must not pre-settle the hand');

  await t.finishHand(0, out.winBy);
  assert.equal(settlements, 1, 'finishHand is the single settlement owner');
});
