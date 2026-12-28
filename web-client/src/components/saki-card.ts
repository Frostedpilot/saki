import { html, TemplateResult } from 'lit-html';

export interface SakiCardProps {
  character: string; // e.g. 'saki', 'nodoka', 'koromo', 'yuuki', 'hisa', 'mako' or full id 'miyanaga-saki'
  placement?: 'bottom' | 'top' | 'left' | 'right';
  disabled?: boolean;
  /** Show a magnified ability card on hover/focus (lobby picker only). */
  preview?: boolean;
  onClick?: () => void;
}

const CHAR_ALIAS: Record<string, string> = {
  saki: 'miyanaga-saki',
  'saki-normal': 'miyanaga-saki',
  nodoka: 'haramura-nodoka',
  koromo: 'amae-koromo',
  'koromo-normal': 'amae-koromo',
  yuuki: 'kataoka-yuuki',
  'yuuki-normal': 'kataoka-yuuki',
  hisa: 'takei-hisa',
  mako: 'someya-mako',
  yuu: 'matsumi-yuu',
  teru: 'miyanaga-teru',
  toki: 'onjouji-toki',
  kuro: 'matsumi-kuro',
  takami: 'shibuya-takami',
  myeonghwa: 'choe-myeonghwa',
  suzu: 'ueshige-suzu',
};

export function renderSakiCard(props: SakiCardProps): TemplateResult {
  const rawId = (props.character || 'none').toLowerCase().trim();
  if (rawId === 'none' || !rawId) {
    return html`<div
      class="saki-card-empty"
      style="width: 60px; height: 86px; border: 1px dashed rgba(255,255,255,0.2); border-radius: 6px; display: flex; align-items: center; justify-content: center; font-size: 0.78rem; color: #94a3b8; text-align: center; padding: 4px; box-sizing: border-box;"
    >
      No Power
    </div>`;
  }

  const charClass = CHAR_ALIAS[rawId] || rawId;
  const placementClass = `saki-card-wrapper--${props.placement || 'bottom'}`;
  const disabledClass = props.disabled ? 'disabled' : '';
  const clickable = Boolean(props.onClick && !props.disabled);
  const showPreview = Boolean(props.preview);
  // Shared-sprite normal variants are disambiguated via title for tooltips/AT.
  const title =
    rawId === 'saki-normal'
      ? 'Saki Miyanaga — Ridge Resonance [Normal]'
      : rawId === 'koromo-normal'
        ? 'Koromo Amae — Lunar Clock [Normal]'
        : rawId === 'yuuki-normal'
          ? 'Yuuki Kataoka — First Dealer [Normal]'
          : rawId === 'myeonghwa'
            ? 'Myeonghwa Choe — Wind Specialization [Normal]'
            : rawId === 'suzu'
              ? 'Suzu Ueshige — Explosion [Normal]'
              : rawId;

  return html`
    <div
      class="saki-card-wrapper ${placementClass} ${clickable ? 'is-clickable' : ''} ${showPreview ? 'has-preview' : ''}"
      role=${clickable ? 'button' : showPreview ? 'img' : 'presentation'}
      tabindex=${clickable || showPreview ? '0' : '-1'}
      aria-label=${clickable || showPreview ? title : null}
      title=${title}
      @click=${clickable ? props.onClick : null}
      @keydown=${
        clickable
          ? (e: KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                props.onClick?.();
              }
            }
          : null
      }
    >
      <div class="saki-card ${charClass} ${disabledClass}"></div>
      ${showPreview ? html`<div class="saki-card-preview ${charClass}" aria-hidden="true"></div>` : ''}
    </div>
  `;
}
