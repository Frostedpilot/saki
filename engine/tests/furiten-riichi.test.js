// furiten-riichi.test.js — regression tests for the permanent riichi
// furiten fix (Fix plan Phase 1).
// Rule: passing a winning tile while in riichi = furiten for the rest of
// the kyoku. The temp flag must NOT clear on subsequent draws, while
// non-riichi temp furiten still clears on the next draw.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../helpers');
const { scoreHand } = require('../scoring');

const C = (o) => ({
  dora: [],
  bakaze: 1,
  jikaze: 2,
  riichi: false,
  doubleRiichi: false,
  ippatsu: false,
  kanFlag: false,
  lastFlag: false,
  tenhou: false,
  ...o,
});
// Closed 1-9m + 222p + 33p wait: ron on 3p completes the pair.
const HAND = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '2p', '2p', '2p', '3p'];
const mkP = (over) => ({
  hand: [...HAND],
  melds: [],
  discards: [],
  tempFuriten: false,
  riichi: false,
  doubleRiichi: false,
  ...over,
});
const plist = (p) => [
  p,
  { hand: [], melds: [], discards: [] },
  { hand: [], melds: [], discards: [] },
  { hand: [], melds: [], discards: [] },
];

test('gate: non-riichi temp furiten clears on draw', () => {
  const p = mkP({ tempFuriten: true });
  H.clearTempFuritenOnDraw(p);
  assert.equal(p.tempFuriten, false);
});

test('gate: riichi temp furiten survives draws (permanent furiten)', () => {
  for (const over of [{ riichi: true }, { doubleRiichi: true }, { riichi: true, doubleRiichi: true }]) {
    const p = mkP({ tempFuriten: true, ...over });
    for (let i = 0; i < 5; i++) H.clearTempFuritenOnDraw(p); // several draws pass
    assert.equal(p.tempFuriten, true, JSON.stringify(over));
  }
});

test('riichi passer cannot ron later, but tsumo still works', () => {
  const p = mkP({ riichi: true, tempFuriten: true });
  H.clearTempFuritenOnDraw(p); // next draw: flag must persist
  const att = H.tryRon(p, '3p', C({ riichi: true }), plist(p), []);
  assert.equal(att.win, false);
  assert.equal(att.blocked, true);
  // Same tiles as tsumo: furiten never blocks self-draw.
  const r = scoreHand([...HAND, '3p'], [], null, true, C({ riichi: true }));
  assert.equal(r.isAgari, true);
});

test('non-riichi passer can ron again after their next draw', () => {
  const p = mkP({ tempFuriten: true });
  H.clearTempFuritenOnDraw(p); // own draw clears temp furiten
  const att = H.tryRon(p, '3p', C({}), plist(p), []);
  assert.equal(att.win, true);
});

test('discard furiten still blocks even without temp flag', () => {
  const p = mkP({ discards: ['3p'] });
  const waits = H.getWaits(p, plist(p), [], C({}));
  assert.ok(waits.includes('3p'));
  assert.equal(H.isDiscardFuriten(p, waits), true);
  const att = H.tryRon(p, '3p', C({}), plist(p), []);
  assert.equal(att.win, false);
  assert.equal(att.blocked, true);
  assert.equal(att.reason, 'discard');
});

test('a called discard still counts for discard furiten', () => {
  // The called tile leaves the river visually (popped into calledDiscards),
  // but it remains one of the discarder's own discards for furiten.
  const p = mkP({ discards: [], calledDiscards: ['3p'] });
  const waits = H.getWaits(p, plist(p), [], C({}));
  assert.ok(waits.includes('3p'));
  assert.equal(H.isDiscardFuriten(p, waits), true);
  const att = H.tryRon(p, '3p', C({}), plist(p), []);
  assert.equal(att.win, false);
  assert.equal(att.blocked, true);
  assert.equal(att.reason, 'discard');
});

test('an own call clears temporary furiten, but riichi permanent furiten survives', () => {
  const p = mkP({ tempFuriten: true });
  H.clearTempFuritenOnCall(p);
  assert.equal(p.tempFuriten, false);
  const att = H.tryRon(p, '3p', C({}), plist(p), []);
  assert.equal(att.win, true);

  for (const over of [{ riichi: true }, { doubleRiichi: true }, { riichi: true, doubleRiichi: true }]) {
    const r = mkP({ tempFuriten: true, ...over });
    H.clearTempFuritenOnCall(r);
    assert.equal(r.tempFuriten, true, `riichi permanent furiten survives ${JSON.stringify(over)}`);
  }
});

// ---- diagnostics contract: failed ron attempts carry a reason + waits ----
const openNoYaku = () => ({
  hand: ['1m', '2m', '3m', '4m', '5m', '3z', '3z'],
  melds: [
    { tiles: ['2p', '3p', '4p'], open: true, type: 'chi' },
    { tiles: ['6s', '7s', '8s'], open: true, type: 'chi' },
  ],
  discards: [],
  tempFuriten: false,
});

test('tryRon reports no-yaku with the winning-shape waits (not a furiten block)', () => {
  const p = openNoYaku();
  const att = H.tryRon(p, '3m', C({}), plist(p), []);
  assert.equal(att.win, false);
  assert.equal(att.blocked, undefined, 'not furiten: no-yaku is a separate reason');
  assert.equal(att.reason, 'no-yaku');
  assert.equal(att.r.isAgari, true);
  assert.equal(att.r.han, 0);
  assert.deepEqual(att.waits.sort(), ['3m', '6m']);
});

test('tryRon reports below-minHan (shibari) separately from no-yaku, and houtei clears the floor', () => {
  const p = openNoYaku();
  const shibari = H.tryRon(p, '3m', C({ lastFlag: true }), plist(p), [], { minHan: 2 });
  assert.equal(shibari.win, false);
  assert.equal(shibari.blocked, undefined);
  assert.equal(shibari.reason, 'below-minHan');
  assert.equal(shibari.minHan, 2);
  assert.equal(shibari.r.han, 1, 'houtei is a real yaku, just short of the enchousen floor');
  assert.ok(shibari.waits.includes('3m'));

  const legal = H.tryRon(p, '3m', C({ lastFlag: true }), plist(p), [], { minHan: 1 });
  assert.equal(legal.win, true, 'the same hand is a legal houtei ron outside overtime');
  assert.ok(legal.r.yaku['河底撈魚']);
});

test('tryRon reports noten for an incomplete shape, and furiten attempts keep their waits', () => {
  const p = openNoYaku();
  const noten = H.tryRon(p, '9s', C({}), plist(p), []);
  assert.equal(noten.win, false);
  assert.equal(noten.reason, 'noten');
  assert.equal(noten.blocked, undefined);

  const discardFuri = mkP({ discards: ['3p'] });
  const blocked = H.tryRon(discardFuri, '3p', C({}), plist(discardFuri), []);
  assert.equal(blocked.reason, 'discard');
  assert.equal(blocked.blocked, true);
  assert.ok(blocked.waits.includes('3p'));
});

test('furitenReason: temp takes precedence, then discard, else null', () => {
  const waits = ['3p'];
  assert.equal(H.furitenReason(mkP({}), waits), null);
  assert.equal(H.furitenReason(mkP({ discards: ['3p'] }), waits), 'discard');
  assert.equal(H.furitenReason(mkP({ calledDiscards: ['0p'], discards: [] }), ['5p']), 'discard');
  assert.equal(H.furitenReason(mkP({ tempFuriten: true }), waits), 'temp');
  assert.equal(H.furitenReason(mkP({ tempFuriten: true, discards: ['3p'] }), waits), 'temp');
  assert.equal(H.furitenReason(mkP({ tempFuriten: true }), ['9m', '1z']), 'temp', 'temp blocks regardless of waits');
});
