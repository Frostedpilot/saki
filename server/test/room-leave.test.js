'use strict';
// A deliberate LeaveRoom must never deliver another RoomState to the leaver.
// Mid-game the seat stays present as a disconnected human placeholder while a
// bot substitutes; broadcasting to it overwrote the client's cleared room code
// and stranded it in a ghost lobby.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Room } = require('../room');

function fakeClient(name) {
  const sent = [];
  const ws = {
    readyState: 1,
    send(raw) {
      sent.push(JSON.parse(raw));
    },
  };
  return { client: { ws, sessionToken: `tok-${name}`, displayName: name, room: null, seat: -1 }, sent };
}

test('leaving mid-game stops RoomState broadcasts to the leaver', () => {
  const room = new Room({}, 'LEAVE1', {});
  const a = fakeClient('A');
  const b = fakeClient('B');
  room.addHuman(a.client, 'A');
  room.addHuman(b.client, 'B');
  // Stand in for an in-progress table: seat A becomes a disconnected placeholder.
  room.game = { onHumanDisconnect() {}, broadcastRoomState() {} };
  a.sent.length = 0;
  b.sent.length = 0;

  room.removeHuman(a.client);
  room.broadcastRoomState();

  assert.equal(a.client.room, null);
  assert.equal(room.seats[0].connected, false);
  assert.equal(a.sent.length, 0, 'the leaver receives no RoomState');
  assert.equal(b.sent.length, 1, 'the remaining human still gets RoomState');
  assert.equal(b.sent[0].RoomState.code, 'LEAVE1');
});

test('leaving a pre-game lobby removes the seat and does not notify the leaver', () => {
  const room = new Room({}, 'LEAVE2', {});
  const a = fakeClient('A');
  const b = fakeClient('B');
  room.addHuman(a.client, 'A');
  room.addHuman(b.client, 'B');
  a.sent.length = 0;
  b.sent.length = 0;

  room.removeHuman(a.client);

  assert.equal(a.sent.length, 0);
  assert.equal(b.sent.length, 1);
  assert.equal(b.sent[0].RoomState.seats[0], 'Empty');
});
