const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createKoromoNormalHooks,
  PHASE_ILLUMINATIONS,
  PHASE_NAMES,
  phaseIndexForHand,
  lunarPhaseForHand,
  phaseMaxIllumination,
  lunarPhaseName,
  cloudFactorForCalls,
  effectiveIllumination,
  isHighValueTile,
  reconstructAnalysisHand,
  selectAnchorTile,
  KOROMO_NORMAL,
} = require('../powers/rosters/koromo-normal');
const { createMatchState, executeDrawStep } = require('../core');
const { PowerDispatcher } = require('../powers');
const { shantenOf, hairiOf } = require('../powers/trajectoryPlanner');
const sim = require('./helpers/sim');
const { createKuroHooks } = require('../powers/rosters/kuro');

const TENPAI_HAND = ['1m', '1m', '1m', '2p', '2p', '2p', '3s', '3s', '3s', '4p', '5p', '6p', '7s'];
const ALT_TENPAI_HAND = ['1m', '1m', '1m', '2p', '2p', '2p', '3s', '3s', '3s', '4p', '5p', '6p', '8s'];
const SHANTEN1_HAND = ['2m', '3m', '5p', '6p', '7p', '2s', '3s', '5s', '6s', '1z', '1z', '2z', '2z'];

function makeState({
  seed = 1,
  hand = TENPAI_HAND,
  counts = { '9s': 30 },
  doraIndicators = [],
  bakaze = 1,
  dealer = 0,
  seat = 0,
  persistent = {},
} = {}) {
  const state = createMatchState({ seed });
  state.powers = new PowerDispatcher();
  state.bakaze = bakaze;
  state.dealer = dealer;
  state.doraIndicators = [...doraIndicators];
  const hooks = createKoromoNormalHooks(seat, persistent);
  state.powers.register(seat, hooks);
  state.flow.setMode(seat, state.powers.powerTypeOf(seat));
  state.players[seat].hand = [...hand];
  state.pool.counts = { ...counts };
  return { state, hooks };
}

test('normal-type Koromo: outside Flow, no tiers, passive active', () => {
  const { state, hooks } = makeState();
  assert.equal(hooks.meta.type, 'normal');
  assert.equal(state.powers.powerTypeOf(0), 'normal');
  assert.equal(state.flow.isNormal(0), true);
  assert.equal(state.flow.get(0), 0);
  assert.deepEqual(hooks.getTierInfo(state), []);
  assert.equal(hooks.isPowerActive(state), true);
});

test('lunar clock: linear 0 -> 1 -> 0 phases with 0.25 steps, repeating every 8 hands', () => {
  assert.deepEqual([...PHASE_ILLUMINATIONS], [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25]);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(phaseMaxIllumination),
    [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25, 0, 0.25]
  );
  assert.equal(phaseIndexForHand(1), 0);
  assert.equal(phaseIndexForHand(8), 7);
  assert.equal(phaseIndexForHand(9), 0);
  assert.equal(lunarPhaseName(1), 'New Moon');
  assert.equal(lunarPhaseName(5), 'Full Moon');
  assert.equal(lunarPhaseName(8), 'Waning Crescent');
  assert.equal(lunarPhaseName(9), 'New Moon');
  assert.deepEqual(lunarPhaseForHand(5), { index: 4, name: 'Full Moon', maxIllumination: 1 });
  assert.equal(PHASE_NAMES.length, 8);
});

test('lunar clock advances on every physical hand, including dealer repeats', () => {
  const persistent = {};
  const phases = [];
  for (let i = 0; i < 9; i++) {
    const hooks = createKoromoNormalHooks(0, persistent);
    phases.push(hooks._state().phaseIllumination);
  }
  assert.deepEqual(phases, [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25, 0]);
  assert.equal(persistent.koromoNormalHands, 9);
});

test('clouding: 4 opponent calls reduce illumination to 0.5x, never below', () => {
  assert.equal(cloudFactorForCalls(0), 1);
  assert.equal(cloudFactorForCalls(1), 0.875);
  assert.equal(cloudFactorForCalls(2), 0.75);
  assert.equal(cloudFactorForCalls(3), 0.625);
  assert.equal(cloudFactorForCalls(4), 0.5);
  assert.equal(cloudFactorForCalls(5), 0.5);
  assert.equal(cloudFactorForCalls(99), 0.5);
  assert.equal(effectiveIllumination(5, 0), 1);
  assert.equal(effectiveIllumination(5, 4), 0.5);
  assert.equal(effectiveIllumination(3, 4), 0.25);
  assert.equal(effectiveIllumination(1, 4), 0);

  const persistent = { koromoNormalHands: 4 };
  const { state, hooks } = makeState({ persistent, counts: { '9s': 30 } });
  assert.equal(hooks._state().handNumber, 5);
  assert.equal(hooks._state().phaseIllumination, 1);
  const fullWin = hooks.onPowerDraw('7s', state);
  assert.equal(fullWin, 5);
  for (let i = 0; i < 4; i++) hooks.onOpponentCall(1, 'pon', state);
  assert.equal(hooks._state().opponentCalls, 4);
  assert.equal(hooks._state().cloudFactor, 0.5);
  assert.equal(hooks._state().illumination, 0.5);
  assert.equal(hooks.onPowerDraw('7s', state), 3, 'winning wait scales with clouded L=0.5');
  hooks.onOpponentCall(2, 'kan', state);
  assert.equal(hooks._state().illumination, 0.5, 'floor stays at half of phase max');
  hooks.onOpponentCall(0, 'chi', state);
  assert.equal(hooks._state().opponentCalls, 5, 'own calls are ignored');

  // Next hand resets clouding; phase advances to hand 6 (0.75 max).
  const next = makeState({ persistent });
  assert.equal(next.hooks._state().handNumber, 6);
  assert.equal(next.hooks._state().opponentCalls, 0);
  assert.equal(next.hooks._state().phaseIllumination, 0.75);
  assert.equal(next.hooks.onPowerDraw('7s', next.state), 1 + 4 * 0.75);
});

test('self draw weights: advancing and winning waits scale with L; late wall gives final 15 at full moon', () => {
  const newMoon = makeState({ persistent: {} });
  assert.equal(newMoon.hooks.onPowerDraw('7s', newMoon.state), 1, 'new moon has no draw bias');
  assert.equal(newMoon.hooks.onPowerDraw('1m', newMoon.state), 1);

  const { state: advanceState, hooks: advanceHooks } = makeState({
    hand: SHANTEN1_HAND,
    persistent: { koromoNormalHands: 2 }, // hand 3, L=0.5
  });
  assert.ok(shantenOf(SHANTEN1_HAND) > 0);
  assert.equal(advanceHooks._state().phaseIllumination, 0.5);
  assert.equal(advanceHooks.onPowerDraw('1m', advanceState), 1 + KOROMO_NORMAL.ADVANCE_BOOST * 0.5);
  assert.equal(advanceHooks.onPowerDraw('9p', advanceState), 1);

  const { state: winState, hooks: winHooks } = makeState({
    persistent: { koromoNormalHands: 4 }, // hand 5, L=1
    counts: { '9s': 30 },
  });
  assert.equal(winHooks.onPowerDraw('7s', winState), 5);
  assert.equal(winHooks.onPowerDraw('9p', winState), 1);

  // A two-sided tenpai hand at 11 live tiles: one wait is pinned as the Haitei
  // anchor, and the other live winning wait carries the full 15.0 late-wall
  // weight at full moon.
  const lateHand = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '2p', '3p', '7s', '7s'];
  const { state: lateState, hooks: lateHooks } = makeState({
    hand: lateHand,
    persistent: { koromoNormalHands: 4 },
    counts: { '1p': 1, '4p': 1, '9s': 10 }, // 12 <= 14
  });
  assert.equal(lateState.pool.total(), 12);
  const lateWeights = [lateHooks.onPowerDraw('1p', lateState), lateHooks.onPowerDraw('4p', lateState)].sort(
    (a, b) => a - b
  );
  assert.deepEqual(lateWeights, [0, 15], 'one wait locks as anchor, the other carries 15x');
});

test('high-value bias: active only above 0.3 illumination; dora/red/yakuhai steer draws', () => {
  // Hand 3: L=0.5 (>0.3). No dora => 5z is still yakuhai (dragon).
  const { state: s3, hooks: h3 } = makeState({
    persistent: { koromoNormalHands: 2 },
    doraIndicators: [],
    counts: { '9s': 30 },
  });
  assert.equal(isHighValueTile('5z', s3, 0), true);
  assert.equal(isHighValueTile('1z', s3, 0), true, 'East round + East seat');
  assert.equal(isHighValueTile('0p', s3, 0), true, 'red five is always dora');
  assert.equal(isHighValueTile('9s', s3, 0), false);
  assert.equal(h3.onPowerDraw('5z', s3), 1 + 0.5, 'non-wait high-value tile gets 1+L');
  assert.equal(h3.onPowerDraw('0p', s3), 1 + 0.5);
  assert.equal(h3.onPowerDraw('9s', s3), 1);

  // Hand 2: L=0.25 (<=0.3) => high-value bias off.
  const { state: s2, hooks: h2 } = makeState({
    persistent: { koromoNormalHands: 1 },
    counts: { '9s': 30 },
  });
  assert.equal(h2._state().phaseIllumination, 0.25);
  assert.equal(h2.onPowerDraw('5z', s2), 1);
  assert.equal(h2.onPowerDraw('0p', s2), 1);

  // Hand 3 clouded by 4 calls => L=0.25, threshold off.
  for (let i = 0; i < 4; i++) h3.onOpponentCall(1, 'pon', s3);
  assert.equal(h3._state().illumination, 0.25);
  assert.equal(h3.onPowerDraw('5z', s3), 1);

  // High-value winning wait is multiplied by (1+L): hand 5, 7s as dora.
  const { state: doraWait, hooks: doraWaitHooks } = makeState({
    persistent: { koromoNormalHands: 4 },
    doraIndicators: ['6s'], // dora 7s
    counts: { '9s': 30 },
  });
  assert.equal(doraWaitHooks.onPowerDraw('7s', doraWait), 5 * (1 + 1));
  assert.equal(doraWaitHooks.onPowerDraw('4m', doraWait), 1, 'non-value non-wait stays neutral');

  // A dora non-wait gets 1+L, and a red five wait counts as high-value.
  const { state: doraWait2, hooks: doraWait2Hooks } = makeState({
    hand: ['1m', '2m', '3m', '5m', '6m', '7m', '2p', '3p', '4p', '6s', '7s', '8s', '9s'],
    persistent: { koromoNormalHands: 4 },
    doraIndicators: ['8s'], // dora 9s
    counts: { '9s': 30 },
  });
  assert.equal(doraWait2Hooks.onPowerDraw('9s', doraWait2), 5 * 2);
});

test('opponent field aura boosts useless tiles by 1+L, not useful waits', () => {
  const { state: full, hooks: fullHooks } = makeState({
    persistent: { koromoNormalHands: 4 },
    counts: { '9s': 30 },
  });
  full.players[1].hand = [...TENPAI_HAND];
  const weights = { '7s': 1, '9s': 1, '0s': 1 };
  const out = fullHooks.applyFieldAura(1, weights, full);
  assert.equal(out['7s'], 1, 'opponent winning wait is not boosted');
  assert.equal(out['9s'], 2, 'useless tile doubles at full moon');
  assert.equal(out['0s'], 2, 'red five not in opponent wait is useless too');
  assert.equal(fullHooks.applyFieldAura(0, { '9s': 1 }, full)['9s'], 1, 'own seat untouched');

  const { state: half, hooks: halfHooks } = makeState({
    persistent: { koromoNormalHands: 2 }, // L=0.5
    counts: { '9s': 30 },
  });
  half.players[1].hand = [...TENPAI_HAND];
  assert.equal(halfHooks.applyFieldAura(1, { '9s': 1 }, half)['9s'], 1.5);

  // 1-shanten advancing tiles are useful; unrelated tiles are useless.
  const { state: adv, hooks: advHooks } = makeState({
    persistent: { koromoNormalHands: 4 },
    counts: { '9s': 30 },
  });
  adv.players[1].hand = [...SHANTEN1_HAND];
  const waits = Object.keys(hairiOf(SHANTEN1_HAND).wait || {}).map((k) => (k[0] === '0' ? `5${k[1]}` : k));
  const advanceKind = waits[0];
  assert.ok(advanceKind);
  const aw = { [advanceKind]: 1, '9p': 1 };
  const aout = advHooks.applyFieldAura(1, aw, adv);
  assert.equal(aout[advanceKind], 1, 'opponent advancing tile stays neutral');
  assert.equal(aout['9p'], 2, 'non-advancing tile doubled');
});

test('reconstructAnalysisHand materializes melds into a 13-tile equivalent', () => {
  const player = {
    hand: ['1m', '1m', '1m', '2p', '3p', '4p', '6s', '7s', '8s', '9s'],
    melds: [{ tiles: ['5m', '5m', '5m', '5m'], open: false, type: 'ankan' }],
  };
  const analysis = reconstructAnalysisHand(player);
  assert.equal(analysis.length, 13);
  assert.equal(analysis.filter((t) => t === '5m').length, 3);
});

test('haitei anchor: pins a live winning wait below 20 tiles and locks against wait changes', () => {
  const { state, hooks } = makeState({
    persistent: { koromoNormalHands: 2 },
    counts: { '7s': 1, '8s': 1, '1p': 17 }, // 19 live
  });
  assert.equal(state.pool.total(), 19);
  hooks.onAnyDiscard('9m', 1, state);
  assert.equal(state.haiteiAnchor.seat, 0);
  assert.ok(['7s', '8s'].includes(state.haiteiAnchor.tile));
  assert.equal(state.haiteiAnchor.calls, 0);
  const pinned = state.haiteiAnchor.tile;
  if (pinned === '7s') {
    assert.equal(hooks._state().anchorTile, '7s');
  } else {
    assert.equal(hooks._state().anchorTile, '8s');
  }

  // Change to a different tenpai wait; the anchor tile does not move.
  state.players[0].hand = [...ALT_TENPAI_HAND];
  hooks.onAnyDiscard('9m', 1, state);
  assert.equal(state.haiteiAnchor.tile, pinned);
  assert.equal(hooks._state().anchorTile, pinned);
  // The locked copy is held out of Koromo's own draw weights until last.
  assert.equal(hooks.onPowerDraw(pinned, state), 0);
});

test('haitei anchor: only pins when wall is strictly below 20 and she is tenpai', () => {
  const { state: twenty, hooks: h20 } = makeState({ counts: { '7s': 1, '1p': 19 } });
  assert.equal(twenty.pool.total(), 20);
  h20.onAnyDiscard('9m', 1, twenty);
  assert.equal(twenty.haiteiAnchor, null, '20 is not less than 20');

  const { state: notTenpai, hooks: hNT } = makeState({ hand: SHANTEN1_HAND, counts: { '7s': 1, '1p': 17 } });
  hNT.onAnyDiscard('9m', 1, notTenpai);
  assert.equal(notTenpai.haiteiAnchor, null, 'not tenpai yet');

  // Becoming tenpai later below 20 still pins then.
  notTenpai.players[0].hand = [...TENPAI_HAND];
  hNT.onAnyDiscard('9m', 1, notTenpai);
  assert.ok(notTenpai.haiteiAnchor, 'pins once she reaches tenpai below 20');
});

test('haitei anchor: final live tile is the anchored winning tile for Koromo or an opponent', () => {
  // Koromo draws the final live tile -> forced winning tile.
  {
    const { state, hooks } = makeState({ counts: { '7s': 1, '1p': 1 } }); // total 2
    hooks.onAnyDiscard('9m', 1, state);
    assert.equal(state.haiteiAnchor.tile, '7s');
    // At total 2 the anchor copy is excluded from her own draw, so she takes 1p.
    assert.equal(executeDrawStep(0, state), '1p');
    assert.equal(state.pool.total(), 1);
    assert.equal(executeDrawStep(0, state), '7s');
    assert.equal(state.pool.total(), 0);
    assert.equal(state.haiteiAnchor, null);
  }

  // Another seat draws the final live tile -> anchor clears, final tile is still 7s.
  {
    const { state, hooks } = makeState({ counts: { '7s': 1, '1p': 1 } });
    state.players[1].hand = [...TENPAI_HAND];
    hooks.onAnyDiscard('9m', 1, state);
    assert.equal(state.haiteiAnchor.tile, '7s');
    // Opponent's useful wait 7s is excluded at non-final wall too; they draw 1p.
    assert.equal(executeDrawStep(1, state), '1p');
    assert.equal(state.pool.total(), 1);
    assert.equal(executeDrawStep(1, state), '7s');
    assert.equal(state.haiteiAnchor, null);
  }
});

test('anchor helper picks a live effective wait and falls back to a live red five', () => {
  const state = createMatchState({ seed: 3 });
  state.bakaze = 1;
  state.dealer = 0;
  state.doraIndicators = ['6s']; // dora 7s
  state.players[0].hand = [...TENPAI_HAND];
  state.pool.counts = { '7s': 1, '1p': 5 };
  assert.equal(selectAnchorTile(state.players[0], state, 0), '7s');

  // No live wait copy => no anchor.
  state.pool.counts = { '1p': 5 };
  assert.equal(selectAnchorTile(state.players[0], state, 0), null);

  // Tanki wait on 5p with only the red copy live: anchor stores the physical 0p.
  const fiveHand = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '2s', '3s', '4s', '5p'];
  state.players[0].hand = [...fiveHand];
  state.doraIndicators = [];
  state.pool.counts = { '0p': 1, '9s': 10 };
  assert.equal(selectAnchorTile(state.players[0], state, 0), '0p');
});

test('normal Koromo anchor holds the final dora tile against Kuro', () => {
  const KURO_JUNK = ['1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '1s', '2s', '3s', '9m'];
  const { state, hooks } = sim.createTable({
    seed: 24,
    nSeats: 2,
    roster: [
      [0, createKuroHooks],
      [1, createKoromoNormalHooks],
    ],
  });
  sim.deadWall(state);
  state.players[0].hand = [...KURO_JUNK];
  state.players[1].hand = [...TENPAI_HAND];
  state.doraIndicators = ['6s']; // dora 7s — Koromo's anchored wait is a dora
  state.pool.counts = { '1p': 1, '7s': 1 }; // 2 live tiles

  hooks.get(1).onAnyDiscard('9m', 0, state);
  assert.equal(state.haiteiAnchor.tile, '7s');
  // At two live tiles the anchored copy stays out of Koromo's own draw.
  assert.equal(executeDrawStep(1, state), '1p');
  assert.equal(state.pool.total(), 1);
  // The final tile goes through takeHaiteiAnchor before Kuro's dora lockout.
  assert.equal(executeDrawStep(1, state), '7s');
  assert.equal(state.haiteiAnchor, null);
  assert.equal(state.pool.total(), 0);
});

test('status and HUD advice show phase, illumination, clouds and anchor', () => {
  const { state, hooks } = makeState({
    persistent: { koromoNormalHands: 4 },
    counts: { '7s': 1, '1p': 17 },
  });
  assert.match(hooks.getStatus(state), /Full Moon 100%/);
  assert.match(hooks.getHudAdvice(state), /Full Moon/);
  hooks.onOpponentCall(1, 'pon', state);
  assert.match(hooks.getStatus(state), /1 call \(cloud 88%\)/);
  hooks.onAnyDiscard('9m', 1, state);
  assert.match(hooks.getStatus(state), /Anchor 7s/);
  assert.match(hooks.getHudAdvice(state), /anchor locked/i);
});
