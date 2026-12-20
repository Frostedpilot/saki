const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createYuukiNormalHooks, qualityTierForRoll, TIERS } = require('../powers/rosters/yuuki-normal');
const { createMatchState, setupDeadWall, dealHands, executeDrawStep, sampleStandardNormal } = require('../core');
const { PowerDispatcher } = require('../powers');
const { shantenOf, hairiOf } = require('../powers/trajectoryPlanner');
const { scoreHand } = require('../scoring');

function dealtYuukiNormal({ seed = 1, seat = 0, dealer = 0, bakaze = 1, persistent = {} } = {}) {
  const state = createMatchState({ seed });
  state.powers = new PowerDispatcher();
  const hooks = createYuukiNormalHooks(seat, persistent);
  state.powers.register(seat, hooks);
  state.flow.setMode(seat, state.powers.powerTypeOf(seat));
  state.dealer = dealer;
  state.bakaze = bakaze;
  setupDeadWall(state);
  dealHands(state);
  return { state, hooks };
}

test('normal Yuuki is a normal-type power outside the Flow economy', () => {
  const { state, hooks } = dealtYuukiNormal({ seed: 3 });
  assert.equal(hooks.meta.type, 'normal');
  assert.equal(state.powers.powerTypeOf(0), 'normal');
  assert.equal(state.flow.isNormal(0), true);
  assert.equal(state.flow.get(0), 0);
  assert.deepEqual(hooks.getTierInfo(state), []);
});

test('Gaussian quality mapping: closer to the mean is better, from tenhou to 4 shanten', () => {
  assert.equal(qualityTierForRoll(0).tenhou, true);
  assert.equal(qualityTierForRoll(0).shanten, 0);
  assert.equal(qualityTierForRoll(-0.1).tenhou, true);
  assert.equal(qualityTierForRoll(0.1).tenhou, true);
  assert.equal(qualityTierForRoll(0.11).tenhou, false);
  assert.equal(qualityTierForRoll(0.11).shanten, 0);
  assert.equal(qualityTierForRoll(0.5).shanten, 1);
  assert.equal(qualityTierForRoll(-0.9).shanten, 2);
  assert.equal(qualityTierForRoll(1.4).shanten, 3);
  assert.equal(qualityTierForRoll(-1.7).shanten, 4);
  assert.equal(qualityTierForRoll(10).shanten, 4);
  assert.equal(qualityTierForRoll(-10).shanten, 4);
  // Monotonic in |z|: farther from the mean can never be better.
  let prev = -1;
  for (let z = 0; z <= 4; z += 0.05) {
    const tier = qualityTierForRoll(z);
    assert.ok(tier.shanten >= prev);
    prev = tier.shanten;
  }
  assert.equal(TIERS[TIERS.length - 1].maxAbsZ, Infinity);
});

test('sampleStandardNormal uses the seeded RNG deterministically and stays plausible', () => {
  const mk = (seed) => {
    const { createRNG } = require('../rng');
    return createRNG(seed);
  };
  const a1 = sampleStandardNormal(mk(7));
  const a2 = sampleStandardNormal(mk(7));
  assert.equal(a1, a2);
  let sum = 0;
  let sumSq = 0;
  const n = 400;
  const rng = mk(11);
  for (let i = 0; i < n; i++) {
    const v = sampleStandardNormal(rng);
    assert.ok(Number.isFinite(v));
    sum += v;
    sumSq += v * v;
  }
  const mean = sum / n;
  const variance = sumSq / n - mean * mean;
  assert.ok(Math.abs(mean) < 0.25, `sample mean ${mean} should be near 0`);
  assert.ok(variance > 0.5 && variance < 1.6, `sample variance ${variance} should be near 1`);
});

test('first East dealer: opening hand is shaped to the exact rolled shanten target and conserves tiles', () => {
  const seen = new Set();
  let tenhouSeed = null;
  for (let seed = 1; seed <= 20; seed++) {
    const { state, hooks } = dealtYuukiNormal({ seed });
    const info = hooks._state();
    assert.equal(info.hands, 1);
    assert.ok(Number.isFinite(info.roll));
    assert.equal(state.players[0].hand.length, 13);
    assert.equal(shantenOf(state.players[0].hand), info.targetShanten, `seed ${seed}`);
    assert.equal(info.tenhou, qualityTierForRoll(info.roll).tenhou);
    seen.add(info.targetShanten);
    assert.deepEqual(
      state.pool.audit([...state.players.flatMap((p) => [p.hand, p.discards, p.melds]), state.deadWall]),
      []
    );
    assert.match(hooks.getStatus(state), /shanten|TENHOU/);
    if (info.tenhou && tenhouSeed === null) tenhouSeed = seed;
    // Non-tenhou active power improves draws for shanten-reducing tiles.
    const hand = state.players[0].hand;
    const wait = hairiOf(hand).wait || {};
    const waitKind = Object.keys(wait)[0];
    if (waitKind && !info.tenhou) {
      const w = hooks.onPowerDraw(waitKind, state);
      assert.ok(w > 1, 'improving/winning draw should be boosted');
      const nonWait = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m'].find((k) => !wait[k]);
      if (nonWait) assert.equal(hooks.onPowerDraw(nonWait, state), 1.0);
    }
  }
  assert.ok(seen.has(4), 'the tail of the normal roll must reach 4 shanten');
  assert.ok(seen.has(0), 'near-mean rolls must reach tenpai');
  assert.ok(seen.size >= 4, `the 20 seeded rolls should vary across shanten targets, saw ${[...seen]}`);
  assert.notEqual(tenhouSeed, null, 'some seeded roll lands in the tenhou band');
});

test('tenhou roll: starting hand is tenpai and the first draw is forced to win (Tenhou)', () => {
  // Seed 9 has z = -0.0219, inside the |z| <= 0.10 tenhou band.
  const { state, hooks } = dealtYuukiNormal({ seed: 9 });
  const info = hooks._state();
  assert.equal(info.tenhou, true);
  assert.equal(info.targetShanten, 0);
  assert.equal(shantenOf(state.players[0].hand), 0);
  assert.equal(state.lastDrawSeat, null);

  const drawn = executeDrawStep(0, state);
  assert.notEqual(drawn, null);
  assert.equal(state.lastDrawSeat, 0);
  const hand = state.players[0].hand;
  assert.equal(hand.length, 14);
  const r = scoreHand(hand, [], drawn, true, {
    dora: [],
    bakaze: 1,
    jikaze: 1,
    riichi: false,
    doubleRiichi: false,
    ippatsu: false,
    kanFlag: false,
    lastFlag: false,
    tenhou: true,
  });
  assert.equal(r.isAgari, true);
  assert.ok(r.yakuman > 0 || r.han >= 1);
  assert.ok(r.yaku && r.yaku['天和'], 'the opening forced win must score Tenhou');
  // Only the first live draw is forced; later draws fall back to normal weights.
  assert.equal(hooks.onForceDraw(state), null);
});

test('draw boost scales with closeness to the mean and only applies while active', () => {
  const near = dealtYuukiNormal({ seed: 9 }); // |z| ~ 0.02, near mean
  const far = dealtYuukiNormal({ seed: 6 }); // tail roll
  assert.ok(near.hooks._state().closeness > far.hooks._state().closeness);
  for (const { state, hooks } of [near, far]) {
    const wait = hairiOf(state.players[0].hand).wait || {};
    const kind = Object.keys(wait)[0];
    if (!kind) continue;
    const w = hooks.onPowerDraw(kind, state);
    assert.ok(w > 1, 'winning/advancing draw should be better than a neutral draw');
  }
  const info = near.hooks._state();
  const wait = hairiOf(near.state.players[0].hand).wait || {};
  const kind = Object.keys(wait)[0];
  if (kind) {
    const expected =
      shantenOf(near.state.players[0].hand) <= 0 ? 4 + info.closeness * (12 - 4) : 1.5 + info.closeness * (4 - 1.5);
    assert.ok(Math.abs(near.hooks.onPowerDraw(kind, near.state) - expected) < 1e-9);
  }
});

test('inactive when she is not the first East dealer: no shaping and no draw boost', () => {
  const { state, hooks } = dealtYuukiNormal({ seed: 4, seat: 0, dealer: 1 });
  assert.equal(hooks.isPowerActive(state), false);
  assert.equal(state.dealShape[0], null);
  assert.equal(hooks._state().targetShanten, null);
  assert.equal(hooks.onForceDraw(state), null);
  assert.equal(hooks.onPowerDraw('1m', state), 1.0);
  assert.match(hooks.getStatus(state), /Inactive/);

  const south = dealtYuukiNormal({ seed: 4, seat: 0, dealer: 0, bakaze: 2 });
  assert.equal(south.hooks.isPowerActive(south.state), false);
  assert.equal(south.state.dealShape[0], null);
});

test('opponent calls halve the current draw boost for the round; the next round resets it', () => {
  const persistent = {};
  const { state, hooks } = dealtYuukiNormal({ seed: 9, persistent });
  const waits = hairiOf(state.players[0].hand).wait || {};
  const waitKind = Object.keys(waits)[0];
  assert.ok(waitKind, 'seed 9 tenhou hand has a winning wait');
  const base = hooks.onPowerDraw(waitKind, state);
  assert.ok(base > 4);
  assert.equal(hooks._state().opponentCalls, 0);

  // Her own call is not an opponent call.
  hooks.onOpponentCall(0, 'chi', state);
  assert.equal(hooks._state().opponentCalls, 0);
  assert.equal(hooks.onPowerDraw(waitKind, state), base);

  // First opponent call: boost excess above 1.0 is halved.
  hooks.onOpponentCall(1, 'pon', state);
  assert.equal(hooks._state().opponentCalls, 1);
  assert.equal(hooks._state().boostScale, 0.5);
  const once = hooks.onPowerDraw(waitKind, state);
  assert.ok(Math.abs(once - (1 + (base - 1) / 2)) < 1e-9);

  // Second/third opponent calls halve the remaining boost again: /4, /8.
  hooks.onOpponentCall(2, 'ankan', state);
  const twice = hooks.onPowerDraw(waitKind, state);
  assert.ok(Math.abs(twice - (1 + (base - 1) / 4)) < 1e-9);
  hooks.onOpponentCall(3, 'daiminkan', state);
  const thrice = hooks.onPowerDraw(waitKind, state);
  assert.ok(Math.abs(thrice - (1 + (base - 1) / 8)) < 1e-9);
  assert.match(hooks.getStatus(state), /3 opponent calls/);

  // Next round (dealer repeat) starts fresh with the counter reset to 0.
  const repeat = dealtYuukiNormal({ seed: 6, persistent });
  assert.equal(repeat.hooks._state().opponentCalls, 0);
  assert.equal(repeat.hooks._state().boostScale, 1);
  const repeatWait = Object.keys(hairiOf(repeat.state.players[0].hand).wait || {})[0];
  if (repeatWait) {
    const info = repeat.hooks._state();
    const baseRepeat =
      shantenOf(repeat.state.players[0].hand) <= 0 ? 4 + info.closeness * (12 - 4) : 1.5 + info.closeness * (4 - 1.5);
    assert.ok(Math.abs(repeat.hooks.onPowerDraw(repeatWait, repeat.state) - baseRepeat) < 1e-9);
  }
});

test('power stays on through dealer repeats, then dies permanently once she is no longer dealer', () => {
  const persistent = {};
  const first = dealtYuukiNormal({ seed: 5, persistent });
  assert.equal(first.hooks.isPowerActive(first.state), true);
  assert.equal(first.hooks._state().hands, 1);
  const firstInfo = first.hooks._state();
  assert.ok(Number.isFinite(firstInfo.roll));
  assert.equal(shantenOf(first.state.players[0].hand), firstInfo.targetShanten);

  // Dealer repeats: same seat stays dealer in the next hand -> still active and
  // gets a fresh Gaussian opening roll/shape for that repeated hand.
  const repeat = dealtYuukiNormal({ seed: 6, persistent });
  assert.equal(repeat.hooks._state().hands, 2);
  assert.equal(repeat.hooks.isPowerActive(repeat.state), true, 'dealer repeat keeps the power on');
  assert.equal(repeat.state.dealShape[0].mode, 'gaussian');
  const repeatInfo = repeat.hooks._state();
  assert.ok(Number.isFinite(repeatInfo.roll));
  assert.equal(shantenOf(repeat.state.players[0].hand), repeatInfo.targetShanten);
  assert.match(repeat.hooks.getStatus(repeat.state), /shanten|TENHOU/);
  const wait = hairiOf(repeat.state.players[0].hand).wait || {};
  const waitKind = Object.keys(wait)[0];
  if (waitKind) assert.ok(repeat.hooks.onPowerDraw(waitKind, repeat.state) > 1);

  // The deal passes to another seat -> dead weight for the rest of the match.
  const rotated = dealtYuukiNormal({ seed: 7, persistent, dealer: 1 });
  assert.equal(rotated.hooks._state().hands, 3);
  assert.equal(rotated.hooks.isPowerActive(rotated.state), false, 'no longer dealer');
  assert.equal(rotated.state.dealShape[0], null, 'no Gaussian shaping once the deal passes');
  assert.equal(rotated.hooks.onForceDraw(rotated.state), null);
  assert.equal(rotated.hooks.onPowerDraw('1m', rotated.state), 1.0);
  assert.match(rotated.hooks.getStatus(rotated.state), /Dead weight/);

  // Losing the deal is permanent: even if she is dealer again later, she stays dead.
  const later = dealtYuukiNormal({ seed: 8, persistent, dealer: 0 });
  assert.equal(later.hooks._state().hands, 4);
  assert.equal(later.hooks.isPowerActive(later.state), false);
  assert.equal(later.state.dealShape[0], null);
  assert.match(later.hooks.getStatus(later.state), /Dead weight/);
});
