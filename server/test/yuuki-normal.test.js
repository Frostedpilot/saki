'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Table } = require('../table');
const { Room } = require('../room');
const { ROSTERS } = require('../rosters');
const { createYuukiNormalHooks } = require('../../engine/powers/rosters/yuuki-normal');

test('yuuki-normal is registered as a normal roster and accepted by the room', () => {
  assert.equal(typeof ROSTERS['yuuki-normal'], 'function');
  const room = new Room({}, 'TEST', {});
  room.broadcastRoomState = () => {};
  room.onSetPowers({ seat: 0 }, ['yuuki-normal', 'none', 'none', 'none']);
  assert.deepEqual(room.powerSeats, ['yuuki-normal', 'none', 'none', 'none']);
});

test('real Table hand: seed 9 first East dealer rolls tenhou and wins on the opening draw', async () => {
  const room = {
    code: 'NORMALY',
    powerSeats: ['yuuki-normal', 'none', 'none', 'none'],
    seats: [0, 1, 2, 3].map(() => ({ kind: 'cpu', level: 'Normal', personality: 'Balanced' })),
    sendTo() {},
    broadcastRoomState() {},
    sendError() {},
  };
  const t = new Table(room, 9);
  const events = [];
  t.broadcast = (ev) => events.push(ev);
  t.broadcastMessage = () => {};
  t.room.sendTo = () => {};

  await t.playOneHand();

  const won = events.find((e) => e.RoundWon);
  assert.ok(won, 'the opening forced Tenhou draw must settle the hand immediately');
  const rw = won.RoundWon;
  assert.equal(rw.winner, 'East');
  assert.ok(rw.yaku_list.some((item) => JSON.stringify(item).includes('BlessingOfHeaven')));
  assert.ok(t.scores[0] > 25000, 'dealer Tenhou tsumo pays the dealer');
  // The starting indicator stream reports her as a normal passive with HUD status.
  const indicator = events
    .filter((e) => e.SuperpowerIndicator)
    .map((e) => e.SuperpowerIndicator)
    .find((x) => x.seat === 0);
  assert.ok(indicator);
  assert.equal(indicator.type, 'normal');
  assert.equal(indicator.gauge, null);
  assert.equal(indicator.activation_available, undefined);
  assert.match(indicator.status, /TENHOU/);

  // A dealer win repeats the deal (same dealer seat): the next hand is still
  // active. Once the deal rotates away from seat 0, the power is permanently dead.
  const repeatHand = createYuukiNormalHooks(0, t.persistentPowerState[0]);
  assert.equal(repeatHand.isPowerActive(t.ctx.state), true);
  t.ctx.state.dealer = 1;
  const afterRotate = createYuukiNormalHooks(0, t.persistentPowerState[0]);
  assert.equal(afterRotate.isPowerActive(t.ctx.state), false);
  assert.match(afterRotate.getStatus(t.ctx.state), /Dead weight/);
});
