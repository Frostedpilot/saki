# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Currently the author, playing solo against three CPU opponents in a full hanchan. Once the game and power mechanics stabilize, the audience widens to the author and their friends only, joining rooms by code.

## Product Purpose

A complete, readable browser implementation of Saki superpower riichi mahjong. A successful session is a playable hanchan in which each character's supernatural power is playable and legible turn to turn.

## Positioning

Every seat is a Saki character whose supernatural power rewrites the wall through the engine's power framework: server matches draw from Schrödinger's Wall weighted sampling rather than a pre-shuffled wall, and the client shows Flow tiers and Normal passives per seat. The Saki premise — not generic mahjong — is the differentiator.

## Operating Context

- Four-seat Japanese riichi mahjong over a WebSocket bridge speaking protocol v6; matches are full hanchan (8 rounds) with three CPU seats filling empty chairs.
- Currently run as a local dev stack: Vite client on :3000 proxying `/ws` to the bridge on :24141.
- Later friends-only sessions use the existing room-code path (create/join room); hosting/deployment for those sessions is undecided.
- Lobby flow: display name, create/join room, per-seat character power picker, bot difficulty, start match with bots.
- In-game: click-to-discard hand, contextual Chi/Pon/Kan/Riichi/Tsumo/Ron/Pass actions, turn clock (5 s base + 20 s bank, advisory/client-enforced), discard wait hints, game log, round-end scoring modal, power activation cut-ins and toasts.
- Reference docs rank code/specs above prose; `docs/characters/` is canonical for implemented powers, `docs/repo/protocol.md` for the wire contract.

## Capabilities and Constraints

- Protocol v6 client for the existing bridge; no server session resume, so a dropped connection returns the player to the lobby with an explanation toast.
- 13 implemented character powers across Flow and Normal types (tier costs, passives, activation banners, per-seat gauges/pills); the powers guide covers all 13.
- Full hanchan tables with all five abortive draws, nagashi mangan, agari-yame/enchousen; oka/uma standings are computed client-side from raw wire scores.
- Client is Vite + lit-html + strict TypeScript + SCSS; Vitest client tests plus `tsc`; art is a 23 MB Saki character card sprite sheet (`public/images/sakicardsv13.png`) and FluffyStuff SVG tile sheet (`src/assets/fluffy-stuff.svg`).
- Undecided: friend-session hosting/deployment; whether touch/mobile support is required; whether the ~18 documented design-intent powers become roadmap work.
- The author confirmed no binding constraints beyond the recorded facts.

## Brand Commitments

- Existing name: Saki — supernatural riichi mahjong; client title "Saki Mahjong Web".
- Uses official Saki character card art and FluffyStuff tile art already in the repo. Art-asset provenance/source details live in `docs/repo/provenance.md`; no visual or voice constraints were confirmed as binding.

## Evidence on Hand

- Canonical character specs: `docs/characters/` (all 13 shipped powers, `01_`–`13_`).
- Reference docs: `docs/references/abilities.md` (13 implemented + ~18 design intent), `docs/repo/protocol.md`, `docs/repo/engine-design.md`, `docs/repo/known-issues.md` (the docs' own authority order is in `docs/README.md`).
- Existing art assets: `web-client/public/images/sakicardsv13.png`, `web-client/src/assets/fluffy-stuff.svg`, `web-client/src/assets/classic-yellow.svg`.
- Tests: engine, server, and client Vitest suites exist and run via root `npm test`.
- No testimonials, press, benchmark evidence, or marketing copy exist; do not fabricate them.

## Product Principles

1. Playable match first — every screen and guide supports a readable, complete hanchan rather than replacing it.
2. Make powers legible in context — armed tier, gauge/passive state, activation moments, and how a character's power changes the table are shown during play.
3. Solo now, friends-ready — optimize the solo vs. 3 CPU flow today; keep the existing room-code path working for later friends-only sessions.
4. Saki-specific, not generic mahjong — character identities and wall-rewriting powers are the reason the client exists.
5. Low-friction setup and explanation — let the host assign characters and settings and start quickly, and explain obscure powers and rules in-product.
