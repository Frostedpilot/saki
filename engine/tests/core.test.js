const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createMatchState,
  setupDeadWall,
  dealHands,
  executeDrawStep,
  exchangeDeadWallSlot,
  sampleRinshan,
  noteDiscard,
} = require('../core');
const { PowerDispatcher } = require('../powers/index');
const { createYuukiHooks } = require('../powers/rosters/yuuki');
const { shantenOf } = require('../powers/trajectoryPlanner');

test('Phase 2: a power that weights every live kind zero cannot strand the wall', () => {
  const s = createMatchState({ seed: 1 });
  setupDeadWall(s);
  dealHands(s);
  s.powers = new PowerDispatcher();
  s.powers.register(0, { onPowerDraw: () => 0 });
  const before = s.pool.total();
  const drawn = executeDrawStep(0, s);
  assert.equal(typeof drawn, 'string', 'fallback must draw rather than end the hand');
  assert.equal(s.pool.total(), before - 1);
});

test('Phase 0/1: fresh state has 136, dead wall 14, hands 13 each', () => {
  const s = createMatchState({ seed: 1 });
  assert.equal(s.pool.total(), 136);
  setupDeadWall(s);
  assert.equal(s.deadWall.length, 14);
  assert.equal(s.pool.total(), 122);
  dealHands(s);
  for (const p of s.players) assert.equal(p.hand.length, 13);
  assert.equal(s.pool.total(), 70); // 136 - 14 - 52
});

test('dead-wall swaps notify the journal hook', () => {
  const s = createMatchState({ seed: 1 });
  setupDeadWall(s);
  dealHands(s);
  const swaps = [];
  s.onDeadWallSwap = (slot, tile) => swaps.push([slot, tile]);

  const live = Object.keys(s.pool.counts)[0];
  assert.equal(exchangeDeadWallSlot(s, 0, live), true);
  assert.deepEqual(swaps[0], [0, live]);

  const sampled = sampleRinshan(s, 1, () => 1);
  assert.ok(sampled);
  assert.deepEqual(swaps[1], [1, sampled]);
});

test('Phase 0/1 lifecycle: onPreDeal and onWallSetup fire around the wall setup', () => {
  const s = createMatchState({ seed: 5 });
  s.powers = new PowerDispatcher();
  const seen = [];
  s.powers.register(0, {
    onPreDeal(ctx) {
      seen.push(['pre', ctx.deadWall, s.deadWall.length, s.players[0].hand.length]);
    },
    onWallSetup(ctx) {
      seen.push(['wall', ctx.deadWall === s.deadWall, s.deadWall.length, s.players[0].hand.length]);
    },
  });
  setupDeadWall(s);
  // Phase 0: no wall yet, no hands. Phase 1: a 14-slot wall, still no hands.
  assert.deepEqual(seen, [
    ['pre', null, 0, 0],
    ['wall', true, 14, 0],
  ]);
  dealHands(s);
  assert.equal(s.players[0].hand.length, 13);
});

test('Phase 0/1 lifecycle: hooks are dispatched for every seat, not just seat 0', () => {
  const s = createMatchState({ seed: 6 });
  s.powers = new PowerDispatcher();
  const preSeats = [];
  const wallSeats = [];
  for (let seat = 0; seat < 4; seat++) {
    s.powers.register(seat, {
      onPreDeal() {
        preSeats.push(seat);
      },
      onWallSetup() {
        wallSeats.push(seat);
      },
    });
  }
  setupDeadWall(s);
  assert.deepEqual(preSeats, [0, 1, 2, 3]);
  assert.deepEqual(wallSeats, [0, 1, 2, 3]);
});

test('Phase 0/1 lifecycle: a throwing hook is warned and ignored, the wall still builds', () => {
  const s = createMatchState({ seed: 7 });
  s.powers = new PowerDispatcher();
  s.powers.register(0, {
    onPreDeal() {
      throw new Error('boom');
    },
    onWallSetup() {
      throw new Error('boom');
    },
  });
  assert.doesNotThrow(() => setupDeadWall(s));
  assert.equal(s.deadWall.length, 14);
});

test('Phase 2: draw step grows hand by 1 and shrinks pool by 1', () => {
  const s = createMatchState({ seed: 2 });
  setupDeadWall(s);
  dealHands(s);
  const before = s.pool.total();
  const t = executeDrawStep(0, s);
  assert.ok(typeof t === 'string');
  assert.equal(s.players[0].hand.length, 14);
  assert.equal(s.pool.total(), before - 1);
});

test('determinism: same seed -> same dealt hands and draw', () => {
  const mk = () => {
    const s = createMatchState({ seed: 42 });
    setupDeadWall(s);
    dealHands(s);
    executeDrawStep(0, s);
    return s.players.map((p) => [...p.hand].sort());
  };
  assert.deepEqual(mk(), mk());
});

test('different seeds diverge', () => {
  const mk = (seed) => {
    const s = createMatchState({ seed });
    setupDeadWall(s);
    dealHands(s);
    return s.players[0].hand.join(',');
  };
  assert.notEqual(mk(1), mk(2));
});

test('empty pool draw returns null without throwing', () => {
  const s = createMatchState({ seed: 1 });
  setupDeadWall(s);
  dealHands(s);
  let n = 0,
    t;
  while ((t = executeDrawStep(n % 4, s)) !== null) {
    n++;
    s.players[n % 4].hand.pop();
    s.players[n % 4].discards.push(t);
  }
  assert.equal(s.pool.total(), 0);
  assert.equal(executeDrawStep(0, s), null);
});

test('long horizon: full 70-draw hand with discards keeps conservation', () => {
  const s = createMatchState({ seed: 7 });
  setupDeadWall(s);
  dealHands(s);
  let draws = 0;
  for (let turn = 0; turn < 70; turn++) {
    const seat = turn % 4;
    const t = executeDrawStep(seat, s);
    assert.ok(t !== null, `exhausted early at turn ${turn}`);
    draws++;
    // simple discard: drop the drawn tile straight back to discards
    s.players[seat].hand.pop();
    s.players[seat].discards.push(t);
    s.flow.onLegalDiscard(seat);
    if (turn % 10 === 0) {
      const parts = [...s.players.flatMap((p) => [p.hand, p.discards]), s.deadWall];
      assert.deepEqual(s.pool.audit(parts), [], `audit fail at turn ${turn}`);
    }
  }
  assert.equal(draws, 70);
  const parts = [...s.players.flatMap((p) => [p.hand, p.discards]), s.deadWall];
  assert.deepEqual(s.pool.audit(parts), []);
});

test('long horizon chain: 8 consecutive hands, no cross-hand leakage', () => {
  let flowCarry = null;
  for (let hand = 0; hand < 8; hand++) {
    const s = createMatchState({ seed: 100 + hand });
    setupDeadWall(s);
    dealHands(s);
    assert.equal(s.pool.total(), 70);
    for (let turn = 0; turn < 70; turn++) {
      const seat = turn % 4;
      const t = executeDrawStep(seat, s);
      s.players[seat].hand.pop();
      s.players[seat].discards.push(t);
    }
    assert.equal(s.pool.total(), 0);
    const parts = [...s.players.flatMap((p) => [p.hand, p.discards]), s.deadWall];
    assert.deepEqual(s.pool.audit(parts), [], `hand ${hand} leak`);
    flowCarry = s.flow; // engines recreate flow per hand; just ensure no crash
  }
  assert.ok(flowCarry !== null);
});

test('slot chain across a hand: reserve rinshan + haitei, then take', () => {
  const s = createMatchState({ seed: 5 });
  setupDeadWall(s);
  dealHands(s);
  // pick a tile still live in the pool (hand[0] may already be exhausted)
  const target = Object.keys(s.pool.counts)[0];
  assert.ok(target);
  const before = s.pool.total();
  assert.equal(s.pool.reserveSlot(target, 'RINSHAN_0'), true);
  assert.equal(s.pool.total(), before - 1);
  assert.equal(s.pool.takeSlot('RINSHAN_0'), target);
  s.players[0].hand.push(target); // taken slot tile re-enters inventory (e.g. rinshan draw)
  // failed reservation leaves pool untouched
  const missing = s.pool.reserveSlot('RINSHAN_0', 'NOPE_SLOT');
  void missing;
  const parts = [...s.players.flatMap((p) => [p.hand, p.discards]), s.deadWall];
  assert.deepEqual(s.pool.audit(parts), []);
});

test('biased-hook chain still conserves over a full drain', () => {
  const s = createMatchState({ seed: 9 });
  const d = new PowerDispatcher();
  d.register(0, { onPowerDraw: (tile) => (tile === '1z' ? 8.0 : 1.0) });
  s.powers = d;
  setupDeadWall(s);
  dealHands(s);
  let n = 0;
  while (s.pool.total() > 0) {
    const seat = n % 4;
    const t = executeDrawStep(seat, s);
    assert.ok(t !== null);
    s.players[seat].hand.pop();
    s.players[seat].discards.push(t);
    n++;
    assert.ok(n < 200, 'drain runaway');
  }
  const parts = [...s.players.flatMap((p) => [p.hand, p.discards]), s.deadWall];
  assert.deepEqual(s.pool.audit(parts), []);
});

test('flow accrues across a hand via discards (economy chain)', () => {
  const s = createMatchState({ seed: 3 });
  setupDeadWall(s);
  dealHands(s);
  for (let i = 0; i < 10; i++) s.flow.onLegalDiscard(0);
  assert.equal(s.flow.get(0), 15);
  assert.equal(s.flow.tier(0), 0);
  for (let i = 0; i < 10; i++) s.flow.onLegalDiscard(0);
  assert.ok(s.flow.canAfford(0, 25));
});

test('a trapped draw is forced, flagged for discard, and cleared after the discard', () => {
  const s = createMatchState({ seed: 2 });
  setupDeadWall(s);
  s.pool.counts = { '5z': 1 };
  s.pendingDraw[1] = { tile: '5z', trap: true };

  assert.equal(executeDrawStep(1, s), '5z');
  assert.equal(s.trapDiscard[1], '5z');
  assert.equal(s.pendingDraw[1], null);

  noteDiscard(1, '1m', s);
  assert.equal(s.trapDiscard[1], null);
});

test('a planned draw sequence advances only on the scripted discard', () => {
  const s = createMatchState({ seed: 3 });
  setupDeadWall(s);
  s.players[0].hand = ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z', '2z', '3z', '4z'];
  s.pool.counts = { '9s': 3 };
  s.planDraws[0] = ['9s', '9s', '9s'];
  s.planDiscards[0] = ['1m', '2m', '3m'];

  assert.equal(executeDrawStep(0, s), '9s');
  noteDiscard(0, '1m', s);
  assert.deepEqual(s.planDiscards[0], ['2m', '3m']);
  assert.deepEqual(s.planDraws[0], ['9s', '9s']);

  assert.equal(executeDrawStep(0, s), '9s');
  noteDiscard(0, '3m', s);
  assert.equal(s.planDiscards[0], null, 'a deviation cancels the rest of the script');
  assert.equal(s.planDraws[0], null);
});

test('the Haitei anchor is forced for its owner and stolen by another drawer', () => {
  const s = createMatchState({ seed: 4 });
  setupDeadWall(s);
  s.pool.counts = { '7s': 1 };
  s.haiteiAnchor = { seat: 0, tile: '7s', calls: 0 };
  assert.equal(executeDrawStep(0, s), '7s');
  assert.equal(s.haiteiAnchor, null);

  s.pool.counts = { '7s': 1 };
  s.haiteiAnchor = { seat: 0, tile: '7s', calls: 0 };
  assert.equal(executeDrawStep(1, s), '7s');
  assert.equal(s.haiteiAnchor, null, 'an opponent drawing the final tile steals the anchor');
});

test('Phase 0: Yuuki T4 armed shapes her East deal toward a fast hand', () => {
  const s = createMatchState({ seed: 7 });
  s.bakaze = 1;
  s.armedTiers = [4, 0, 0, 0];
  s.powers = new PowerDispatcher();
  s.powers.register(0, createYuukiHooks(0));
  setupDeadWall(s);
  dealHands(s);

  assert.equal(s.players[0].hand.length, 13);
  assert.ok(shantenOf(s.players[0].hand) <= 2, `shaped hand is ${shantenOf(s.players[0].hand)}-shanten`);
  assert.deepEqual(
    s.pool.audit([s.players.flatMap((p) => p.hand), s.deadWall]),
    [],
    'shaping must not break the 136-tile inventory'
  );
});

test('Phase 0: an unarmed Yuuki deal is left untouched', () => {
  const s = createMatchState({ seed: 8 });
  s.bakaze = 1;
  s.armedTiers = [0, 0, 0, 0];
  s.powers = new PowerDispatcher();
  s.powers.register(0, createYuukiHooks(0));
  setupDeadWall(s);
  assert.equal(s.dealShape[0], null);
});

test('Phase 0 + T4: an armed shaped deal yields a guaranteed Turn-4 script', () => {
  const s = createMatchState({ seed: 7 });
  s.bakaze = 1;
  s.armedTiers = [4, 0, 0, 0];
  s.powers = new PowerDispatcher();
  const yuuki = createYuukiHooks(0);
  s.powers.register(0, yuuki);
  s.flow.set(0, 150);
  setupDeadWall(s);
  dealHands(s);

  assert.ok(shantenOf(s.players[0].hand) <= 2);
  const activation = yuuki.tryActivateTier4(s, 1);
  assert.equal(activation.ok, true);
  assert.equal(activation.guaranteed, true);
  assert.equal(s.planDraws[0].length, 3);
  assert.equal(s.planDiscards[0].length, 3);
});
