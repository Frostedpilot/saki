'use strict';
// suzu.test.js — server integration coverage for Suzu Ueshige (normal-type).
//
// The engine suite pins the weight math; this file proves the bridge exposes
// `suzu`, registers her passive as a normal-type power, and feeds her
// persistent opponent-won-points counter from real settlements — including
// Nagashi Mangan, whose payment must arrive as `points` on the settlement hook.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Room } = require('../room');
const { ROSTERS } = require('../rosters');
const { createHeadlessTable } = require('./helpers/headless-table');

// 13-tile ron wait on 9p: 234m + three honour triplets + 9p. The East, White
// and Green triplets plus 60 fu score as a non-dealer mangan (8,000).
const MANGAN_WAIT = ['1z', '1z', '1z', '5z', '5z', '5z', '6z', '6z', '6z', '2m', '3m', '4m', '9p'];
// 13-tile ron wait on 9p: 234m + three dragon triplets + 9p = Daisangen.
const DAISANGEN_WAIT = ['5z', '5z', '5z', '6z', '6z', '6z', '7z', '7z', '7z', '2m', '3m', '4m', '9p'];

// Three plain, non-winning hands that, together with either winning hand
// above, stay within the four-copy limit of every tile kind.
const PLAIN_A = ['1m', '4m', '7m', '2p', '2p', '5p', '8p', '3s', '3s', '6s', '9s', '2z', '3z'];
const PLAIN_B = ['1m', '4m', '7m', '2p', '5p', '8p', '3s', '6s', '9s', '2z', '3z', '4z', '7z'];
const PLAIN_C = ['1m', '1m', '4m', '7m', '2p', '5p', '8p', '3s', '6s', '9s', '2z', '3z', '4z'];

// 13 terminal/honour discards with a closed, unmelded hand: a Nagashi Mangan
// winner. 8,000 as a non-dealer mangan tsumo (dealer pays 4,000, others 2,000).
const NAGASHI_DISCARDS = ['1m', '9m', '1p', '9p', '1s', '9s', '1z', '2z'];

// Ron on 9p by seat `winner` with seat 2 as the discarder.
function ronOn9p(winner) {
  return { type: 'ron', tile: '9p', from: 2, flags: {}, hits: [{ seat: winner }] };
}

function handsWith(winnerSeat, winningHand) {
  const plain = [PLAIN_A, PLAIN_B, PLAIN_C];
  const hands = {};
  for (let s = 0; s < 4; s++) hands[s] = s === winnerSeat ? winningHand : plain.pop();
  return hands;
}

function lastSuzuIndicator(h) {
  return h
    .eventsOf('SuperpowerIndicator')
    .map((e) => e.ev.SuperpowerIndicator)
    .filter((x) => x.seat === 0)
    .at(-1);
}

test('suzu is registered as a normal roster and accepted by the room', () => {
  assert.equal(typeof ROSTERS.suzu, 'function');
  const room = new Room({}, 'TEST', {});
  room.broadcastRoomState = () => {};
  room.onSetPowers({ seat: 0 }, ['suzu', 'none', 'none', 'none']);
  assert.deepEqual(room.powerSeats, ['suzu', 'none', 'none', 'none']);
});

test('headless Table: Suzu starts dormant as a normal passive pill outside Flow', () => {
  const h = createHeadlessTable({
    seed: 501,
    hands: handsWith(1, MANGAN_WAIT),
    powers: { 0: 'suzu' },
    humans: [0],
    flow: [50, 50, 50, 50],
  });
  h.table.broadcastPowerStatus();
  const indicator = lastSuzuIndicator(h);
  assert.ok(indicator);
  assert.equal(indicator.power, 'suzu');
  assert.equal(indicator.type, 'normal');
  assert.equal(indicator.gauge, null);
  assert.equal(indicator.active, false);
  assert.equal(indicator.activation_available, undefined);
  assert.equal(indicator.status, 'Inactive — 0/30,000 opponent points');
  assert.match(indicator.description, /^Dormant: .*30,000/);

  const hooks = h.state.powers.hooksFor(0);
  assert.equal(hooks.meta.type, 'normal');
  assert.equal(hooks.isPowerActive(), false);
  assert.deepEqual(hooks.getTierInfo(), []);
  // Normal-type powers live outside the Flow economy: gauge pinned at 0.
  assert.equal(h.state.flow.get(0), 0);
  // Dormant draws are neutral for every tile kind.
  assert.equal(hooks.onPowerDraw('6m', h.state), 1.0);
  assert.equal(hooks.onPowerDraw('5m', h.state), 1.0);
  assert.equal(hooks.onPowerDraw('1z', h.state), 1.0);
});

test("Suzu's own ron and her own Nagashi Mangan do not count", async () => {
  const ownRon = createHeadlessTable({
    seed: 502,
    hands: handsWith(0, DAISANGEN_WAIT),
    scores: [100000, 100000, 100000, 100000],
    powers: { 0: 'suzu' },
    humans: [0],
  });
  await ownRon.table.finishHand(0, ronOn9p(0));
  assert.ok(ownRon.table.scores[0] > 100000, 'the dealer Daisangen ron really settled');
  assert.equal(ownRon.table.persistentPowerState[0].suzuOpponentPoints, 0);
  ownRon.table.broadcastPowerStatus();
  let indicator = lastSuzuIndicator(ownRon);
  assert.equal(indicator.active, false);
  assert.equal(indicator.status, 'Inactive — 0/30,000 opponent points');

  const ownNagashi = createHeadlessTable({
    seed: 503,
    hands: {},
    scores: [100000, 100000, 100000, 100000],
    discards: { 0: NAGASHI_DISCARDS, 1: ['2m'], 2: ['2m'], 3: ['2m'] },
    powers: { 0: 'suzu' },
    humans: [0],
  });
  const outcome = await ownNagashi.table.finishHand(-1, null);
  assert.deepEqual(outcome.nagashiSeats, [0]);
  assert.ok(ownNagashi.table.scores[0] > 100000, 'the dealer Nagashi Mangan really settled');
  assert.equal(ownNagashi.table.persistentPowerState[0].suzuOpponentPoints, 0);
  ownNagashi.table.broadcastPowerStatus();
  indicator = lastSuzuIndicator(ownNagashi);
  assert.equal(indicator.active, false);
  assert.equal(indicator.status, 'Inactive — 0/30,000 opponent points');
});

test('opponent wins accumulate across hands and activate Suzu only above 30,000', async () => {
  const h = createHeadlessTable({
    seed: 504,
    hands: handsWith(1, MANGAN_WAIT),
    scores: [100000, 100000, 100000, 100000],
    powers: { 0: 'suzu' },
    humans: [0],
  });
  const hooks = h.state.powers.hooksFor(0);

  // Four non-dealer mangan rons at 8,000 each: 8,000 / 16,000 / 24,000 / 32,000.
  const expected = [8000, 16000, 24000, 32000];
  for (let i = 0; i < expected.length; i++) {
    await h.table.finishHand(1, ronOn9p(1));
    assert.equal(
      h.table.persistentPowerState[0].suzuOpponentPoints,
      expected[i],
      `opponent-won points after hand ${i + 1}`
    );
    h.table.broadcastPowerStatus();
    const indicator = lastSuzuIndicator(h);
    const active = i === expected.length - 1;
    assert.equal(hooks.isPowerActive(), active, `hook active after hand ${i + 1}`);
    assert.equal(indicator.active, active, `HUD active after hand ${i + 1}`);
    if (!active) {
      assert.equal(indicator.status, `Inactive — ${expected[i].toLocaleString('en-US')}/30,000 opponent points`);
    }
  }

  const final = lastSuzuIndicator(h);
  assert.equal(final.active, true);
  assert.equal(final.status, 'Active — 6-9 Surge');
  assert.match(final.description, /^Active — 6-9 Surge/);
  // The same Table's live-draw hook is now active: high numbers are boosted,
  // while a non-advancing non-high tile stays neutral.
  assert.ok(hooks.onPowerDraw('6m', h.state) > 1.0);
  assert.equal(hooks.onPowerDraw('5m', h.state), 1.0);
});

test('exactly 30,000 opponent points is still dormant; the next opponent win activates Suzu', async () => {
  const h = createHeadlessTable({
    seed: 505,
    hands: handsWith(1, MANGAN_WAIT),
    scores: [100000, 100000, 100000, 100000],
    powers: { 0: 'suzu' },
    humans: [0],
  });
  // Arrange the persistent counter at the exact threshold boundary.
  h.table.persistentPowerState[0].suzuOpponentPoints = 30000;
  const hooks = h.state.powers.hooksFor(0);
  h.table.broadcastPowerStatus();
  let indicator = lastSuzuIndicator(h);
  assert.equal(h.table.persistentPowerState[0].suzuOpponentPoints, 30000);
  assert.equal(hooks.isPowerActive(), false);
  assert.equal(indicator.active, false);
  assert.equal(indicator.status, 'Inactive — 30,000/30,000 opponent points');

  await h.table.finishHand(1, ronOn9p(1));
  assert.equal(h.table.persistentPowerState[0].suzuOpponentPoints, 38000);
  h.table.broadcastPowerStatus();
  indicator = lastSuzuIndicator(h);
  assert.equal(hooks.isPowerActive(), true);
  assert.equal(indicator.active, true);
  assert.equal(indicator.status, 'Active — 6-9 Surge');
});

test('Nagashi Mangan passes the winner payment total to Suzu and activates her over repeated hands', async () => {
  const h = createHeadlessTable({
    seed: 506,
    hands: {},
    scores: [100000, 100000, 100000, 100000],
    discards: { 0: ['2m'], 1: NAGASHI_DISCARDS, 2: ['2m'], 3: ['2m'] },
    powers: { 0: 'suzu' },
    humans: [0],
  });
  const payloads = [];
  const settle = h.table.settlePowerHook.bind(h.table);
  h.table.settlePowerHook = (result) => {
    payloads.push(result);
    return settle(result);
  };
  // A carried riichi stick is awarded on top of the winner's scorePoints, but
  // it is not part of the mangan payment and must not enter Suzu's counter.
  h.ctx.riichiPool = 1000;

  const expected = [8000, 16000, 24000, 32000];
  for (let i = 0; i < expected.length; i++) {
    const outcome = await h.table.finishHand(-1, null);
    assert.deepEqual(outcome.nagashiSeats, [1]);
    assert.equal(
      h.table.persistentPowerState[0].suzuOpponentPoints,
      expected[i],
      `Nagashi Mangan points after hand ${i + 1}`
    );
    h.table.broadcastPowerStatus();
    const indicator = lastSuzuIndicator(h);
    assert.equal(indicator.active, i === expected.length - 1);
    if (i < expected.length - 1) assert.match(indicator.status, /^Inactive — /);
  }

  assert.equal(payloads.length, 4);
  for (const payload of payloads) {
    assert.deepEqual(payload, { type: 'tsumo', winner: 1, points: 8000, tag: 'NAGASHI' });
  }
  const final = lastSuzuIndicator(h);
  assert.equal(final.active, true);
  assert.equal(final.status, 'Active — 6-9 Surge');
});
