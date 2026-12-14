'use strict';
// headless-table.js — a reusable, scripted Table for conditional-action and
// power-interaction tests.
//
// The existing suites each build a minimal fake ctx by hand. That is fine for
// one hook, but it cannot drive a real turn: draws, riichi validation, kans,
// call-window priority, power scripts and settlement all need the real Table
// adapter. This harness supplies one:
//
//   const h = createHeadlessTable({
//     seed: 7,
//     hands: { 0: [...], 1: [...], ... },
//     deadWall: [...14],
//     powers: { 0: 'hisa', 2: 'yuuki' },
//     humans: [0],                  // all other seats are CPU
//   });
//   h.queue(0, { type: 'Discard', tile: '9p' });
//   await h.runTurn(0);
//
// `runTurn` calls the real `Table.playTurn`, so every conditional branch is the
// production one. `queue` actions are consumed through `Table.request`, which
// is exactly where a human Discard/Riichi/Kan/Ron/Pon/Chi/Pass arrives. CPU
// seats still use the real botDecision path.
//
// The pool is reconstructed from the 136-tile inventory minus the scripted
// hands, melds, rivers and dead wall, so `assertConserved()` is meaningful from
// the first turn.

const assert = require('node:assert/strict');
// CPU turns in a harness should be instant. Set this before requiring Table:
// it captures the delay at module load.
if (process.env.BOT_DELAY_MS === undefined) process.env.BOT_DELAY_MS = '0';
const { Table } = require('../../table');
const P = require('../../protocol');
const core = require('../../../engine/core');
const { PowerDispatcher } = require('../../../engine/powers');
const { FlowManager } = require('../../../engine/powers/flowManager');
const { DynamicPool } = require('../../../engine/powers/dynamicPool');
const { createRNG } = require('../../../engine/rng');
const { fullCounts, norm, DORA_NEXT } = require('../../../engine/tiles');
const { wanpaiPartition } = require('../../../engine/invariants');
const MF = require('../../../engine/match-flow');
const replay = require('../../../engine/replay');
const { ROSTERS } = require('../../rosters');

function eventPayload(entry) {
  const raw = entry.msg || entry.ev;
  if (!raw) return null;
  return raw.Event || raw;
}

function eventName(entry) {
  const payload = eventPayload(entry);
  return payload ? Object.keys(payload)[0] || '' : '';
}

function createHeadlessTable({
  seed = 1,
  dealer = 0,
  bakaze = 1,
  hands = {},
  melds = {},
  discards = {},
  riichi = {},
  deadWall = [],
  doraInd,
  uraInd = [],
  scores = [25000, 25000, 25000, 25000],
  flow = 50,
  powers = {},
  humans = [0],
  armedTiers = [0, 0, 0, 0],
  journal = false,
} = {}) {
  const counts = fullCounts();
  const remove = (tile) => {
    if (!counts[tile]) throw new Error(`headless: scripted state uses more copies of ${tile} than exist`);
    counts[tile]--;
    if (counts[tile] === 0) delete counts[tile];
  };
  for (let s = 0; s < 4; s++) {
    for (const t of hands[s] || []) remove(t);
    for (const m of melds[s] || []) for (const t of m.tiles || []) remove(t);
    for (const t of discards[s] || []) remove(t);
  }
  for (const t of deadWall) remove(t);

  const events = [];
  const errors = [];
  const room = {
    code: 'HEADLESS',
    powerSeats: [0, 1, 2, 3].map((s) => powers[s] || 'none'),
    seats: [0, 1, 2, 3].map((s) =>
      humans.includes(s)
        ? { kind: 'human', name: `P${s}`, connected: true }
        : { kind: 'cpu', level: 'Normal', personality: 'Balanced' }
    ),
    sendTo(seat, msg) {
      events.push({ kind: 'send', seat, msg });
    },
    sendError(seat, code, message) {
      errors.push({ seat, code, message });
    },
    broadcastRoomState() {},
  };

  const t = new Table(room, seed);
  t.broadcast = (ev) => events.push({ kind: 'broadcast', ev });
  t.broadcastMessage = (msg) => events.push({ kind: 'message', msg });
  t.playerHandsInfo = () => [];
  t.scores = [...scores];
  t.kyoku = 0;
  t.honba = 0;
  t.totalRounds = 4;
  t.matchOver = false;
  t.overtime = false;
  t.riichiCarry = 0;
  t.armedTiers = [...armedTiers];
  t.persistentPowerState = [{}, {}, {}, {}];
  t.lastPowerEvent = ['', '', '', ''];
  t.substituted = [false, false, false, false];
  t.journal = journal ? replay.createJournal(seed) : null;
  if (t.journal) replay.startKyoku(t.journal, seed);

  const state = core.createMatchState({ seed });
  state.pool = new DynamicPool(counts, createRNG(seed));
  state.bakaze = bakaze;
  state.dealer = dealer;
  state.deadWall = [...deadWall];
  state.powers = new PowerDispatcher();
  state.powersState = t.persistentPowerState;
  state.flow = new FlowManager(4);
  state.armedTiers = [...armedTiers];
  for (let s = 0; s < 4; s++) {
    const key = powers[s];
    if (key && key !== 'none' && ROSTERS[key]) {
      state.powers.register(s, ROSTERS[key](s, t.persistentPowerState[s]));
    }
    const type = state.powers.powerTypeOf(s);
    state.flow.setMode(s, type);
    const gauge = Array.isArray(flow) ? flow[s] : flow;
    if (type === 'flow') state.flow.set(s, gauge);
  }

  const players = state.players.map((p, s) => {
    p.seat = s;
    p.hand = [...(hands[s] || [])];
    p.melds = (melds[s] || []).map((m) => ({ ...m, tiles: [...(m.tiles || [])] }));
    p.discards = [...(discards[s] || [])];
    p.discardsCalled = 0;
    p.riichi = !!riichi[s];
    p.doubleRiichi = false;
    p.ippatsu = false;
    p.tempFuriten = false;
    p.riichiWaits = [];
    p.lastDrawn = null;
    p.lastDrawWasKan = false;
    p.wasTenpai = false;
    p.isCpu = !humans.includes(s);
    return p;
  });
  state.players = players;
  const dora =
    doraInd || (deadWall.length > MF.doraIndicatorSlots(0).dora ? [deadWall[MF.doraIndicatorSlots(0).dora]] : []);
  const ctx = {
    players,
    state,
    dead: state.deadWall,
    dealer,
    bakaze,
    doraInd: [...dora],
    uraInd: [...uraInd],
    kanCount: 0,
    rinshanIdx: 0,
    kansBy: [0, 0, 0, 0],
    callsMade: 0,
    drawsThisKyoku: 1,
    firstLapDiscards: [],
    suufonDone: false,
    fourRiichiPending: false,
    riichiPool: 0,
    poolTotal: () => state.pool.total(),
    baseDora: () => ctx.doraInd.map(DORA_NEXT),
    uraDora: () => ctx.uraInd.map(DORA_NEXT),
    revealKanDora: () => {
      ctx.kanCount++;
      const slots = MF.doraIndicatorSlots(ctx.kanCount);
      if (slots.revealed) {
        ctx.doraInd.push(state.deadWall[slots.dora]);
        ctx.uraInd.push(state.deadWall[slots.ura]);
      }
      state.doraIndicators = [...ctx.doraInd];
      t.broadcast(P.evDoraIndicatorsUpdated({ doraIndicators: P.tilesToProtocol(ctx.doraInd) }));
    },
  };
  state.doraIndicators = [...ctx.doraInd];
  t.ctx = ctx;

  // Always-on conservation check. Table's own hook is opt-in via SAKI_INVARIANTS,
  // which is exactly the wrong default for a test harness.
  t.assertConserved = (where) => {
    const problems = state.pool.audit(wanpaiPartition(players, [], ctx.dead, ctx.rinshanIdx));
    if (problems.length) throw new Error(`headless: conservation broke ${where}: ${problems.join('; ')}`);
  };

  const queues = new Map();
  const originalRequest = t.request.bind(t);
  t.request = (seat, kinds) => {
    const q = queues.get(seat);
    if (!q || q.length === 0) {
      throw new Error(`headless: seat ${seat} has no scripted action for ${[...kinds].join('/')}`);
    }
    let action = q.shift();
    if (typeof action === 'function') action = action(kinds);
    if (!action) throw new Error(`headless: scripted action for seat ${seat} returned nothing`);
    if (action.type === 'Kan' && action.tile !== undefined && action.tile_index === undefined) {
      action = { ...action, tile_index: P.sakiToTile(action.tile).index };
    }
    if (!kinds.has(action.type)) {
      throw new Error(`headless: seat ${seat} scripted ${action.type}, expected ${[...kinds].join('/')}`);
    }
    return Promise.resolve(action);
  };
  t.cancelRequest = () => {};
  t.originalRequest = originalRequest;

  function queue(seat, action) {
    if (!queues.has(seat)) queues.set(seat, []);
    let prepared = action;
    if (action && action.type === 'Kan' && action.tile !== undefined && action.tile_index === undefined) {
      prepared = { ...action, tile_index: P.sakiToTile(action.tile).index };
    }
    queues.get(seat).push(prepared);
    return t;
  }

  function queueMany(seat, actions) {
    for (const action of actions) queue(seat, action);
    return t;
  }

  async function runTurn(seat) {
    const out = await t.playTurn(seat);
    return out;
  }

  async function run({ startSeat = dealer, maxTurns = 200 } = {}) {
    let seat = startSeat;
    let guard = 0;
    while (guard++ < maxTurns) {
      const out = await runTurn(seat);
      if (out && out.end) return out;
      seat = out && out.next !== undefined ? out.next : (seat + 1) % 4;
      if (t.ctx.poolTotal() <= 0) return { end: true, winner: -1, winBy: null };
    }
    throw new Error(`headless: hand did not finish within ${maxTurns} turns`);
  }

  function eventsOf(name) {
    return events.filter((e) => eventName(e) === name);
  }
  function sent(seat, name) {
    const hit = events.find((e) => e.kind === 'send' && e.seat === seat && eventName(e) === name);
    return hit ? eventPayload(hit)[name] : undefined;
  }
  function broadcast(name) {
    const hit = events.find((e) => e.kind === 'broadcast' && eventName(e) === name);
    return hit ? eventPayload(hit)[name] : undefined;
  }
  function conservationProblems() {
    return state.pool.audit(wanpaiPartition(players, [], ctx.dead, ctx.rinshanIdx));
  }
  function verifyJournal() {
    return replay.verifyJournal(t.journal);
  }

  return {
    table: t,
    state,
    ctx,
    events,
    errors,
    queue,
    queueMany,
    runTurn,
    run,
    eventsOf,
    sent,
    broadcast,
    conservationProblems,
    assertConserved: () => t.assertConserved('harness assertion'),
    verifyJournal,
  };
}

module.exports = { createHeadlessTable };
