// rosters/takami.js — Takami Shibuya (Shiraitodai, normal-type).
// Archetype: Phase 0 Slot Reserver / Harvest Granary.
//
// type: 'normal' — outside the Flow economy, no gauge, no tiers.
// Passive — Harvest Time (Autumn Granary):
//   - Throughout the match (including dealer-repeat hands), Takami's own first
//     discard of each hand is banked in the persistent granary. The harvest is
//     the tile she discards on her first discard of that hand (her discard
//     count === 1); opponent discards and her later discards are ignored.
//   - When All Last begins — and again on every repeated All Last hand if the
//     dealer keeps the deal / enchousen continues — the latest harvested first
//     discards return to become Takami's starting hand. If more than 13
//     harvested discards have accumulated, earlier discards are ignored and
//     only the latest 13 (newest-first, respecting the four-copy physical
//     limit of each tile code) are used; any remaining slots in the 13-tile
//     hand are filled by the normal random deal.
//   - Dealer repeats re-run the harvest: the repeated hand's first discards
//     are banked too, so the next repeated All Last starting hand is built
//     from the newest 13 again.
const { fullCounts } = require('../../tiles');

const MAX_HARVEST_TILES = 13;
const MAX_STORED_HARVEST = 64;

function isAllLast(state) {
  if (!state) return false;
  if (state.allLast === true) return true;
  if (Number.isInteger(state.kyoku) && Number.isInteger(state.totalRounds)) {
    return state.kyoku >= state.totalRounds - 1;
  }
  return false;
}

function selectHarvestHand(harvest, limit = MAX_HARVEST_TILES) {
  if (!Array.isArray(harvest) || !harvest.length) return [];
  const full = fullCounts();
  const used = {};
  const picked = []; // newest first
  for (let i = harvest.length - 1; i >= 0 && picked.length < limit; i--) {
    const tile = harvest[i];
    if (typeof tile !== 'string') continue;
    const cap = full[tile] || 0;
    if (!cap) continue;
    if ((used[tile] || 0) >= cap) continue;
    used[tile] = (used[tile] || 0) + 1;
    picked.push(tile);
  }
  // Return oldest-to-newest among the selected latest tiles for a readable hand.
  return picked.reverse();
}

function createTakamiHooks(seat, persistent = {}) {
  const p = persistent && typeof persistent === 'object' ? persistent : {};
  if (!Array.isArray(p.takamiHarvest)) p.takamiHarvest = [];
  const claimedFirstDiscard = new Set();
  let shapeSpec = null;

  return {
    seat,
    meta: {
      type: 'normal',
      name: 'Takami Shibuya',
      school: 'Shiraitodai',
      passiveName: 'Harvest Time (Autumn Granary)',
      tiers: {},
    },
    getTierInfo() {
      return [];
    },

    // Phase 0: in All Last, install a harvest starting-hand request. Core
    // reserves these tiles from the full pool before the wanpai and the other
    // hands are allocated, then fills any remaining slots with a normal deal.
    onPreDeal(ctx) {
      const state = ctx && ctx.state ? ctx.state : ctx;
      if (!state || !isAllLast(state)) return;
      const selected = selectHarvestHand(p.takamiHarvest);
      if (!selected.length) return;
      if (!Array.isArray(state.dealShape)) state.dealShape = [null, null, null, null];
      shapeSpec = { mode: 'harvest', tiles: selected };
      state.dealShape[seat] = shapeSpec;
    },

    // Discard observer: only Takami's own first discard of a hand is banked.
    // Opponent discards and her later discards are ignored.
    onAnyDiscard(tile, discardingSeat, _state, opts = {}) {
      if (discardingSeat !== seat) return;
      if (typeof tile !== 'string') return;
      const turn = opts && opts.turn;
      if (turn !== undefined && turn !== 1) return;
      if (claimedFirstDiscard.has(discardingSeat)) return;
      claimedFirstDiscard.add(discardingSeat);
      p.takamiHarvest.push(tile);
      if (p.takamiHarvest.length > MAX_STORED_HARVEST) {
        p.takamiHarvest.splice(0, p.takamiHarvest.length - MAX_STORED_HARVEST);
      }
    },

    // Harvest Time is always active: it banks before All Last and spends in
    // All Last/repeats.
    isPowerActive() {
      return true;
    },

    getStatus(state) {
      const count = p.takamiHarvest.length;
      if (isAllLast(state)) {
        const used = shapeSpec && Array.isArray(shapeSpec.tiles) ? shapeSpec.tiles.length : 0;
        return used ? `Harvest ${used}/13 in hand` : `Granary ${count} — All Last ready`;
      }
      return `Granary ${count} first discards`;
    },

    getHudAdvice(state) {
      if (isAllLast(state)) {
        return 'All Last: the latest 13 harvested first discards become Takami’s starting hand; dealer repeats repeat the harvest.';
      }
      return 'Harvest Time: Takami’s first discard each hand is banked for All Last. Over 13, earlier discards are ignored.';
    },

    _state: () => ({
      harvest: [...p.takamiHarvest],
      shapeTiles: shapeSpec && Array.isArray(shapeSpec.tiles) ? [...shapeSpec.tiles] : [],
    }),
  };
}

module.exports = {
  createTakamiHooks,
  isAllLast,
  selectHarvestHand,
  MAX_HARVEST_TILES,
};
