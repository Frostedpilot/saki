# 09 — Takami Shibuya (Shiraitodai)

## 1. Character Metadata & Core Archetype

- **Character:** Takami Shibuya (Shiraitodai High, middle)
- **Roster module:** `engine/powers/rosters/takami.js` (`createTakamiHooks`)
- **Registry key:** `takami`
- **Power type:** `normal` — outside the Flow economy (gauge pinned at 0, no tiers, no activation).
- **Archetype:** Phase 0 Slot Reserver / cross-hand Harvest Granary.

## 2. Flow Gauge Economy

Normal-type: Flow is pinned at `0`; no costs, tiers or manual activation exist.

## 3. Thematic Passive — Harvest Time (Autumn Granary)

- **Harvesting:** core broadcasts every committed discard to all hooks through `PowerDispatcher.broadcastDiscard` → `onAnyDiscard(tile, discardingSeat, state, opts)` from `core.noteDiscard`. For each hand, only **Takami's own first discard** (`discardingSeat === seat` and `opts.turn === 1`, i.e. her discard count is 1) is appended to the persistent granary `persistent.takamiHarvest`. Opponent discards and Takami's later discards in the same hand are ignored; the guard resets each hand.
- **Persistence and repeats:** the granary lives in `persistentPowerState`, so it carries across hands and dealer-repeat hands. A repeated hand harvests its first discards again, appending them to the same granary ("repeat the harvest").
- **All Last payoff:** `onPreDeal` checks `isAllLast(state)` (`state.kyoku >= state.totalRounds - 1`; every match is an 8-hand hanchan so All Last is kyoku index 7, South 4). In All Last — and on every repeated All Last / enchousen hand — `selectHarvestHand` walks the granary from newest to oldest and keeps up to **13** tiles, ignoring earlier discards once more than 13 have been harvested. It respects the four-copy physical limit of each exact tile code (red fives remain distinct codes: `0m`/`0p`/`0s`).
- **Starting hand formation:** the selected tiles are returned to become her starting hand. `state.dealShape[seat] = { mode: 'harvest', tiles }`. In `core.setupDeadWall`, harvest tiles are reserved from the full pool **before** the wanpai and other hands are allocated, so those exact copies are guaranteed available. `core.dealHands` starts her hand with the reserved tiles and fills any remaining slots (when fewer than 13 were harvested) with the normal random deal. Tile conservation holds across the hand.
- **Journal:** `Table.playOneHand` records a `harvest` action with the reserved tiles before the normal `shape` action. `replay.verifyKyoku` pre-applies `harvest` reservations before `setupDeadWall`/`dealHands`, so replay reconstructs the exact deal and verifies conservation.

## 4. Active Skills

None. The power is always active; its granary is banked continuously and spent only in All Last / repeated All Last hands.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Takami Shibuya', school: 'Shiraitodai', passiveName: 'Harvest Time (Autumn Granary)', tiers: {} }` |
| `onPreDeal(ctx)` | All Last only: selects the latest feasible 13 harvest tiles and installs `state.dealShape[seat] = { mode: 'harvest', tiles }` |
| `onAnyDiscard(tile, discardingSeat, state, opts)` | banks only Takami's own first discard of the hand into `persistent.takamiHarvest` (capped storage 64; selection caps at 13) |
| `isPowerActive()` | always true |
| `getStatus(state)` / `getHudAdvice(state)` | `Granary N first discards` before All Last; `Harvest N/13 in hand` in All Last |

`core.setupDeadWall` reserves harvest tiles before wanpai allocation; `core.dealHands` deals reserved + random remainder; `core.noteDiscard` fans out to `broadcastDiscard`. `server/table.js` sets `state.kyoku`, `state.totalRounds`, `state.overtime` and `state.honba` before Phase 0 and records `harvest` / `shape` journal actions.

## 6. Client-Server Protocol & HUD Events

No new protocol messages. Takami uses the existing normal-type `SuperpowerIndicator` path (`type: 'normal'`, `gauge: null`, `available_tiers: []`, `status`). Her All Last starting hand is journaled via the existing `shape` action plus the new `harvest` journal action on the server.

**Hanchan configuration:** every server match is now a full 8-hand hanchan (`TOTAL_ROUNDS = 8`, East 1–4 + South 1–4). `CreateRoom.length` must be `'Hanchan'` (default); the web client sends `Hanchan` and defaults/reset `totalRounds` to 8.

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/takami.test.js` and `server/test/takami.test.js`:

1. Takami is normal-type with Flow pinned at 0; `isAllLast` handles hanchan/tonpuusen indices and overtime.
2. `selectHarvestHand` keeps the newest 13 discards and respects the four-copy physical limit for repeated tile codes.
3. All Last deal: 13 latest harvested tiles become her exact starting hand, conserving all 136 tiles; the status shows `Harvest 13/13`.
4. Fewer than 13 harvest tiles: harvested tiles are included and the remaining slots are filled by a normal deal.
5. Non-All-Last hands bank the granary without altering the opening hand.
6. Only Takami's own first discard is harvested once per hand; opponent first discards and her later discards are ignored.
7. Dealer repeats repeat the harvest: after a new first discard appends to an older 13-tile granary, the next repeated All Last hand uses the newest 13 (earlier discards ignored).
8. `harvest` + `shape` journal actions verify through `replay.verifyJournal`.
9. Server: registry/room acceptance; every match is an 8-round Hanchan; real Table All-Last hand deals the harvest starting hand and its journal verifies.
