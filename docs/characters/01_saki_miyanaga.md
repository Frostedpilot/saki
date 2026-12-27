# Character Implementation Spec: Saki Miyanaga (宮永 咲)

## 1. Metadata & Core Archetype

* **School:** Kiyosumi High (Nagano)
* **Seat / Role:** Captain / Anchor (Taishou)
* **Archetype:** Late-Game Climax & Counter-Puncher (Slot Reserver + Trajectory Shaper)
* **Primary Window:** Row 2–3 (Turns 9–18) & Kan / Rinshan resolutions

---

## 2. Flow Gauge Economy

* **Starting Flow:** 0% in the engine `FlowManager` default (the server seeds Flow seats at 50% when a match starts and restores the saved gauge across hands).
* **Max Capacity:** 150%
* **Base Generation:** +1.5% per legal discard (`FlowManager`, `BASE_PER_DISCARD = 1.5`).
* **Thematic Accelerators:**
  * **Defensive Guard (+1.5% bonus):** `onDiscard` returns `{ flowDelta: 1.5 }` when the discarded kind is already in the river of at least one opponent who has declared Riichi (`norm`-aware). That stacks on the +1.5% base for +3.0% total.
  * **Damage Absorption:** When Saki is the Ron payer (`result.type === 'ron' && result.from === seat`) and the payment is `> 0` but `< 4,000` points, `onSettlement` calls `flow.addFlow(seat, 10)`. Tsumo payments are not handled by this hook.
* **Drain Conditions:**
  * As Ron payer, a payment `>= 8,000` points drains 25 Flow (`flow.drainFlow(seat, 25)`); the check is on the actual ron payment amount, not the han name.
  * A rinshan tsumo by Saki consumes **all** her Flow (`flow.consumeAll(seat)`), including on a tier she just paid for.

---

## 3. Thematic Passive: Platitude Equilibrium (±0)

### Mechanism
Saki gains draw affinity toward completing closed triplets (*Koutsu*) only when her score delta is close to even.

### Logic & Math
```javascript
function evaluateEquilibrium(score, startScore = 25000) {
  const delta = Math.abs(score - startScore);
  return delta <= 1500; // EQUILIBRIUM_BAND: active within ±1500 of START_SCORE
}
```
* **When Active:** `onPowerDraw` calls `passiveWeight(tile, hand, score)`: if the equilibrium is active and the concealed hand holds **exactly two** norm-equivalent copies of the drawn tile, the weight is `TRIPLET_AFFINITY = 1.35`; otherwise `1.0`. It is exact: 0, 1, 3 or 4 copies return `1.0`. Aka-aware: `5m` + `0m` counts as a pair for either candidate.
* **When Inactive:** Outside the band (`score < 23,500` or `score > 26,500`) the passive weight is `1.0`.
* **Awakening:** when `state.enableAwakening` is set, the base weight is passed through `scalePassiveWeight(base, flow.get(seat), state, seat)` from `engine/powers/awakening.js`; otherwise it is returned unchanged.
* **Score source:** `getScore` reads `state.scores[seat]`, then `state.players[seat].score`, then defaults to `25,000`.

---

## 4. Active Skills Specification

All four tiers are armed before a kan and resolved by `onKanDeclared(state, { armedTier, kanCount, rinshanIdx })`. A human plays the armed tier; CPU `'auto'` tries `4 → 3 → 2 → 1` and takes the first eligible tier; `armedTier = 0` returns `{ activated: false, reason: 'conserve' }`. Each `tryActivateTierN` checks `flow.canAfford(seat, cost)` first (failure `{ ok: false, reason: 'insufficient-flow' }`, Flow untouched), then its hand-shape precondition (failure `'precondition'`, Flow untouched), performs the dead-wall work and only then calls `flow.consume`. Preconditions use `closedTriplets(hand)` (kinds with `>= 3` norm copies) and `closedPairs(hand)` (kinds with exactly 2 norm copies), both sorted for deterministic selection.

### Shared kan guarantee (`guaranteeRinshanSlot`)

- **Target slot:** `slotIdx = Number.isInteger(rinshanIdx) ? rinshanIdx : 0`. Every tier calls the shared guarantee for the on-deck slot and, when it succeeds, pins a physical tile there with `core.exchangeDeadWallSlot(state, slotIdx, pin)`: the displaced dead-wall tile returns to the live pool, the wanpai stays exactly 14 tiles and all 136 tiles are conserved.
- **`win` branch:** `winningWaitsExact(state, seat)` scans all `KINDS`, keeps only live kinds, and scores `[...hand, k]` with `scoreHand([...hand, k], melds, k, true, ctx)` where `kanFlag: true` (Rinshan Kaihou supplies the yaku) and dora/round-wind/seat-wind/riichi flags come from state. The first sorted kind that returns `isAgari` with `yakuman > 0 || han >= 1` is pinned; `physicalCopy` prefers the plain tile and falls back to its aka five only when the plain copy is gone.
- **`advance` branch:** otherwise `advancingTilesExact(state, seat)` reconstructs the closed 13-tile analysis hand (each meld materialized as one set; a kan meld contributes only its first 3 tiles) and keeps live candidates from `hairiOf(analysis).wait` whose draw strictly lowers shanten (`after < before`, `after >= 0`). Hits sort by largest gain then kind order; the first is pinned.
- **Last resort:** `firstLiveUkeire(hand, pool)` pins the first live `hairiOf` wait kind when neither branch produced a pin. If no branch can swap, the guarantee returns `null`; T1 then reports `pinned: false` and its weight branch, while T2 may take its fallback (below). An exhausted kind is never pinned.
- **Kan-dora seeding:** every successful tier calls `seedKanDora(state, kanCount, seat)` before Flow is consumed. It targets `deadWall[4 + kanCount * 2]` and swaps in the best live pool tile whose `DORA_NEXT` is a kind Saki already holds; score = `heldCopies × 10 + 5` when that dora kind is also a `hairiOf` wait; ties pick the lower pool key. `null` when no candidate exists (the dealt indicator stays).

### Tier 1 (25% Flow) — Ridge Glimmer (嶺上の微光)

* **Trigger Point:** on declaring any Kan (closed, added, or open).
* **Precondition:** Flow `>= 25` (`TIER1_COST`); no hand-shape requirement.
* **State Mutation:** runs the shared guarantee for `rinshanIdx`, seeds kan-dora, consumes 25 Flow, and returns `branch: 'win' | 'advance'` with `pin`, `slotIdx` and `pinned: true`. There is no extra Rinshan probability roll: the guaranteed path is the physical pin itself.
* **Legacy weights:** `rinshanWeights(hand, pool)` still returns `weightOf` and `waits` for audit/compatibility: `10.0` (`RINSHAN_WAIT_WEIGHT`) on live `hairiOf` waits when shanten is 0 with live waits (branch `'wait'`), otherwise `3.0` (`UKEIRE_WEIGHT`) on live ukeire tiles (branch `'ukeire'`), everything else `1.0`. These are not the guarantee; the on-deck pin is. If the tier did not pin (`pinned: false`), the server samples the on-deck slot with this `weightOf`.
* **Cost:** 25% Flow (removed only after pins/dora are placed).

---

### Tier 2 (50% Flow) — Twin Ridges (双嶺開花)

* **Trigger Point:** on declaring Kan #1.
* **Preconditions:** Flow `>= 50` (`TIER2_COST`) and at least 2 closed triplets (`closedTriplets(hand).length >= 2`).
* **State Mutation:**
  1. `guaranteeRinshanSlot` pins the **current** on-deck rinshan as above (`win` if a live wait exists, else `advance` / last resort).
  2. The **next** slot `rinshanIdx + 1` (in range) is chained with the physical 4th copy of `trips[1]` (the second sorted closed triplet, e.g. `7p`), preferring the plain kind then its aka; on success this is `kanTile` / `deadWall[1]` for `rinshanIdx = 0`.
  3. If the chain tile is not available but the current guarantee succeeded, the next slot is sampled with `core.sampleRinshan(state, nextIdx, weightOf)` where `waitBoostWeights(hand, pool, TWIN_WAIT_WEIGHT = 5.0)` returns weight `5.0` on live waits and `1.0` elsewhere. `rinshanSlot1` carries whichever next-slot tile was produced.
  4. The current pin, chain pin and kan-dora seed are applied, then 50 Flow is consumed.
* **Exhausted-chain cases / Flow refund:**
  * Chain tile exhausted, current guarantee succeeded: `kanTile = null`, `pinned = true`, next slot sampled with the 5.0× weights, **full 50 Flow consumed — no refund**.
  * Both unavailable (`g === null && kanTile === null`): falls back to Tier 1 `rinshanWeights` (`fallback: 'tier1'`, `pinned: false`, no physical pin) and consumes `TIER2_COST - TIER2_REFUND = 50 - 10 = 40` Flow — `TIER2_REFUND = 10` is 20% of the 50 cost. The server then samples the on-deck slot with the returned Tier-1 `weightOf`.
* **Result fields:** `ok`, `kanTile`, `rinshanSlot1`, `waits`, `weightOf`, `pin`, `slotIdx`, `branch` (`g.branch` or `'chain'`), `pinned`, `dora`, `event: { type: 'RINSHAN_RESONANCE_TRIGGER', tier: 2 }` (and `fallback: 'tier1'` in the fallback).
* **Cost:** 50% Flow (or net 40 in the fallback).

---

### Tier 3 (100% Flow) — Triple Summit / San Kantsu (三槓の頂)

* **Trigger Point:** on declaring Kan #1.
* **Preconditions:** Flow `>= 100` (`TIER3_COST`) and at least 2 closed triplets + 1 closed pair (`closedTriplets.length >= 2 && closedPairs.length >= 1`).
* **State Mutation:**
  1. Pins the current on-deck rinshan via the shared guarantee.
  2. For `o = 1, 2`, pins the following slots `rinshanIdx + o` with the live 4th copy of `trips[o % trips.length]` (cycling the closed triplet list) when the slot exists, the copy is live and it is not already in `pins`; `pins` starts with the current pin and `rinshanSlot2 = pins[1] || null`.
  3. Seeds kan-dora with `seedKanDora(state, kanCount, seat)`.
  4. Consumes 100 Flow and returns `pins`, `waits`, `weightOf`, `dora`, `pin`, `slotIdx`, `branch`, `pinned`.
* **80% calibration:** `winProbabilityWeights(hand, pool, SUMMIT_WIN_PROBABILITY = 0.8)` assigns one shared multiplier `w = p * others / ((1 - p) * n)` to all live waits (`n` = live wait copies, `others` = remaining live pool mass) so their combined draw probability is ≈80% on the current pool. The returned `weightOf` is what `server/table-powers.js` uses to `sampleRinshan` only when `r.pinned` is false — it never overwrites a successful on-deck pin.
* **Cost:** 100% Flow.

---

### Tier 4 (150% Overdrive) — Suukantsu Bounded Climax (四槓子・嶺上極地)

* **Trigger Point:** on declaring Kan #1.
* **Preconditions:** Flow `>= 150` (`TIER4_COST`) and at least 3 closed triplets (`closedTriplets.length >= 3`).
* **Execution & invariants:**
  1. Pins the current on-deck slot via the shared guarantee; pins the next two slots (`rinshanIdx + 1`, `+ 2`) with live 4th copies of the closed triplets (`trips[o % trips.length]`, skipped if duplicate); seeds kan-dora.
  2. **Branch A (live exact wait exists):** `winningWaitsExact` is non-empty → its first live wait is pinned into the far slot `farIdx = Math.min(rinshanIdx + 3, deadWall.length - 1)` (normally `deadWall[3]`), returned as `haiteiSlot3`; `branch: 'win'`, `waits: liveExact`, and `weightOf` is the 80% calibrated weight map (`winProbabilityWeights(..., 0.8)`). This is the Suukantsu + Rinshan Kaihou double-yakuman line.
  3. **Branch B (exact wait exhausted):** no live exact wait → pick a live completer with `firstLiveUkeire(hand, pool)`, falling back to `firstLivePoolTile(pool)` (lowest sorted pool key with positive count). Pin it into `rinshanIdx + 2` when that slot exists, return it as `rinshanSlot2`, set `waits: []` and `branch` to `g.branch` when the current slot was guaranteed else `'fallback'`. The current guarantee still applies; the tier still charges the full 150 Flow and keeps the wanpai at 14 tiles.
* **Cost:** 150% Flow on both branches.

---

## 5. Lifecycle Hooks Implementation

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'flow', name: 'Saki Miyanaga', school: 'Kiyosumi', tiers: { passive: 0, ridgeGlimmer: 25, twinRidges: 50, tripleSummit: 100, suukantsu: 150 } }` |
| `onPowerDraw(tile, state)` | `passiveWeight` (`1.35` with exactly two norm copies inside `±1500` of `25,000`, else `1.0`), scaled by `scalePassiveWeight` when `state.enableAwakening` is set |
| `tryActivateTier1(state, kanCount = 1, rinshanIdx = 0)` | checks 25 Flow, pins/dora-seeds/consumes 25, returns the T1 result fields and `RINSHAN_RESONANCE_TRIGGER` event |
| `tryActivateTier2` / `tryActivateTier3` / `tryActivateTier4` | check cost and hand preconditions, run the tier's pins/dora/weights, consume cost (T2 consumes 40 in its `tier1` fallback) |
| `activateTier(state, tier, kanCount = 1, rinshanIdx = 0)` | dispatches tiers 1–4; unknown tier → `{ ok: false, reason: 'invalid-tier' }` |
| `onKanDeclared(state, { armedTier = 0, kanCount = 1, rinshanIdx = 0 } = {})` | `armedTier === 0` → `{ activated: false, reason: 'conserve' }`; `'auto'` tries 4→3→2→1 and returns `{ activated: true, tier, result }` for the first `ok`; explicit 1–4 returns the same or `{ activated: false, reason }` |
| `onTurnStart()` | always `{ activated: false, reason: 'kan-only' }` |
| `onDiscard(discard, state)` | `{ flowDelta: 1.5 }` when the discarded norm kind appears in the river of an opponent who has declared riichi, else `{ flowDelta: 0 }` |
| `onSettlement(result, state)` | on Saki's rinshan tsumo (`result.rinshan === true`, or `result.rinshan === undefined` and `result.tag` includes `'RINSHAN'`): `flow.consumeAll(seat)`. As ron payer: `points >= 8000` → `drainFlow(seat, 25)`; `0 < points < 4000` → `addFlow(seat, 10)`. Other settlements leave her Flow untouched. |
| `getTierInfo(state)` | four tier entries `{ tier, name, cost, canAfford, canActivate }`: T1 always, T2 trips ≥ 2, T3 trips ≥ 2 && pairs ≥ 1, T4 trips ≥ 3 (each also needs `flow >= cost`) |

`server/table-powers.js` (`syncPowerState`, `maybeActivateTier`, `broadcastPowerStatus`) drives the Flow path: a human's `armedTier` is used (0 means conserve), CPU tries `'auto'`, and a tier hook runs on the declaring seat's own kan before the kan-dora reveal. `core.exchangeDeadWallSlot` / `core.sampleRinshan` keep the wanpai at 14 tiles. `server/rosters.js` loads `saki` from `kiyosumi.js` and `server/room.js` accepts `saki` in `SetPowers`.

**Unwired Phase 0 helper:** `shapeSakiStartingHand(pool, minShanten = 2, maxShanten = 3)` is exported and unit-tested (it builds 13 tiles with `>= 2` closed triplets, `>= 1` pair and shanten 2–3), but `createSakiHooks` does not implement `onPreDeal`; the shipped lifecycle never reshapes her opening hand based on Flow. The roster also has no `onWallSetup`.

---

## 6. Client-Server Protocol & HUD Events

* Flow tier activation broadcasts the existing `PowerActivated` event with `power: 'saki'`, `tier: 1–4`, and `event_type: 'RINSHAN_RESONANCE_TRIGGER'`; `recordPowerEvent` keeps it as the seat's `lastPowerEvent` for settlement tagging. Rejected tiers return no event and leave Flow untouched.
* `SuperpowerIndicator` for Saki is the standard Flow shape (`type: 'flow'`, numeric gauge, four `available_tiers` from `getTierInfo`), not the normal-type passive pill.
* `SAKI_EQUILIBRIUM_STATE` / `equilibriumEvent(score)` exists in the roster as `{ type, active, delta }` and is unit-tested, but no server code broadcasts it; clients do not depend on a custom equilibrium event.
* There is no custom `KAN_DORA_REVEAL` power event. Kan-dora seeding is a physical dead-wall swap; the journal records it as a `swap` action and the kan-dora reveal itself is the standard Riichi flow.
* Tier results (`pin`, `slotIdx`, `pins`, `waits`, `weightOf`, `dora`, `haiteiSlot3`, `rinshanSlot1/2`, `kanTile`) are engine/test data; only the `PowerActivated` event reaches the wire.

---

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/saki.test.js` and `engine/tests/saki-full.test.js` (settlement tags also covered in `engine/tests/crossCharacter.test.js`; the kan-swap journal is covered in `server/test/journal.test.js`):

1. **Equilibrium boundaries:** `passiveWeight('7p', hand, 25000) === 1.35`; at `27000` it is `1.0`; `evaluateEquilibrium` is true at `23500`/`26500` and false at `23499`/`26501`; the passive fires only with exactly 2 copies (0/1/3/4 → `1.0`); `5m` + `0m` counts as a pair for both candidates; dispatcher integration weights only Saki's seat; `equilibriumEvent` returns the documented `{ type, active, delta }`.
2. **T1 tenpai:** `tryActivateTier1` on a tenpai hand returns `ok: true`, `branch: 'win'`, `pinned: true`, a pin in `deadWall[0]`, `waits.length > 0`, `weightOf('3p') === 10.0`, `weightOf('1z') === 1.0`, Flow `100 → 75`, event `{ type: 'RINSHAN_RESONANCE_TRIGGER', tier: 1 }`.
3. **T1 non-tenpai / exhaustion / rejection:** pins the best live ukeire tile in `deadWall[0]` (`branch: 'advance'`, `pinned: true`, Flow `50 → 25`); all boosted waits are genuine ukeire; with all tenpai waits exhausted `branch: 'ukeire'`, `waits: []`, and sampling never conjures a ghost tile; `24.9` Flow is rejected with Flow untouched; a weighted rinshan draw passes the pool audit; identical state produces the same branch and waits.
4. **T2 success:** with a `7p 7p 7p … 3s 3s 3s` hand, guarantees the current rinshan (`deadWall[0] === pin`), chains `7p` into `deadWall[1]` (`kanTile === '7p'`), flow `100 → 50`, wanpai length 14, pool audit clean; `weightOf(waits[0]) === 5.0` and unrelated kinds `1.0`; the chained `deadWall[1]` completes a quad; fewer than 2 triplets is rejected with `reason: 'precondition'` and Flow untouched.
5. **T2 exhausted chain:** when the 4th `7p` is moved to an opponent's hand but the current guarantee still succeeds, `kanTile === null`, `pinned === true`, `deadWall[0] === res.pin`, Flow `100 → 50` (**full cost, no refund**), audit clean. The 20% refund path consumes 40 only when `g === null && kanTile === null` (`fallback: 'tier1'`).
6. **T3:** current slot pinned, `pins.length >= 2`, seeded dora points at a held tile (or `null`), Flow `150 → 50`, wanpai 14, audit clean; combined wait probability is within `0.06` of `0.8` after placement noise and the pure `winProbabilityWeights` helper calibrates within `0.01`; needs 2 triplets + 1 pair (`reason: 'precondition'`).
7. **T4:** Branch A puts the live wait (`norm === '1z'`) at `deadWall[3]` (`haiteiSlot3`), leaves the wanpai at 14, consumes Flow `150 → 0`, audit clean. Branch B (wait exhausted) gives `branch: 'fallback'`, `waits: []`, a string `rinshanSlot2` completer, wanpai 14, Flow `0`, audit clean. Fewer than 3 triplets is rejected without spending Flow; `149.9` Flow is rejected.
8. **Census / physical helpers:** `closedTriplets(T4_HAND) === ['1m','3s','7p']`, `closedPairs(T3_HAND) === ['1z']`, `closedPairs(T4_HAND) === []`, `closedTriplets(['5m','5m','0m','1p']) === ['5m']`; `physicalCopy` prefers the exact kind then its aka five then `null`.
9. **Phase 0 helper:** `shapeSakiStartingHand` returns 13 tiles with `>= 2` closed triplets, `>= 1` pair and shanten 2–3, a clean audit, and deterministic output per seed (not wired as a lifecycle hook; see §5).
10. **Long chain & settlement:** T2 then T4 with a Flow top-up keeps the wanpai at 14 tiles and never exceeds physical copy counts; `onSettlement` consumes all Flow on Saki's RINSHAN tsumo, leaves other wins and other seats' wins untouched, and the cross-character settlement test confirms only Saki reacts to her tag.
