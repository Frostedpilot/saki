'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Table, TOTAL_ROUNDS } = require('../table');
const { Room } = require('../room');
const { ROSTERS } = require('../rosters');
const P = require('../protocol');
const replay = require('../../engine/replay');

test('Takami is registered as a normal roster and accepted by the room', () => {
  assert.equal(typeof ROSTERS.takami, 'function');
  const room = new Room({}, 'TEST', {});
  room.broadcastRoomState = () => {};
  room.onSetPowers({ seat: 0 }, ['takami', 'none', 'none', 'none']);
  assert.deepEqual(room.powerSeats, ['takami', 'none', 'none', 'none']);
});

test('every match is a hanchan: 8 rounds and Hanchan room default', () => {
  assert.equal(TOTAL_ROUNDS, 8);
  const room = new Room({}, 'HANC', {});
  assert.equal(room.length, 'Hanchan');
  assert.equal(P.roomState({ code: 'HANC', seats: [], hostSeat: 0, yourSeat: 0 }).RoomState.length, 'Hanchan');
  const parsed = P.parseClientMessage(JSON.stringify({ CreateRoom: { rules: {} } }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.length, 'Hanchan');
  const t = new Table(room, 1);
  assert.equal(t.totalRounds, 8);
});

test('real Table All-Last hand: harvest starting hand + harvest/shape journal verify', async () => {
  const room = {
    code: 'HARVEST',
    powerSeats: ['takami', 'none', 'none', 'none'],
    seats: [0, 1, 2, 3].map(() => ({ kind: 'cpu', level: 'Normal', personality: 'Balanced' })),
    sendTo() {},
    broadcastRoomState() {},
    sendError() {},
  };
  const seed = 77;
  const t = new Table(room, seed);
  t.broadcast = () => {};
  t.broadcastMessage = () => {};
  t.broadcastPowerStatus = () => {};
  t.assertConserved = () => {};
  t.waitedReady = true;
  t.waitForReady = async () => {};
  t.checkKyuushu = () => -1;
  t.tenpaiSeats = () => [];
  t.matchOver = false;
  t.kyoku = 7; // All Last of a hanchan
  t.totalRounds = 8;
  t.dealer = 0;
  t.honba = 0;
  const harvest = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '4p', '5p', '6p'];
  t.persistentPowerState[0].takamiHarvest = [...harvest];
  t.playTurn = async () => ({ end: true, winner: -1, winBy: null });
  t.finishHand = async () => ({ aborted: false });
  t.journal = replay.createJournal(seed);

  await t.playOneHand();

  const hand = t.ctx.state.players[0].hand;
  assert.deepEqual([...hand].sort(), harvest.slice(2).sort());
  assert.ok(t.journal.actions.some((a) => a[0] === 'harvest' && a[1] === 0));
  assert.ok(t.journal.actions.some((a) => a[0] === 'shape' && a[1] === 0));
  assert.doesNotThrow(() => replay.verifyJournal(t.journal));
});
