# 08 — Yuuki Kataoka (Normal-Type Variant: First Dealer)

## 1. Character Metadata & Core Archetype

- **Character:** Yuuki Kataoka (Kiyosumi High; normal-type variant)
- **Roster module:** `engine/powers/rosters/yuuki-normal.js` (`createYuukiNormalHooks`)
- **Registry key:** `yuuki-normal`
- **Power type:** `normal` — outside the Flow economy (gauge pinned at 0, no tiers, no arming).
- **Archetype:** Phase 0 normal-roll opening shaper + dealer-run Trajectory Shaper. Her power stays on for her consecutive first-East-dealer run (initial East 1 hand plus every dealer repeat); once the deal passes to another seat she is dead weight for the rest of the match.

## 2. Flow Gauge Economy

Normal-type: Flow is pinned at `0`; no costs, tiers or activation commands exist.

## 3. Thematic Passive — First Dealer Normal Distribution

- **Active while she remains the first East dealer:** the initial hand of the match must have `state.dealer === seat` and East round (`state.bakaze === 1`); that activates `yuukiNormalActive` in persistent state. Every later dealer-repeat hand stays active while `state.dealer === seat`. The first hand where the deal belongs to another seat sets `yuukiNormalDead` permanently — she is inert for the rest of the match even if she becomes dealer again later. If she was never the first East dealer, she is dead immediately.
- **Normal roll:** in `onPreDeal` of every active dealer hand, she installs a fresh Phase 0 Gaussian shape request in `state.dealShape[seat]`. `core.shapeGaussianHand` draws `Z ~ N(0,1)` from the seeded match RNG (Box-Muller in `core.sampleStandardNormal`), so the roll is deterministic and replay-safe.
- **Closer to mean is better:** `qualityTierForRoll(z)` maps `|Z|` to a target shanten:
  | `|Z|` | Tier |
  | --- | --- |
  | `<= 0.10` | tenhou setup (0 shanten, first draw forced to win) |
  | `<= 0.35` | 0 shanten (tenpai) |
  | `<= 0.70` | 1 shanten |
  | `<= 1.10` | 2 shanten |
  | `<= 1.65` | 3 shanten |
  | otherwise | 4 shanten |
- **Opening hand shaping:** core builds a 13-tile hand to that exact shanten target from the live inventory (pool plus the hand being replaced) using meld/taatsu/pair/isolated patterns, verifies `shantenOf === target`, and for 0 shanten also requires a live winning wait. The old hand returns to the pool and the new hand is removed, so conservation is exact. The journal still records the final hand with the existing `shape` action.
- **Better draws:** while each active dealer hand is active, `onPowerDraw` uses `hairiOf(currentHand).wait` (shanten-reducing or winning tiles) and boosts them:
  - winning/tenpai draws: `4.0 + closeness * 8.0` (up to `12.0`)
  - advancing draws: `1.5 + closeness * 2.5` (up to `4.0`)
  - where `closeness = max(0, 1 - |Z| / 3)`. Non-improving tiles stay at `1.0`.
- **Opponent-call counterplay:** core/Table broadcast every committed call/meld (chi, pon, daiminkan, ankan, kakan) to other seats through `PowerDispatcher.broadcastCall` → `onOpponentCall(callingSeat, kind, state)`. Each call made by another player while Yuuki's power is active halves her current draw boost (the excess above `1.0`) for the remainder of that hand/round: `weight = 1 + (base - 1) * (1/2)^calls`. Her own calls do not count; the call counter resets to 0 at the start of every hand/round (`onPreDeal`, and each hand gets a fresh hook instance). Calls made while inactive/dead are ignored.
- **Tenhou tier:** when the tenhou band is rolled, the opening hand is 0-shanten with a live wait and `onForceDraw` forces the very first live draw of the hand (`state.lastDrawSeat === null`) to be a live winning tile. The dealer's first-draw tsumo scores Tenhou. Only the first draw is forced; later draws use the boosted weights.
- **Dead weight:** the active/dead flags live in persistent state (`persistentPowerState`), so dealer repeats keep the power alive while the first hand where another seat holds the deal kills it permanently — no shaping, no draw boost, no forced draw afterward, even if she later becomes dealer again.

## 4. Active Skills

None. The power has no manual activation, no Flow gauge and no tiers.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Yuuki Kataoka (First Dealer)', school: 'Kiyosumi', passiveName: 'First Dealer — Normal Distribution Opening', tiers: {} }` |
| `onPreDeal(ctx)` | active first East dealer only: installs `{ mode: 'gaussian', tiers, attempts }` into `state.dealShape[seat]`; core writes back `roll`, `targetShanten`, `tenhou`, `closeness` |
| `onForceDraw(state)` | tenhou tier only, first live draw: returns a live winning-wait code from the pool |
| `onOpponentCall(callingSeat, kind, state)` | active power only, opponent calls only: increments the per-round counter that halves the draw boost |
| `onPowerDraw(tile, state)` | boosts wait/shanten-improving tile weights by `closeness`; `1 + (base - 1) * (1/2)^calls`; `1.0` otherwise or when inactive |
| `isPowerActive(state)` | true only for the first East dealer hand |
| `getStatus(state)` / `getHudAdvice(state)` | shows roll/tier/tenhou while active (including dealer repeats), then `Dead weight — no longer dealer` once the deal passes |

## 6. Client-Server Protocol & HUD Events

No new protocol messages. The seat uses the existing normal-type `SuperpowerIndicator` path (`type: 'normal'`, `gauge: null`, `available_tiers: []`, `status`, no `activation_available`). The four-message `shape` journal action already covers the shaped opening hand; no new journal action is required.

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/yuuki-normal.test.js` and `server/test/yuuki-normal.test.js`:

1. `qualityTierForRoll` monotonic: `|Z| = 0` is tenhou; `0.5 -> 1`, `0.9 -> 2`, `1.4 -> 3`, `1.7 -> 4`.
2. `sampleStandardNormal` deterministic per seed and plausibly zero-mean/unit-variance over 400 samples.
3. Seeds 1–20: opening hand shanten equals the rolled target exactly, tile conservation audits clean, and the targets span 4-shanten through 0-shanten/tenhou.
4. Seed 9 (`z = -0.0219`): tenhou opening hand, forced first draw completes the hand and scores Tenhou (`天和`), and the force does not fire again.
5. Draw-boost weights scale with closeness; inactive seats return `1.0`.
6. Non-first-dealer and South-round deals get no shaping; dealer repeats stay active with a fresh Gaussian roll, then the first hand with another dealer kills the power permanently (even if she becomes dealer again later).
7. Opponent calls halve the draw-boost excess (`/2`, `/4`, `/8`) for that hand; her own call is ignored; a fresh hand/dealer repeat resets the counter and restores the full boost.
8. Server: `yuuki-normal` is registered and accepted by the room; seed 9 real `Table.playOneHand` wins on the opening draw with `BlessingOfHeaven` and reports the normal passive indicator status; `onOpponentCall` is wired for open calls and own kans.
