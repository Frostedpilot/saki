# Saki Mahjong Web Client

A modern, fast, hot-reloading web client for Saki Superpower Riichi Mahjong, built with **TypeScript**, **Vite**, **lit-html**, and **SCSS**.

## Features

- **FluffyStuff Vector SVG Tiles**: Crisp vector tiles at any zoom level, complete with red fives and classic tile backs.
- **Saki Character Cards**: 63 official high-resolution character cards from the anime/manga (`public/images/sakicardsv13.png`, a **23 MB** sprite sheet).
- **Hover Zoom Preview**: Hover over any card on the table or in the lobby to inspect full character artwork, ability descriptions, and trigger conditions.
- **Powers Guide Page**: A “How All Powers Work” button on the lobby front page opens a scrollable roster reference covering all 14 implemented powers — Flow vs Normal rules, passives, tier costs/effects, counterplay and notes.
- **Superpower Indicators & Gauges**: Live power status tracking (active state, meter fill, and glowing aura per character). Normal-type passives render a dashed `PASSIVE` pill instead of a meter.
- **Responsive Mahjong Table**: CSS Grid 4-player board with 3-row discard ponds, sideways riichi discards, open melds (Chi/Pon/Kan), and center compass. Hands are left-aligned from their owner's seat at the left margin of a full 14-tile hand; called melds render at 0.9× at the calling player's right corner near the table edge (first meld nearest the corner, later melds continuing inward along the edge — bottom melds extend leftward). The center reserves score bands around the dora/dead wall, and the expanded log stays in the side gutter at narrow widths.
- **Interactive Action Bar**: Click hand tiles to discard; contextual buttons for Chi, Pon, Kan, Riichi, Tsumo, Ron, and Pass. When a hand can chi with both a normal five and a red five, the options are shown as distinct buttons (e.g. `CHI 4m5m` vs `CHI 4m0m 赤5`) and the chosen physical tile is sent.
- **Furiten Indicator**: A persistent **FURITEN** badge shows discard or temporary furiten with a tooltip/aria explanation and HUD log transitions; the server also logs why a ron was blocked or not offered.

## Requirements

Node.js **22+**. The repository is a single **npm workspace** rooted at its top-level
`package.json` (engine, server, web-client). Install once from the repository root:

```bash
npm ci
```

## Running the Web Client

### 1. Start the Bridge Server
In a terminal, from the **repository root**:
```bash
node server/index.js
```
The bridge server starts on port `24141` by default (override with `PORT`).
`vite.config.ts` reads `PORT` / `SAKI_BRIDGE_PORT` automatically for the `/ws` proxy
target, so no manual edit is required — set `SAKI_BRIDGE_PORT` on the dev server
(or use the same `PORT` for both processes) if the bridge is not on 24141.

### 2. Start the Web Client Dev Server
In another terminal:
```bash
cd web-client
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser. Vite proxies `/ws` to the bridge server on port `24141` by default, or to whichever port `PORT` / `SAKI_BRIDGE_PORT` selects in `vite.config.ts`.

> `run_server.sh` / `run_server.bat` at the repo root start both processes for you.

### 3. Production Build
```bash
cd web-client
npm run build     # tsc --noEmit, then vite build -> dist/
npm run preview   # serve the built dist/
```

The built client lands in `web-client/dist/` (gitignored). Realistic sizes:

| Asset | Size |
|---|---|
| `assets/index-*.js` | ~280 kB minified |
| `assets/index-*.css` | ~46 kB minified |
| `images/sakicardsv13.png` | **~23 MB** |

The character-card sheet dominates. Budget for it, or serve it from a CDN / cache it
aggressively — the JS bundle alone is the "small" figure, not the total.

## Testing

Vitest + jsdom runs the client suite: **12 test files**. From the repository root:

```bash
npm test --workspace web-client     # vitest run
npm run test:watch --workspace web-client
```

The suites cover the tile model and FluffyStuff SVG rendering, the reactive store
and socket, interaction replay, the power/UI components and powers guide, the audio
layer, and `tsc`-checked wire types. `npm run build` runs `tsc` (strict) before Vite;
the root `npm run test:client` runs Vitest plus the production build. See
[`docs/guides/development.md`](../docs/guides/development.md) §5 for the test matrix.
