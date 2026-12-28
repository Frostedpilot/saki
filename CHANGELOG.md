# Changelog

All notable changes to this project are recorded here for development history. The
project is private and has no release process.

## Unreleased — post-1.0.0 (December 2026)

### Added

- **Suzu Ueshige** (`engine/powers/rosters/suzu.js`, normal-type): "Explosion — 6–9
  Surge / Junchan–Chanta". Starts dormant with every draw at ×1.0 and accumulates the
  points won by other players across the match (Ron, Tsumo, each Double Ron winner,
  Nagashi Mangan); once that total strictly exceeds 30,000 her passive activates
  permanently. Active draws boost 6–9 tiles ×2.0 (×4.0 when the tile advances her hand)
  and add a ×2.0 / ×3.0 Junchan or Chanta completion surge at 1-shanten / tenpai on
  needed tiles, stacking to ×8.0 / ×12.0 on 7–9 tiles while `6` caps at ×4.0.
- **Myeonghwa Choe** (`engine/powers/rosters/myeonghwa.js`, normal-type): "The God of
  Wind" opens each hand with three copies of her seat wind (plus the South round wind in
  South before hand 17). From physical hand 17 her Wind God Ascendant keeps the
  seat-wind triplet, drops the South round-wind ability, and weights every live wind draw
  ×3.0; she can sing **Windsong** once per hanchan for a ×2.0 luck boost on
  improving/winning draws for the current round.
- **Yuuki-normal** (`engine/powers/rosters/yuuki-normal.js`): a first-East-dealer normal
  variant. Each active dealer hand rolls a standard normal Z from the seeded match RNG
  and shapes the opening hand to the matching shanten target, with a boosted draw weight
  that halves on each opponent call for the rest of the round.
- **Takami Shibuya** (`engine/powers/rosters/takami.js`, normal-type): harvests her own
  first discard of every hand into the Autumn Granary and turns the latest 13 harvested
  tiles into her All-Last starting hand.
- **Koromo-normal** (`engine/powers/rosters/koromo-normal.js`): Lunar Clock normal
  variant — an 8-hand repeating lunar cycle drives draw, wait and value bias; opponent
  calls cloud the moon down to a 50% floor; a locked Haitei anchor guarantees a winning
  final tile below 20 live tiles, and below 14 live tiles the winning wait also gains a
  full-moon multiplier.
- **`UsePower` manual activation**: a top-level client message and server handler for
  normal-type one-shot powers. Kuro sends a chosen dora to an opponent's next draw;
  Myeonghwa uses it to sing Windsong.
- **Windsong sound effect**: a synthesized wind-chime cue for the activation, generated in
  `web-client/src/audio/power-sfx.ts` (no audio assets).
- **Compact 1080p UI**: `web-client/src/styles/compact.scss` shrinks the station, badge,
  action-bar and log layout for real 1080p viewports and smaller laptops; the large layout
  is kept only when both dimensions are available.
- **Documentation reorganization**: docs now live under `docs/repo/`, `docs/guides/`,
  `docs/references/`, `docs/characters/`, `docs/plans/`, `docs/completed-plans/` and
  `docs/artifacts/`, with a documentation/planning guide and updated cross-links.

### Changed

- **Kuro Matsumi rework**: Kuro now draws through a hypergeometric `D/R` dora funnel from
  the deal through kan dora — three copies of each active dora kind and all red fives are
  guaranteed, the fourth copy has a 50% dead-wall loss chance, and kan dora adds live-wall
  copies after the flip. Her opening hand participates in the same funnel, opponents never
  receive active dora or red tiles from the deal or wall, and discarding any dora or red
  disables the power for the rest of the match.

### Fixed

- **Chi normal five vs red five**: chi options now carry the actual concealed hand
  tiles through `engine/helpers.js`, `engine/turn-core.js` and the server call window.
  A hand holding both `5m` and `0m` offers two distinct choices (`CHI 4m5m` and
  `CHI 4m0m 赤5`), the server validates and consumes exactly the chosen physical tile,
  and red-five chi no longer collapses into the normal five.
- **Furiten and ron diagnostics**: `TileDrawn` now carries the optional
  `furiten_reason` (`discard` / `temp` / `null`), the bridge logs why a ron was blocked
  or not offered (discard furiten, temporary furiten, no-yaku, below-minHan, predicate)
  and when a passer becomes temporarily furiten, and the client shows a persistent
  **FURITEN** badge with the reason, tooltip/aria explanation and transition-only HUD
  logs. Client RON rendering and click-through were audited and pinned with regression
  tests; no legal non-furiten ron suppression was reproducible on the backend.
- **Table layout and HUD overlap**: the center panel now reserves dedicated score bands
  around the dora/dead wall; hands are left-aligned from their owner's seat at the left
  margin of a full 14-tile hand; called melds use a 0.9× format at each calling player's
  right corner near the table edge (top-left for the top seat, top-right for the right
  seat, bottom-left for the left seat, bottom-right for the bottom seat), with the first
  meld at the corner and later melds continuing inward along the edge (the bottom row
  extends leftward). Own bottom melds stay clear of the action bar/furiten badge, the
  expanded game log is constrained to the side gutter, left/right concealed hands use
  rotated landscape backs, and the HUD/action-bar/wait-hint stack was made responsive
  across 1920×1080, 1440×900, 1280×720 and 945×872 states.

## 1.0.0 — 2026-10-25

First full snapshot. The engine, bridge server and web client are feature-complete
for the implemented rules (four-player riichi, East and South rounds, the six-primitive
power framework); the 2026-10 audit is closed.

### Added

- Web client test suite (Vitest + jsdom) covering the tile model, rendering, the
  reactive store and the socket, plus a strict `tsc` gate and production build.
- CI for engine, server, scripts and client, with ESLint, Prettier, markdown link
  checking and a CLI smoke test.
- Deterministic action journal and verifier (`engine/replay.js`), an opt-in
  on-disk writer for the bridge (`SAKI_JOURNAL_DIR`) and a
  `scripts/verify-journal.mjs` replayer that proves every draw, discard, call and
  wanpai swap was legal.
- Seeded RNG (`--seed`) with reproducible matches and a golden CLI fingerprint test.
- A table-driven scoring corpus (24 fixtures) pinning every standard yaku, yakuman
  stacking and the 20/30/40/50/60-fu boundaries, plus a double-ron settlement case
  covering honba and carried riichi sticks.
- Provenance records for the vendored assets — including the pinned upstream commit and
  protocol version for the prebuilt client — and forward-only Git LFS tracking for the
  two large binaries.
- The missing server rules: all five abortive draws, nagashi mangan, agari-yame and the
  chombo-as-penalty flow.
- Interaction-contract suites: `server/test/action-events.test.js` pins the wire order
  and exact contents of every call/kan, and `web-client/src/state/interactions.test.ts`
  replays those sequences through the reducer (hand authority, kan melds, riichi
  tsumogiri and hand/meld conservation).

### Changed

- The offline CLI and the network server now share one turn driver
  (`engine/hand-driver.js` `playHand` / `playTurn`), built on the shared single-turn
  decisions in `engine/turn-core.js`, the rule helpers in `engine/helpers.js` and the
  hand-transition and score arithmetic in `engine/match-flow.js`.
- Rule constants and switches are data (`engine/rules-config.js`) instead of duplicated
  literals; a parity test fails if either front-end reintroduces a copy.
- `--seed` now creates one match-scoped RNG threaded through the wall shuffle, the
  offline power rig and the bot brains instead of replacing global `Math.random`.
- The oversized modules were split: the CLI selftest, server powers, call window and
  client event reducer moved to their own files.
- Bot pacing, turn timers and lifecycle hooks (`onPreDeal`, `onWallSetup`,
  `onTurnStart`, `onTurnEnd`, `getTurnClock`) now run end-to-end.

### Fixed

- Permanent-furiten and temporary-furiten handling, including riichi passers and
  rinshan draws.
- Call-window priority now follows turn order rather than response arrival.
- Double/triple ron settlement, honba and riichi-stick conservation at exhaustive
  draws and at match end.
- Kakan in riichi is refused; a wait-changing ankan is a chombo that replays the hand.
- Kyuushu-kyuuhai counts distinct terminal/honor kinds, and CPU bots no longer declare
  it illegally.
- Ankan no longer deletes another player's river tile or crashes the call log; kan dora
  seeds into the correct slot; aka waits are counted once.
- A malformed frame or a throwing character hook can no longer kill the process or
  brick the room.
- The static HTTP handler distinguishes a missing path (`404`) from an unreadable file
  (logged `500`), and rejects malformed URLs and paths escaping `server/public/`.
- The client reconnects without losing its seat, and no longer mis-translates
  `NotInTurn` / `CallWindowClosed` errors.
- An ankan or kakan now sends the authoritative post-kan hand to the client, so
  the kan tiles stop lingering in hand and later discards/riichi stay in sync.
