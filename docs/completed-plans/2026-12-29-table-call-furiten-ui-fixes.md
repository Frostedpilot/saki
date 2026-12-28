# Plan: Table Call, Furiten, and Layout Bugfix Round

## Completion Summary

- **Completed:** 2026-12-29 on branch `a-bunch-of-changes-` at base HEAD `6549a42`; all changes in this round remain part of the same uncommitted working tree as the Suzu and Myeonghwa work.
- **Scope delivered:** physical red-five vs normal-five chi options (engine → wire → server → UI); furiten/ron server diagnostics, `TileDrawn.furiten_reason`, persistent client FURITEN badge and HUD logs; center score-band layout, hands left-aligned from their owner's seat at the left margin of a normal 14-tile hand, 0.9× called melds at each calling player's right corner near the edge with inward continuation (bottom row extends leftward), HUD/action-bar responsive clearance, gutter-constrained game log, and owner-readable side tile rotations with rotated landscape side hands.
- **Verification:** `npm run check` exit 0 — Prettier clean, ESLint clean, engine 607/607 + selftest 48 checks, server 242/242, scripts 19/19, client 333/333, `tsc && vite build` succeeds, links 163 relative links across 42 files resolve. Live browser stress checks at 1920×1080, 1440×900, 1280×720 and 945×872 passed with four kans per seat, full rivers, furiten + two CHI options + PASS, flow-power bars and waits hint.
- **Residual notes:** no reproducible backend suppression of a legal non-furiten ron was found — denials observed in tests were legitimate discard/temporary furiten, no-yaku, below-minHan or predicate. The temporary-furiten badge may remain until the next own draw if a player passes a ron and then makes their own call (the server clears temp furiten at the call; the badge refreshes on the next draw). Layout checks used injected worst-case client state; no natural multi-turn game reached those states.

## Workstreams

### WS-1 — Rules and protocol (engine + server)

- `engine/helpers.js`: `chiOptions` returns actual hand tile codes, deduping only identical code pairs (normal five before red); `furitenReason` is the single reason source; `tryRon` returns diagnostic `reason`/`waits`.
- `engine/turn-core.js`, `engine/game.js`, `server/table-calls.js`: preserve physical chi pairs through call candidates, arbitration and `doOpenChi`; serialize distinct `CallAvailable.Chi.options`; log `[bridge] ron blocked` / `ron not offered` and passer temp-furiten events; add `TileDrawn.furiten_reason` on the existing event.
- Tests: `engine/tests/{edge,turn-core,furiten-riichi}.test.js`; `server/test/{call-window,action-events,furiten-diagnostics,furiten-ron}.test.js`.

### WS-2 — Web client UI (tiles, layout, interaction)

- `web-client/src/styles/{board,tiles,compact}.scss`, `center-info.ts`, `hand.ts`, `melds.ts`: center 3×3 score-band grid; hands left-aligned from each owner's seat at the left margin of a full 14-tile hand (bottom starts at the normal left margin, top ends at the mirrored right margin, left/right hands start at their top/bottom margin respectively); 0.9× called melds positioned at the right corner of each calling player near the edge (top-left for top seat, top-right for right seat, bottom-right for bottom seat, bottom-left for left seat) with first meld nearest the corner and later melds continuing inward (bottom row extends leftward), responsive HUD/action-bar/wait-hint spacing, side hand backs rotated landscape.
- `web-client/src/components/{action-bar,furiten-indicator}.ts`, `state/{store,events}.ts`, `net/protocol-types.ts`, `styles/furiten.scss`: distinct normal-five vs red-five CHI buttons, persistent FURITEN badge with discard/temporary reason + tooltip/aria, transition-only HUD logs, immediate pass→temp furiten display.
- Tests: client Vitest suites (`interactive-components`, `store`, `display-components`, `components`, `powers-guide`), including RON render/click path regression.

### WS-3 — Documentation

- Curated changelog Fixed entries, client README feature/layout notes, protocol and engine-implementation updates for physical chi options / `furiten_reason` / diagnostics, and this archived plan.

## Out of Scope / Follow-ups

- No offline parity change beyond the CLI chi caller required to consume actual tile codes.
- Live-browser geometry was checked at the four named viewports only; mobile widths below 945px, 4K/ultrawide, non-Chromium browsers and browser zoom are not covered.
