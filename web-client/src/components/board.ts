import { html, TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { GameStore } from '../state/store';
import { renderSakiCard } from './saki-card';
import { renderPowerBadge } from './power-badge';
import { renderPlayerHand, renderOpponentHand } from './hand';
import { renderDiscards } from './discards';
import { renderMelds } from './melds';
import { renderCenterInfo } from './center-info';
import { renderActionBar } from './action-bar';
import { renderRoundModal } from './round-modal';
import { renderGameLog } from './game-log';
import { dialogRef, handleDialogKeydown } from './modal-a11y';

const WINDS = ['East', 'South', 'West', 'North'];

export function renderBoard(store: GameStore): TemplateResult {
  const getSeatWind = (seat: number): string => {
    // Relative to dealer seat
    const windIdx = (seat - store.dealerSeat + 4) % 4;
    return WINDS[windIdx] || 'East';
  };

  const getPlayerName = (seat: number): string => {
    const s = store.seats[seat];
    if (seat === store.yourSeat) return s?.name ? `${s.name} (You)` : 'You';
    if (s?.kind === 'cpu') return `${s.name} (${s.level || 'Normal'})`;
    if (s?.kind === 'human') return s.name;
    return `CPU ${seat} (Normal)`;
  };

  const isDealer = (seat: number): boolean => {
    return seat === store.dealerSeat;
  };

  // Positions are relative to the viewer: bottom is always your seat.
  const seatForPos = (pos: 'bottom' | 'right' | 'top' | 'left'): number => {
    const offset = pos === 'bottom' ? 0 : pos === 'right' ? 1 : pos === 'top' ? 2 : 3;
    return (store.yourSeat + offset) % 4;
  };
  const bottomSeat = seatForPos('bottom');
  const rightSeat = seatForPos('right');
  const topSeat = seatForPos('top');
  const leftSeat = seatForPos('left');

  const kuroDoraChoices = Array.from(new Set([...store.getActiveDoraKinds(), '0m', '0p', '0s']));
  const kuroTargetChoices = [0, 1, 2, 3]
    .filter((s) => s !== store.yourSeat)
    .map((s) => ({ seat: s, label: getPlayerName(s) }));

  const renderStation = (seat: number, pos: 'bottom' | 'top' | 'left' | 'right'): TemplateResult => {
    const isTurn = store.currentTurn === seat;
    const isYourSeat = seat === store.yourSeat;
    const baseTime = store.turnClockRemaining;
    const bankTime = store.turnBankRemaining;
    const urgent = Boolean(
      isTurn && isYourSeat && ((baseTime > 0 && baseTime <= 2) || (baseTime <= 0 && bankTime > 0 && bankTime <= 5))
    );
    const turnTitle = isYourSeat
      ? 'Turn clock: 5 seconds base per turn, plus a 20-second time bank shared across this hand. The timer pauses while a dialog is open.'
      : '';
    return html`
      <div class="player-station player-station--${pos} ${isTurn ? 'is-turn' : ''}">
        <div class="player-station__card-box">
          ${renderSakiCard({
            character: store.powerSeats[seat] || 'none',
            placement: pos,
          })}
          ${renderPowerBadge(store.powers[seat], {
            isYou: isYourSeat,
            onSelectTier: (tier: number) => store.selectPowerTier(tier),
            onUsePower: isYourSeat ? (tile: string, target: number) => store.usePower(tile, target) : undefined,
            onActivatePower: isYourSeat ? () => store.usePower() : undefined,
            doraChoices: isYourSeat ? kuroDoraChoices : undefined,
            targetChoices: isYourSeat ? kuroTargetChoices : undefined,
          })}
        </div>
        <div class="player-station__info">
          <div class="player-station__name-row">
            <span class="player-station__name">${getPlayerName(seat)}</span>
            <span class="player-station__wind ${isDealer(seat) ? 'is-dealer' : ''}"> ${getSeatWind(seat)} </span>
          </div>
          ${
            isTurn
              ? html`
                  <span class="player-station__turn-pill ${urgent ? 'is-urgent' : ''}" title="${turnTitle}">
                    ${
                      seat === store.yourSeat
                        ? baseTime > 0
                          ? html`🎯 YOUR TURN ·
                            ${baseTime}s${
                              bankTime > 0 ? html` <span class="player-station__bank">+${bankTime}s bank</span>` : ''
                            }`
                          : bankTime > 0
                            ? html`🎯 YOUR TURN · <span class="player-station__bank">${bankTime}s bank</span>`
                            : '🎯 YOUR TURN'
                        : '⚡ THINKING...'
                    }
                  </span>
                `
              : ''
          }
          <div class="player-station__score">${store.scores[seat] ?? 25000}</div>
        </div>
      </div>
    `;
  };

  const renderPlayerFlowBar = (): TemplateResult => {
    const p = store.powers[store.yourSeat];
    if (!p || p.power === 'none' || p.type === 'normal') return html``;
    const gauge = p.gauge ?? (p.active ? 100 : 33);
    const activeClass = p.active ? 'player-flow-bar--active' : '';
    return html`
      <div class="player-flow-bar ${activeClass}">
        <span class="player-flow-bar__label">⚡ FLOW</span>
        <div class="player-flow-bar__track">
          <div class="player-flow-bar__fill" style="width: ${gauge}%"></div>
        </div>
        <span class="player-flow-bar__value">${gauge}%</span>
        ${p.active ? html`<span class="player-flow-bar__tag">ACTIVE</span>` : ''}
      </div>
    `;
  };

  return html`
    <div class="mahjong-board">
      <!-- Header -->
      <header class="board-header">
        <div class="board-header__title">SAKI <span>MAHJONG</span></div>
        <div class="board-header__meta">
          <span>Room: <strong>${store.roomCode}</strong></span>
          <span>Round: <strong>${store.roundWind} ${store.roundNumber}</strong></span>
          <span>Your Seat: <strong>${getSeatWind(store.yourSeat)}</strong></span>
          <button class="board-header__guide-btn" @click=${() => store.openPowersGuide()}>📖 Powers Guide</button>
          <button class="board-header__leave-btn" @click=${() => store.requestLeaveGame()}>Leave Game</button>
        </div>
      </header>

      <!-- Viewport Wrapper (Centers the board and displays outer HUD) -->
      <div class="board-viewport">
        <!-- Player Stations (Non-intrusive outer HUD) -->
        ${renderStation(bottomSeat, 'bottom')} ${renderStation(rightSeat, 'right')} ${renderStation(topSeat, 'top')}
        ${renderStation(leftSeat, 'left')}

        <!-- Symmetric Mahjong Table Surface (5x5 grid) -->
        <main class="board-table">
          <!-- Top Melds (Left corner of top player) -->
          <div class="zone-top-melds">${renderMelds(store.melds[topSeat], store, 'top')}</div>

          <!-- Top Hand (Opponent 2) -->
          <div class="zone-top-hand">${renderOpponentHand(store.opponentTileCounts[topSeat])}</div>

          <!-- Right Melds (Top corner of right player) -->
          <div class="zone-right-melds">${renderMelds(store.melds[rightSeat], store, 'right')}</div>

          <!-- Left Hand (Opponent 3) -->
          <div class="zone-left-hand">${renderOpponentHand(store.opponentTileCounts[leftSeat], true)}</div>

          <!-- TOP RIVER (Seat 2 Discards) -->
          ${renderDiscards(store.discards[topSeat], 'top', store, topSeat)}

          <!-- LEFT RIVER (Seat 3 Discards) -->
          ${renderDiscards(store.discards[leftSeat], 'left', store, leftSeat)}

          <!-- CENTER COMPASS (Scores, Dora, Wall, Honba) -->
          ${renderCenterInfo({
            roundWind: store.roundWind,
            roundNumber: store.roundNumber,
            honba: store.honba,
            riichiSticks: store.riichiSticks,
            remainingTiles: store.remainingTiles,
            doraIndicators: store.doraIndicators,
            scores: store.scores,
            currentTurn: store.currentTurn,
            dealerSeat: store.dealerSeat,
            yourSeat: store.yourSeat,
            riichiSeats: store.riichiDeclared,
            onTileHover: (tile) => store.setHoveredTile(tile),
            isHoverMatch: (tile) => store.isTileHoveredMatch(tile),
          })}

          <!-- RIGHT RIVER (Seat 1 Discards) -->
          ${renderDiscards(store.discards[rightSeat], 'right', store, rightSeat)}

          <!-- Right Hand (Opponent 1) -->
          <div class="zone-right-hand">${renderOpponentHand(store.opponentTileCounts[rightSeat], true)}</div>

          <!-- Left Melds (Bottom corner of left player) -->
          <div class="zone-left-melds">${renderMelds(store.melds[leftSeat], store, 'left')}</div>

          <!-- BOTTOM RIVER (Your Discards) -->
          ${renderDiscards(store.discards[bottomSeat], 'bottom', store, bottomSeat)}

          <!-- Bottom Hand & Action Bar (Player 0) -->
          <div class="zone-bottom-hand">
            ${renderActionBar(store)} ${renderPlayerFlowBar()}
            ${renderPlayerHand({
              tiles: store.hand,
              drawnTile: store.drawnTile,
              canDiscard: store.actions.can_discard,
              bannedIndices: store.kuikaeBannedIndices,
              store,
              onDiscard: (tile) => store.discard(tile),
              onBannedClick: (tile) => store.handleBannedTileClick(tile),
            })}
          </div>

          <!-- Bottom Melds (Right corner of your hand) -->
          <div class="zone-bottom-melds">${renderMelds(store.melds[bottomSeat], store, 'bottom')}</div>
        </main>

        <!-- Action and Rule HUD Log (Bottom-Right) -->
        ${renderGameLog(store)}
      </div>

      <!-- Modals and Overlays -->
      ${renderRoundModal(store)} ${renderLeaveConfirm(store)}

      <!-- Superpower Activation Cut-in (compact, non-blocking status banner) -->
      ${
        store.cutin?.visible
          ? html`
              <div class="power-cutin power-cutin--show" role="status" aria-live="polite" aria-atomic="true">
                <div class="power-cutin__content">
                  <div class="power-cutin__title">${store.cutin.title}</div>
                  <div class="power-cutin__desc">${store.cutin.desc}</div>
                </div>
              </div>
            `
          : ''
      }

      <!-- Toast alerts (Kuikae and illegal actions) -->
      ${
        store.toast
          ? html`
              <div class="game-toast game-toast--${store.toast.type}" role="status" aria-live="polite">
                <span class="game-toast__icon">${store.toast.type === 'error' ? '⚠️' : '⚡'}</span>
                <span class="game-toast__text">${store.toast.text}</span>
              </div>
            `
          : ''
      }
    </div>
  `;
}

function renderLeaveConfirm(store: GameStore): TemplateResult {
  if (!store.leaveConfirmOpen) return html``;
  return html`
    <div class="modal-overlay">
      <div
        class="modal-card modal-card--confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-confirm-title"
        aria-describedby="leave-confirm-desc"
        tabindex="-1"
        ${ref(dialogRef('leave-confirm'))}
        @keydown=${(e: KeyboardEvent) =>
          handleDialogKeydown(e, e.currentTarget as HTMLElement, () => store.cancelLeaveGame())}
      >
        <div class="modal-card__header">
          <span class="modal-card__title" id="leave-confirm-title">Leave this match?</span>
        </div>
        <p class="modal-card__confirm-text" id="leave-confirm-desc">
          Leaving abandons the current hanchan immediately. You will return to the lobby without a saved match.
        </p>
        <div class="modal-card__actions">
          <button
            class="modal-card__btn modal-card__btn--secondary"
            data-autofocus
            @click=${() => store.cancelLeaveGame()}
          >
            Stay in Match
          </button>
          <button class="modal-card__btn modal-card__btn--danger" @click=${() => store.confirmLeaveGame()}>
            Leave Match
          </button>
        </div>
      </div>
    </div>
  `;
}
