# 14 — Suzu Ueshige (Himematsu High)

## 1. Character Metadata & Core Archetype

- **Character:** Suzu Ueshige (Himematsu High, Vanguard)
- **Roster module:** `engine/powers/rosters/suzu.js` (`createSuzuHooks`; also exports the pure helpers `isHighNumberTile`, `classifyMeld`, `isMeldCompatible`, `evaluateTarget`, `analyzeHand`, `advancingKindsForPlayer`, `reconstructAnalysisHand`, `getCompletions`, `drawWeightForAnalysis`, `readOpponentPoints`, `isSuzuActive`, `settledOpponentWins`, and the `SUZU` constants bundle)
- **Registry key:** `suzu`
- **Power type:** `normal` — outside the Flow economy (gauge pinned at `0`, no tiers, no arming, no manual activation).
- **Archetype:** Threshold-Triggered Trajectory Shaper — **Explosion — 6–9 Surge / Junchan–Chanta**. Dormant with neutral `×1.0` draws until opponent-won points strictly exceed `30,000`, then permanently active.
- **Canonical ability name:** `Explosion — 6–9 Surge / Junchan–Chanta` (`meta.passiveName`); the client power guide labels the passive pill `Explosion (Threshold Awakening)`.
- **Metadata:** `{ type: 'normal', name: 'Suzu Ueshige', school: 'Himematsu', passiveName: 'Explosion — 6–9 Surge / Junchan–Chanta', tiers: {} }`; `getTierInfo()` returns `[]`.
- **Constants (`SUZU`):** `SUZU_THRESHOLD = 30000`; `HIGH_NUMBER_BOOST = 2.0`; `ADVANCING_BOOST = 2.0`; `SURGE_ONE_SHANTEN = 2.0`; `SURGE_TENPAI = 3.0`.

## 2. Flow Gauge Economy

Normal-type: Flow is pinned at `0`; no costs, tiers or activation commands exist and `getTierInfo()` is `[]`. The gauge never charges, drains or scales her multipliers; a mixed table pins her gauge at `0` while Flow seats bank income. Her only state outside the current hand is the persistent opponent-point accumulator described in §3.

## 3. Thematic Passive — Explosion (Threshold-Triggered Trajectory Shaper)

### Dormant phase & activation threshold

- **Persistent counter:** `persistent.suzuOpponentPoints` (the server passes its per-seat `persistentPowerState` object into `createSuzuHooks(seat, persistent)`), initialized to `0` when missing or non-finite. `readOpponentPoints(persistent)` clamps missing, non-finite or non-positive values to `0`. The counter survives every hand of the match.
- **What accumulates — `onSettlement(result)` → `settledOpponentWins(result, seat)`:** the total points won by **other players** on a settled hand:
  - **Counts:** every non-Suzu integer `winner` on a Ron or Tsumo (`result.points`), each non-Suzu winner in a Double Ron (`winners` array entries of seat integers or `{ seat | winner, points }` objects, read when `result.winner` is not an integer), and Nagashi Mangan (`type: 'tsumo'`, `tag: 'NAGASHI'`, with its `points`). Wins where Suzu is the discarder still count.
  - **Ignores:** Suzu's own wins, and draw/noten results (`draw`, `exhaustive`, `exhaustive-draw`, `ryuukyoku`, `abort`, `abortive`, `abortive-draw`, `noten`, case-insensitive). Missing or non-positive points contribute `0`; a non-integer winner is not counted. A per-winner entry without its own `points` falls back to the result-level `points`.
  - `onSettlement` returns `{ suzuActivated }`, which is `true` only on the settlement that takes the counter from `<= 30,000` to `> 30,000`.
- **Activation condition:** `isSuzuActive(persistent)` is strictly `> 30,000` (`SUZU_THRESHOLD`). Exactly `30,000` opponent points leaves her dormant; the next opponent point (`30,001`) activates her.
- **Permanent:** once active she stays active for the rest of the match; later hands, own wins and even further opponent wins never deactivate her. The accumulator keeps recording opponent wins, but `isPowerActive()` only ever tests `> 30000`.

### Dormant draw weights

While dormant, `onPowerDraw(tile, state)` returns `1.0` for every tile — number tiles `1`–`9`, red fives, honors and all `6`–`9` tiles alike. No analysis, surge or tier is applied.

### Active draw weights (multiplicative layers)

When active, `drawWeightForAnalysis(tile, analysis, true)` multiplies three read-only layers:

1. **High-Number Bias (`6`–`9`):** every number tile `6m`–`9m`, `6p`–`9p`, `6s`–`9s` gets `×2.0` (`HIGH_NUMBER_BOOST`). Tiles `1`–`5`, red fives (`0m`/`0p`/`0s`, which normalize to `5`) and honors stay at `×1.0` at this layer (`isHighNumberTile` matches `/^([6-9])([mps])$/` after normalization).
2. **Hand-Advancing Bonus on `6`–`9`:** a `6`–`9` tile that advances the current hand gets an additional `×2.0` (`ADVANCING_BOOST`), i.e. `×4.0` with layer 1. The advancing set is `advancingKindsForPlayer`: the normalized winning/improving kinds in `hairiOf(reconstructAnalysisHand(...)).wait`, where the analysis hand is the concealed hand plus each meld's first three normalized tiles (a kan counts as one 3-tile set; open and closed melds both count). Non-`6`–`9` advancing tiles receive no advancing layer (they stay at `×1.0` unless a target surge applies), and non-advancing `6`–`9` tiles stay at `×2.0`.
3. **Junchan / Chanta Completion Surge:** applies when a target evaluation is `eligible` and at target shanten `1` or `0`:
   - **1-shanten** (`shanten === 1`): every tile in the target's `needed` set (kinds that advance the hand one step to target tenpai) gets `×2.0` (`SURGE_ONE_SHANTEN`).
   - **Tenpai** (`shanten === 0`): every winning wait in the target's `needed` set gets `×3.0` (`SURGE_TENPAI`).
   - The only tiles needed for Junchan/Chanta are terminals (`1`/`9`), sequence tiles `2`/`3`/`7`/`8` and — for Chanta — honors. If a tile is needed by both Junchan and Chanta, the larger surge multiplier is used (`Math.max`), not a product.
   - **Stacking:** layers multiply. A needed `7`, `8` or `9` that advances the hand and is needed for Junchan/Chanta reaches `2 × 2 × 2 = ×8.0` at 1-shanten and `2 × 2 × 3 = ×12.0` at tenpai. A needed non-`6`–`9` tile (e.g. `1`/`2`/`3` or a Chanta honor) reaches `×2.0` / `×3.0`. **`6` can never be needed for Junchan or Chanta, so it caps at `×4.0`** (base + advancing; or `×2.0` when not advancing).
   - A hand already complete for a target (`shanten === -1`) receives no completion surge.

### Junchan / Chanta target evaluation

`evaluateTarget(input, target, meldsOverride)` returns `{ target, eligible, shanten, needed }`; `shanten` is `bestDeficit - 1` (`-1` already complete, `0` target tenpai, `1` target 1-shanten), `Infinity` when disqualified, and `needed` is the sorted list of normalized required kinds.

- **Target sets:** Junchan allows only `123`/`789` sequences and terminal triplets/quads (`111`/`999`); its pair must be a terminal. Chanta allows the same plus honor triplets/quads and honor pairs. Any other set (simple sequences such as `456m`/`234p`, simple triplets such as `555p`) is not part of a target completion.
- **Locked-meld legality:** every meld is classified by `classifyMeld` (sequence, triplet, quad; malformed melds return `null`). `isMeldCompatible(meld, target)` accepts terminal sequences `123`/`789`, terminal triplets/quads, and — for Chanta only — honor triplets/quads. A malformed meld or an incompatible meld (simple sequence, simple triplet, honor triplet for Junchan, wrong-length meld, chi labelled as pon, etc.) disqualifies that target: `eligible: false`, `shanten: Infinity`, `needed: []`, and no surge is applied for that target.
- **Terminal-sequence requirement:** a completed Junchan/Chanta hand must contain at least one terminal sequence (`123` or `789`). If no locked meld already supplies one, the candidate completions are restricted to those containing a terminal sequence. Pure **Honroutou** / **Chinroutou** waits (all triplets, e.g. `111m 999m 111p 999p 1s` or the same with `1z`) therefore are not target tenpai and receive no `×3.0` surge.
- **Memory & limits:** `getCompletions` precomputes legal concealed completions per target/set count while respecting the four-copy limit of every tile kind (locked melds plus candidate counts); `analyzeHand(input)` returns `{ advancing, surgeByTile, junchan, chanta, mode }`. The displayed `mode` priority is `junchan-tenpai` → `chanta-tenpai` → `junchan-1shanten` → `chanta-1shanten` → `general`.

### HUD feedback

- `getStatus(state)`: dormant `Inactive — N/30,000 opponent points` (N formatted with `Math.round(points).toLocaleString('en-US')`, e.g. `Inactive — 0/30,000 opponent points`, `Inactive — 30,000/30,000 opponent points`); active mode strings `Active — Junchan tenpai boost`, `Active — Junchan 1-shanten boost`, `Active — Chanta tenpai boost`, `Active — Chanta 1-shanten boost`, otherwise `Active — 6-9 Surge`.
- `getHudAdvice(state)`: dormant `Dormant: no draw bonus yet. Suzu awakens permanently once opponents have won more than 30,000 points (N/30,000).`; active advice names the current mode and its stacking, e.g. `Active — 6-9 Surge: number tiles 6–9 draw at ×2.0, and advancing 6–9 tiles draw at ×4.0.`, `Active — Junchan tenpai boost: needed winning waits draw at ×3.0, stacking with 6–9 and advancing bonuses (×12.0 on a waiting 7/8/9).` (likewise `×8.0 on a needed 7/8/9` at 1-shanten, and Chanta variants).
- **Read-only invariant:** `onPowerDraw`, `getStatus`, `getHudAdvice` and `isPowerActive` only read state; they never mutate the pool, hands, scores, dead wall or RNG. The only write is the persistent opponent-point accumulator in `onSettlement`.

## 4. Active Skills

None. The power has no manual activation, no Flow gauge, no tiers and no `canActivate`/`UsePower` handler. Activation is automatic on settlement when the persistent opponent-point total crosses `30,000`; the resulting `{ suzuActivated: true }` is a bookkeeping return value, not a broadcast `PowerActivated` event or an armed skill.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Suzu Ueshige', school: 'Himematsu', passiveName: 'Explosion — 6–9 Surge / Junchan–Chanta', tiers: {} }` |
| `getTierInfo(state)` | returns `[]` |
| `onPowerDraw(tile, state)` | `1.0` while dormant; active: `drawWeightForAnalysis(tile, analysisForState(state), true)` — `6`–`9` base `×2.0`, advancing `6`–`9` `×4.0`, Junchan/Chanta 1-shanten needed `×2.0` / tenpai waits `×3.0`, stacked multiplicatively |
| `onSettlement(result)` | adds `settledOpponentWins(result, seat)` to `persistent.suzuOpponentPoints`; returns `{ suzuActivated }` (`true` only on the activating settlement) |
| `isPowerActive(state)` | `readOpponentPoints(persistent) > 30000`; ignores the `state` argument |
| `getStatus(state)` | dormant progress line or active mode line (see §3) |
| `getHudAdvice(state)` | dormant advice or active mode advice (see §3) |
| `_state()` | `{ opponentPoints, active, threshold: 30000, mode }` (`mode` is the cached active analysis key, `null` while dormant/uncached) |

No other hooks exist (`onPreDeal`, `onWallSetup`, `onTurnStart`, `onKanDeclared`, `onPlayerKan`, `onOpponentCall`, `applyFieldAura`, `onDiscard`, `canActivate`, `tryActivate` and `onPostDraw` are absent). `engine/powers/index.js` `PowerDispatcher.powerTypeOf` reads `meta.type === 'normal'`. Wiring: `server/rosters.js` loads registry key `suzu` via `loadRoster('suzu', () => require('../engine/powers/rosters/suzu').createSuzuHooks)`; `server/room.js` accepts `suzu` in `SetPowers`; `server/table.js` `playOneHand` registers the hook per hand with the seat's `persistentPowerState` object and calls `flow.setMode(seat, 'normal')`; `server/table-powers.js` `settlePowerHook` routes each settled win (Ron/Tsumo per winner, Nagashi Mangan with its points) into `onSettlement`, and `broadcastPowerStatus` reads `isPowerActive(state)`, `getHudAdvice(state)` and `getStatus(state)` for the normal-type indicator.

## 6. Client-Server Protocol & HUD Events

- No new protocol messages, no `PowerActivated` events and no journal actions. Suzu uses the existing normal-type `SuperpowerIndicator`: `power: 'suzu'`, `type: 'normal'`, `gauge: null`, `armed_tier: 0`, `available_tiers: []`, `active: isPowerActive(state)`, `description: getHudAdvice(state)` and `status: getStatus(state)`; there is no `activation_available` because the roster has no `canActivate`.
- `status` starts as `Inactive — 0/30,000 opponent points` and advances with opponent-won points (`Inactive — 8,000/30,000 opponent points`, …); after the activating settlement and the next status broadcast it switches to `Active — 6-9 Surge` or the current Junchan/Chanta mode line. The `active` flag flips from `false` to `true` at the same crossing.
- The client power guide entry is keyed `suzu` (`character: 'Suzu Ueshige'`, `school: 'Himematsu High'`, `powerName: 'Explosion — 6–9 Surge / Junchan–Chanta'`, `type: 'normal'`, `passiveName: 'Explosion (Threshold Awakening)'`); the card alias maps `suzu` to the `ueshige-suzu` sprite with title `Suzu Ueshige — Explosion [Normal]`, and `.power-badge--suzu` adds the badge accent. The normal pill renders the advice text with no meter or tier buttons.

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/suzu.test.js` (18 tests); server wiring is covered by `server/test/suzu.test.js` (roster registration, `SetPowers` acceptance, `SuperpowerIndicator` `active` / `status` / `description` transitions across hands, own-win exclusion, exact-threshold dormancy, and the Nagashi Mangan payment payload):

1. **Constants & tile classification:** `isHighNumberTile` is true only for `6m`–`9m`, `6p`–`9p`, `6s`–`9s`; honors, red fives and malformed inputs are false; `SUZU_THRESHOLD = 30000`, boosts `2.0`, surges `2.0` / `3.0`.
2. **Normal typing & dormant neutrality:** `meta.type === 'normal'`, `getTierInfo()` is `[]`, Flow is pinned at `0` (`flow.get(0) === 0`, `flow.isNormal(0) === true`), `isPowerActive()` is `false` at 0 points, every tile weight is `1.0`, and the status/advice read `Inactive` / `0/30,000` and `Dormant`.
3. **Strict threshold & permanence:** opponent Ron `10,000` + Tsumo `10,000` + Nagashi Mangan `10,000` reaches exactly `30,000` and stays dormant (status `30,000/30,000`, all weights `1.0`); a fresh hook on the same persistent object is still dormant; one more opponent point (`30,001`) activates it across hook instances, the status becomes `Active` / `6-9`, `6m` draws at `2.0`, and later own wins leave it active.
4. **Ignored settlements:** Suzu's own Ron/Tsumo/Nagashi wins, `draw`, `exhaustive-draw`, `abortive-draw`, `ryuukyoku`, a `tsumo` without a winner and a missing-points win add nothing; opponent wins (including when Suzu discards) add their points.
5. **Multi-hand accumulation:** Ron `8,000` → Tsumo `6,000` → Double Ron `5,200` + `5,200` → own wins (ignored) → Nagashi Mangan `8,000` = `32,400`, activating on the last hand; status progress reads `8,000/30,000` at the start.
6. **Double Ron arrays:** `winners: [{ seat: 1, points: 4000 }, { seat: 2, points: 4000 }]` counts `[4000, 4000]`; a Suzu entry in `winners` is skipped and the opponent entry counted (`3,900`); plain seat arrays (`[1, 2, 3]` with `points: 1000`) count `3,000`.
7. **Active base bias:** all `6`–`9` numbers across the three suits return `2.0`; `1`–`5`, honors and red fives return `1.0`; status `Active` / `6-9`, advice `Active` / `6–9`.
8. **Advancing bonus:** with `123m 456m 789p 45s 5s 1z`, `6s` advances (`advancing.has('6s')`) and draws at `4.0`; non-advancing `7s`, `6m`, `9m` draw at `2.0`; `5m` at `1.0`; the advancing non-`6`–`9` `3s` at `1.0`; mode stays `general`.
9. **Junchan tenpai, non-high wait:** `123m 789m 123p 789s 1s` is Junchan tenpai waiting `1s`, which draws at `3.0` (only surge); `9s` at `2.0`, `5m`/`1z` at `1.0`; HUD shows `Junchan tenpai`.
10. **Junchan tenpai, high wait:** `123m 123p 789p 11s 79s` waits on `8s` → `8s` draws at `12.0` (`2 × 2 × 3`), neighbouring `6s`/`7s`/`9s`/`9m` at `2.0`; status `Junchan tenpai`.
11. **Junchan 1-shanten:** `12m 123m 789p 11s 79s 5z` needs `3m`, `8s` → `3m` draws at `2.0`, `8s` at `8.0`; `6m`/`7s` at `2.0`, `5z` at `1.0`; HUD `Junchan 1-shanten`.
12. **Chanta 1-shanten & `6` cap:** `123m 789p 99s 79s 11z 5m` needs `1z`, `8s`, `9s` → `1z` `2.0`, `8s`/`9s` `8.0`, `6m` `4.0` (advancing but never needed, capped), `7m` `4.0`, `9m` `2.0`, `5s` `1.0`; HUD `Chanta 1-shanten`.
13. **Chanta tenpai:** `123m 789p 111s 99m 11z` waits `1z`, `9m` → `1z` `3.0`, `9m` `12.0`, `8m`/`6m` `2.0`, `5m` `1.0`; HUD `Chanta tenpai`.
14. **Valid open melds:** `chi 123m`, `chi 789m`, `pon 999s`, open `kan 1111m` and closed `ankan 1111m` are all meld-compatible for Junchan and Chanta; an honor pon (`111z`) is valid only for Chanta. Open `chi 123m` with tenpai `789p 999p 11s 79s` still waits `8s` at `12.0`; open `pon 999s` must still form a concealed terminal sequence via the winning `8s` (`789s`) and gets `12.0`; open/closed terminal kans lock a legal set and keep `8s` at `12.0`; an honor pon disqualifies Junchan (`eligible: false`, `shanten: Infinity`) while Chanta tenpai waits `8s` at `12.0`; open Junchan/Chanta 1-shanten hands get `8.0` on `8s` and `2.0` on `3m`; two valid locked melds (`chi 123m` + `pon 999p`) still evaluate (`shanten 0`, `8s` `12.0`).
15. **Invalid melds:** simple sequence `chi 456m`, `chi 234p`, simple triplet `pon 555p`, malformed `chi 124m`, `chi` labelled `pon`, missing tiles, four-tile `chi` are rejected for both targets (`eligible: false`, `shanten: Infinity`, `needed: []`); the active `8s` weight stays `<= 4.0` with HUD falling back to the general `6-9` mode.
16. **Honroutou / Chinroutou exclusion:** `111m 999m 111p 999p 1s` and `111m 999m 111p 999p 1z` are not target tenpai for Junchan/Chanta; `1s` / `1z` draw at `1.0` and the HUD has no `tenpai` mode; the control hand `123m 789m 123p 789s 1s` is Junchan tenpai on `1s`.
17. **Read-only + conservation:** with an active hook (`30001` points) on a dealt match state, looping `onPowerDraw` over all 37 physical tile codes, `getStatus`, `getHudAdvice`, `isPowerActive`, `computeDrawWeights` and two opponent settlements (`8,000` Tsumo + `3,900` Ron) leaves pool counts, hands, scores and dead wall unchanged, Flow at `0` / normal, the counter at `30001 + 8000 + 3900`, and `pool.audit` clean.
18. **Seeded determinism:** two `createTable` runs (`seed: 77`, active Suzu) produce identical weight snapshots and identical two-round draw/discard logs; both keep Flow at `0`, pass `auditProblems`, and account for all `136` tiles (pool + hands + discards + melds + dead wall + reserved slots).
