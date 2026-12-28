// rosters/myeonghwa.js — Myeonghwa Choe (Rinkai, normal-type).
// Archetype: Phase 0 Slot Reserver — "The God of Wind".
//
// type: 'normal' — outside the Flow economy, no gauge, no tiers.
// Passive — Wind Specialization (Venter):
//   - Opening wind triplets (hands 1–16): every starting hand reserves three
//     copies of her seat wind before the wanpai and other hands are dealt. In
//     South round (bakaze === 2) she also reserves three copies of the round
//     wind (South) unless that is already her seat wind, in which case the
//     shared double wind is three copies total (the physical four-copy limit
//     forbids six).
//   - No live wind weighting yet: during hands 1–16 every tile draws at x1.0,
//     except for the Windsong luck boost below.
//   - Wind God Ascendant (hand #17 onward, after 16 physical hands including
//     dealer repeats and overtime): the South round-wind ability disappears —
//     opening hands still reserve three copies of her seat wind, but never the
//     South round wind — and her own live draws weight every wind tile
//     (1z–4z) at x3.0. Non-wind tiles stay at x1.0.
// Active — Windsong (once per hanchan):
//   - By singing, Myeonghwa boosts her luck for the rest of the current round
//     (hand): tiles that improve her hand or complete her wait draw at x2.0.
//     Post-ascension wind x3.0 and luck x2.0 compose multiplicatively. The
//     boost expires at the next hand; the one-shot flag persists across the
//     match.
const { norm } = require('../../tiles');
const { hairiOf } = require('../trajectoryPlanner');

const WIND_KINDS = Object.freeze(['1z', '2z', '3z', '4z']);
const WIND_DRAW_WEIGHT = 3.0;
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
// South round wind while hands 1–16 are in South round and it is a different
// kind. A double wind (seat South in South) is three copies total. Wind God
// Ascendant (hand 17+) drops the South round-wind part, leaving the seat wind.
function openingReservation(state, seat, { ascended = false } = {}) {
  const seatKind = `${jikazeNumber(state, seat)}z`;
  const tiles = Array(OPENING_WIND_COPIES).fill(seatKind);
  if (!ascended && isSouthRound(state)) {
    const roundKind = `${bakazeNumber(state)}z`;
    if (roundKind !== seatKind) {
      for (let i = 0; i < OPENING_WIND_COPIES; i++) tiles.push(roundKind);
    }
  }
  return tiles;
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

    // Phase 0: reserve the seat-wind triplet (and, before ascension, the South
    // round-wind triplet when distinct) before the wanpai is dealt. Wind God
    // Ascendant never changes the opening shape: the seat triplet always stays
    // and only the South round-wind part is dropped from hand 17 onward.
    onPreDeal(ctx) {
      const state = ctx && ctx.state ? ctx.state : ctx;
      if (!state) return;
      seatWindKind = `${jikazeNumber(state, seat)}z`;
      if (!Array.isArray(state.dealShape)) state.dealShape = [null, null, null, null];
      requestedTiles = openingReservation(state, seat, { ascended: ascended() });
      openingMode = 'reserved';
      // Core's harvest mode is the generic Phase 0 pre-deal reservation path
      // (reserve exact tiles from the full pool before the wanpai/other hands).
      shapeSpec = { mode: 'harvest', tiles: requestedTiles.slice() };
      state.dealShape[seat] = shapeSpec;
    },

    // Phase 2: from Wind God Ascendant (hand 17+) every wind tile draws x3.0;
    // while Windsong is active for this round, hand-improving / winning tiles
    // draw a further x2.0 (multiplicative).
    onPowerDraw(tile, state) {
      const kind = norm(tile);
      let weight = 1.0;
      if (ascended() && WIND_KINDS.includes(kind)) weight *= WIND_DRAW_WEIGHT;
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
        return `Wind God ascendant (hand ${handNumber}): opening hands still guarantee the seat-wind triplet, and live draws weight every wind ×3.0; the South round-wind ability is gone. ${song}`;
      }
      const seatKind = jikazeNumber(state, seat);
      const seatName = WIND_NAMES[seatKind - 1];
      const opening = isSouthRound(state)
        ? seatKind === 2
          ? 'Opening hand: South double wind triplet (3 copies)'
          : `Opening hand: ${seatName} seat triplet + South round triplet`
        : `Opening hand: ${seatName} seat triplet`;
      return `${opening}. Live draws have no wind weighting until Wind God Ascendant. ${song}`;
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
  reconstructAnalysisHand,
  usefulKindsForHand,
  MYEONGHWA: {
    WIND_KINDS,
    WIND_DRAW_WEIGHT,
    OPENING_WIND_COPIES,
    LUCK_BOOST,
    ASCENSION_AFTER_HANDS,
  },
};
