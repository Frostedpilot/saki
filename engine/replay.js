// replay.js — deterministic action journal + verifier (Fix plan Phase 5).
// Records { initialSeed, kyokuSeeds, actions } per match; replays the
// deal/draw/discard/call sequence through core.js to verify every logged draw
// was live, every meld could have been built from the tiles it claims, and
// conservation holds at every step.
//
// The bridge server is the production writer: with SAKI_JOURNAL_DIR set,
// server/journal.js records a match and writes it to disk, and
// scripts/verify-journal.mjs replays the file. Journal action grammar (see
// `record`):
//   ['kyoku',   index, kyokuSeed]
//   ['harvest', seat, { tiles }]       — Phase 0 harvest pre-deal reservation (Takami's All-Last hand)
//   ['shape',   seat, { hand }]        — Phase 0 hand shaping (Yuuki T4 / normal Yuuki / identity)
//   ['draw',    seat, tile]            — a live-wall draw
//   ['rinshan', seat, tile]            — a replacement draw, taken from the wanpai
//   ['dealSwap', null, { slot, tile }] — a pre-deal power swapped a live tile into wanpai
//   ['swap',    null, { slot, tile }]  — a power moved a live tile into a wanpai slot
//   ['doraSwap', null, { from, to }]   — a power exchanged two dead-wall slots
//                                        (Yuuki's dora-indicator alignment,
//                                        Kuro's dead-wall dora sealing)
//   ['seal',    seat, { tile, replacement, slot, target? }] — a power moved a
//                                        dora tile out of a seat's hand/meld into
//                                        a dead-wall slot (Kuro's Dragon Road)
//   ['discard', seat, tile]
//   ['call',    seat, { kind, tiles, from, called }]
// `kind` is chi|pon|daiminkan (open: `from` owns the river, `called` is their
// last discard, `tiles` includes it) or ankan|kakan (from own hand; `tiles` is
// the 4-tile meld, and a kakan upgrades an existing pon of `tiles[0]`).
// A `swap` is the Slot Reserver primitive (`core.sampleRinshan`): the live tile
// leaves the pool and the displaced wanpai tile returns to it, so a later
// `rinshan` is verifiable.
// Tiles are exact strings, so a journal that spells an aka as '5m' verifies
// against a '5m', not the red '0m'.
const core = require('./core');
const { assertDeadWall } = require('./invariants');
const { norm } = require('./tiles');

function createJournal(initialSeed) {
  return { initialSeed, kyokuSeeds: [], actions: [] };
}

function startKyoku(journal, kyokuSeed) {
  journal.kyokuSeeds.push(kyokuSeed);
  journal.actions.push(['kyoku', journal.kyokuSeeds.length - 1, kyokuSeed]);
}

function record(journal, seat, type, payload) {
  journal.actions.push([type, seat, payload === undefined ? null : payload]);
}

function toJSON(journal) {
  return JSON.stringify(journal);
}
function fromJSON(str) {
  const j = JSON.parse(str);
  if (typeof j.initialSeed !== 'number' || !Array.isArray(j.actions)) {
    throw new Error('replay.fromJSON: invalid journal');
  }
  // A journal without per-kyoku seeds replays via createRNG(undefined),
  // which is a nondeterministic Math.random wrapper — it "verifies" nothing.
  // Require the seeds array up front instead of failing deep in verifyJournal.
  if (!Array.isArray(j.kyokuSeeds)) {
    throw new Error('replay.fromJSON: missing kyokuSeeds (cannot deterministically verify)');
  }
  return j;
}

// Applies one call to the reconstructed table. Open calls take their tile from
// the discarder's river; ankan takes all four from hand; kakan promotes an
// existing pon. Throws on the first thing that could not have happened.
function applyCall(payload, seat, hands, rivers, melds) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.tiles)) {
    throw new Error(`replay: malformed call for seat ${seat}`);
  }
  const { kind, tiles, from, called } = payload;
  const takeFromHand = (tile) => {
    const i = hands[seat].indexOf(tile);
    if (i < 0) throw new Error(`replay: call tile ${tile} not in hand (seat ${seat})`);
    hands[seat].splice(i, 1);
  };

  if (kind === 'ankan') {
    if (tiles.length !== 4) throw new Error(`replay: ankan needs 4 tiles (seat ${seat})`);
    for (const t of tiles) takeFromHand(t);
    melds[seat].push([...tiles]);
    return;
  }
  if (kind === 'kakan') {
    if (tiles.length !== 4) throw new Error(`replay: kakan needs 4 tiles (seat ${seat})`);
    const pon = melds[seat].find((m) => m.length === 3 && m.every((t) => norm(t) === norm(tiles[0])));
    if (!pon) throw new Error(`replay: kakan ${tiles[0]} with no pon meld (seat ${seat})`);
    takeFromHand(tiles[3]);
    pon.push(tiles[3]);
    return;
  }
  if (kind !== 'chi' && kind !== 'pon' && kind !== 'daiminkan') {
    throw new Error(`replay: unknown call kind ${kind} (seat ${seat})`);
  }
  if (from === undefined || from === null) {
    throw new Error(`replay: open ${kind} without a discarder (seat ${seat})`);
  }
  const river = rivers[from];
  if (river.length === 0 || river[river.length - 1] !== called) {
    throw new Error(`replay: called tile ${called} is not seat ${from}'s last discard`);
  }
  river.pop();
  const handTiles = [...tiles];
  const ci = handTiles.indexOf(called);
  if (ci < 0) throw new Error(`replay: called tile ${called} not among the meld tiles (seat ${seat})`);
  handTiles.splice(ci, 1);
  for (const t of handTiles) takeFromHand(t);
  melds[seat].push([...tiles]);
}

// Replays one kyoku: rebuilds the pool from the kyoku seed, then checks each
// logged draw was still live, each discard came from the hand, and each call
// could have been assembled from the river and the hand. Throws on the first
// mismatch; returns { draws, discards, calls } on success.
function verifyKyoku(kyokuSeed, actions) {
  const state = core.createMatchState({ seed: kyokuSeed });
  // Harvest reservations happen before the wanpai and hands are allocated, so
  // pre-apply them to the dealShape request before setupDeadWall/dealHands.
  const harvestActions = actions.filter((a) => a[0] === 'harvest');
  if (harvestActions.length) {
    state.dealShape = state.players.map(() => null);
    for (const [, seat, payload] of harvestActions) {
      if (!Number.isInteger(seat) || seat < 0 || seat >= state.players.length) {
        throw new Error(`replay: harvest seat out of range (seat ${seat})`);
      }
      const tiles = payload && Array.isArray(payload.tiles) ? payload.tiles : null;
      if (!tiles || tiles.some((t) => typeof t !== 'string')) {
        throw new Error(`replay: malformed harvest tiles for seat ${seat}`);
      }
      state.dealShape[seat] = { mode: 'harvest', tiles: [...tiles] };
    }
  }
  core.setupDeadWall(state);
  assertDeadWall(state.deadWall);
  // Pre-deal powers (Kuro's dora quota/red redistribution) may swap live tiles
  // into the wanpai before any hand is dealt. Apply those swaps before the
  // generic deal so the recorded Phase 0 hands below are allocated from the
  // same normalized wall.
  const dealSwaps = actions.filter((a) => a[0] === 'dealSwap');
  for (const [, , payload] of dealSwaps) {
    const { slot, tile } = payload || {};
    if (!Number.isInteger(slot) || slot < 0 || slot >= state.deadWall.length) {
      throw new Error(`replay: bad dealSwap wanpai slot ${slot}`);
    }
    if (typeof tile !== 'string' || !state.pool.get(tile)) {
      throw new Error(`replay: dealSwap tile ${tile} not live`);
    }
    const displaced = state.deadWall[slot];
    state.pool.decrement(tile);
    state.deadWall[slot] = tile;
    state.pool.counts[displaced] = (state.pool.counts[displaced] || 0) + 1;
  }
  core.dealHands(state);
  const hands = state.players.map((p) => [...p.hand]);
  const rivers = state.players.map(() => []);
  const melds = state.players.map(() => []);
  let draws = 0,
    discards = 0,
    calls = 0;
  // Phase 0 shapes are recorded after every hand was dealt. Apply them
  // atomically (return all shaped seats' dealt hands first, then allocate the
  // recorded hands) so seat order cannot cause a false "tile not live" clash.
  const shapeEntries = [];
  for (let ai = 0; ai < actions.length; ai++) {
    if (actions[ai][0] !== 'shape') continue;
    const [, seat, payload] = actions[ai];
    const at = ` (action ${ai})`;
    const hand = payload && payload.hand;
    if (!Array.isArray(hand) || hand.length !== 13) {
      throw new Error(`replay: malformed shape for seat ${seat}${at}`);
    }
    if (!Number.isInteger(seat) || seat < 0 || seat >= hands.length) {
      throw new Error(`replay: shape seat out of range${at}`);
    }
    shapeEntries.push({ seat, hand, at });
  }
  if (shapeEntries.length) {
    const initiallyReturned = new Set();
    for (const { seat } of shapeEntries) {
      if (initiallyReturned.has(seat)) continue;
      initiallyReturned.add(seat);
      for (const t of hands[seat]) state.pool.counts[t] = (state.pool.counts[t] || 0) + 1;
      hands[seat] = [];
    }
    for (const { seat, hand, at } of shapeEntries) {
      for (const t of hands[seat]) state.pool.counts[t] = (state.pool.counts[t] || 0) + 1;
      for (const t of hand) {
        if (!state.pool.get(t)) throw new Error(`replay: shaped hand tile ${t} not live${at}`);
        state.pool.decrement(t);
      }
      hands[seat] = [...hand];
    }
  }
  // Wanpai slots are fixed indices: a rinshan draw takes deadWall[rinshanIdx]
  // and leaves the array intact (the tile is now in a hand), exactly like
  // engine/core.js and Table.ctx.dead. Splicing here would shift every later
  // slot and make a subsequent power swap target the wrong tile.
  let rinshanIdx = 0;
  for (let ai = 0; ai < actions.length; ai++) {
    const [type, seat, payload] = actions[ai];
    const at = ` (action ${ai})`;
    if (type === 'kyoku' || type === 'harvest' || type === 'dealSwap' || type === 'shape') continue;
    if (type === 'draw') {
      if (!state.pool.get(payload)) throw new Error(`replay: draw ${payload} not live (seat ${seat})${at}`);
      state.pool.decrement(payload);
      hands[seat].push(payload);
      draws++;
    } else if (type === 'rinshan') {
      if (rinshanIdx >= state.deadWall.length) {
        throw new Error(`replay: rinshan ${payload} past the wanpai (seat ${seat})${at}`);
      }
      if (state.deadWall[rinshanIdx] !== payload) {
        throw new Error(`replay: rinshan ${payload} is not wanpai slot ${rinshanIdx} (seat ${seat})${at}`);
      }
      rinshanIdx++;
      hands[seat].push(payload);
      draws++;
    } else if (type === 'swap') {
      const { slot, tile } = payload || {};
      if (!Number.isInteger(slot) || slot < rinshanIdx || slot >= state.deadWall.length) {
        throw new Error(`replay: bad wanpai slot ${slot}${at}`);
      }
      if (!state.pool.get(tile)) throw new Error(`replay: swap-in ${tile} not live${at}`);
      const displaced = state.deadWall[slot];
      state.pool.decrement(tile);
      state.deadWall[slot] = tile;
      state.pool.counts[displaced] = (state.pool.counts[displaced] || 0) + 1;
    } else if (type === 'doraSwap') {
      const { from, to } = payload || {};
      if (!Number.isInteger(from) || !Number.isInteger(to)) {
        throw new Error(`replay: malformed doraSwap${at}`);
      }
      if (from < 0 || to < 0 || from >= state.deadWall.length || to >= state.deadWall.length) {
        throw new Error(`replay: doraSwap slot out of range${at}`);
      }
      [state.deadWall[from], state.deadWall[to]] = [state.deadWall[to], state.deadWall[from]];
    } else if (type === 'seal') {
      const {
        tile,
        replacement,
        displaced,
        slot,
        target,
        meld: meldIdx,
        index: tileIdx,
        fromPool,
        appended,
      } = payload || {};
      if (!Number.isInteger(seat) || seat < 0 || seat >= hands.length) {
        throw new Error(`replay: seal seat out of range${at}`);
      }
      if (typeof tile !== 'string' || typeof replacement !== 'string') {
        throw new Error(`replay: malformed seal${at}`);
      }
      if (!appended) {
        if (!Number.isInteger(slot) || slot < 0 || slot >= state.deadWall.length) {
          throw new Error(`replay: seal slot out of range${at}`);
        }
        const expected = displaced === undefined ? replacement : displaced;
        if (state.deadWall[slot] !== expected) {
          throw new Error(`replay: seal dead-wall slot mismatch${at}`);
        }
        state.deadWall[slot] = tile;
        if (fromPool && displaced !== undefined) {
          state.pool.decrement(replacement);
          state.pool.counts[displaced] = (state.pool.counts[displaced] || 0) + 1;
        }
      } else {
        state.deadWall.push(tile);
        if (fromPool) state.pool.decrement(replacement);
      }
      if (target === 'meld') {
        let tiles = null;
        if (Array.isArray(melds[seat]) && Number.isInteger(meldIdx) && Number.isInteger(tileIdx)) {
          const meld = melds[seat][meldIdx];
          tiles = Array.isArray(meld) ? meld : meld && meld.tiles;
        }
        if (!Array.isArray(tiles) || tiles[tileIdx] !== tile) {
          throw new Error(`replay: seal meld tile ${tile} not in place${at}`);
        }
        tiles[tileIdx] = replacement;
      } else {
        const hi = hands[seat].indexOf(tile);
        if (hi < 0) throw new Error(`replay: seal tile ${tile} not in hand (seat ${seat})${at}`);
        hands[seat][hi] = replacement;
      }
    } else if (type === 'discard') {
      const i = hands[seat].indexOf(payload);
      if (i < 0) throw new Error(`replay: discard ${payload} not in hand (seat ${seat})${at}`);
      hands[seat].splice(i, 1);
      rivers[seat].push(payload);
      discards++;
    } else if (type === 'call') {
      applyCall(payload, seat, hands, rivers, melds);
      calls++;
    }
    const parts = [
      ...hands.map((h) => [...h]),
      ...melds.map((m) => m.flat()),
      ...rivers.map((r) => [...r]),
      state.deadWall.slice(rinshanIdx),
    ];
    const problems = state.pool.audit(parts);
    if (problems.length) {
      throw new Error(`replay: conservation broke after ${type} (seat ${seat})${at}: ${problems.join('; ')}`);
    }
  }
  return { draws, discards, calls };
}

function verifyJournal(journal) {
  if (!journal || !Array.isArray(journal.kyokuSeeds) || !Array.isArray(journal.actions)) {
    throw new Error('replay.verifyJournal: invalid journal (missing kyokuSeeds/actions)');
  }
  let kyoku = -1;
  let total = { draws: 0, discards: 0, calls: 0 };
  let current = [];
  const flush = () => {
    if (current.length || kyoku >= 0) {
      const r = verifyKyoku(journal.kyokuSeeds[kyoku], current);
      total.draws += r.draws;
      total.discards += r.discards;
      total.calls += r.calls;
      current = [];
    }
  };
  for (const a of journal.actions) {
    if (a[0] === 'kyoku') {
      flush();
      kyoku = a[1];
      continue;
    }
    current.push(a);
  }
  flush();
  return total;
}

module.exports = { createJournal, startKyoku, record, toJSON, fromJSON, verifyKyoku, verifyJournal };
