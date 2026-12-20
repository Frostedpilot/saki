// rosters/koromo-normal.js — Koromo Amae (normal-type Lunar Clock variant).
// type: 'normal' — always-on passive outside the Flow economy: no gauge,
// no tiers, no cost.
//
// Lunar clock:
//   One 8-hand lunar cycle repeats for the whole match, advancing on every
//   physical hand including dealer repeats and overtime. Phase maxima are
//   linear 0 → 1 → 0 in 0.25 steps, then wrap:
//     hand 1 new moon 0, 2 waxing crescent .25, 3 first quarter .5,
//     4 waxing gibbous .75, 5 full moon 1, 6 waning gibbous .75,
//     7 last quarter .5, 8 waning crescent .25, 9 new moon 0, ...
//
// Clouding the moon:
//   Every committed call/meld by another seat dims the current hand's
//   illumination. The cloud factor is linear: 4 opponent calls reduce it to
//   0.5 of the phase maximum, and it cannot fall below that 0.5 floor:
//     effective L = phaseMax * max(0.5, 1 - calls / 8)
//
// Self draw weights (Koromo):
//   - Shanten-advancing tiles: 1 + 1.5 * L
//   - Winning waits:           1 + 4.0 * L
//   - When live wall <= 14, winning waits also multiply by (1 + 2.0 * L),
//     so a full-moon final wait is 5 * 3 = 15.0 (baseline 1.0 at new moon).
//   - When L > 0.3, high-value tiles also draw toward value:
//     active dora kinds, any red five, dragons, round wind and seat wind.
//     A high-value tile is multiplied by (1 + L) when it advances/wins, or
//     gets weight max(base, 1 + L) while building value. At or below the
//     threshold the bias is off.
//
// Opponent field effect:
//   Other seats draw useless tiles (not in their current shanten-reducing /
//   winning wait set) more often: weight * (1 + 1.0 * L). All L effects use
//   the clouded effective illumination for the current hand.
//
// Haitei anchor (locked):
//   Once live wall < 20 and Koromo is tenpai, her best live winning wait is
//   pinned into the engine's `state.haiteiAnchor` reservation; the last live
//   tile is guaranteed to be that tile. The anchor is locked for the hand:
//   if she changes wait/hand afterward, the anchor tile does not change.
//   The anchor tile is suppressed for opponents (engine reservation) and
//   for Koromo herself until the final live tile.
const { norm, DORA_NEXT } = require('../../tiles');
const { shantenOf, hairiOf } = require('../trajectoryPlanner');
const { scoreHand } = require('../../scoring');

const PHASE_ILLUMINATIONS = Object.freeze([0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25]);
const PHASE_NAMES = Object.freeze([
  'New Moon',
  'Waxing Crescent',
  'First Quarter',
  'Waxing Gibbous',
  'Full Moon',
  'Waning Gibbous',
  'Last Quarter',
  'Waning Crescent',
]);

const ADVANCE_BOOST = 1.5;
const WIN_BOOST = 4.0;
const HAITEI_WALL = 14;
const HAITEI_EXTRA_BOOST = 2.0;
const HIGH_VALUE_MIN_ILLUMINATION = 0.3;
const HIGH_VALUE_BOOST = 1.0;
const OPPONENT_USELESS_BOOST = 1.0;
const CLOUD_CALLS_FOR_HALF = 4;
const MIN_CLOUD_FACTOR = 0.5;
const ANCHOR_WALL_BELOW = 20;

const RED_RE = /^0[mps]$/;
const FIVE_RE = /^5[mps]$/;

function normalizeHandNumber(handNumber) {
  const n = Number.isFinite(handNumber) ? Math.floor(handNumber) : 1;
  return Math.max(1, n);
}

function phaseIndexForHand(handNumber) {
  return (normalizeHandNumber(handNumber) - 1) % PHASE_ILLUMINATIONS.length;
}

function lunarPhaseForHand(handNumber) {
  const index = phaseIndexForHand(handNumber);
  return {
    index,
    name: PHASE_NAMES[index],
    maxIllumination: PHASE_ILLUMINATIONS[index],
  };
}

function phaseMaxIllumination(handNumber) {
  return PHASE_ILLUMINATIONS[phaseIndexForHand(handNumber)];
}

function lunarPhaseName(handNumber) {
  return PHASE_NAMES[phaseIndexForHand(handNumber)];
}

function cloudFactorForCalls(opponentCalls) {
  const calls = Number.isFinite(opponentCalls) ? Math.max(0, Math.floor(opponentCalls)) : 0;
  const perCallLoss = (1 - MIN_CLOUD_FACTOR) / CLOUD_CALLS_FOR_HALF;
  return Math.max(MIN_CLOUD_FACTOR, 1 - calls * perCallLoss);
}

function effectiveIllumination(handNumber, opponentCalls = 0) {
  return phaseMaxIllumination(handNumber) * cloudFactorForCalls(opponentCalls);
}

function isRedTile(tile) {
  return typeof tile === 'string' && RED_RE.test(tile);
}

function activeDoraKinds(state) {
  const indicators = (state && (state.doraIndicators || state.doraInd)) || [];
  return indicators.filter((ind) => typeof ind === 'string' && ind).map((ind) => norm(DORA_NEXT(ind)));
}

function windNumber(value) {
  if (Number.isInteger(value) && value >= 1 && value <= 4) return value;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (/^[1-4]z$/.test(s)) return parseInt(s[0], 10);
    if (s.startsWith('e')) return 1;
    if (s.startsWith('s')) return 2;
    if (s.startsWith('w')) return 3;
    if (s.startsWith('n')) return 4;
  }
  return null;
}

function bakazeNumber(state) {
  return windNumber(state && state.bakaze) || 1;
}

function jikazeNumber(state, seat) {
  const p = state && state.players && state.players[seat];
  const fromPlayer = windNumber(p && p.wind);
  if (fromPlayer) return fromPlayer;
  const fromState = windNumber(state && state.jikaze);
  if (fromState) return fromState;
  const dealer = state && Number.isInteger(state.dealer) ? state.dealer : 0;
  return ((seat - dealer + 4) % 4) + 1;
}

function isYakuhaiKind(kind, state, seat) {
  if (kind === '5z' || kind === '6z' || kind === '7z') return true;
  if (kind === `${bakazeNumber(state)}z`) return true;
  return kind === `${jikazeNumber(state, seat)}z`;
}

function isHighValueTile(tile, state, seat) {
  if (typeof tile !== 'string' || !tile) return false;
  if (isRedTile(tile)) return true;
  const kind = norm(tile);
  if (activeDoraKinds(state).includes(kind)) return true;
  return isYakuhaiKind(kind, state, seat);
}

// 13-tile-equivalent analysis hand (each meld counts as one 3-tile set; a kan
// is still one set even though it has four physical tiles).
function reconstructAnalysisHand(player) {
  const hand = (player && player.hand) || [];
  const tiles = hand.map(norm);
  for (const meld of (player && player.melds) || []) {
    if (!meld || !Array.isArray(meld.tiles) || !meld.tiles.length) continue;
    tiles.push(...meld.tiles.slice(0, 3).map(norm));
  }
  return tiles;
}

function waitInfoForAnalysis(analysis) {
  if (!Array.isArray(analysis) || !analysis.length) {
    return { shanten: 99, waits: new Set() };
  }
  let shanten;
  try {
    shanten = shantenOf(analysis);
  } catch {
    shanten = 99;
  }
  const waits = new Set();
  try {
    const h = hairiOf(analysis);
    if (h && h.wait) for (const k of Object.keys(h.wait)) waits.add(norm(k));
  } catch {
    // leave waits empty
  }
  return { shanten, waits };
}

function liveAnchorTileForWait(kind, pool) {
  if (!pool || typeof pool.get !== 'function') return null;
  if ((pool.get(kind) || 0) > 0) return kind;
  if (FIVE_RE.test(kind)) {
    const aka = kind.replace(/^5/, '0');
    if ((pool.get(aka) || 0) > 0) return aka;
  }
  return null;
}

function waitHan(player, state, seat, winCode) {
  try {
    const ctx = {
      dora: activeDoraKinds(state),
      bakaze: bakazeNumber(state),
      jikaze: jikazeNumber(state, seat),
      riichi: !!(player && player.riichi),
      doubleRiichi: !!(player && player.doubleRiichi),
      ippatsu: false,
      kanFlag: false,
      lastFlag: true, // the anchored final live tile is a Haitei/Houtei win
      tenhou: false,
    };
    const r = scoreHand([...(player.hand || []), winCode], player.melds || [], winCode, true, ctx);
    if (!r || !r.isAgari) return 0;
    return (r.yakuman || 0) * 100 + (r.han || 0);
  } catch {
    return 0;
  }
}

// Choose the best live winning wait to pin as the final live tile.
function selectAnchorTile(player, state, seat) {
  if (!player || !state || !state.pool) return null;
  const analysis = reconstructAnalysisHand(player);
  if (analysis.length < 13) return null;
  const info = waitInfoForAnalysis(analysis);
  if (info.shanten > 0) return null;
  if (!info.waits.size) return null;
  const candidates = [];
  for (const kind of Array.from(info.waits).sort()) {
    const code = liveAnchorTileForWait(kind, state.pool);
    if (!code) continue;
    candidates.push({
      code,
      han: waitHan(player, state, seat, code),
      high: isHighValueTile(code, state, seat) ? 1 : 0,
    });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.han - a.han || b.high - a.high || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return candidates[0].code;
}

function createKoromoNormalHooks(seat, persistent = {}) {
  const p = persistent && typeof persistent === 'object' ? persistent : {};
  if (!Number.isInteger(p.koromoNormalHands)) p.koromoNormalHands = 0;
  p.koromoNormalHands++;
  const handNumber = p.koromoNormalHands;
  const phase = lunarPhaseForHand(handNumber);

  let opponentCalls = 0;
  let anchorPinned = false;
  let anchorTile = null;
  let handCache = { key: '', shanten: 99, waits: new Set() };
  let fieldCache = new Map();

  function cloudFactor() {
    return cloudFactorForCalls(opponentCalls);
  }

  function illumination() {
    return phase.maxIllumination * cloudFactor();
  }

  function getHandWaitInfo(player) {
    const analysis = reconstructAnalysisHand(player);
    const key = analysis.slice().sort().join(',');
    if (key !== handCache.key) {
      const info = waitInfoForAnalysis(analysis);
      handCache = { key, shanten: info.shanten, waits: info.waits };
    }
    return handCache;
  }

  function getFieldWaitInfo(drawSeat, player) {
    const analysis = reconstructAnalysisHand(player);
    if (analysis.length < 13) return null;
    const key = analysis.slice().sort().join(',');
    const cached = fieldCache.get(drawSeat);
    if (cached && cached.key === key) return cached.info;
    const info = waitInfoForAnalysis(analysis);
    fieldCache.set(drawSeat, { key, info });
    return info;
  }

  function maybePinAnchor(state) {
    if (anchorPinned) return;
    if (!state || !state.pool || typeof state.pool.total !== 'function') return;
    if (!(state.pool.total() < ANCHOR_WALL_BELOW)) return;
    if (state.haiteiAnchor) {
      if (state.haiteiAnchor.seat === seat && state.haiteiAnchor.tile) {
        anchorPinned = true;
        anchorTile = state.haiteiAnchor.tile;
      }
      return;
    }
    const player = state.players && state.players[seat];
    if (!player) return;
    const tile = selectAnchorTile(player, state, seat);
    if (!tile) return;
    anchorPinned = true;
    anchorTile = tile;
    state.haiteiAnchor = { seat, tile, calls: 0 };
  }

  function resetForHand() {
    opponentCalls = 0;
    anchorPinned = false;
    anchorTile = null;
    handCache = { key: '', shanten: 99, waits: new Set() };
    fieldCache = new Map();
  }

  return {
    seat,
    meta: {
      type: 'normal',
      name: 'Koromo Amae (Lunar Clock)',
      school: 'Ryuumonbuchi',
      passiveName: 'Lunar Clock (Normal)',
      tiers: {},
    },
    getTierInfo() {
      return [];
    },

    // New hand (including dealer repeats): reset per-hand cloud/anchor state.
    // The lunar hand counter was advanced when the roster was instantiated.
    onPreDeal() {
      resetForHand();
    },

    // Calls by the other three seats cloud the current hand's moon.
    onOpponentCall(callingSeat) {
      if (callingSeat === seat) return;
      opponentCalls++;
    },

    // Pin the last live tile once Koromo is tenpai below 20 live tiles.
    onAnyDiscard(_tile, _discardingSeat, state) {
      maybePinAnchor(state);
    },

    onPowerDraw(tile, state) {
      if (!state || !state.players) return 1.0;
      const player = state.players[seat];
      if (!player) return 1.0;
      maybePinAnchor(state);
      const wallLeft = state.pool && typeof state.pool.total === 'function' ? state.pool.total() : 0;
      // Keep the pinned anchor copy in the wall until the final live draw.
      if (anchorPinned && anchorTile && tile === anchorTile && wallLeft > 1) return 0.0;

      const L = illumination();
      if (L <= 0) return 1.0;

      const info = getHandWaitInfo(player);
      const kind = norm(tile);
      const isWait = info.waits.has(kind);
      let weight = 1.0;
      if (isWait) {
        if (info.shanten <= 0) {
          weight = 1 + WIN_BOOST * L;
          if (wallLeft <= HAITEI_WALL) weight *= 1 + HAITEI_EXTRA_BOOST * L;
        } else {
          weight = 1 + ADVANCE_BOOST * L;
        }
      }
      if (L > HIGH_VALUE_MIN_ILLUMINATION && isHighValueTile(tile, state, seat)) {
        const valueMult = 1 + HIGH_VALUE_BOOST * L;
        if (isWait) weight *= valueMult;
        else weight = Math.max(weight, valueMult);
      }
      return weight;
    },

    // Field Enforcer: opponents draw useless (non-advancing/non-winning)
    // tiles more often, scaled by the clouded illumination.
    applyFieldAura(drawSeat, weights, state) {
      maybePinAnchor(state);
      if (drawSeat === seat || !weights) return weights;
      const L = illumination();
      if (L <= 0) return weights;
      const player = state && state.players && state.players[drawSeat];
      if (!player) return weights;
      const info = getFieldWaitInfo(drawSeat, player);
      if (!info) return weights;
      const factor = 1 + OPPONENT_USELESS_BOOST * L;
      for (const k of Object.keys(weights)) {
        if (info.waits.has(norm(k))) continue;
        const cur = weights[k];
        if (typeof cur === 'number' && cur > 0) weights[k] = cur * factor;
      }
      return weights;
    },

    isPowerActive() {
      return true;
    },

    getStatus() {
      const L = illumination();
      const parts = [`${phase.name} ${Math.round(L * 100)}%`];
      if (opponentCalls > 0) {
        parts.push(
          `${opponentCalls} call${opponentCalls === 1 ? '' : 's'} (cloud ${Math.round(cloudFactor() * 100)}%)`
        );
      }
      if (anchorPinned && anchorTile) parts.push(`Anchor ${anchorTile}`);
      return parts.join(' · ');
    },

    getHudAdvice() {
      const L = illumination();
      const valueNote = L > HIGH_VALUE_MIN_ILLUMINATION ? ' High-value dora/yakuhai bias is active.' : '';
      const cloudNote =
        opponentCalls > 0
          ? ` ${opponentCalls} opponent call${opponentCalls === 1 ? '' : 's'} cloud the moon to ${Math.round(cloudFactor() * 100)}% of its phase maximum.`
          : ' Opponent calls cloud the moon (4 calls = 50% floor).';
      const anchorNote = anchorPinned
        ? ` Haitei anchor locked to ${anchorTile}; changing wait does not move it.`
        : ' At under 20 live tiles in tenpai, the final tile locks to a winning wait.';
      return `Lunar Clock — ${phase.name} at ${Math.round(L * 100)}% illumination: draws advance and boost winning waits; opponents draw more useless tiles.${valueNote}${cloudNote}${anchorNote}`;
    },

    _state: () => ({
      hands: p.koromoNormalHands,
      handNumber,
      phaseIndex: phase.index,
      phaseName: phase.name,
      phaseIllumination: phase.maxIllumination,
      opponentCalls,
      cloudFactor: cloudFactor(),
      illumination: illumination(),
      anchorTile,
      anchorPinned,
    }),
  };
}

module.exports = {
  createKoromoNormalHooks,
  PHASE_ILLUMINATIONS,
  PHASE_NAMES,
  phaseIndexForHand,
  lunarPhaseForHand,
  phaseMaxIllumination,
  lunarPhaseName,
  cloudFactorForCalls,
  effectiveIllumination,
  activeDoraKinds,
  isHighValueTile,
  reconstructAnalysisHand,
  waitInfoForAnalysis,
  selectAnchorTile,
  KOROMO_NORMAL: {
    PHASE_ILLUMINATIONS,
    PHASE_NAMES,
    ADVANCE_BOOST,
    WIN_BOOST,
    HAITEI_WALL,
    HAITEI_EXTRA_BOOST,
    HIGH_VALUE_MIN_ILLUMINATION,
    HIGH_VALUE_BOOST,
    OPPONENT_USELESS_BOOST,
    CLOUD_CALLS_FOR_HALF,
    MIN_CLOUD_FACTOR,
    ANCHOR_WALL_BELOW,
  },
};
