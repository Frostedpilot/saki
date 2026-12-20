# 10 — Koromo Amae (Normal-Type Variant: Lunar Clock)

## 1. Character Metadata & Core Archetype

- **Character:** Koromo Amae (Ryuumonbuchi High; normal-type variant)
- **Roster module:** `engine/powers/rosters/koromo-normal.js` (`createKoromoNormalHooks`)
- **Registry key:** `koromo-normal`
- **Power type:** `normal` — always-on passive outside the Flow economy (gauge pinned at 0, no tiers, no arming, no manual activation).
- **Archetype:** Lunar-clock draw shaper + late-wall Haitei anchor + opponent field enforcer.

## 2. Flow Gauge Economy

Normal-type: Flow is pinned at `0`; no costs, tiers or activation commands exist.

## 3. Thematic Passive — Lunar Clock

- **Eight-hand lunar cycle.** The cycle advances on **every physical hand**, including dealer repeats and overtime; it never resets between rounds. Phase maxima are linear in 0.25 steps and repeat every 8 hands (`PHASE_ILLUMINATIONS = [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25]`), starting with hand 1:
  | Hand in cycle | Phase | Phase max `L_max` |
  | --- | --- | --- |
  | 1 | New Moon | 0.00 |
  | 2 | Waxing Crescent | 0.25 |
  | 3 | First Quarter | 0.50 |
  | 4 | Waxing Gibbous | 0.75 |
  | 5 | Full Moon | 1.00 |
  | 6 | Waning Gibbous | 0.75 |
  | 7 | Last Quarter | 0.50 |
  | 8 | Waning Crescent | 0.25 |
  | 9 | New Moon | 0.00 |
- **Clouding the moon (opponent calls).** Every committed call/meld by another seat (chi, pon, daiminkan, ankan, kakan) increments the current hand's cloud counter. Cloud factor is linear, **4 calls = 0.5 of the phase maximum**, with a hard floor of 0.5:
  - `cloudFactor(calls) = max(0.5, 1 - calls / 8)`
  - `effective L = L_max × cloudFactor(calls)`
  - Calls reset at the next dealt hand (including dealer repeats); Koromo's own calls never count.

### Draw weights (Koromo herself)

All illumination-scaled effects use the current **effective** (clouded) `L`:

- **Shanten-advancing tiles** (`hairiOf` wait while shanten > 0): `1 + 1.5 × L` (up to ×2.5).
- **Winning waits** (tenpai / shanten ≤ 0): `1 + 4.0 × L` (up to ×5.0).
- **Haitei reflection**: when live wall `<= 14`, winning waits additionally multiply by `1 + 2.0 × L` — at Full Moon the late-wall win weight is `5 × 3 = 15.0`, fading to baseline `1.0` at New Moon.
- **High-value bias**: when effective `L > 0.3`, tiles that add value draw harder — active dora kinds, any red five, dragons (`5z–7z`), round wind (`state.bakaze`) and seat wind (`player.wind` or dealer-relative `jikaze`):
  - if the high-value tile advances/wins: multiply its weight by `1 + L`;
  - if it is not advancing: weight is at least `max(base, 1 + L)`.
  - At `L <= 0.3` this bias is off. Clouding can push a phase below the threshold.

### Field Enforcer (all other seats)

- Other players draw **useless tiles to their current hand** more often: any tile that is not in their current shanten-reducing / winning wait set gets `weight × (1 + L)`.
- Opponent hand analysis reconstructs open/closed melds into a 13-tile equivalent (each meld counts as one set, kans included).
- Koromo's own seat is unaffected by her field aura; weight zeroes from other powers stay zero.

### Haitei anchor (locked)

- Once the live wall is **strictly below 20** (`pool.total() < 20`) and Koromo is tenpai, the best live winning wait is pinned into the engine's `state.haiteiAnchor` reservation `{ seat, tile, calls: 0 }`.
- The chosen tile is a concrete live physical code (prefers the live normal five, falls back to the red five if only `0m/0p/0s` remains). Among multiple live waits, the highest-scoring wait is chosen (`scoreHand` with Haitei/Houtei context; tie-break high-value then tile order).
- **Locked for the hand:** if Koromo later changes her wait or hand after the anchor is set, the anchor tile does **not** change.
- **Guarantee:** the anchor tile is held back as the very last live tile (`takeHaiteiAnchor` in `core.executeDrawStep`). The engine's reservation suppression zeroes it for other seats; this roster also zeroes it in Koromo's own draw weights while more than one live tile remains. On the final draw Koromo receives it if she is drawing; if another seat draws the last tile, the anchor clears and the final tile is still the anchored tile.
- If no live winning wait exists (all waits exhausted), no anchor is set; later reaching tenpai below 20 can still pin one if a live wait then exists. A new hand starts with fresh anchor state.
- **Cross-power note:** the anchor uses the shared `state.haiteiAnchor` slot and `suppressReserved`, so it composes with Kuro's dora fence (reserved tiles are excluded from Kuro's free-dora counts and `takeHaiteiAnchor` runs before Kuro's forced draw/field lockout on the final tile).

## 4. Active Skills

None. The power has no manual activation, no Flow gauge and no tiers.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Koromo Amae (Lunar Clock)', school: 'Ryuumonbuchi', passiveName: 'Lunar Clock (Normal)', tiers: {} }` |
| constructor | increments persistent hand counter `persistentPowerState[seat].koromoNormalHands`; derives phase index/name/max from that 1-based hand number |
| `onPreDeal()` | resets per-hand cloud counter, anchor lock and caches (invoked once per hand including dealer repeats) |
| `onOpponentCall(callingSeat, kind, state)` | ignores own seat; increments current-hand cloud counter for opponent calls/melds |
| `onAnyDiscard(tile, discardingSeat, state)` | runs `maybePinAnchor(state)` |
| `onPowerDraw(tile, state)` | `maybePinAnchor`; zeroes the locked anchor copy while live wall > 1; applies advancing / winning / late-wall / high-value weights |
| `applyFieldAura(drawSeat, weights, state)` | runs `maybePinAnchor(state)`; for opponents multiplies non-wait ("useless") tiles by `1 + L` |
| `onPostDraw` | none (core handles draw step) |
| `isPowerActive()` | always `true` |
| `getStatus(state)` | e.g. `Full Moon 100%`, cloud call line, and `Anchor 7s` once pinned |
| `getHudAdvice(state)` | explains current phase/illumination, high-value bias, clouding, anchor lock/rule |

## 6. Client-Server Protocol & HUD Events

No new protocol messages. The seat uses the existing normal-type `SuperpowerIndicator` path (`type: 'normal'`, `gauge: null`, `available_tiers: []`, no `activation_available`). The normal phase is derived from the persistent hand counter; replay/journal needs no new action types. The lobby advertises `koromo-normal`; the card uses Koromo's existing sprite with a normal-variant title.

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/koromo-normal.test.js` and `server/test/koromo-normal.test.js`:

1. Normal-type metadata/flow pinning, no tiers.
2. Phase table exact linear values, phase names, 8-hand wrap, and continuation across every physical hand incl. dealer repeats.
3. Clouding math: 0/1/2/3/4+ calls, 0.5 floor, own calls ignored, reset next hand.
4. Self weights: advancing `1+1.5L`, winning `1+4L`, late-wall factor making full-moon final weight 15.0, new-moon neutrality.
5. High-value bias threshold `L > 0.3`: dora/red/yakuhai weights, winning-wait multiplication, off at 0.25 and after clouding to 0.25.
6. Opponent aura boosts non-advancing/non-winning tiles by `1+L`; waits untouched; own seat untouched; meld reconstruction.
7. Haitei anchor: strict `< 20` gate, tenpai requirement, locked tile despite later wait change, anchor suppressed from own/opponent draws, final live tile guaranteed for either drawer, red-five fallback, highest-value wait choice.
8. Status/HUD text includes phase, cloud percent and anchor; cross-power final dora anchor holds against Kuro.
9. Server: `koromo-normal` accepted by the room; real `Table.playOneHand` broadcasts normal passive indicator starting at `New Moon 0%` and increments the persistent hand counter.
