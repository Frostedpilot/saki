// rosters/myeonghwa.js — Myeonghwa Choe (Rinkai, normal-type).
// Archetype: Phase 0 Slot Reserver / Trajectory Shaper — "The God of Wind".
//
// type: 'normal' — outside the Flow economy, no gauge, no tiers.
// Passive — Wind Specialization (Venter):
//   - Before the match has completed 16 physical hands (including dealer
//     repeats and overtime, i.e. hand #17 onward), Myeonghwa starts every hand
//     with three copies of her seat wind. In South round (bakaze === 2) she
//     also starts with three copies of the round wind (South) unless that is
//     already her seat wind, in which case the shared double wind is three
//     copies total (the physical four-copy limit forbids six).
//   - Her own live draws weight every wind tile (1z–4z) at x3.0.
//   - Wind God Ascendant: once more than 16 physical hands have been played
//     (hand #17 onward), the opening reservation is overridden immediately —
//     regardless of whether South round has arrived — by a weighted opening
//     deal that weights every wind tile x3.0 while sampling all 13 starting
//     tiles from the live pool. The South-round triplet guarantee is gone.
// Active — Windsong (once per hanchan):
//   - By singing, Myeonghwa boosts her luck for the rest of the current round
//     (hand): tiles that improve her hand or complete her wait draw at x2.0.
//     Wind x3.0 and luck x2.0 compose multiplicatively. The boost expires at
//     the next hand; the one-shot flag persists across the match.
const { norm } = require('../../tiles');
const { hairiOf } = require('../trajectoryPlanner');

const WIND_KINDS = Object.freeze(['1z', '2z', '3z', '4z']);
const WIND_DRAW_WEIGHT = 3.0;
const WIND_OPENING_WEIGHT = 3.0;
const OPENING_WIND_COPIES = 3;
const LUCK_BOOST = 2.0;
const ASCENSION_AFTER_HANDS = 16; // >16 physical hands => hand 17 onward
const WIND_NAMES = Object.freeze(['East', 'South', 'West', 'North']);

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

function isSouthRound(state) {
  return bakazeNumber(state) === 2;
}

function isWindKind(tile) {
  return typeof tile === 'string' && WIND_KINDS.includes(norm(tile));
}

// Phase 0 opening reservation: 3 copies of the seat wind, plus 3 copies of the
// South round wind (when the round is South and it is a different kind). A
// double wind (seat South in South) is three copies total.
function openingReservation(state, seat) {
  const seatKind = `${jikazeNumber(state, seat)}z`;
  const tiles = [seatKind, seatKind, seatKind];
  if (isSouthRound(state)) {
    const roundKind = `${bakazeNumber(state)}z`;
    if (roundKind !== seatKind) tiles.push(roundKind, roundKind, roundKind);
  }
  return tiles;
}

function openingWeights() {
  const weights = {};
  for (const kind of WIND_KINDS) weights[kind] = WIND_OPENING_WEIGHT;
  return weights;
}

function reconstructAnalysisHand(player) {
  const tiles = [];
  for (const tile of (player && player.hand) || []) {
    if (typeof tile === 'string') tiles.push(tile);
  }
  for (const meld of (player && player.melds) || []) {
    const meldTiles = meld && Array.isArray(meld.tiles) ? meld.tiles : [];
    for (const tile of meldTiles.slice(0, 3)) {
      if (typeof tile === 'string') tiles.push(tile);
    }
  }
  return tiles;
}

function usefulKindsForHand(analysis) {
  if (!Array.isArray(analysis) || analysis.length < 13) return new Set();
  try {
    const h = hairiOf(analysis);
    return new Set(Object.keys((h && h.wait) || {}).map(norm));
  } catch {
    return new Set();
  }
}

function createMyeonghwaHooks(seat, persistent = {}) {
  const p = persistent && typeof persistent === 'object' ? persistent : {};
  if (!Number.isInteger(p.myeonghwaHands)) p.myeonghwaHands = 0;
  p.myeonghwaHands++;
  if (typeof p.myeonghwaSongUsed !== 'boolean') p.myeonghwaSongUsed = false;
  if (!Number.isInteger(p.myeonghwaLuckHand)) p.myeonghwaLuckHand = -1;

  const handNumber = p.myeonghwaHands;
  let shapeSpec = null;
  let requestedTiles = [];
  let openingMode = null;
  let seatWindKind = null;
  let waitCache = { key: '', waits: new Set() };

  function ascended() {
    return handNumber > ASCENSION_AFTER_HANDS;
  }

  function songActive() {
    return p.myeonghwaLuckHand === handNumber;
  }

  function usefulKinds(state) {
    const player = state && state.players && state.players[seat];
    if (!player) return new Set();
    const analysis = reconstructAnalysisHand(player);
    const key = analysis.map(norm).sort().join(',');
    if (key !== waitCache.key) {
      waitCache = { key, waits: usefulKindsForHand(analysis) };
    }
    return waitCache.waits;
  }

  return {
    seat,
    meta: {
      type: 'normal',
      name: 'Myeonghwa Choe',
      school: 'Rinkai',
      passiveName: 'Wind Specialization (Venter)',
      tiers: {},
    },
    getTierInfo() {
      return [];
    },

    // Phase 0: reserve seat/round wind triplets before the wanpai is dealt,
    // or — from physical hand 17 onward — switch immediately to the weighted
    // 3x-wind opening deal and override the triplet/South-round guarantee.
    onPreDeal(ctx) {
      const state = ctx && ctx.state ? ctx.state : ctx;
      if (!state) return;
      seatWindKind = `${jikazeNumber(state, seat)}z`;
      if (!Array.isArray(state.dealShape)) state.dealShape = [null, null, null, null];
      if (ascended()) {
        requestedTiles = [];
        openingMode = 'weighted';
        shapeSpec = {
          mode: 'weighted',
          weights: openingWeights(),
          defaultWeight: 1.0,
        };
        state.dealShape[seat] = shapeSpec;
        return;
      }
      requestedTiles = openingReservation(state, seat);
      openingMode = 'reserved';
      // Core's harvest mode is the generic Phase 0 pre-deal reservation path
      // (reserve exact tiles from the full pool before the wanpai/other hands).
      shapeSpec = { mode: 'harvest', tiles: requestedTiles.slice() };
      state.dealShape[seat] = shapeSpec;
    },

    // Phase 2: wind tiles draw x3.0; while Windsong is active for this round,
    // hand-improving / winning tiles draw a further x2.0 (multiplicative).
    onPowerDraw(tile, state) {
      const kind = norm(tile);
      let weight = 1.0;
      if (WIND_KINDS.includes(kind)) weight *= WIND_DRAW_WEIGHT;
      if (songActive() && usefulKinds(state).has(kind)) weight *= LUCK_BOOST;
      return weight;
    },

    canActivate() {
      return !p.myeonghwaSongUsed;
    },

    // Once per hanchan: singing boosts useful/winning draws for this round.
    tryActivate() {
      if (p.myeonghwaSongUsed) return { ok: false, reason: 'already-used' };
      p.myeonghwaSongUsed = true;
      p.myeonghwaLuckHand = handNumber;
      return { ok: true, event: { type: 'WINDSONG' } };
    },

    isPowerActive() {
      return true;
    },

    getStatus(state) {
      if (songActive()) return 'Windsong active — luck boost this round';
      const song = p.myeonghwaSongUsed ? 'Song used' : 'Song ready';
      if (ascended()) return `Wind God ascendant (hand ${handNumber}) · ${song}`;
      const seatKind = jikazeNumber(state, seat);
      const seatName = WIND_NAMES[seatKind - 1];
      if (isSouthRound(state)) {
        if (seatKind === 2) return `South double wind ×3 · ${song}`;
        return `${seatName} + South wind ×3 · ${song}`;
      }
      return `${seatName} seat wind ×3 · ${song}`;
    },

    getHudAdvice(state) {
      const song = p.myeonghwaSongUsed
        ? songActive()
          ? 'Windsong luck boost is active for this round: improving/winning draws are ×2.0.'
          : 'Windsong already used this hanchan.'
        : 'Windsong ready: once per hanchan, boost improving/winning draws ×2.0 for the current round.';
      if (ascended()) {
        return `Wind God ascendant (hand ${handNumber}): opening hands and live draws weight every wind ×3.0 — the seat/round-wind triplet guarantee is overridden. ${song}`;
      }
      const seatKind = jikazeNumber(state, seat);
      const seatName = WIND_NAMES[seatKind - 1];
      const opening = isSouthRound(state)
        ? seatKind === 2
          ? 'Opening hand: South double wind triplet (3 copies)'
          : `Opening hand: ${seatName} seat triplet + South round triplet`
        : `Opening hand: ${seatName} seat triplet`;
      return `${opening}. Live draws weight every wind ×3.0. ${song}`;
    },

    _state: () => ({
      hands: handNumber,
      ascended: ascended(),
      openingMode,
      seatWind: seatWindKind,
      reserved: shapeSpec && Array.isArray(shapeSpec.reserved) ? [...shapeSpec.reserved] : [...requestedTiles],
      songUsed: p.myeonghwaSongUsed,
      songActive: songActive(),
      luckHand: p.myeonghwaLuckHand,
    }),
  };
}

module.exports = {
  createMyeonghwaHooks,
  windNumber,
  bakazeNumber,
  jikazeNumber,
  isSouthRound,
  isWindKind,
  openingReservation,
  openingWeights,
  reconstructAnalysisHand,
  usefulKindsForHand,
  MYEONGHWA: {
    WIND_KINDS,
    WIND_DRAW_WEIGHT,
    WIND_OPENING_WEIGHT,
    OPENING_WIND_COPIES,
    LUCK_BOOST,
    ASCENSION_AFTER_HANDS,
  },
};
