import { html, render } from 'lit-html';
import './styles/main.scss';
import { GameSocket } from './net/socket';
import { GameStore } from './state/store';
import { renderBoard } from './components/board';
import { renderLobby } from './components/lobby-view';
import { renderPowersGuide } from './components/powers-guide';

const socket = new GameSocket();
const store = new GameStore(socket);
(window as any).__store = store;

const app = document.getElementById('app')!;

function updateApp(): void {
  const content =
    store.screen === 'game'
      ? html`${renderBoard(store)}${store.showPowersGuide ? renderPowersGuide(store, { overlay: true }) : ''}`
      : store.showPowersGuide
        ? renderPowersGuide(store)
        : renderLobby(store);
  render(content, app);
}

// Subscribe to reactive store changes
store.subscribe(updateApp);

// Initial render
updateApp();

// Connect to bridge server
socket.connect();
socket.onStatus((status) => {
  if (status === 'connected') {
    store.sendHello('Player');
  }
});
