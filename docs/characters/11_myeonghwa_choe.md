# 11 — Myeonghwa Choe (Rinkai)

## 1. Character Metadata & Core Archetype

- **Character:** Myeonghwa Choe (Rinkai Girls' High, "The God of Wind / Venter")
- **Roster module:** `engine/powers/rosters/myeonghwa.js` (`createMyeonghwaHooks`)
- **Registry key:** `myeonghwa`
- **Power type:** `normal` — outside the Flow economy (gauge pinned at 0, no tiers, no arming).
- **Archetype:** Phase 0 Slot Reserver with one manual activation.

## 2. Flow Gauge Economy

Normal-type: Flow is pinned at `0`; no costs, tiers or tier activation exist. Her only manual action is Windsong through `UsePower`.

## 3. Thematic Passive — Wind Specialization (Venter)

- **Hand counter:** `myeonghwaHands` is stored in `persistentPowerState` and increments when the roster hook is instantiated for every physical hand, including dealer repeats and overtime. Hand #17 is the first hand with more than 16 completed physical hands.
- **Opening wind triplets (hands 1–16):** at `onPreDeal`, the roster requests `{ mode: 'harvest', tiles }` in `state.dealShape[seat]`, reusing core's generic Phase 0 pre-deal reservation path (the same path Takami's All-Last harvest uses). The request is:
  - `3` copies of Myeonghwa's seat wind (`1z` East, `2z` South, `3z` West, `4z` North), derived from `state.dealer`/seat construction and `bakaze`.
  - In South round (`bakaze === 2`, South), also `3` copies of the round wind (`2z` South) when it differs from her seat wind.
  - If her seat wind is also South (South seat in South round), the shared double wind is **three copies total** — not six — because each kind has only four physical copies; the triple already counts as both seat and round wind.
  - `core.setupDeadWall` reserves those exact physical tiles before allocating the wanpai or dealing other seats; `core.dealHands` puts them in her 13-tile hand and fills remaining slots randomly. Tile conservation holds. The server journals both `harvest` (reserved tiles) and `shape` (final hand), replaying through `replay.verifyKyoku`.
- **Pre-ascension live draws (hands 1–16):** she has **no** wind draw affinity yet. `onPowerDraw` returns ×1.0 for every tile, including all four winds; only Windsong's luck boost can change the weight. The ×3.0 wind weighting described below is exclusive to Wind God Ascendant.
- **Wind God Ascendant (hand 17 onward):** once `myeonghwaHands > 16`, the South round-wind ability disappears and the wind draw affinity turns on:
  - Opening hands **still guarantee `3` copies of her seat wind** every hand; the `harvest` reservation now requests exactly `[seatKind, seatKind, seatKind]`. The South round-wind triplet is **gone**, even in South round (when her seat wind is itself South, those three copies remain as her seat wind). The opening hand is never wind-weighted/resampled — it is the same seat-wind harvest reservation as before ascension.
  - From hand #17 onward, `onPowerDraw` weights **every wind tile (`1z`–`4z`) at ×3.0**; non-wind tiles stay at ×1.0 unless Windsong's luck boost applies.
  - Ascension is keyed only to the physical-hand counter: it starts on hand #17 regardless of whether the round wind has reached South.
- **Interaction ordering:** other powers' Phase 0 shaping and field effects still compose through the normal dispatcher; the harvest reservation runs before the wanpai and other seats' deals and touches only her requested tiles. If another enforcer (e.g. Kuro's dora lockout) modifies dealt tiles after the phase, the normal core ordering applies and conservation is preserved.

## 4. Active Skill — Windsong (Singing)

- **Cost / frequency:** once per hanchan (`myeonghwaSongUsed` persistent flag); no Flow cost. Activate with `UsePower` with an empty payload `{ UsePower: {} }` (the protocol accepts an activation-only `UsePower` without a tile/target; Kuro's send still uses `{ tile, target }`).
- **Effect for 1 round (current hand):** `myeonghwaLuckHand` records the hand number when activated. For the rest of that hand, tiles that improve/win her hand — `hairiOf(analysisHand).wait` keys — draw at **×2.0** (`LUCK_BOOST`). After Wind God Ascendant this composes multiplicatively with the ×3.0 wind weight, so an ascended wind wait reaches ×6.0 while a non-wind wait is ×2.0; before ascension a wind wait is only ×2.0.
- **Expiry / persistence:** the luck boost expires automatically at the next physical hand (`myeonghwaLuckHand !== handNumber`), while the single-use flag stays spent across hands and dealer repeats in the same hanchan.
- **Validation:** `canActivate` returns `!myeonghwaSongUsed`; a second attempt fails with `already-used` and does not change state. The server rejects activation during the between-hands ready window (`round-over`) without consuming the shot.
- **Server/UI:** success broadcasts `PowerActivated` with `power: 'myeonghwa'`, `tier: 0`, `event_type: 'WINDSONG'`; the HUD status switches to `Windsong active — luck boost this round`, `activation_available` becomes false, and the client renders the cut-in/log entry plus a synthesized Web Audio wind chime (`web-client/src/audio/power-sfx.ts`) when available. The Sing button appears only on her own passive badge while activation is available.

## 5. Lifecycle Hooks

| Hook | Behaviour |
| --- | --- |
| `meta` | `{ type: 'normal', name: 'Myeonghwa Choe', school: 'Rinkai', passiveName: 'Wind Specialization (Venter)', tiers: {} }` |
| `onPreDeal(ctx)` | Always installs `{ mode: 'harvest', tiles }`: 3× seat wind, plus 3× South round wind in South round while hands ≤ 16 and when different from seat wind. Wind God Ascendant drops the South wind and keeps the seat-wind triplet. |
| `onPowerDraw(tile, state)` | ×3.0 for winds only from Wind God Ascendant (hand 17+); ×2.0 more for `hairiOf(analysisHand).wait` tiles while Windsong is active this hand. |
| `tryActivate(state, opts)` | Once per hanchan; sets `myeonghwaSongUsed` and `myeonghwaLuckHand = handNumber`; returns `{ ok: true, event: { type: 'WINDSONG' } }`. |
| `canActivate(state)` | `!myeonghwaSongUsed` |
| `isPowerActive(state)` | Always `true` |
| `getStatus(state)` / `getHudAdvice(state)` | Live HUD status for opening triplets, Windsong state, or Wind God Ascendant; advice explains the active/resolved effects. |

`core.setupDeadWall` dispatches `onPreDeal`; `core.dealHands` applies the reserved opening; `Table.usePower` → `table-powers.activatePower` → `tryActivate` handles Windsong. `server/rosters.js` registers the roster and `server/room.js` accepts `myeonghwa` in `SetPowers`.

## 6. Client-Server Protocol & HUD Events

- `UsePower` now accepts `{ UsePower: {} }` for activation-only normal powers, while keeping Kuro's `{ tile, target }` validation unchanged (`{ target }` without tile is still rejected).
- `SuperpowerIndicator` for Myeonghwa: `type: 'normal'`, `gauge: null`, `available_tiers: []`, `status`, `description`, and `activation_available` while Windsong is unused.
- `PowerActivated` on singing: `power: 'myeonghwa'`, `tier: 0`, `event_type: 'WINDSONG'`.
- Client: `saki-card.ts` maps `myeonghwa` to the `choe-myeonghwa` card sprite; `power-badge.ts` renders the passive pill plus a **Sing — luck boost this round** button for her own seat; `power-badge.scss` adds her accent colour; `events.ts` shows the cut-in/log and plays the Windsong chime.

## 7. Deterministic Unit Test Scenarios

Pinned in `engine/tests/myeonghwa.test.js`, `server/test/myeonghwa.test.js`, and client tests:

1. Myeonghwa is normal-type with Flow pinned at 0 and no tiers.
2. East round opening hands guarantee ≥3 copies of the seat wind across seats/seeds, with exact conservation and 3-tile reservation.
3. South round adds ≥3 copies of South round wind when distinct; double wind (South seat in South) reserves 3 copies total; status labels match.
4. Before ascension (hands 1–16), live draws are unweighted: all winds and non-winds return ×1.0. From hand 17, live wind draw weight is exactly ×3.0 for all four winds and ×1.0 for non-winds.
5. Hand 16 still reserves the South round triplet (East + South in South round); hand 17+ immediately drops the South round-wind reservation while still guaranteeing the seat-wind triplet, switches live wind draws to ×3.0, keeps `harvest` + `shape` as the opening journal, and preserves conservation.
6. Opening hands replay through recorded `harvest` + `shape` before and after ascension.
7. Windsong activates once, doubles a non-wind wait before ascension, doubles a wind wait to ×2.0 before ascension and to ×6.0 after ascension, leaves useless tiles neutral, expires next hand, and stays `already-used` across hands.
8. Server registry/room accepts `myeonghwa`; `{ UsePower: {} }` parses; headless Table broadcasts `WINDSONG` and updates `activation_available`/status; a second activation fails; between-hand activation is rejected without consuming the shot.
9. Real Table opening hand deals the guaranteed seat triplet with unweighted live draws and journals `harvest` + `shape`; a South-round hand with 16 prior hands keeps only the seat triplet, weights live winds ×3.0, and both journals verify.
10. Client guide covers 13 powers (6 Flow + 7 Normal), card alias maps `myeonghwa` → `choe-myeonghwa`, passive badge shows Sing only for the owner while available, `store.usePower()` sends `{ UsePower: {} }`, and the Windsong chime is played only for `WINDSONG`.
