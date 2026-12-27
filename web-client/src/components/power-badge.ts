import { html, TemplateResult } from 'lit-html';
import { SuperpowerState, TierInfo } from '../state/store';
import {
  getPowerCharacterName,
  getPowerFullName,
  getPowerGuideEntry,
  getPowerKindLabel,
  getPowerShortName,
} from './powers-guide';

function opponentSummary(state: SuperpowerState): string {
  if (state.status) return state.status;
  if (state.active && state.description) {
    return state.description.split(' — ')[0].split('. ')[0].trim();
  }
  return '';
}

export function renderPowerBadge(
  state: SuperpowerState,
  opts?: {
    isYou?: boolean;
    onSelectTier?: (_tier: number) => void;
    onUsePower?: (_tile: string, _target: number) => void;
    onActivatePower?: () => void;
    doraChoices?: string[];
    targetChoices?: Array<{ seat: number; label: string }>;
  }
): TemplateResult {
  const power = state.power || 'none';
  if (power === 'none') {
    return html``;
  }

  const isYou = !!opts?.isYou;
  const onSelectTier = opts?.onSelectTier;
  const onUsePower = opts?.onUsePower;
  const onActivatePower = opts?.onActivatePower;
  const doraChoices = opts?.doraChoices || [];
  const targetChoices = opts?.targetChoices || [];
  const activeClass = state.active ? 'power-badge--active' : '';
  const youClass = isYou ? 'power-badge--is-you' : '';
  const threatClass = state.threat ? 'power-badge--threat' : '';
  const charClass = `power-badge--${power.toLowerCase()}`;
  const entry = getPowerGuideEntry(power);
  const characterName = getPowerCharacterName(power);
  const powerShortName = getPowerShortName(power);
  const powerFullName = getPowerFullName(power);
  const kindLabel = getPowerKindLabel(power);
  const baseTitle = `${characterName} — ${powerFullName}`;
  const title = state.threat
    ? `${state.description || baseTitle} — Phantom Riichi aura`
    : state.description
      ? `${baseTitle}: ${state.description}`
      : baseTitle;

  // Normal-type powers are always-on passives outside the Flow economy: render
  // a passive pill instead of a meter + tier console.
  if (state.type === 'normal') {
    const note = opponentSummary(state);
    return html`
      <div
        class="power-badge power-badge--passive ${charClass} ${activeClass} ${youClass} ${threatClass}"
        title="${title}"
      >
        <div class="power-badge__header">
          <span class="power-badge__icon" aria-hidden="true">${state.active ? '⚡' : '✦'}</span>
          <span class="power-badge__name">${characterName}</span>
          ${state.threat ? html`<span class="power-badge__threat">PHANTOM</span>` : ''}
          <span class="power-badge__pct power-badge__pct--passive">PASSIVE</span>
        </div>
        <div class="power-badge__sub">
          <span class="power-badge__power-name">${powerShortName}</span>
          <span class="power-badge__kind">${kindLabel}</span>
        </div>
        ${isYou && state.status ? html`<div class="power-badge__status">${state.status}</div>` : ''}
        ${
          isYou && state.description
            ? html`<div class="power-badge__advice" title="${state.description}">${state.description}</div>`
            : !isYou && note
              ? html`<div class="power-badge__status">${note}</div>`
              : ''
        }
        ${
          isYou &&
          power === 'kuro' &&
          state.activationAvailable &&
          onUsePower &&
          doraChoices.length &&
          targetChoices.length
            ? html`
                <div class="power-badge__activation">
                  <label class="power-badge__activation-field">
                    <span>Dora to send</span>
                    <select class="power-badge__activation-dora" aria-label="Dora to send" title="Dora to send">
                      ${doraChoices.map((d) => html`<option value="${d}">${d}</option>`)}
                    </select>
                  </label>
                  <label class="power-badge__activation-field">
                    <span>Send to</span>
                    <select class="power-badge__activation-target" aria-label="Target opponent" title="Target opponent">
                      ${targetChoices.map((t) => html`<option value="${t.seat}">${t.label}</option>`)}
                    </select>
                  </label>
                  <button
                    class="power-badge__activation-btn"
                    title="Send the chosen dora to that opponent's next draw (once per game)"
                    @click=${(e: Event) => {
                      const root = (e.currentTarget as HTMLElement).closest('.power-badge');
                      const dora = (root?.querySelector('.power-badge__activation-dora') as HTMLSelectElement | null)
                        ?.value;
                      const target = (
                        root?.querySelector('.power-badge__activation-target') as HTMLSelectElement | null
                      )?.value;
                      if (dora && target !== undefined && target !== null) onUsePower(dora, Number(target));
                    }}
                  >
                    Send dora
                  </button>
                </div>
              `
            : ''
        }
        ${
          isYou && power === 'myeonghwa' && state.activationAvailable && onActivatePower
            ? html`
                <div class="power-badge__activation">
                  <button
                    class="power-badge__activation-btn"
                    title="Sing (Windsong): once per hanchan, boost improving and winning draws for this round"
                    @click=${() => onActivatePower()}
                  >
                    🎵 Sing — luck boost this round
                  </button>
                </div>
              `
            : ''
        }
      </div>
    `;
  }

  const gaugePct =
    state.gauge !== undefined && state.gauge !== null
      ? Math.min(100, Math.max(0, state.gauge))
      : state.active
        ? 100
        : 33;
  const armedTier = state.armedTier || 0;

  const defaultCosts = [25, 50, 100, 150];
  const guideTiers = entry?.tiers || [];
  const defaultTiers: TierInfo[] = defaultCosts.map((cost, index) => ({
    tier: index + 1,
    name: guideTiers[index]?.name || `Tier ${index + 1}`,
    cost,
    canAfford: gaugePct >= Math.round((cost / 150) * 100),
    canActivate: true,
  }));
  const tiers = state.availableTiers && state.availableTiers.length ? state.availableTiers : defaultTiers;
  const armedInfo = armedTier ? tiers.find((t) => t.tier === armedTier) : undefined;
  const armedGuide = armedTier ? entry?.tiers?.find((t) => t.tier === armedTier) : undefined;
  const note = opponentSummary(state);

  return html`
    <div
      class="power-badge ${charClass} ${activeClass} ${youClass} ${threatClass}"
      title="${title} (${gaugePct}% charged)"
    >
      <div class="power-badge__header">
        <span class="power-badge__icon" aria-hidden="true">${state.active ? '⚡' : '✦'}</span>
        <span class="power-badge__name">${characterName}</span>
        ${state.threat ? html`<span class="power-badge__threat">PHANTOM</span>` : ''}
        <span class="power-badge__pct">${gaugePct}%</span>
      </div>
      <div class="power-badge__sub">
        <span class="power-badge__power-name">${powerShortName}</span>
        <span class="power-badge__kind">${kindLabel}</span>
      </div>
      ${state.status ? html`<div class="power-badge__status">${state.status}</div>` : ''}
      <div class="power-badge__meter">
        <div class="power-badge__meter-fill" style="width: ${gaugePct}%;"></div>
      </div>

      ${
        isYou && state.description
          ? html`<div class="power-badge__advice" title="${state.description}">${state.description}</div>`
          : ''
      }
      ${!isYou && !state.status && note ? html`<div class="power-badge__status">${note}</div>` : ''}
      ${
        isYou && onSelectTier
          ? html`
              <div class="power-badge__tier-caption">
                <span>Arm a tier</span>
                <span class="power-badge__tier-caption-hint">spends on trigger</span>
              </div>
              <div class="power-badge__tiers">
                ${tiers.map((t) => {
                  const isArmed = armedTier === t.tier;
                  const guideTier = entry?.tiers?.find((g) => g.tier === t.tier);
                  const effectTitle = guideTier?.text
                    ? `${t.name} (${t.cost} Flow): ${guideTier.text}`
                    : `${t.name} (${t.cost} Flow)`;
                  return html`
                    <button
                      class="power-badge__tier-btn ${isArmed ? 'is-armed' : ''} ${t.canAfford ? 'can-afford' : ''}"
                      ?disabled=${!t.canAfford}
                      aria-pressed=${isArmed ? 'true' : 'false'}
                      aria-label="Tier ${t.tier}: ${t.name}, ${t.cost} Flow${isArmed ? ', armed' : ''}"
                      title="${effectTitle}"
                      @click=${() => onSelectTier(isArmed ? 0 : t.tier)}
                    >
                      <span class="power-badge__tier-id"
                        >T${t.tier} · ${t.cost}<span class="power-badge__tier-flow"> Flow</span></span
                      >
                      <span class="power-badge__tier-title">${t.name}</span>
                    </button>
                  `;
                })}
                <button
                  class="power-badge__tier-conserve ${armedTier === 0 ? 'is-armed' : ''}"
                  aria-pressed=${armedTier === 0 ? 'true' : 'false'}
                  title="Conserve Flow: passives only, save the meter for a later tier"
                  @click=${() => onSelectTier(0)}
                >
                  ${armedTier === 0 ? '✓ Conserving Flow' : 'Conserve Flow'}
                </button>
              </div>
              ${
                armedTier > 0 && armedInfo
                  ? html`
                      <div
                        class="power-badge__tier-effect"
                        title="${armedInfo.name}: ${armedGuide?.text || 'Spends when this tier’s trigger fires.'}"
                      >
                        <strong>T${armedTier} ${armedInfo.name} armed:</strong>
                        ${armedGuide?.text || 'Spends when this tier’s trigger fires.'}
                      </div>
                    `
                  : ''
              }
            `
          : ''
      }
    </div>
  `;
}
