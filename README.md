# Saki — supernatural riichi mahjong

A 4-player Japanese riichi mahjong engine where each player is a character from the
*Saki* franchise and their superpower rewrites the rules of the wall. Implemented as
three Node packages in one npm workspace:

| Package | What it is | Language |
| --- | --- | --- |
| `engine/` | Rules, tile model, scoring, RNG, and the six-primitive power framework | CommonJS JavaScript |
| `server/` | WebSocket bridge that runs games over `riichi_mahjong_rs` **protocol v6** | CommonJS JavaScript |
| `web-client/` | Modern browser client (lit-html + Vite + strict TypeScript) | TypeScript + SCSS |

The defining mechanic is **Schrödinger's Wall** (`engine/powers/dynamicPool.js`):
the live wall is never shuffled up front. It is a finite counted inventory sampled on
demand, and character powers bias the sampling weights, reserve specific wall slots,
or re-shape the whole distribution. See [`docs/repo/engine-design.md`](docs/repo/engine-design.md).

---

## Quick start

Requires **Node.js 22+** (developed on 22.18.0). The repo is a single **npm
workspace** — one install covers all three packages:

```bash
npm ci
```

Then start the full stack:

```bash
./run_server.sh          # macOS / Linux / WSL
run_server.bat           # Windows
```

Open **<http://localhost:3000>**. The bridge listens on <http://127.0.0.1:24141>
(WebSocket at `/ws`); the Vite dev server proxies `/ws` to it.

Prefer to run the two processes by hand:

```bash
node server/index.js                # terminal 1 — bridge, :24141
cd web-client && npm run dev        # terminal 2 — client, :3000
```

### Just want to watch the engine play itself?

```bash
node engine/game.js                       # full hanchan, 4 CPU bots
node engine/game.js --powers none --human 0   # you at seat 0, no powers
node engine/game.js --seed 12345 --kyoku 4    # deterministic, 4 rounds
node engine/cli.js eval "112233456789m11s"    # score one hand
```

Full flag list and more: [`docs/guides/development.md`](docs/guides/development.md#33-running-the-engine).

---

## Which rules do we play?

The engine implements two deliberately different rule sets. This trips people up, so
it is stated here once and cross-linked everywhere else:

| | Offline (`engine/game.js`) | Network (`server/table.js`) |
| --- | --- | --- |
| Length | Tonpuusen (4) or hanchan (8), `--kyoku` | **Hanchan only**, 8 rounds |
| Abortive draws | **All five enabled** | **All five enabled** (KI-25) |
| Nagashi mangan | Yes | Yes (KI-25) |
| Agari-yame / enchousen | Yes | Yes (KI-25) |
| Oka/uma (final standings) | Yes | Offline only — the client computes its own |
| Wall model | Pre-shuffled array, `wall.pop()` | `DynamicPool` weighted sampling |

Both read `engine/rules-config.js` (`RULES.aborts` vs `RULES.serverAborts`) so the
divergence is explicit data rather than a hidden branch; `RULES.serverAborts` is now
all-true. Per-rule detail:
[`docs/repo/engine-implementation.md`](docs/repo/engine-implementation.md).

---

## Repository layout

```
saki/
├── engine/                  core rules + power framework (no I/O, no network)
│   ├── game.js              offline reference game + CLI match loop
│   ├── selftest.js          the 48 deterministic rule checks behind --selftest
│   ├── cli.js               single-hand scorer (node cli.js eval <hand>)
│   ├── core.js              modular match core used by the server
│   ├── helpers.js           shared rule helpers (waits/furiten/bots/aborts/oka-uma)
│   ├── tiles.js             34 kinds -> 37 physical tile kinds (aka) -> 136 tiles
│   ├── scoring.js           thin wrapper over the `riichi` npm package
│   ├── rng.js               deterministic seeded RNG (mulberry32)
│   ├── rules-config.js      rules as data (shared by game.js and table.js)
│   ├── match-flow.js        shared hand-transition table (dealer/honba/kyoku/noten/han floor)
│   ├── hand-driver.js       shared hand/turn driver (`playHand` / `playTurn`)
│   ├── turn-core.js         shared single-turn decisions (turn start, discard, kan, calls)
│   ├── invariants.js        per-turn tile-conservation checks
│   ├── replay.js            deterministic action journal + verifier
│   ├── input.js             human discard-index parsing
│   ├── powers/              the six-primitive framework
│   │   ├── index.js         PowerDispatcher registry + lifecycle routing
│   │   ├── dynamicPool.js   Schrodinger's Wall
│   │   ├── trajectoryPlanner.js  hand Trajectory DAG / uke-ire
│   │   ├── flowManager.js   Flow Gauge economy (0-150%)
│   │   ├── awakening.js     Awakening Curve + Riichi Table Pressure
│   │   ├── nodokaEval.js    "Nodocchi" EV / tenpai evaluator
│   │   ├── mjaiAdapter.js   pluggable evaluator interface (MJAI bots)
│   │   └── rosters/         one file per character power (13 shipped)
│   └── tests/               37 *.test.js, node:test
│
├── scripts/
│   ├── check-links.mjs      markdown link checker (npm run links)
│   └── verify-journal.mjs   replay a recorded match journal
│
├── .github/workflows/       ci.yml (every push)
│
├── CHANGELOG.md             development record
│
├── server/                  WebSocket bridge (node:http + ws)
│   ├── index.js             static host for public/ + WebSocketServer at /ws
│   ├── room.js              Room: lobby, seats, power assignment
│   ├── table.js             Table: the hand driver and server adapter
│   ├── table-calls.js       call window: ron/pon/kan/chi, open calls
│   ├── table-powers.js      power activation, tier arming, HUD broadcast
│   ├── hook-utils.js        defensive character-hook calls (warnOnce/callHook)
│   ├── phases.js            Table's async phase names
│   ├── rosters.js           power roster registry, loaded defensively
│   ├── protocol.js          protocol v6 JSON codec
│   ├── yaku-map.js          riichi lib yaku names -> protocol Kind/DoraLabel
│   ├── public/              vendored prebuilt WASM client (upstream build, ~12 MB)
│   └── test/                bridge (E2E), aborts, settlement, validation, call-window, action-events, power wiring, journal, yaku-map
│
├── web-client/              Vite + lit-html + strict TypeScript client
│   └── src/
│       ├── main.ts          entry: GameSocket -> GameStore -> screens
│       ├── state/store.ts   the reactive store (state + outbound commands)
│       ├── state/events.ts  wire-event reducer (server event -> store state)
│       ├── net/             socket.ts (reconnect) + protocol-types.ts (wire types)
│       ├── tiles/           tile model helpers + FluffyStuff SVG rendering
│       ├── components/      12 lit-html render modules (board, lobby, powers guide)
│       ├── styles/          SCSS, board grid + design tokens
│       └── assets/          vendored tile sprite sheets
│
├── docs/                    structured docs (repo/, guides/, plans/, completed-plans/, artifacts/, characters/, references/)
├── package.json             npm workspace root (one install for all three)
├── run_server.sh / .bat     start bridge + client dev server together
└── .gitignore               reference/ (upstream clones), node_modules/, dist/
```

---

## Tests

CI runs on every push and PR (`.github/workflows/ci.yml`). The engine, server and
dev-script suites use Node's built-in test runner; the web client uses Vitest + jsdom.

```bash
npm test              # everything CI runs
npm run test:engine   # 581 tests (37 files) + 48 rule checks
npm run test:server   # 216 server tests (17 files)
npm run test:scripts  # 19 dev-script tests (16 link-checker + 3 journal)
npm run test:client   # 306 client tests (12 files) + tsc type-check + build
npm run links         # markdown link + anchor check
npm run smoke         # one short deterministic hand
```

> `node --test` needs a **glob**, not a bare directory: `node --test tests/*.test.js`
> works, `node --test tests/` throws `Cannot find module` on Node 22. The `npm test`
> scripts are set up correctly. History in
> [`docs/repo/known-issues.md`](docs/repo/known-issues.md#ki-01).

---

## Documentation map

See [`docs/guides/documenting.md`](docs/guides/documenting.md) for the **documentation
and planning guide** (folder structure, authority rules, how to write/archive plans, and
how to store artifacts).

| Document / Folder | Read it when |
| --- | --- |
| [`docs/README.md`](docs/README.md) | **Start here** — index + which doc wins when they disagree |
| [`docs/guides/documenting.md`](docs/guides/documenting.md) | **Documenting & planning** — how `docs/` is structured and maintained |
| [`docs/guides/development.md`](docs/guides/development.md) | Setting up, running, testing, troubleshooting |
| [`docs/guides/conventions.md`](docs/guides/conventions.md) | Code style, module boundaries, adding a character |
| [`docs/plans/`](docs/plans/README.md) | Active implementation plans for delegation |
| [`docs/completed-plans/`](docs/completed-plans/README.md) | Archived completed plans |
| [`docs/artifacts/`](docs/artifacts/README.md) | Audits, benchmarks, diagrams, playtest logs |
| [`docs/repo/engine-design.md`](docs/repo/engine-design.md) | How supernatural powers work (the 6 primitives) |
| [`docs/repo/engine-implementation.md`](docs/repo/engine-implementation.md) | How a real game runs, tile by tile |
| [`docs/repo/protocol.md`](docs/repo/protocol.md) | The server/client wire contract (protocol v6) |
| [`docs/repo/turn-loop-merge.md`](docs/repo/turn-loop-merge.md) | Shared `hand-driver`/`turn-core`/`match-flow` boundary |
| [`docs/repo/known-issues.md`](docs/repo/known-issues.md) | Structural fragility register + doc rot |
| [`docs/repo/architecture-comparison.md`](docs/repo/architecture-comparison.md) | Why this design over the upstream Elixir/Rust/Z3 engine |
| [`docs/characters/`](docs/characters/README.md) | Per-character specs — **canonical for implemented characters** |
| [`docs/references/abilities.md`](docs/references/abilities.md) | All character powers — 13 implemented, ~18 design intent |
| [`docs/references/saki-characters.md`](docs/references/saki-characters.md) | Franchise lore / full cast reference |
| [`docs/references/reference-riichi-advanced.md`](docs/references/reference-riichi-advanced.md) | Notes on the upstream reference engine (needs `reference/`) |

---

## Known state

An active personal project in a **private repository**. CI runs on every push (`npm ci`,
format check, lint, the full test suite, a CLI smoke check and the link check), and all of
it is reproducible locally with one command (`npm run check`). The engine is a single npm
workspace across all three packages. There is no release process.

Character coverage is the main remaining gap: **13 powers implemented out of ~28
documented**. The structural risks that are still open, and the documentation-rot
register, live in [`docs/repo/known-issues.md`](docs/repo/known-issues.md).
