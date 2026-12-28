# Plan: Suzu Ueshige Character Power

## Completion Summary

- **Completed:** 2026-12-28 on branch `a-bunch-of-changes-` at HEAD `6549a42` (`docs: archive the repository stabilization plan`); the Suzu changes remain uncommitted on top of that HEAD and nothing was pushed.
- **Scope delivered:** WS-1 engine roster `engine/powers/rosters/suzu.js` (normal-type `createSuzuHooks`, persistent `suzuOpponentPoints`, strict `> 30,000` activation, 6–9 / Junchan–Chanta draw weights, HUD status and advice) with 18 deterministic tests in `engine/tests/suzu.test.js`; WS-2 server registration in `server/rosters.js`, Nagashi Mangan settlement now passes the winner's `points` to `settlePowerHook` in `server/table.js`, and 6 integration tests in `server/test/suzu.test.js`; WS-3 web client guide entry, `suzu` → `ueshige-suzu` sprite alias/title, `.power-badge--suzu` accent, and updated guide/card tests; WS-4 canonical spec `docs/characters/14_suzu_ueshige.md` plus roster-count, abilities, engine-design, protocol, README and CHANGELOG sync (14 shipped powers: 6 Flow + 8 Normal). Pre-existing unrelated uncommitted edits (Myeonghwa engine/server/client/docs work and shared count updates) were preserved untouched.
- **Verification (pre-archive working tree at HEAD `6549a42`):** `npm run check` exit 0 — Prettier `All matched files use Prettier code style!`; ESLint clean; engine 599/599 tests plus selftest `PASS (48 checks)`; server 222/222 tests; scripts 19/19 tests; client 12 files / 308 tests; `tsc && vite build` succeeded (35 modules, built in 587ms); links OK (163 relative markdown links across 42 files, 28 local anchors, 42 distinct titles, no dead anchors or duplicate explicit anchors). `npm run links` re-run exit 0 after archival.
- **Deferred follow-ups:** Flow-type variant of Suzu Ueshige (ships `normal`-type only); custom activation cut-in / synthesized SFX for crossing the 30,000-point threshold; offline CLI (`engine/game.js`) inline power parity. No new plans were spun out.

- **Date:** 2026-12-28
- **Status:** Completed (archived 2026-12-28)
- **Author:** Main Planner

---

## 1. Context & Goal

Add **Suzu Ueshige** (Himematsu High, Vanguard, registry key `suzu`) as a new `normal`-type
character power across the engine, server, web client, test suites, and living
documentation.

**Definition of Done:** Suzu Ueshige’s dormant-to-awakened passive works identically to the
mechanics specification below, is selectable and displayed cleanly in the web client (using
the existing `ueshige-suzu` card sprite), is documented in the canonical character spec and
repo docs, passes dedicated engine/server/client tests, and passes `npm run check`.

---

## 2. Power Mechanics Specification

### 2.1 Identity & Economy
- **Character:** Suzu Ueshige (Himematsu High, Vanguard)
- **Registry key:** `suzu`
- **Power type:** `normal` — pure passive outside the Flow economy (Flow gauge pinned at
  `0`, no tiers, no arming, no manual activation).
- **Archetype:** Threshold-Triggered Trajectory Shaper (**Explosion — 6–9 Surge /
  Junchan–Chanta**).
- **Engine invariants:** Read-only power hooks — returns draw weights and status only;
  never mutates the pool, hands, scores, or RNG directly. Preserves tile conservation and
  seeded determinism.

### 2.2 Dormant Phase & Activation Threshold
- **Initial state:** Suzu starts the match with **no active power**. While dormant, every
  tile draws at neutral weight (`×1.0`).
- **Threshold counter:** Persists across hands for the entire match and accumulates the
  **total points won by other players** on settled hands:
  - Counts every win where the winner is **not** Suzu — Ron, Tsumo, each winner in a
    Double Ron, and Nagashi Mangan.
  - Ignores Suzu’s own wins and exhaustive-draw noten exchanges.
- **Activation condition:** Once total opponent-won points **strictly exceed 30,000**
  (`> 30,000`), Suzu’s passive activates and remains active for the rest of the match.

### 2.3 Active Draw-Weight Mechanics
Once active, Suzu’s live draws apply three multiplicative weight layers:

1. **High-Number Bias (`6`–`9`):**
   - All number tiles `6`, `7`, `8`, `9` across Manzu, Pinzu, and Souzu receive a base
     draw-weight boost (**`×2.0`**).
   - Tiles `1`–`5` and honors stay at `×1.0` at this layer.
2. **Hand-Advancing Bonus on `6`–`9`:**
   - Any `6`–`9` tile that advances Suzu’s current hand (reduces shanten or completes
     tenpai, accounting for both closed tiles and open/closed melds) receives an additional
     multiplier (**`×2.0`**, stacking with the base bias to **`×4.0`**).
3. **Junchan / Chanta Completion Surge (1-Shanten & Tenpai):**
   - Applies when Suzu’s hand is **1-shanten** or **tenpai** toward **Junchan** (Terminal in
     Each Set) or **Chanta** (Outside Hand):
     - **Meld legality:** Locked melds must be compatible with the target yaku (only
       `123`/`789` sequences and terminal triplets/quads for Junchan; plus honor
       triplets/quads for Chanta). Any incompatible meld disqualifies that target.
     - **Sequence requirement:** Completed hands must include at least one terminal sequence
       (`123` or `789`) so pure Honroutou / Chinroutou hands are not misclassified.
   - Every tile Suzu needs to reach Junchan/Chanta tenpai (at 1-shanten) or complete
     Junchan/Chanta (at tenpai) receives a further multiplier:
     - **1-shanten toward Junchan or Chanta:** **`×2.0`** on needed advancing tiles.
     - **Tenpai toward Junchan or Chanta:** **`×3.0`** on needed winning waits.
   - Stacks multiplicatively with the `6`–`9` and advancing bonuses:
     - Non-`6`–`9` tile needed for Junchan/Chanta (e.g., `1`, `2`, `3`, or honors for
       Chanta): **`×2.0`** (1-shanten) / **`×3.0`** (tenpai).
     - `7`, `8`, or `9` tile that advances the hand and is needed for Junchan/Chanta:
       **`×8.0`** (1-shanten) / **`×12.0`** (tenpai).
     - (`6` can never participate in Junchan or Chanta, so it caps at `×4.0`.)

### 2.4 HUD & Player Feedback
- **Dormant:** Passive pill indicates inactive state and shows progress toward the 30,000
  opponent-won-points threshold.
- **Active:** Passive pill indicates active state and surfaces current mode (general `6`–`9`
  surge, or Junchan / Chanta 1-shanten / tenpai boost).

---

## 3. Execution Order & Parallelism

| Workstream | Can Run In Parallel? | Recommended Role | Focus |
| --- | --- | --- | --- |
| **WS-1: Engine Roster & Unit Tests** | Start first (core contract) | Deep reasoning / engine executor | Implement Suzu’s passive mechanics and comprehensive engine unit tests |
| **WS-2: Server Wiring & Integration Tests** | After WS-1 (or parallel on agreed key `suzu`) | Fast executor | Register roster, ensure Nagashi Mangan settlement reports points, add server test |
| **WS-3: Web Client UI & Client Tests** | Parallel with WS-1 / WS-2 | Fast executor | Wire powers guide, card alias, badge styling, and client tests |
| **WS-4: Character Spec & Docs Sync** | Parallel with WS-2 / WS-3 (reconcile against WS-1) | Fast executor | Add `14_suzu_ueshige.md` and update repo/reference docs |
| **WS-5: Verification & Plan Archival** | Sequential (after WS-1..4) | Main Planner | Run `npm run check`, verify links/parity, archive this plan |

---

## 4. Workstreams

### WS-1: Engine Roster & Unit Tests

**Goal:** Implement Suzu Ueshige’s `normal`-type passive and pin every mechanic with
deterministic unit tests.

**Owned files:**
- `engine/powers/rosters/suzu.js` *(new)*
- `engine/tests/suzu.test.js` *(new)*

**Tasks:**
1. Create `engine/powers/rosters/suzu.js` exporting the `createSuzuHooks` factory and pure
   helpers for high-number detection and Junchan/Chanta shanten & needed-tile evaluation.
2. Implement the persistent opponent-won-points accumulator (`> 30,000` activation), dormant
   neutrality, `6`–`9` base and advancing weights, Junchan/Chanta 1-shanten and tenpai
   surge (closed + open melds), and HUD status/advice strings.
3. Add `engine/tests/suzu.test.js` pinning:
   - Dormant behaviour at `0` and `30,000` opponent points; activation at `30,001+`.
   - Suzu’s own wins ignored; multi-hand opponent wins (Ron, Tsumo, Double Ron, Nagashi
     Mangan) accumulate across hands via persistent state.
   - Base `6`–`9` boost vs neutral `1`–`5` and honors.
   - Advancing `6`–`9` boost vs non-advancing `6`–`9`.
   - Junchan & Chanta 1-shanten and tenpai boosts (closed hands, valid open melds, invalid
     open melds rejected, Honroutou/Chinroutou excluded, stacking on `7/8/9` vs non-`6`–`9`
     completion tiles).
   - Normal-type Flow independence and tile-conservation invariants.

**Verification:**
```bash
node --test engine/tests/suzu.test.js
npm run test:engine
```

---

### WS-2: Server Wiring & Integration Tests

**Goal:** Expose `suzu` on the bridge server and verify end-to-end settlement tracking and
HUD status transitions.

**Owned files:**
- `server/rosters.js`
- `server/table.js`
- `server/test/suzu.test.js` *(new)*

**Tasks:**
1. Register `suzu` in `server/rosters.js` via `loadRoster`.
2. In `server/table.js`, ensure Nagashi Mangan settlement passes the winner’s point total to
   `settlePowerHook` so opponent Nagashi Mangan wins contribute to Suzu’s 30,000-point
   threshold.
3. Add `server/test/suzu.test.js` verifying roster registration, `SetPowers` acceptance, and
   `SuperpowerIndicator` transitioning from dormant (`active: false`) to active
   (`active: true`) once opponent wins exceed 30,000 points across hands.

**Verification:**
```bash
node --test server/test/suzu.test.js
npm run test:server
```

---

### WS-3: Web Client UI & Client Tests

**Goal:** Make Suzu Ueshige selectable in the lobby, documented in the Powers Guide, and
styled consistently on the board.

**Owned files:**
- `web-client/src/components/powers-guide.ts`
- `web-client/src/components/saki-card.ts`
- `web-client/src/styles/power-badge.scss`
- `web-client/src/components/powers-guide.test.ts`
- `web-client/src/components/components.test.ts` *(if roster count/list assertions need updating)*

**Tasks:**
1. Add the `suzu` entry to `POWER_GUIDE_ENTRIES` in
   `web-client/src/components/powers-guide.ts` describing her dormant threshold, `6`–`9`
   surge, and Junchan/Chanta completion boost.
2. Map `suzu` to the existing `ueshige-suzu` sprite in
   `web-client/src/components/saki-card.ts` with a descriptive title.
3. Add a `.power-badge--suzu` border accent in `web-client/src/styles/power-badge.scss`.
4. Update client tests to cover `suzu` in the powers guide and card rendering.

**Verification:**
```bash
npm run test:client
```

---

### WS-4: Character Spec & Documentation Sync

**Goal:** Keep living specs and reference docs in sync with the new character power.

**Owned files:**
- `docs/characters/14_suzu_ueshige.md` *(new)*
- `docs/characters/README.md`
- `docs/references/abilities.md`
- `docs/repo/engine-design.md`
- `docs/repo/protocol.md`

**Tasks:**
1. Author `docs/characters/14_suzu_ueshige.md` following the 7-section template in
   `docs/characters/README.md`, with a unique H1 title and canonical numbers matching WS-1.
2. Add `14. Suzu Ueshige` to `docs/characters/README.md` and update the shipped roster
   coverage note (14 powers: 6 Flow + 8 Normal).
3. Update `docs/references/abilities.md`, `docs/repo/engine-design.md`, and
   `docs/repo/protocol.md` (`SetPowers` list) to include `suzu`.

**Verification:**
```bash
npm run links
```

---

### WS-5: Full Verification & Plan Archival

**Goal:** Confirm workspace-wide green checks and archive this plan per
`docs/guides/documenting.md`.

**Owned files:**
- `docs/plans/2026-12-28-suzu-ueshige-power.md` → `docs/completed-plans/2026-12-28-suzu-ueshige-power.md`
- `docs/plans/README.md`
- `docs/completed-plans/README.md`

**Tasks:**
1. Run `npm run check` and confirm formatting, lint, engine/server/scripts/client tests,
   `tsc` + Vite build, and markdown link/anchor validation all pass.
2. Add a Completion Summary to this plan, move it to `docs/completed-plans/`, update both
   plan index READMEs, and re-run `npm run links`.

**Verification:**
```bash
npm run check
npm run links
```

---

## 5. Out of Scope / Follow-ups

- Flow-type variant of Suzu Ueshige (she ships as `normal`-type only).
- Custom activation cut-in / synthesized SFX for crossing the 30,000-point threshold (can be
  added later if desired).
- Offline CLI (`engine/game.js`) inline power parity.
