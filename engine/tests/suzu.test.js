const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createSuzuHooks,
  isHighNumberTile,
  classifyMeld,
  isMeldCompatible,
  evaluateTarget,
  analyzeHand,
  advancingKindsForPlayer,
  readOpponentPoints,
  isSuzuActive,
  settledOpponentWins,
  SUZU,
} = require('../powers/rosters/suzu');
const { createMatchState, setupDeadWall, dealHands } = require('../core');
const { PowerDispatcher } = require('../powers');
const { createTable, setup, weightsSnapshot, auditProblems, runRounds } = require('./helpers/sim');

const SEAT = 0;

const ALL_TILE_CODES = [
  ...['m', 'p', 's'].flatMap((suit) => Array.from({ length: 9 }, (_, i) => `${i + 1}${suit}`)),
  ...Array.from({ length: 7 }, (_, i) => `${i + 1}z`),
  '0m',
  '0p',
  '0s',
];

// Expand compact mahjong notation ("123m 89p 11z") into individual tile codes.
function hand(str) {
  const out = [];
  for (const token of String(str).trim().split(/\s+/)) {
    if (!token) continue;
    const m = /^([0-9]+)([mpsz])$/.exec(token);
    if (m) {
      for (const ch of m[1]) out.push(`${ch}${m[2]}`);
    } else {
      out.push(token);
    }
  }
  return out;
}

function meld(compact, type, open = true) {
  return { tiles: hand(compact), open, type };
}

function stateWith(handStr, melds = []) {
  return { players: [{ hand: hand(handStr), melds }] };
}

function activeHooks(points = 30001) {
  return createSuzuHooks(SEAT, { suzuOpponentPoints: points });
}

test('isHighNumberTile recognises only 6-9 number tiles', () => {
  for (const suit of ['m', 'p', 's']) {
    for (let n = 1; n <= 9; n++) {
      assert.equal(isHighNumberTile(`${n}${suit}`), n >= 6, `${n}${suit}`);
    }
  }
  for (let n = 1; n <= 7; n++) assert.equal(isHighNumberTile(`${n}z`), false, `${n}z`);
  for (const red of ['0m', '0p', '0s']) assert.equal(isHighNumberTile(red), false, red);
  assert.equal(isHighNumberTile(''), false);
  assert.equal(isHighNumberTile(null), false);
  assert.equal(isHighNumberTile(6), false);
  assert.equal(isHighNumberTile('6x'), false);
  assert.equal(SUZU.HIGH_NUMBER_BOOST, 2.0);
  assert.equal(SUZU.ADVANCING_BOOST, 2.0);
  assert.equal(SUZU.SURGE_ONE_SHANTEN, 2.0);
  assert.equal(SUZU.SURGE_TENPAI, 3.0);
  assert.equal(SUZU.SUZU_THRESHOLD, 30000);
});

test('Suzu is a normal-type power with Flow pinned at 0 and dormant neutral weights', () => {
  const table = createTable({
    seed: 21,
    nSeats: 4,
    roster: [[0, (seat) => createSuzuHooks(seat, { suzuOpponentPoints: 0 })]],
  });
  setup(table.state);
  const hooks = table.hooks.get(0);
  assert.equal(hooks.meta.type, 'normal');
  assert.equal(typeof hooks.meta.passiveName, 'string');
  assert.ok(hooks.meta.passiveName.length > 0);
  assert.equal(hooks.meta.name, 'Suzu Ueshige');
  assert.equal(table.state.powers.powerTypeOf(0), 'normal');
  assert.equal(table.state.flow.isNormal(0), true);
  assert.equal(table.state.flow.get(0), 0);
  assert.deepEqual(hooks.getTierInfo(table.state), []);

  assert.equal(hooks.isPowerActive(table.state), false);
  assert.equal(hooks.isPowerActive(), false);
  for (const tile of ALL_TILE_CODES) {
    assert.equal(hooks.onPowerDraw(tile, table.state), 1.0, tile);
  }

  const status = hooks.getStatus(table.state);
  assert.match(status, /Inactive/);
  assert.match(status, /0\/30,000/);
  assert.match(status, /opponent points/);
  const advice = hooks.getHudAdvice(table.state);
  assert.match(advice, /Dormant/);
  assert.match(advice, /30,000/);
  assert.equal(table.state.flow.get(0), 0);
});

test('dormant at 30,000 opponent points; strictly above 30,000 activates permanently across hands', () => {
  const persistent = {};
  const hooks = createSuzuHooks(SEAT, persistent);
  const state = stateWith('');
  assert.equal(readOpponentPoints(persistent), 0);
  assert.equal(isSuzuActive(persistent), false);

  hooks.onSettlement({ type: 'ron', winner: 1, from: 0, points: 10000 });
  hooks.onSettlement({ type: 'tsumo', winner: 2, points: 10000 });
  hooks.onSettlement({ type: 'tsumo', winner: 3, tag: 'NAGASHI', points: 10000 });
  assert.equal(persistent.suzuOpponentPoints, 30000);
  assert.equal(hooks.isPowerActive(state), false);
  assert.equal(readOpponentPoints(persistent), 30000);
  assert.match(hooks.getStatus(state), /Inactive/);
  assert.match(hooks.getStatus(state), /30,000\/30,000/);
  assert.match(hooks.getHudAdvice(state), /Dormant/);
  for (const tile of ['6m', '7p', '8s', '9m', '1m', '5z']) {
    assert.equal(hooks.onPowerDraw(tile, state), 1.0, tile);
  }

  // The next hand shares the persistent accumulator and is still dormant at
  // exactly 30,000.
  const nextHand = createSuzuHooks(SEAT, persistent);
  assert.equal(nextHand.isPowerActive(state), false);
  assert.equal(nextHand.onPowerDraw('6m', state), 1.0);
  assert.equal(createSuzuHooks(0, { suzuOpponentPoints: 30000 }).isPowerActive(), false);

  // A single additional opponent point crosses the strict threshold.
  nextHand.onSettlement({ type: 'ron', winner: 1, from: 0, points: 1 });
  assert.equal(persistent.suzuOpponentPoints, 30001);
  assert.equal(nextHand.isPowerActive(state), true);
  assert.equal(hooks.isPowerActive(state), true);
  assert.equal(createSuzuHooks(0, { suzuOpponentPoints: 30001 }).isPowerActive(), true);
  assert.match(nextHand.getStatus(state), /Active/);
  assert.match(nextHand.getStatus(state), /6-9/);
  const advice = nextHand.getHudAdvice(state);
  assert.match(advice, /Active/);
  assert.match(advice, /6.9/);
  assert.equal(nextHand.onPowerDraw('6m', state), 2.0);

  // Permanently active for the rest of the match, even after own wins.
  const later = createSuzuHooks(SEAT, persistent);
  later.onSettlement({ type: 'tsumo', winner: SEAT, points: 12000 });
  assert.equal(persistent.suzuOpponentPoints, 30001);
  assert.equal(later.isPowerActive(state), true);
});

test('Suzu own wins, exhaustive draws and noten exchanges never feed the threshold', () => {
  const persistent = {};
  const hooks = createSuzuHooks(1, persistent); // Suzu sits at seat 1
  hooks.onSettlement({ type: 'ron', winner: 1, from: 0, points: 12000 });
  hooks.onSettlement({ type: 'tsumo', winner: 1, points: 8000 });
  hooks.onSettlement({ type: 'tsumo', winner: 1, tag: 'NAGASHI', points: 8000 });
  hooks.onSettlement({ type: 'draw', winner: 0, points: 3000 });
  hooks.onSettlement({
    type: 'exhaustive-draw',
    winners: [
      { seat: 0, points: 3000 },
      { seat: 2, points: 3000 },
    ],
    points: 3000,
  });
  hooks.onSettlement({ type: 'abortive-draw', points: 4000 });
  hooks.onSettlement({ type: 'ryuukyoku', points: 4000 });
  hooks.onSettlement({ type: 'tsumo', points: 4000 });
  hooks.onSettlement({ type: 'tsumo', winner: 0 }); // missing points → 0
  assert.equal(persistent.suzuOpponentPoints, 0);
  assert.equal(hooks.isPowerActive(), false);

  // Opponent wins count, including when Suzu is the discarder.
  hooks.onSettlement({ type: 'ron', winner: 0, from: 1, points: 8000 });
  assert.equal(persistent.suzuOpponentPoints, 8000);
  hooks.onSettlement({ type: 'ron', winner: 2, from: 1, points: 12000 });
  assert.equal(persistent.suzuOpponentPoints, 20000);
  assert.equal(hooks.isPowerActive(), false);
});

test('opponent wins accumulate across hands from Ron, Tsumo, Double Ron and Nagashi Mangan', () => {
  const persistent = {};
  const state = stateWith('');

  const ronHand = createSuzuHooks(SEAT, persistent);
  ronHand.onSettlement({ type: 'ron', winner: 1, from: SEAT, isDealer: false, points: 8000, tag: '' });
  assert.equal(persistent.suzuOpponentPoints, 8000);
  assert.match(ronHand.getStatus(state), /8,000\/30,000/);

  const tsumoHand = createSuzuHooks(SEAT, persistent);
  tsumoHand.onSettlement({ type: 'tsumo', winner: 2, isDealer: true, points: 6000 });
  assert.equal(persistent.suzuOpponentPoints, 14000);

  // Double Ron: the server settles each winner separately.
  const doubleRonHand = createSuzuHooks(SEAT, persistent);
  doubleRonHand.onSettlement({ type: 'ron', winner: 1, from: 3, points: 5200 });
  doubleRonHand.onSettlement({ type: 'ron', winner: 2, from: 3, points: 5200 });
  assert.equal(persistent.suzuOpponentPoints, 24400);

  // Suzu's own wins in between never advance the counter.
  const ownWinHand = createSuzuHooks(SEAT, persistent);
  ownWinHand.onSettlement({ type: 'tsumo', winner: SEAT, points: 12000 });
  ownWinHand.onSettlement({ type: 'ron', winner: SEAT, from: 2, points: 12000 });
  assert.equal(persistent.suzuOpponentPoints, 24400);
  assert.equal(ownWinHand.isPowerActive(state), false);

  const nagashiHand = createSuzuHooks(SEAT, persistent);
  nagashiHand.onSettlement({ type: 'tsumo', winner: 3, tag: 'NAGASHI', points: 8000 });
  assert.equal(persistent.suzuOpponentPoints, 32400);
  assert.equal(nagashiHand.isPowerActive(state), true);
  assert.match(nagashiHand.getStatus(state), /Active/);
});

test('Double Ron winner arrays are counted per opponent winner and ignore Suzu', () => {
  const persistent = {};
  const hooks = createSuzuHooks(SEAT, persistent);
  assert.deepEqual(
    settledOpponentWins(
      {
        type: 'ron',
        winners: [
          { seat: 1, points: 4000 },
          { seat: 2, points: 4000 },
        ],
      },
      SEAT
    ),
    [4000, 4000]
  );
  hooks.onSettlement({
    type: 'ron',
    winners: [
      { seat: SEAT, points: 4000 },
      { seat: 2, points: 3900 },
    ],
    points: 4000,
  });
  assert.equal(persistent.suzuOpponentPoints, 3900);

  const persistent2 = {};
  const hooks2 = createSuzuHooks(SEAT, persistent2);
  hooks2.onSettlement({ type: 'ron', winners: [1, 2, 3], points: 1000 });
  assert.equal(persistent2.suzuOpponentPoints, 3000);
});

test('active base high-number bias: 6-9 draw ×2.0 while 1-5 and honors stay neutral', () => {
  const hooks = activeHooks();
  const state = stateWith('');
  assert.equal(hooks.isPowerActive(state), true);
  for (const suit of ['m', 'p', 's']) {
    for (let n = 1; n <= 9; n++) {
      const kind = `${n}${suit}`;
      assert.equal(hooks.onPowerDraw(kind, state), n >= 6 ? 2.0 : 1.0, kind);
    }
  }
  for (let n = 1; n <= 7; n++) assert.equal(hooks.onPowerDraw(`${n}z`, state), 1.0, `${n}z`);
  for (const red of ['0m', '0p', '0s']) assert.equal(hooks.onPowerDraw(red, state), 1.0, red);

  const status = hooks.getStatus(state);
  assert.match(status, /Active/);
  assert.match(status, /6-9/);
  const advice = hooks.getHudAdvice(state);
  assert.match(advice, /Active/);
  assert.match(advice, /6.9/);
});

test('advancing 6-9 bonus stacks to ×4.0 only for tiles that advance the hand', () => {
  const handTiles = hand('123m 456m 789p 45s 5s 1z');
  const state = { players: [{ hand: handTiles, melds: [] }] };
  const hooks = activeHooks();
  const analysis = analyzeHand({ hand: handTiles, melds: [] });

  assert.ok(analysis.advancing.has('6s'), '6s reduces shanten');
  assert.equal(analysis.advancing.has('7s'), false, '7s does not advance');
  assert.equal(analysis.advancing.has('6m'), false);
  assert.equal(analysis.mode.key, 'general');
  assert.equal(advancingKindsForPlayer({ hand: handTiles, melds: [] }).has('6s'), true);
  assert.equal(advancingKindsForPlayer({ hand: handTiles, melds: [] }).has('7s'), false);

  assert.equal(hooks.onPowerDraw('6s', state), 4.0);
  assert.equal(hooks.onPowerDraw('7s', state), 2.0);
  assert.equal(hooks.onPowerDraw('6m', state), 2.0);
  assert.equal(hooks.onPowerDraw('9m', state), 2.0);
  assert.equal(hooks.onPowerDraw('5m', state), 1.0);
  // Advancing but not a 6-9 tile: the advancing layer does not apply.
  assert.equal(hooks.onPowerDraw('3s', state), 1.0);
  assert.match(hooks.getStatus(state), /6-9/);
});

test('closed Junchan tenpai boosts only its winning wait and shows Junchan tenpai mode', () => {
  const state = stateWith('123m 789m 123p 789s 1s');
  const hooks = activeHooks();
  const junchan = evaluateTarget({ hand: hand('123m 789m 123p 789s 1s'), melds: [] }, 'junchan');
  assert.equal(junchan.eligible, true);
  assert.equal(junchan.shanten, 0);
  assert.deepEqual(junchan.needed, ['1s']);

  // Non-6-9 completion tile: 1s gets only the tenpai surge (×3.0).
  assert.equal(hooks.onPowerDraw('1s', state), 3.0);
  assert.equal(hooks.onPowerDraw('9s', state), 2.0); // base 6-9 only
  assert.equal(hooks.onPowerDraw('5m', state), 1.0);
  assert.equal(hooks.onPowerDraw('1z', state), 1.0);

  const status = hooks.getStatus(state);
  assert.match(status, /Active/);
  assert.match(status, /Junchan/);
  assert.match(status, /tenpai/);
  const advice = hooks.getHudAdvice(state);
  assert.match(advice, /Active/);
  assert.match(advice, /Junchan/);
  assert.match(advice, /tenpai/);
});

test('closed Junchan tenpai waiting on 8s stacks to ×12.0', () => {
  const handTiles = hand('123m 123p 789p 11s 79s');
  const state = { players: [{ hand: handTiles, melds: [] }] };
  const hooks = activeHooks();
  const junchan = evaluateTarget({ hand: handTiles, melds: [] }, 'junchan');
  assert.equal(junchan.shanten, 0);
  assert.deepEqual(junchan.needed, ['8s']);
  assert.equal(analyzeHand({ hand: handTiles, melds: [] }).mode.key, 'junchan-tenpai');

  // 8s: 6-9 base ×2 × advancing ×2 × Junchan tenpai ×3 = ×12.0.
  assert.equal(hooks.onPowerDraw('8s', state), 12.0);
  assert.equal(hooks.onPowerDraw('6s', state), 2.0);
  assert.equal(hooks.onPowerDraw('7s', state), 2.0);
  assert.equal(hooks.onPowerDraw('9s', state), 2.0);
  assert.equal(hooks.onPowerDraw('9m', state), 2.0);
  assert.match(hooks.getStatus(state), /Junchan tenpai/);
});

test('closed Junchan 1-shanten boosts needed tiles ×2.0 and needed 8s stacks to ×8.0', () => {
  const handTiles = hand('12m 123m 789p 11s 79s 5z');
  const state = { players: [{ hand: handTiles, melds: [] }] };
  const hooks = activeHooks();
  const junchan = evaluateTarget({ hand: handTiles, melds: [] }, 'junchan');
  assert.equal(junchan.shanten, 1);
  assert.deepEqual(junchan.needed, ['3m', '8s']);
  assert.equal(analyzeHand({ hand: handTiles, melds: [] }).mode.key, 'junchan-1shanten');

  // 3m: non-6-9 needed tile → ×2.0. 8s: 2 × 2 × 2 = ×8.0.
  assert.equal(hooks.onPowerDraw('3m', state), 2.0);
  assert.equal(hooks.onPowerDraw('8s', state), 8.0);
  assert.equal(hooks.onPowerDraw('6m', state), 2.0);
  assert.equal(hooks.onPowerDraw('7s', state), 2.0);
  assert.equal(hooks.onPowerDraw('5z', state), 1.0);

  const status = hooks.getStatus(state);
  assert.match(status, /Active/);
  assert.match(status, /Junchan/);
  assert.match(status, /1-shanten/);
  const advice = hooks.getHudAdvice(state);
  assert.match(advice, /Active/);
  assert.match(advice, /Junchan/);
  assert.match(advice, /1-shanten/);
});

test('closed Chanta 1-shanten includes honor needs and 6 caps at ×4.0', () => {
  const handTiles = hand('123m 789p 99s 79s 11z 5m');
  const state = { players: [{ hand: handTiles, melds: [] }] };
  const hooks = activeHooks();
  const chanta = evaluateTarget({ hand: handTiles, melds: [] }, 'chanta');
  assert.equal(chanta.shanten, 1);
  assert.deepEqual(chanta.needed, ['1z', '8s', '9s']);
  const junchan = evaluateTarget({ hand: handTiles, melds: [] }, 'junchan');
  assert.notEqual(junchan.shanten, 1);
  const analysis = analyzeHand({ hand: handTiles, melds: [] });
  assert.equal(analysis.mode.key, 'chanta-1shanten');

  // Honor needed for Chanta: non-6-9, ×2.0.
  assert.equal(hooks.onPowerDraw('1z', state), 2.0);
  // Needed 8s/9s: 6-9 base ×2 × advancing ×2 × Chanta 1-shanten ×2 = ×8.0.
  assert.equal(hooks.onPowerDraw('8s', state), 8.0);
  assert.equal(hooks.onPowerDraw('9s', state), 8.0);
  // 6 advances the hand (×2 ×2) but can never be needed for Junchan/Chanta:
  // it caps at ×4.0 with no surge layer.
  assert.equal(hooks.onPowerDraw('6m', state), 4.0);
  assert.ok(hooks.onPowerDraw('6m', state) <= 4.0);
  assert.equal(hooks.onPowerDraw('7m', state), 4.0); // advancing 6-9, not needed
  assert.equal(hooks.onPowerDraw('9m', state), 2.0); // 6-9 base only
  assert.equal(hooks.onPowerDraw('5s', state), 1.0);

  const status = hooks.getStatus(state);
  assert.match(status, /Active/);
  assert.match(status, /Chanta/);
  assert.match(status, /1-shanten/);
  const advice = hooks.getHudAdvice(state);
  assert.match(advice, /Active/);
  assert.match(advice, /Chanta/);
  assert.match(advice, /1-shanten/);
});

test('closed Chanta tenpai boosts honor and 9m waits ×3.0 / ×12.0 and shows Chanta tenpai', () => {
  const handTiles = hand('123m 789p 111s 99m 11z');
  const state = { players: [{ hand: handTiles, melds: [] }] };
  const hooks = activeHooks();
  const chanta = evaluateTarget({ hand: handTiles, melds: [] }, 'chanta');
  assert.equal(chanta.shanten, 0);
  assert.deepEqual(chanta.needed, ['1z', '9m']);
  const junchan = evaluateTarget({ hand: handTiles, melds: [] }, 'junchan');
  assert.notEqual(junchan.shanten, 0);
  assert.equal(analyzeHand({ hand: handTiles, melds: [] }).mode.key, 'chanta-tenpai');

  assert.equal(hooks.onPowerDraw('1z', state), 3.0); // non-6-9 wait ×3
  assert.equal(hooks.onPowerDraw('9m', state), 12.0); // 2 × 2 × 3
  assert.equal(hooks.onPowerDraw('8m', state), 2.0);
  assert.equal(hooks.onPowerDraw('6m', state), 2.0);
  assert.equal(hooks.onPowerDraw('5m', state), 1.0);

  const status = hooks.getStatus(state);
  assert.match(status, /Active/);
  assert.match(status, /Chanta/);
  assert.match(status, /tenpai/);
  const advice = hooks.getHudAdvice(state);
  assert.match(advice, /Active/);
  assert.match(advice, /Chanta/);
  assert.match(advice, /tenpai/);
});

test('valid open melds work for Junchan and Chanta in tenpai and 1-shanten', () => {
  const chi123 = meld('123m', 'chi', true);
  const chi789 = meld('789m', 'chi', true);
  const pon9s = meld('999s', 'pon', true);
  const kan1m = meld('1111m', 'kan', true);
  const ankan1m = { tiles: hand('1111m'), open: false, type: 'ankan' };
  const ponHonor = meld('111z', 'pon', true);

  assert.equal(classifyMeld(chi123).kind, 'sequence');
  assert.equal(classifyMeld(pon9s).kind, 'triplet');
  assert.equal(classifyMeld(kan1m).kind, 'quad');
  assert.equal(classifyMeld(ankan1m).kind, 'quad');
  assert.equal(classifyMeld(ponHonor).kind, 'triplet');
  for (const good of [chi123, chi789, pon9s, kan1m, ankan1m]) {
    assert.equal(isMeldCompatible(good, 'junchan'), true);
    assert.equal(isMeldCompatible(good, 'chanta'), true);
  }
  assert.equal(isMeldCompatible(ponHonor, 'junchan'), false);
  assert.equal(isMeldCompatible(ponHonor, 'chanta'), true);

  // Open chi 123m + concealed tenpai hand waiting 8s (10 concealed tiles).
  const chiHand = hand('789p 999p 11s 79s');
  assert.equal(chiHand.length, 10);
  const chiState = { players: [{ hand: chiHand, melds: [chi123] }] };
  const chiAnalysis = analyzeHand({ hand: chiHand, melds: [chi123] });
  assert.ok(chiAnalysis.advancing.has('8s'), 'open melds count for advancing tiles');
  assert.equal(chiAnalysis.mode.key, 'junchan-tenpai');
  assert.deepEqual(evaluateTarget({ hand: chiHand, melds: [chi123] }, 'junchan').needed, ['8s']);
  assert.equal(activeHooks().onPowerDraw('8s', chiState), 12.0);
  assert.equal(activeHooks().onPowerDraw('9p', chiState), 2.0);
  assert.match(activeHooks().getStatus(chiState), /Junchan tenpai/);

  // Open terminal triplet 999s: the concealed part must still supply a
  // terminal sequence, which the winning 8s (789s) does.
  const ponHand = hand('123m 789p 11s 79s');
  const ponState = { players: [{ hand: ponHand, melds: [pon9s] }] };
  assert.deepEqual(evaluateTarget({ hand: ponHand, melds: [pon9s] }, 'junchan').needed, ['8s']);
  assert.equal(activeHooks().onPowerDraw('8s', ponState), 12.0);
  assert.match(activeHooks().getStatus(ponState), /Junchan tenpai/);

  // Open terminal kan and closed terminal ankan both lock a legal Junchan set.
  for (const kan of [kan1m, ankan1m]) {
    const state = { players: [{ hand: hand('789p 999p 11s 79s'), melds: [kan] }] };
    const ev = evaluateTarget({ hand: hand('789p 999p 11s 79s'), melds: [kan] }, 'junchan');
    assert.equal(ev.shanten, 0);
    assert.deepEqual(ev.needed, ['8s']);
    assert.equal(activeHooks().onPowerDraw('8s', state), 12.0);
  }

  // Open honor triplet is valid only for Chanta: Junchan is disqualified,
  // Chanta tenpai gets the ×12.0 stacked wait on 8s.
  const honorHand = hand('123m 789p 99s 79s');
  const honorState = { players: [{ hand: honorHand, melds: [ponHonor] }] };
  const junchanHonor = evaluateTarget({ hand: honorHand, melds: [ponHonor] }, 'junchan');
  assert.equal(junchanHonor.eligible, false);
  assert.equal(junchanHonor.shanten, Infinity);
  assert.deepEqual(junchanHonor.needed, []);
  const chantaHonor = evaluateTarget({ hand: honorHand, melds: [ponHonor] }, 'chanta');
  assert.equal(chantaHonor.shanten, 0);
  assert.deepEqual(chantaHonor.needed, ['8s']);
  assert.equal(analyzeHand({ hand: honorHand, melds: [ponHonor] }).mode.key, 'chanta-tenpai');
  assert.equal(activeHooks().onPowerDraw('8s', honorState), 12.0);
  assert.equal(activeHooks().onPowerDraw('1z', honorState), 1.0);
  const honorStatus = activeHooks().getStatus(honorState);
  assert.match(honorStatus, /Chanta tenpai/);
  assert.doesNotMatch(honorStatus, /Junchan/);

  // Open Junchan 1-shanten: chi 123m + taatsu 12m / 79s.
  const openJ1Hand = hand('12m 789p 11s 79s 5z');
  const openJ1State = { players: [{ hand: openJ1Hand, melds: [chi123] }] };
  const openJ1 = evaluateTarget({ hand: openJ1Hand, melds: [chi123] }, 'junchan');
  assert.equal(openJ1.shanten, 1);
  assert.deepEqual(openJ1.needed, ['3m', '8s']);
  assert.equal(activeHooks().onPowerDraw('8s', openJ1State), 8.0);
  assert.equal(activeHooks().onPowerDraw('3m', openJ1State), 2.0);
  assert.match(activeHooks().getStatus(openJ1State), /Junchan 1-shanten/);

  // Open Chanta 1-shanten: honor pon 1z + taatsu 12m / 79s.
  const openC1Hand = hand('12m 789p 99s 79s 5m');
  const openC1State = { players: [{ hand: openC1Hand, melds: [ponHonor] }] };
  const openC1 = evaluateTarget({ hand: openC1Hand, melds: [ponHonor] }, 'chanta');
  assert.equal(openC1.shanten, 1);
  assert.deepEqual(openC1.needed, ['3m', '8s']);
  assert.equal(activeHooks().onPowerDraw('8s', openC1State), 8.0);
  assert.equal(activeHooks().onPowerDraw('3m', openC1State), 2.0);
  assert.equal(activeHooks().onPowerDraw('9s', openC1State), 2.0);
  assert.match(activeHooks().getStatus(openC1State), /Chanta 1-shanten/);

  // Two valid locked melds (chi 123m + pon 999p) still evaluate correctly.
  const twoHand = hand('789s 11s 79s');
  const twoMelds = [chi123, meld('999p', 'pon', true)];
  const twoEval = evaluateTarget({ hand: twoHand, melds: twoMelds }, 'junchan');
  assert.equal(twoHand.length, 7);
  assert.equal(twoEval.shanten, 0);
  assert.deepEqual(twoEval.needed, ['8s']);
  const twoState = { players: [{ hand: twoHand, melds: twoMelds }] };
  assert.equal(activeHooks().onPowerDraw('8s', twoState), 12.0);
});

test('incompatible or malformed open melds disqualify targets and suppress the surge', () => {
  const baseHand = hand('789p 999p 11s 79s');
  const invalidMelds = [
    ['simple sequence chi 456m', meld('456m', 'chi', true)],
    ['simple sequence chi 234p', meld('234p', 'chi', true)],
    ['simple triplet pon 5p', meld('555p', 'pon', true)],
    ['malformed chi 124m', { tiles: hand('124m'), open: true, type: 'chi' }],
    ['chi labelled pon', { tiles: hand('123m'), open: true, type: 'pon' }],
    ['missing tiles', { open: true, type: 'pon' }],
    ['four-tile chi', { tiles: hand('1234m'), open: true, type: 'chi' }],
  ];
  for (const [name, bad] of invalidMelds) {
    assert.equal(isMeldCompatible(bad, 'junchan'), false, name);
    assert.equal(isMeldCompatible(bad, 'chanta'), false, name);
    for (const target of ['junchan', 'chanta']) {
      const ev = evaluateTarget({ hand: baseHand, melds: [bad] }, target);
      assert.equal(ev.eligible, false, `${name} → ${target}`);
      assert.equal(ev.shanten, Infinity, `${name} → ${target}`);
      assert.deepEqual(ev.needed, [], `${name} → ${target}`);
    }
    const state = { players: [{ hand: baseHand, melds: [bad] }] };
    const hooks = activeHooks();
    const eightWeight = hooks.onPowerDraw('8s', state);
    assert.ok(eightWeight <= 4.0, `${name}: 8s must not receive a surge (got ${eightWeight})`);
    assert.ok(eightWeight < 8.0, `${name}: 8s must stay below ×8.0`);
    const status = hooks.getStatus(state);
    assert.match(status, /Active/, name);
    assert.match(status, /6-9/, name);
    assert.doesNotMatch(status, /Junchan|Chanta/, name);
  }

  // classifyMeld rejects malformed melds instead of throwing.
  assert.equal(classifyMeld(null), null);
  assert.equal(classifyMeld({}), null);
  assert.equal(classifyMeld({ tiles: ['1m', '2m', '4m'], type: 'chi' }), null);
  assert.equal(classifyMeld({ tiles: ['1m', '2m', '3m'], type: 'pon' }), null);
  assert.equal(classifyMeld({ tiles: ['1m', '2m', '3m', '4m'], type: 'chi' }), null);
  assert.equal(classifyMeld({ tiles: ['1m', '1m', '1m', '1m'], type: 'pon' }), null);
});

test('pure Honroutou and Chinroutou waits are excluded from Junchan/Chanta surge', () => {
  // Chinroutou: four terminal triplets + terminal pair wait (1s). No terminal
  // sequence can be formed, so the pure wait is not a target tenpai wait.
  const chinHand = hand('111m 999m 111p 999p 1s');
  for (const target of ['junchan', 'chanta']) {
    const ev = evaluateTarget({ hand: chinHand, melds: [] }, target);
    assert.notEqual(ev.shanten, 0, target);
    assert.equal(ev.needed.includes('1s'), false, target);
  }
  const chinState = { players: [{ hand: chinHand, melds: [] }] };
  const chinHooks = activeHooks();
  assert.equal(chinHooks.onPowerDraw('1s', chinState), 1.0);
  assert.doesNotMatch(chinHooks.getStatus(chinState), /tenpai/);

  // Honroutou: terminal triplets + honor pair wait (1z). The completed hand
  // would have no terminal sequence, so the 1z wait gets no ×3.0 surge.
  const honHand = hand('111m 999m 111p 999p 1z');
  const honEval = evaluateTarget({ hand: honHand, melds: [] }, 'chanta');
  assert.notEqual(honEval.shanten, 0);
  assert.equal(honEval.needed.includes('1z'), false);
  const honState = { players: [{ hand: honHand, melds: [] }] };
  const honHooks = activeHooks();
  assert.equal(honHooks.onPowerDraw('1z', honState), 1.0);
  assert.doesNotMatch(honHooks.getStatus(honState), /tenpai/);

  // Control: a hand with terminal sequences is accepted as target tenpai.
  const legal = evaluateTarget({ hand: hand('123m 789m 123p 789s 1s'), melds: [] }, 'junchan');
  assert.equal(legal.shanten, 0);
  assert.deepEqual(legal.needed, ['1s']);
});

test('normal-type Flow stays at 0; draw/status/settlement hooks are read-only and preserve conservation', () => {
  const persistent = { suzuOpponentPoints: 30001 };
  const state = createMatchState({ seed: 33 });
  state.powers = new PowerDispatcher();
  const hooks = createSuzuHooks(SEAT, persistent);
  state.powers.register(SEAT, hooks);
  state.dealer = 0;
  state.bakaze = 1;
  state.kyoku = 0;
  state.totalRounds = 8;
  state.scores = [25000, 25000, 25000, 25000];
  state.flow.setMode(SEAT, 'normal');
  setupDeadWall(state);
  dealHands(state);

  assert.equal(state.flow.isNormal(SEAT), true);
  assert.equal(state.flow.get(SEAT), 0);
  const poolBefore = { ...state.pool.counts };
  const handsBefore = state.players.map((p) => [...p.hand]);
  const scoresBefore = [...state.scores];
  const deadBefore = [...state.deadWall];

  for (const tile of ALL_TILE_CODES) hooks.onPowerDraw(tile, state);
  hooks.getStatus(state);
  hooks.getHudAdvice(state);
  hooks.isPowerActive(state);
  state.powers.computeDrawWeights(SEAT, state, {});
  hooks.onSettlement({ type: 'tsumo', winner: 2, points: 8000 });
  hooks.onSettlement({ type: 'ron', winner: 1, from: 0, points: 3900 });

  assert.deepEqual(state.pool.counts, poolBefore);
  assert.deepEqual(
    state.players.map((p) => [...p.hand]),
    handsBefore
  );
  assert.deepEqual([...state.scores], scoresBefore);
  assert.deepEqual([...state.deadWall], deadBefore);
  assert.equal(state.flow.get(SEAT), 0);
  assert.equal(state.flow.isNormal(SEAT), true);
  assert.equal(persistent.suzuOpponentPoints, 30001 + 8000 + 3900);
  const partitions = [
    ...state.players.flatMap((p) => [p.hand, p.discards, ...p.melds.map((m) => m.tiles)]),
    state.deadWall,
  ];
  assert.deepEqual(state.pool.audit(partitions), []);
});

test('seeded weighted draws stay deterministic and conserve all 136 tiles', () => {
  const makeTable = () => {
    const table = createTable({
      seed: 77,
      nSeats: 4,
      roster: [[0, (seat) => createSuzuHooks(seat, { suzuOpponentPoints: 30001 })]],
    });
    setup(table.state);
    return table;
  };
  const a = makeTable();
  const b = makeTable();
  assert.deepEqual(weightsSnapshot(a.state, 0), weightsSnapshot(b.state, 0));

  const runA = runRounds(a.state, [0, 1, 2, 3], 2);
  const runB = runRounds(b.state, [0, 1, 2, 3], 2);
  assert.ok(runA.turns > 0);
  assert.equal(runA.turns, runB.turns);
  assert.deepEqual(
    runA.log.map((e) => [e.seat, e.drawn, e.discarded]),
    runB.log.map((e) => [e.seat, e.drawn, e.discarded])
  );
  assert.deepEqual(a.state.pool.counts, b.state.pool.counts);
  assert.equal(a.state.flow.get(0), 0);
  assert.equal(b.state.flow.get(0), 0);

  for (const table of [a, b]) {
    assert.deepEqual(auditProblems(table.state), []);
    let total = table.state.pool.total() + table.state.deadWall.length;
    for (const p of table.state.players) {
      total += p.hand.length + p.discards.length;
      for (const m of p.melds) total += m.tiles.length;
    }
    total += Object.keys(table.state.pool.slots).length;
    assert.equal(total, 136);
  }
});
