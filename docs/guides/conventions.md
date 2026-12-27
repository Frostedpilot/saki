# Code conventions

The repo carries **ESLint** (`eslint.config.mjs`, `npm run lint`), **Prettier**
(`.prettierrc`, `npm run format:check`) and an **`.editorconfig`**; `npm run check` runs
both alongside the tests and link check. The rules below cover what those tools cannot
check — module boundaries, hook contracts and documentation practice — and were
reverse-engineered from the existing code so that new code looks like old code.

---

## 1. Module system — the one hard split

| Directory | System | Config |
| --- | --- | --- |
| `engine/` | **CommonJS** | `"type": "commonjs"` in `engine/package.json` |
| `server/` | **CommonJS** | `"type": "commonjs"` in `server/package.json` |
| `web-client/` | **ES modules + TypeScript** | `"type": "module"`, `tsconfig.json` with `"strict": true` |

Do not mix. Use `require`/`module.exports` in `engine/` and `server/`;
`import`/`export` in `web-client/`. There is no transpiler for the first two — they
run directly on Node.

### `'use strict'`

Present at the top of the `server/` modules (`index.js`, `room.js`, `table.js`,
`table-calls.js`, `table-powers.js`, `rosters.js`, `hook-utils.js`, `phases.js`,
`protocol.js`, `static.js`, `yaku-map.js`) and in `engine/rules-config.js`, but **not** consistently
in `engine/` (`game.js`, `core.js`, `tiles.js` omit it). Node defaults to sloppy
mode for CommonJS, so this is a real behavioural difference, not decoration. Prefer
including it in new `engine/` files for consistency with `server/`.

### TypeScript in `web-client` only

`engine/` and `server/` are plain JavaScript with JSDoc-style block comments used as
design documentation. The comment block at the top of `engine/powers/rosters/kiyosumi.js`
is a good example of the house style: a file-level contract, not per-line narration.

`web-client/tsconfig.json` sets `noEmit` + `strict`; `tsc` runs in `npm run build`.
Types for Vite-specific imports (notably `*.svg?raw`) live in
`web-client/src/vite-env.d.ts` — extend that file rather than adding local declarations.

---

## 2. Naming

| Thing | Convention | Example |
| --- | --- | --- |
| Files | `kebab-case.js`, test files `<subject>.test.js` | `dynamicPool.js`, `furiten-riichi.test.js` |
| Classes | `PascalCase` | `Room`, `Table`, `PowerDispatcher`, `DynamicPool`, `GameStore` |
| Functions / vars | `camelCase` | `createMatchState`, `sampleRinshan`, `getKuikaeBannedIndices` |
| Constants | `SCREAMING_SNAKE_CASE` | `RINSHAN_WAIT_WEIGHT = 10.0`, `BOT_MIN_DELAY_MS`, `DEAD_WALL_LENGTH` |
| Server events (wire) | `PascalCase` in an object key | `TileDrawn`, `RoundWon`, `SuperpowerIndicator` |
| Client-side event aliases | `ev` + PascalCase | `evSuperpowerIndicator` |
| State bundles | `PascalCase` + `State` | `TableState` |
| Power hooks | `create<Name>Hooks` | `createSakiHooks`, `createYuuHooks` |
| Power registry keys | kebab or short lowercase | `saki`, `saki-normal`, `yuuki` |

Field names crossing the wire are **snake_case** (serde convention). Field names inside
the engine are **camelCase**. Don't mix them within a file.

---

## 3. Comments

House style is a **file-header contract comment**, then sparse section banners:

```js
// tiles.js — <what this file owns>.
// <invariants, units, and any non-obvious constraint>.
// Simplifications: <what is deliberately NOT handled>.

// ---------- tiles (shared: engine/tiles.js) ----------
```

Inside functions, comment the *why* and the *rule*, never the mechanics. Refer to
`RULES` (`engine/rules-config.js`) rather than restating magic numbers, and refer to
spec sections as `Spec §5.3` (see `engine-design.md`).

---

## 4. Engine architecture rules

These are enforced by convention and by tests, and are the things most likely to break
silently if violated.

### 4.1 Character code reads state, never mutates it

The single most important rule in the repo, stated at the top of every roster file:

> Character code only **reads** state and **returns** weights / events / plans. It never
> mutates `pool.counts`, hands, scores, or the RNG directly.

There are exactly **three sanctioned engine-side mutations**:

- `pool.reserveSlot(...)` — reserve an abstract anchor in the live wall
- `core.exchangeDeadWallSlot(...)` / `core.sampleRinshan(...)` — physical rinshan slots,
  keeping wanpai at exactly 14 tiles
- `flow.consume(...)` — spend Flow

Sampling always happens engine-side in `DynamicPool`, which keeps games deterministic
and replayable. A roster that reaches into `pool.counts` will break tile conservation
(`engine/invariants.js`) and determinism (`engine/replay.js`).

### 4.2 A registry with no hooks behaves identically to no powers

`PowerDispatcher` defaults everything: empty registry ⇒ all draw weights `1.0` ⇒
uniform sampling ⇒ physically identical to a shuffled deck. `engine/powers/index.js`'s
header states this as the invariant. `engine/tests/powerArchitecture.test.js` pins it.

**Corollary:** every hook must be defensive. The dispatcher already wraps hook calls in
`try/catch` and falls back to the default (`drawWeight` → `1.0`, `broadcastPlayerKan` →
ignore). Write hooks that assume nothing about state shape.

### 4.3 One rule layer, two front-ends

| | Offline | Network |
| --- | --- | --- |
| Driver | `engine/game.js` `main()` | `engine/core.js` + `server/table.js` `Table` |
| Wall | pre-shuffled array, `wall.pop()` | `DynamicPool` weighted sampling |
| Powers | **inline simplified `powerDraw()`** — *not* the roster framework | full `PowerDispatcher` |
| Aborts | all five, switchable (`RULES.aborts`) | all five, switchable (`RULES.serverAborts`) |

**The rule functions themselves are defined once**, in `engine/helpers.js`, and both
front-ends import them: `getWaits`, `isDiscardFuriten`, `tryRon`, `botDiscard`,
`botWantsCall`, `chiOptions`, `kuikaeBannedChi`, `countYaochuu`, `canRiichi`,
`bakazeOf`, `roundLabel`, `clearAllIppatsu`, `ankanKeepsWaits`, `isSuufonRenda`,
`isSuukaikanAbort`, `isNagashi`, `applyOkaUma`, `shantenOf`, `hairiOf`. Other shared
logic lives in `engine/tiles.js`, `engine/scoring.js`, `engine/rng.js` and
`engine/rules-config.js`.

> **Do not add a second copy of a rule helper.** If `engine/helpers.js` doesn't have
> what you need, add it there. It used to live on the server side while
> `game.js` kept private copies annotated "keep in sync" — that arrangement made the
> engine's own tests depend on `server/`, and it has been undone.

**What used to be duplicated** was the per-hand *orchestration*: `game.js`'s `main()`
and `table.js`'s `Table` each drove a hand independently. That shared skeleton now
lives in `engine/hand-driver.js` (`playHand` / `playTurn`), and each front-end is an
adapter that owns only I/O, powers and settlement shape. They are still covered by
`engine/tests/main-orchestration.test.js`, which pins the CLI's observable behaviour.
See [`known-issues.md`](../repo/known-issues.md#ki-04) before changing the adapter boundary.

### 4.4 Rules are data

Numeric rule values belong in `engine/rules-config.js` (`RULES`), not inline. Both
`game.js` and `server/table.js` read it, including the paired abort switches — `RULES.aborts`
for the offline engine, `RULES.serverAborts` for the server. Each front-end gates its
abortive-draw detections through `MF.abortEnabled`, which treats a flag as enabled unless it
is explicitly `false`; both sets enable all five today, so the switch is behaviour-neutral
until someone deliberately turns one off.

---

## 5. Testing conventions

- The engine, server and dev-script suites use Node's built-in runner:
  `const { test } = require('node:test')`,
  `const assert = require('node:assert/strict')`. No Jest or Mocha.
- The web client uses **Vitest + jsdom** (`npm run test:client`; 12 test files).
- Files: `engine/tests/<subject>.test.js`, `server/test/<subject>.test.js`,
  `web-client/src/**/<subject>.test.ts`.
- Character suites are named after the roster: `saki.test.js`, `koromo.test.js`.
  Variants get a suffix: `saki-normal.test.js`, `saki-full.test.js`.
- Bug-hunting suites are named for intent: `edge.test.js`, `crossCharacter.test.js`,
  `furiten-riichi.test.js` (a regression suite — name it after the bug it pins).
- Share setup through `engine/tests/helpers/sim.js` rather than copy-pasting table setup.
- **Regression tests must name the bug.** `furiten-riichi.test.js` is the model: it
  exists because of a specific fix, and it stays so the bug cannot return.
- Use `--seed N` for anything stochastic; never assert on unseeded output.

Run with `npm test`, or per workspace: `npm test --workspace engine`,
`npm test --workspace server`, `npm run test:client` (Vitest + `tsc` + build).
`node --test tests/*.test.js` works directly for a Node-run package — the glob is
required; see [`development.md`](development.md#5-testing).

---

## 6. Client conventions (`web-client/`)

- **lit-html, not a framework.** Components are pure `render*` functions returning a
  `TemplateResult`. No class components, no hooks, no VDOM library.
- One component per file in `src/components/`, exported as `renderX`.
- `src/state/store.ts` is the single store. Components receive state and emit intents;
  outbound protocol calls live on the store. Server events are applied by
  `src/state/events.ts` (`applyGameEvent`), which mutates the store but owns no socket.
  Do not open a second WebSocket or stash game state in a component.
- `src/net/socket.ts` owns reconnection and connection status. Components read status
  from the store, they do not manage sockets.
- SCSS in `src/styles/`; `main.scss` `@use`s the others and holds the design tokens.
  Custom properties (`--table-size`, `--tile-width`) drive responsive layout.
- Tile faces come from the FluffyStuff sprite sheet via `svg-tiles.ts`, injected into
  the DOM once. Use `renderTile(tile, opts)`; do not hand-write tile markup.
- Prefer normalising tiles through `tiles/tile-utils.ts` (`normFace`, `DORA_NEXT`,
  `tilesToCounts`) over ad-hoc string handling.

---

## 7. Adding a character

### Step 1 — write the spec first

Copy the 7-section template in [`characters/README.md`](../characters/README.md) into
`docs/characters/NN_<name>.md`. The sections are: Metadata & Archetype, Flow Gauge
Economy, Thematic Passive, Tiers 1–4, Hooks, Client/Server HUD events, Test scenarios.
**Match the existing spec numbers to the code**, and if you deliberately change a
mechanic, update `abilities.md` in the same change — divergence between those two docs
is the repo's main documentation problem.

### Step 2 — implement the roster

Create `engine/powers/rosters/<key>.js`:

```js
// rosters/<key>.js — <Character> (<Power Name>).
// Pattern: character code only READS state and RETURNS weights/events/plans.
// It never mutates pool.counts, hands, scores, or RNG directly.
const { norm, DORA_NEXT } = require('../../tiles');
const { shantenOf, hairiOf } = require('../trajectoryPlanner');
const { scalePassiveWeight } = require('../awakening');

const START_SCORE = 25000;
const TIER1_COST = 25; const TIER2_COST = 50;
const TIER3_COST = 100; const TIER4_COST = 150;

function create<Name>Hooks(seat) {
  return {
    meta: { type: 'flow' },           // omit or 'normal' for a passive power
    onPreDeal(ctx) {},
    onWallSetup(ctx) {},
    getTierInfo(state) { return [/* { tier, name, cost, canAfford, canActivate } */]; },
    onTurnStart(state, opts) { return { activated: false, reason: '…' }; },
    onPowerDraw(tile, state, trajectory) { return 1.0; },   // >= 0, default 1.0
    applyFieldAura(drawSeat, weights, state) { return weights; },
    getTurnClock(state) { return 5; },
    onKanDeclared(state, opts) {},
    onPlayerKan(kanSeat, state) {},
    onPostDraw(tile, state) {},
    onSettlement(result, state) {},
  };
}

module.exports = { create<Name>Hooks };
```

**The hook contract** (`engine/powers/index.js`):

| Hook | Phase | Return value |
| --- | --- | --- |
| `onPreDeal(ctx)` | 0 — before deal | anything / `null` |
| `onWallSetup(ctx)` | 1 — wall + reservations | anything / `null` |
| `getTierInfo(state)` | UI | `[{ tier, name, cost, canAfford, canActivate }]` |
| `onTurnStart(state, opts)` | 2 — turn opens | `{ activated: false, reason: '…' }` |
| `onPowerDraw(tile, state, trajectory)` | 2 — per tile | **number `>= 0`**, default `1.0` |
| `onForceDraw(state)` | 2 — before the weighted sample | live tile code to force as the next draw, or `null` |
| `applyFieldAura(drawSeat, weights, state)` | 2b — opponent weights | new weights object |
| `enforceDoraOwnership(state)` | any — prepare newly revealed kan-dora kinds after the flip (Kuro) | ignored |
| `prepareKanDora(nextKanIndex, state)` | 3 — before kan dora flip (Kuro no-op; allocation is post-flip) | ignored |
| `prepareRinshanDraw(drawSeat, slotIdx, state)` | 3 — before rinshan draw (Kuro) | ignored |
| `getTurnClock(state)` | 2c | seconds, base `5` (server caps to the 5s base; +20s round bank in `TurnTimer`) |
| `onKanDeclared(state, opts)` | 3 — kan resolved | `{ activated, reason }` |
| `onPlayerKan(kanSeat, state)` | any — broadcast | ignored |
| `onAnyDiscard(tile, discardingSeat, state, opts)` | any discard — broadcast | ignored |
| `onOpponentCall(callingSeat, kind, state)` | any call/meld — broadcast to other seats | ignored |
| `onPostDraw(tile, state)` | after draw | ignored |
| `onDiscard(discard, state, opts)` | after a discard | `{ flowDelta?, event? }` |
| `tryActivate(state, opts)` | manual `UsePower` | `{ ok, reason?, event? }` |
| `canActivate(state)` | HUD / activation availability | boolean |
| `onSettlement(result, state)` | 4 — hand over | ignored |

> **Where these fire.** `onPreDeal` and `onWallSetup` are dispatched by `core.setupDeadWall`
> — the single kyoku-setup path shared by the bridge server and the test harness — and
> `getTurnClock` by `Table.playTurn` when a human's turn opens. See
> [known-issues A-17/A-18](../repo/known-issues.md#a-17). Five shipped normal-type rosters
> implement a pre-hand hook today: `kuro` (`onWallSetup`) and `yuuki-normal`, `takami`,
> `koromo-normal`, `myeonghwa` (`onPreDeal`); the flow roster `yuuki` also uses
> `onPreDeal`. Other rosters can treat both hooks as optional extension points.

Declare `meta: { type: 'normal' }` for a **normal-type** passive: the FlowManager pins
the seat at 0, all gauge ops become no-ops, and the client renders a `PASSIVE` pill
instead of a meter. Do not fake a normal power as a flow power with zero costs.
For a seeded Gaussian Phase 0 opening shape (normal Yuuki), request
`state.dealShape[seat] = { mode: 'gaussian', tiers, attempts }`; core rolls the
normal, builds the exact-shanten hand, and writes `roll` / `targetShanten` /
`tenhou` / `closeness` back onto the same object.

### Step 3 — register it on the server

Add a roster entry to `server/rosters.js`:

```js
loadRoster('<key>', () => require('../engine/powers/rosters/<key>').create<Name>Hooks);
```

`loadRoster` logs and skips a broken module instead of taking the server down. Then
add the key to `POWER_GUIDE_ENTRIES` in `web-client/src/components/powers-guide.ts` —
the lobby picker and the powers guide both read that list.

### Step 4 — test it

Add `engine/tests/<key>.test.js`. Use `engine/tests/helpers/sim.js` to script hands.
Pin at least: the passive weight delta, each tier's activation gate and Flow cost, and
that the power with an empty registry is a no-op.

### Step 5 — update the docs

Update `docs/references/abilities.md`, `docs/characters/README.md` (index), and this file's roster
table if the character uses a new primitive.

---

## 8. Things not to do

- **Do not cite `file:line` in docs.** Cite symbols — `table.js` `resolveCallWindow`.
  Line citations rot the moment anyone edits above them.
- **Do not copy a rule helper.** Add it to `engine/helpers.js`, or put the number in
  `engine/rules-config.js`. Do not re-implement waits, furiten, bot decisions, abort
  conditions or oka/uma in a caller.
- **Do not mutate pool/hand/score from a roster** — return weights and let
  `DynamicPool` sample.
- **Do not add a fourth dependency tree.** The repo is a single npm workspace; run
  `npm ci` once at the root. Don't add a per-package lockfile.
- **Do not `require()` across the workspace from `engine/` into `server/`.** The
  dependency is one-directional: `server/` → `engine/`, never the reverse.
- **Do not pass a bare directory to `node --test`.** Node 22 rejects
  `node --test tests/` with `Cannot find module`. Use `tests/*.test.js`.
- **Do not pass only one flag form.** `game.js` accepts `--flag value` and
  `--flag=value`; an earlier parser accepted only the latter, so `--kyoku 4` silently
  played zero hands. `npm run smoke` guards this.
- **Do not swallow errors without logging.** If a hook must not break the game, catch
  it and `console.warn` — rate-limited, so a per-draw hook cannot flood the console.
- **Do not commit `node_modules/`, `dist/`, or `reference/`** — all gitignored.
- **Do not treat `server/public/` as build output.** It is a vendored upstream WASM
  client tracked in git; nothing here regenerates it.
- **Do not add a client test framework without also wiring it into CI.**
  `npm run test:client` runs Vitest and `tsc`, and `npm test` at the root includes
  it. A test runner that CI does not call is not a test runner.

---

## 9. Commits and PRs

- **Prefix the subject with the change type**: `feat:`, `fix:`, `docs:`, `test:`,
  `refactor:`, `chore:`. Audit work may use the issue id (`KI-04: …`), but keep the
  conventional prefix when there is no issue. Avoid subjects like `update` — they make
  the changelog and `git log` useless.
- **One logical change per commit.** A refactor and a behaviour change do not share a
  commit, because the refactor's "no behaviour change" claim is only checkable alone.
- **State the verification in the body** when the change is not obvious: which suite
  ran, and for output-affecting changes the seeds/fixtures compared.
- **Do not rewrite published history.** Add a follow-up commit instead of amending or
  force-pushing. Unpublished work may still be corrected.
