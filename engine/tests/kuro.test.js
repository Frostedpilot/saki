const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createKuroHooks,
  isDoraOrRed,
  computeDoraFence,
  computeDoraDrawChance,
  countDoraInPool,
  DORA_FUNNEL_WEIGHT,
} = require('../powers/rosters/kuro');
const { createTable } = require('./helpers/sim');
const { DynamicPool } = require('../powers/dynamicPool');
const { PowerDispatcher } = require('../powers');
const { createMatchState, setupDeadWall, dealHands, executeDrawStep } = require('../core');
const { createRNG } = require('../rng');
const { fullCounts, norm, DORA_NEXT } = require('../tiles');
const MF = require('../match-flow');
const replay = require('../replay');

function dealtKuroTable(seed = 31) {
  const table = createTable({ seed, nSeats: 4, roster: [[0, createKuroHooks]] });
  setupDeadWall(table.state);
  dealHands(table.state);
  table.state.dealer = 0;
  const indicator = table.state.deadWall[MF.doraIndicatorSlots(0).dora];
  table.state.doraIndicators = [indicator];
  return table;
}

function smallState(counts, indicators = ['1m'], seed = 7) {
  const state = createMatchState({ seed });
  state.pool = new DynamicPool(counts, createRNG(seed));
  state.powers = new PowerDispatcher();
  const hooks = createKuroHooks(0);
  state.powers.register(0, hooks);
  state.doraIndicators = indicators;
  state.dealer = 0;
  state.lastDrawSeat = null;
  return { state, hooks };
}

test('Kuro dora/red detection includes active dora indicators and all red fives', () => {
  const { state } = smallState({ '1m': 1 });
  assert.equal(isDoraOrRed('2m', state), true);
  assert.equal(isDoraOrRed('0m', state), true);
  assert.equal(isDoraOrRed('0p', state), true);
  assert.equal(isDoraOrRed('0s', state), true);
  assert.equal(isDoraOrRed('3m', state), false);

  state.doraIndicators.push('3p'); // kan dora -> dora 4p
  assert.equal(isDoraOrRed('4p', state), true);
  assert.equal(isDoraOrRed('2m', state), true);
});

test('Kuro is a normal-type power outside the Flow economy', () => {
  const table = createTable({ seed: 12, roster: [[0, createKuroHooks]] });
  assert.equal(table.hooks.get(0).meta.type, 'normal');
  assert.equal(table.state.flow.isNormal(0), true);
  assert.equal(table.state.flow.get(0), 0);
  table.hooks.get(0).onPowerDraw('2m', table.state);
  assert.equal(table.state.flow.get(0), 0);
});

test('Kuro funnels every live dora/red from the wall to herself; opponents draw none', () => {
  const table = dealtKuroTable(31);
  const { state } = table;
  const initialDora = countDoraInPool(state);
  assert.ok(initialDora > 0);
  assert.equal(computeDoraFence(state, 0).overflow, 0, 'a fresh deal never overflows');

  const drawnBy = [[], [], [], []];
  let seat = 0;
  while (state.pool.total() > 0) {
    const tile = executeDrawStep(seat, state);
    assert.notEqual(tile, null);
    drawnBy[seat].push(tile);
    seat = (seat + 1) % 4;
  }

  const kuroDora = drawnBy[0].filter((t) => isDoraOrRed(t, state)).length;
  const oppDora = drawnBy
    .slice(1)
    .flat()
    .filter((t) => isDoraOrRed(t, state)).length;
  assert.equal(kuroDora, initialDora, 'Kuro takes every eligible dora/red that was live');
  assert.equal(oppDora, 0, 'no opponent ever draws a dora/red');

  const indicator = state.doraIndicators[0];
  const kind = norm(DORA_NEXT(indicator));
  const plan = state.kuroDoraPlan.kinds[kind];
  assert.ok(plan, 'active dora kind has a plan');
  const finalKindCopies = state.players[0].hand.filter((tile) => norm(tile) === kind).length;
  const finalReds = state.players[0].hand.filter((tile) => /^0[mps]$/.test(tile)).length;
  assert.equal(finalKindCopies, plan.lost ? 3 : 4, '3 copies always drawn, 4th unless lost in the dead wall');
  assert.equal(finalReds, 3, 'all three red fives are always drawn to Kuro');
  for (let s = 1; s < 4; s++) {
    assert.equal(
      state.players[s].hand.some((tile) => isDoraOrRed(tile, state)),
      false,
      `seat ${s} must never hold an active dora/red`
    );
  }
});

test('Kuro opponent draw weights are zero for dora/red and her own weight is boosted', () => {
  const table = dealtKuroTable(32);
  const { state } = table;
  const oppWeights = state.powers.computeDrawWeights(1, state, {});
  const liveDora = Object.keys(state.pool.counts).filter((k) => isDoraOrRed(k, state));
  assert.ok(liveDora.length > 0);
  for (const k of liveDora) assert.equal(oppWeights[k], 0, `${k} must be un-drawable by an opponent`);

  const ownWeights = state.powers.computeDrawWeights(0, state, {});
  for (const k of liveDora) assert.equal(ownWeights[k], DORA_FUNNEL_WEIGHT);
});

test('kan dora allocation: only all-4-live triggers the 50% coin; fewer live copies are simply guaranteed', () => {
  const dead = ['1z', '2z', '3z', '4z', '5z', '6z', '7z', '1p', '2p', '3p', '9p', '1s', '2s', '3s'];
  for (const [roll, lost] of [
    [0.25, true],
    [0.75, false],
  ]) {
    const { state, hooks } = smallState({ '2m': 4, '7p': 4, '8p': 4, '9p': 4, '1s': 4, '2s': 4 }, ['1m'], 11);
    state.pool.rng = { next: () => roll };
    state.deadWall = dead.slice();
    hooks.enforceDoraOwnership(state);
    const plan = state.kuroDoraPlan.kinds['2m'];
    assert.equal(plan.coin, true, 'all 4 copies live in the wall triggers the coin');
    assert.equal(plan.lost, lost);
    assert.equal(plan.liveGuaranteed, lost ? 3 : 4);
    assert.equal(state.pool.get('2m'), lost ? 3 : 4);
    assert.equal(state.deadWall.filter((t) => t === '2m').length, lost ? 1 : 0);
  }

  // Fewer than 4 live wall copies: no coin, no relocation, opponents keep
  // whatever copies were already outside the wall.
  let coinRolls = 0;
  const partial = smallState({ '2m': 2, '7p': 4, '8p': 4, '9p': 4, '1s': 4, '2s': 4 }, ['1m'], 12);
  partial.state.pool.rng = {
    next: () => {
      coinRolls++;
      return 0.25;
    },
  };
  partial.state.deadWall = dead.map((t, i) => (i === 7 ? '2m' : t));
  partial.state.players[1].hand = ['2m', '9m'];
  partial.hooks.enforceDoraOwnership(partial.state);
  assert.equal(coinRolls, 0, 'no coin flip when fewer than 4 copies are live in the wall');
  const plan = partial.state.kuroDoraPlan.kinds['2m'];
  assert.deepEqual(plan, { lost: false, coin: false, liveGuaranteed: 2 });
  assert.equal(partial.state.pool.get('2m'), 2, 'live copies stay in the pool and are guaranteed');
  assert.equal(partial.state.deadWall[7], '2m', 'the dead wall is not artificially changed');
  assert.equal(partial.state.players[1].hand.includes('2m'), true, 'non-live copies are left alone');
});

test('kan dora is prepared only after the indicator flips', () => {
  const dead = ['1z', '2z', '3z', '4z', '5z', '6z', '7z', '1p', '2p', '3p', '9p', '1s', '2s', '3s'];
  const nextSlot = MF.doraIndicatorSlots(1).dora;
  dead[nextSlot] = '3p'; // upcoming kan indicator -> dora 4p
  const { state, hooks } = smallState({ '4p': 4, '7p': 4, '8p': 4, '9p': 4, '1s': 4, '2s': 4 }, ['1m'], 12);
  state.pool.rng = { next: () => 0.25 };
  state.deadWall = dead.slice();
  hooks.enforceDoraOwnership(state); // opening kind allocation
  assert.equal(state.kuroDoraPlan.kinds['4p'], undefined);
  assert.equal(hooks.prepareKanDora(1, state), null, 'nothing happens before the indicator flips');
  assert.deepEqual(state.kuroDoraPlan.kinds['4p'], undefined);
  assert.equal(state.pool.get('4p'), 4);
  state.doraIndicators.push('3p'); // indicator flipped
  hooks.enforceDoraOwnership(state);
  assert.equal(state.kuroDoraPlan.kinds['4p'].lost, true);
  assert.equal(state.pool.get('4p'), 3);
  assert.equal(state.deadWall.filter((t) => t === '4p').length, 1);
});

test('overflow: Kuro draws dora every remaining draw from the pool while opponents have zero chance', () => {
  // 10 live tiles: base dora 2m x2 + red 0m x1 (fenced, 3 slots), kan dora
  // 4p x2 (overflow), plus five neutral tiles. Seat 0 has 3 draws left, so
  // live dora 5 > 3 draws. Every Kuro draw is dora from the pool; opponents
  // only ever get a dora when nothing but doras remain.
  const { state, hooks } = smallState({ '2m': 2, '4p': 2, '0m': 1, '1s': 4, '9m': 1 }, ['1m', '3p']);
  const fence = computeDoraFence(state, 0);
  assert.equal(fence.drawsLeft, 3);
  assert.equal(fence.liveDora, 5);
  assert.equal(fence.overflow, 2);

  const oppWeights = hooks.applyFieldAura(1, { '2m': 1, '0m': 1, '4p': 1, '1s': 1, '9m': 1 }, state);
  assert.equal(oppWeights['2m'], 0, 'base dora are blocked for opponents');
  assert.equal(oppWeights['0m'], 0, 'red dora is blocked for opponents');
  assert.equal(oppWeights['4p'], 0, 'overflow kan dora is blocked for opponents');
  assert.equal(oppWeights['1s'], 1);
  assert.equal(state.pool.get('4p'), 2, 'no overflow dora is moved to the dead wall');
  assert.equal(state.deadWall.length, 0);

  const ownWeights = state.powers.computeDrawWeights(0, state, {});
  for (const code of ['2m', '0m', '4p']) {
    assert.equal(ownWeights[code], DORA_FUNNEL_WEIGHT, 'Kuro keeps normal dora weight at overflow');
  }
  assert.equal(hooks.onPowerDraw('4p', state), DORA_FUNNEL_WEIGHT);

  let seat = 0;
  let guard = 0;
  while (state.pool.total() > 0 && guard++ < 30) {
    const onlyDoraLeft = Object.entries(state.pool.counts)
      .filter(([, count]) => count > 0)
      .every(([code]) => isDoraOrRed(code, state));
    const tile = executeDrawStep(seat, state);
    assert.notEqual(tile, null);
    if (seat === 0) {
      assert.equal(isDoraOrRed(tile, state), true, 'Kuro draws a dora on every remaining draw');
    } else if (isDoraOrRed(tile, state)) {
      assert.equal(onlyDoraLeft, true, 'opponents only draw a dora when nothing but doras remain');
    }
    seat = (seat + 1) % 4;
  }
});

test('other powers can still force dora draws or hold non-live copies (no scrubbing/relocation)', () => {
  const { state, hooks } = smallState({ '2m': 2, '3p': 2, '4p': 2, '5p': 2, '6p': 2, '7p': 2 }, ['1m']);
  state.players[1].hand = ['2m', '9m'];
  state.pendingDraw[1] = { tile: '2m', trap: true };
  state.planDraws[2] = ['2m', '3p'];
  state.haiteiAnchor = { seat: 3, tile: '2m', calls: 0 };
  hooks.enforceDoraOwnership(state);
  assert.equal(state.players[1].hand.includes('2m'), true, 'non-live copy not relocated');
  assert.deepEqual(state.pendingDraw[1], { tile: '2m', trap: true });
  assert.deepEqual(state.planDraws[2], ['2m', '3p']);
  assert.deepEqual(state.haiteiAnchor, { seat: 3, tile: '2m', calls: 0 });

  // A forced draw from another power can still deliver the dora to an opponent.
  const tile = executeDrawStep(1, state);
  assert.equal(tile, '2m');
  assert.equal(state.players[1].hand.at(-1), '2m');
});

test('rinshan protection keeps an opponent from drawing a dead-wall dora while Kuro keeps her own', () => {
  const rinshan = smallState({ '4p': 2, '5p': 2, '6p': 2, '7p': 2 }, ['1m']);
  rinshan.state.deadWall = ['2m', '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s', '1p', '2p', '3p', '4p'];
  assert.equal(rinshan.hooks.prepareRinshanDraw(1, 0, rinshan.state), true);
  assert.equal(isDoraOrRed(rinshan.state.deadWall[0], rinshan.state), false);
  assert.equal(rinshan.state.deadWall.includes('2m'), true, 'the locked dora stays in the dead wall');
  assert.equal(rinshan.state.pool.get('2m'), 0);

  const own = smallState({ '4p': 2, '5p': 2, '6p': 2, '7p': 2 }, ['1m']);
  own.state.deadWall = ['2m', '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s', '1p', '2p', '3p', '4p'];
  assert.equal(own.hooks.prepareRinshanDraw(0, 0, own.state), false, 'Kuro may draw her own dead-wall dora');
  assert.equal(own.state.deadWall[0], '2m');
});

test('opening quota: 3 dora copies stay eligible, the 4th is lost only with the 50% coin, all reds stay drawable', () => {
  for (let seed = 51; seed <= 70; seed++) {
    const state = createMatchState({ seed });
    state.powers = new PowerDispatcher();
    state.powers.register(0, createKuroHooks(0));
    state.dealer = 0;
    setupDeadWall(state);
    dealHands(state);
    const indicator = state.deadWall[MF.doraIndicatorSlots(0).dora];
    state.doraIndicators = [indicator];
    const kind = norm(DORA_NEXT(indicator));
    const plan = state.kuroDoraPlan.kinds[kind];
    assert.ok(plan);
    assert.equal(state.deadWall.filter((t) => norm(t) === kind).length, plan.lost ? 1 : 0);
    assert.equal(state.deadWall.filter((t) => /^0[mps]$/.test(t)).length, 0, 'no red five is lost in the dead wall');
    const kuroKind = state.players[0].hand.filter((t) => norm(t) === kind).length;
    const poolKind = Object.entries(state.pool.counts)
      .filter(([code]) => norm(code) === kind)
      .reduce((n, [, count]) => n + count, 0);
    assert.equal(kuroKind + poolKind, plan.lost ? 3 : 4, 'eligible copies live in pool/Kuro hand');
    const redsInHand = state.players[0].hand.filter((t) => /^0[mps]$/.test(t)).length;
    const redsInPool = ['0m', '0p', '0s'].reduce((n, code) => n + (state.pool.counts[code] || 0), 0);
    assert.equal(redsInHand + redsInPool, 3);
    for (let s = 1; s < 4; s++) {
      assert.equal(
        state.players[s].hand.some((t) => isDoraOrRed(t, state)),
        false
      );
    }
  }
});

test('a fresh deal never reaches overflow even with the largest base dora pool', () => {
  const table = dealtKuroTable(34);
  const { state } = table;
  const fence = computeDoraFence(state, 0);
  assert.ok(fence.drawsLeft >= 17);
  assert.equal(fence.overflow, 0);
  assert.ok(fence.liveDora <= fence.drawsLeft);
});

test('discarding a dora or red tile disables Dragon Road; a normal discard does not', () => {
  const table = dealtKuroTable(35);
  const { state } = table;
  const hooks = table.hooks.get(0);
  const doraTile = norm(DORA_NEXT(state.doraIndicators[0]));
  assert.equal(hooks.isPowerActive(), true);
  assert.equal(hooks.onDiscard('3m', state).event, undefined);
  assert.equal(hooks.isPowerActive(), true);

  hooks.onDiscard(doraTile, state);
  assert.equal(hooks.isPowerActive(), false);
  assert.equal(hooks._state().disabled, true);
  assert.equal(hooks.onForceDraw(state), null);
  assert.equal(hooks.onPowerDraw('0m', state), 1.0);
  assert.equal(hooks.tryActivate(state, { tile: '2m', target: 1 }).reason, 'disabled');

  const oppWeights = { '2m': 1, '0m': 1 };
  hooks.applyFieldAura(1, oppWeights, state);
  assert.deepEqual(oppWeights, { '2m': 1, '0m': 1 }, 'disabled power no longer fences dora');

  const table2 = dealtKuroTable(36);
  const hooks2 = table2.hooks.get(0);
  hooks2.onDiscard('0s', table2.state);
  assert.equal(hooks2.isPowerActive(), false, 'red fives are dora even when not the indicator dora');
});

test('Dora Repulsion persists across hands through the shared persistent state', () => {
  const persistent = {};
  const table = createTable({ seed: 37, roster: [[0, createKuroHooks]] });
  table.state.doraIndicators = ['1m'];
  const first = createKuroHooks(0, persistent);
  first.onDiscard('0p', table.state);
  assert.equal(first.isPowerActive(), false);

  const second = createKuroHooks(0, persistent);
  assert.equal(second.isPowerActive(), false, 'the next hand stays disabled');
  assert.equal(second.tryActivate(table.state, { tile: '2m', target: 1 }).reason, 'disabled');
});

test('single activation sends a chosen live dora to a chosen opponent next draw', () => {
  const { state, hooks } = smallState({ '2m': 1, '0m': 1, '3m': 3, '4m': 2, '5m': 2 });
  const res = hooks.tryActivate(state, { tile: '2m', target: 2 });
  assert.equal(res.ok, true);
  assert.equal(res.tile, '2m');
  assert.equal(res.target, 2);
  assert.equal(res.event.type, 'DORA_SEND');
  assert.deepEqual(state.pendingDraw[2], { tile: '2m', source: 'kuro-send' });
  assert.equal(hooks.canActivate(), false);

  // The target is an opponent, yet the dora arrives on their next draw.
  const tile = executeDrawStep(2, state);
  assert.equal(tile, '2m');
  assert.equal(state.players[2].hand.at(-1), '2m');
  assert.equal(state.pool.get('2m'), 0);

  const again = hooks.tryActivate(state, { tile: '0m', target: 1 });
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already-used');

  // The activation is also single across hands when persistent state is shared.
  const persistent = {};
  const two = createKuroHooks(0, persistent);
  assert.equal(two.tryActivate(state, { tile: '0m', target: 1 }).ok, true);
  const nextHand = createKuroHooks(0, persistent);
  assert.equal(nextHand.tryActivate(state, { tile: '3m', target: 1 }).reason, 'already-used');
});

test('activation validation: target, dora availability and reserved targets', () => {
  const { state, hooks } = smallState({ '2m': 1, '3m': 2, '4m': 2 });
  assert.equal(hooks.tryActivate(state, { tile: '2m', target: 0 }).reason, 'invalid-target');
  assert.equal(hooks.tryActivate(state, { tile: '3m', target: 1 }).reason, 'no-such-dora');
  assert.equal(hooks.tryActivate(state, { tile: '9p', target: 1 }).reason, 'no-such-dora');

  state.pendingDraw[1] = { tile: '4m', trap: true };
  assert.equal(hooks.tryActivate(state, { tile: '2m', target: 1 }).reason, 'target-reserved');
  assert.equal(hooks._state().sendUsed, false, 'a failed activation does not consume the one shot');

  const ok = hooks.tryActivate(state, { tile: '2m', target: 3 });
  assert.equal(ok.ok, true);
  assert.equal(ok.target, 3);
});

test('activation at any point: works before any draw and after turns have passed', () => {
  const { state, hooks } = smallState({ '2m': 2, '3m': 2, '4m': 2, '1z': 2 });
  // Simulate a couple of live draws first, then activate.
  executeDrawStep(0, state);
  executeDrawStep(1, state);
  const res = hooks.tryActivate(state, { tile: '2m', target: 1 });
  assert.equal(res.ok, true, JSON.stringify(res));
});

test('activation can resolve a plain-five request to its live red copy when that suit is dora', () => {
  const { state, hooks } = smallState({ '0m': 1, '2m': 1, '3m': 3 }, ['4m']); // indicator 4m -> dora 5m
  const res = hooks.tryActivate(state, { tile: '5m', target: 1 });
  assert.equal(res.ok, true);
  assert.equal(res.tile, '0m');
});

test('empty pool / no dora fallback does not crash and Kuro draws neutrally', () => {
  const table = createTable({ seed: 38, roster: [[0, createKuroHooks]] });
  const { state } = table;
  state.doraIndicators = ['1m'];
  state.pool = new DynamicPool({ '4m': 1, '5p': 1 }, createRNG(3));
  state.players[0].hand = ['1z'];
  assert.equal(countDoraInPool(state), 0);
  assert.equal(table.hooks.get(0).onForceDraw(state), null);
  const tile = executeDrawStep(0, state);
  assert.ok(tile === '4m' || tile === '5p');
});

test('Kuro opening hand follows the D/R funnel while opponents still avoid opening dora/red', () => {
  let seedsWithKuroDora = 0;
  let kuroDoraTotal = 0;
  for (let seed = 51; seed <= 70; seed++) {
    const state = createMatchState({ seed });
    state.powers = new PowerDispatcher();
    const hooks = createKuroHooks(0);
    state.powers.register(0, hooks);
    state.dealer = 0;
    setupDeadWall(state);
    dealHands(state);
    const indicator = state.deadWall[MF.doraIndicatorSlots(0).dora];
    const doraKind = norm(DORA_NEXT(indicator));
    state.doraIndicators = [indicator];
    assert.equal(state.dealDoraFunnel.seat, 0);
    for (let s = 0; s < 4; s++) {
      assert.equal(state.players[s].hand.length, 13);
      for (const tile of state.players[s].hand) {
        if (s === 0) continue;
        assert.ok(!isDoraOrRed(tile, state), `seed ${seed} seat ${s} opening hand must hold no dora/red, got ${tile}`);
        assert.notEqual(norm(tile), doraKind);
      }
    }
    const kuroDora = state.players[0].hand.filter((tile) => isDoraOrRed(tile, state)).length;
    if (kuroDora > 0) seedsWithKuroDora++;
    kuroDoraTotal += kuroDora;
    assert.deepEqual(
      state.pool.audit([...state.players.flatMap((p) => [p.hand, p.discards, p.melds]), state.deadWall]),
      []
    );
    // The identity shape markers tell the journal to record every final hand.
    assert.deepEqual(
      state.dealShape.map((shape) => shape && shape.mode),
      ['identity', 'identity', 'identity', 'identity']
    );
  }
  assert.ok(seedsWithKuroDora > 0, 'Kuro starting tiles should sometimes contain dora/red');
  const avg = kuroDoraTotal / 20;
  assert.ok(avg > 0.5 && avg < 6, `average Kuro opening dora ${avg} should follow the D/R funnel`);
});

test('dora draw chance is min(1, D/R): more draws lowers it, more dora raises it, D >= R forces', () => {
  const fillers = ['3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '9p', '1s', '9s', '1z', '2z'];
  const ratePool = (dora, fill) => {
    const counts = { '2m': dora };
    let left = fill;
    for (const tile of fillers) {
      const take = Math.min(4, left);
      if (!take) break;
      counts[tile] = take;
      left -= take;
    }
    assert.equal(left, 0);
    return counts;
  };
  // 4 seats + fresh wall: seat 0 has ceil(N / 4) live draws left.
  const r2 = smallState(ratePool(1, 7)); // N=8 -> R=2, D=1
  assert.equal(r2.hooks._state().disabled, false);
  assert.ok(Math.abs(computeDoraDrawChance(r2.state, 0) - 1 / 2) < 1e-12);

  const r3 = smallState(ratePool(1, 11)); // N=12 -> R=3, D=1
  assert.ok(Math.abs(computeDoraDrawChance(r3.state, 0) - 1 / 3) < 1e-12);
  const r4 = smallState(ratePool(1, 15)); // N=16 -> R=4, D=1
  assert.ok(Math.abs(computeDoraDrawChance(r4.state, 0) - 1 / 4) < 1e-12);
  assert.ok(computeDoraDrawChance(r4.state, 0) < computeDoraDrawChance(r2.state, 0), 'more draws = lower chance');

  const moreDora = smallState(ratePool(2, 10)); // N=12 -> R=3, D=2
  assert.ok(Math.abs(computeDoraDrawChance(moreDora.state, 0) - 2 / 3) < 1e-12);
  assert.ok(computeDoraDrawChance(moreDora.state, 0) > computeDoraDrawChance(r3.state, 0), 'more dora = higher chance');

  const forced = smallState(ratePool(3, 9)); // N=12 -> R=3, D=3 -> forced
  assert.equal(computeDoraDrawChance(forced.state, 0), 1);
  assert.equal(forced.hooks.onForceDraw(forced.state), '2m');
});

test('live draws siphon dora at the D/R rate and are forced once D reaches R', () => {
  const counts = { '2m': 1, '3m': 2, '4m': 2, '5m': 1, '6m': 1, '7m': 1 }; // N=8, D=1, R=2
  let firstHits = 0;
  let secondForced = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { state } = smallState(counts, ['1m'], seed);
    const first = executeDrawStep(0, state);
    if (first === '2m') {
      firstHits++;
    } else {
      assert.equal(isDoraOrRed(first, state), false);
      executeDrawStep(1, state);
      executeDrawStep(2, state);
      executeDrawStep(3, state);
      // After a miss R has fallen to 1 while D=1 -> forced dora.
      const second = executeDrawStep(0, state);
      assert.equal(second, '2m');
      secondForced++;
    }
  }
  assert.ok(firstHits >= 70 && firstHits <= 130, `first draw dora rate ${firstHits}/200 should be near 1/2`);
  assert.equal(firstHits + secondForced, 200);
});

test('Kuro opening-hand shape markers and pre-deal swaps replay through the journal verifier', () => {
  const seed = 51;
  const state = createMatchState({ seed });
  state.powers = new PowerDispatcher();
  state.powers.register(0, createKuroHooks(0));
  state.dealer = 0;
  const journal = replay.createJournal(seed);
  replay.startKyoku(journal, seed);
  state.onDeadWallSwap = (slot, tile) => replay.record(journal, null, 'dealSwap', { slot, tile });
  setupDeadWall(state);
  dealHands(state);
  for (let s = 0; s < 4; s++) {
    replay.record(journal, s, 'shape', { hand: [...state.players[s].hand] });
  }
  assert.ok(
    journal.actions.some((a) => a[0] === 'dealSwap'),
    'quota redistribution is journaled'
  );
  const verified = replay.verifyJournal(journal);
  assert.equal(verified.draws, 0);
  assert.equal(verified.discards, 0);
});

test('disabled Kuro no longer alters the next hand opening deal', () => {
  const persistent = { kuroDisabled: true };
  const state = createMatchState({ seed: 62 });
  state.powers = new PowerDispatcher();
  state.powers.register(0, createKuroHooks(0, persistent));
  state.dealer = 0;
  setupDeadWall(state);
  dealHands(state);
  assert.equal(state.dealAvoidDora, undefined);
  assert.equal(state.dealShape[0], null);
});

test('Kuro status exposes overflow and send state without mutating Flow', () => {
  const table = dealtKuroTable(39);
  const hooks = table.hooks.get(0);
  assert.match(hooks.getStatus(table.state), /Send ready/);
  hooks.onDiscard('0m', table.state);
  assert.match(hooks.getStatus(table.state), /Disabled/);
  assert.equal(fullCounts()['2m'], 4); // sanity: shared tile catalogue untouched
});
