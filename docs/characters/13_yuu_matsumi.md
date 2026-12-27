# 13 — Yuu Matsumi (Achiga Girls Academy)

## 1. Character Metadata & Core Archetype

- **Character:** Yuu Matsumi (Achiga Girls Academy, 2nd / Deputy)
- **Roster module:** `engine/powers/rosters/achiga.js` (`createYuuHooks`; also exports `isWarmTile`, `MANZU_CHUN_BIAS`)
- **Registry key:** `yuu`
- **Power type:** `normal` — outside the Flow economy (gauge pinned at 0, no tiers, no arming, no manual activation).
- **Archetype:** pure Trajectory Shaper — a constant draw-weight affinity, with no state mutation and no failure or disable condition.
- **Canonical ability name:** **Hot Dams (Manzu + Chun)** (passive name `Hot Dams`).
- **Metadata:** `{ type: 'normal', name: 'Yuu Matsumi', school: 'Achiga', passiveName: 'Hot Dams (Manzu + Chun)', tiers: {} }`; `getTierInfo()` returns `[]`.

## 2. Flow Gauge Economy

Normal-type: Flow is pinned at `0`; no costs, tiers or activation commands exist. Tests set the gauge to both `0` and `150` and the draw weight is unchanged; she never banks or spends Flow across turns or rounds.

## 3. Thematic Passive — Hot Dams (Manzu + Chun)

- **Constant:** `MANZU_CHUN_BIAS = 2.0`.
- **Warm tiles (`isWarmTile(tile)`):** normalize the tile and return true for
  - every Manzu tile `1m`–`9m`, and the red five `0m` (which normalizes to `5m`), i.e. `/^[1-9]m$/` after normalization; and
  - the Red Dragon **Chun**, `7z`.

  All other tiles are cold: pinzu, souzu, the other dragons (`5z`, `6z`) and all winds (`1z`–`4z`) stay at `1.0`.
- **Weight (`onPowerDraw(tile, state)`):** returns `isWarmTile(tile) ? MANZU_CHUN_BIAS : 1.0`. The hand read at the top of the function is intentionally unused (`void hand`): the bonus is unconditional, independent of hand contents, tenpai, score, discards, melds, round or seat wind. No RNG, pool or state mutation.
- **Always active:** `isPowerActive()` returns `true` unconditionally; there is no weakness, no per-hand expiry and no persistent counter. `getHudAdvice()` returns `Hot Dams active — Manzu and Red Dragon draws are boosted (x2.0).`
- **Composition:** the returned multiplier flows through `PowerDispatcher.drawWeight` into `computeDrawWeights`; other powers' field auras then apply to the same weight map (`applyAllFieldAuras`). The implemented power has no "chill" debuff, meter or tradeoff.

## 4. Active Skills

None. The power has no manual activation, no Flow gauge and no tiers. It is not a `UsePower` target.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Yuu Matsumi', school: 'Achiga', passiveName: 'Hot Dams (Manzu + Chun)', tiers: {} }` |
| `getTierInfo()` | returns `[]` |
| `onPowerDraw(tile, state)` | `2.0` for normalized `1m`–`9m` (including `0m`) and `7z`; `1.0` otherwise |
| `isPowerActive()` | always `true` |
| `getHudAdvice()` | `Hot Dams active — Manzu and Red Dragon draws are boosted (x2.0).` |

No other hooks (`onPreDeal`, `onWallSetup`, `onTurnStart`, `onKanDeclared`, `onPlayerKan`, `onOpponentCall`, `onSettlement`, `applyFieldAura`, `canActivate`, `getStatus`) exist. `engine/powers/index.js` `PowerDispatcher.powerTypeOf` classifies her as `normal` from `meta.type`. `server/rosters.js` loads the registry key `yuu` from `engine/powers/rosters/achiga.js`; `server/room.js` accepts `yuu` in `SetPowers`; `server/table.js` `playOneHand` registers a fresh hook per hand with persistent state and calls `flow.setMode(seat, 'normal')`.

## 6. Client-Server Protocol & HUD Events

- No new protocol messages, no `PowerActivated` events, and no journal actions. Yuu uses the existing normal-type `SuperpowerIndicator`: `power: 'yuu'`, `type: 'normal'`, `gauge: null`, `armedTier: 0`, `availableTiers: []`, `active: true`, `description: getHudAdvice()`; there is no `activationAvailable` because there is no `canActivate`.
- The client power guide entry is keyed `yuu` with `powerName: 'Hot Dams (Manzu + Chun)'` and `passiveName: 'Hot Dams'`; the card alias maps `yuu` to the `matsumi-yuu` sprite and the badge renders the normal passive pill.

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/achiga.test.js`; cross-cutting coverage lives in `engine/tests/powerArchitecture.test.js`, `engine/tests/normalFlowMixed.test.js` and `server/test/bridge.test.js`:

1. `isWarmTile`: `1m`, `9m`, `0m`, `7z` → true; `1p`, `5s`, `1z` → false.
2. `onPowerDraw`: `5m`, `0m`, `7z` return `MANZU_CHUN_BIAS` (`2.0`); `4p` and `1z` return `1.0`.
3. Flow independence: at Flow `0` and Flow `150`, `onPowerDraw('5m')` is still `2.0`.
4. No Flow participation: `state.flow.isNormal(0) === true`, `state.flow.get(0) === 0`; after one `runTurn` and four `runRounds` her gauge is still `0`.
5. Normal typing: `meta.type === 'normal'`, `getTierInfo()` is `[]`, `powerTypeOf` reports `normal`, and a mixed table pins her gauge at `0` while a Flow seat banks income. An opponent-kan broadcast severs normal Saki but leaves Yuu active (she has no `onPlayerKan`).
6. Registry/wire: `yuu` is loaded by `server/rosters.js` and accepted by `SetPowers`; the bridge test sees `SuperpowerIndicator` with `power: 'yuu'`, `type: 'normal'`, `gauge: null` and `available_tiers.length === 0` while Flow Koromo keeps her numeric gauge and 4 tiers.
