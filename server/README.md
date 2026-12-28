# saki bridge server

WebSocket bridge that speaks **riichi_mahjong_rs protocol v6**, driving the
**saki** engine + supernatural power framework to serve a 1-human + 3-CPU
Full hanchan mahjong match rendered by the existing WASM web client.

## Quick start

```bash
npm ci             # from the repository root; one workspace install covers engine/server/client
node server/index.js   # http://127.0.0.1:24141  (ws://127.0.0.1:24141/ws)
```

Open `http://127.0.0.1:24141` in a browser → you're seated East (host).
The three CPU seats auto-fill when you press **Start**.

## Architecture

```
Browser (WASM client)  ←→  WebSocket (JSON, protocol v6)  ←→  index.js (hub)
                                                     ↓
                                              room.js (lobby/seats)
                                              ├─ table.js     (hand driver, powers)
                                              ├─ table-powers.js (power hooks/HUD)
                                              ├─ rosters.js   (ROSTERS registry)
                                              ├─ protocol.js  (serde codec)
                                              ├─ yaku-map.js  (JP→Kind yaku names)
                                              └─ engine/      (shared rules + power core)
```

### Files

| File | Purpose |
|------|---------|
| `index.js` | HTTP static server + WebSocket `/ws` hub, Hello/Welcome, room map |
| `room.js` | `Room` (lobby/seats, power assignment, `SetPowers` validation) |
| `table.js` | `Table` (full hand driver, kan/tsumo/ron/call pipelines, scoring, power hooks) |
| `table-calls.js` | Call-window resolution: ron/pon/daiminkan/chi candidates and priority |
| `table-powers.js` | Power activation, tier arming, HUD broadcast |
| `rosters.js` | Power roster registry — owns `ROSTERS` and `loadRoster`, loading each roster from `engine/powers/rosters/` |
| `hook-utils.js` | Defensive character-hook calls (`warnOnce`, `callHook`) |
| `static.js` | Static HTTP handler for `public/` with guarded path resolution |
| `journal.js` | Opt-in on-disk replay journal (`SAKI_JOURNAL_DIR`) |
| `phases.js` | Table async phase names |
| `protocol.js` | Protocol v6 serde: `ServerEvent`/`ClientAction` builders, `parseClientMessage`/`parseAction` |
| `../engine/helpers.js` | Shared pure rules: shanten, hairi, wait tiles, furiten, bot decision, riichi/kan guards, abort conditions, oka/uma |
| `yaku-map.js` | Japanese yaku names → protocol `Kind` enum, dora label mapping, `buildYakuList` |
| `package.json` | Dependencies: `ws`, `riichi` (score lib), `syanten` |
| `public/` | Pre-built `riichi_mahjong_rs` WASM client (copied from build) |

## Game configuration

- **Hanchan**: 8 rounds (East 1–4 + South 1–4)
- **1 human** (host seat 0) + **3 CPU** seats
- **Saki power framework**: each seat can be assigned any of the **fourteen**
  registered Saki-character rosters from a dedicated character screen. It appears
  as part of room creation — after picking a game mode (Create Room →
  モード選択 → 東風), the host assigns one character per seat before the room is
  created — and can be reopened later from the host-only **Characters** button
  in the lobby.
  Tier activation fires on a sealed kan/rinshan draw; passive/field effects
  react to settlement. Activations are broadcast as `PowerActivated` events
  and rendered as a transient banner plus per-seat board badges.

## Character powers

The character screen (host only) assigns one character per seat; `None`
disables powers for that seat. All fourteen rosters live in
`engine/powers/rosters/`:

| Registry key | Roster file | Character | Power type |
|---|---|---|---|
| `saki` | `kiyosumi.js` | Saki Miyanaga | flow |
| `saki-normal` | `saki-normal.js` | Saki Miyanaga ("Ridge Bias / Ridge Resonance") | **normal** |
| `nodoka` | `nodoka.js` | Nodoka Haramura | flow |
| `yuuki` | `yuuki.js` | Yuuki Kataoka | flow |
| `yuuki-normal` | `yuuki-normal.js` | Yuuki Kataoka (First Dealer normal roll) | **normal** |
| `mako` | `mako.js` | Mako Someya | flow |
| `hisa` | `hisa.js` | Hisa Takei | flow |
| `koromo` | `koromo.js` | Koromo Amae | flow |
| `koromo-normal` | `koromo-normal.js` | Koromo Amae (Lunar Clock) | **normal** |
| `yuu` | `achiga.js` | Yuu Matsumi (Achiga) | **normal** |
| `kuro` | `kuro.js` | Kuro Matsumi (Achiga) | **normal** |
| `takami` | `takami.js` | Takami Shibuya (Shiraitodai) | **normal** |
| `myeonghwa` | `myeonghwa.js` | Myeonghwa Choe (Rinkai) | **normal** |
| `suzu` | `suzu.js` | Suzu Ueshige (Himematsu) | **normal** |

Eight are **normal-type** passives: they sit outside the Flow economy (gauge pinned
at 0, no tiers) and the client renders a `PASSIVE` pill instead of a meter. Kuro
also has a one-shot manual activation (`UsePower`) that sends a chosen dora to an
opponent's next draw, and her starting-hand tiles follow the same hypergeometric
`D/R` dora funnel as her live draws while every passive dora stays out of
opponents' hands (3 copies of each active kind and all reds are guaranteed; the
4th dora has a 50% dead-wall loss chance; kan dora adds live-wall copies and
rolls the coin only when all 4 are live; at overflow every Kuro draw is dora from
the pool while opponents keep zero live-dora weight until forced or another power
interacts); normal Yuuki's power stays active while she
remains the first East dealer (dealer repeats included) and opponent calls halve
her draw boost for the rest of the round; Takami harvests her own first discard
each hand into her All-Last starting hand; Myeonghwa opens with guaranteed seat
wind triplets (plus the South round wind in South before hand 17); after 16
physical hands Wind God Ascendant keeps the seat-wind triplet, drops the South
round-wind ability, and weights live wind draws ×3.0; she can sing once per
hanchan (`UsePower`) for a ×2.0 luck boost on improving/winning draws for the
current round; normal Koromo runs a repeating 8-hand
lunar cycle (advancing on every hand including dealer repeats) whose illumination
scales draw weights, high-value dora/yakuhai bias, opponent useless-tile
attraction and clouding by opponent calls (4 calls = 50% floor), with a locked
Haitei anchor guaranteeing a winning final tile below 20 live tiles; Suzu Ueshige
starts dormant with neutral draws and accumulates every opponent-won point
(Ron, Tsumo, each Double Ron winner, Nagashi Mangan) across the match, then
awakens permanently once the total strictly exceeds 30,000 to boost 6–9 tiles
×2.0 (×4.0 when advancing) and add a Junchan/Chanta completion surge (×2.0 at
1-shanten / ×3.0 at tenpai on needed tiles, stacking to ×8.0 / ×12.0 on 7–9).
See `docs/references/abilities.md` and `docs/repo/protocol.md`.

`ROSTERS` lives in `server/rosters.js`, not `room.js`: each roster is registered
through `loadRoster(key, loader)`, which logs a warning naming the key if the module
is missing or does not export a hooks factory. The broken roster is unavailable, so
that seat just gets no power. If a character is missing from the screen, check the
`ROSTERS` registration in `server/rosters.js` first.

The server broadcasts `RoomState.power_seats` so everyone's lobby shows the
selections, and `SetPowers` is how the host updates them. When characters are
chosen before the room exists (via the pre-game screen), the client holds the
assignment until the room is created and sends `SetPowers` right after, so
the wire order stays CreateRoom → SetPowers. Empty seats and CPU-substituted
seats keep the powers assigned to their seat index. The host seat defaults to
Saki to match the server's default room assignment.

Power activations surface to the client as a `PowerActivated` server event
with the owner's wind, power id, tier (1–4, or 0 for passives) and an
event-type tag (e.g. `RINSHAN_RESONANCE_TRIGGER`, `CHILLING_GAZE`,
`QUICK_BITE`). The client localizes the tags and shows a banner.

## Excluded features

Chombo is a penalty, not a refusal: a wait-changing ankan after riichi is allowed,
warned about, charged as a mangan penalty paid by the offender (`chomboHand`), and
the hand replays; kakan while in riichi is refused instead. Not implemented:
pao/sekinin, 3-player, reconnection/resync, and the human kyuushu prompt (human
9-kind hands auto play on; CPU seats declare at the standard rate). All five
abortive draws, nagashi mangan, agari-yame and enchousen (with overtime
ryanhan-shibari) are implemented — see `table.js` (`checkKyuushu`, `checkLapAbort`,
`abortHand`, `checkMatchEnd`). Oka/uma are not applied server-side: `GameOver`
carries raw scores and the client derives final standings with `applyOkaUma`
(mirroring `engine/helpers.js`).

> **Turn clock is advisory.** The acting human gets a `TurnTimer` with a 5 s
> per-turn base (`getTurnClock`) plus a 20 s extra time bank for the entire
> hand/round; the client counts the base down first, then the round bank, and
> tsumogiris when both expire. There is no server-side timeout — a client that ignores the timer
> keeps its turn, so the hook cannot stall or enforce a seat.

> **Reconnection caveat.** The client *attempts* to reconnect every 2 s
> (`web-client/src/net/socket.ts`), but the server has no session resume — a new
> `Hello` mints a fresh anonymous session, so the reconnected client holds a
> stale `GameStore` and every action returns `InvalidAction`. Reload the page.
> Resume is tracked as **KI-26** and deliberately deferred; see
> [`docs/repo/known-issues.md`](../docs/repo/known-issues.md#ki-26).

## Environment variables

Read by `index.js` and `room.js`; see `docs/guides/development.md` §4 for full detail.

| Variable | Default | Effect |
|---|---|---|
| `PORT` | `24141` | HTTP + WebSocket port |
| `HOST` | `127.0.0.1` | Bind address passed to `server.listen`. Loopback by default; set `0.0.0.0` or a specific interface to override it. |
| `SAKI_POWER_SEATS` | `saki,nodoka,koromo,yuuki` | Comma-separated seat indices `0..3` that get `saki`; all others become `none`. Bad values are reported by name, not silently dropped. |
| `BOT_DELAY_MS` | `1000` (`0` if `NODE_ENV=test`) | Minimum CPU think-time |
| `NODE_ENV` | unset | `test` only affects the default bot delay |
| `SAKI_RIICHI_FORCE` | unset | `1` forces bot riichi at a fixed 0.45 probability gate |
| `SAKI_SEED` | unset | Pins the match seed (any integer) so a match is reproducible. Used by the E2E test, which runs a fixed seed by default; override with `BRIDGE_TEST_SEED`. A non-numeric value warns and falls back to a random seed. |
| `SAKI_INVARIANTS` | unset | `1` turns on the tile-conservation assertion (`Table.assertConserved`): the hand driver throws if the 136 tiles stop adding up. Development only — never set it in production. |
| `SAKI_JOURNAL_DIR` | unset | Writes one replay journal per match to this directory (`match-<seed>.json`). Same-seed collisions get a numeric suffix (`match-<seed>-2.json`, `match-<seed>-3.json`, …) instead of overwriting. Verify with `npm run verify:journal -- <file>`. Off by default. |

## Human disconnect

If the human WebSocket drops mid-game, the seat is auto-substituted with a CPU
that finishes the remaining hands.

## Clients

Two clients can talk to this server:

- **`web-client/`** — the active TypeScript/Vite/lit-html client. Use this one for
  development (`npm run dev` on :3000, proxying `/ws` here).
- **`server/public/`** — a **vendored, prebuilt WASM client** from upstream
  `riichi_mahjong_rs`, served at `/`. Nothing in this repo builds it; the upstream
  snapshot and its evidence are recorded in `docs/repo/provenance.md`. Treat the
  binary as an opaque artifact.

## Testing

```bash
npm run test:server             # from the repository root: npm test --workspace server
# or, from server/:
npm test                        # node --test test/*.test.js
```

17 test files, 216 tests at the time of writing. `bridge.test.js` spawns a headless
server, connects a mock protocol v6 client, and drives complete matches through
`GameOver` (handshake/VersionMismatch, red-dora tile codec, turn clock, score
conservation). The remaining suites cover abortive draws (`aborts.test.js`), settlement,
validation/turn-clock rules, the call window, action-event ordering, static HTTP, the yaku
map, journals, the scripted headless table, room leave, power wiring, and the
character rosters (Kuro, Yuuki-normal, Takami, Koromo-normal, Myeonghwa, Suzu).
