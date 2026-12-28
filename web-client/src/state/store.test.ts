// store.test.ts — the client's reactive state machine.
//
// `store.ts` is the largest file in the client (1199 lines) and had no tests at
// all: every protocol message the server can send flows through
// `handleServerMessage` / `handleGameEvent`, and every visible piece of state is
// derived there. A mis-handled event means a wrong board with no error anywhere.
//
// The socket is stubbed rather than mocked: the store only ever calls
// `onMessage` / `onStatus` and the outbound methods, so a fake that records the
// handlers is enough and keeps these tests about the store, not the transport.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { faceToTile } from '../tiles/tile-utils';
import { makeStore } from './test-harness';

// A 14-tile GameStarted payload.
const gameStarted = (over: Record<string, any> = {}) => ({
  Event: {
    GameStarted: {
      seat_wind: 'East',
      hand: [
        { index: 0 },
        { index: 1 },
        { index: 2 },
        { index: 3 },
        { index: 4 },
        { index: 5 },
        { index: 6 },
        { index: 7 },
        { index: 8 },
        { index: 9 },
        { index: 10 },
        { index: 11 },
        { index: 31 },
      ],
      scores: [25000, 25000, 25000, 25000],
      round_wind: 'East',
      dora_indicators: [{ index: 8 }],
      round_number: 1,
      total_rounds: 8,
      honba: 0,
      riichi_sticks: 0,
      three_player: false,
      nuki_dora: false,
      ...over,
    },
  },
});

beforeEach(() => {
  vi.restoreAllMocks();
});

// ------------------------------------------------------------- initial state

describe('GameStore initial state', () => {
  test('starts in the lobby, disconnected, with a 25 000 start', () => {
    const { store } = makeStore();
    expect(store.screen).toBe('lobby');
    expect(store.connectionStatus).toBe('disconnected');
    expect(store.scores).toEqual([25000, 25000, 25000, 25000]);
    expect(store.hand).toEqual([]);
    expect(store.currentTurn).toBe(-1);
    expect(store.isGameOver).toBe(false);
  });

  test('subscribes to both socket channels', () => {
    const { socket } = makeStore();
    expect(socket.onMessageHandler).not.toBeNull();
    expect(socket.onStatusHandler).not.toBeNull();
  });

  test('the powers guide opens and closes from the lobby and resets when a game starts', () => {
    const { store, socket } = makeStore();
    expect(store.showPowersGuide).toBe(false);
    store.openPowersGuide();
    expect(store.showPowersGuide).toBe(true);
    store.closePowersGuide();
    expect(store.showPowersGuide).toBe(false);
    store.openPowersGuide();
    socket.emit(gameStarted());
    expect(store.screen).toBe('game');
    expect(store.showPowersGuide).toBe(false);
  });

  test('opponents are shown as holding 13 tiles each', () => {
    const { store } = makeStore();
    expect(store.opponentTileCounts).toEqual([13, 13, 13, 13]);
  });

  test('usePower sends the chosen dora and target to the bridge', () => {
    const { store, socket } = makeStore();
    store.usePower('0m', 2);
    expect(socket.sentRaw).toContainEqual({ UsePower: { tile: '0m', target: 2 } });
  });

  test('usePower with no arguments sends an activation-only UsePower for Windsong', () => {
    const { store, socket } = makeStore();
    store.usePower();
    expect(socket.sentRaw).toContainEqual({ UsePower: {} });
  });

  test('SuperpowerIndicator records activation_available for normal powers', () => {
    const { store, socket } = makeStore();
    socket.emit({
      Event: {
        SuperpowerIndicator: {
          seat: 0,
          power: 'kuro',
          active: true,
          type: 'normal',
          gauge: null,
          description: 'Dragon Road',
          activation_available: true,
          status: 'Send ready',
        },
      },
    });
    expect(store.powers[0].activationAvailable).toBe(true);
    expect(store.powers[0].status).toBe('Send ready');
  });
});

// ------------------------------------------------------------- RoomState

describe('RoomState', () => {
  test('populates seats, defaulting empty ones to CPU', () => {
    const { store, socket } = makeStore();
    socket.emit({
      RoomState: {
        code: 'ABCD',
        host_seat: 1,
        your_seat: 2,
        seats: [{ Human: { name: 'Aki' } }, 'Empty', { Cpu: { level: 'Hard', personality: 'Aggressive' } }, 'Empty'],
        power_seats: ['saki', 'none', 'koromo', 'yuuki'],
      },
    });
    expect(store.roomCode).toBe('ABCD');
    expect(store.hostSeat).toBe(1);
    expect(store.yourSeat).toBe(2);
    expect(store.seats[0]).toMatchObject({ kind: 'human', name: 'Aki' });
    expect(store.seats[1]).toMatchObject({ kind: 'cpu' });
    expect(store.seats[2]).toMatchObject({ kind: 'cpu', level: 'Hard', personality: 'Aggressive' });
    expect(store.seats[3]).toMatchObject({ kind: 'cpu' });
  });

  test('power_seats is recorded on both the flat list and per-seat state', () => {
    const { store, socket } = makeStore();
    socket.emit({
      RoomState: {
        code: 'WXYZ',
        host_seat: 0,
        your_seat: 0,
        seats: ['Empty', 'Empty', 'Empty', 'Empty'],
        power_seats: ['nodoka', 'none', 'none', 'none'],
      },
    });
    expect(store.powerSeats[0]).toBe('nodoka');
    expect(store.powers[0].power).toBe('nodoka');
  });

  test('a human seat with no name gets a positional fallback', () => {
    const { store, socket } = makeStore();
    socket.emit({
      RoomState: {
        code: 'AAAA',
        host_seat: 0,
        your_seat: 0,
        seats: [{ Human: {} }, 'Empty', 'Empty', 'Empty'],
      },
    });
    expect(store.seats[0].name).toBe('Player 1');
  });
});

// ------------------------------------------------------------- GameStarted

describe('GameStarted', () => {
  test('switches to the game screen and installs the dealt state', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    expect(store.screen).toBe('game');
    expect(store.hand).toHaveLength(13);
    expect(store.yourSeatWind).toBe('East');
    expect(store.roundWind).toBe('East');
    expect(store.roundNumber).toBe(1);
    expect(store.totalRounds).toBe(8);
    expect(store.doraIndicators).toEqual([{ index: 8 }]);
  });

  test('carries scores and riichi sticks through', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted({ scores: [31000, 24000, 21000, 24000], riichi_sticks: 2, honba: 3 }));
    expect(store.scores).toEqual([31000, 24000, 21000, 24000]);
    expect(store.riichiSticks).toBe(2);
    expect(store.honba).toBe(3);
  });

  test('clears state left over from a previous hand', () => {
    const { store, socket } = makeStore();
    // Deal once, discard, then deal again.
    socket.emit(gameStarted());
    socket.emit({ Event: { TileDiscarded: { seat: 0, tile: { index: 0 }, hand: [{ index: 1 }], is_riichi: false } } });
    expect(store.discards[0]).toHaveLength(1);
    socket.emit(gameStarted());
    expect(store.discards[0]).toEqual([]);
    expect(store.riichiDeclared).toEqual([false, false, false, false]);
  });
});

// ------------------------------------------------------- errors and feedback

describe('server errors', () => {
  test('an Error message raises a toast and a rule log line', () => {
    const { store, socket } = makeStore();
    const notify = vi.spyOn(store, 'notify');
    // Exactly what table.js sends: code 'NotInTurn', message 'not your turn to act'.
    socket.emit({ Error: { code: 'NotInTurn', message: 'not your turn to act' } });
    expect(store.toast?.text).toMatch(/Wait for your turn/i);
    expect(store.logs.some((e) => /Action Rejected/i.test(e.message))).toBe(true);
    expect(notify).toHaveBeenCalled();
  });

  test('the error code is included in the log line', () => {
    const { store, socket } = makeStore();
    socket.emit({ Error: { code: 'InvalidAction', message: 'tile not in hand' } });
    expect(store.logs.some((e) => /\[InvalidAction\]/.test(e.message))).toBe(true);
  });

  // These three are the only translations the store attempts, and two of them were
  // dead: the old code tested `errMsg` for the concatenated code, but the server
  // sends prose messages. The payloads below are copied from table.js.
  test.each([
    ['kuikae', { code: 'InvalidAction', message: 'kuikae: 1p is illegal after this call' }, /Kuikae rule/],
    ['not your turn', { code: 'NotInTurn', message: 'not your turn to act' }, /Wait for your turn/i],
    [
      'call window closed',
      { code: 'CallWindowClosed', message: 'call window closed or no call available' },
      /Call window is already closed/i,
    ],
  ])('translates the %s rejection', (_label, payload, expected) => {
    const { store, socket } = makeStore();
    socket.emit({ Error: payload });
    expect(store.toast?.text).toMatch(expected);
    // The raw server prose must not leak through as the headline.
    expect(store.toast?.text).not.toMatch(/^kuikae:/);
  });

  test('an unrecognised rejection shows the server message unchanged', () => {
    const { store, socket } = makeStore();
    socket.emit({ Error: { code: 'InvalidAction', message: 'kan not possible' } });
    expect(store.toast?.text).toBe('kan not possible');
  });

  test('a kuikae rejection carries an explanatory detail line', () => {
    const { store, socket } = makeStore();
    socket.emit({ Error: { code: 'InvalidAction', message: 'kuikae: 1p is illegal after this call' } });
    expect(store.logs.some((e) => typeof e.details === 'string' && /Kuikae prohibits/.test(e.details))).toBe(true);
  });

  test('a kuikae rejection gets the explanatory message', () => {
    const { store, socket } = makeStore();
    socket.emit({ Error: { code: 'InvalidAction', message: 'Kuikae violation' } });
    expect(store.toast?.text).toMatch(/Kuikae/i);
  });

  test('a bare string Error is still handled', () => {
    const { store, socket } = makeStore();
    socket.emit({ Error: 'something went wrong' });
    expect(store.toast?.text).toMatch(/something went wrong/);
  });

  test('an unknown message shape does not throw', () => {
    const { store, socket } = makeStore();
    expect(() => socket.emit({ Totally: 'unknown' })).not.toThrow();
    expect(() => socket.emit({})).not.toThrow();
  });
});

// ------------------------------------------------------------- reconnection

describe('reconnection', () => {
  test('losing the connection mid-game returns the player to the lobby', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    expect(store.screen).toBe('game');
    socket.status('disconnected');
    expect(store.screen).toBe('lobby');
    expect(store.toast?.text).toMatch(/Connection lost/);
  });

  test('losing the connection while in the lobby does not invent a message', () => {
    const { store, socket } = makeStore();
    socket.status('disconnected');
    expect(store.screen).toBe('lobby');
    expect(store.toast?.text ?? '').not.toMatch(/Connection lost/);
  });

  test('a dropped game is fully cleared, not left stale', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.status('disconnected');
    expect(store.hand).toEqual([]);
    expect(store.scores).toEqual([25000, 25000, 25000, 25000]);
    expect(store.doraIndicators).toEqual([]);
    expect(store.roomCode).toBe('');
    expect(store.riichiSticks).toBe(0);
  });

  test('reconnecting normally is recorded without abandoning the session', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.status('disconnected');
    socket.status('connecting');
    socket.status('connected');
    expect(store.connectionStatus).toBe('connected');
  });
});

// ------------------------------------------- riichi auto-tsumogiri

const tileDrawn = (over: Record<string, any> = {}) => ({
  Event: {
    TileDrawn: {
      tile: { index: 20 },
      remaining_tiles: 60,
      can_tsumo: false,
      can_riichi: false,
      is_furiten: false,
      ...over,
    },
  },
});

describe('riichi auto-tsumogiri', () => {
  test('a dead draw in riichi is discarded without a click', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.riichiDeclared[store.yourSeat] = true;
    socket.emit(tileDrawn());
    expect(socket.sentRaw).toEqual([{ Action: { Discard: { tile: { index: 20 } } } }]);
    expect(store.actions.can_discard).toBe(false);
    expect(store.logs.some((e) => /auto-discarded/i.test(e.message))).toBe(true);
  });

  test('a tsumo-available draw in riichi still waits for the player', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.riichiDeclared[store.yourSeat] = true;
    socket.emit(tileDrawn({ can_tsumo: true }));
    expect(socket.sentRaw).toEqual([]);
    expect(store.actions.can_tsumo).toBe(true);
  });

  test('an ankan quartet in riichi still waits for the player', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.riichiDeclared[store.yourSeat] = true;
    // Three 5s in hand plus a drawn 5: a possible ankan, so no fast path.
    store.hand = [{ index: 5 }, { index: 5 }, { index: 5 }, { index: 1 }, { index: 2 }] as any;
    socket.emit(tileDrawn({ tile: { index: 5 } }));
    expect(socket.sentRaw).toEqual([]);
    expect(store.actions.can_discard).toBe(true);
    expect(store.actions.can_kan).toBe(true);
  });

  test('a kakan match in riichi offers no kan and still auto-discards', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.riichiDeclared[store.yourSeat] = true;
    // Pon of 5s plus the fourth 5 drawn: kakan, never legal in riichi.
    store.melds[store.yourSeat] = [{ callType: 'Pon', tiles: [{ index: 5 }, { index: 5 }, { index: 5 }] }] as any;
    store.hand = [{ index: 1 }, { index: 2 }] as any;
    socket.emit(tileDrawn({ tile: { index: 5 } }));
    expect(store.actions.can_kan).toBe(false);
    expect(socket.sentRaw).toEqual([{ Action: { Discard: { tile: { index: 5 } } } }]);
  });

  test('a dead draw outside riichi still waits for the player', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn());
    expect(socket.sentRaw).toEqual([]);
    expect(store.actions.can_discard).toBe(true);
  });
});

// ---------------------------------------------------------------- turn clock
//
// The server sends `TurnTimer` (from the getTurnClock hook) when a human's turn
// opens. The client counts down and tsumogiris at zero — but only on its own
// turn: a call window is left alone, because auto-passing could decline a win.

describe('turn clock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('a timer arms a countdown and auto-discards at zero', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn()); // your turn: can_discard, drawn { index: 20 }
    socket.emit({ TurnTimer: { seconds: 3 } });
    expect(store.turnClockSeconds).toBe(3);
    expect(store.turnClockRemaining).toBe(3);

    vi.advanceTimersByTime(2000);
    expect(store.turnClockRemaining).toBe(1);
    expect(socket.sentRaw).toEqual([]);

    vi.advanceTimersByTime(1000);
    expect(store.turnClockRemaining).toBe(0);
    expect(socket.sentRaw).toEqual([{ Action: { Discard: { tile: { index: 20 } } } }]);
    expect(store.logs.some((e) => /turn clock expired/i.test(e.message))).toBe(true);
  });

  test('a timer during an opponent turn does not auto-discard', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit({ TurnTimer: { seconds: 2 } });
    vi.advanceTimersByTime(5000);
    expect(socket.sentRaw).toEqual([]);
  });

  test('discarding before zero cancels the countdown', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn());
    socket.emit({ TurnTimer: { seconds: 5 } });
    store.discard({ index: 5 });
    expect(store.turnClockRemaining).toBe(0);
    vi.advanceTimersByTime(10000);
    expect(socket.sentRaw).toEqual([{ Action: { Discard: { tile: { index: 5 } } } }]);
  });

  test('nonsense seconds arm nothing', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn());
    socket.emit({ TurnTimer: { seconds: 0 } });
    expect(store.turnClockRemaining).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(socket.sentRaw).toEqual([]);
  });

  test('5s per turn plus a 20s extra bank for the entire hand', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn());
    socket.emit({ TurnTimer: { seconds: 5, extra_seconds: 20 } });
    expect(store.turnClockRemaining).toBe(5);
    expect(store.turnBankRemaining).toBe(20);

    vi.advanceTimersByTime(5000);
    expect(store.turnClockRemaining).toBe(0);
    // base timeout does not touch the bank yet
    expect(store.turnBankRemaining).toBe(20);
    expect(socket.sentRaw).toEqual([]);

    vi.advanceTimersByTime(1000);
    expect(store.turnBankRemaining).toBe(19);
    expect(socket.sentRaw).toEqual([]);

    vi.advanceTimersByTime(19000);
    expect(store.turnBankRemaining).toBe(0);
    expect(socket.sentRaw).toEqual([{ Action: { Discard: { tile: { index: 20 } } } }]);
  });

  test('the extra bank carries across turns in a hand and resets on the next hand', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn());
    socket.emit({ TurnTimer: { seconds: 5, extra_seconds: 20 } });
    vi.advanceTimersByTime(7000); // 5s base + 2s bank
    expect(store.turnBankRemaining).toBe(18);
    socket.emit({ Event: { HandUpdated: { hand: store.hand } } });
    socket.emit(tileDrawn());
    socket.emit({ TurnTimer: { seconds: 5, extra_seconds: 20 } });
    // another turn in the same hand keeps the remaining bank
    expect(store.turnBankRemaining).toBe(18);

    socket.emit(gameStarted());
    socket.emit(tileDrawn());
    socket.emit({ TurnTimer: { seconds: 5, extra_seconds: 20 } });
    // a new hand resets the extra bank
    expect(store.turnBankRemaining).toBe(20);
  });
});

// ------------------------------------------------------- calls & the river
//
// `TileDiscarded` records `lastDiscarderSeat`; `PlayerCalled` unconditionally
// popped that seat's river. An ankan or kakan takes its tile from the caller's
// own hand, so the stale `lastDiscarderSeat` meant those calls deleted an
// unrelated player's most recent discard.

describe('calls and the discard river', () => {
  const discard = (player: number, index: number) => ({
    Event: { TileDiscarded: { player, tile: { index }, hand: [], is_riichi: false } },
  });

  test('a pon removes the called tile from the discarder river', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(discard(1, 3));
    expect(store.discards[1]).toHaveLength(1);
    socket.emit({
      Event: {
        PlayerCalled: {
          player: 0,
          from_player: 1,
          call_type: 'Pon',
          called_tile: { index: 3 },
          tiles: [{ index: 3 }, { index: 3 }, { index: 3 }],
        },
      },
    });
    expect(store.discards[1]).toHaveLength(0);
  });

  test('an ankan leaves the previous discarder river intact', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(discard(1, 3));
    expect(store.discards[1]).toHaveLength(1);
    socket.emit({
      Event: {
        PlayerCalled: {
          player: 0,
          call_type: 'Ankan',
          tiles: [{ index: 5 }, { index: 5 }, { index: 5 }, { index: 5 }],
        },
      },
    });
    expect(store.discards[1]).toHaveLength(1);
  });

  test('a kakan leaves the previous discarder river intact', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(discard(1, 3));
    socket.emit({
      Event: {
        PlayerCalled: {
          player: 0,
          call_type: 'Kakan',
          called_tile: { index: 5 },
          tiles: [{ index: 5 }, { index: 5 }, { index: 5 }, { index: 5 }],
        },
      },
    });
    expect(store.discards[1]).toHaveLength(1);
  });
});

// --------------------------------------------------------------- GameOver

describe('GameOver', () => {
  test('records the final scores and flips the game-over flag', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit({ GameOver: { final_scores: [41000, 19000, 21000, 19000] } });
    expect(store.scores).toEqual([41000, 19000, 21000, 19000]);
    expect(store.isGameOver).toBe(true);
  });

  test('the final scores need not total 100 000', () => {
    // Leftover riichi sticks are forfeited at match end (see known-issues KI-18),
    // so the client must accept a total that is short by whole 1000s.
    const { store, socket } = makeStore();
    expect(() => socket.emit({ GameOver: { final_scores: [51000, 19000, 20000, 8000] } })).not.toThrow();
    expect(store.scores.reduce((a, b) => a + b, 0)).toBe(98000);
  });

  test('the final scores are written through unchanged', () => {
    // No redistribution, no clamping: the server is the authority.
    const { store, socket } = makeStore();
    const finals = [51000, 19000, 20000, 8000];
    socket.emit({ GameOver: { final_scores: finals } });
    expect(store.scores).toEqual(finals);
  });
});

describe('tenpai hints with an open/closed meld', () => {
  const tiles = (faces: string[]) => faces.map((f) => faceToTile(f));

  test('an ankan counts as a three-tile set for the wait calculation', () => {
    const { store, socket } = makeStore();
    socket.emit(
      gameStarted({
        hand: [0, 1, 2, 12, 13, 14, 24, 25, 26, 19].map((index) => ({ index, red_dora: false })),
      })
    );
    // 123m 456p 789s + a 2s tanki; the ankan supplies the fourth set.
    store.melds[0] = [
      {
        callType: 'Ankan',
        calledTile: { index: 29, red_dora: false },
        tiles: [29, 29, 29, 29].map((index) => ({ index, red_dora: false })),
        calledIndex: -1,
      },
    ];
    const waits = store.getTenpaiWaits();
    expect(waits.map((w) => w.face)).toContain('2s');
  });

  test('an open chi is forced: open 345m + concealed 123m 789p 234s 3m waits only 3m, not 6m', () => {
    const { store } = makeStore();
    store.hand = tiles(['6s', '7s', '8s', '1m', '2m', '3m', '2s', '3s', '4s', '3m']);
    store.melds[0] = [{ callType: 'Chi', tiles: tiles(['3m', '4m', '5m']) }];
    const waits = store.getTenpaiWaits().map((w) => w.face);
    expect(waits).toEqual(['3m']);
    expect(waits).not.toContain('6m');
  });

  test('an open pon is forced: open 222s + concealed 333s 999m 111p 4s waits 2s/4s/5s, not 3s', () => {
    const { store } = makeStore();
    store.hand = tiles(['3s', '3s', '3s', '9m', '9m', '9m', '1p', '1p', '1p', '4s']);
    store.melds[0] = [{ callType: 'Pon', tiles: tiles(['2s', '2s', '2s']) }];
    const waits = store
      .getTenpaiWaits()
      .map((w) => w.face)
      .sort();
    expect(waits).toEqual(['2s', '4s', '5s']);
    expect(waits).not.toContain('3s');
  });

  test('an open kan is forced: open 5555s + concealed 234p 456p 678s 9s waits 6s/9s, not 4s/7s', () => {
    const { store } = makeStore();
    store.hand = tiles(['2p', '3p', '4p', '4p', '5p', '6p', '6s', '7s', '8s', '9s']);
    store.melds[0] = [{ callType: 'Daiminkan', tiles: tiles(['5s', '5s', '5s', '5s']) }];
    const waits = store
      .getTenpaiWaits()
      .map((w) => w.face)
      .sort();
    expect(waits).toEqual(['6s', '9s']);
    expect(waits).not.toContain('4s');
    expect(waits).not.toContain('7s');
  });
});

describe('riichi candidates with a closed kan', () => {
  const ankan = {
    callType: 'Ankan',
    calledTile: { index: 29, red_dora: false },
    tiles: [29, 29, 29, 29].map((index) => ({ index, red_dora: false })),
    calledIndex: -1,
  };

  test('an ankan is still a closed hand, so a tenpai discard is a candidate', () => {
    const { store } = makeStore();
    store.hand = [0, 1, 2, 12, 13, 14, 24, 25, 26, 19].map((index) => ({ index, red_dora: false }));
    store.drawnTile = { index: 20, red_dora: false };
    store.melds[0] = [ankan];
    store.computeRiichiCandidates();
    expect([...store.riichiCandidateIndices]).toContain(10);
  });

  test('an open pon is not a closed hand', () => {
    const { store } = makeStore();
    store.hand = [0, 1, 2, 12, 13, 14, 24, 25, 19].map((index) => ({ index, red_dora: false }));
    store.drawnTile = { index: 20, red_dora: false };
    store.melds[0] = [
      {
        callType: 'Pon',
        calledTile: { index: 29, red_dora: false },
        tiles: [29, 29, 29].map((index) => ({ index, red_dora: false })),
      },
    ];
    store.computeRiichiCandidates();
    expect(store.riichiCandidateIndices.size).toBe(0);
  });
});

describe('turn clock in riichi selection', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('a timeout declines riichi and tsumogiris instead of declaring', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn());
    store.isRiichiMode = true;
    store.riichiCandidateIndices.add(9);
    socket.emit({ TurnTimer: { seconds: 1 } });
    vi.advanceTimersByTime(1000);
    expect(store.isRiichiMode).toBe(false);
    expect(store.riichiCandidateIndices.size).toBe(0);
    expect(socket.sentRaw).toEqual([{ Action: { Discard: { tile: { index: 20 } } } }]);
  });
});

// --------------------------------------------------- lobby/session feedback

describe('lobby and session recovery', () => {
  const roomState = (over: Record<string, any> = {}) => ({
    RoomState: {
      code: 'NEW123',
      host_seat: 0,
      your_seat: 0,
      seats: ['Empty', { Cpu: { level: 'Normal', personality: 'Balanced' } }, 'Empty', 'Empty'],
      power_seats: ['saki', 'nodoka', 'koromo', 'yuuki'],
      ...over,
    },
  });

  test('a late RoomState after leaveRoom cannot drag the client into a ghost room', () => {
    const { store, socket } = makeStore();
    store.screen = 'game';
    store.roomCode = 'OLD123';
    store.leaveRoom();
    expect(store.screen).toBe('lobby');
    expect(store.roomCode).toBe('');
    expect(socket.sentRaw).toContain('LeaveRoom');
    // The server pushes RoomState for the abandoned seat before closing the room.
    socket.emit(roomState({ code: 'OLD123' }));
    expect(store.roomCode).toBe('');
    expect(store.screen).toBe('lobby');
    // Deliberately creating the next room accepts its RoomState again.
    store.createRoom();
    socket.emit(roomState({ code: 'NEW123' }));
    expect(store.roomCode).toBe('NEW123');
  });

  test('leaving mid-match goes through an explicit confirmation', () => {
    const { store } = makeStore();
    store.screen = 'game';
    store.roomCode = 'ABCDEF';
    store.requestLeaveGame();
    expect(store.leaveConfirmOpen).toBe(true);
    expect(store.screen).toBe('game');
    store.cancelLeaveGame();
    expect(store.leaveConfirmOpen).toBe(false);
    store.requestLeaveGame();
    store.confirmLeaveGame();
    expect(store.leaveConfirmOpen).toBe(false);
    expect(store.screen).toBe('lobby');
    expect(store.roomCode).toBe('');
  });

  test('an empty join request is rejected locally with visible feedback', () => {
    const { store, socket } = makeStore();
    store.joinRoom('   ');
    expect(store.toast?.type).toBe('error');
    expect(store.toast?.text).toMatch(/room code/i);
    expect(socket.sentRaw).toHaveLength(0);
  });

  test('failed-join errors are translated and cleared when creating the next room', () => {
    const { store, socket } = makeStore();
    socket.emit({ Error: { code: 'RoomNotFound', message: 'no room ZZZZZZ' } });
    expect(store.toast?.text).toBe('Room not found. Check the code and try again.');
    expect(store.logs.length).toBeGreaterThan(0);
    store.createRoom();
    expect(store.toast).toBeNull();
    expect(store.logs).toEqual([]);
    expect(store.logTotal).toBe(0);
  });

  test('the first hand starts a fresh log while later hands keep the match history', () => {
    const { store, socket } = makeStore();
    store.addLog('rule', 'Action Rejected: stale lobby error');
    socket.emit(gameStarted());
    expect(store.logs.some((l) => /stale lobby error/.test(l.message))).toBe(false);
    expect(store.logs).toHaveLength(1);
    socket.emit(gameStarted({ round_number: 2 }));
    expect(store.logs).toHaveLength(2);
    expect(store.logTotal).toBe(2);
  });

  test('an in-game powers guide pauses the local turn clock until closed', () => {
    vi.useFakeTimers();
    try {
      const { store, socket } = makeStore();
      socket.emit(gameStarted());
      socket.emit(tileDrawn());
      socket.emit({ TurnTimer: { seconds: 5, extra_seconds: 20 } });
      vi.advanceTimersByTime(2000);
      expect(store.turnClockRemaining).toBe(3);
      store.openPowersGuide();
      expect(store.showPowersGuide).toBe(true);
      vi.advanceTimersByTime(5000);
      expect(store.turnClockRemaining).toBe(3);
      store.closePowersGuide();
      vi.advanceTimersByTime(1000);
      expect(store.turnClockRemaining).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

// -------------------------------------------------------- furiten HUD state

describe('furiten state and HUD logs', () => {
  const callAvailable = (calls: any[], tile: any = { index: 23 }) => ({
    Event: { CallAvailable: { tile, discarder: 'South', calls } },
  });
  const opponentDiscard = (player: number, index: number) => ({
    Event: { TileDiscarded: { player, tile: { index }, hand: [], is_riichi: false } },
  });

  test('TileDrawn discard furiten sets persistent state and logs the transition once', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.resetLogs();

    socket.emit(tileDrawn({ is_furiten: true, furiten_reason: 'discard' }));
    expect(store.furiten).toBe(true);
    expect(store.furitenReason).toBe('discard');
    const warnings = store.logs.filter((l) => /Furiten Warning/i.test(l.message));
    expect(warnings).toHaveLength(1);
    expect(warnings[0].details).toMatch(/only Tsumo/i);

    // A second furiten draw while still discard-furiten must not spam the log.
    socket.emit(tileDrawn({ is_furiten: true, furiten_reason: 'discard', tile: { index: 21 } }));
    expect(store.logs.filter((l) => /Furiten/i.test(l.message))).toHaveLength(1);
    expect(store.furiten).toBe(true);

    // The first draw the server reports as non-furiten clears the indicator.
    socket.emit(tileDrawn({ is_furiten: false, furiten_reason: null, tile: { index: 22 } }));
    expect(store.furiten).toBe(false);
    expect(store.furitenReason).toBeNull();
    const cleared = store.logs.filter((l) => /Furiten cleared/i.test(l.message));
    expect(cleared).toHaveLength(1);
  });

  test('a legacy TileDrawn without furiten_reason falls back to discard furiten', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn({ is_furiten: true }));
    expect(store.furiten).toBe(true);
    expect(store.furitenReason).toBe('discard');
  });

  test('server-reported temporary furiten is labelled and explained', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.resetLogs();
    socket.emit(tileDrawn({ is_furiten: true, furiten_reason: 'temp' }));
    expect(store.furiten).toBe(true);
    expect(store.furitenReason).toBe('temp');
    const warning = store.logs.find((l) => /Furiten/i.test(l.message));
    expect(warning).toBeTruthy();
    expect(warning!.message).toMatch(/temporary/i);
    expect(warning!.details).toMatch(/only Tsumo/i);
  });

  test('passing an available Ron sets temporary furiten immediately and logs it', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.resetLogs();
    socket.emit(callAvailable(['Ron']));
    expect(store.actions.can_ron).toBe(true);
    expect(store.furiten).toBe(false);

    store.passAction();
    expect(socket.sentRaw).toContainEqual({ Action: 'Pass' });
    expect(store.actions.can_ron).toBe(false);
    expect(store.actions.call_window).toBe(false);
    expect(store.furiten).toBe(true);
    expect(store.furitenReason).toBe('temp');
    const log = store.logs.find((l) => /Furiten/i.test(l.message));
    expect(log).toBeTruthy();
    expect(log!.message).toMatch(/temporary/i);
    expect(log!.message).toMatch(/passed on a winning tile/i);
    expect(log!.details).toMatch(/only Tsumo/i);

    // Server semantics: temp furiten clears on the next own draw.
    socket.emit(tileDrawn({ is_furiten: false, furiten_reason: null }));
    expect(store.furiten).toBe(false);
    expect(store.furitenReason).toBeNull();
    expect(store.logs.some((l) => /Furiten cleared/i.test(l.message))).toBe(true);
  });

  test('passing when Ron was not offered does not create furiten', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.resetLogs();
    socket.emit(callAvailable([{ Pon: { options: [[{ index: 23 }, { index: 23 }]] } }]));
    expect(store.actions.can_ron).toBe(false);
    expect(store.actions.can_pon).toBe(true);
    store.passAction();
    expect(store.furiten).toBe(false);
    expect(store.furitenReason).toBeNull();
    expect(store.logs.some((l) => /Furiten/i.test(l.message))).toBe(false);
  });

  test('after passing Ron in riichi, furiten persists on the next own draw', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    store.resetLogs();
    store.riichiDeclared[store.yourSeat] = true;
    socket.emit(callAvailable(['Ron']));
    store.passAction();
    expect(store.furiten).toBe(true);
    expect(store.furitenReason).toBe('temp');
    const warning = store.logs.find((l) => /Furiten/i.test(l.message));
    expect(warning).toBeTruthy();
    expect(warning!.message).toMatch(/Riichi/i);
    expect(warning!.details).toMatch(/only Tsumo/i);

    // The server keeps is_furiten=true with reason 'temp' for a riichi passer;
    // the riichi fast path auto-discards the drawn tile but furiten stays up.
    socket.emit(tileDrawn({ is_furiten: true, furiten_reason: 'temp' }));
    expect(store.furiten).toBe(true);
    expect(store.furitenReason).toBe('temp');
    expect(store.logs.filter((l) => /Furiten/i.test(l.message))).toHaveLength(1);
    expect(store.logs.some((l) => /Furiten cleared/i.test(l.message))).toBe(false);
  });

  test('a fresh hand resets furiten state', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(tileDrawn({ is_furiten: true, furiten_reason: 'discard' }));
    expect(store.furiten).toBe(true);
    socket.emit(gameStarted({ round_number: 2 }));
    expect(store.furiten).toBe(false);
    expect(store.furitenReason).toBeNull();
  });
});

// -------------------------------------------- client-side Ron / Chi payload

describe('CallAvailable Ron and Chi paths', () => {
  const callAvailable = (calls: any[], tile: any = { index: 23 }) => ({
    Event: { CallAvailable: { tile, discarder: 'South', calls } },
  });
  const opponentDiscard = (player: number, index: number) => ({
    Event: { TileDiscarded: { player, tile: { index }, hand: [], is_riichi: false } },
  });

  test('a Ron offer sets can_ron and callRon sends Action Ron', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(opponentDiscard(1, 23));
    socket.emit(callAvailable(['Ron']));
    expect(store.actions.can_ron).toBe(true);
    expect(store.actions.call_window).toBe(true);
    expect(store.actions.last_call_tile).toEqual({ index: 23 });

    store.callRon();
    expect(socket.sentRaw).toContainEqual({ Action: 'Ron' });
    expect(store.actions.can_ron).toBe(false);
    expect(store.actions.call_window).toBe(false);
    expect(store.furiten).toBe(false);
  });

  test('an intervening TileDiscarded keeps the call window; OtherPlayerDrew closes it', () => {
    const { store, socket } = makeStore();
    socket.emit(gameStarted());
    socket.emit(opponentDiscard(1, 23));
    socket.emit(callAvailable(['Ron']));
    expect(store.actions.can_ron).toBe(true);

    // A later broadcast discard must not wipe the pending Ron before we answer.
    socket.emit(opponentDiscard(2, 9));
    expect(store.actions.can_ron).toBe(true);
    expect(store.actions.call_window).toBe(true);

    // The next draw is the server's signal that the window is over.
    socket.emit({ Event: { OtherPlayerDrew: { player: 3, remaining_tiles: 40 } } });
    expect(store.actions.can_ron).toBe(false);
    expect(store.actions.call_window).toBe(false);
  });

  test('Chi options keep distinct normal-five and red-five ProtocolTiles', () => {
    const { store, socket } = makeStore();
    const normal = [{ index: 3 }, { index: 4 }];
    const red = [{ index: 3 }, { index: 4, red_dora: true }];
    socket.emit(gameStarted());
    socket.emit(callAvailable([{ Chi: { options: [normal, red] } }], { index: 4, red_dora: true }));
    expect(store.actions.can_chi).toBe(true);
    expect(store.actions.chi_options).toEqual([normal, red]);
    expect(store.actions.chi_options[0][1].red_dora).toBeUndefined();
    expect(store.actions.chi_options[1][1].red_dora).toBe(true);

    store.callChi(store.actions.chi_options[1]);
    expect(socket.sentRaw).toContainEqual({ Action: { Chi: { tiles: red } } });
  });
});
