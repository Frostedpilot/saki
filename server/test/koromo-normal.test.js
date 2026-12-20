'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Table } = require('../table');
const { Room } = require('../room');
const { ROSTERS } = require('../rosters');

test('koromo-normal is registered as a normal roster and accepted by the room', () => {
  assert.equal(typeof ROSTERS['koromo-normal'], 'function');
  const room = new Room({}, 'TEST', {});
  room.broadcastRoomState = () => {};
  room.onSetPowers({ seat: 0 }, ['koromo-normal', 'none', 'none', 'none']);
  assert.deepEqual(room.powerSeats, ['koromo-normal', 'none', 'none', 'none']);
});

test('real Table hand: koromo-normal starts on New Moon and reports the normal passive pill', async () => {
  const room = {
    code: 'MOON',
    powerSeats: ['koromo-normal', 'none', 'none', 'none'],
    seats: [0, 1, 2, 3].map(() => ({ kind: 'cpu', level: 'Normal', personality: 'Balanced' })),
    sendTo() {},
    broadcastRoomState() {},
    sendError() {},
  };
  const t = new Table(room, 5);
  const events = [];
  t.broadcast = (ev) => events.push(ev);
  t.broadcastMessage = () => {};
  t.room.sendTo = () => {};
  t.waitForReady = async () => {};
  t.checkKyuushu = () => -1;
  t.playTurn = async () => ({ end: true, winner: -1, winBy: null });
  t.finishHand = async () => ({ aborted: false });

  await t.playOneHand();

  const indicator = events
    .filter((e) => e.SuperpowerIndicator)
    .map((e) => e.SuperpowerIndicator)
    .find((x) => x.seat === 0);
  assert.ok(indicator, 'normal passive indicator is broadcast');
  assert.equal(indicator.power, 'koromo-normal');
  assert.equal(indicator.type, 'normal');
  assert.equal(indicator.gauge, null);
  assert.equal(indicator.available_tiers.length, 0);
  assert.equal(indicator.activation_available, undefined);
  assert.match(indicator.status, /New Moon 0%/);

  const hooks = t.ctx.state.powers.hooksFor(0);
  assert.equal(hooks.meta.type, 'normal');
  assert.equal(hooks._state().handNumber, 1);
  assert.equal(t.persistentPowerState[0].koromoNormalHands, 1);
});
