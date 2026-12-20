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

function makeStore(over: Record<string, any>, storeOver: Record<string, any> = {}): any {
  return {
    isGameOver: false,
    scores: [25000, 25000, 25000, 25000],
    powerSeats: ['saki', 'none', 'none', 'none'],
    seats: [{ name: 'You' }, { name: 'A' }, { name: 'B' }, { name: 'C' }],
    yourSeat: 0,
    ...storeOver,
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

  test('the result card is a labelled modal dialog and does not repeat the score in the title', () => {
    const host = mount(
      makeStore({
        title: 'Agari! You won',
        delta: 7100,
        points: 7100,
        honbaPoints: 300,
        riichiSticks: 1,
        han: 3,
        fu: 30,
        isTsumo: false,
        winningTile: tile(4),
        winningHand: ronTiles.map(tile),
        winningMelds: [],
      })
    );
    const dialog = host.querySelector('.modal-card')!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('round-result-title');
    expect(host.querySelector('.modal-card__title')!.textContent).toBe('Agari! You won');
    expect(host.querySelector('.modal-card__score-delta')!.textContent).toBe('+7,100 pts');
    expect(host.querySelector('.modal-card__btn')!.hasAttribute('data-autofocus')).toBe(true);
  });

  test('score breakdown adds up instead of mixing base points with the stick-inclusive total', () => {
    const host = mount(
      makeStore({
        delta: 7100,
        points: 7100,
        honbaPoints: 300,
        riichiSticks: 1,
        han: 3,
        fu: 30,
      })
    );
    const rows = [...host.querySelectorAll('.modal-card__breakdown-row')].map((r) =>
      r.textContent!.replace(/\s+/g, ' ').trim()
    );
    expect(rows).toEqual([
      'Hand value incl. honba 6,100 pts',
      'Riichi sticks (1) +1,000 pts',
      'Winner received 7,100 pts',
    ]);
    const text = host.textContent!;
    expect(text).not.toContain('base 1000');
    expect(text).toContain('3 Han · 30 Fu');
  });

  test('an uninvolved player sees No score change rather than a prominent 0 pts', () => {
    const host = mount(makeStore({ title: 'CPU 1 won by ron off CPU 2', delta: 0 }));
    expect(host.querySelector('.modal-card__score-delta')!.textContent).toBe('No score change');
  });

  test('re-rendering the board while a dialog is open does not steal or reset focus', async () => {
    document.body.innerHTML = '';
    const host = document.createElement('div');
    document.body.appendChild(host);
    const template = () =>
      renderRoundModal(
        makeStore({
          title: 'Agari! You won',
          delta: 7100,
          points: 7100,
          riichiSticks: 1,
          han: 3,
          fu: 30,
        })
      );
    render(template(), host);
    await Promise.resolve();
    expect(document.activeElement?.textContent).toContain('Next Round');
    render(template(), host);
    await Promise.resolve();
    expect(document.activeElement?.textContent).toContain('Next Round');
    expect(host.querySelectorAll('.modal-card').length).toBe(1);
  });

  test('final standings explain raw score, base, uma and oka next to the total', () => {
    const host = mount(
      makeStore(
        {},
        {
          isGameOver: true,
          scores: [19500, 30345, 34800, 14355],
          powerSeats: ['saki', 'nodoka', 'koromo', 'yuuki'],
          seats: [{ name: 'Player' }, { name: 'CPU 1' }, { name: 'CPU 2' }, { name: 'CPU 3' }],
        }
      )
    );
    const dialog = host.querySelector('.modal-card')!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(host.querySelectorAll('.final-standings__row').length).toBe(4);
    const first = host.querySelector('.final-standings__row')!;
    expect(first.querySelector('.final-standings__total')!.textContent).toBe('+44.8');
    const breakdown = first.querySelector('.final-standings__breakdown')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(breakdown).toContain('raw 34,800');
    expect(breakdown).toContain('base +4.8');
    expect(breakdown).toContain('uma +20.0');
    expect(breakdown).toContain('oka +20.0');
  });
});
