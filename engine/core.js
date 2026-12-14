// core.js — 4-phase lifecycle glue (Spec §3, §7).
// Canonical draw step:
//
//   const trajectory = TrajectoryPlanner.getActiveTrajectory(hand, pool);
//   const weights = PowerDispatcher.computeDrawWeights(seat, state, trajectory);
//   const drawn = DynamicPool.sample(pool, weights, rng);
//
const { DynamicPool } = require('./powers/dynamicPool');
const TrajectoryPlanner = require('./powers/trajectoryPlanner');
const { FlowManager } = require('./powers/flowManager');
const { dispatcher } = require('./powers/index');
const { createRNG } = require('./rng');
const { norm } = require('./tiles');

function createMatchState({ seed = 1, nSeats = 4 } = {}) {
  const rng = createRNG(seed);
  const pool = DynamicPool.full(rng);
  const flow = new FlowManager(nSeats);
  return {
    rng,
    pool,
    flow,
    powers: dispatcher,
    players: Array.from({ length: nSeats }, (_, i) => ({ seat: i, hand: [], melds: [], discards: [] })),
    deadWall: [], // 14 wanpai tiles (Phase 1)
    turn: 0,
    // Power draw reservations. `pendingDraw[seat]` is a single trapped tile
    // (Hisa T2); `planDraws[seat]` is a short forced-draw sequence (Yuuki T4).
    // The tiles stay in `pool.counts` until drawn, so wall counts and
    // conservation stay honest while other seats are forbidden from taking
    // them first.
    pendingDraw: Array.from({ length: nSeats }, () => null),
    trapDiscard: Array.from({ length: nSeats }, () => null),
    planDraws: Array.from({ length: nSeats }, () => null),
    planDiscards: Array.from({ length: nSeats }, () => null),
    planYaku: Array.from({ length: nSeats }, () => null),
    // Phase 0 hand-shaping request set by a roster's onPreDeal hook. The deal
    // still owns the 136-tile inventory; shaping only swaps the seat's dealt
    // hand for a better sample, so conservation is unchanged.
    dealShape: Array.from({ length: nSeats }, () => null),
    // Koromo T4: the hard Haitei anchor. `calls` counts opponent open melds;
    // at 0 calls the tile is held back as the final live draw.
    haiteiAnchor: null,
  };
}

// Phase 0+1 lifecycle dispatch. `setupDeadWall` is the single place both the
// bridge server and the test harness build a kyoku, so the two documented
// pre-hand hooks fire here instead of nowhere (they were declared on the
// dispatcher, unit-tested, and documented as phases 0/1 — but never invoked):
//   onPreDeal(ctx)   — before the wall exists (phase 0)
//   onWallSetup(ctx) — wanpai allocated, hands not yet dealt (phase 1)
// The dispatcher guards each hook, so a throw warns once and does not stop the deal.
function dispatchLifecycle(state, hook, ctx) {
  const powers = state.powers;
  if (!powers || typeof powers[hook] !== 'function') return;
  const seats = state.players ? state.players.length : 0;
  for (let s = 0; s < seats; s++) powers[hook](s, ctx);
}

// Phase 0+1: allocate the 14-tile wanpai from the live pool, firing the
// pre-deal and wall-setup hooks around it.
function setupDeadWall(state) {
  dispatchLifecycle(state, 'onPreDeal', { state, deadWall: null });
  state.deadWall = [];
  for (let i = 0; i < 14; i++) {
    const t = state.pool.sample();
    if (t === null) throw new Error('core.setupDeadWall: pool exhausted');
    state.deadWall.push(t);
  }
  dispatchLifecycle(state, 'onWallSetup', { state, deadWall: state.deadWall });
  return state.deadWall;
}

// Phase 0 shaping helper: try a bounded number of weighted 13-tile samples and
// keep one only if it is better than the dealt hand. The old hand stays out of
// the pool until the replacement is accepted, so the 136-tile audit is exact.
function returnTiles(pool, tiles) {
  for (const tile of tiles) pool.counts[tile] = (pool.counts[tile] || 0) + 1;
}

function shapeHand(state, seat, shape) {
  const player = state.players[seat];
  const oldHand = [...player.hand];
  const oldShanten = TrajectoryPlanner.shantenOf(oldHand);
  const target = Number.isInteger(shape.targetShanten) ? shape.targetShanten : 2;
  if (oldShanten <= target) return;
  const attempts = Number.isInteger(shape.attempts) ? shape.attempts : 40;
  const weights = (tile) => {
    const n = norm(tile);
    if (n === '1z') return shape.eastWeight || 1.3;
    if (n[1] !== 'z' && n[0] >= '2' && n[0] <= '8') return shape.simpleWeight || 1.5;
    return 1.0;
  };
  let best = null;
  let bestShanten = Infinity;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const candidate = [];
    for (let i = 0; i < 13; i++) {
      const tile = state.pool.sample(weights);
      if (tile === null) break;
      candidate.push(tile);
    }
    if (candidate.length < 13) {
      returnTiles(state.pool, candidate);
      break;
    }
    const s = TrajectoryPlanner.shantenOf(candidate);
    if (s < bestShanten) {
      if (best) returnTiles(state.pool, best);
      best = candidate;
      bestShanten = s;
    } else {
      returnTiles(state.pool, candidate);
    }
    if (bestShanten <= target) break;
  }
  if (best && (bestShanten < oldShanten || (bestShanten <= target && oldShanten > target))) {
    returnTiles(state.pool, oldHand);
    player.hand = best;
  } else {
    if (best) returnTiles(state.pool, best);
    player.hand = oldHand;
  }
}

// Phase 0+1 combined helper: deal 13 tiles per seat from the pool. Roster
// onPreDeal hooks may leave a `dealShape` request (Yuuki's T4 deal is shaped
// toward a fast simple/East hand); the shape runs after all seats are dealt so
// it cannot bias another seat's deal.
function dealHands(state) {
  for (let k = 0; k < 13; k++) {
    for (const p of state.players) {
      const t = state.pool.sample();
      if (t === null) throw new Error('core.dealHands: pool exhausted');
      p.hand.push(t);
    }
  }
  for (const p of state.players) {
    const shape = state.dealShape && state.dealShape[p.seat];
    if (shape) shapeHand(state, p.seat, shape);
  }
}

// Phase 2: canonical draw step (Spec §7). Returns drawn tile or null.
//
// Power reservations are honoured before the weighted sample:
//   - `pendingDraw` (Hisa T2) is one trapped tile for a chosen opponent.
//   - `planDraws` (Yuuki T4) is a three-draw tenpai script.
//   - `haiteiAnchor` (Koromo T4) is held back as the final live tile at 0
//     opponent calls; 1–2 calls fall back to the weighted draw.
// The reserved tiles stay in the pool counts until drawn, so conservation and
// the wall counter remain correct. Other seats are simply weighted to zero for
// them, and a genuine exhaustion fallback still draws if every weight is zero.
function cancelPlan(seat, state) {
  if (state.planDraws) state.planDraws[seat] = null;
  if (state.planDiscards) state.planDiscards[seat] = null;
  if (state.planYaku) state.planYaku[seat] = null;
}

function takePendingDraw(seat, state) {
  const pending = state.pendingDraw && state.pendingDraw[seat];
  if (!pending || !pending.tile) return null;
  state.pendingDraw[seat] = null;
  if (state.pool.get(pending.tile) <= 0) return null;
  state.pool.decrement(pending.tile);
  if (pending.trap && state.trapDiscard) state.trapDiscard[seat] = pending.tile;
  return pending.tile;
}

function takePlannedDraw(seat, state) {
  const plan = state.planDraws && state.planDraws[seat];
  if (!Array.isArray(plan) || plan.length === 0) return null;
  const tile = plan[0];
  if (state.pool.get(tile) <= 0) {
    cancelPlan(seat, state);
    return null;
  }
  state.pool.decrement(tile);
  plan.shift();
  if (plan.length === 0) state.planDraws[seat] = null;
  return tile;
}

function takeHaiteiAnchor(seat, state) {
  const anchor = state.haiteiAnchor;
  if (!anchor || !anchor.tile) return null;
  if (state.pool.total() !== 1) return null;
  state.haiteiAnchor = null;
  if (anchor.calls > 0) return null; // counterplay weakened it to a normal draw
  if (anchor.seat !== seat) return null; // an opponent took the final tile
  if (state.pool.get(anchor.tile) <= 0) return null;
  state.pool.decrement(anchor.tile);
  return anchor.tile;
}

function suppressReserved(weights, drawSeat, state) {
  for (let s = 0; s < (state.players ? state.players.length : 0); s++) {
    if (s === drawSeat) continue;
    const pending = state.pendingDraw && state.pendingDraw[s];
    if (pending && pending.tile) weights[pending.tile] = 0;
    const plan = state.planDraws && state.planDraws[s];
    if (Array.isArray(plan)) {
      for (const tile of plan) weights[tile] = 0;
    }
  }
  const anchor = state.haiteiAnchor;
  if (anchor && anchor.calls === 0 && anchor.seat !== drawSeat && anchor.tile) {
    weights[anchor.tile] = 0;
  }
}

function executeDrawStep(seat, state) {
  const player = state.players[seat];
  const forced = takePendingDraw(seat, state) || takePlannedDraw(seat, state) || takeHaiteiAnchor(seat, state);
  if (forced !== null) {
    player.hand.push(forced);
    // A scripted draw that already reaches tenpai/agari ends the script; the
    // remaining planned discard would only risk breaking the shape.
    if (TrajectoryPlanner.shantenOf(player.hand) <= 0) cancelPlan(seat, state);
    state.powers.onPostDraw(seat, forced, state);
    return forced;
  }
  const trajectory = TrajectoryPlanner.getActiveTrajectory(player.hand, state.pool);
  const weights = state.powers.computeDrawWeights(seat, state, trajectory);
  suppressReserved(weights, seat, state);
  let drawnTile = state.pool.sample(weights);
  if (drawnTile === null && state.pool.total() > 0) {
    // A power can make every live kind weight-zero (e.g. a filter applied when
    // only filtered kinds remain). That must not end the hand with tiles still
    // on the wall; fall back to an unweighted draw instead.
    drawnTile = state.pool.sample();
  }
  if (drawnTile === null) return null;
  player.hand.push(drawnTile);
  state.powers.onPostDraw(seat, drawnTile, state);
  return drawnTile;
}

// Commit a discard against the power scripts. A trapped tile is cleared after
// the target discards anything; a T4 scripted discard advances the plan, and
// any deviation cancels the rest of the script (this is what protects human
// agency: the server never forces a human's discard).
function noteDiscard(seat, tile, state) {
  if (state.trapDiscard) state.trapDiscard[seat] = null;
  const plan = state.planDiscards && state.planDiscards[seat];
  if (!Array.isArray(plan) || plan.length === 0) return;
  if (norm(plan[0]) === norm(tile)) {
    plan.shift();
    if (plan.length === 0) {
      state.planDiscards[seat] = null;
      if (state.planDraws) state.planDraws[seat] = null;
      if (state.planYaku) state.planYaku[seat] = null;
    }
  } else {
    cancelPlan(seat, state);
  }
}

// Phase 2b: rinshan-slot exchange (Slot Reserver primitive, Spec §5.2).
// Swaps a specific tile from the live pool into deadWall[slotIdx], returning
// the displaced tile to the pool. Wanpai stays exactly 14 tiles.
// Returns true on success, false if the tile is unavailable (caller falls back).
function exchangeDeadWallSlot(state, slotIdx, tile) {
  if (slotIdx < 0 || slotIdx >= state.deadWall.length) return false;
  if (!state.pool.get(tile)) return false;
  state.pool.decrement(tile);
  const old = state.deadWall[slotIdx];
  state.deadWall[slotIdx] = tile;
  state.pool.counts[old] = (state.pool.counts[old] || 0) + 1;
  if (typeof state.onDeadWallSwap === 'function') state.onDeadWallSwap(slotIdx, tile);
  return true;
}

// Weighted rinshan placement: samples the replacement tile from the live pool
// under weightOf and swaps it into deadWall[slotIdx]. This is how rinshan
// "weights" (T1 10x, T2 5x, T3 80%) materialize — the draw itself is a fixed
// slot draw. Returns the placed tile, or null if the pool is exhausted.
function sampleRinshan(state, slotIdx, weightOf) {
  if (slotIdx < 0 || slotIdx >= state.deadWall.length) return null;
  const t = state.pool.sample(weightOf);
  if (t === null) return null;
  const old = state.deadWall[slotIdx];
  state.deadWall[slotIdx] = t;
  state.pool.counts[old] = (state.pool.counts[old] || 0) + 1;
  if (typeof state.onDeadWallSwap === 'function') state.onDeadWallSwap(slotIdx, t);
  return t;
}

module.exports = {
  createMatchState,
  setupDeadWall,
  dealHands,
  executeDrawStep,
  exchangeDeadWallSlot,
  sampleRinshan,
  noteDiscard,
  cancelPlan,
};
