const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTakamiHooks, isAllLast, selectHarvestHand } = require('../powers/rosters/takami');
const { createMatchState, setupDeadWall, dealHands, noteDiscard } = require('../core');
const { PowerDispatcher } = require('../powers');
const replay = require('../replay');
const { fullCounts } = require('../tiles');

function dealtTakami({ seed = 1, kyoku = 7, totalRounds = 8, persistent = {} } = {}) {
  const state = createMatchState({ seed });
  state.powers = new PowerDispatcher();
  const hooks = createTakamiHooks(0, persistent);
  state.powers.register(0, hooks);
  state.flow.setMode(0, state.powers.powerTypeOf(0));
  state.dealer = 0;
  state.bakaze = 2;
  state.kyoku = kyoku;
  state.totalRounds = totalRounds;
  setupDeadWall(state);
  dealHands(state);
  return { state, hooks };
}

const sorted = (a) => [...a].sort();

test('Takami is a normal-type power outside the Flow economy', () => {
  const { state, hooks } = dealtTakami({ kyoku: 0 });
  assert.equal(hooks.meta.type, 'normal');
  assert.equal(state.powers.powerTypeOf(0), 'normal');
  assert.equal(state.flow.isNormal(0), true);
  assert.equal(state.flow.get(0), 0);
  assert.deepEqual(hooks.getTierInfo(state), []);
  assert.equal(isAllLast(state), false);
});

test('isAllLast: true on the final hand index and repeated all-last', () => {
  assert.equal(isAllLast({ kyoku: 7, totalRounds: 8 }), true);
  assert.equal(isAllLast({ kyoku: 6, totalRounds: 8 }), false);
  assert.equal(isAllLast({ kyoku: 3, totalRounds: 4 }), true);
  assert.equal(isAllLast({ allLast: true }), true);
  assert.equal(isAllLast(null), false);
});

test('selectHarvestHand keeps the latest 13 discards in oldest-to-newest order', () => {
  const harvest = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '4p', '5p', '6p'];
  assert.deepEqual(selectHarvestHand(harvest), harvest.slice(2));
  assert.deepEqual(selectHarvestHand(harvest.slice(0, 4)), harvest.slice(0, 4));
});

test('selectHarvestHand respects the physical four-copy limit when skipping older duplicates', () => {
  // Five 1m discards are impossible to put in one hand: only four are kept,
  // newest first, and older duplicates are ignored.
  const harvest = ['9s', '9s', '1m', '1m', '1m', '1m', '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m'];
  const selected = selectHarvestHand(harvest);
  assert.equal(selected.filter((t) => t === '1m').length, 4);
  assert.equal(selected.length, 13);
  assert.ok(selected.includes('9s'));
  assert.equal(selected.filter((t) => t === '9s').length, 1);
  const full = fullCounts();
  const counts = {};
  for (const t of selected) counts[t] = (counts[t] || 0) + 1;
  for (const [t, n] of Object.entries(counts)) assert.ok(n <= full[t]);
});

test('All Last: harvest tiles become Takami starting hand and conservation holds', () => {
  const harvest = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '4p', '5p', '6p'];
  const persistent = { takamiHarvest: [...harvest] };
  const { state, hooks } = dealtTakami({ seed: 5, persistent });
  assert.equal(state.dealShape[0].mode, 'harvest');
  assert.equal(state.dealShape[0].reserved.length, 13);
  assert.deepEqual(sorted(state.players[0].hand), sorted(harvest.slice(2)));
  assert.deepEqual(hooks._state().shapeTiles, harvest.slice(2));
  assert.deepEqual(
    state.pool.audit([...state.players.flatMap((p) => [p.hand, p.discards, p.melds]), state.deadWall]),
    []
  );
  assert.match(hooks.getStatus(state), /Harvest 13\/13/);
});

test('fewer than 13 harvested tiles fill the remaining starting slots with a normal deal', () => {
  const persistent = { takamiHarvest: ['1m', '0p', '9s'] };
  const { state } = dealtTakami({ seed: 8, kyoku: 7, totalRounds: 8, persistent });
  assert.equal(state.players[0].hand.length, 13);
  assert.ok(state.players[0].hand.includes('1m'));
  assert.ok(state.players[0].hand.includes('0p'));
  assert.ok(state.players[0].hand.includes('9s'));
  assert.equal(state.dealShape[0].reserved.length, 3);
  assert.deepEqual(
    state.pool.audit([...state.players.flatMap((p) => [p.hand, p.discards, p.melds]), state.deadWall]),
    []
  );
});

test('not All Last: the granary is banked but does not alter the starting hand', () => {
  const persistent = { takamiHarvest: ['1m', '2m', '3m'] };
  const { state, hooks } = dealtTakami({ seed: 9, kyoku: 6, totalRounds: 8, persistent });
  assert.equal(state.dealShape[0], null);
  assert.equal(state.players[0].hand.length, 13);
  assert.equal(hooks._state().shapeTiles.length, 0);
  assert.match(hooks.getStatus(state), /Granary 3 first discards/);
});

test('only Takami’s own first discard is harvested once per hand; opponent and later discards are ignored', () => {
  const persistent = {};
  const state = createMatchState({ seed: 3 });
  state.powers = new PowerDispatcher();
  const hooks = createTakamiHooks(0, persistent);
  state.powers.register(0, hooks);

  // Opponents' first discards are not harvested.
  state.players[1].discards.push('1m');
  noteDiscard(1, '1m', state);
  state.players[2].discards.push('2p');
  noteDiscard(2, '2p', state);
  state.players[3].discards.push('3s');
  noteDiscard(3, '3s', state);
  // Takami's own first discard counts.
  state.players[0].discards.push('0m');
  noteDiscard(0, '0m', state);
  // Her later discard in the same hand is ignored.
  state.players[0].discards.push('9p');
  noteDiscard(0, '9p', state);

  assert.deepEqual(hooks._state().harvest, ['0m']);
});

test('dealer repeats repeat the harvest: next All Last hand uses the newest 13 across repeats', () => {
  const persistent = {};
  const old = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '4p'];
  const first = dealtTakami({ seed: 11, persistent });
  // Simulate Takami's first discard in the first All Last hand.
  first.state.players[0].discards.push('9p');
  noteDiscard(0, '9p', first.state);
  assert.deepEqual(first.hooks._state().harvest, ['9p']);

  // Pre-seed the persistent granary as if earlier hands had filled 13 tiles,
  // then append the new first discard from this repeated All Last hand.
  const newDiscard = '9p';
  persistent.takamiHarvest = [...old, newDiscard];
  const repeat = dealtTakami({ seed: 12, persistent });
  assert.deepEqual(sorted(repeat.state.players[0].hand), sorted([...old, newDiscard].slice(-13)));
  assert.deepEqual(
    repeat.state.pool.audit([
      ...repeat.state.players.flatMap((p) => [p.hand, p.discards, p.melds]),
      repeat.state.deadWall,
    ]),
    []
  );
});

test('harvest + shape journal actions verify through the replay verifier', () => {
  const seed = 21;
  const persistent = { takamiHarvest: ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '4p'] };
  const { state } = dealtTakami({ seed, persistent });
  const journal = replay.createJournal(seed);
  replay.startKyoku(journal, seed);
  replay.record(journal, 0, 'harvest', { tiles: [...state.dealShape[0].reserved] });
  replay.record(journal, 0, 'shape', { hand: [...state.players[0].hand] });
  const verified = replay.verifyJournal(journal);
  assert.equal(verified.draws, 0);
  assert.equal(verified.discards, 0);
});
