# Development guide

Everything needed to set up, run, test, and debug Saki locally.

---

## 1. Prerequisites

| Requirement | Version | Why |
| --- | --- | --- |
| Node.js | **22+** (developed on 22.18.0) | Native test runner (`node --test`), `node:http`, ES2022 |
| npm | 10+ | ships with Node 22 |
| A browser | any modern | the web client |
| Git LFS | 3+ (only to edit the vendored binaries) | `server/public/*.wasm` and `web-client/public/images/*.png` are LFS-tracked going forward — see [`provenance.md`](../repo/provenance.md) §5 |

There is no Python, Rust, Go, Make, or Docker toolchain involved — the WASM client in
`server/public/` is a **prebuilt vendored artifact**, nothing in this repo compiles it.

Check your version:

```bash
node --version   # must be >= 22
```

---

## 2. Install

The repo is a single **npm workspace** rooted at `package.json`. One install covers all
three packages and produces one hoisted `node_modules` at the root:

```bash
npm ci
```

Use `npm ci` (not `npm install`) for reproducibility — the root lockfile pins
`riichi@1.2.0` and `syanten@1.6.0`, and `engine/tests/rules.test.js` asserts scoring
behaviour against those exact versions. `npm install` can silently float them and break
scoring tests.

If you only want the offline engine: `npm ci && npm run test:engine`.

### Running things

| Command | What it does |
|---|---|
| `npm test` | everything CI runs: engine + server + dev scripts + client build |
| `npm run test:engine` | 37 files, 581 engine unit tests + the 48-check rule selftest |
| `npm run test:server` | 17 files, 216 server tests: protocol codec, handshake, full bridge matches, static HTTP handler, yaku translation, settlement, validation, call-window, action-event ordering, journal, power hook wiring, character rosters |
| `npm run test:scripts` | 19 tests: 16 for `check-links.mjs` (links, heading/explicit anchors, duplicates) and 3 for `verify-journal.mjs` |
| `npm run test:client` | 12 files, 306 client tests (Vitest + jsdom) + `tsc` type-check + production build |
| `npm run links` | verify every relative markdown link resolves |
| `npm run smoke` | one short deterministic hand; proves the CLI arg parser works |
| `npm run check` | `format:check` + `lint` + `test` + `links` |

You can still run a single package directly:

```bash
npm test --workspace engine
npm test --workspace server
npm run build --workspace web-client
```

`server/` declares `riichi` and `syanten` as its own dependencies even though it
`require()`s engine files by relative path (`require('../engine/tiles')`). Under
workspaces that is harmless — identical pins hoist to a single copy at the root, so
there is exactly one `riichi@1.2.0` and one `syanten@1.6.0` on disk. If you bump one,
bump both, or npm will install two copies and the server will score against a different
library than the engine tests assert against.

---

## 3. Running

### 3.1 Full stack (recommended)

```bash
./run_server.sh     # macOS / Linux / WSL — starts both, Ctrl+C stops both
run_server.bat      # Windows — opens two cmd windows
```

Then open **<http://localhost:3000>**.

Neither script is documented anywhere else, and both assume dependencies are already
installed.

### 3.2 By hand

```bash
# terminal 1 — bridge server
node server/index.js

# terminal 2 — client dev server
cd web-client && npm run dev
```

| Surface | URL |
| --- | --- |
| Web client (Vite dev) | <http://localhost:3000> |
| Bridge HTTP | <http://127.0.0.1:24141> |
| Bridge WebSocket | `ws://127.0.0.1:24141/ws` |
| Vendored WASM client | <http://127.0.0.1:24141/> (see caveat below) |

`web-client/vite.config.ts` proxies `/ws` to `ws://127.0.0.1:<bridge port>` — it reads
`PORT`, then `SAKI_BRIDGE_PORT`, then defaults to `24141` — so from the browser you only
ever talk to port 3000.

> **Two clients, one server.** `server/public/` holds a prebuilt upstream WASM client
> that the bridge serves at `/`. It is a different UI from `web-client/` and is not
> built by anything here. `web-client/README.md` documents only the Vite client; if
> you're developing, use that one.

### 3.3 Running the engine

Run from the **repo root**:

```bash
node engine/game.js        # 4 CPU bots, full hanchan (8 rounds), no powers
```

| Flag | Default | Meaning |
| --- | --- | --- |
| `--powers a,b,c,d` | `none,none,none,none` | Per-seat power keys (see caveat) |
| `--human -1\|0..3` | `-1` | `-1` = all bots; `0..3` = human at that seat |
| `--seed N` | random | Seeded mulberry32 RNG threaded through the match (wall, powers, bots) |
| `--kyoku N` | `8` | `4` = tonpuusen, `8` = full hanchan |
| `--selftest=1` | off | Run 48 deterministic rule checks and exit |
| `--closed-only=1` | off | Demo: bots never pon/chi |
| `--riichi-always=1` | off | Demo: bots riichi whenever able (surfaces ippatsu/ura/furiten fast) |
| `--demo-abort=NAME` | off | Demo: fire one abortive-draw **settlement** on demand, after the next clean discard |
| `--force-abort=NAME` | off | Force one abortive draw's **detection** to report true: `suufon-renda`, `suukaikan`, `suucha-riichi`, `triple-ron` |

`--demo-abort` and `--force-abort` are not interchangeable. `--demo-abort` injects the
abort *after* the detection sites, so it exercises the shared settlement and nothing
else. `--force-abort` forces the detection predicate while leaving every guard before it
real, so the accumulator feeding the site, the flag it sets and the settlement all run
for real. Four of the five abortive draws are too rare for bot-vs-bot play to produce
naturally — a 600-seed sweep produced none of them — so without this their wiring was
unit-tested only as a pure predicate and never observed to fire from `main()`. See
KI-22.

Both `--flag value` and `--flag=value` work, including negative values
(`--human -1`). **This was broken until recently**: the parser accepted only the `=`
form, so `--kyoku 4` set the flag to boolean `true`, `parseInt(true)` was `NaN`, and
`for (kyoku = 0; kyoku < NaN; …)` never ran — the game printed a normal-looking
match result having played **zero hands**. `npm run smoke` in CI now guards this, and
`engine/tests/offline-rules.test.js` pins both forms.

The same parser treats a bare flag as boolean `true` (`--selftest` relies on it), so
every flag that *takes a value* has to cope with `true` itself. That was unguarded, and
each failed differently: `--powers` threw a raw `TypeError` from `true.split(',')`,
`--seed` seeded the RNG from `NaN`, and `--human` compared `seat === NaN` so it quietly
played an all-bot match. All four value-taking flags are now refused with a usage hint
when given bare, and `--human` / `--seed` gained the range checks they never had. See
[`known-issues.md`](../repo/known-issues.md#ki-17).

An unrecognised `--powers` key is a **hard error** naming the valid keys, rather
than silently degrading to `none`.

Accepted `--powers` keys: `none`, `saki`, `kuro`, `koromo`, `yuuki`, `hisa`.

> **Caveat — `--powers` in `game.js` is NOT the roster framework.** `game.js` has its
> own inline `powerDraw()` with simplified per-key behaviour against a pre-shuffled
> wall. The full `engine/powers/rosters/*` framework (Flow gauge, tiers,
> `PowerDispatcher`, `DynamicPool`) is exercised only via `engine/core.js` — i.e. the
> **server path** and the engine unit tests, not `game.js`. To try the real powers, run
> the bridge server and play through the web client. See
> [`known-issues.md`](../repo/known-issues.md#ki-05).
>
> `toki` and `teru` used to be accepted here but had no `powerDraw` branch, so they
> silently behaved like `none`. They were display-layer gimmicks in the old `cli.js`
> and are now removed from the valid-key list entirely.

```bash
# faster demo loops
npm run smoke --silent                       # or: node engine/game.js --seed 42 --kyoku 1
node engine/game.js --kyoku 4 --seed 42 --riichi-always=1

# score a single hand
node engine/cli.js eval "112233456789m11s"
```

### 3.4 Building the client

```bash
npm run build --workspace web-client   # tsc --noEmit, then vite build -> dist/
npm run preview --workspace web-client # serve the built dist/
```

`dist/` is gitignored. The build also copies a **23 MB** character-card sprite
(`web-client/public/images/sakicardsv13.png`) into `dist/images/`, so a production
deploy is ~280 kB of JS + 46 kB of CSS **plus 23 MB of art**.

---

## 4. Environment variables

Read by the server (`server/index.js`, `server/room.js`, `server/table.js`). Mirrored in the
[`server/README.md`](../../server/README.md#environment-variables) table.

| Variable | Default | Effect |
| --- | --- | --- |
| `PORT` | `24141` | Bridge HTTP + WebSocket port |
| `HOST` | `127.0.0.1` | Bind address for the HTTP + WebSocket server (`server.listen(PORT, HOST)`). Loopback by default; set `0.0.0.0` or a specific interface to override it and expose the bridge on the network. |
| `SAKI_POWER_SEATS` | `saki,nodoka,koromo,yuuki` | Comma-separated **seat indices** `0..3` that receive the `saki` power; all other seats become `none` (it is not a list of power keys). Each entry is `parseInt`ed; an unparseable or out-of-range entry is ignored and named with its reason in a `[config] SAKI_POWER_SEATS: ignoring …` warning. An unset or empty value keeps the four-seat default. |
| `BOT_DELAY_MS` | `1000`, or `0` when `NODE_ENV=test` | Minimum CPU think-time. Set `0` to make games instant. |
| `NODE_ENV` | unset | `test` only affects the default bot delay |
| `SAKI_RIICHI_FORCE` | unset | `1` forces bots to riichi at a `0.45` probability gate instead of normal evaluation |
| `SAKI_SEED` | unset | Pins the match seed (any integer) so a match is reproducible; a non-numeric value warns and falls back to random |
| `SAKI_INVARIANTS` | unset | `1` turns on the tile-conservation assertion (`Table.assertConserved`): the hand driver throws if the 136 tiles stop adding up. Development only — never set it in production |
| `SAKI_JOURNAL_DIR` | unset | Writes one replay journal per match to this directory (`match-<seed>.json`). If that name already exists (e.g. two matches share a pinned seed), later journals use `match-<seed>-2.json`, `match-<seed>-3.json`, … instead of overwriting. Verify with `npm run verify:journal -- <file>`. Off by default; no file I/O otherwise |

Example — instant CPU games with no powers:

```bash
BOT_DELAY_MS=0 SAKI_POWER_SEATS=0,1,2,3 node server/index.js
```

Journal every match into `./journals/`, then replay one to prove it was legal:

```bash
SAKI_JOURNAL_DIR=./journals node server/index.js
npm run verify:journal -- journals/match-12345.json
# OK journals/match-12345.json: 214 draws, 233 discards, 19 calls
```

---

## 5. Testing

CI runs on every push and PR (`.github/workflows/ci.yml`). The engine, server and
dev-script suites use Node's built-in runner (`node:test` + `node:assert/strict`); the
web client uses **Vitest + jsdom** (`npm run test:client`, 12 test files). No Jest or
Mocha.

```bash
npm test              # everything CI runs
npm run test:engine   # 581 unit tests (37 files) + 48 selftest checks
npm run test:server   # 216 server tests (17 files)
npm run test:scripts  # 19 dev-script tests (16 check-links + 3 verify-journal)
npm run test:client   # 306 client tests (12 files) + tsc + production build
npm run links         # markdown link + anchor check
npm run smoke         # one short deterministic hand
npm run verify:journal -- <file>  # replay a recorded match journal
npm run check         # format:check + lint + test + links
```

Per package: `npm test --workspace engine`, `npm test --workspace server`,
`npm test --workspace web-client` (Vitest), `npm run build --workspace web-client`.

Raw invocations, if you need them: `node --test tests/*.test.js` (engine),
`node --test test/*.test.js` (server), `node game.js --selftest=1` (rule checks).

> Use the **glob form**. `node --test tests/` (bare directory) is rejected by Node 22
> with `Cannot find module '.../tests'`; the `npm test` scripts use `tests/*.test.js`.
> `cmd.exe` passes the pattern through literally for Node to expand, so the glob works
> identically on Windows, macOS, and Linux.

### What each layer covers

| Layer | Command | Scope |
| --- | --- | --- |
| Engine unit tests | `npm run test:engine` | 37 files, 581 tests. Per-character rosters, `dynamicPool`, `trajectoryPlanner`, `flowManager`, `nodokaEval`, `core` phases, scoring/tiles/rng, **`scoring-corpus`** (a table-driven yaku/fu corpus: one fixture per standard yaku plus the 20/30/40/50/60-fu boundaries), `invariants`, `replay`, plus `crossCharacter` (multi-seat power interaction), `edge` (bug-hunting), and **`offline-rules`** (the `game.js`-only layer: CLI arg parsing plus its bare-flag guards, `buildWall`, `countVisible`, `powerDraw`, bot decision injection). **`main-orchestration`** characterises `main()` itself — the match setup, the CLI adapter over the shared turn driver, and the output shape that had no direct coverage: per-hand terminal shape, conservation including the table carry, abort-settlement rules, exhaustive-draw exchange, dealer continuation, and final standings. **`turn-core`** pins the shared single-turn decisions (turn start and tenhou window, discard/first-lap/ippatsu bookkeeping, own-kan availability, call candidates, call priority). **`hand-driver`** pins the shared hand-level turn order and per-turn skeleton (`playHand` / `playTurn`). **`rules-config-parity`** asserts `rules-config.js` is imported *and referenced* — it was dead documentation for its whole life — and fails if either front-end reintroduces a literal copy of the start score, riichi stake, honba math or noten schedule. |
| Engine rule selftest | `node engine/game.js --selftest=1` | 48 in-engine checks covering yaku, fu, dora, aborts, kuikae, oka/uma, invariants. |
| Server E2E | `npm run test:server` | Seventeen files, 216 tests; character suites cover Kuro, Yuuki-normal, Takami, Koromo-normal and Myeonghwa. `bridge.test.js` spawns the real server, connects a mock protocol-v6 client over `ws`, and plays full matches to `GameOver`; also covers the handshake (including `VersionMismatch` rejection), the red-dora tile codec, the one-based round number, the turn clock, and **score conservation** on every `RoundWon` snapshot and the final total. `yaku-map.test.js` covers the riichi-lib → protocol `Kind` translation, cross-checked against the enums recovered from the vendored WASM client. `settlement.test.js` drives `finishHand` headlessly and deterministically over exhaustive draws (0/2/3/4 tenpai), tsumo, single and double ron, and match teardown — the layer where riichi sticks were being lost. `validation.test.js` pins `classifyHumanKan`, `validateAct`, `botDecision`, `doOwnKan`, `turnClockFor` and the chained-kan/ankan-chankan paths: ankan/kakan detection, both riichi-kan rules, every action rejection path, and the kan choke point that refuses kakan from a riichi hand. `call-window.test.js` scripts out-of-order human responses to pin pon/ron priority and riichi-stick collection to turn order rather than arrival order. `action-events.test.js` pins the wire contract of every call and kan (`PlayerCalled` → `HandUpdated` → `TileDrawn`, exact hand/meld contents, the removed river tile, and the pre-draw hand snapshot) — the sequence whose missing `HandUpdated` left kan tiles on the client. `aborts.test.js` covers the abortive draws. `power-wiring.test.js` proves the Table actually calls the roster hooks and applies their settlement effects, including Hisa's phantom threat/trap/clock, Yuuki's dora alignment and T4 script, and Koromo's hard Haitei anchor. `headless-harness.test.js` drives the reusable scripted Table in `test/helpers/headless-table.js`: scripted discards, riichi, ron claims and a Hisa trap interaction run through the real turn loop with conservation asserted. `journal.test.js` rounds-trips the replay journal, including a kan power's wanpai swap, Yuuki's dora-indicator swap and Phase 0 hand shaping. |
| Client | `npm run test:client` | 12 files, 306 Vitest tests under jsdom: `tile-utils` (wire index ↔ face, sorting, kuikae, dora cycle, shanten), `svg-tiles` (markup, state classes, sprite injection), `store` (RoomState, GameStarted, errors, reconnect, GameOver, calls, the turn clock, powers-guide state) and `interactions` (replayed ankan/kakan/daiminkan/pon/chi sequences: authoritative `HandUpdated`, riichi after a kan, meld upgrades and hand/meld conservation), the render layer (`melds`, `discards`, `hand`, `action-bar`, `center-info`, `game-log`, `power-badge`, `saki-card`, `powers-guide`) and `socket` (connect, dispatch, send, reconnect). Then `tsc` with `strict: true` and a production build. `round-modal.ts` has a focused agari-hand test; `board.ts` remains untested and `lobby-view.ts` has front-page guide-link coverage — see [`known-issues.md`](../repo/known-issues.md#ki-23). |
| Dev scripts | `npm run test:scripts` | 19 tests (16 + 3). `scripts/check-links.test.mjs` drives the exported `checkLinks` against fixture trees: dead vs live file links, GitHub-style heading slugs and duplicate-heading suffixes, explicit `id` anchors (including non-`<a>` tags), dead cross-file and intra-file `#fragment` links, URL-encoded fragments, code masking (fenced blocks, inline code and HTML comments are not read as anchors), duplicate explicit anchors within one file, duplicate titles, parent-relative resolution, the skip list and ignored external schemes; then it runs the checker against this repository for real. `scripts/verify-journal.test.mjs` pins the journal CLI's exit codes and output. |
| Markdown links | `npm run links` | `scripts/check-links.mjs`: every relative link in every `.md` resolves, every local `#fragment` matches a heading slug or explicit `id`, and duplicate explicit anchors fail the check. |
| CLI smoke | `npm run smoke` | Plays one hand and greps for a discard, catching the arg-parser class of bug where the engine silently completes zero hands. |

### Test helpers

- `engine/tests/helpers/sim.js` is **not** a test — it's a mini table simulator
  (`createTable`, `scriptHand`, `runTurn`, `runRounds`, `sumTiles`) that isolates a
  `PowerDispatcher` per table. Use it to script hands without a full match.
- `node engine/game.js --seed N` is the fastest way to reproduce a specific wall; it is
  deterministic and byte-stable.

### Coverage boundary

`engine/helpers.js` holds the rule functions shared by `game.js` and the bridge
(`getWaits`, `tryRon`, `botDiscard`, `isNagashi`, `applyOkaUma`, abort conditions, …)
and is covered by `rules.test.js`. `game.js` imports all of them rather than keeping
copies, so the only remaining duplication is logic that lives *inside* `game.js`'s
`main()` as closures — `declareRiichi`, `collectRon`, call-window arbitration, nagashi
payout distribution and chombo settlement. That is now covered by
`main-orchestration.test.js`, which is *characterisation*: it pins current behaviour so a
consolidation has something to fail against, but it will not tell you the current
behaviour is right. `rules-config-parity.test.js` separately keeps the two front-ends
honest about their shared numeric constants.

Closing the duplication itself would mean extracting a rule layer shared with
`server/table.js`; see [`known-issues.md`](../repo/known-issues.md#ki-04).

---

## 6. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Cannot find module '.../tests'` from `npm test` | Bare directory arg to `node --test` on Node 22 | **Fixed** — the scripts use `tests/*.test.js`. If you hit this you're on a stale checkout |
| Engine "finishes" instantly with all scores tied | Arg-parser regression: `--kyoku 4` parsed as `NaN`, so the match loop ran zero hands | **Fixed** — both `--flag value` and `--flag=value` parse. Run `npm run smoke` to check |
| `Cannot find module 'riichi'` or `'syanten'` | Dependencies not installed | Run `npm ci` **once at the repo root** (it's a workspace) |
| WebSocket never connects in the browser | Bridge not running, or the bridge port does not match the Vite proxy target | Confirm `node server/index.js`; `vite.config.ts` reads `PORT` / `SAKI_BRIDGE_PORT` automatically (default `24141`) — set the same value for the dev server and the bridge |
| `EADDRINUSE` on 24141 | Another process holds the port | Stop the other process, or start the bridge with `PORT=3001` and the dev server with `SAKI_BRIDGE_PORT=3001` |
| Client loads but shows an empty table | Stale `GameStore` after a bridge restart — there is **no session resume** (KI-26, deferred) | Reload the page; create a new room |
| Game feels sluggish, bots hesitate ~1 s each turn | Default `BOT_DELAY_MS=1000` | `BOT_DELAY_MS=0` |
| Scoring tests fail after a dependency change | `riichi`/`syanten` floated past the pinned versions | Re-run `npm ci` once at the repository root |
| `--powers toki` / `--powers teru` errors out | Those placeholder keys were removed; they had no `powerDraw` branch and silently behaved like `none` | Use one of `saki` / `kuro` / `koromo` / `yuuki` / `hisa` (or `none`), or play through the server for the real roster framework |
| Vite reports `Failed to resolve import` for an SVG asset | Assets use Vite's `?raw` suffix | Import as `import x from './a.svg?raw'`; types live in `web-client/src/vite-env.d.ts` |
| Engine tests pass but a server game misbehaves | Two front-ends share the rule layer, but differ in the wall model and power rig: `game.js` uses inline `powerDraw()` over a pre-shuffled wall, while the server uses `DynamicPool` + `PowerDispatcher` | Test against the path you'll actually ship — see the rules table in the root README |

---

## 7. Where to look in the code

| Question | File |
| --- | --- |
| How does a hand actually play out? | `engine/core.js` (header documents the canonical 4-phase draw step) |
| How does a networked hand play out? | `server/table.js` — `Table`, the hand driver and adapter (`server/room.js` owns the lobby and seats; `server/table-calls.js` owns the call window) |
| How do character powers hook in? | `engine/powers/index.js` — `PowerDispatcher`, and each `engine/powers/rosters/*.js` |
| How is the wall sampled? | `engine/powers/dynamicPool.js` |
| What is the wire format? | `server/protocol.js` (encode/decode) + `web-client/src/net/protocol-types.ts` (types) |
| What does the client hold in memory? | `web-client/src/state/store.ts` |
| How do I add a character? | [`conventions.md`](conventions.md#7-adding-a-character) |

