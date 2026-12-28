// rosters/suzu.js — Suzu Ueshige (Himematsu, normal-type).
// Archetype: Threshold-Triggered Trajectory Shaper — Explosion (6–9 Surge /
// Junchan–Chanta).
//
// type: 'normal' — a pure passive outside the Flow economy: no gauge, no
// tiers, no cost, no manual activation. Flow stays pinned at 0.
//
// Dormant:
//   - Suzu starts the match inactive. Every tile (and every panel of a live
//     draw) has neutral weight ×1.0.
//   - A persistent counter accumulates the points won by OTHER players on
//     settled hands: Ron, Tsumo, each winner in a Double Ron, and Nagashi
//     Mangan. Suzu's own wins and exhaustive-draw noten exchanges are
//     ignored. The counter lives in persistent state (`suzuOpponentPoints`)
//     and survives every hand of the match.
//   - Once the opponent-won total is strictly greater than 30,000 it awakens
//     and stays active for the rest of the match.
//
// Active draft weights (multiplicative layers, read-only):
//   1. High-Number Bias: every number tile 6–9 (Manzu/Pinzu/Souzu) draws at
//      ×2.0; 1–5 and honors stay ×1.0 at this layer.
//   2. Hand-Advancing Bonus: a 6–9 tile that advances Suzu's current hand
//      (reduces shanten or completes tenpai, accounting for closed tiles and
//      open/closed melds) is further ×2.0, i.e. ×4.0 total with layer 1.
//   3. Junchan / Chanta Completion Surge: when the hand is 1-shanten or
//      tenpai toward Junchan or Chanta (locked melds must be legal for the
//      target; a completed hand must contain a terminal sequence 123/789, so
//      pure Honroutou/Chinroutou are excluded):
//        - 1-shanten: every tile needed to reach target tenpai is ×2.0.
//        - tenpai: every winning wait that completes the target is ×3.0.
//      This stacks with layers 1 and 2. A needed 7/8/9 that advances the hand
//      therefore draws at ×8.0 (1-shanten) / ×12.0 (tenpai); 6 can never be
//      needed for Junchan/Chanta, so it caps at ×4.0.
//
// The hook only reads state and returns draw weights/status strings. It never
// mutates the pool, hands, scores or RNG. Only the persistent opponent-point
// accumulator is written, on settlement.
const { norm } = require('../../tiles');
const { hairiOf } = require('../trajectoryPlanner');

const SUZU_THRESHOLD = 30000;
const HIGH_NUMBER_BOOST = 2.0;
const ADVANCING_BOOST = 2.0;
const SURGE_ONE_SHANTEN = 2.0;
const SURGE_TENPAI = 3.0;

const SUITS = Object.freeze(['m', 'p', 's']);
const HONOR_SUITS = Object.freeze(['z']);
const TERMINAL_NUMBERS = Object.freeze([1, 9]);
const ALL_KINDS = Object.freeze([
  ...SUITS.flatMap((suit) => Array.from({ length: 9 }, (_, i) => `${i + 1}${suit}`)),
  ...Array.from({ length: 7 }, (_, i) => `${i + 1}z`),
]);

// ---------- Pure tile / meld helpers ----------

// High-number tile detection: 6m–9m, 6p–9p, 6s–9s. Aka fives normalize to 5
// and are therefore not high-number tiles.
function isHighNumberTile(tile) {
  if (typeof tile !== 'string') return false;
  const kind = norm(tile);
  const m = /^([1-9])([mps])$/.exec(kind);
  return !!m && Number(m[1]) >= 6;
}

// Classify a locked meld from its tiles, without reference to Junchan/Chanta.
// Accepts a sequence (same suit, three consecutive numbers), a triplet (three
// identical tiles), or a quad/kan (four identical tiles). Any malformed meld
// (missing tiles, wrong length, mismatched type or non-consecutive "chi")
// returns null so callers reject it.
function classifyMeld(meld) {
  if (!meld || !Array.isArray(meld.tiles)) return null;
  const raw = meld.tiles;
  if (raw.length !== 3 && raw.length !== 4) return null;
  const tiles = [];
  for (const tile of raw) {
    if (typeof tile !== 'string') return null;
    const kind = norm(tile);
    if (!/^[1-9][mpsz]$/.test(kind)) return null;
    tiles.push(kind);
  }
  const type = typeof meld.type === 'string' ? meld.type.toLowerCase() : '';
  if (raw.length === 3) {
    const sorted = [...tiles].sort();
    if (sorted[0] === sorted[1] && sorted[1] === sorted[2]) {
      if (type === 'chi' || type === 'sequence') return null;
      return { kind: 'triplet', tile: sorted[0], tiles: sorted, sequence: false };
    }
    if (tiles.some((t) => t[1] === 'z')) return null;
    if (tiles[0][1] !== tiles[1][1] || tiles[1][1] !== tiles[2][1]) return null;
    const nums = tiles.map((t) => Number(t[0])).sort((a, b) => a - b);
    if (nums[1] !== nums[0] + 1 || nums[2] !== nums[1] + 1) return null;
    if (type === 'pon' || type.includes('kan')) return null;
    return {
      kind: 'sequence',
      tiles: nums.map((n) => `${n}${tiles[0][1]}`),
      sequence: true,
    };
  }
  // Four tiles: only a quad / kan of one identical kind is legal.
  if (!(tiles[0] === tiles[1] && tiles[1] === tiles[2] && tiles[2] === tiles[3])) return null;
  if (type === 'chi' || type === 'pon' || type === 'sequence') return null;
  const sorted = [...tiles].sort();
  return { kind: 'quad', tile: sorted[0], tiles: sorted, sequence: false };
}

function isTerminalSequenceInfo(info) {
  if (!info || !info.sequence) return false;
  const nums = info.tiles.map((t) => Number(t[0]));
  return (nums[0] === 1 && nums[1] === 2 && nums[2] === 3) || (nums[0] === 7 && nums[1] === 8 && nums[2] === 9);
}

// Is this locked meld legal for the target yaku?
//   Junchan: only 123/789 sequences and terminal triplets/quads (1/9).
//   Chanta:  the same plus honor triplets/quads.
function isMeldCompatible(meld, target) {
  const targetId = target === 'junchan' ? 'junchan' : 'chanta';
  const info = classifyMeld(meld);
  if (!info) return false;
  if (info.sequence) return isTerminalSequenceInfo(info);
  const tile = info.tile;
  const suffix = tile[1];
  const number = Number(tile[0]);
  if (suffix === 'z') return targetId === 'chanta';
  return number === 1 || number === 9;
}

function terminalSequenceInfo(tiles) {
  return { kind: 'sequence', tiles, sequence: true };
}

function terminalTripletInfo(tiles) {
  return { kind: 'triplet', tiles, sequence: false };
}

// Allowed sets and pairs for each target. Only terminal sequences (123/789),
// terminal triplets (1/9) and — for Chanta — honor triplets are legal sets.
const TARGET_SPECS = (() => {
  const sequences = [];
  const terminalTriplets = [];
  const terminalPairs = [];
  const honorTriplets = [];
  const honorPairs = [];
  for (const suit of SUITS) {
    sequences.push(terminalSequenceInfo([`1${suit}`, `2${suit}`, `3${suit}`]));
    sequences.push(terminalSequenceInfo([`7${suit}`, `8${suit}`, `9${suit}`]));
    for (const n of TERMINAL_NUMBERS) {
      terminalTriplets.push(terminalTripletInfo([`${n}${suit}`, `${n}${suit}`, `${n}${suit}`]));
      terminalPairs.push(`${n}${suit}`);
    }
  }
  for (const suit of HONOR_SUITS) {
    for (let n = 1; n <= 7; n++) {
      honorTriplets.push(terminalTripletInfo([`${n}${suit}`, `${n}${suit}`, `${n}${suit}`]));
      honorPairs.push(`${n}${suit}`);
    }
  }
  return {
    junchan: {
      sets: [...sequences, ...terminalTriplets],
      pairs: terminalPairs,
    },
    chanta: {
      sets: [...sequences, ...terminalTriplets, ...honorTriplets],
      pairs: [...terminalPairs, ...honorPairs],
    },
  };
})();

// Precompute (lazily, cached) the tile-count vectors of all legal concealed
// completions for a target with `setCount` sets plus one pair. Each candidate
// is `{ entries: [[kind, count], ...], hasSequence }`, respecting the
// four-copy limit of every tile kind.
const setComboCache = new Map();
const completionCache = new Map();

function addSetCounts(counts, info) {
  for (const tile of info.tiles) {
    if ((counts.get(tile) || 0) + 1 > 4) return false;
  }
  for (const tile of info.tiles) counts.set(tile, (counts.get(tile) || 0) + 1);
  return true;
}

function removeSetCounts(counts, info) {
  for (const tile of info.tiles) {
    const next = (counts.get(tile) || 0) - 1;
    if (next <= 0) counts.delete(tile);
    else counts.set(tile, next);
  }
}

function generateSetCombos(targetId, setCount) {
  const key = `${targetId}:${setCount}`;
  if (setComboCache.has(key)) return setComboCache.get(key);
  const sets = TARGET_SPECS[targetId].sets;
  const out = [];
  const counts = new Map();
  function rec(startIndex, remaining, hasSequence) {
    if (remaining === 0) {
      out.push({ counts: new Map(counts), hasSequence });
      return;
    }
    for (let i = startIndex; i < sets.length; i++) {
      const info = sets[i];
      if (!addSetCounts(counts, info)) continue;
      rec(i, remaining - 1, hasSequence || info.sequence);
      removeSetCounts(counts, info);
    }
  }
  rec(0, setCount, false);
  setComboCache.set(key, out);
  return out;
}

function getCompletions(targetId, setCount, needsSequence) {
  const key = `${targetId}:${setCount}:${needsSequence ? 'seq' : 'any'}`;
  if (completionCache.has(key)) return completionCache.get(key);
  const combos = generateSetCombos(targetId, setCount);
  const pairs = TARGET_SPECS[targetId].pairs;
  const unique = new Map();
  for (const combo of combos) {
    if (needsSequence && !combo.hasSequence) continue;
    for (const pairKind of pairs) {
      const counts = new Map(combo.counts);
      const pairCount = (counts.get(pairKind) || 0) + 2;
      if (pairCount > 4) continue;
      counts.set(pairKind, pairCount);
      const entries = [...counts.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      const entryKey = entries.map(([k, c]) => `${k}:${c}`).join(',');
      if (!unique.has(entryKey)) unique.set(entryKey, { entries, hasSequence: combo.hasSequence });
    }
  }
  const list = [...unique.values()];
  completionCache.set(key, list);
  return list;
}

function playerParts(input, meldsOverride) {
  if (Array.isArray(input)) {
    return {
      hand: input.filter((t) => typeof t === 'string'),
      melds: Array.isArray(meldsOverride) ? meldsOverride : [],
    };
  }
  const player = input && typeof input === 'object' ? input : {};
  return {
    hand: Array.isArray(player.hand) ? player.hand.filter((t) => typeof t === 'string') : [],
    melds: Array.isArray(player.melds) ? player.melds : [],
  };
}

function countTiles(tiles) {
  const counts = new Map();
  for (const tile of tiles) {
    const kind = norm(tile);
    counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  return counts;
}

// Evaluate a hand/player toward a Junchan or Chanta completion.
// Returns { target, eligible, shanten, needed }:
//   - eligible: every locked meld is legal for the target and a completion
//     exists (a terminal sequence is required when no locked meld supplies one).
//   - shanten: standard draw count to reach target tenpai (0 = target tenpai,
//     1 = target 1-shanten, -1 = already a completed target hand). Infinity
//     when the target is disqualified.
//   - needed: normalized tile kinds whose draw advances the target by one
//     shanten step; at shanten 0 these are the target-winning waits, at
//     shanten 1 the tiles that reach target tenpai.
function evaluateTarget(input, target, meldsOverride) {
  const targetId = target === 'junchan' ? 'junchan' : 'chanta';
  const { hand, melds } = playerParts(input, meldsOverride);
  const result = { target: targetId, eligible: false, shanten: Infinity, needed: [] };
  if (melds.length > 4) return result;

  const lockedCounts = new Map();
  let lockedHasSequence = false;
  for (const meld of melds) {
    const info = classifyMeld(meld);
    if (!info) return result;
    if (!isMeldCompatible(meld, targetId)) return result;
    if (isTerminalSequenceInfo(info)) lockedHasSequence = true;
    for (const tile of info.tiles) {
      lockedCounts.set(tile, (lockedCounts.get(tile) || 0) + 1);
    }
  }

  const setCount = 4 - melds.length;
  const needsSequence = !lockedHasSequence;
  const candidates = getCompletions(targetId, setCount, needsSequence);
  if (!candidates.length) return result;

  const handCounts = countTiles(hand);
  const concealedLength = 3 * setCount + 2;
  let bestDeficit = Infinity;
  let bestCandidates = [];
  for (const candidate of candidates) {
    let valid = true;
    for (const [kind, count] of candidate.entries) {
      if ((lockedCounts.get(kind) || 0) + count > 4) {
        valid = false;
        break;
      }
    }
    if (!valid) continue;
    let overlap = 0;
    for (const [kind, count] of candidate.entries) {
      overlap += Math.min(count, handCounts.get(kind) || 0);
    }
    const deficit = concealedLength - overlap;
    if (deficit < bestDeficit) {
      bestDeficit = deficit;
      bestCandidates = [candidate];
    } else if (deficit === bestDeficit) {
      bestCandidates.push(candidate);
    }
  }
  if (!Number.isFinite(bestDeficit)) return result;

  const neededSet = new Set();
  for (const candidate of bestCandidates) {
    for (const [kind, count] of candidate.entries) {
      if (count > (handCounts.get(kind) || 0)) neededSet.add(kind);
    }
  }
  result.eligible = true;
  result.shanten = bestDeficit - 1;
  result.needed = [...neededSet].sort();
  return result;
}

// 13-tile-equivalent analysis hand: concealed tiles plus each meld as a
// three-tile complete set (a kan has four physical tiles but is still one set).
function reconstructAnalysisHand(input, meldsOverride) {
  const { hand, melds } = playerParts(input, meldsOverride);
  const tiles = hand.map(norm);
  for (const meld of melds) {
    if (!meld || !Array.isArray(meld.tiles)) continue;
    const physical = meld.tiles.filter((t) => typeof t === 'string').map(norm);
    for (const tile of physical.slice(0, 3)) tiles.push(tile);
  }
  return tiles;
}

// Normalized kinds that advance the current hand under the standard shanten
// definition (reduce shanten, reach tenpai, or win from tenpai), accounting for
// closed tiles and open/closed melds.
function advancingKindsForPlayer(input, meldsOverride) {
  const analysis = reconstructAnalysisHand(input, meldsOverride);
  const out = new Set();
  if (!analysis.length) return out;
  try {
    const hairi = hairiOf(analysis);
    if (hairi && hairi.wait) {
      for (const kind of Object.keys(hairi.wait)) out.add(norm(kind));
    }
  } catch {
    // A malformed hand has no usable advancing set.
  }
  return out;
}

// Full hand analysis shared by the draw hook and HUD:
//   { advancing: Set, surgeByTile: Map(kind -> multiplier), junchan, chanta,
//     mode: { key, target, stage } }
function analyzeHand(input, meldsOverride) {
  const junchan = evaluateTarget(input, 'junchan', meldsOverride);
  const chanta = evaluateTarget(input, 'chanta', meldsOverride);
  const surgeByTile = new Map();
  const recordSurge = (evaluation, multiplier) => {
    if (!evaluation.eligible) return;
    if (evaluation.shanten !== 0 && evaluation.shanten !== 1) return;
    if (multiplier <= 1) return;
    for (const kind of evaluation.needed) {
      surgeByTile.set(kind, Math.max(surgeByTile.get(kind) || 1, multiplier));
    }
  };
  recordSurge(junchan, junchan.shanten === 0 ? SURGE_TENPAI : SURGE_ONE_SHANTEN);
  recordSurge(chanta, chanta.shanten === 0 ? SURGE_TENPAI : SURGE_ONE_SHANTEN);

  const stageOf = (evaluation) => {
    if (!evaluation.eligible) return null;
    if (evaluation.shanten === 0) return 'tenpai';
    if (evaluation.shanten === 1) return '1-shanten';
    return null;
  };
  const jStage = stageOf(junchan);
  const cStage = stageOf(chanta);
  let mode = { key: 'general', target: null, stage: null };
  if (jStage === 'tenpai') mode = { key: 'junchan-tenpai', target: 'junchan', stage: 'tenpai' };
  else if (cStage === 'tenpai') mode = { key: 'chanta-tenpai', target: 'chanta', stage: 'tenpai' };
  else if (jStage === '1-shanten') mode = { key: 'junchan-1shanten', target: 'junchan', stage: '1-shanten' };
  else if (cStage === '1-shanten') mode = { key: 'chanta-1shanten', target: 'chanta', stage: '1-shanten' };

  return {
    advancing: advancingKindsForPlayer(input, meldsOverride),
    surgeByTile,
    junchan,
    chanta,
    mode,
  };
}

// Pure weight computation for an analyzed hand (exposed for tests/tools).
function drawWeightForAnalysis(tile, analysis, active = true) {
  if (!active) return 1.0;
  if (typeof tile !== 'string') return 1.0;
  const kind = norm(tile);
  const high = isHighNumberTile(tile);
  const surge = (analysis && analysis.surgeByTile && analysis.surgeByTile.get(kind)) || 1.0;
  let weight = 1.0;
  if (high) weight *= HIGH_NUMBER_BOOST;
  // Target-needed tiles are inherently hand-advancing; general advancing
  // tiles are the standard-shanten set.
  const advances = !!(analysis && analysis.advancing && analysis.advancing.has(kind)) || surge > 1.0;
  if (high && advances) weight *= ADVANCING_BOOST;
  if (surge > 1.0) weight *= surge;
  return weight;
}

// ---------- Persistent accumulator / HUD helpers ----------

function readOpponentPoints(persistent) {
  const value = persistent && persistent.suzuOpponentPoints;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function isSuzuActive(persistent) {
  return readOpponentPoints(persistent) > SUZU_THRESHOLD;
}

function formatPoints(points) {
  return Math.round(points).toLocaleString('en-US');
}

const DRAW_RESULT_TYPES = new Set([
  'draw',
  'exhaustive',
  'exhaustive-draw',
  'ryuukyoku',
  'abort',
  'abortive',
  'abortive-draw',
  'noten',
]);

// Opponent wins settled on this result that should feed the threshold counter.
function settledOpponentWins(result, seat) {
  if (!result || typeof result !== 'object') return [];
  const type = typeof result.type === 'string' ? result.type.toLowerCase() : '';
  if (DRAW_RESULT_TYPES.has(type)) return [];
  const wins = [];
  const pushWin = (winner, points) => {
    if (!Number.isInteger(winner) || winner === seat) return;
    const value = typeof points === 'number' && Number.isFinite(points) && points > 0 ? points : 0;
    wins.push(value);
  };
  if (Array.isArray(result.winners) && !Number.isInteger(result.winner)) {
    for (const entry of result.winners) {
      if (Number.isInteger(entry)) {
        pushWin(entry, result.points);
      } else if (entry && typeof entry === 'object') {
        const winner = Number.isInteger(entry.winner) ? entry.winner : entry.seat;
        const points = typeof entry.points === 'number' ? entry.points : result.points;
        pushWin(winner, points);
      }
    }
  } else if (Number.isInteger(result.winner)) {
    pushWin(result.winner, result.points);
  }
  return wins;
}

function createSuzuHooks(seat, persistent = {}) {
  const p = persistent && typeof persistent === 'object' ? persistent : {};
  if (typeof p.suzuOpponentPoints !== 'number' || !Number.isFinite(p.suzuOpponentPoints)) {
    p.suzuOpponentPoints = 0;
  }
  let cachedKey = '';
  let cachedAnalysis = null;

  function isActive() {
    return isSuzuActive(p);
  }

  function analysisForState(state) {
    const player = state && state.players && state.players[seat];
    const hand = (player && Array.isArray(player.hand) ? player.hand : []).filter((t) => typeof t === 'string');
    const melds = player && Array.isArray(player.melds) ? player.melds : [];
    const key =
      hand.map(norm).sort().join(',') +
      '|' +
      melds
        .map((m) => `${(m && m.type) || ''}:${m && Array.isArray(m.tiles) ? m.tiles.map(norm).sort().join(',') : '?'}`)
        .join(';');
    if (key !== cachedKey) {
      cachedKey = key;
      cachedAnalysis = analyzeHand({ hand, melds });
    }
    return cachedAnalysis || analyzeHand({ hand, melds });
  }

  function statusFor(state) {
    if (!isActive()) {
      return `Inactive — ${formatPoints(readOpponentPoints(p))}/30,000 opponent points`;
    }
    const analysis = analysisForState(state);
    const mode = analysis.mode.key;
    if (mode === 'junchan-tenpai') return 'Active — Junchan tenpai boost';
    if (mode === 'junchan-1shanten') return 'Active — Junchan 1-shanten boost';
    if (mode === 'chanta-tenpai') return 'Active — Chanta tenpai boost';
    if (mode === 'chanta-1shanten') return 'Active — Chanta 1-shanten boost';
    return 'Active — 6-9 Surge';
  }

  function adviceFor(state) {
    if (!isActive()) {
      const points = formatPoints(readOpponentPoints(p));
      return `Dormant: no draw bonus yet. Suzu awakens permanently once opponents have won more than 30,000 points (${points}/30,000).`;
    }
    const mode = analysisForState(state).mode.key;
    if (mode === 'junchan-tenpai') {
      return 'Active — Junchan tenpai boost: needed winning waits draw at ×3.0, stacking with 6–9 and advancing bonuses (×12.0 on a waiting 7/8/9).';
    }
    if (mode === 'junchan-1shanten') {
      return 'Active — Junchan 1-shanten boost: tiles needed to reach Junchan tenpai draw at ×2.0, stacking with 6–9 and advancing bonuses (×8.0 on a needed 7/8/9).';
    }
    if (mode === 'chanta-tenpai') {
      return 'Active — Chanta tenpai boost: needed winning waits draw at ×3.0, stacking with 6–9 and advancing bonuses (×12.0 on a waiting 7/8/9).';
    }
    if (mode === 'chanta-1shanten') {
      return 'Active — Chanta 1-shanten boost: tiles needed to reach Chanta tenpai draw at ×2.0, stacking with 6–9 and advancing bonuses (×8.0 on a needed 7/8/9).';
    }
    return 'Active — 6-9 Surge: number tiles 6–9 draw at ×2.0, and advancing 6–9 tiles draw at ×4.0.';
  }

  function onSettlement(result) {
    const before = isActive();
    const wins = settledOpponentWins(result, seat);
    for (const points of wins) p.suzuOpponentPoints += points;
    const activatedNow = !before && isActive();
    return { suzuActivated: activatedNow };
  }

  return {
    seat,
    meta: {
      type: 'normal',
      name: 'Suzu Ueshige',
      school: 'Himematsu',
      passiveName: 'Explosion — 6–9 Surge / Junchan–Chanta',
      tiers: {},
    },
    getTierInfo() {
      return [];
    },

    // Phase 2: dormant → neutral ×1.0; active → multiplicative layers.
    onPowerDraw(tile, state) {
      if (!isActive()) return 1.0;
      if (typeof tile !== 'string') return 1.0;
      const analysis = analysisForState(state);
      return drawWeightForAnalysis(tile, analysis, true);
    },

    // Phase 3: accumulate opponent-won points across the whole match.
    onSettlement(result) {
      return onSettlement(result);
    },

    isPowerActive() {
      return isActive();
    },

    getStatus(state) {
      return statusFor(state);
    },

    getHudAdvice(state) {
      return adviceFor(state);
    },

    _state: () => ({
      opponentPoints: readOpponentPoints(p),
      active: isActive(),
      threshold: SUZU_THRESHOLD,
      mode: isActive() && cachedAnalysis ? cachedAnalysis.mode.key : null,
    }),
  };
}

module.exports = {
  createSuzuHooks,
  isHighNumberTile,
  classifyMeld,
  isMeldCompatible,
  evaluateTarget,
  analyzeHand,
  advancingKindsForPlayer,
  reconstructAnalysisHand,
  getCompletions,
  drawWeightForAnalysis,
  readOpponentPoints,
  isSuzuActive,
  settledOpponentWins,
  SUZU: {
    SUZU_THRESHOLD,
    HIGH_NUMBER_BOOST,
    ADVANCING_BOOST,
    SURGE_ONE_SHANTEN,
    SURGE_TENPAI,
    ALL_KINDS,
  },
};
