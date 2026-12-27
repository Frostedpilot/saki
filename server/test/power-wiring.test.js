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
const { doOpenCall } = require('../table-calls');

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

test('the 5s base clock caps Yuuki’s 6s hook in both East and South', () => {
  const yuu = createYuukiHooks(3);
  const east = makeTable({ registers: [[3, yuu]], bakaze: 1 });
  assert.equal(east.turnClockFor(0), 5, 'the 5s base is the maximum turn clock');
  const south = makeTable({ registers: [[3, yuu]], bakaze: 2 });
  assert.equal(south.turnClockFor(0), 5, 'South round also stays at the 5s base');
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

test('Hisa T1 phantom aura exposes genbutsu to the table', () => {
  const hooks = createHisaHooks(0);
  const t = makeTable({ registers: [[0, hooks]], flow: 100 });
  t.ctx.players[0].hand = ['7p', '7p', '7p', '3s', '3s', '3s', '1m', '2m', '3m', '4p', '6p', '1z', '2z'];
  assert.equal(hooks.tryActivateTier1(t.ctx.state, 8).ok, true);
  t.ctx.players[0].discards = ['1m', '9p'];
  const safe = t.phantomSafeTiles(1);
  assert.ok(safe && safe.has('1m') && safe.has('9p'));
  assert.equal(t.phantomSafeTiles(0), null, 'the aura owner never folds to herself');
});

test('Hisa T2 traps a CPU discard through botDecision', () => {
  const t = makeTable();
  t.ctx.state.trapDiscard = [null, '5z', null, null];
  const me = t.ctx.players[1];
  me.hand = ['5z', '1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z', '2z', '3z'];
  const action = t.botDecision(1, me, {});
  assert.equal(action.type, 'Discard');
  assert.equal(action.tile, '5z');
});

test('Yuuki T3 dora alignment swaps the indicator and journals the slot pair', () => {
  const yuu = createYuukiHooks(0);
  const t = makeTable({ registers: [[0, yuu]], flow: 150 });
  t.ctx.state.dealer = 0;
  t.ctx.state.bakaze = 1;
  t.ctx.dead = ['1z', '1z', '1z', '1z', '1m', '2m', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '1s'];
  t.ctx.state.deadWall = t.ctx.dead;
  t.ctx.doraInd = ['1m'];
  t.ctx.state.doraIndicators = ['1m'];
  t.ctx.players[0].hand = ['2m', '2m', '4p', '4p', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '9s'];
  assert.equal(yuu.tryActivateTier3(t.ctx.state, true).ok, true);

  const journal = [];
  t.recordJournal = (...args) => journal.push(args);
  t.applyBeforeWinPower(0, true, { from: null }, 0);

  assert.equal(t.ctx.dead[4], '3p');
  assert.equal(t.ctx.doraInd[0], '3p');
  assert.equal(t.ctx.state.doraIndicators[0], '3p');
  assert.deepEqual(journal[0], [null, 'doraSwap', { from: 4, to: 6 }]);
});

test('onOpponentCall is wired for open calls and own kans', async () => {
  const calls = [];
  const t = makeTable({
    registers: [
      [0, { onOpponentCall: (caller, kind) => calls.push([0, caller, kind]) }],
      [1, { onOpponentCall: (caller, kind) => calls.push([1, caller, kind]) }],
    ],
  });
  t.applyOpenCallPowerHooks(1, 3, 'pon');
  assert.deepEqual(calls, [[0, 1, 'pon']]);

  const me = t.ctx.players[0];
  me.isCpu = true;
  me.hand = ['1m', '1m', '1m', '1m', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '2s'];
  t.ctx.state.powers.broadcastPlayerKan = () => {};
  await t.doOwnKan(0, me, { kind: 'ankan', tile: '1m' });
  assert.deepEqual(calls, [
    [0, 1, 'pon'],
    [1, 0, 'ankan'],
  ]);
});

test('dora ownership sweeps, kan-dora preparation and rinshan protection dispatch through the dispatcher', () => {
  const calls = [];
  const t = makeTable({
    registers: [
      [
        0,
        {
          enforceDoraOwnership: () => calls.push(['enforce']),
          prepareKanDora: (nextKanIndex) => calls.push(['kan', nextKanIndex]),
          prepareRinshanDraw: (drawSeat, slotIdx) => calls.push(['rinshan', drawSeat, slotIdx]),
        },
      ],
    ],
  });
  const state = t.ctx.state;
  state.powers.enforceDoraOwnership(state);
  state.powers.prepareKanDora(2, state);
  state.powers.prepareRinshanDraw(1, 0, state);
  assert.deepEqual(calls, [['enforce'], ['kan', 2], ['rinshan', 1, 0]]);
});

test('a daiminkan runs broadcastCall, kan-dora, rinshan and dora-ownership hooks like an own kan', async () => {
  const events = [];
  const t = makeTable({
    registers: [
      [
        0,
        {
          prepareKanDora: (nextKanIndex) => events.push(['kan', nextKanIndex]),
          prepareRinshanDraw: (drawSeat, slotIdx) => events.push(['rinshan', drawSeat, slotIdx]),
          enforceDoraOwnership: () => events.push(['enforce', t.ctx.players[0].hand.includes('9s')]),
        },
      ],
      [
        1,
        {
          onOpponentCall: (caller, kind) => events.push(['call', caller, kind]),
        },
      ],
    ],
  });
  t.ctx.players[0].hand = ['5m', '5m', '5m', '2p', '3p', '4p', '2s', '3s', '4s', '6s', '7s', '8s', '1z'];
  t.ctx.players[3].discards = ['5m'];
  t.ctx.dead = ['1m', '9s'];
  t.ctx.rinshanIdx = 1;
  t.ctx.kanCount = 2;
  t.ctx.revealKanDora = function () {
    events.push(['reveal', this.kanCount]);
    this.kanCount++;
  };
  t.discardAfterCall = async () => null;

  const out = await doOpenCall(t, 0, 3, '5m', 'daiminkan');

  assert.equal(out.end, false);
  assert.deepEqual(t.ctx.players[0].melds, [{ tiles: ['5m', '5m', '5m', '5m'], open: true, type: 'kan' }]);
  assert.equal(t.ctx.rinshanIdx, 2, 'the rinshan slot is consumed once');
  assert.deepEqual(events, [
    ['call', 0, 'daiminkan'],
    ['kan', 3],
    ['reveal', 2],
    ['rinshan', 0, 1],
    ['enforce', true],
  ]);
});

test('turnClockFor passes the acting seat to targeted clock hooks', () => {
  const t = makeTable({
    registers: [[0, { getTurnClock: (_state, actingSeat) => (actingSeat === 1 ? 4 : 10) }]],
  });
  assert.equal(t.turnClockFor(1), 4);
  assert.equal(t.turnClockFor(2), 5, '10s hook is capped by the 5s base');
});

test('TurnTimer carries the 5s per-turn clock and the 20s hand time bank', () => {
  const { RULES } = require('../../engine/rules-config');
  const P = require('../protocol');
  assert.equal(RULES.turnSeconds, 5);
  assert.equal(RULES.roundExtraSeconds, 20);
  assert.deepEqual(P.turnTimer(5, 20), { TurnTimer: { seconds: 5, extra_seconds: 20 } });
  assert.deepEqual(P.turnTimer(5), { TurnTimer: { seconds: 5 } });
});

test('Yuuki T4 scripted draws flow through Table.drawTurn', async () => {
  const { DynamicPool } = require('../../engine/powers/dynamicPool');
  const { createRNG } = require('../../engine/rng');
  const yuu = createYuukiHooks(0);
  const t = makeTable({ registers: [[0, yuu]], flow: 150 });
  t.ctx.state.pool = DynamicPool.full(createRNG(11));
  t.ctx.state.dealer = 0;
  t.ctx.state.bakaze = 1;
  t.ctx.players[0].hand = ['2m', '3m', '4m', '5m', '6m', '7m', '2p', '3p', '4p', '5s', '6s', '2z', '9p'];
  assert.equal(yuu.tryActivateTier4(t.ctx.state, 1).ok, true);
  const planned = t.ctx.state.planDraws[0][0];
  assert.equal(await t.drawTurn(0), planned);
  assert.equal(t.ctx.players[0].hand.at(-1), planned);
});
