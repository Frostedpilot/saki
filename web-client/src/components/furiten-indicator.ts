// furiten-indicator.ts — persistent "you are furiten" HUD badge.
//
// The server is authoritative about furiten (TileDrawn.is_furiten +
// furiten_reason). This badge is rendered by the action bar even when no call
// buttons exist, so the player can still see why Ron is missing during their
// own turn or while waiting on another player's discard.

import { html, TemplateResult } from 'lit-html';
import type { FuritenReason } from '../net/protocol-types';

export interface FuritenIndicatorState {
  furiten: boolean;
  furitenReason: FuritenReason | null;
  riichiDeclared?: boolean[];
  yourSeat?: number;
}

/** Full reason sentence used as the badge tooltip / accessible label. */
export function furitenExplanation(store: FuritenIndicatorState): string {
  const inRiichi = Boolean(store.riichiDeclared?.[store.yourSeat ?? 0]);
  if (store.furitenReason === 'temp') {
    if (inRiichi) {
      return 'Riichi furiten — you passed on an available Ron while in Riichi, so furiten lasts for the rest of this hand. You can only win by Tsumo (self-draw); Ron is unavailable.';
    }
    return 'Temporary furiten — you passed on an available Ron. You cannot Ron until your next draw. You can only win by Tsumo (self-draw).';
  }
  return 'Discard furiten — one of your winning tiles is in your own discard river. You cannot Ron. You can only win by Tsumo (self-draw).';
}

/** Short human label shown next to the FURITEN badge. */
export function furitenReasonLabel(store: FuritenIndicatorState): string {
  return store.furitenReason === 'temp' ? 'Temporary' : 'Discard';
}

export function renderFuritenIndicator(store: FuritenIndicatorState): TemplateResult {
  if (!store.furiten) return html``;
  const reason: FuritenReason = store.furitenReason === 'temp' ? 'temp' : 'discard';
  const label = furitenReasonLabel({ ...store, furitenReason: reason });
  const explanation = furitenExplanation({ ...store, furitenReason: reason });

  return html`
    <div
      class="furiten-indicator furiten-indicator--${reason}"
      role="status"
      aria-live="polite"
      aria-label="FURITEN (${label}): ${explanation}"
      title=${explanation}
      data-furiten-reason=${reason}
    >
      <span class="furiten-indicator__badge">FURITEN</span>
      <span class="furiten-indicator__reason">${label}</span>
      <span class="furiten-indicator__hint">Ron unavailable — win by Tsumo only</span>
    </div>
  `;
}
