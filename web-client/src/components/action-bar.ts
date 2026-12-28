import { html, TemplateResult } from 'lit-html';
import { GameStore } from '../state/store';
import { tileToFace } from '../tiles/tile-utils';
import type { ProtocolTile } from '../net/protocol-types';
import { renderFuritenIndicator } from './furiten-indicator';

interface ChiOptionPresentation {
  faces: string;
  aka: boolean;
  title: string;
  ariaLabel: string;
}

/**
 * Describe one Chi option. Server `Chi.options` now carries the actual hand
 * tiles with `red_dora` preserved, so `[4m, 5m]` (normal five) and
 * `[4m, red 5m]` produce different faces, labels, titles and a red accent.
 * This must stay in sync with the option array sent back to `store.callChi`.
 */
export function describeChiOption(opt: ProtocolTile[]): ChiOptionPresentation {
  const tileFaces = opt.map((t) => tileToFace(t));
  const faces = tileFaces.join('');
  const aka = tileFaces.some((face) => face.startsWith('0'));
  const hasPlainFive = tileFaces.some((face) => face.startsWith('5') && face[1] !== 'z');
  const spaced = tileFaces.map((face) => (face.startsWith('0') ? `${face} (red five 赤5)` : face)).join(' ');
  const title = aka
    ? `Chi ${spaced} — uses red five (aka dora)`
    : hasPlainFive
      ? `Chi ${spaced} — normal five`
      : `Chi ${spaced}`;
  const ariaLabel = aka
    ? `Chi ${faces} with red five (aka dora)`
    : hasPlainFive
      ? `Chi ${faces} with normal five`
      : `Chi ${faces}`;
  return { faces, aka, title, ariaLabel };
}

export function renderActionBar(store: GameStore): TemplateResult {
  const { actions, isRiichiMode } = store;
  const inRiichi = Boolean(store.riichiDeclared[store.yourSeat]);
  const inCallWindow = Boolean(actions.call_window);
  // Persistent for our own seat: stays visible with no buttons and during call
  // windows, and is repeated in every action-bar branch below.
  const furitenIndicator = renderFuritenIndicator(store);
  const hasCalls =
    actions.can_chi ||
    actions.can_pon ||
    actions.can_kan ||
    actions.can_ron ||
    actions.can_riichi ||
    actions.can_tsumo ||
    isRiichiMode ||
    (inRiichi && actions.can_discard);

  if (!hasCalls) {
    return furitenIndicator;
  }

  if (isRiichiMode) {
    return html`
      <div class="action-bar action-bar--riichi-mode">
        ${furitenIndicator}
        <span class="action-bar__prompt">Select a highlighted tile to discard for Riichi:</span>
        <button class="action-bar__btn action-bar__btn--pass" @click=${() => store.cancelRiichiMode()}>CANCEL</button>
      </div>
    `;
  }

  if (inRiichi && actions.can_discard) {
    const discardTarget = store.drawnTile || store.hand[store.hand.length - 1];
    return html`
      <div class="action-bar">
        ${furitenIndicator}
        ${
          actions.can_tsumo
            ? html`<button class="action-bar__btn action-bar__btn--win" @click=${() => store.callTsumo()}>
                TSUMO
              </button>`
            : ''
        }
        ${actions.can_kan ? html`<button class="action-bar__btn" @click=${() => store.callKan()}>KAN</button>` : ''}
        <button class="action-bar__btn action-bar__btn--riichi" @click=${() => store.discard(discardTarget)}>
          TSUMOGIRI (Discard)
        </button>
      </div>
    `;
  }

  return html`
    <div class="action-bar">
      ${furitenIndicator}
      ${
        actions.can_ron
          ? html`<button class="action-bar__btn action-bar__btn--win" @click=${() => store.callRon()}>RON</button>`
          : ''
      }
      ${
        actions.can_tsumo
          ? html`<button class="action-bar__btn action-bar__btn--win" @click=${() => store.callTsumo()}>TSUMO</button>`
          : ''
      }
      ${
        actions.can_riichi
          ? html`<button class="action-bar__btn action-bar__btn--riichi" @click=${() => store.enterRiichiMode()}>
              RIICHI
            </button>`
          : ''
      }
      ${actions.can_pon ? html`<button class="action-bar__btn" @click=${() => store.callPon()}>PON</button>` : ''}
      ${
        actions.can_chi
          ? actions.chi_options && actions.chi_options.length > 1
            ? actions.chi_options.map((opt) => {
                const chi = describeChiOption(opt);
                return html`
                  <button
                    class="action-bar__btn chi-option ${chi.aka ? 'chi-option--aka' : ''}"
                    title=${chi.title}
                    aria-label=${chi.ariaLabel}
                    data-red-five=${chi.aka ? 'true' : 'false'}
                    @click=${() => store.callChi(opt)}
                  >
                    CHI ${chi.faces}${chi.aka ? html` <span class="chi-option__aka" aria-hidden="true">赤5</span>` : ''}
                  </button>
                `;
              })
            : html`<button class="action-bar__btn" @click=${() => store.callChi()}>CHI</button>`
          : ''
      }
      ${actions.can_kan ? html`<button class="action-bar__btn" @click=${() => store.callKan()}>KAN</button>` : ''}
      ${inCallWindow ? html`<button class="action-bar__btn action-bar__btn--pass" @click=${() => store.passAction()}>PASS</button>` : ''}
    </div>
  `;
}
