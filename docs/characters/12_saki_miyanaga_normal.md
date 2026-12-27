# 12 — Saki Miyanaga (Normal-Type Variant: Ridge Bias / Ridge Resonance)

## 1. Character Metadata & Core Archetype

- **Character:** Saki Miyanaga (Kiyosumi High; normal-type "Extreme" variant)
- **Roster module:** `engine/powers/rosters/saki-normal.js` (`createSakiNormalHooks`)
- **Registry key:** `saki-normal`
- **Power type:** `normal` — outside the Flow economy (gauge pinned at 0, no tiers, no arming, no manual activation).
- **Archetype:** always-on Trajectory Shaper (fourth-copy kan bias) plus automatic Slot Reserver (rinshan pin), with a per-hand opponent-kan weakness.
- **Metadata:** `{ type: 'normal', name: 'Saki Miyanaga (Extreme)', school: 'Kiyosumi', passiveName: 'Ridge Bias / Ridge Resonance (Normal)', tiers: {} }`; `getTierInfo()` returns `[]`.

## 2. Flow Gauge Economy

Normal-type: Flow is pinned at `0`; no costs, tiers or activation commands exist. The bias and the kan pin are always at full strength regardless of the gauge. The only off switch is an opponent's kan during the same hand (see Weakness in §3).

## 3. Thematic Passive — Ridge Bias (Fourth-Copy Kan Magnetism)

- **Constants:** `KAN_BIAS_WEIGHT = 4.0`; `TENPAI_KAN_BIAS_WEIGHT = 30.0`.
- **When does a draw count as a fourth copy?** `isFourthCopyOfTriplet(tile, hand, melds)` normalizes the drawn tile (`norm`; the red fives `0m`/`0p`/`0s` fold into their plain five) and returns true when:
  - her concealed hand already holds `>= 3` copies of that normalized kind (`kindCounts` over the hand), or
  - one of her melds is an open pon of that kind: `m.tiles` is an array of exactly 3 tiles and every tile normalizes to the drawn kind.

  A closed triplet held in the concealed hand satisfies the first condition; an open pon satisfies the second (drawing its fourth copy enables kakan).
- **Weight (`onPowerDraw(tile, state)`):** if the power is disabled, returns `1.0`. If the tile is not a fourth copy of a held triplet, returns `1.0`. Otherwise it decides whether Saki is in tenpai:
  - `reconstructAnalysisHand(state, seat)` builds the closed 13-tile-equivalent analysis hand: the concealed hand plus every meld's tiles normalized, with any kan meld contributing only its first 3 tiles (a kan counts as one set). The list is truncated to 13 tiles.
  - `tenpai = analysis.length >= 13 && shantenOf(analysis) <= 0`. A `-1` syanten report counts as tenpai (some 13-tile tenpai shapes report `-1` in this library). Short partial hands (`< 13`) are deliberately treated as not tenpai so unit tests can isolate the bias.
  - Tenpai → `TENPAI_KAN_BIAS_WEIGHT` (`30.0`); not tenpai → `KAN_BIAS_WEIGHT` (`4.0`).
- **Aka awareness:** `5m` and `0m` are the same norm kind for both the triplet census and the tenpai check, so a concealed `5m,5m,0m` triplet makes a drawn `5m` or `0m` hot. The tests pin both `onPowerDraw('5m', ...)` and `onPowerDraw('0m', ...)` at the same weight.
- **Pure weight:** `onPowerDraw` only returns a multiplier to `PowerDispatcher.drawWeight`; it never mutates the pool, hand or dead wall. Other powers' field auras still compose on the same weight map through `applyAllFieldAuras` (see the mixed-table test).
- **Weakness — opponent kan:** `onPlayerKan(kanSeat)` sets a closure-local `disabled = true` whenever `kanSeat !== seat`. Any kan by another player in the hand switches off both the bias and the kan guarantee for the rest of that hand. Her own kan (`kanSeat === seat`) is ignored. The flag lives on the hook instance, not in `persistentPowerState`; the server builds fresh hooks for every hand in `Table.playOneHand`, so the disable naturally expires with the hand. While disabled, `onPowerDraw` returns `1.0`, `onKanDeclared` returns `{ activated: false, reason: 'disrupted' }`, and `isPowerActive()` is `false`.

## 4. Automatic Kan Response — Ridge Resonance (no Flow tiers)

Normal-type Saki has **no manual activation, cost, or tier**. When she declares a kan, `server/table-powers.js` `maybeActivateTier` calls `onKanDeclared(state, { kanCount, rinshanIdx, armedTier: 0 })` automatically and pins the on-deck rinshan slot.

- **Refusal paths:** disabled → `{ activated: false, reason: 'disrupted' }`. `slotIdx = typeof opts.rinshanIdx === 'number' ? opts.rinshanIdx : 0`; if negative, or `state.deadWall` is missing, or `slotIdx >= deadWall.length` → `{ activated: false, reason: 'slot-unavailable' }`.
- **Branch `win` (100% Rinshan at tenpai):** `winningWaits(state, seat, pool)` iterates all tile kinds, skips kinds that are not live (`isLive` checks the kind and its aka five), and scores `scoreHand([...hand, k], melds, k, true, ctx)` with `kanFlag: true` (Rinshan Kaihou supplies the yaku) and the dora, round wind, seat wind and riichi flags taken from state. A kind qualifies when the result is agari with `yakuman > 0 || han >= 1`. The list is returned sorted; the first live wait is taken, and `physicalCopy` prefers the plain five, falling back to its aka only when the plain copy is gone. That physical tile is pinned to `slotIdx` and `branch` is `'win'`.
- **Branch `advance`:** when no live winning wait exists, `advancingTiles(state, seat, pool)` evaluates `hairiOf(analysisHand).wait` candidates. For each candidate with a live physical copy it accepts the tile only if `shantenOf([...analysis, kind]) < shantenOf(analysis)` and the resulting shanten is `>= 0`. Hits are sorted by strongest gain (`before - after`) descending, then kind order ascending; the first is pinned and `branch` is `'advance'`. Unlike Flow Saki there is **no** flat/ukeire fallback: a wait that does not strictly reduce shanten is not pinned.
- **Decline:** if neither branch finds a live tile, returns `{ activated: false, reason: 'no-live-tile' }`; the dead wall is untouched.
- **Mutation and result:** the pin is applied with `core.exchangeDeadWallSlot(state, slotIdx, pin)` — a physical swap, so the wanpai keeps exactly 14 tiles and tile conservation holds. A failed swap returns `{ activated: false, reason: 'swap-failed' }`. On success the hook returns:
  `{ activated: true, branch, pin, slotIdx, event: { type: 'RIDGE_RESONANCE_NORMAL', branch, pin, slotIdx }, result: { event } }`.
- **Ordering on the server:** `broadcastPlayerKan` runs before `maybeActivateTier`, so her own kan never triggers the weakness; the pin happens before the kan-dora reveal and the rinshan draw. The swap goes through `state.onDeadWallSwap` and is journaled as a `swap` action.
- **Kan shapes covered:** ankan and kakan go through `Table.doOwnKan`; daiminkan goes through `openCall` (`server/table-calls.js`) and also calls `broadcastPlayerKan` and `maybeActivateTier`. The analysis-hand reconstruction is kan-aware so a post-kan 10-concealed + 4-tile-kan hand is evaluated as a 13-tile equivalent and can still pin an advancing tile. A daiminkan unrelated to a tenpai wait preserves that wait and pins a win.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Saki Miyanaga (Extreme)', school: 'Kiyosumi', passiveName: 'Ridge Bias / Ridge Resonance (Normal)', tiers: {} }` |
| `getTierInfo()` | returns `[]` |
| `onPowerDraw(tile, state)` | `4.0` when the tile is the fourth copy of a held triplet (concealed or open pon, aka-aware) and the reconstructed hand is not tenpai; `30.0` when tenpai; `1.0` otherwise or when disabled |
| `onPlayerKan(kanSeat)` | `kanSeat !== seat` → disable this hook instance for the rest of the hand |
| `onKanDeclared(state, opts)` | automatic kan response: pin a live winning wait (`win`) or the strongest live shanten-reducing tile (`advance`) into `opts.rinshanIdx`; returns the event object or a refusal reason |
| `isPowerActive()` | `!disabled` |
| `getHudAdvice()` | active: `Ridge Resonance active — kan replacement is pinned to an advancing tile (100% Rinshan at tenpai); 4th copies of held triplets draw hot, and much hotter at tenpai.`; disabled: `Ridge Resonance severed by an opponent kan (this hand).` |

There is no `getStatus`, `onPreDeal`, `onWallSetup`, `onTurnStart`, `onOpponentCall`, `onSettlement` or manual activation hook. `isPowerActive()` takes no arguments (the dispatcher/bridge calls it with `state`, which is ignored).

Wiring: `engine/powers/index.js` `PowerDispatcher.powerTypeOf` reads `meta.type === 'normal'`; `broadcastPlayerKan(kanSeat, state)` fans every numeric kan seat to all hooks that implement `onPlayerKan` (non-number input is ignored; hook exceptions are caught and warned once). `server/table.js` `playOneHand` registers `ROSTERS['saki-normal']` (`server/rosters.js` → `createSakiNormalHooks`) with persistent per-seat state, calls `flow.setMode(seat, 'normal')` and creates fresh hooks each hand. `server/table-powers.js` `maybeActivateTier` calls `onKanDeclared` for normal seats with no Flow cost and broadcasts `PowerActivated` when it activates. `server/room.js` accepts `saki-normal` in `SetPowers`.

## 6. Client-Server Protocol & HUD Events

- No new protocol messages. The seat uses the existing normal-type `SuperpowerIndicator` path: `power: 'saki-normal'`, `type: 'normal'`, `gauge: null`, `armedTier: 0`, `availableTiers: []`, `active: isPowerActive()`, `description: getHudAdvice()`, and no `activationAvailable` field (the roster has no `canActivate`).
- A successful own-kan pin broadcasts `PowerActivated` with `power: 'saki-normal'`, `tier: 0`, `event_type: 'RIDGE_RESONANCE_NORMAL'`; normal tier-arm commands are ignored for the seat.
- The dead-wall pin is journaled through the existing `swap` action (`recordJournal(null, 'swap', { slot, tile })`); replay's swap verifier already understands it. No new journal action is required.
- The client power guide lists `saki-normal` as `Ridge Bias / Ridge Resonance (Normal)`; the card alias maps it to Saki's sprite and the badge renders the generic dashed passive pill with the advice text (normal type, no meter, no tier buttons).

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/saki-normal.test.js`; cross-cutting coverage lives in `engine/tests/powerArchitecture.test.js`, `engine/tests/normalFlowMixed.test.js`, `server/test/journal.test.js` and `server/test/bridge.test.js`:

1. **Base bias:** with `5m 5m 5m` in hand, `onPowerDraw('5m')` and `onPowerDraw('0m')` both return `KAN_BIAS_WEIGHT`; `'6m'` returns `1.0`. The bias applies at full strength regardless of Flow gauge.
2. **Tenpai boost:** a tenpai hand with a held triplet gets `TENPAI_KAN_BIAS_WEIGHT` (`30.0`, more than 5× the base); an open pon's fourth copy also gets `30.0`; the same fourth copy in a not-tenpai hand stays at `4.0`; a syanten `-1` shanpon-tenpai shape still gets `30.0`.
3. **Tenpai kan pin:** a 13-tile tanki tenpai on `7p` yields non-empty `winningWaits` including `7p`; `onKanDeclared(state, { kanCount: 1, rinshanIdx: 0 })` returns `activated: true`, `branch: 'win'`, `pin` is one of the winning waits, `state.deadWall[0] === pin`, and `sumTiles(state)` is unchanged (tile conservation).
4. **Open-handed ankan:** a 10-tile concealed hand plus a 4-tile ankan (not tenpai after reconstruction) returns `branch: 'advance'`, puts the pinned advancing tile at `deadWall[0]`, and keeps the pin live in the pool.
5. **Daiminkan regressions:** a post-kan 10-concealed + open-kan hand exposes `advancingTiles` and pins one; an unrelated kan preserves tenpai and pins a winning tile which, when scored as the drawn `deadWall[0]` with `kanFlag: true`, is agari with at least 1 han or a yakuman. Both cases place the pin in `deadWall[0]`; the advancing case also asserts the pinned tile remains live in the pool.
6. **Exhausted kinds:** `advancingTiles`/`onKanDeclared` never pin an exhausted kind; when no live advancing tile exists the hook declines with `reason: 'no-live-tile'`.
7. **Weakness:** `onPlayerKan(1)` (or another seat) makes `isPowerActive()` false and turns both fourth-copy bias checks to `1.0`; a tenpai kan then returns `{ activated: false, reason: 'disrupted' }`. `onPlayerKan(0)` (her own kan) leaves the power active and the bias intact. In the mixed table, `broadcastPlayerKan(1, state)` severs normal Saki while Yuu and Flow Saki stay unaffected; the dispatcher ignores a non-numeric kan seat.
8. **Normal typing:** `meta.type === 'normal'`, `getTierInfo()` is `[]`, the gauge stays at 0 while Flow seats bank income, and the kan bias survives field-aura composition.
9. **Journal:** `Table.doOwnKan` with `saki-normal` writes a `swap` action for the pin.
10. **Wire:** a mixed `SetPowers` table advertises `saki-normal` and `yuu` with `type: 'normal'` and `gauge: null`, while Flow Koromo keeps her 4 tiers and numeric gauge; Yuu's test also asserts an empty `available_tiers` list.
