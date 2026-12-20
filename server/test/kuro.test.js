'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHeadlessTable } = require('./helpers/headless-table');
const { createKuroHooks } = require('../../engine/powers/rosters/kuro');
const { ROSTERS } = require('../rosters');
const { Room } = require('../room');
const P = require('../protocol');
const { fullCounts } = require('../../engine/tiles');

const JUNK_A = ['1m', '4m', '7m', '2p', '5p', '8p', '3s', '6s', '9s', '1z', '2z', '3z', '4z'];
const JUNK_B = ['7z', '7z', '1m', '4m', '7m', '2p', '5p', '8p', '3s', '6s', '9s', '1z', '2z'];
const JUNK_C = ['1m', '4m', '7m', '2p', '0p', '8p', '3s', '6s', '9s', '1z', '2z', '3z', '4z'];
const TENPAI13 = ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z', '1z', '2z', '2z'];

test('Kuro is registered as a normal roster and accepted by the room', () => {
  assert.equal(typeof ROSTERS.kuro, 'function');
  const room = new Room({}, 'TEST', {});
  room.broadcastRoomState = () => {};
  room.onSetPowers({ seat: 0 }, ['kuro', 'none', 'none', 'none']);
  assert.deepEqual(room.powerSeats, ['kuro', 'none', 'none', 'none']);
});

test('protocol parses UsePower with a saki tile string or protocol tile', () => {
  const a = P.parseClientMessage(JSON.stringify({ UsePower: { tile: '0m', target: 2 } }));
  assert.deepEqual(a, { ok: true, kind: 'UsePower', tile: '0m', target: 2 });
  const b = P.parseClientMessage(JSON.stringify({ UsePower: { tile: { index: 4, red_dora: true }, target: 1 } }));
  assert.deepEqual(b, { ok: true, kind: 'UsePower', tile: '0m', target: 1 });
  assert.equal(P.parseClientMessage(JSON.stringify({ UsePower: { target: 1 } })).ok, false);
});

test('headless Table: normal indicator exposes activation and Table.usePower sends a dora', async () => {
  const h = createHeadlessTable({
    seed: 41,
    hands: { 0: JUNK_A, 1: JUNK_B, 2: JUNK_C, 3: JUNK_A },
    doraInd: ['1m'], // dora 2m
    powers: { 0: 'kuro' },
    humans: [0],
  });
  h.table.broadcastPowerStatus();
  const indicator = h
    .eventsOf('SuperpowerIndicator')
    .map((e) => e.ev.SuperpowerIndicator)
    .find((x) => x.seat === 0);
  assert.ok(indicator);
  assert.equal(indicator.type, 'normal');
  assert.equal(indicator.gauge, null);
  assert.equal(indicator.activation_available, true);
  assert.match(indicator.status, /Send ready/);

  const res = h.table.usePower(0, { tile: '2m', target: 2 });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.deepEqual(h.state.pendingDraw[2], { tile: '2m', source: 'kuro-send' });
  const activated = h.eventsOf('PowerActivated').map((e) => e.ev.PowerActivated);
  assert.ok(activated.some((e) => e.power === 'kuro' && e.event_type === 'DORA_SEND'));

  // Target seat 2 (an opponent) draws the sent dora on its next live draw.
  const drawn = await h.table.drawTurn(2);
  assert.equal(drawn, '2m');
  assert.equal(h.ctx.players[2].hand.at(-1), '2m');
  assert.deepEqual(h.conservationProblems(), []);
  // A second activation is refused and consumes nothing.
  const again = h.table.usePower(0, { tile: '0m', target: 1 });
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already-used');
});

test('headless Table: riichi discard of a dora disables Dragon Road through the real discard path', async () => {
  // Leave two live 2m copies (dora) plus three neutral tiles in the wall:
  // pool total 5 -> seat 0 has R=2 draws left, D=2 == R forces her next draw
  // to be a dora under the D/R funnel, no overflow is sealed away, and 4 wall
  // tiles remain after the draw so riichi is legal.
  const counts = fullCounts();
  for (const tile of TENPAI13) {
    counts[tile]--;
    if (counts[tile] === 0) delete counts[tile];
  }
  const liveKeep = { '2m': 2, '4s': 3 };
  const soak = [];
  for (const [tile, n] of Object.entries(counts)) {
    const keep = liveKeep[tile] || 0;
    for (let i = 0; i < n - keep; i++) soak.push(tile);
  }
  const h = createHeadlessTable({
    seed: 42,
    hands: { 0: TENPAI13 },
    discards: { 1: soak },
    doraInd: ['1m'], // dora 2m; forced draw pulls a 2m
    powers: { 0: 'kuro' },
    humans: [0],
  });
  h.queue(0, () => ({ type: 'Riichi', tile: h.ctx.players[0].lastDrawn }));
  const out = await h.runTurn(0);
  assert.equal(out.end, false);
  assert.equal(h.ctx.players[0].riichi, true);
  assert.equal(h.ctx.players[0].discards.at(-1), '2m');
  const hooks = h.state.powers.hooksFor(0);
  assert.equal(hooks.isPowerActive(), false, 'riichi discard of a dora still triggers Dora Repulsion');
  h.table.broadcastPowerStatus();
  const indicators = h
    .eventsOf('SuperpowerIndicator')
    .map((e) => e.ev.SuperpowerIndicator)
    .filter((x) => x.seat === 0);
  const last = indicators.at(-1);
  assert.equal(last.active, false);
  assert.match(last.status, /Disabled/);
  assert.equal(last.activation_available, false);
  assert.deepEqual(h.conservationProblems(), []);

  // Persistent state means the next hand stays disabled too.
  const nextHand = createKuroHooks(0, h.table.persistentPowerState[0]);
  assert.equal(nextHand.isPowerActive(), false);
});
