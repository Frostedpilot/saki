import { html, TemplateResult } from 'lit-html';
import { GameStore } from '../state/store';
import { renderSakiCard } from './saki-card';
import {
  POWER_GUIDE_ENTRIES,
  getPowerCharacterName,
  getPowerGuideEntry,
  getPowerKindLabel,
  getPowerShortName,
} from './powers-guide';

export function renderLobby(store: GameStore): TemplateResult {
  const isInRoom = Boolean(store.roomCode);
  const flowEntries = POWER_GUIDE_ENTRIES.filter((entry) => entry.type === 'flow');
  const normalEntries = POWER_GUIDE_ENTRIES.filter((entry) => entry.type === 'normal');

  const handleCreateRoom = (e: Event) => {
    e.preventDefault();
    const nameInput = (document.getElementById('player-name-input') as HTMLInputElement)?.value;
    const name = (nameInput || '').trim() || 'Player';
    store.sendHello(name);
    store.createRoom();
  };

  const handleJoinRoom = (e: Event) => {
    e.preventDefault();
    const input = (document.getElementById('join-room-code') as HTMLInputElement)?.value;
    store.joinRoom((input || '').trim().toUpperCase());
  };

  const handlePowerChange = (seat: number, power: string) => {
    const newPowers = [...store.powerSeats];
    newPowers[seat] = power;
    store.setPowers(newPowers);
  };

  const handleCpuLevelChange = (e: any) => {
    store.setCpuLevel(e.target.value);
  };

  const feedback = store.toast
    ? html`
        <div
          class="lobby-feedback lobby-feedback--${store.toast.type}"
          role=${store.toast.type === 'error' ? 'alert' : 'status'}
          aria-live=${store.toast.type === 'error' ? 'assertive' : 'polite'}
        >
          <span class="lobby-feedback__icon" aria-hidden="true">${store.toast.type === 'error' ? '⚠️' : 'ℹ️'}</span>
          <span>${store.toast.text}</span>
        </div>
      `
    : '';

  return html`
    <div class="lobby-screen">
      <div class="lobby-card ${isInRoom ? 'lobby-card--room' : 'lobby-card--home'}">
        <h1 class="lobby-card__title">SAKI <span>MAHJONG</span></h1>
        <p class="lobby-card__subtitle">
          Superpower Riichi Mahjong · Connection:
          <strong style="color: ${store.connectionStatus === 'connected' ? '#4ecca3' : '#e05252'}">
            ${store.connectionStatus}
          </strong>
        </p>

        <button class="lobby-guide-btn" type="button" @click=${() => store.openPowersGuide()}>
          📖 How All Powers Work
        </button>

        ${feedback}
        ${
          !isInRoom
            ? html`
                <form class="lobby-form" @submit=${handleCreateRoom}>
                  <div class="lobby-form__row">
                    <label class="lobby-form__label" for="player-name-input">Display name</label>
                    <input
                      id="player-name-input"
                      class="lobby-form__input"
                      type="text"
                      placeholder="Your Name"
                      aria-label="Display name"
                      value="Player"
                    />
                    <button type="submit" class="lobby-form__btn" ?disabled=${store.connectionStatus !== 'connected'}>
                      Create Room
                    </button>
                  </div>
                </form>

                <form class="lobby-form" @submit=${handleJoinRoom}>
                  <div class="lobby-form__row">
                    <label class="lobby-form__label" for="join-room-code">Room code</label>
                    <input
                      id="join-room-code"
                      class="lobby-form__input"
                      type="text"
                      placeholder="Enter Room Code (e.g. 7X9AB2)"
                      aria-label="Room code"
                      maxlength="6"
                    />
                    <button
                      type="submit"
                      class="lobby-form__btn lobby-form__btn--secondary"
                      ?disabled=${store.connectionStatus !== 'connected'}
                    >
                      Join Room
                    </button>
                  </div>
                </form>
              `
            : html`
                <div class="lobby-room-head">
                  <div class="lobby-room-head__code">
                    <span>Room</span>
                    <strong>${store.roomCode}</strong>
                  </div>
                  <div class="lobby-room-head__difficulty">
                    <label class="lobby-form__label" for="cpu-level-select">Bot difficulty</label>
                    <select
                      id="cpu-level-select"
                      class="lobby-select"
                      ?disabled=${store.yourSeat !== store.hostSeat}
                      .value=${store.cpuLevel}
                      @change=${handleCpuLevelChange}
                    >
                      <option value="Normal">Normal AI</option>
                      <option value="Hard">Hard AI</option>
                      <option value="Easy">Easy AI</option>
                    </select>
                  </div>
                </div>

                <!-- Character Roster Picker -->
                <div class="roster-picker">
                  <div class="roster-picker__title">SELECT SAKI CHARACTER POWERS FOR TABLE</div>
                  <div class="roster-picker__grid">
                    ${[0, 1, 2, 3].map((seat) => {
                      const power = store.powerSeats[seat] || 'none';
                      const entry = getPowerGuideEntry(power);
                      const kind = getPowerKindLabel(power);
                      const summary =
                        entry?.summary ||
                        'Standard four-player riichi with no character passive, no Flow gauge, and no wall manipulation.';
                      return html`
                        <div class="roster-picker__seat">
                          <div class="roster-picker__seat-top">
                            <span class="roster-picker__seat-label ${seat === 0 ? 'is-you' : ''}">
                              ${seat === 0 ? 'Seat 0 (You)' : `Seat ${seat} (AI Bot)`}
                            </span>
                            <span class="roster-picker__kind roster-picker__kind--${kind.toLowerCase()}">${kind}</span>
                          </div>

                          <div class="roster-picker__identity">
                            ${renderSakiCard({ character: power, placement: 'bottom', preview: true })}
                            <div class="roster-picker__meta">
                              <div class="roster-picker__character">${getPowerCharacterName(power)}</div>
                              <div class="roster-picker__power">${getPowerShortName(power)}</div>
                            </div>
                          </div>

                          <label class="roster-picker__field-label" for="power-select-${seat}">
                            Seat ${seat} power
                          </label>
                          <select
                            id="power-select-${seat}"
                            class="lobby-select roster-picker__select"
                            ?disabled=${store.yourSeat !== store.hostSeat}
                            .value=${power}
                            @change=${(e: any) => handlePowerChange(seat, e.target.value)}
                          >
                            <optgroup label="Flow — build Flow, arm tiers">
                              ${flowEntries.map(
                                (char) => html`
                                  <option value="${char.key}" ?selected=${power === char.key}>
                                    ${char.character} — ${getPowerShortName(char.key)}
                                  </option>
                                `
                              )}
                            </optgroup>
                            <optgroup label="Normal — always-on passives">
                              ${normalEntries.map(
                                (char) => html`
                                  <option value="${char.key}" ?selected=${power === char.key}>
                                    ${char.character} — ${getPowerShortName(char.key)}
                                  </option>
                                `
                              )}
                            </optgroup>
                            <optgroup label="Standard">
                              <option value="none" ?selected=${power === 'none'}>
                                No Superpower — Standard Riichi
                              </option>
                            </optgroup>
                          </select>

                          <p class="roster-picker__summary">${summary}</p>
                        </div>
                      `;
                    })}
                  </div>
                </div>

                <div class="roster-picker__hint">
                  💡
                  <em>
                    All 3 remaining seats will be filled by AI bots with the selected powers. Hover or focus a card to
                    preview its ability card.
                  </em>
                </div>

                <div class="lobby-room-actions">
                  <button
                    class="lobby-form__btn lobby-room-actions__start"
                    ?disabled=${store.yourSeat !== store.hostSeat}
                    title=${store.yourSeat !== store.hostSeat ? 'Only the host can start the match' : 'Start the match'}
                    @click=${() => {
                      store.setPowers(store.powerSeats);
                      store.startGame();
                    }}
                  >
                    START MATCH (FILL WITH 3 BOTS)
                  </button>
                  <button class="lobby-form__btn lobby-form__btn--secondary" @click=${() => store.leaveRoom()}>
                    Leave
                  </button>
                </div>
              `
        }
      </div>
    </div>
  `;
}
