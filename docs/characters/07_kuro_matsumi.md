# 07 — Kuro Matsumi (Achiga Girls Academy)

## 1. Character Metadata & Core Archetype

- **Character:** Kuro Matsumi (Achiga Girls Academy, vanguard; Yuu's sister)
- **Roster module:** `engine/powers/rosters/kuro.js` (`createKuroHooks`)
- **Registry key:** `kuro`
- **Power type:** `normal` — always-on passive outside the Flow economy (gauge pinned at 0, no tiers, no arming).
- **Archetype:** Field Enforcer + Slot Reserver — **Dragon Road (Dora Siphon)**.
- **Primitives:** opponent dora suppression via `applyFieldAura`; hypergeometric self-draw funnel via `onForceDraw` / `computeDoraFence` / `computeDoraDrawChance` (opening hand and live draws both use `P = min(1, D/R)`); discard punishment via `onDiscard`; one-shot targeted send via `tryActivate` + `pendingDraw`.

## 2. Flow Gauge Economy

Kuro is normal-type. `FlowManager` pins her gauge at `0`; every Flow mutation is a no-op. She has no Flow costs, tiers or overdrive.

## 3. Thematic Passive — Dragon Road (Dora Siphon)

- **Dora definition:** every physical tile in the live pool that is either an active dora (the next tile of any revealed dora indicator, including kan dora) or a red five (`0m`/`0p`/`0s`).
- **Opening-hand funnel:** in `onWallSetup`, after the 14-tile wanpai and opening dora indicator exist, Kuro records `state.dealAvoidDora = { kinds: [opening dora kind], red: true }`, `state.dealDoraFunnel = { seat }`, and places `identity` shape markers on every seat. After any other power's Phase 0 shaping, `core.dealHands` replaces opening dora/red tiles in the other three seats' 13-tile hands with non-dora tiles sampled from the live pool (`avoidDoraTilesInHand`), then treats each of Kuro's 13 starting tiles as a draw from the wall (`funnelDoraIntoHand`): with `D` live dora and `R` draw slots left — current tile + remaining opening tiles + her future live draws from `drawsFromFreshWall` — the tile is dora with probability `min(1, D / R)` (hypergeometric marginal). Weights are `wd = (N - D) / (R - D)` on dora copies and `1` on non-dora copies, so total dora mass is exactly `D / R`; `D >= R` forces a dora. The identity markers make `Table` journal each final opening hand as a `shape` action so replay verifies it. The restriction only exists while Dragon Road is active (a Kuro disabled from a prior hand does not alter later deals).
- **Dora quota (opening: 3 guaranteed + 50% fourth):** for the opening dora kind, 3 physical copies are always eligible dora to Kuro; the 4th copy has a **50% chance to be lost in the dead wall** instead of being drawn to her. All 3 red fives are always guaranteed and are never lost. If a five-suit kind is active, its red copy is one of the guaranteed copies, so all four copies of that kind are eligible. The decision is stored in `state.kuroDoraPlan.kinds[kind]`. During `onWallSetup`, any red five in the opening indicator/ura slots is swapped for its normal-five twin (same norm -> same dora cycle), dead-wall copies of the opening kind/reds move to the live pool, and the lost 4th (if any) is parked in a safe unrevealed dead-wall slot. (New kan dora kinds use the lighter live-wall-only rule below.)
- **Kan dora (prepared after the flip):** `state.doraIndicators` is re-read on every draw. When a kan has flipped its indicator, `enforceDoraOwnership` allocates the new kind once: it counts the copies still live in the wall (`countLiveNormInPool`). Those live copies are simply added to Kuro's guaranteed draw pool. The 50% dead-wall loss coin is rolled **only if all 4 copies of the new kind are live in the wall** — on a lost roll one live copy is moved to a safe unrevealed dead-wall slot (3 live guaranteed); otherwise nothing is moved. If fewer than 4 copies are live in the wall, there is no coin, no relocation, and the dead wall is left untouched; copies already in opponent hands/melds/discards stay where they are. `prepareKanDora` is a no-op before the flip.
- **Opponent lockout & allowed exceptions:** `applyFieldAura` sets every opponent's weight for every live dora/red code to `0`. Opponents therefore never draw dora/red from the live pool **except** when nothing but dora remain (the engine's all-zero fallback forces a draw) or when another power forces/interacts with the draw. `pendingDraw`/`planDraws`/`haiteiAnchor` reservations are left alone; non-live dora copies are not relocated. Kuro's own explicit Dora Send activation remains an intentional exception.
- **Dora fence:** before any draw, `computeDoraFence(state, seat)` counts the free live dora/red copies (`freeDoraCounts`) and Kuro's remaining live draws in turn order (`remainingDrawsForSeat`, using `state.lastDrawSeat` recorded by `core.executeDrawStep`). The fence reserves `min(liveDora, drawsLeft)` copies for Kuro. `computeDoraDrawChance(state, seat)` exposes the rate `P = min(1, capacity / drawsLeft)`.
- **Funneling (hypergeometric draw rate):** on each of Kuro's live draws `onForceDraw` rolls against `P = min(1, D / R)` from the pool RNG (`state.pool.rng`). A success returns one fenced copy chosen uniformly among fenced copies (`pickFencedDora`), and `core.executeDrawStep` decrements it through the pool (tile conservation stays exact). A failure marks the draw non-dora (`onPowerDraw` returns `0` for dora/red on that draw) so the weighted sample takes a non-dora. When `D >= R` the rate is `1` — every remaining draw is forced to be dora, so she still receives all eligible copies by her last draw slot. More remaining draws lowers the chance; more dora raises it. Outside the suppression flag, `onPowerDraw` returns `DORA_FUNNEL_WEIGHT = 1000.0` for dora/red as a snapshot weight fallback; `onPostDraw` clears the flag.
- **Overflow:** overflow means Kuro's remaining draws are fewer than the live dora left, after a new kan adds a kan-dora kind. No special handling or artificial dead-wall change is needed: the normal funnel has `capacity == drawsLeft`, so every remaining Kuro draw is a dora taken from the live pool, while opponents keep `0` draw weight for all live dora/red. If the wall runs down to nothing but dora, opponents' all-zero fallback forces draws of them (the only non-power way an opponent can draw dora). `sealPoolOverflowDora` is a no-op kept for API compatibility.
- **Rinshan protection:** before an opponent draws a kan replacement, `prepareRinshanDraw` checks the upcoming rinshan dead-wall slot; if it holds a locked/lost dora/red it is swapped with a safe dead-wall slot (kept in the dead wall) or a non-dora live tile (`swap`). Kuro's own rinshan draw may still take a dead-wall dora.
- **Cross-power interaction:** other powers' forced draws/reservations bypass Kuro's weighted lockout by design and are not scrubbed. For example, against **Koromo T4**, if her `haiteiAnchor` winning wait is an active dora, ordinary draws before the final tile still see Kuro's zero dora weight; on the final live tile `takeHaiteiAnchor` runs before `onForceDraw`/field weights, so Koromo receives the anchored dora as Haitei. If another seat (including Kuro) draws that last tile instead, the anchor is cleared; Kuro's forced funnel can take the dora, or the all-zero fallback forces a draw when only dora remain. Pinned in `crossCharacter.test.js` A8/A9.
- **Dora Repulsion:** discarding any dora or red tile (including a riichi declaration discard, and regardless of riichi) sets the persistent `kuroDisabled` flag. Dragon Road — passive and activation — is disabled for the rest of the match. The flag lives in `persistentPowerState`, so later hands stay disabled too.

## 4. Active Skills

There are no Flow tiers. Kuro has one **single activation per match** (`kuroSendUsed` in the persistent state), usable at any point in a hand:

- **Dora Send (`tryActivate(state, { tile, target })`):** chooses a live dora/red tile and an opposing seat (defaults to the next seat). The chosen tile is reserved into `state.pendingDraw[target]` as `{ tile, source: 'kuro-send' }`, so it becomes that opponent's next live draw through the engine's existing pending-draw path. A plain-five request resolves to its live red copy when that suit is the active dora kind.
- **Validation:** rejects when disabled (`disabled`), already used (`already-used`), the target is Kuro or out of range (`invalid-target`), the target already has a pending/planned draw (`target-reserved`), or no live unreserved copy of the requested dora exists (`no-such-dora`). Failed attempts do not consume the one shot.
- **Server/UI:** the activation is sent as the top-level `UsePower` client message (`{ UsePower: { tile, target } }`), routed to `Table.usePower` → `table-powers.activatePower` → the hook; success broadcasts `PowerActivated` with event type `DORA_SEND`, and the HUD exposes `activation_available`. The client shows a dora/target selector on Kuro's own passive badge.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Kuro Matsumi', school: 'Achiga', passiveName: 'Dragon Road (Dora Siphon)', tiers: {} }` |
| `onWallSetup(ctx)` | active power only: allocates the opening dora quota (3 eligible copies + 50% lost 4th) and releases red fives into the pool; records `state.dealAvoidDora`/`dealDoraFunnel` and installs `identity` shape markers |
| `onPowerDraw(tile, state)` | `1000.0` for active dora/red, `1.0` otherwise; `0` for dora/red on a draw whose `D/R` roll failed; `1.0` while disabled |
| `onForceDraw(state)` | rolls `P = min(1, D / R)`; on success returns one fenced live dora/red tile (uniform among fenced copies), on failure suppresses dora for this draw; `1` rate (`D >= R`, including overflow) forces a dora from the pool every remaining draw; null when disabled or none |
| `onPostDraw()` | clears the per-draw dora-suppression flag |
| `applyFieldAura(drawSeat, weights, state)` | zeroes every live dora/red weight for opponents; leaves Kuro and other powers' forced draws alone |
| `enforceDoraOwnership(state)` | prepares any newly revealed kan dora kind after the flip: adds live-wall copies to Kuro's guaranteed pool; rolls the 50% loss coin only when all 4 copies are live in the wall |
| `prepareKanDora(nextKanIndex, state)` | compatibility no-op; kan dora allocation happens after the indicator flips |
| `prepareRinshanDraw(drawSeat, slotIdx, state)` | keeps an opponent's upcoming rinshan dead-wall slot non-dora (safe dead-wall swap, pool `swap` fallback) |
| `onDiscard(discard, state)` | disables the power permanently when the discard is dora/red |
| `tryActivate(state, opts)` | one-shot targeted dora send into `state.pendingDraw` |
| `canActivate(state)` | true while not disabled and the send has not been used |
| `getStatus(state)` / `getHudAdvice(state)` | badge status (`Send ready`/`Send used`, overflow count, disabled text) and advice |

`core.executeDrawStep` also records `state.lastDrawSeat` for the remaining-draw budget, and `core.createMatchState` initialises it to `null`. `core.dealHands` applies `state.dealAvoidDora` after every Phase 0 shaping hook: opponents go through `avoidDoraTilesInHand`, and the funnel seat (`state.dealDoraFunnel`) goes through `funnelDoraIntoHand` using `drawsFromFreshWall` and `doraFunnelDrawWeights`. `core.createMatchState` has no avoid/funnel flag by default (both are `undefined` until Kuro's `onWallSetup`). `PowerDispatcher` exposes `enforceDoraOwnership(state)`, `prepareKanDora(nextKanIndex, state)` and `prepareRinshanDraw(drawSeat, slotIdx, state)`; `Table` calls the latter two in `doOwnKan` before the kan indicator flip and the rinshan slot read, and calls enforcement after `revealKanDora`. Pre-deal wanpai swaps are journaled as `dealSwap` and replayed before the generic deal; Phase 0 `shape` actions replay atomically (`swap`/`doraSwap` actions remain supported for in-hand swaps).

## 6. Client-Server Protocol & HUD Events

- `UsePower` client message: `{ tile: string | ProtocolTile, target: number }` (protocol parses protocol tiles to saki codes).
- `SuperpowerIndicator` for Kuro: `type: 'normal'`, `gauge: null`, `available_tiers: []`, `status`, and `activation_available` when the hook exposes `canActivate`.
- `PowerActivated` on a successful send: `power: 'kuro'`, `tier: 0`, `event_type: 'DORA_SEND'`.
- Forbidden/ignored attempts return `Error { code: 'InvalidAction', message: <reason> }`.

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/kuro.test.js`, `server/test/kuro.test.js`, and client tests:

1. Dora/red detection tracks initial dora, red fives and newly pushed kan-dora indicators.
2. Normal-type flow stays pinned at 0.
3. A fresh deal funnels all eligible live dora/red to Kuro; opponents draw none; weights for opponents are zero; Kuro ends with 3 or 4 copies of the active kind (depending on the lost coin) and all 3 red fives.
4. Opponents' starting hands avoid the opening dora kind and red fives across seeds, while Kuro's 13 starting tiles follow the `D/R` funnel, with exact tile conservation; pre-deal wanpai swaps (`dealSwap`), identity shape markers and atomic Phase 0 shapes replay through `replay.verifyJournal`.
5. `computeDoraDrawChance` is `min(1, D/R)`: more draws left lowers it, more dora raises it, `D >= R` gives a forced rate of `1`; live draws hit the `D/R` rate over many seeds and become forced once `D` reaches `R`.
6. A disabled Kuro does not alter the next hand's opening deal.
7. Kan dora allocation happens only after the indicator flips: all-4-live triggers the 50% coin (0.25 loses one to the dead wall, 0.75 keeps all four); fewer than 4 live copies triggers no coin, no dead-wall change, and guarantees exactly the live copies.
8. Overflow fixture: 5 live dora against 3 remaining draws needs no dead-wall change; Kuro draws a dora from the pool on every remaining draw, opponents keep zero dora weight and only draw dora when nothing but doras remain.
9. Other powers can still force dora draws or hold non-live copies: `pendingDraw`/`planDraws`/`haiteiAnchor` reservations and opponent-held copies are not scrubbed or relocated.
10. `prepareRinshanDraw` moves a dead-wall dora out of an opponent's rinshan slot while allowing Kuro her own dead-wall dora; the dispatcher forwards the ownership hooks.
11. Discarding a normal tile does nothing; discarding a dora or red tile disables Dragon Road, persists across hands, and removes both fence and activation.
12. Activation reserves the chosen tile for the target's next draw, works through `Table.drawTurn`/headless table, and rejects a second use, invalid targets, unavailable tiles and reserved targets.
13. Plain `5m` resolves to a live red `0m` when 5m is the dora kind.
14. Protocol parsing of `UsePower` and client badge controls for Kuro's one-shot send.
