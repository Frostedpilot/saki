import { html, TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { GameStore } from '../state/store';
import { renderTile } from '../tiles/svg-tiles';
import { renderSakiCard } from './saki-card';
import { applyOkaUma } from '../state/standings';
import { dialogRef, handleDialogKeydown } from './modal-a11y';

function signed(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (value > 0) return `+${abs}`;
  if (value < 0) return `−${abs}`;
  return digits > 0 ? `0.${'0'.repeat(digits)}` : '0';
}

function integer(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** Local score delta shown at the top-right of a round-result card. */
function deltaLabel(delta: number): string {
  if (delta === 0) return 'No score change';
  return `${signed(delta, 0)} pts`;
}

function pointsBreakdown(res: {
  han?: number;
  fu?: number;
  points?: number;
  honbaPoints?: number;
  riichiSticks?: number;
  honba?: number;
}): TemplateResult | '' {
  if (res.han === undefined || res.fu === undefined) return '';
  const totalReceived = Number(res.points) || 0;
  const sticks = Number(res.riichiSticks) || 0;
  const sticksBonus = sticks * 1000;
  const honbaPoints = Number(res.honbaPoints) || (Number(res.honba) || 0) * 300;
  const handValue = Math.max(0, totalReceived - sticksBonus);
  return html`
    <div class="modal-card__score-breakdown">
      <div class="modal-card__breakdown-row">
        <span>Hand value${honbaPoints > 0 ? ' incl. honba' : ''}</span>
        <span>${integer(handValue)} pts</span>
      </div>
      ${
        sticks > 0
          ? html`
              <div class="modal-card__breakdown-row">
                <span>Riichi sticks (${sticks})</span>
                <span>+${integer(sticksBonus)} pts</span>
              </div>
            `
          : ''
      }
      <div class="modal-card__breakdown-row modal-card__breakdown-row--total">
        <span>Winner received</span>
        <span>${integer(totalReceived)} pts</span>
      </div>
    </div>
  `;
}

export function renderRoundModal(store: GameStore): TemplateResult {
  if (store.isGameOver) {
    // Final standings with oka/uma (computed locally; the wire sends raw
    // scores). Mirrors engine/helpers.js applyOkaUma.
    const ranking = applyOkaUma(store.scores).map((r) => ({
      ...r,
      name: r.seat === store.yourSeat ? 'You' : store.seats[r.seat]?.name || `CPU ${r.seat}`,
      character: store.powerSeats[r.seat] || 'none',
    }));

    return html`
      <div class="modal-overlay">
        <div
          class="modal-card modal-card--standings"
          role="dialog"
          aria-modal="true"
          aria-labelledby="final-standings-title"
          tabindex="-1"
          ${ref(dialogRef('game-over'))}
          @keydown=${(e: KeyboardEvent) => handleDialogKeydown(e, e.currentTarget as HTMLElement)}
        >
          <div class="modal-card__header">
            <span class="modal-card__title" id="final-standings-title">GAME OVER</span>
            <span class="modal-card__score-delta modal-card__score-delta--gold">Final Standings</span>
          </div>

          <div class="final-standings" role="list">
            ${ranking.map((p, idx) => {
              const base = (p.score - 30000) / 1000;
              const medal = idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : 'none';
              return html`
                <div class="final-standings__row final-standings__row--${medal}" role="listitem">
                  <div class="final-standings__identity">
                    <strong class="final-standings__place">#${p.place}</strong>
                    ${renderSakiCard({ character: p.character, placement: 'bottom' })}
                    <span class="final-standings__name">${p.name}</span>
                  </div>
                  <div class="final-standings__score">
                    <span class="final-standings__total">${signed(p.total, 1)}</span>
                    <span class="final-standings__breakdown">
                      raw ${integer(p.score)} · base ${signed(base, 1)} · uma ${signed(p.uma, 1)} · oka
                      ${signed(p.oka, 1)}
                    </span>
                  </div>
                </div>
              `;
            })}
          </div>

          <button class="modal-card__btn" data-autofocus @click=${() => store.returnToLobby()}>Return to Lobby</button>
        </div>
      </div>
    `;
  }

  const res = store.roundEndModal;
  if (!res) return html``;

  const delta = Number(res.delta) || 0;
  const deltaClass =
    delta > 0
      ? 'modal-card__score-delta--positive'
      : delta < 0
        ? 'modal-card__score-delta--negative'
        : 'modal-card__score-delta--neutral';

  return html`
    <div class="modal-overlay">
      <div
        class="modal-card modal-card--agari"
        role="dialog"
        aria-modal="true"
        aria-labelledby="round-result-title"
        tabindex="-1"
        ${ref(dialogRef('round-end'))}
        @keydown=${(e: KeyboardEvent) => handleDialogKeydown(e, e.currentTarget as HTMLElement)}
      >
        <div class="modal-card__header">
          <span class="modal-card__title" id="round-result-title">${res.title}</span>
          <span class="modal-card__score-delta ${deltaClass}">${deltaLabel(delta)}</span>
        </div>

        ${
          res.winningHand && res.winningHand.length > 0 && res.winningTile
            ? html`
                <div class="agari-hand">
                  <div class="agari-hand__tiles">
                    ${(() => {
                      // `player_hands[winner]` is the 14-tile winning hand on a
                      // tsumo (it includes the drawn tile) but the 13-tile
                      // concealed hand on a ron. Remove exactly one copy of the
                      // winning tile only for a tsumo, so every path renders
                      // 13 tiles plus one highlighted winning tile.
                      let skipped = !res.isTsumo;
                      return res.winningHand
                        .filter((t) => {
                          if (
                            !skipped &&
                            t.index === res.winningTile!.index &&
                            t.red_dora === res.winningTile!.red_dora
                          ) {
                            skipped = true;
                            return false;
                          }
                          return true;
                        })
                        .map((t) => renderTile(t, { show: 'face' }));
                    })()}
                    <span class="agari-hand__gap"></span>
                    <span class="agari-hand__win-tile">
                      <span class="agari-hand__win-label">${res.isTsumo ? 'TSUMO' : 'RON'}</span>
                      ${renderTile(res.winningTile, { show: 'face', highlight: true })}
                    </span>
                  </div>
                  ${
                    res.winningMelds && res.winningMelds.length > 0
                      ? html`
                          <div class="agari-hand__melds">
                            ${res.winningMelds.map(
                              (m) => html`
                                <span class="agari-hand__meld">
                                  ${m.tiles.map((t) => renderTile(t, { show: 'face' }))}
                                  <span class="agari-hand__meld-tag">${m.callType}</span>
                                </span>
                              `
                            )}
                          </div>
                        `
                      : ''
                  }
                </div>
              `
            : res.winningTile
              ? html`
                  <div class="modal-card__winning-tile">
                    <span>Winning tile</span>
                    ${renderTile(res.winningTile, { show: 'face', highlight: true })}
                  </div>
                `
              : ''
        }
        ${
          res.yakuList && res.yakuList.length > 0
            ? html`
                <div class="modal-card__yaku-list">
                  ${res.yakuList.map(
                    (y) => html`
                      <div class="modal-card__yaku-item">
                        <span>${y.name}</span>
                        <span>${y.han} Han</span>
                      </div>
                    `
                  )}
                  ${
                    res.han !== undefined && res.fu !== undefined
                      ? html`
                          <div class="modal-card__yaku-total">
                            <div class="modal-card__yaku-total-row">
                              <span>Total</span>
                              <span>${res.han} Han · ${res.fu} Fu</span>
                            </div>
                            ${pointsBreakdown(res)}
                          </div>
                        `
                      : ''
                  }
                </div>
              `
            : ''
        }

        <button class="modal-card__btn" data-autofocus @click=${() => store.readyNextRound()}>Next Round</button>
      </div>
    </div>
  `;
}
