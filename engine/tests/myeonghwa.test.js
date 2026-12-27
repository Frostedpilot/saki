const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createMyeonghwaHooks,
  openingReservation,
  openingWeights,
  usefulKindsForHand,
  MYEONGHWA,
} = require('../powers/rosters/myeonghwa');
const { createMatchState, setupDeadWall, dealHands, executeDrawStep } = require('../core');
const { PowerDispatcher } = require('../powers');
const { createKuroHooks } = require('../powers/rosters/kuro');
const { hairiOf } = require('../powers/trajectoryPlanner');
const replay = require('../replay');

const TENPAI_7S = ['1m', '1m', '1m', '2p', '2p', '2p', '3s', '3s', '3s', '4p', '5p', '6p', '7s'];
const TENPAI_2Z = ['1m', '2m', '3m', '1p', '2p', '3p', '1s', '2s', '3s', '5z', '5z', '5z', '2z'];

function dealtMyeonghwa({ seed = 1, seat = 0, dealer = 0, bakaze = 1, persistent = {}, extraRosters = [] } = {}) {
  const state = createMatchState({ seed });
  state.powers = new PowerDispatcher();
  const hooks = createMyeonghwaHooks(seat, persistent);
  state.powers.register(seat, hooks);
  for (const [s, createFn] of extraRosters) {
    const other = createFn(s);
    state.powers.register(s, other);
  }
  for (let s = 0; s < 4; s++) {
    const h = state.powers.hooksFor(s);
    state.flow.setMode(s, h && h.meta && h.meta.type === 'normal' ? 'normal' : 'flow');
  }
  state.dealer = dealer;
  state.bakaze = bakaze;
  state.kyoku = 0;
  state.totalRounds = 8;
  setupDeadWall(state);
  dealHands(state);
  return { state, hooks };
}

function withStateHand(hand, { bakaze = 1, dealer = 0, seed = 3 } = {}) {
  const state = createMatchState({ seed });
  state.players[0].hand = [...hand];
  state.dealer = dealer;
  state.bakaze = bakaze;
  return state;
}

function countKind(hand, kind) {
  return hand.filter((t) => t === kind).length;
}

function audit(state) {
  return state.pool.audit([...state.players.flatMap((p) => [p.hand, p.discards, p.melds]), state.deadWall]);
}

test('Myeonghwa is a normal-type power outside the Flow economy', () => {
  const { state, hooks } = dealtMyeonghwa({ seed: 2 });
  assert.equal(hooks.meta.type, 'normal');
  assert.equal(state.powers.powerTypeOf(0), 'normal');
  assert.equal(state.flow.isNormal(0), true);
  assert.equal(state.flow.get(0), 0);
  assert.deepEqual(hooks.getTierInfo(state), []);
  assert.equal(hooks.isPowerActive(), true);
  assert.equal(hooks.canActivate(), true);
});

test('East round: opening hand guarantees three copies of the seat wind and conserves all 136 tiles', () => {
  for (const [seat, dealer, expected] of [
    [0, 0, '1z'],
    [1, 0, '2z'],
    [2, 0, '3z'],
    [3, 0, '4z'],
  ]) {
    for (const seed of [1, 4, 9]) {
      const { state, hooks } = dealtMyeonghwa({ seed, seat, dealer, bakaze: 1 });
      const hand = state.players[seat].hand;
      assert.equal(hand.length, 13);
      assert.ok(countKind(hand, expected) >= 3, `seat ${seat} expected at least 3x ${expected}`);
      assert.equal(state.dealShape[seat].mode, 'harvest');
      assert.equal(hooks._state().reserved.length, 3);
      assert.equal(countKind(hooks._state().reserved, expected), 3);
      assert.deepEqual(audit(state), []);
    }
  }
});

test('South round adds three copies of the round wind (South); a double wind stays at three copies total', () => {
  const different = dealtMyeonghwa({ seed: 5, seat: 0, dealer: 0, bakaze: 2 });
  assert.ok(countKind(different.state.players[0].hand, '1z') >= 3);
  assert.ok(countKind(different.state.players[0].hand, '2z') >= 3);
  assert.equal(different.hooks._state().reserved.length, 6);
  assert.equal(countKind(different.hooks._state().reserved, '1z'), 3);
  assert.equal(countKind(different.hooks._state().reserved, '2z'), 3);
  assert.match(different.hooks.getStatus(different.state), /East \+ South wind/);
  assert.deepEqual(audit(different.state), []);

  // Seat wind South (seat 1 vs dealer 0) + South round => double wind, 3 copies total.
  const same = dealtMyeonghwa({ seed: 6, seat: 1, dealer: 0, bakaze: 2 });
  assert.ok(countKind(same.state.players[1].hand, '2z') >= 3);
  assert.equal(same.hooks._state().reserved.length, 3);
  assert.match(same.hooks.getStatus(same.state), /South double wind/);
  assert.deepEqual(audit(same.state), []);
});

test('openingReservation and openingWeights expose the canonical constants', () => {
  const state = { bakaze: 2, dealer: 0, players: [] };
  assert.deepEqual(openingReservation(state, 0), ['1z', '1z', '1z', '2z', '2z', '2z']);
  assert.deepEqual(openingReservation(state, 1), ['2z', '2z', '2z']);
  assert.deepEqual(openingWeights(), { '1z': 3, '2z': 3, '3z': 3, '4z': 3 });
  assert.equal(MYEONGHWA.ASCENSION_AFTER_HANDS, 16);
  assert.equal(MYEONGHWA.WIND_DRAW_WEIGHT, 3.0);
});

test('live draws weight every wind tile at x3.0 and non-winds at x1.0', () => {
  const { state, hooks } = dealtMyeonghwa({ seed: 8 });
  for (const wind of ['1z', '2z', '3z', '4z']) {
    assert.equal(hooks.onPowerDraw(wind, state), 3.0, wind);
  }
  assert.equal(hooks.onPowerDraw('1m', state), 1.0);
  assert.equal(hooks.onPowerDraw('7z', state), 1.0);
});

test('more than 16 physical hands immediately switches to 3x weighted opening deals and overrides the wind triplets', () => {
  let avgWinds = 0;
  let sawWithoutSeatTriplet = false;
  const seeds = [];
  for (let seed = 1; seed <= 40; seed++) seeds.push(seed);
  for (const seed of seeds) {
    const persistent = { myeonghwaHands: 16 };
    const { state, hooks } = dealtMyeonghwa({ seed, seat: 0, dealer: 0, bakaze: 1, persistent });
    assert.equal(hooks._state().hands, 17);
    assert.equal(hooks._state().ascended, true);
    assert.equal(hooks._state().openingMode, 'weighted');
    assert.equal(state.dealShape[0].mode, 'weighted');
    assert.equal(state.dealShape[0].weights['1z'], 3);
    assert.equal(state.dealShape[0].weights['2z'], 3);
    assert.equal(state.dealShape[0].weights['3z'], 3);
    assert.equal(state.dealShape[0].weights['4z'], 3);
    const hand = state.players[0].hand;
    assert.equal(hand.length, 13);
    const winds = hand.filter((t) => /^[1-4]z$/.test(t));
    avgWinds += winds.length;
    if (countKind(hand, '1z') < 3) sawWithoutSeatTriplet = true;
    assert.deepEqual(audit(state), []);
    assert.match(hooks.getStatus(state), /Wind God ascendant/);
  }
  avgWinds /= seeds.length;
  assert.ok(sawWithoutSeatTriplet, 'the fixed triplet guarantee must be overridden');
  // Uniform 13-tile deal expects ~1.53 winds; weighted (x3 on 16 of 136) ~3.71.
  assert.ok(avgWinds > 2.6, `weighted opening should attract winds, average ${avgWinds.toFixed(2)}`);
  // It starts immediately even in East round (no waiting for South).
});

test('hand 16 is still the normal guaranteed-triplet regime; hand 17 flips', () => {
  const persistent = { myeonghwaHands: 15 };
  const sixteen = dealtMyeonghwa({ seed: 11, persistent });
  assert.equal(sixteen.hooks._state().hands, 16);
  assert.equal(sixteen.hooks._state().openingMode, 'reserved');
  assert.equal(countKind(sixteen.state.players[0].hand, '1z'), 3);

  // The next physical hand reuses the persistent state and flips to hand 17.
  const state17 = createMatchState({ seed: 12 });
  state17.powers = new PowerDispatcher();
  const hooks17 = createMyeonghwaHooks(0, persistent);
  state17.powers.register(0, hooks17);
  state17.flow.setMode(0, state17.powers.powerTypeOf(0));
  state17.dealer = 0;
  state17.bakaze = 1;
  state17.kyoku = 0;
  state17.totalRounds = 8;
  setupDeadWall(state17);
  dealHands(state17);
  assert.equal(hooks17._state().hands, 17);
  assert.equal(hooks17._state().openingMode, 'weighted');
});

test('Windsong is a single-use-per-hanchan luck boost for the current round', () => {
  const persistent = {};
  const state = withStateHand(TENPAI_7S);
  const hooks = createMyeonghwaHooks(0, persistent);
  assert.equal(hooks.onPowerDraw('7s', state), 1.0, 'not boosted before singing');
  const res = hooks.tryActivate(state);
  assert.equal(res.ok, true);
  assert.equal(res.event.type, 'WINDSONG');
  assert.equal(hooks._state().songUsed, true);
  assert.equal(hooks._state().songActive, true);
  assert.equal(hooks.canActivate(), false);
  assert.match(hooks.getStatus(state), /Windsong active/);
  // Winning wait of a non-wind tile is doubled; useless non-wind stays neutral.
  assert.equal(hooks.onPowerDraw('7s', state), 2.0);
  assert.equal(hooks.onPowerDraw('9m', state), 1.0);
  // Wind weight ×3 composes multiplicatively with the luck boost.
  assert.equal(hooks.onPowerDraw('1z', state), 3.0);

  assert.deepEqual(hooks.tryActivate(state), { ok: false, reason: 'already-used' });

  // Next physical hand: the luck boost expires, but the one-shot stays used.
  const nextState = withStateHand(TENPAI_7S);
  const nextHooks = createMyeonghwaHooks(0, persistent);
  assert.equal(nextHooks._state().hands, 2);
  assert.equal(nextHooks._state().songActive, false);
  assert.equal(nextHooks.canActivate(), false);
  assert.equal(nextHooks.tryActivate(nextState).reason, 'already-used');
  assert.equal(nextHooks.onPowerDraw('7s', nextState), 1.0);
  assert.match(nextHooks.getStatus(nextState), /Song used/);
});

test('Windsong stacks its x2 luck boost with the x3 wind weight on a wind wait', () => {
  const state = withStateHand(TENPAI_2Z);
  const hooks = createMyeonghwaHooks(0);
  assert.deepEqual(Object.keys(hairiOf(TENPAI_2Z).wait), ['2z']);
  assert.equal(hooks.onPowerDraw('2z', state), 3.0);
  assert.equal(hooks.onPowerDraw('4z', state), 3.0);
  assert.equal(hooks.onPowerDraw('9m', state), 1.0);
  assert.equal(hooks.tryActivate(state).ok, true);
  assert.equal(hooks.onPowerDraw('2z', state), 6.0);
  assert.equal(hooks.onPowerDraw('4z', state), 3.0);
  assert.equal(hooks.onPowerDraw('9m', state), 1.0);
  assert.ok(usefulKindsForHand(TENPAI_2Z).has('2z'));
});

test('Windsong is rejected after the one use even across a fresh hand instance', () => {
  const persistent = { myeonghwaHands: 5, myeonghwaSongUsed: true };
  const state = withStateHand(TENPAI_7S);
  const hooks = createMyeonghwaHooks(0, persistent);
  assert.equal(hooks._state().hands, 6);
  assert.equal(hooks.canActivate(), false);
  assert.equal(hooks.tryActivate(state).reason, 'already-used');
  assert.equal(hooks._state().songActive, false);
});

test('Myeonghwa opening hand uses the pre-deal reservation journal and replays', () => {
  const seed = 21;
  const state = createMatchState({ seed });
  state.powers = new PowerDispatcher();
  const hooks = createMyeonghwaHooks(0, {});
  state.powers.register(0, hooks);
  state.dealer = 0;
  state.bakaze = 2;
  setupDeadWall(state);
  dealHands(state);
  assert.deepEqual([...state.dealShape[0].reserved].sort(), ['1z', '1z', '1z', '2z', '2z', '2z']);
  const journal = replay.createJournal(seed);
  replay.startKyoku(journal, seed);
  replay.record(journal, 0, 'harvest', { tiles: [...state.dealShape[0].reserved] });
  replay.record(journal, 0, 'shape', { hand: [...state.players[0].hand] });
  assert.doesNotThrow(() => replay.verifyJournal(journal));
});

test('hand 17+ weighted opening is journaled as a shape and replays', () => {
  const seed = 23;
  const state = createMatchState({ seed });
  state.powers = new PowerDispatcher();
  const hooks = createMyeonghwaHooks(0, { myeonghwaHands: 16 });
  state.powers.register(0, hooks);
  state.dealer = 0;
  state.bakaze = 1;
  setupDeadWall(state);
  dealHands(state);
  const journal = replay.createJournal(seed);
  replay.startKyoku(journal, seed);
  replay.record(journal, 0, 'shape', { hand: [...state.players[0].hand] });
  assert.doesNotThrow(() => replay.verifyJournal(journal));
});

test('Myeonghwa composes with Kuro and other powers without breaking tile conservation', () => {
  const persistent = {};
  const { state } = dealtMyeonghwa({
    seed: 31,
    persistent,
    extraRosters: [[1, createKuroHooks]],
  });
  assert.deepEqual(audit(state), []);
  assert.equal(state.players[0].hand.length, 13);
});

test('an actual live draw through core uses Myeonghwa weights and conserves tiles', () => {
  const { state } = dealtMyeonghwa({ seed: 12, seat: 0, dealer: 0, bakaze: 1 });
  for (let i = 0; i < 20; i++) {
    const tile = executeDrawStep(0, state);
    assert.ok(tile);
  }
  assert.deepEqual(audit(state), []);
});
