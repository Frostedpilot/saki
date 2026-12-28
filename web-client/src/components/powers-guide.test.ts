import { describe, test, expect, beforeEach } from 'vitest';
import { render } from 'lit-html';

import { POWER_GUIDE_ENTRIES, renderPowersGuide } from './powers-guide';
import { renderLobby } from './lobby-view';

function mount(template: any): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  render(template, host);
  return host;
}

function fakeStore(over: Record<string, any> = {}) {
  return {
    screen: 'lobby',
    showPowersGuide: false,
    connectionStatus: 'connected',
    roomCode: '',
    powerSeats: ['saki', 'nodoka', 'koromo', 'yuuki'],
    hostSeat: 0,
    yourSeat: 0,
    cpuLevel: 'Normal',
    opened: 0,
    closed: 0,
    openPowersGuide() {
      this.opened++;
      this.showPowersGuide = true;
    },
    closePowersGuide() {
      this.closed++;
      this.showPowersGuide = false;
    },
    ...over,
  } as any;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('powers guide page', () => {
  test('covers every implemented roster power exactly once', () => {
    const expected = [
      'saki',
      'nodoka',
      'yuuki',
      'mako',
      'hisa',
      'koromo',
      'saki-normal',
      'yuuki-normal',
      'yuu',
      'kuro',
      'takami',
      'koromo-normal',
      'myeonghwa',
      'suzu',
    ];
    expect(POWER_GUIDE_ENTRIES.map((e) => e.key).sort()).toEqual([...expected].sort());
    expect(new Set(POWER_GUIDE_ENTRIES.map((e) => e.key)).size).toBe(POWER_GUIDE_ENTRIES.length);
  });

  test('renders one card per power, split into Flow and Normal sections', () => {
    const host = mount(renderPowersGuide(fakeStore() as any));
    expect(host.querySelectorAll('.power-guide-card').length).toBe(14);
    expect(host.querySelectorAll('.power-guide-card--flow').length).toBe(6);
    expect(host.querySelectorAll('.power-guide-card--normal').length).toBe(8);
    for (const entry of POWER_GUIDE_ENTRIES) {
      expect(host.querySelector(`[data-power="${entry.key}"]`), entry.key).not.toBeNull();
    }
    expect(host.querySelector('.powers-intro__box--flow h2')!.textContent).toContain('6');
    expect(host.querySelector('.powers-intro__box--normal h2')!.textContent).toContain('8');
  });

  test('flow cards explain their tiers while normal cards are passive with no tier console', () => {
    const host = mount(renderPowersGuide(fakeStore() as any));
    const saki = host.querySelector('[data-power="saki"]')!;
    expect(saki.querySelectorAll('.power-guide-tier').length).toBe(4);
    expect(saki.textContent).toContain('Ridge Glimmer');
    expect(saki.textContent).toContain('150 Flow');

    const koromoNormal = host.querySelector('[data-power="koromo-normal"]')!;
    expect(koromoNormal.querySelectorAll('.power-guide-tier').length).toBe(0);
    expect(koromoNormal.textContent).toContain('Lunar Clock');
    expect(koromoNormal.textContent).toContain('cloudFactor');
    expect(koromoNormal.textContent).toContain('Haitei anchor');
  });

  test('normal powers explain their special rules and weaknesses', () => {
    const host = mount(renderPowersGuide(fakeStore() as any));
    const kuro = host.querySelector('[data-power="kuro"]')!;
    expect(kuro.textContent).toContain('Dragon Road');
    expect(kuro.textContent).toContain('min(1, D/R)');
    expect(kuro.textContent).toContain('Dora Send');
    const sakiNormal = host.querySelector('[data-power="saki-normal"]')!;
    expect(sakiNormal.textContent).toContain('Ridge Bias');
    expect(sakiNormal.textContent).toContain('disables her power');
    const yuukiNormal = host.querySelector('[data-power="yuuki-normal"]')!;
    expect(yuukiNormal.textContent).toContain('First Dealer');
    expect(yuukiNormal.textContent).toContain('dead weight');
    const myeonghwa = host.querySelector('[data-power="myeonghwa"]')!;
    expect(myeonghwa.textContent).toContain('Wind Specialization');
    expect(myeonghwa.textContent).toContain('Windsong');
    expect(myeonghwa.textContent).toContain('more than 16 physical hands');
    expect(myeonghwa.querySelectorAll('.power-guide-tier').length).toBe(0);
  });

  test('Suzu guide explains the dormant threshold, 6–9 surge and Junchan/Chanta stacking', () => {
    const host = mount(renderPowersGuide(fakeStore() as any));
    const suzu = host.querySelector('[data-power="suzu"]')!;
    expect(suzu).not.toBeNull();
    expect(suzu.classList.contains('power-guide-card--normal')).toBe(true);
    expect(suzu.textContent).toContain('Suzu Ueshige');
    expect(suzu.textContent).toContain('Himematsu High');
    expect(suzu.textContent).toContain('Explosion');
    expect(suzu.textContent).toContain('strictly exceeds 30,000');
    expect(suzu.textContent).toContain('×2.0');
    expect(suzu.textContent).toContain('×4.0');
    expect(suzu.textContent).toContain('Junchan');
    expect(suzu.textContent).toContain('Chanta');
    expect(suzu.textContent).toContain('×8.0');
    expect(suzu.textContent).toContain('×12.0');
    expect(suzu.textContent).toContain('×3.0');
    expect(suzu.textContent).toContain('Honroutou');
    expect(suzu.querySelectorAll('.power-guide-tier').length).toBe(0);
  });

  test('normal Saki guide promises only strict shanten lowering and otherwise a declined kan', () => {
    const host = mount(renderPowersGuide(fakeStore() as any));
    const sakiNormal = host.querySelector('[data-power="saki-normal"]')!;
    expect(sakiNormal.textContent).toContain('when no live winning wait exists');
    expect(sakiNormal.textContent).toContain('live tile that strictly lowers her shanten (strongest gain first');
    expect(sakiNormal.textContent).toContain('the kan declines without altering the dead wall');
    expect(sakiNormal.textContent).not.toContain('preserves shanten');
    expect(sakiNormal.textContent).not.toContain('lowers or preserves');
  });

  test('back buttons close the guide', () => {
    const store = fakeStore();
    const host = mount(renderPowersGuide(store));
    const buttons = [...host.querySelectorAll('.powers-back-btn')] as HTMLElement[];
    expect(buttons.length).toBe(2);
    buttons[0].dispatchEvent(new Event('click'));
    expect(store.closed).toBe(1);
    buttons[1].dispatchEvent(new Event('click'));
    expect(store.closed).toBe(2);
  });

  test('the lobby front page links to the powers guide', () => {
    const store = fakeStore();
    const host = mount(renderLobby(store));
    const button = host.querySelector('.lobby-guide-btn') as HTMLElement;
    expect(button).not.toBeNull();
    button.dispatchEvent(new Event('click'));
    expect(store.opened).toBe(1);
  });

  test('the guide can open as a dialog overlay during a match', () => {
    const store = fakeStore({ screen: 'game' });
    const host = mount(renderPowersGuide(store, { overlay: true }));
    const overlay = host.querySelector('.powers-overlay')!;
    expect(overlay.getAttribute('role')).toBe('dialog');
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    const buttons = [...host.querySelectorAll('.powers-back-btn')] as HTMLElement[];
    expect(buttons[0].textContent).toContain('Back to Match');
    buttons[0].dispatchEvent(new Event('click'));
    expect(store.closed).toBe(1);
  });

  test('the home actions stay disabled until the bridge connection is ready', () => {
    const store = fakeStore({ connectionStatus: 'connecting' });
    const host = mount(renderLobby(store));
    const buttons = [...host.querySelectorAll('.lobby-form__btn')] as HTMLButtonElement[];
    expect(buttons.length).toBe(2);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  test('the room lobby shows visible feedback for failed joins', () => {
    const store = fakeStore({
      toast: { id: 1, text: 'Room not found. Check the code and try again.', type: 'error' },
    });
    const host = mount(renderLobby(store));
    const alert = host.querySelector('.lobby-feedback')!;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Room not found');
  });

  test('the room lobby shows full character and power names, not just truncated options', () => {
    const store = fakeStore({ roomCode: 'ABC123' });
    const host = mount(renderLobby(store));
    expect(host.querySelectorAll('.roster-picker__seat').length).toBe(4);
    expect(host.querySelectorAll('.saki-card-preview').length).toBe(4);
    const firstSeat = host.querySelector('.roster-picker__seat')!;
    expect(firstSeat.querySelector('.roster-picker__character')!.textContent).toBe('Saki Miyanaga');
    expect(firstSeat.querySelector('.roster-picker__power')!.textContent).toBe('Rinshan Kaihou');
    expect(firstSeat.textContent).toContain('score-equilibrium passive');
    // Bot difficulty appears once (as the select's label), not duplicated.
    expect((host.textContent!.match(/Bot difficulty/g) || []).length).toBe(1);
  });
});
