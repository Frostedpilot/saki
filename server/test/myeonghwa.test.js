'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Table } = require('../table');
const { Room } = require('../room');
const { ROSTERS } = require('../rosters');
const P = require('../protocol');
const replay = require('../../engine/replay');
const { createHeadlessTable } = require('./helpers/headless-table');

const JUNK_HAND = ['1m', '4m', '7m', '2p', '5p', '8p', '3s', '6s', '9s', '1z', '2z', '3z', '4z'];
const JUNK_ALT = ['1m', '4m', '7m', '2p', '7p', '8p', '3s', '6s', '9s', '1z', '2z', '3z', '4z'];
const FOUR_HANDS = { 0: JUNK_HAND, 1: JUNK_HAND, 2: JUNK_HAND, 3: JUNK_ALT };

function realTable(seed, powerSeats) {
  const room = {
    code: 'WIND',
    powerSeats,
    seats: [0, 1, 2, 3].map(() => ({ kind: 'cpu', level: 'Normal', personality: 'Balanced' })),
    sendTo() {},
    broadcastRoomState() {},
    sendError() {},
  };
  const t = new Table(room, seed);
  const events = [];
  t.broadcast = (ev) => events.push(ev);
  t.broadcastMessage = () => {};
  t.assertConserved = () => {};
  t.waitForReady = async () => {};
  t.checkKyuushu = () => -1;
  t.tenpaiSeats = () => [];
  t.matchOver = false;
  t.kyoku = 0;
  t.totalRounds = 8;
  t.dealer = 0;
  t.honba = 0;
  t.playTurn = async () => ({ end: true, winner: -1, winBy: null });
  t.finishHand = async () => ({ aborted: false });
  t.journal = replay.createJournal(seed);
  return { t, events };
}

test('myeonghwa is registered as a normal roster and accepted by the room', () => {
  assert.equal(typeof ROSTERS.myeonghwa, 'function');
  const room = new Room({}, 'TEST', {});
  room.broadcastRoomState = () => {};
  room.onSetPowers({ seat: 0 }, ['myeonghwa', 'none', 'none', 'none']);
  assert.deepEqual(room.powerSeats, ['myeonghwa', 'none', 'none', 'none']);
});

test('protocol parses UsePower with no tile for activation-only powers', () => {
  const parsed = P.parseClientMessage(JSON.stringify({ UsePower: {} }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'UsePower');
  assert.equal(parsed.tile, null);
  assert.equal(P.parseClientMessage(JSON.stringify({ UsePower: { target: 1 } })).ok, false);
});

test('headless Table: Windsong activation uses UsePower, broadcasts WINDSONG and is single-use', () => {
  const h = createHeadlessTable({
    seed: 51,
    hands: FOUR_HANDS,
    doraInd: ['1m'],
    powers: { 0: 'myeonghwa' },
    humans: [0],
  });
  h.table.broadcastPowerStatus();
  const before = h
    .eventsOf('SuperpowerIndicator')
    .map((e) => e.ev.SuperpowerIndicator)
    .filter((x) => x.seat === 0)
    .at(-1);
  assert.ok(before);
  assert.equal(before.type, 'normal');
  assert.equal(before.gauge, null);
  assert.equal(before.activation_available, true);
  assert.match(before.status, /Song ready/);

  const res = h.table.usePower(0, {});
  assert.equal(res.ok, true, JSON.stringify(res));
  const activated = h.eventsOf('PowerActivated').map((e) => e.ev.PowerActivated);
  assert.ok(activated.some((e) => e.power === 'myeonghwa' && e.event_type === 'WINDSONG'));

  const after = h
    .eventsOf('SuperpowerIndicator')
    .map((e) => e.ev.SuperpowerIndicator)
    .filter((x) => x.seat === 0)
    .at(-1);
  assert.equal(after.activation_available, false);
  assert.match(after.status, /Windsong active/);

  const again = h.table.usePower(0, {});
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already-used');
});

test('UsePower is refused between hands without consuming Windsong', () => {
  const h = createHeadlessTable({
    seed: 52,
    hands: FOUR_HANDS,
    powers: { 0: 'myeonghwa' },
    humans: [0],
  });
  h.table.awaitingReady = true;
  const res = h.table.usePower(0, {});
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'round-over');
  assert.equal(h.state.powers.hooksFor(0).canActivate(), true);
});

test('real Table opening hand: seat-wind triplet, normal HUD status, harvest + shape journal replays', async () => {
  const seed = 77;
  const { t, events } = realTable(seed, ['myeonghwa', 'none', 'none', 'none']);
  await t.playOneHand();

  const hand = t.ctx.state.players[0].hand;
  assert.equal(hand.length, 13);
  assert.ok(hand.filter((x) => x === '1z').length >= 3, 'East seat wind triplet is guaranteed');
  const indicator = events
    .filter((e) => e.SuperpowerIndicator)
    .map((e) => e.SuperpowerIndicator)
    .find((x) => x.seat === 0);
  assert.ok(indicator);
  assert.equal(indicator.type, 'normal');
  assert.equal(indicator.gauge, null);
  assert.equal(indicator.activation_available, true);
  assert.match(indicator.status, /seat wind/);
  assert.equal(t.ctx.state.powers.hooksFor(0).onPowerDraw('2z', t.ctx.state), 1.0);

  assert.ok(t.journal.actions.some((a) => a[0] === 'harvest' && a[1] === 0));
  assert.ok(t.journal.actions.some((a) => a[0] === 'shape' && a[1] === 0));
  assert.doesNotThrow(() => replay.verifyJournal(t.journal));
});

test('real Table hand 17 in South: keeps the seat-wind triplet, drops South, and weights live winds x3', async () => {
  const seed = 78;
  const { t } = realTable(seed, ['myeonghwa', 'none', 'none', 'none']);
  t.kyoku = 4; // South 1: before ascension this hand would reserve East + South triplets
  t.persistentPowerState[0].myeonghwaHands = 16;
  await t.playOneHand();

  assert.equal(t.persistentPowerState[0].myeonghwaHands, 17);
  assert.equal(t.ctx.state.bakaze, 2);
  assert.equal(t.ctx.state.dealShape[0].mode, 'harvest');
  assert.deepEqual([...t.ctx.state.dealShape[0].reserved], ['1z', '1z', '1z']);
  const hand = t.ctx.state.players[0].hand;
  assert.equal(hand.length, 13);
  assert.ok(hand.filter((x) => x === '1z').length >= 3);
  const hooks = t.ctx.state.powers.hooksFor(0);
  for (const wind of ['1z', '2z', '3z', '4z']) {
    assert.equal(hooks.onPowerDraw(wind, t.ctx.state), 3.0, wind);
  }
  assert.equal(hooks.onPowerDraw('5m', t.ctx.state), 1.0);
  assert.ok(t.journal.actions.some((a) => a[0] === 'harvest' && a[1] === 0));
  assert.ok(t.journal.actions.some((a) => a[0] === 'shape' && a[1] === 0));
  assert.doesNotThrow(() => replay.verifyJournal(t.journal));
});
