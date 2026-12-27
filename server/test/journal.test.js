// journal.test.js — the bridge's opt-in on-disk journal (SAKI_JOURNAL_DIR).
//
// Before this, `engine/replay.js` was tests-only: no production writer ever
// called `record`. These tests drive a real hand through the Table with the
// writer enabled and feed the file back to the verifier, which is the only way
// to know the recorded grammar matches what the table actually does.
process.env.BOT_DELAY_MS = '0';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Table } = require('../table');
const { fileFor } = require('../journal');
const replay = require('../../engine/replay');

function makeTable(seed, powerSeats = ['none', 'none', 'none', 'none']) {
  const room = {
    code: 'JOURNAL',
    powerSeats,
    seats: [null, null, null, null], // all CPU
    sendTo() {},
    broadcastRoomState() {},
    afterGameOver() {},
  };
  const t = new Table(room, seed);
  t.broadcast = () => {};
  t.broadcastMessage = () => {};
  t.broadcastPowerStatus = () => {};
  t.settlePowerHook = () => {};
  t.playerHandsInfo = () => [];
  t.clearMailbox = () => {};
  t.waitForReady = async () => {};
  t.totalRounds = 4;
  t.kyoku = 1;
  return t;
}

test('a played hand writes a journal the verifier accepts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saki-journal-'));
  const previous = process.env.SAKI_JOURNAL_DIR;
  process.env.SAKI_JOURNAL_DIR = dir;
  try {
    const t = makeTable(24680);
    await t.playOneHand();
    const file = t.flushJournal();

    assert.ok(file, 'journaling must produce a file when the directory is set');
    assert.ok(fs.existsSync(file));
    assert.equal(path.dirname(file), dir);

    const journal = replay.fromJSON(fs.readFileSync(file, 'utf8'));
    assert.equal(journal.initialSeed, 24680);
    assert.ok(journal.actions.length > 0);

    // Throws on the first draw/discard/call the table could not have made.
    const r = replay.verifyJournal(journal);
    assert.ok(r.draws > 0, 'the hand must have drawn tiles');
    assert.ok(r.discards > 0, 'the hand must have discarded tiles');
  } finally {
    if (previous === undefined) delete process.env.SAKI_JOURNAL_DIR;
    else process.env.SAKI_JOURNAL_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a power match journal verifies across hands', async () => {
  // Powers are where the grammar earns its keep: a kan can swap a live tile
  // into a wanpai slot (seedKanDora, sampleRinshan), and the verifier has to
  // apply that swap before the replacement draw. The natural match is a
  // character-dependent RNG stream, so the exact kan/swap sequence is not
  // promised for every seed; the swap-recording path itself is pinned by the
  // focused test below. Here we require a multi-hand powered match whose
  // journal replays without an impossible action.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saki-journal-powers-'));
  const previous = process.env.SAKI_JOURNAL_DIR;
  process.env.SAKI_JOURNAL_DIR = dir;
  try {
    const t = makeTable(2, ['none', 'saki', 'koromo', 'yuuki']);
    let hands = 0;
    while (!t.matchOver && hands < 4) {
      await t.playOneHand();
      hands++;
    }
    const file = t.flushJournal();
    assert.ok(file && fs.existsSync(file));
    const journal = replay.fromJSON(fs.readFileSync(file, 'utf8'));
    assert.ok(journal.actions.length > 0);
    replay.verifyJournal(journal); // throws on the first impossible action
  } finally {
    if (previous === undefined) delete process.env.SAKI_JOURNAL_DIR;
    else process.env.SAKI_JOURNAL_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fileFor keeps same-seed journals at distinct paths', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saki-journal-filefor-'));
  try {
    const first = fileFor(dir, 24682);
    assert.equal(path.basename(first), 'match-24682.json');
    fs.writeFileSync(first, '{}');

    const second = fileFor(dir, 24682);
    assert.notEqual(second, first);
    assert.equal(path.basename(second), 'match-24682-2.json');
    fs.writeFileSync(second, '{}');

    const third = fileFor(dir, 24682);
    assert.notEqual(third, second);
    assert.equal(path.basename(third), 'match-24682-3.json');
    assert.equal(path.basename(fileFor(dir, -1)), 'match-4294967295.json');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('two same-seed hands write separate journals that both replay', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saki-journal-collision-'));
  const previous = process.env.SAKI_JOURNAL_DIR;
  process.env.SAKI_JOURNAL_DIR = dir;
  try {
    const first = makeTable(24682);
    await first.playOneHand();
    const firstFile = first.flushJournal();
    assert.ok(firstFile && fs.existsSync(firstFile));
    const firstContents = fs.readFileSync(firstFile, 'utf8');

    const second = makeTable(24682);
    await second.playOneHand();
    await second.playOneHand();
    const secondFile = second.flushJournal();
    assert.ok(secondFile && fs.existsSync(secondFile));

    assert.notEqual(secondFile, firstFile);
    assert.equal(path.basename(firstFile), 'match-24682.json');
    assert.equal(path.basename(secondFile), 'match-24682-2.json');
    assert.equal(fs.readFileSync(firstFile, 'utf8'), firstContents, 'the existing journal is left untouched');

    for (const file of [firstFile, secondFile]) {
      const journal = replay.fromJSON(fs.readFileSync(file, 'utf8'));
      assert.equal(journal.initialSeed, 24682);
      const result = replay.verifyJournal(journal);
      assert.ok(result.draws > 0 && result.discards > 0, `${path.basename(file)} must replay`);
    }
  } finally {
    if (previous === undefined) delete process.env.SAKI_JOURNAL_DIR;
    else process.env.SAKI_JOURNAL_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a kan power writes a wanpai swap the verifier grammar understands', async () => {
  const core = require('../../engine/core');
  const { PowerDispatcher } = require('../../engine/powers');
  const { createSakiNormalHooks } = require('../../engine/powers/rosters/saki-normal');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saki-journal-swap-'));
  const previous = process.env.SAKI_JOURNAL_DIR;
  process.env.SAKI_JOURNAL_DIR = dir;
  try {
    const room = {
      code: 'SWAP',
      powerSeats: ['saki-normal', 'none', 'none', 'none'],
      seats: [{ kind: 'cpu' }, { kind: 'cpu' }, { kind: 'cpu' }, { kind: 'cpu' }],
      sendTo() {},
      broadcastRoomState() {},
    };
    const t = new Table(room, 77);
    t.broadcast = () => {};
    t.broadcastMessage = () => {};
    t.broadcastPowerStatus = () => {};
    t.playerHandsInfo = () => [];
    t.discardAfterCall = async () => null;

    const state = core.createMatchState({ seed: 77 });
    state.powers = new PowerDispatcher();
    state.powersState = {};
    state.powers.register(0, createSakiNormalHooks(0));
    state.flow.setMode(0, 'normal');
    state.enableAwakening = true;
    state.onDeadWallSwap = (slot, tile) => t.recordJournal(null, 'swap', { slot, tile });
    state.scores = t.scores;
    t.journal = replay.createJournal(77);
    replay.startKyoku(t.journal, 77);
    core.setupDeadWall(state);
    const players = state.players.map((p, s) => {
      p.seat = s;
      p.isCpu = true;
      p.wind = s + 1;
      return p;
    });
    t.ctx = {
      players,
      state,
      dead: state.deadWall,
      dealer: 0,
      bakaze: 1,
      doraInd: [],
      uraInd: [],
      kanCount: 0,
      rinshanIdx: 0,
      kansBy: [0, 0, 0, 0],
      callsMade: 0,
      drawsThisKyoku: 1,
      firstLapDiscards: [],
      suufonDone: false,
      riichiPool: 0,
      baseDora: () => [],
      uraDora: () => [],
      poolTotal: () => state.pool.total(),
      revealKanDora() {
        this.kanCount++;
      },
    };
    const me = players[0];
    me.hand = ['1m', '1m', '1m', '1m', '2p', '3p', '4p', '6s', '7s', '8s', '9s', '1z', '2z', '3z'];

    const out = await t.doOwnKan(0, me, { kind: 'ankan', tile: '1m' });
    assert.equal(out.end, false);
    assert.ok(
      t.journal.actions.some((a) => a[0] === 'swap'),
      'the normal-Saki kan pin must be journaled as a swap'
    );
  } finally {
    if (previous === undefined) delete process.env.SAKI_JOURNAL_DIR;
    else process.env.SAKI_JOURNAL_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('journaling is off when SAKI_JOURNAL_DIR is unset', async () => {
  const previous = process.env.SAKI_JOURNAL_DIR;
  delete process.env.SAKI_JOURNAL_DIR;
  try {
    const t = makeTable(24681);
    assert.equal(t.journalDir, null);
    await t.playOneHand();
    assert.equal(t.journal, null);
    assert.equal(t.flushJournal(), null);
  } finally {
    if (previous !== undefined) process.env.SAKI_JOURNAL_DIR = previous;
  }
});
