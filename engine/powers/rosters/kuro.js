// rosters/kuro.js — Kuro Matsumi (Achiga Girls Academy, normal-type).
// Archetype: Field Enforcer + Slot Reserver — Dragon Road (Dora Siphon).
//
// type: 'normal' — always-on passive outside the Flow economy: no gauge, no
// tiers, no cost. While active:
//   - Opponents never receive dora/red from the deal or the wall. All other
//     seats' starting hands avoid the active dora kinds and red fives.
//   - Kuro's opening hand is part of the funnel: each of her 13 starting tiles
//     is treated as a draw from the wall. With D live dora and R draws left
//     (current tile + remaining opening tiles + future live draws), the tile
//     is dora with hypergeometric probability min(1, D / R). Her live draws
//     follow the same rule: D dora over R remaining draws -> P = min(1, D/R);
//     when D >= R every remaining draw is forced to be dora.
//   - Quota allocation per active dora kind: 3 copies are guaranteed to Kuro;
//     the 4th copy has a 50% chance to be lost in the dead wall instead of
//     being drawn to her. All 3 red fives are always guaranteed (never lost).
//     New kan dora kinds are prepared AFTER the indicator flips: any live
//     copies left in the wall are added to Kuro's guaranteed draw pool; the
//     50% coin is rolled only when all 4 copies are live in the wall.
//   - Overflow (remaining draws < live dora after a new kan dora) needs no
//     special dead-wall handling: every remaining Kuro draw takes a dora from
//     the live pool while opponents keep zero draw chance for live dora/red.
//     Opponents only draw dora when nothing but doras remain (forced) or when
//     another power forces/interacts with the game.
//   - Discarding any dora or red tile (riichi or not) disables the whole power
//     for the rest of the match (the persistent state survives hands).
//   - One single activation per match: she can choose a live dora/red and an
//     opponent, and that tile becomes the opponent's next live draw.
//
// Character code only reads the table state and returns weights/events/plans;
// the engine owns pool decrements and the pending-draw reservation.
const { norm, DORA_NEXT } = require('../../tiles');
const MF = require('../../match-flow');
const { RULES } = require('../../rules-config');

const RED_CODES = ['0m', '0p', '0s'];
const DORA_FUNNEL_WEIGHT = 1000.0;

function getIndicators(state) {
  return (state && (state.doraIndicators || state.doraInd)) || [];
}

function activeDoraKinds(state) {
  return getIndicators(state).map((ind) => norm(DORA_NEXT(ind)));
}

function isRedTile(tile) {
  return typeof tile === 'string' && /^0[mps]$/.test(tile);
}

function isDoraOrRed(tile, state) {
  if (typeof tile !== 'string') return false;
  if (isRedTile(tile)) return true;
  return activeDoraKinds(state).includes(norm(tile));
}

// Number of live-wall draws `seat` still gets this hand. Uses the last live
// drawer recorded by core.executeDrawStep when available; before the first
// draw the dealer opens the cycle. Calls can skip a seat's draw, so this is
// the turn-order budget (the documented "draws she has left").
function remainingDrawsForSeat(state, seat) {
  const players = state && state.players;
  const n = Array.isArray(players) && players.length ? players.length : 4;
  const total = state && state.pool && typeof state.pool.total === 'function' ? state.pool.total() : 0;
  if (total <= 0) return 0;
  let nextStart;
  if (Number.isInteger(state.lastDrawSeat)) nextStart = (state.lastDrawSeat + 1) % n;
  else nextStart = Number.isInteger(state.dealer) ? state.dealer : 0;
  const full = Math.floor(total / n);
  const rem = total % n;
  const offset = (((seat - nextStart) % n) + n) % n;
  return full + (offset < rem ? 1 : 0);
}

// Live tiles already spoken for by other powers (Hisa's pending trap, Yuuki's
// scripted draws, Koromo's Haitei anchor). They are not part of Kuro's fence.
function reservationCounts(state) {
  const out = {};
  const add = (tile) => {
    if (typeof tile === 'string' && tile) out[tile] = (out[tile] || 0) + 1;
  };
  if (Array.isArray(state.pendingDraw)) {
    for (const pending of state.pendingDraw) {
      if (pending && typeof pending.tile === 'string') add(pending.tile);
    }
  }
  if (Array.isArray(state.planDraws)) {
    for (const plan of state.planDraws) {
      if (Array.isArray(plan)) for (const tile of plan) add(tile);
    }
  }
  const anchor = state.haiteiAnchor;
  if (anchor && anchor.tile && anchor.calls === 0) add(anchor.tile);
  return out;
}

function freeDoraCounts(state) {
  const out = {};
  if (!state || !state.pool || !state.pool.counts) return out;
  const reserved = reservationCounts(state);
  for (const [code, total] of Object.entries(state.pool.counts)) {
    const live = Math.max(0, total - (reserved[code] || 0));
    if (live > 0 && isDoraOrRed(code, state)) out[code] = live;
  }
  return out;
}

// Priority order for fencing: the initial dora kind and the three red fives
// are protected first; kan dora kinds revealed later are released first when
// the pool outgrows Kuro's remaining draw budget.
function orderedDoraCodes(state, freeCounts) {
  const available = Object.keys(freeCounts).filter((code) => freeCounts[code] > 0);
  const seen = new Set();
  const out = [];
  const addCode = (code) => {
    if (!seen.has(code) && available.includes(code)) {
      seen.add(code);
      out.push(code);
    }
  };
  const addKind = (kind) => {
    for (const code of available) {
      if (norm(code) === kind) addCode(code);
    }
  };
  const kinds = activeDoraKinds(state);
  if (kinds.length) addKind(kinds[0]);
  for (const red of RED_CODES) addCode(red);
  for (let i = 1; i < kinds.length; i++) addKind(kinds[i]);
  for (const code of available) addCode(code);
  return out;
}

function computeDoraFence(state, seat) {
  const free = freeDoraCounts(state);
  const drawsLeft = remainingDrawsForSeat(state, seat);
  const liveDora = Object.values(free).reduce((a, b) => a + b, 0);
  const capacity = Math.min(liveDora, drawsLeft);
  const fence = {};
  let left = capacity;
  for (const code of orderedDoraCodes(state, free)) {
    if (left <= 0) break;
    const take = Math.min(free[code], left);
    if (take > 0) {
      fence[code] = take;
      left -= take;
    }
  }
  return {
    fence,
    capacity,
    drawsLeft,
    liveDora,
    overflow: Math.max(0, liveDora - drawsLeft),
    free,
  };
}

function countDoraInPool(state) {
  return Object.values(freeDoraCounts(state)).reduce((a, b) => a + b, 0);
}

// Hypergeometric funnel rate: with D fenced live dora and R remaining draws
// for this seat, the next live draw is dora with probability min(1, D / R).
// More draws (larger R) lowers the chance; more dora (larger D) raises it;
// once D >= R the rate is 1 — every remaining draw is forced to be dora.
function computeDoraDrawChance(state, seat) {
  const info = computeDoraFence(state, seat);
  if (info.drawsLeft <= 0 || info.capacity <= 0) return 0;
  return Math.min(1, info.capacity / info.drawsLeft);
}

// Live dora codes that overflow Kuro's remaining draw budget. Overflow copies
// stay in the pool but have draw weight 0 for every player until forced.
function overflowDoraCodes(state, seat) {
  const info = computeDoraFence(state, seat);
  if (info.overflow <= 0) return null;
  const out = new Set();
  for (const code of Object.keys(info.free)) {
    if ((info.free[code] || 0) > (info.fence[code] || 0)) out.add(code);
  }
  return out.size ? out : null;
}

// Uniformly pick one fenced live copy from the fence (weighted by copy count),
// so dora kinds/red fives are siphoned like a real draw from the wall.
function pickFencedDora(state, fence) {
  const pool = state && state.pool;
  if (!pool) return null;
  const entries = [];
  let total = 0;
  for (const [code, count] of Object.entries(fence || {})) {
    const n = Math.min(count, pool.get(code) || 0);
    if (n > 0) {
      entries.push([code, n]);
      total += n;
    }
  }
  if (!entries.length || total <= 0) return null;
  const rng = pool.rng || state.rng;
  if (!rng || typeof rng.next !== 'function') return entries[0][0];
  let roll = rng.next() * total;
  for (const [code, n] of entries) {
    roll -= n;
    if (roll <= 0) return code;
  }
  return entries[entries.length - 1][0];
}

// ---------- dora quota allocation ----------
// Per active dora kind: 3 copies are guaranteed to Kuro; the 4th has a 50%
// chance to be lost in the dead wall instead of drawn to her hand. Red fives
// are always guaranteed (never lost). A kan dora kind is added the same way:
// 3 copies enter the live pool, the 4th either also stays eligible or is lost
// in the dead wall with 50% probability. When a five-suit kind is active, its
// red copy is one of the guaranteed copies, so all four copies are eligible.
//
// Copies are redistributed using tile-conserving swaps: live pool tiles and
// dead-wall slots are exchanged, while tiles pulled from opponents' hands,
// melds or rivers are replaced by safe non-dora pool tiles.

function getStateRng(state) {
  return (state && state.pool && state.pool.rng) || (state && state.rng) || null;
}

function planFor(state) {
  if (!state.kuroDoraPlan || typeof state.kuroDoraPlan !== 'object') state.kuroDoraPlan = { kinds: {} };
  if (!state.kuroDoraPlan.kinds || typeof state.kuroDoraPlan.kinds !== 'object') state.kuroDoraPlan.kinds = {};
  return state.kuroDoraPlan;
}

function isFiveKind(kind) {
  return typeof kind === 'string' && /^5[mps]$/.test(kind);
}

function revealedIndicatorSlots(state) {
  const set = new Set();
  const deadLen = Array.isArray(state.deadWall) ? state.deadWall.length : 0;
  const maxPairs = Math.floor(Math.max(0, (deadLen - RULES.rinshanSlots) / 2));
  const kanCount = Number.isInteger(state.kanCount) ? state.kanCount : 0;
  for (let k = 0; k <= Math.min(kanCount, maxPairs); k++) {
    const slots = MF.doraIndicatorSlots(k);
    set.add(slots.dora);
    set.add(slots.ura);
  }
  return set;
}

// Dead-wall slots eligible to hold a lost/locked dora: never a used rinshan
// slot (its placeholder is outside the conservation slice) and never an
// already revealed indicator/ura slot. Future ura slots are preferred so the
// next kan-dora indicator stays untouched, then future dora slots, then
// unused rinshan slots (protected at draw time).
function deadWallSinkCandidates(state, predicate, excludeSlots) {
  const dead = state && state.deadWall;
  if (!Array.isArray(dead) || !dead.length) return [];
  const rinshanIdx = Number.isInteger(state.rinshanIdx) ? state.rinshanIdx : 0;
  const revealed = revealedIndicatorSlots(state);
  const kanCount = Number.isInteger(state.kanCount) ? state.kanCount : 0;
  const rank = (idx) => {
    for (let k = kanCount + 1; k <= RULES.maxKan; k++) {
      const slots = MF.doraIndicatorSlots(k);
      if (slots.revealed && slots.ura === idx) return 0;
    }
    for (let k = kanCount + 1; k <= RULES.maxKan; k++) {
      const slots = MF.doraIndicatorSlots(k);
      if (slots.revealed && slots.dora === idx) return 1;
    }
    return 2;
  };
  const out = [];
  for (let i = 0; i < dead.length; i++) {
    if (i < rinshanIdx || revealed.has(i)) continue;
    if (excludeSlots && excludeSlots.has(i)) continue;
    const tile = dead[i];
    if (typeof tile !== 'string' || !tile) continue;
    if (!predicate(tile)) continue;
    out.push(i);
  }
  out.sort((a, b) => rank(a) - rank(b) || a - b);
  return out;
}

function swapDeadWallWithPoolTile(state, slotIdx, newTile) {
  const pool = state && state.pool;
  const dead = state && state.deadWall;
  if (!pool || !Array.isArray(dead) || slotIdx < 0 || slotIdx >= dead.length) return false;
  if (typeof newTile !== 'string' || !newTile || pool.get(newTile) <= 0) return false;
  if (dead[slotIdx] === newTile) return false;
  pool.decrement(newTile);
  const old = dead[slotIdx];
  dead[slotIdx] = newTile;
  pool.counts[old] = (pool.counts[old] || 0) + 1;
  if (typeof state.onDeadWallSwap === 'function') state.onDeadWallSwap(slotIdx, newTile);
  return true;
}

function planTileProtected(tile, activeNorms) {
  if (typeof tile !== 'string' || !tile) return true;
  if (isRedTile(tile)) return true;
  return !!(activeNorms && activeNorms.has(norm(tile)));
}

function poolFiller(state, activeNorms) {
  const pool = state && state.pool;
  if (!pool || !pool.counts) return null;
  const reserved = reservationCounts(state);
  const codes = Object.keys(pool.counts)
    .filter((code) => pool.counts[code] > 0 && !planTileProtected(code, activeNorms))
    .sort();
  if (!codes.length) return null;
  return codes.find((code) => pool.counts[code] > (reserved[code] || 0)) || codes[0];
}

function countCopiesOfNorm(state, kind) {
  let n = 0;
  const add = (tile) => {
    if (typeof tile === 'string' && norm(tile) === kind) n++;
  };
  if (state.pool && state.pool.counts) {
    for (const [code, count] of Object.entries(state.pool.counts)) {
      if (norm(code) === kind) n += count;
    }
  }
  if (state.pool && state.pool.slots) {
    for (const tile of Object.values(state.pool.slots)) add(tile);
  }
  if (Array.isArray(state.deadWall)) for (const tile of state.deadWall) add(tile);
  for (const p of state.players || []) {
    if (!p) continue;
    for (const tile of p.hand || []) add(tile);
    for (const meld of p.melds || []) {
      const tiles = meld && Array.isArray(meld.tiles) ? meld.tiles : [];
      for (const tile of tiles) add(tile);
    }
    for (const tile of p.discards || []) add(tile);
  }
  return n;
}

function countHeldBySeat(state, seat, kind) {
  const p = state && state.players && state.players[seat];
  if (!p) return 0;
  let n = 0;
  for (const tile of p.hand || []) if (norm(tile) === kind) n++;
  for (const meld of p.melds || []) {
    const tiles = meld && Array.isArray(meld.tiles) ? meld.tiles : [];
    for (const tile of tiles) if (norm(tile) === kind) n++;
  }
  return n;
}

function deadWallCopiesOfNorm(state, kind) {
  if (!Array.isArray(state.deadWall)) return 0;
  let n = 0;
  for (const tile of state.deadWall) if (typeof tile === 'string' && norm(tile) === kind) n++;
  return n;
}

function removeCopiesFromDeadWall(state, kind, activeNorms) {
  const dead = state.deadWall;
  if (!Array.isArray(dead)) return 0;
  const revealed = revealedIndicatorSlots(state);
  let moved = 0;
  for (let i = 0; i < dead.length; i++) {
    if (revealed.has(i)) continue;
    const tile = dead[i];
    if (typeof tile !== 'string' || norm(tile) !== kind) continue;
    const filler = poolFiller(state, activeNorms);
    if (!filler) break;
    if (!swapDeadWallWithPoolTile(state, i, filler)) break;
    moved++;
  }
  return moved;
}

function placeLostCopyInDeadWall(state, kind, activeNorms, excludeSlots) {
  const pool = state && state.pool;
  if (!pool || pool.get(kind) <= 0) return false;
  const slots = deadWallSinkCandidates(state, (tile) => !planTileProtected(tile, activeNorms), excludeSlots);
  if (slots.length) {
    if (swapDeadWallWithPoolTile(state, slots[0], kind)) return true;
  }
  if (!Array.isArray(state.deadWall)) state.deadWall = [];
  if (state.deadWall.length < RULES.deadWallLength || state.deadWall.length === 0) {
    pool.decrement(kind);
    state.deadWall.push(kind);
    return true;
  }
  return false;
}

function meldTilesValid(tiles) {
  if (!Array.isArray(tiles) || tiles.length < 3) return false;
  const norms = tiles.map(norm).sort();
  if (norms.every((n) => n === norms[0])) return true; // pon / kan
  if (norms.length !== 3) return false;
  const suit = norms[0][1];
  if (norms.some((n) => n[1] !== suit || n[0] < '1' || n[0] > '9')) return false;
  const a = parseInt(norms[0][0], 10);
  const b = parseInt(norms[1][0], 10);
  const c = parseInt(norms[2][0], 10);
  return b === a + 1 && c === b + 1;
}

function poolMeldFiller(state, tiles, tileIndex, activeNorms) {
  const pool = state && state.pool;
  if (!pool || !pool.counts) return null;
  const codes = Object.keys(pool.counts)
    .filter((code) => pool.counts[code] > 0 && !planTileProtected(code, activeNorms))
    .sort();
  for (const code of codes) {
    const copy = [...tiles];
    copy[tileIndex] = code;
    if (meldTilesValid(copy)) return code;
  }
  return codes.length ? codes[0] : null;
}

function removeOpponentCopiesToPool(state, kuroSeat, match, activeNorms) {
  let moved = 0;
  const players = (state && state.players) || [];
  const consumeFiller = (filler, tile) => {
    state.pool.decrement(filler);
    state.pool.counts[tile] = (state.pool.counts[tile] || 0) + 1;
  };
  for (let s = 0; s < players.length; s++) {
    if (s === kuroSeat) continue;
    const p = players[s];
    if (!p) continue;
    if (Array.isArray(p.hand)) {
      for (let i = 0; i < p.hand.length; i++) {
        const tile = p.hand[i];
        if (!match(tile)) continue;
        const filler = poolFiller(state, activeNorms);
        if (!filler) break;
        consumeFiller(filler, tile);
        p.hand[i] = filler;
        moved++;
      }
    }
    if (Array.isArray(p.melds)) {
      for (const meld of p.melds) {
        const tiles = meld && Array.isArray(meld.tiles) ? meld.tiles : null;
        if (!tiles) continue;
        for (let ti = 0; ti < tiles.length; ti++) {
          const tile = tiles[ti];
          if (!match(tile)) continue;
          const filler = poolMeldFiller(state, tiles, ti, activeNorms);
          if (!filler) continue;
          consumeFiller(filler, tile);
          tiles[ti] = filler;
          moved++;
        }
      }
    }
    if (Array.isArray(p.discards)) {
      for (let i = 0; i < p.discards.length; i++) {
        const tile = p.discards[i];
        if (!match(tile)) continue;
        const filler = poolFiller(state, activeNorms);
        if (!filler) break;
        consumeFiller(filler, tile);
        p.discards[i] = filler;
        moved++;
      }
    }
  }
  return moved;
}

function normalizeActiveDoraKind(state, kuroSeat, kind, activeNorms, excludeSlots) {
  const plan = planFor(state);
  let entry = plan.kinds[kind];
  const total = countCopiesOfNorm(state, kind);
  const held = countHeldBySeat(state, kuroSeat, kind);
  if (!entry) {
    let lost = false;
    if (total > 3 && !isFiveKind(kind) && held < total) {
      const rng = getStateRng(state);
      const roll = rng && typeof rng.next === 'function' ? rng.next() : 0.5;
      lost = roll < 0.5;
    }
    entry = { lost };
    plan.kinds[kind] = entry;
  }
  const effectiveLost = !!entry.lost && held < total;
  const desiredDeadWall = effectiveLost ? 1 : 0;
  removeOpponentCopiesToPool(state, kuroSeat, (tile) => norm(tile) === kind, activeNorms);
  let deadCount = deadWallCopiesOfNorm(state, kind);
  if (deadCount > desiredDeadWall) {
    removeCopiesFromDeadWall(state, kind, activeNorms);
    deadCount = deadWallCopiesOfNorm(state, kind);
  }
  if (deadCount < desiredDeadWall) {
    placeLostCopyInDeadWall(state, kind, activeNorms, excludeSlots);
  }
  return entry;
}

function normalizeRedFives(state, kuroSeat, activeNorms) {
  for (const red of RED_CODES) {
    removeOpponentCopiesToPool(state, kuroSeat, (tile) => tile === red, activeNorms);
    if (!Array.isArray(state.deadWall)) continue;
    const revealed = revealedIndicatorSlots(state);
    for (let i = 0; i < state.deadWall.length; i++) {
      if (revealed.has(i) || state.deadWall[i] !== red) continue;
      const filler = poolFiller(state, activeNorms);
      if (!filler) break;
      if (!swapDeadWallWithPoolTile(state, i, filler)) break;
    }
  }
}

function countLiveNormInPool(state, kind) {
  const pool = state && state.pool;
  if (!pool || !pool.counts) return 0;
  let n = 0;
  for (const [code, count] of Object.entries(pool.counts)) {
    if (count > 0 && norm(code) === kind) n += count;
  }
  return n;
}

// New kan dora kinds are prepared AFTER their indicator flips. Only copies
// still live in the wall (the pool) are added to Kuro's guaranteed draw pool.
// The 50% dead-wall loss coin is rolled only when all 4 copies of the new kind
// are live in the wall; otherwise every live copy is simply guaranteed with no
// relocation and no artificial dead-wall change.
function allocateKanDoraKind(state, kuroSeat, kind) {
  const plan = planFor(state);
  if (plan.kinds[kind]) return plan.kinds[kind];
  const liveCount = countLiveNormInPool(state, kind);
  let lost = false;
  let coin = false;
  if (liveCount >= 4 && !isFiveKind(kind)) {
    coin = true;
    const rng = getStateRng(state);
    const roll = rng && typeof rng.next === 'function' ? rng.next() : 0.5;
    if (roll < 0.5) {
      const activeNorms = new Set([...activeDoraKinds(state), kind]);
      lost = placeLostCopyInDeadWall(state, kind, activeNorms);
    }
  }
  plan.kinds[kind] = { lost, coin, liveGuaranteed: liveCount - (lost ? 1 : 0) };
  return plan.kinds[kind];
}

function enforceDoraSafety(state, kuroSeat) {
  if (!state || !state.pool) return;
  const plan = planFor(state);
  for (const kind of activeDoraKinds(state)) {
    if (plan.kinds[kind]) continue;
    allocateKanDoraKind(state, kuroSeat, kind);
  }
}

// Compatibility helper: overflow is no longer sealed into the dead wall. The
// copies stay live with draw weight 0 for all players until forced.
function sealPoolOverflowDora() {
  return 0;
}

function prepareSafeKanDora() {
  return null;
}

// Keep an opponent from drawing a dead-wall dora/red as a rinshan replacement:
// prefer swapping it with a safe dead-wall slot (it stays lost/locked), falling
// back to a non-dora live-pool swap if no safe slot exists.
function protectRinshanDraw(state, kuroSeat, drawSeat, slotIdx) {
  if (!state || drawSeat === kuroSeat) return false;
  const dead = state.deadWall;
  if (!Array.isArray(dead) || !Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= dead.length) return false;
  const tile = dead[slotIdx];
  if (typeof tile !== 'string' || !isDoraOrRed(tile, state)) return false;
  const activeNorms = new Set(activeDoraKinds(state));
  const slots = deadWallSinkCandidates(state, (t) => !isDoraOrRed(t, state) && !planTileProtected(t, activeNorms));
  const other = slots.find((idx) => idx !== slotIdx);
  if (other !== undefined) {
    const safe = dead[other];
    dead[other] = tile;
    dead[slotIdx] = safe;
    if (typeof state.onDoraIndicatorSwap === 'function') state.onDoraIndicatorSwap(slotIdx, other);
    return true;
  }
  const filler = poolFiller(state, activeNorms);
  if (filler && swapDeadWallWithPoolTile(state, slotIdx, filler)) return true;
  return false;
}

function createKuroHooks(seat, persistent = {}) {
  const p = persistent && typeof persistent === 'object' ? persistent : {};
  if (typeof p.kuroDisabled !== 'boolean') p.kuroDisabled = false;
  if (typeof p.kuroSendUsed !== 'boolean') p.kuroSendUsed = false;
  // Set when this live draw's D/R roll failed: onPowerDraw then zeroes dora so
  // the draw that follows is a non-dora, preserving the exact funnel rate.
  let doraSuppressed = false;

  function sendCandidates(state, requested) {
    if (typeof requested !== 'string' || !requested || !state || !state.pool) return [];
    const out = [];
    if (isDoraOrRed(requested, state)) out.push(requested);
    // A request for a plain 5 may resolve to its live red copy when the dora
    // indicator makes 5m/5p/5s the active dora kind.
    if (/^5[mps]$/.test(requested)) {
      const aka = `0${requested[1]}`;
      if (isDoraOrRed(aka, state)) out.push(aka);
    }
    return out;
  }

  return {
    seat,
    meta: {
      type: 'normal',
      name: 'Kuro Matsumi',
      school: 'Achiga',
      passiveName: 'Dragon Road (Dora Siphon)',
      tiers: {},
    },
    getTierInfo() {
      return [];
    },

    // Phase 1: the dead wall (and therefore the opening dora indicator) exists
    // before hands are dealt. Allocate the opening dora quota (3 guaranteed
    // copies; 4th 50% lost in the dead wall) and release the 3 red fives into
    // the live pool. Mark every seat's deal to avoid active dora/red, and
    // enroll Kuro's own opening hand in the same D/R hypergeometric funnel as
    // her live draws. Identity shape markers make the Table journal record the
    // final hands so replay verifies the reshuffle exactly.
    onWallSetup(ctx) {
      if (p.kuroDisabled) return;
      const state = ctx && ctx.state ? ctx.state : ctx;
      const dead = Array.isArray(ctx && ctx.deadWall) ? ctx.deadWall : state && state.deadWall;
      const initialSlots = MF.doraIndicatorSlots(0);
      // A red five sitting in the opening dora/ura indicator slots is replaced
      // by its normal-five twin (same norm -> same dora cycle), freeing the red
      // dora copy for Kuro's guaranteed three.
      if (Array.isArray(dead)) {
        for (const slot of [initialSlots.dora, initialSlots.ura]) {
          const tile = dead[slot];
          if (!isRedTile(tile)) continue;
          const normal = `5${tile[1]}`;
          if (state.pool && state.pool.get(normal) > 0) swapDeadWallWithPoolTile(state, slot, normal);
        }
      }
      const indicatorSlot = initialSlots.dora;
      const indicator = Array.isArray(dead) ? dead[indicatorSlot] : null;
      const openingKind = indicator ? norm(DORA_NEXT(indicator)) : null;
      const kinds = openingKind ? [openingKind] : [];
      const activeNorms = new Set([...kinds, ...activeDoraKinds(state)]);
      for (const kind of activeNorms) normalizeActiveDoraKind(state, seat, kind, activeNorms);
      normalizeRedFives(state, seat, activeNorms);
      state.dealAvoidDora = { kinds, red: true };
      state.dealDoraFunnel = { seat };
      const seats = state.players && state.players.length ? state.players.length : 4;
      if (!Array.isArray(state.dealShape)) state.dealShape = Array.from({ length: seats }, () => null);
      for (let s = 0; s < seats; s++) {
        if (!state.dealShape[s]) state.dealShape[s] = { mode: 'identity' };
      }
    },

    // Re-apply quota allocation/opponent cleanup before draws and after kan
    // reveals (new kan dora kinds are allocated 3-into-pool + 50% lost 4th).
    enforceDoraOwnership(state) {
      if (p.kuroDisabled) return 0;
      enforceDoraSafety(state, seat);
      return 0;
    },

    // Kan dora preparation happens after the indicator flips (via the
    // post-reveal enforcement call); nothing is allocated before the flip.
    prepareKanDora() {
      return null;
    },

    // An opponent's rinshan draw must never take a dead-wall dora/red.
    prepareRinshanDraw(drawSeat, slotIdx, state) {
      if (p.kuroDisabled || drawSeat === seat) return false;
      return protectRinshanDraw(state, seat, drawSeat, slotIdx);
    },

    // Phase 2: self draw weight. A failed D/R roll suppresses dora for this
    // draw; otherwise weight snapshots see the funnel preference. At overflow
    // (live dora > remaining draws) onForceDraw forces a dora every draw, so
    // Kuro simply takes dora from the pool on every remaining draw.
    onPowerDraw(tile, state) {
      if (p.kuroDisabled) return 1.0;
      if (!isDoraOrRed(tile, state)) return 1.0;
      return doraSuppressed ? 0 : DORA_FUNNEL_WEIGHT;
    },

    // Phase 2: hypergeometric funnel — with D fenced dora and R remaining
    // draws, this draw is dora with probability min(1, D / R). A success
    // returns one fenced copy (forced immediately by core); a failure
    // suppresses dora for the weighted non-dora sample. At D == R (including
    // overflow, where capacity == drawsLeft) the rate is 1, forcing every
    // remaining draw to be dora from the pool.
    onForceDraw(state) {
      if (p.kuroDisabled) return null;
      if (!state || !state.pool) return null;
      doraSuppressed = false;
      enforceDoraSafety(state, seat);
      const info = computeDoraFence(state, seat);
      if (info.drawsLeft <= 0 || info.capacity <= 0) return null;
      const chance = Math.min(1, info.capacity / info.drawsLeft);
      if (chance < 1) {
        const rng = state.pool.rng || state.rng;
        const roll = rng && typeof rng.next === 'function' ? rng.next() : 0;
        if (roll >= chance) {
          doraSuppressed = true;
          return null;
        }
      }
      return pickFencedDora(state, info.fence);
    },

    onPostDraw() {
      doraSuppressed = false;
    },

    // Phase 2b: Field Enforcer — no opponent may draw an active dora or red
    // from the live pool (their weights are zeroed). Other powers' forced
    // draws/reservations are left untouched; if another power forces a dora to
    // an opponent, that interaction is allowed. If the live pool ever holds
    // nothing but dora, the engine's all-zero fallback forces a draw.
    applyFieldAura(drawSeat, weights, state) {
      if (p.kuroDisabled || !weights || !state || !state.pool) return weights;
      enforceDoraSafety(state, seat);
      if (drawSeat === seat) return weights;
      for (const code of Object.keys(weights)) {
        if (isDoraOrRed(code, state)) weights[code] = 0;
      }
      return weights;
    },

    // Discarding any dora/red (including a riichi declaration discard) cuts
    // Dragon Road for the rest of the match.
    onDiscard(discard, state) {
      if (p.kuroDisabled) return { flowDelta: 0 };
      if (isDoraOrRed(discard, state)) {
        p.kuroDisabled = true;
        return { flowDelta: 0, event: { type: 'DORA_REPULSION' } };
      }
      return { flowDelta: 0 };
    },

    canActivate() {
      return !p.kuroDisabled && !p.kuroSendUsed;
    },

    // Single activation: send a chosen live dora/red tile to a chosen
    // opponent's next live draw. Allowed at any point in the hand.
    tryActivate(state, opts = {}) {
      if (p.kuroDisabled) return { ok: false, reason: 'disabled' };
      if (p.kuroSendUsed) return { ok: false, reason: 'already-used' };
      const players = state && Array.isArray(state.players) ? state.players : null;
      const n = players ? players.length : 4;
      let target = opts && opts.target !== undefined && opts.target !== null ? opts.target : (seat + 1) % n;
      if (!Number.isInteger(target) || target < 0 || target >= n || target === seat) {
        return { ok: false, reason: 'invalid-target' };
      }
      if (state.pendingDraw && state.pendingDraw[target]) {
        return { ok: false, reason: 'target-reserved' };
      }
      if (state.planDraws && Array.isArray(state.planDraws[target]) && state.planDraws[target].length) {
        return { ok: false, reason: 'target-reserved' };
      }
      const reserved = reservationCounts(state);
      const candidates = sendCandidates(state, opts && opts.tile);
      const tile = candidates.find((code) => (state.pool.get(code) || 0) - (reserved[code] || 0) > 0);
      if (!tile) return { ok: false, reason: 'no-such-dora' };

      if (!Array.isArray(state.pendingDraw)) state.pendingDraw = [null, null, null, null];
      state.pendingDraw[target] = { tile, source: 'kuro-send' };
      p.kuroSendUsed = true;
      return {
        ok: true,
        tile,
        target,
        event: { type: 'DORA_SEND', tile, target },
      };
    },

    isPowerActive() {
      return !p.kuroDisabled;
    },

    getStatus(state) {
      if (p.kuroDisabled) return 'Disabled — discarded a dora';
      const parts = [];
      if (state && state.pool) {
        const info = computeDoraFence(state, seat);
        if (info.overflow > 0) parts.push(`Dora overflow ${info.overflow}`);
      }
      parts.push(p.kuroSendUsed ? 'Send used' : 'Send ready');
      return parts.join(' · ');
    },

    getHudAdvice() {
      if (p.kuroDisabled) return 'Dragon Road is disabled for the rest of the game — Kuro discarded a dora.';
      return `Dragon Road active — opponents cannot draw dora or red tiles; 3 copies of each dora and all red fives funnel to Kuro, the 4th dora has a 50% dead-wall loss chance.${p.kuroSendUsed ? ' Send already used.' : ' One activation ready: send a chosen dora to an opponent.'}`;
    },

    _state: () => ({ disabled: p.kuroDisabled, sendUsed: p.kuroSendUsed }),
  };
}

module.exports = {
  createKuroHooks,
  isRedTile,
  isDoraOrRed,
  activeDoraKinds,
  remainingDrawsForSeat,
  computeDoraFence,
  computeDoraDrawChance,
  countDoraInPool,
  freeDoraCounts,
  overflowDoraCodes,
  enforceDoraSafety,
  sealPoolOverflowDora,
  prepareSafeKanDora,
  protectRinshanDraw,
  DORA_FUNNEL_WEIGHT,
};
