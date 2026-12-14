// round-modal.test.ts — the agari hand display.
//
// The server sends `player_hands[winner]` as the 14-tile winning hand on a
// tsumo (the draw is included) but the 13-tile concealed hand on a ron (the
// winning tile is separate). The modal must render exactly 13 tiles plus one
// highlighted winning tile in both cases; it previously appended a duplicate
// winning tile on a tsumo and removed a real hand tile on a ron.

import { describe, test, expect } from 'vitest';
import { render } from 'lit-html';
import { renderRoundModal } from './round-modal';

const tile = (index: number) => ({ index, red_dora: false });
const tsumoTiles = [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 31, 31, 31, 4];
const ronTiles = [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 31, 31, 31];

function mount(store: any): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  render(renderRoundModal(store), host);
  return host;
}

function makeStore(over: Record<string, any>): any {
  return {
    isGameOver: false,
    scores: [25000, 25000, 25000, 25000],
    powerSeats: ['saki', 'none', 'none', 'none'],
    seats: [{ name: 'You' }, { name: 'A' }, { name: 'B' }, { name: 'C' }],
    yourSeat: 0,
    roundEndModal: {
      title: 'Agari',
      delta: 2000,
      scores: [27000, 24000, 24000, 25000],
      yakuList: [{ name: 'Pinfu', han: 1 }],
      han: 1,
      fu: 30,
      points: 2000,
      ...over,
    },
    readyNextRound() {},
    returnToLobby() {},
  };
}

describe('round end agari hand', () => {
  test('tsumo renders 13 tiles plus the winning tile, not 14 plus a duplicate', () => {
    const host = mount(
      makeStore({
        isTsumo: true,
        winningTile: tile(4),
        winningHand: tsumoTiles.map(tile),
        winningMelds: [],
      })
    );
    const all = host.querySelectorAll('.agari-hand__tiles .mahjong-tile');
    expect(all).toHaveLength(14);
  });

  test('ron renders the 13 concealed tiles plus the winning tile', () => {
    const host = mount(
      makeStore({
        isTsumo: false,
        winningTile: tile(4),
        winningHand: ronTiles.map(tile),
        winningMelds: [],
      })
    );
    const all = host.querySelectorAll('.agari-hand__tiles .mahjong-tile');
    expect(all).toHaveLength(14);
  });

  test('a ron winning tile that is also in the concealed hand is not dropped', () => {
    // Pair wait: the concealed 13 already contain one copy of the winning tile.
    // The displayed hand is 13 + the separate winning tile.
    const hand = [...ronTiles.slice(0, 12), tile(4)];
    const host = mount(
      makeStore({
        isTsumo: false,
        winningTile: tile(4),
        winningHand: hand,
        winningMelds: [],
      })
    );
    const all = host.querySelectorAll('.agari-hand__tiles .mahjong-tile');
    expect(all).toHaveLength(14);
  });
});
