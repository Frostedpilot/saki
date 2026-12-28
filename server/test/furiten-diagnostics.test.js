'use strict';
// furiten-diagnostics.test.js — the bridge's explanation for a Ron that was
// blocked or never offered, plus the TileDrawn furiten fields the client
// indicator consumes. A complete, yaku-bearing hand can still be denied Ron:
// the log must say which rule did it and show the waits/history to reproduce.

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createHeadlessTable } = require('./helpers/headless-table');
const H = require('../../engine/helpers');
const P = require('../protocol');

const JUNK0 = ['1z', '1z', '1z', '1z', '2z', '2z', '2z', '9s', '9s', '9s', '9s', '4z', '4z'];
// Closed all-simples hand waiting on 5p: 234m 456m 567m 678s + 5p. Ron on 5p
// (or the red 0p) has tanyao; with riichi it gains riichi/ippatsu/double riichi.
const CLOSED_5P_WAIT = ['2m', '3m', '4m', '4m', '5m', '6m', '5m', '6m', '7m', '6s', '7s', '8s', '5p'];
// Open, complete on 3z but no yaku: chi 234p + chi 678s + 234m + 3z3z 4z4z.
// Houtei or chankan is the only yaku; the 3z pair can be pon (never chi).
const OPEN_NO_YAKU_HAND = ['2m', '3m', '4m', '3z', '3z', '4z', '4z'];
const OPEN_NO_YAKU_MELDS = [
  { tiles: ['2p', '3p', '4p'], open: true, type: 'chi' },
  { tiles: ['6s', '7s', '8s'], open: true, type: 'chi' },
];

async function captureLogs(fn) {
  const lines = [];
  const original = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try {
    const result = await fn();
    return { result, lines };
  } finally {
    console.log = original;
  }
}

function bridgeLines(lines, needle) {
  return lines.filter((line) => line.startsWith('[bridge]') && line.includes(needle));
}

test('discard furiten logs seat, tile, waits, matching discards and tempFuriten once', async () => {
  // Own red 0p discard makes normal 5p (same wait) a discard-furiten ron.
  const h = createHeadlessTable({
    seed: 61,
    hands: { 0: JUNK0, 1: CLOSED_5P_WAIT },
    discards: { 1: ['0p'] },
    humans: [0, 1],
  });
  const { result, lines } = await captureLogs(() => h.table.resolveCallWindow(0, '5p', {}));
  assert.equal(result, null, 'no claim: the only ron candidate is furiten');
  const blocked = bridgeLines(lines, 'ron blocked P1');
  assert.equal(blocked.length, 1, 'one line per affected seat per window');
  assert.match(blocked[0], /^\[bridge\] ron blocked P1 on 5p: reason=discard furiten /);
  assert.match(blocked[0], /waits=\["5p"\]/);
  assert.match(blocked[0], /matchingDiscards=\["5p"\]/);
  assert.match(blocked[0], /discards=\["0p"\]/);
  assert.match(blocked[0], /calledDiscards=\[\]/);
  assert.match(blocked[0], /tempFuriten=false/);
  assert.equal(h.ctx.players[1].tempFuriten, false, 'discard furiten does not set the temp flag');
  assert.equal(h.table.furitenNow(h.ctx.players[1]), true);
  assert.equal(h.table.furitenReason(h.ctx.players[1]), 'discard');
});

test('passing a legal ron logs the temp-furiten marking; the next window explains the block', async () => {
  const h = createHeadlessTable({
    seed: 62,
    hands: { 0: JUNK0, 1: CLOSED_5P_WAIT },
    humans: [0, 1],
  });
  h.queue(1, { type: 'Pass' });
  const first = await captureLogs(() => h.table.resolveCallWindow(0, '5p', {}));
  assert.equal(first.result, null);
  const marked = bridgeLines(first.lines, 'temp furiten set for P1');
  assert.equal(marked.length, 1);
  assert.match(marked[0], /passed ron on 5p /);
  assert.match(marked[0], /waits=\["5p"\]/);
  assert.match(marked[0], /discards=\[\]/);
  assert.match(marked[0], /tempFuriten=true/);
  assert.match(marked[0], /riichi=false/);
  assert.equal(h.ctx.players[1].tempFuriten, true);

  const second = await captureLogs(() => h.table.resolveCallWindow(0, '5p', {}));
  assert.equal(second.result, null);
  const blocked = bridgeLines(second.lines, 'ron blocked P1');
  assert.equal(blocked.length, 1);
  assert.match(blocked[0], /reason=temp furiten /);
  assert.match(blocked[0], /waits=\["5p"\]/);
  assert.match(blocked[0], /tempFuriten=true/);
  assert.match(blocked[0], /riichi=false/);
  assert.equal(bridgeLines(second.lines, 'temp furiten set for P1').length, 0, 'not re-passed');
});

test('a riichi passer stays temp-furiten through draw/call clears and is logged as riichi', async () => {
  const h = createHeadlessTable({
    seed: 63,
    hands: { 0: JUNK0, 1: CLOSED_5P_WAIT },
    riichi: { 1: true },
    humans: [0, 1],
  });
  h.ctx.players[1].ippatsu = true;
  h.queue(1, { type: 'Pass' });
  await h.table.resolveCallWindow(0, '5p', {});
  const p = h.ctx.players[1];
  assert.equal(p.tempFuriten, true);
  H.clearTempFuritenOnDraw(p);
  H.clearTempFuritenOnCall(p);
  assert.equal(p.tempFuriten, true, 'riichi permanent furiten is not cleared');

  const { result, lines } = await captureLogs(() => h.table.resolveCallWindow(0, '5p', {}));
  assert.equal(result, null);
  const blocked = bridgeLines(lines, 'ron blocked P1');
  assert.equal(blocked.length, 1);
  assert.match(blocked[0], /reason=temp furiten /);
  assert.match(blocked[0], /tempFuriten=true/);
  assert.match(blocked[0], /riichi=true/);
  assert.equal(h.table.furitenReason(p), 'temp');
});

test('no-yaku logs reason=no-yaku with waits, han 0, yaku list and history (and no temp flag)', async () => {
  const h = createHeadlessTable({
    seed: 64,
    hands: { 0: JUNK0, 1: OPEN_NO_YAKU_HAND },
    melds: { 1: OPEN_NO_YAKU_MELDS },
    humans: [0, 1],
  });
  h.queue(1, { type: 'Pass' }); // decline the pon so only the ron diagnostic remains
  const { result, lines } = await captureLogs(() => h.table.resolveCallWindow(0, '3z', {}));
  assert.equal(result, null);
  const denied = bridgeLines(lines, 'ron not offered P1');
  assert.equal(denied.length, 1);
  assert.match(denied[0], /^\[bridge\] ron not offered P1 on 3z: reason=no-yaku /);
  assert.deepEqual(JSON.parse(denied[0].match(/waits=(\[[^\]]*\])/)[1]).sort(), ['3z', '4z']);
  assert.match(denied[0], /han=0 minHan=1 yakuman=0 yaku=\[\]/);
  assert.match(denied[0], /discards=\[\]/);
  assert.match(denied[0], /tempFuriten=false/);
  assert.equal(bridgeLines(lines, 'temp furiten set').length, 0, 'a no-yaku shape cannot be a passer');
  assert.equal(h.ctx.players[1].tempFuriten, false);
});

test('below-minHan logs the enchousen floor separately from no-yaku', async () => {
  const h = createHeadlessTable({
    seed: 65,
    hands: { 0: JUNK0, 1: OPEN_NO_YAKU_HAND },
    melds: { 1: OPEN_NO_YAKU_MELDS },
    humans: [0, 1],
  });
  h.table.overtime = true;
  h.queue(1, { type: 'Pass' });
  const { result, lines } = await captureLogs(() => h.table.resolveCallWindow(0, '3z', { houtei: true }));
  assert.equal(result, null);
  const denied = bridgeLines(lines, 'ron not offered P1');
  assert.equal(denied.length, 1);
  assert.match(denied[0], /^\[bridge\] ron not offered P1 on 3z: reason=below minHan /);
  assert.match(denied[0], /han=1 minHan=2 yakuman=0/);
  assert.match(denied[0], /河底撈魚/, 'the yaku list shows the hand really had houtei');
  assert.match(denied[0], /waits=\["3z","4z"\]/);
});

test('a ron rejected by the window predicate logs reason=predicate, not furiten/no-yaku', async () => {
  const h = createHeadlessTable({
    seed: 66,
    hands: { 0: JUNK0, 1: CLOSED_5P_WAIT },
    humans: [0, 1],
  });
  const { result, lines } = await captureLogs(() =>
    h.table.resolveCallWindow(0, '5p', { chankan: true, ronPredicate: () => false })
  );
  assert.equal(result, null);
  const denied = bridgeLines(lines, 'ron not offered P1');
  assert.equal(denied.length, 1);
  assert.match(denied[0], /reason=predicate /);
  assert.match(denied[0], /waits=\["5p"\]/);
  assert.match(denied[0], /tempFuriten=false/);
  assert.equal(bridgeLines(lines, 'ron blocked').length, 0);
  assert.equal(bridgeLines(lines, 'temp furiten set').length, 0);
  assert.equal(h.ctx.players[1].tempFuriten, false);
});

test('TileDrawn carries is_furiten + furiten_reason from the real turn-loop draw', async () => {
  const discardTable = createHeadlessTable({
    seed: 67,
    hands: { 1: CLOSED_5P_WAIT },
    discards: { 1: ['5p'] },
    humans: [1],
  });
  discardTable.queue(1, () => ({ type: 'Discard', tile: discardTable.ctx.players[1].lastDrawn }));
  await discardTable.runTurn(1);
  const discarded = discardTable.sent(1, 'TileDrawn');
  assert.equal(discarded.is_furiten, true);
  assert.equal(discarded.furiten_reason, 'discard');

  const tempTable = createHeadlessTable({
    seed: 68,
    hands: { 1: CLOSED_5P_WAIT },
    riichi: { 1: true },
    humans: [1],
  });
  tempTable.ctx.players[1].tempFuriten = true;
  tempTable.queue(1, () => ({ type: 'Discard', tile: tempTable.ctx.players[1].lastDrawn }));
  await tempTable.runTurn(1);
  const temp = tempTable.sent(1, 'TileDrawn');
  assert.equal(temp.is_furiten, true);
  assert.equal(temp.furiten_reason, 'temp', 'riichi keeps passed-ron furiten through the draw');

  const cleanTable = createHeadlessTable({ seed: 69, hands: { 1: CLOSED_5P_WAIT }, humans: [1] });
  cleanTable.queue(1, () => ({ type: 'Discard', tile: cleanTable.ctx.players[1].lastDrawn }));
  await cleanTable.runTurn(1);
  const clean = cleanTable.sent(1, 'TileDrawn');
  assert.equal(clean.is_furiten, false);
  assert.equal(clean.furiten_reason, null, 'key is present on server events even when not furiten');
});

test('protocol evTileDrawn serializes the optional furiten_reason without adding a variant', () => {
  const base = {
    tile: P.sakiToTile('5p'),
    remaining: 12,
    canTsumo: false,
    canRiichi: false,
    isFuriten: true,
  };
  const discard = P.evTileDrawn({ ...base, furitenReason: 'discard' });
  assert.deepEqual(Object.keys(discard), ['TileDrawn']);
  assert.equal(discard.TileDrawn.furiten_reason, 'discard');
  assert.equal(discard.TileDrawn.is_furiten, true);
  assert.equal(P.evTileDrawn({ ...base, furiten_reason: 'temp' }).TileDrawn.furiten_reason, 'temp');
  const none = P.evTileDrawn({ ...base, isFuriten: false, furitenReason: null });
  assert.equal('furiten_reason' in none.TileDrawn, true);
  assert.equal(none.TileDrawn.furiten_reason, null);
  const legacy = P.evTileDrawn({ ...base });
  assert.equal('furiten_reason' in legacy.TileDrawn, false, 'other producers may omit the optional field');
  assert.equal(legacy.TileDrawn.is_furiten, true);
});
