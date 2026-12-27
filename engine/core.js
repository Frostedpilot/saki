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
const { KINDS, norm } = require('./tiles');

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
    // (Hisa T2) or a sent dora (Kuro); `planDraws[seat]` is a short forced-draw
    // sequence (Yuuki T4). The tiles stay in `pool.counts` until drawn, so wall
    // counts and conservation stay honest while other seats are forbidden from
    // taking them first.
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
    // Last seat that took a live-wall draw (set by executeDrawStep). Powers
    // that budget future draws (Kuro's dora fence) use it to know who draws
    // next without reading turn state out of the table adapter.
    lastDrawSeat: null,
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
  // Phase 0 pre-deal reservation (Takami's All-Last harvest / Myeonghwa's wind
  // triplets): reserve the requested starting tiles from the full pool BEFORE the
  // wanpai and other hands are allocated, so the requested copies are guaranteed
  // to be in that starting hand.
  if (Array.isArray(state.dealShape)) {
    for (const shape of state.dealShape) {
      if (!shape || shape.mode !== 'harvest') continue;
      shape.reserved = [];
      for (const tile of Array.isArray(shape.tiles) ? shape.tiles : []) {
        if (shape.reserved.length >= 13) break;
        if (state.pool.get(tile) > 0) {
          state.pool.decrement(tile);
          shape.reserved.push(tile);
        }
      }
    }
  }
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

// Box-Muller standard normal draw from the engine RNG. Used by the Phase 0
// gaussian shaping mode (normal Yuuki): the roll's distance from the mean
// selects how good her opening hand is. Kept in core so the roll consumes the
// seeded match RNG and stays deterministic/replayable.
function sampleStandardNormal(rng) {
  let u1 = 0;
  for (let i = 0; i < 16 && u1 <= 1e-12; i++) u1 = rng.next();
  const u2 = rng.next();
  const r = Math.sqrt(-2 * Math.log(Math.max(u1, 1e-12)));
  return r * Math.cos(2 * Math.PI * u2);
}

// ---------- gaussian hand shaping (Phase 0) ----------
// Builds a 13-tile hand with an exact shanten target by composing complete
// melds, taatsu, pairs and isolated tiles from the live inventory (pool + the
// hand being replaced). Every candidate is checked with the real shanten/hairi
// implementation; tile conservation is exact because the old hand is returned
// to the pool and the new hand is removed from it.
const GAUSSIAN_SHANTEN_PATTERNS = {
  0: [
    { melds: 3, taatsu: 1, pairs: 1 },
    { melds: 4, taatsu: 0, pairs: 0 },
  ],
  1: [
    { melds: 3, taatsu: 0, pairs: 1 },
    { melds: 2, taatsu: 2, pairs: 1 },
  ],
  2: [
    { melds: 2, taatsu: 2, pairs: 0 },
    { melds: 2, taatsu: 1, pairs: 1 },
    { melds: 1, taatsu: 3, pairs: 1 },
  ],
  3: [
    { melds: 2, taatsu: 1, pairs: 0 },
    { melds: 1, taatsu: 3, pairs: 0 },
  ],
  4: [
    { melds: 2, taatsu: 0, pairs: 0 },
    { melds: 1, taatsu: 2, pairs: 0 },
    { melds: 1, taatsu: 1, pairs: 1 },
  ],
};

function pickWeightedCode(avail, rng) {
  const codes = Object.keys(avail)
    .filter((c) => avail[c] > 0)
    .sort();
  if (!codes.length) return null;
  let total = 0;
  for (const c of codes) total += avail[c];
  let r = rng.next() * total;
  for (const c of codes) {
    r -= avail[c];
    if (r <= 0) return c;
  }
  return codes[codes.length - 1];
}

function availNormCount(avail, kind) {
  let n = 0;
  for (const c of Object.keys(avail)) if (avail[c] > 0 && norm(c) === kind) n += avail[c];
  return n;
}

function takeNorm(avail, kind, count, rng, out) {
  for (let i = 0; i < count; i++) {
    const choices = {};
    for (const c of Object.keys(avail)) {
      if (avail[c] > 0 && norm(c) === kind) choices[c] = avail[c];
    }
    const picked = pickWeightedCode(choices, rng);
    if (!picked) return false;
    avail[picked]--;
    out.push(picked);
  }
  return true;
}

function addCandidateTiles(candidate, usedNorm, tiles) {
  for (const t of tiles) {
    candidate.push(t);
    const n = norm(t);
    usedNorm[n] = (usedNorm[n] || 0) + 1;
  }
}

function buildGaussianMeld(avail, candidate, usedNorm, rng) {
  const options = [];
  for (const kind of KINDS) {
    if (availNormCount(avail, kind) >= 3) options.push({ type: 'triplet', kind });
  }
  for (const suit of ['m', 'p', 's']) {
    for (let start = 1; start <= 7; start++) {
      const tiles = [`${start}${suit}`, `${start + 1}${suit}`, `${start + 2}${suit}`];
      if (tiles.every((k) => availNormCount(avail, k) >= 1)) options.push({ type: 'seq', tiles });
    }
  }
  if (!options.length) return false;
  const opt = options[Math.floor(rng.next() * options.length)];
  const picked = [];
  if (opt.type === 'triplet') {
    if (!takeNorm(avail, opt.kind, 3, rng, picked)) return false;
  } else {
    for (const kind of opt.tiles) if (!takeNorm(avail, kind, 1, rng, picked)) return false;
  }
  addCandidateTiles(candidate, usedNorm, picked);
  return true;
}

function buildGaussianTaatsu(avail, candidate, usedNorm, rng) {
  const options = [];
  for (const suit of ['m', 'p', 's']) {
    for (let a = 1; a <= 9; a++) {
      for (let d = 1; d <= 2; d++) {
        const b = a + d;
        if (b > 9) continue;
        const x = `${a}${suit}`;
        const y = `${b}${suit}`;
        if (availNormCount(avail, x) >= 1 && availNormCount(avail, y) >= 1) options.push([x, y]);
      }
    }
  }
  if (!options.length) return false;
  const pickedKinds = options[Math.floor(rng.next() * options.length)];
  const picked = [];
  for (const kind of pickedKinds) if (!takeNorm(avail, kind, 1, rng, picked)) return false;
  addCandidateTiles(candidate, usedNorm, picked);
  return true;
}

function buildGaussianPair(avail, candidate, usedNorm, rng) {
  const kinds = KINDS.filter((k) => availNormCount(avail, k) >= 2);
  if (!kinds.length) return false;
  const kind = kinds[Math.floor(rng.next() * kinds.length)];
  const picked = [];
  if (!takeNorm(avail, kind, 2, rng, picked)) return false;
  addCandidateTiles(candidate, usedNorm, picked);
  return true;
}

function pickGaussianIsolated(avail, usedNorm, rng) {
  const codes = Object.keys(avail)
    .filter((c) => avail[c] > 0)
    .sort();
  if (!codes.length) return null;
  const kinds = [...new Set(codes.map(norm))].sort();
  const safe = kinds.filter((kind) => {
    if ((usedNorm[kind] || 0) > 0) return false;
    if (kind[1] === 'z') return true;
    const num = parseInt(kind[0], 10);
    for (const other of Object.keys(usedNorm)) {
      if ((usedNorm[other] || 0) > 0 && other[1] === kind[1]) {
        const dist = Math.abs(parseInt(other[0], 10) - num);
        if (dist >= 1 && dist <= 2) return false;
      }
    }
    return true;
  });
  const fallback = kinds.filter((kind) => (usedNorm[kind] || 0) === 0);
  const poolKinds = safe.length ? safe : fallback;
  if (!poolKinds.length) return null;
  const kind = poolKinds[Math.floor(rng.next() * poolKinds.length)];
  const picked = [];
  if (!takeNorm(avail, kind, 1, rng, picked)) return null;
  return picked[0];
}

function buildGaussianCandidate(availBase, pattern, rng) {
  const avail = { ...availBase };
  const candidate = [];
  const usedNorm = {};
  for (let i = 0; i < pattern.melds; i++) {
    if (!buildGaussianMeld(avail, candidate, usedNorm, rng)) return null;
  }
  for (let i = 0; i < pattern.taatsu; i++) {
    if (!buildGaussianTaatsu(avail, candidate, usedNorm, rng)) return null;
  }
  for (let i = 0; i < pattern.pairs; i++) {
    if (!buildGaussianPair(avail, candidate, usedNorm, rng)) return null;
  }
  const isolated = 13 - candidate.length;
  if (isolated < 0) return null;
  for (let i = 0; i < isolated; i++) {
    const tile = pickGaussianIsolated(avail, usedNorm, rng);
    if (!tile) return null;
    addCandidateTiles(candidate, usedNorm, [tile]);
  }
  if (candidate.length !== 13) return null;
  return { candidate, avail };
}

function shapeGaussianHand(state, seat, shape) {
  const player = state.players[seat];
  const oldHand = [...player.hand];
  const rng = (state.pool && state.pool.rng) || state.rng;
  const roll = sampleStandardNormal(rng);
  const abs = Math.abs(roll);
  const tiers = Array.isArray(shape.tiers) && shape.tiers.length ? shape.tiers : [{ maxAbsZ: Infinity, shanten: 4 }];
  const tier = tiers.find((t) => abs <= t.maxAbsZ) || tiers[tiers.length - 1];
  const targetShanten = Number.isInteger(tier.shanten) ? tier.shanten : 4;
  shape.roll = roll;
  shape.absRoll = abs;
  shape.targetShanten = targetShanten;
  shape.tenhou = !!tier.tenhou;
  shape.closeness = Math.max(0, 1 - abs / 3);

  const availBase = { ...(state.pool.counts || {}) };
  for (const t of oldHand) availBase[t] = (availBase[t] || 0) + 1;
  const patterns = GAUSSIAN_SHANTEN_PATTERNS[targetShanten] || GAUSSIAN_SHANTEN_PATTERNS[4];
  const attempts = Number.isInteger(shape.attempts) ? shape.attempts : 220;
  let chosen = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const pattern = patterns[Math.floor(rng.next() * patterns.length)];
    const built = buildGaussianCandidate(availBase, pattern, rng);
    if (!built) continue;
    if (TrajectoryPlanner.shantenOf(built.candidate) !== targetShanten) continue;
    if (state.dealAvoidDora && built.candidate.some((t) => isAvoidedDealTile(t, state.dealAvoidDora))) continue;
    if (targetShanten === 0) {
      const h = TrajectoryPlanner.hairiOf(built.candidate);
      const waits = h && h.wait ? Object.keys(h.wait) : [];
      if (!waits.length) continue;
      const live = waits.some((k) => {
        const base = norm(k);
        return Object.keys(built.avail).some((c) => built.avail[c] > 0 && norm(c) === base);
      });
      if (!live) continue;
    }
    chosen = built;
    break;
  }
  if (!chosen) return false;

  returnTiles(state.pool, oldHand);
  for (const t of chosen.candidate) {
    if (state.pool.get(t) <= 0) throw new Error(`core.shapeGaussianHand: tile ${t} unavailable`);
    state.pool.decrement(t);
  }
  player.hand = chosen.candidate;
  return true;
}

// Kuro's Phase 0 no-dora deal restriction: an avoid spec names the opening
// dora kind(s) and always bans red fives. Any seat whose 13-tile hand still
// holds a forbidden tile returns it to the pool and samples a replacement.
function isAvoidedDealTile(tile, avoid) {
  if (!avoid || !tile) return false;
  if (avoid.red && /^0[mps]$/.test(tile)) return true;
  const kinds = Array.isArray(avoid.kinds) ? avoid.kinds : [];
  return kinds.map(norm).includes(norm(tile));
}

function avoidDoraTilesInHand(state, seat, avoid) {
  const player = state.players[seat];
  if (!player || !Array.isArray(player.hand) || !state.pool) return false;
  const forbidden = [];
  const kept = [];
  for (const tile of player.hand) {
    if (isAvoidedDealTile(tile, avoid)) forbidden.push(tile);
    else kept.push(tile);
  }
  if (!forbidden.length) return false;
  // Return the banned dealt tiles to the live pool, then draw replacements
  // with a weight function that excludes every avoided kind and red five.
  for (const tile of forbidden) state.pool.counts[tile] = (state.pool.counts[tile] || 0) + 1;
  const weights = {};
  for (const code of Object.keys(state.pool.counts || {})) {
    weights[code] = isAvoidedDealTile(code, avoid) ? 0 : 1;
  }
  const replacements = [];
  for (let i = 0; i < forbidden.length; i++) {
    let picked = state.pool.sample(weights);
    if (picked === null) picked = state.pool.sample();
    if (picked === null) {
      // Extremely defensive: put everything back if the pool had no live
      // replacement at all.
      for (const r of replacements) state.pool.counts[r] = (state.pool.counts[r] || 0) + 1;
      for (const tile of forbidden) state.pool.decrement(tile);
      return false;
    }
    replacements.push(picked);
  }
  player.hand = [...kept, ...replacements];
  return true;
}

// Number of live-wall draws `seat` receives from a fresh wall of `wallTotal`
// tiles with `dealer` opening the cycle. Mirrors kuro.remainingDrawsForSeat
// with `lastDrawSeat == null`; used while treating Kuro's opening-hand tiles as
// draws from the same wall funnel.
function drawsFromFreshWall(wallTotal, seat, dealer, nSeats) {
  if (wallTotal <= 0) return 0;
  const n = nSeats || 4;
  const full = Math.floor(wallTotal / n);
  const rem = wallTotal % n;
  const offset = (((seat - dealer) % n) + n) % n;
  return full + (offset < rem ? 1 : 0);
}

// Hypergeometric funnel weights for one draw: D dora remain for R draw slots.
// Non-dora copies keep weight 1; each dora copy gets wd = (N - D) / (R - D),
// so the next tile is dora with probability exactly D / R. When D >= R every
// remaining slot is forced to be dora (dora weight 1, non-dora weight 0).
// Conservation is preserved by DynamicPool.sample, which decrements the pick.
function doraFunnelDrawWeights(pool, avoid, doraCount, drawsLeft) {
  if (!pool || doraCount <= 0 || drawsLeft <= 0) return null;
  const codes = Object.keys(pool.counts || {}).filter((code) => pool.counts[code] > 0);
  const total = pool.total();
  const forced = doraCount >= drawsLeft || total <= doraCount;
  const weights = {};
  if (forced) {
    for (const code of codes) weights[code] = isAvoidedDealTile(code, avoid) ? 1 : 0;
    return weights;
  }
  const doraWeight = (total - doraCount) / (drawsLeft - doraCount);
  for (const code of codes) weights[code] = isAvoidedDealTile(code, avoid) ? doraWeight : 1;
  return weights;
}

// Kuro's opening hand participates in the wall funnel: each of her starting
// tiles is treated as a draw with D / R dora probability, where R counts the
// current tile plus her remaining opening tiles plus her future live draws.
// Once the 13 tiles are assembled she owns every live dora exactly as her
// hypergeometric quota requires (unless a later kan dora overflows).
function funnelDoraIntoHand(state, seat, avoid) {
  const player = state.players && state.players[seat];
  if (!player || !Array.isArray(player.hand) || !state.pool) return false;
  const size = player.hand.length;
  if (size <= 0) return false;
  const pool = state.pool;
  returnTiles(pool, player.hand);
  const nSeats = state.players.length || 4;
  const dealer = Number.isInteger(state.dealer) ? state.dealer : 0;
  const wallAfterDeal = Math.max(0, pool.total() - size);
  let drawsLeft = size + drawsFromFreshWall(wallAfterDeal, seat, dealer, nSeats);
  const nextHand = [];
  for (let i = 0; i < size; i++) {
    let doraCount = 0;
    for (const [code, count] of Object.entries(pool.counts || {})) {
      if (count > 0 && isAvoidedDealTile(code, avoid)) doraCount += count;
    }
    const weights = doraFunnelDrawWeights(pool, avoid, doraCount, drawsLeft);
    const picked = weights ? pool.sample(weights) : pool.sample();
    if (picked === null) throw new Error('core.funnelDoraIntoHand: pool exhausted');
    nextHand.push(picked);
    drawsLeft--;
  }
  player.hand = nextHand;
  return true;
}

function shapeHand(state, seat, shape) {
  if (shape && shape.mode === 'gaussian') {
    shapeGaussianHand(state, seat, shape);
    return;
  }
  if (shape && shape.mode === 'weighted') {
    shapeWeightedHand(state, seat, shape);
    return;
  }
  if (shape && (shape.mode === 'identity' || shape.mode === 'harvest')) return;
  const player = state.players[seat];
  const oldHand = [...player.hand];
  const oldShanten = TrajectoryPlanner.shantenOf(oldHand);
  const target = Number.isInteger(shape.targetShanten) ? shape.targetShanten : 2;
  if (oldShanten <= target) return;
  const attempts = Number.isInteger(shape.attempts) ? shape.attempts : 40;
  const weights = (tile) => {
    if (isAvoidedDealTile(tile, state.dealAvoidDora)) return 0;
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

// Phase 0 weighted reshape (Myeonghwa's >16-hand wind bias): return the
// seat's normally dealt 13 tiles to the pool, then resample the same 13 slots
// with `shape.weights` (tile kind/code -> multiplier, default weight otherwise).
// Only the seat's old hand plus the live pool are touched, so replay's atomic
// shape action reproduces the hand without knowing the weights.
function weightedWeightFn(shape) {
  const table = shape && shape.weights && typeof shape.weights === 'object' ? shape.weights : {};
  const fallback = shape && Number.isFinite(shape.defaultWeight) ? shape.defaultWeight : 1.0;
  return (tile) => {
    const n = norm(tile);
    const raw = Object.prototype.hasOwnProperty.call(table, tile) ? table[tile] : table[n];
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : fallback;
  };
}

function shapeWeightedHand(state, seat, shape) {
  const player = state.players[seat];
  const oldHand = [...player.hand];
  if (!player || !oldHand.length || !state.pool) return false;
  returnTiles(state.pool, oldHand);
  const weightOf = weightedWeightFn(shape);
  const nextHand = [];
  for (let i = 0; i < oldHand.length; i++) {
    let tile = state.pool.sample(weightOf);
    if (tile === null) tile = state.pool.sample();
    if (tile === null) {
      returnTiles(state.pool, nextHand);
      for (const t of oldHand) state.pool.decrement(t);
      return false;
    }
    nextHand.push(tile);
  }
  player.hand = nextHand;
  return true;
}

// Phase 0+1 combined helper: deal 13 tiles per seat from the pool. Roster
// onPreDeal hooks may leave a `dealShape` request (Yuuki's T4 deal is shaped
// toward a fast simple/East hand; Myeonghwa's >16-hand wind bias); the shape
// runs after all seats are dealt so it cannot bias another seat's deal.
function dealHands(state) {
  const need = state.players.map((p) => {
    const shape = state.dealShape && state.dealShape[p.seat];
    if (shape && shape.mode === 'harvest') {
      const reserved = Array.isArray(shape.reserved) ? shape.reserved : [];
      p.hand = [...reserved];
      return Math.max(0, 13 - reserved.length);
    }
    return 13;
  });
  for (let k = 0; k < 13; k++) {
    for (const p of state.players) {
      if (k >= need[p.seat]) continue;
      const t = state.pool.sample();
      if (t === null) throw new Error('core.dealHands: pool exhausted');
      p.hand.push(t);
    }
  }
  for (const p of state.players) {
    const shape = state.dealShape && state.dealShape[p.seat];
    if (shape) shapeHand(state, p.seat, shape);
  }
  if (state.dealAvoidDora) {
    const funnelSeat =
      state.dealDoraFunnel && Number.isInteger(state.dealDoraFunnel.seat) ? state.dealDoraFunnel.seat : -1;
    for (const p of state.players) {
      if (p.seat === funnelSeat) continue;
      avoidDoraTilesInHand(state, p.seat, state.dealAvoidDora);
    }
    if (funnelSeat >= 0 && state.players[funnelSeat]) {
      funnelDoraIntoHand(state, funnelSeat, state.dealAvoidDora);
    }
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

function takePowerForcedDraw(seat, state) {
  if (!state.powers || typeof state.powers.takeForcedDraw !== 'function') return null;
  const tile = state.powers.takeForcedDraw(seat, state);
  if (typeof tile !== 'string' || state.pool.get(tile) <= 0) return null;
  state.pool.decrement(tile);
  return tile;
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
  if (state.powers && typeof state.powers.enforceDoraOwnership === 'function') {
    state.powers.enforceDoraOwnership(state);
  }
  const player = state.players[seat];
  const forced =
    takePendingDraw(seat, state) ||
    takePlannedDraw(seat, state) ||
    takeHaiteiAnchor(seat, state) ||
    takePowerForcedDraw(seat, state);
  if (forced !== null) {
    player.hand.push(forced);
    // A scripted draw that already reaches tenpai/agari ends the script; the
    // remaining planned discard would only risk breaking the shape.
    if (TrajectoryPlanner.shantenOf(player.hand) <= 0) cancelPlan(seat, state);
    state.lastDrawSeat = seat;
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
  state.lastDrawSeat = seat;
  state.powers.onPostDraw(seat, drawnTile, state);
  return drawnTile;
}

// Commit a discard against the power scripts. A trapped tile is cleared after
// the target discards anything; a T4 scripted discard advances the plan, and
// any deviation cancels the rest of the script (this is what protects human
// agency: the server never forces a human's discard).
function noteDiscard(seat, tile, state) {
  if (state.trapDiscard) state.trapDiscard[seat] = null;
  if (state.powers && typeof state.powers.broadcastDiscard === 'function') {
    const player = state.players && state.players[seat];
    const turn = player && Array.isArray(player.discards) ? player.discards.length : undefined;
    state.powers.broadcastDiscard(seat, tile, state, { turn });
  }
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
  sampleStandardNormal,
  shapeGaussianHand,
  isAvoidedDealTile,
  avoidDoraTilesInHand,
  drawsFromFreshWall,
  doraFunnelDrawWeights,
  funnelDoraIntoHand,
};
