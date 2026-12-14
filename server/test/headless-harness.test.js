'use strict';
// headless-harness.test.js — exercises the reusable scripted Table.
//
// The point is not to duplicate the unit suites; it is to prove that a test can
// drive the real turn loop with scripted human actions and then observe a power
// interaction through the same adapter the bridge uses.

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createHeadlessTable } = require('./helpers/headless-table');

const HAND13 = ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z', '2z', '3z', '4z'];
const TENPAI13 = ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z', '1z', '2z', '2z'];
const JUNK_A = ['1m', '4m', '7m', '2p', '5p', '8p', '3s', '6s', '9s', '1z', '2z', '3z', '4z'];
const JUNK_B = ['7z', '7z', '1m', '4m', '7m', '2p', '5p', '8p', '3s', '6s', '9s', '1z', '2z'];
const JUNK_C = ['1m', '4m', '7m', '2p', '0p', '8p', '3s', '6s', '9s', '1z', '2z', '3z', '4z'];
// 123m 456p 789s 555z + 7z: a 7z tanki with a dragon yakuhai.
const HISA_WAIT = ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '5z', '5z', '5z', '7z'];
// 234m 567m 234p 555z + 7s: a 7s tanki with a dragon yakuhai.
const RON_WAIT = ['2m', '3m', '4m', '5m', '6m', '7m', '2p', '3p', '4p', '5z', '5z', '5z', '7s'];
const RON_FEED = ['1m', '1m', '1m', '2p', '2p', '2p', '3s', '3s', '3s', '4p', '5p', '6p', '7s'];
const YUUKI_START = ['2m', '3m', '4m', '5m', '6m', '7m', '2p', '3p', '4p', '5s', '6s', '2z', '9p'];

test('scripted discard: the real turn loop draws, discards and conserves', async () => {
  const h = createHeadlessTable({ seed: 11, hands: { 0: HAND13 }, humans: [0] });
  h.queue(0, { type: 'Discard', tile: '4z' });

  const out = await h.runTurn(0);

  assert.equal(out.end, false);
  assert.equal(h.ctx.players[0].discards.at(-1), '4z');
  assert.equal(h.ctx.players[0].hand.length, 13);
  assert.deepEqual(h.conservationProblems(), []);
});

test('scripted riichi: the conditional action is validated and waits are recorded', async () => {
  const h = createHeadlessTable({ seed: 12, hands: { 0: TENPAI13 }, humans: [0] });
  // Resolve the discard at request time: after the draw, the drawn tile is the
  // safe tsumogiri that leaves the original shanpon wait intact.
  h.queue(0, () => ({ type: 'Riichi', tile: h.ctx.players[0].lastDrawn }));

  const out = await h.runTurn(0);

  assert.equal(out.end, false);
  assert.equal(h.ctx.players[0].riichi, true);
  assert.equal(h.ctx.players[0].riichiWaits.length > 0, true);
  assert.equal(h.ctx.players[0].hand.length, 13);
  assert.deepEqual(h.conservationProblems(), []);
});

test('scripted call window: a human ron claim wins the hand', async () => {
  const h = createHeadlessTable({
    seed: 13,
    hands: { 0: RON_FEED, 1: RON_WAIT },
    humans: [0, 1],
  });
  h.queue(0, { type: 'Discard', tile: '7s' });
  h.queue(1, { type: 'Ron' });

  const out = await h.runTurn(0);

  assert.equal(out.end, true);
  assert.equal(out.winner, 1);
  assert.equal(out.winBy.type, 'ron');
  assert.equal(out.winBy.tile, '7s');
  assert.deepEqual(h.conservationProblems(), []);
});

test('power interaction: Hisa T2 traps a CPU draw and the forced discard deals into her', async () => {
  const h = createHeadlessTable({
    seed: 14,
    hands: { 0: HISA_WAIT, 1: JUNK_A, 2: JUNK_B, 3: JUNK_C },
    powers: { 0: 'hisa' },
    humans: [],
    flow: [100, 50, 50, 50],
  });
  const hisa = h.state.powers.hooksFor(0);
  const activation = hisa.tryActivateTier2(h.state);
  assert.equal(activation.ok, true);
  assert.equal(activation.trapTile, '7z');
  assert.ok(Number.isInteger(activation.target));

  const out = await h.runTurn(activation.target);

  assert.equal(out.end, true);
  assert.equal(out.winner, 0);
  assert.equal(out.winBy.type, 'ron');
  assert.deepEqual(h.conservationProblems(), []);
});

test('power interaction: Yuuki T4 scripted draws go through the real draw step', async () => {
  const h = createHeadlessTable({
    seed: 15,
    hands: { 0: YUUKI_START, 1: JUNK_A, 2: JUNK_B, 3: JUNK_A },
    powers: { 0: 'yuuki' },
    humans: [],
    flow: [150, 50, 50, 50],
  });
  const yuu = h.state.powers.hooksFor(0);
  const activation = yuu.tryActivateTier4(h.state, 1);
  assert.equal(activation.ok, true);
  assert.equal(activation.guaranteed, true);
  const planned = h.state.planDraws[0][0];

  assert.equal(await h.table.drawTurn(0), planned);
  assert.equal(h.ctx.players[0].hand.at(-1), planned);
  assert.deepEqual(h.conservationProblems(), []);
});

test('power status: the indicator carries the roster status line', () => {
  const h = createHeadlessTable({
    seed: 16,
    hands: { 0: ['7p', '7p', '7p', '3s', '3s', '3s', '1m', '2m', '3m', '4p', '6p', '1z', '2z'] },
    powers: { 0: 'hisa' },
    humans: [0],
    flow: [100, 50, 50, 50],
  });
  const hisa = h.state.powers.hooksFor(0);
  assert.equal(hisa.tryActivateTier1(h.state, 8).ok, true);
  h.table.broadcastPowerStatus();
  const indicator = h
    .eventsOf('SuperpowerIndicator')
    .map((e) => e.ev.SuperpowerIndicator)
    .find((x) => x.seat === 0);
  assert.ok(indicator);
  assert.match(indicator.status, /Phantom aura 3t/);
});
