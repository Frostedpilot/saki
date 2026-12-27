# Plan: Repo Stabilization, Documentation Sync, and Quick Parity Fixes

## Completion Summary

- **Completed:** 2026-12-27 on branch `a-bunch-of-changes-` (local commits only; nothing pushed).
- **Scope delivered:** WS-1 core docs/README/CI sync; WS-2 all 13 character specs (added `12_saki_miyanaga_normal.md` and `13_yuu_matsumi.md`, reconciled Saki T1–T4 and the abilities catalogue); WS-3 fragment and duplicate-anchor validation in the link checker with 16 link-checker tests; WS-4 daiminkan hooks, registry-derived power allowlist, `HOST` loopback bind with bridge port retries, collision-safe journals and client sprite aliases, plus the review repair for normal Saki's guide copy. Docs are reorganized under `docs/{repo,guides,references,plans,completed-plans,artifacts}/`, and the pre-existing December work (Myeonghwa Choe engine/server/client, Windsong SFX, compact 1080p UI) is committed.
- **`.opencode/` and `opencode.json` cleanup:** intentional and kept. The tracked canonical skill inventory is `.agents/skills` plus `skills-lock.json` (16 locked skills, all present, no `impeccable`); `.opencode/` held only an unlocked OpenCode-specific copy of the impeccable skill/command and `opencode.json` only configured the OpenCode Playwright MCP. No repository script, test, doc link or CI step depends on them.
- **Verification (pre-archive HEAD `c7b0358`):** `npm run check` exit 0 — Prettier clean; ESLint clean; engine 581/581 + selftest 48 checks; server 216/216; scripts 19/19 (16 check-links + 3 verify-journal); client 12 files / 306 tests; tsc + Vite build succeeded; links OK (156 relative links across 40 files, 28 local anchors, 40 distinct titles, no dead anchors or duplicate explicit anchors). `npm run smoke` exit 0 — deterministic seed 42 East 1 hand ran to TSUMO P1 30符3飜 4000点, final scores 23000/29000/24000/24000. `git diff --check` clean. `npm run links` re-run exit 0 after archival.
- **Commits on `a-bunch-of-changes-`:**
  - `af46a92` — feat: add Myeonghwa Choe power, Windsong SFX and compact 1080p UI
  - `cc32072` — docs: reorganize documentation tree and sync it with shipped behaviour
  - `418e17f` — fix: harden markdown link checker for fragments and duplicate anchors
  - `1ba5376` — fix: close server/client power parity and reliability gaps
  - `c7b0358` — chore: remove redundant OpenCode skill copy and config
  - Archival commit — docs: archive the repository stabilization plan (this file's move and summary, plus both plan indexes)
- **Follow-ups:** No new plans were spun out. The deferred items in §4 Out of Scope (reconnect/session resume `KI-25`/`KI-26`, offline CLI power unification, large-file modularization, further audio/asset optimization, remaining design-intent powers, real MJAI subprocess integration) remain future work; open structural risks stay in [`../repo/known-issues.md`](../repo/known-issues.md).

- **Date:** 2026-12-27
- **Branch:** `a-bunch-of-changes-`
- **Status:** Completed (archived 2026-12-27)
- **Author:** Main Planner

---

## 1. Context & Goal

Following a full 4-workspace repository audit (`engine/`, `server/`, `web-client/`, `docs/`)
and live verification (`npm run check`), the codebase is functionally strong (~555 engine
tests, 212 server tests, 304 client tests, 9 script tests), but rapid December 2026
additions (Kuro rework, Yuuki-normal, Takami, Koromo-normal, Myeonghwa Choe, `UsePower`,
1080p compact UI, Windsong SFX) left behind:

1. **Significant documentation drift** across workspace READMEs, `docs/repo/`, `docs/guides/`,
   `docs/references/`, and `CHANGELOG.md`.
2. **Two undocumented shipped character powers** (`saki-normal`, `yuu`) and minor spec
   contradictions.
3. **Silent anchor rot** because `scripts/check-links.mjs` strips `#fragments` and does not
   flag duplicate `<a id="...">` anchors.
4. **Concrete small bugs & parity gaps** in `web-client/` (`saki-card.ts` sprite aliases)
   and `server/` (`daiminkan` power-hook gap, duplicated power allowlist, `0.0.0.0` bind
   causing Windows `EACCES` test flake, same-seed journal overwrite).
5. **Uncommitted in-flight changes** on `a-bunch-of-changes-` that need clean verification
   and commit hygiene.

**Definition of Done:** Every workstream below passes its acceptance criteria,
`npm run check` passes cleanly (including zero Windows port-bind flakes and validated
markdown anchors), and this plan is archived to `docs/completed-plans/`.

---

## 2. Execution Order & Parallelism

Workstreams **WS-1, WS-2, WS-3, and WS-4** have **disjoint file ownership** and can be
delegated to subagents **in parallel**. **WS-5** runs last after WS-1 through WS-4 land.

| Workstream | Can Run In Parallel? | Recommended Subagent Model | Focus |
| --- | --- | --- | --- |
| **WS-1: Core Docs & README Sync** | Yes (parallel with WS-2/3/4) | `Gemini Helium (Medium)` | Fix stale READMEs, `docs/repo/`, `docs/guides/`, `CHANGELOG.md`, CI comments |
| **WS-2: Character Specs & Abilities Sync** | Yes (parallel with WS-1/3/4) | `Gemini Helium (High)` | Add `saki-normal` & `yuu` specs, reconcile `abilities.md` & `01_saki_miyanaga.md` |
| **WS-3: Link & Anchor Checker Hardening** | Yes (parallel with WS-1/2/4) | `Gemini Helium (Medium)` | Upgrade `scripts/check-links.mjs` + tests to validate `#anchors` and duplicate IDs |
| **WS-4: Client & Server Bug / Parity Fixes** | Yes (parallel with WS-1/2/3) | `Gemini Helium (High)` | Fix `saki-card.ts`, `daiminkan` hooks, `room.js` allowlist, `HOST` bind, `journal.js` |
| **WS-5: Verification & Branch Stabilization** | Sequential (after WS-1..4) | Main Planner / `Gemini Helium (Medium)` | Full `npm run check`, diff review, clean commits, archive this plan |

---

## 3. Workstreams

### WS-1: Core Docs & Workspace README Sync

**Goal:** Eliminate every factual contradiction between code and core/workspace docs.

**Owned files:**
- `server/README.md`
- `web-client/README.md`
- `docs/repo/engine-implementation.md`
- `docs/repo/engine-design.md`
- `docs/repo/protocol.md`
- `docs/repo/known-issues.md`
- `docs/repo/architecture-comparison.md`
- `docs/repo/provenance.md`
- `docs/guides/conventions.md`
- `docs/guides/development.md`
- `CHANGELOG.md`
- `.github/workflows/ci.yml` (comments only)

**Tasks:**
1. **`server/README.md`**:
   - Replace references to removed `server/helpers.js` with `engine/helpers.js`.
   - Note that `ROSTERS` lives in `server/rosters.js` (not `server/room.js`).
   - Update chombo documentation: wait-changing ankan after riichi is a mangan penalty + hand replay (not refused); kakan in riichi is refused.
   - Replace `"3 tests"` with accurate test suite description (17 files, `npm run test:server`).
2. **`web-client/README.md`**:
   - Replace "no tests / no test runner" with Vitest (`npm test --workspace web-client`, 12 test files).
   - Update port configuration note: `vite.config.ts` reads `PORT` / `SAKI_BRIDGE_PORT` automatically (no manual edit required).
3. **`docs/repo/engine-implementation.md`**:
   - Reconcile §3.2, §5, and §7.4 with §7.2 and actual code: server enables all 5 abortive draws (`RULES.serverAborts`), implements chombo penalty for wait-changing ankan after riichi, and `applyOkaUma` is not duplicated in `engine/game.js`.
   - Document `--force-abort` in §8.
4. **`docs/repo/engine-design.md`**:
   - Update §7 directory tree to include `hand-driver.js`, `turn-core.js`, `match-flow.js`, `helpers.js`, `selftest.js`, and `koromo-normal.js`.
   - Reconcile shipped roster count to **13** (6 Flow + 7 Normal) across §7 and §8, and verify Yuu Matsumi bias (`2.0`, matching `engine/powers/rosters/achiga.js`).
5. **`docs/repo/protocol.md`**:
   - Verify `Hello` `protocol_version` handling against `server/index.js` and reconcile §3 with `KI-09` / `development.md`.
   - Add `koromo-normal` to §4 `SetPowers` list (all 13 shipped powers).
   - Clarify `SuperpowerIndicatorEvent.gauge` range (raw `0..150` vs percentage `0..100` — verify against `server/table-powers.js` and `web-client/src/components/power-badge.ts`).
6. **`docs/repo/known-issues.md`**:
   - Resolve duplicate `<a id="ki-25">` anchor: keep one `KI-25` and renumber the second (e.g., `KI-26` for deferred reconnect/session resume), updating all references (`server/README.md`, `README.md`, etc.).
   - Fix KI-04 table claiming server is *"tonpuusen only"* (it is Hanchan only, 8 rounds).
   - Verify `A-18` `TurnTimer` default (`5 s` base + `20 s` bank vs `10 s`).
   - Update any stale `docs/...` prose paths to the new `docs/repo/` / `docs/guides/` paths.
7. **`docs/guides/conventions.md`**:
   - Remove opening claim of *"no linter, formatter, `.editorconfig`"*.
   - Remove `server/helpers.js` from §1.
   - Remove *"no Vitest"* from §5.
   - Update §7: pre-hand hooks (`onPreDeal`, `onWallSetup`) are now implemented by 5 normal rosters (`kuro`, `yuuki-normal`, `takami`, `koromo-normal`, `myeonghwa`).
8. **`docs/guides/development.md`**:
   - Remove *"no Vitest"* contradiction in §5.
   - Clarify `SAKI_POWER_SEATS` in §4 by verifying exact parsing in `server/room.js` (power keys vs seat indices).
   - Fix §6 troubleshooting: use workspace root `npm ci` (not per-package `npm ci`) and fix typo `--powers tok i`.
   - Update test count table (or switch to approximate/command-focused wording) to match reality (~555 engine, 212 server, 9 scripts, 304 client).
9. **`docs/repo/architecture-comparison.md` & `.github/workflows/ci.yml`**:
   - Update stale test counts (`475/160`) in §5 and CI comments.
   - Update comment in `.github/workflows/ci.yml` pointing to `docs/repo/known-issues.md`.
10. **`CHANGELOG.md`**:
    - Add an `Unreleased` (or dated Dec 2026) section summarizing post-`1.0.0` additions: Kuro rework, Yuuki-normal, Takami, Koromo-normal, Myeonghwa Choe, `UsePower` manual activation, 1080p/compact UI overhaul, Windsong SFX, and `docs/` reorganization.
11. **`docs/repo/provenance.md`**:
    - Record provenance status (or explicit "source still unverified — audit pending") for `web-client/src/assets/fluffy-stuff.svg` and `web-client/public/images/sakicardsv13.png` cleanly.

**Verification:**
```bash
npm run links
```

---

### WS-2: Character Specs & Abilities Reconciliation

**Goal:** Ensure all 13 shipped character rosters have accurate, canonical specs and that
`docs/references/abilities.md` has zero formatting glitches or contradictions.

**Owned files:**
- `docs/characters/12_saki_miyanaga_normal.md` *(new)*
- `docs/characters/13_yuu_matsumi.md` *(new)*
- `docs/characters/README.md`
- `docs/characters/01_saki_miyanaga.md`
- `docs/references/abilities.md`

**Tasks:**
1. **Create `docs/characters/12_saki_miyanaga_normal.md`**:
   - Read `engine/powers/rosters/saki-normal.js` and `engine/tests/saki-normal.test.js`.
   - Document exact mechanics, constants (`KAN_BIAS_WEIGHT`, `TENPAI_KAN_BIAS_WEIGHT`, etc.), hook wiring, and edge cases using the 7-section template in `docs/characters/README.md`.
2. **Create `docs/characters/13_yuu_matsumi.md`**:
   - Read `engine/powers/rosters/achiga.js` and `engine/tests/achiga.test.js`.
   - Document exact mechanics ("Hot Dams" / Manzu + Chun bias, `MANZU_CHUN_BIAS = 2.0`), hook wiring, and normal-type non-Flow behaviour.
3. **Update `docs/characters/README.md`**:
   - Add `12_saki_miyanaga_normal.md` and `13_yuu_matsumi.md` to the index (13/13 shipped powers covered) and remove the "2 undocumented" warning.
4. **Reconcile Saki (Flow) T1–T4**:
   - Inspect `engine/powers/rosters/kiyosumi.js` and `engine/tests/saki*.test.js` to confirm ground truth on rinshan guarantee vs `W=10.0` weight and T2 exhausted-chain 20% Flow refund.
   - Align `docs/characters/01_saki_miyanaga.md` and `docs/references/abilities.md` with the code.
5. **Clean up `docs/references/abilities.md`**:
   - Fix stripped-number formatting glitches on unimplemented characters (Kana Ikeda `"under ,"`, `"Above ,"`, `"below ("`; Mihoko `"()"`; Ako `"()"`; Atago `"multiplies by ,"` — replace with clean `[unspecified]` phrasing).
   - Fix misnumbered `#### 2.` heading for Saki Normal after `#### 5. Hisa Takei`.
   - Reconcile Yuu Matsumi's ability name ("Hot Dams" vs "Thermal Affinity") across top summary and detailed section.
   - Mention Myeonghwa's Windsong alongside Kuro in the intro `UsePower` example.
   - Link `saki-normal` and `yuu` entries to their new specs (`12_...`, `13_...`).

**Verification:**
```bash
npm run links
```

---

### WS-3: Markdown Link & Anchor Checker Hardening

**Goal:** Make `npm run links` catch broken `#anchors` and duplicate `<a id="...">` tags
so anchor rot never slips past CI again.

**Owned files:**
- `scripts/check-links.mjs`
- `scripts/check-links.test.mjs`

**Tasks:**
1. **Validate `#fragment` anchors** on local relative links (and intra-file `#anchor` links) in `scripts/check-links.mjs`:
   - Extract valid anchor slugs from each target markdown file: GitHub-style heading slugs (`## Heading` → `heading`, lowercased, punctuation stripped, spaces to `-`, deduplicated `-1`/`-2`) plus explicit HTML `<a id="...">` / `id="..."` attributes.
   - Report dead `#fragment` links cleanly alongside dead file links.
2. **Detect duplicate explicit `<a id="...">` anchors** within the same file (would have caught the duplicate `ki-25` anchor in `docs/repo/known-issues.md`).
3. **Add unit tests** in `scripts/check-links.test.mjs` covering:
   - Valid heading anchor and valid `<a id="...">` anchor.
   - Broken `#anchor` on an existing file.
   - Broken intra-file `#anchor`.
   - Duplicate `<a id="...">` in a single file.

**Verification:**
```bash
npm run test:scripts
npm run links
npm run format:check
npm run lint
```

---

### WS-4: Client & Server Bug and Parity Fixes

**Goal:** Close the concrete bugs and parity gaps surfaced during the audit.

**Owned files:**
- `web-client/src/components/saki-card.ts`
- `web-client/src/components/display-components.test.ts` (or `components.test.ts`)
- `server/table-calls.js`
- `server/room.js`
- `server/rosters.js`
- `server/index.js`
- `server/journal.js`
- `server/test/power-wiring.test.js`, `server/test/journal.test.js`, `server/test/bridge.test.js`

**Tasks:**
1. **Fix missing sprite aliases in `web-client/src/components/saki-card.ts`**:
   - Add `'takami': 'shibuya-takami'` and `'yuuki-normal': 'kataoka-yuuki'` to `CHAR_ALIAS` (verify exact class names in `web-client/src/styles/saki-cards.scss`).
   - Add a unit test verifying every power key in `powers-guide.ts` resolves to a valid card sprite class.
2. **Close `daiminkan` power-hook parity gap in `server/table-calls.js`**:
   - Compare `doOpenCall` (`daiminkan` branch) in `server/table-calls.js` against `doOwnKan` in `server/table.js` (`broadcastCall`, `prepareKanDora`, `prepareRinshanDraw`, `enforceDoraOwnership`).
   - Wire the missing hooks safely and add a regression test in `server/test/power-wiring.test.js`.
3. **Deduplicate power allowlist (`server/room.js` vs `server/rosters.js`)**:
   - Derive the valid power set in `onSetPowers` (`server/room.js`) from `ROSTERS` in `server/rosters.js` (plus `null`/empty) instead of maintaining a separate hardcoded array.
   - Clean up the duplicated comment block at the top of `server/rosters.js`.
4. **Fix Windows `EACCES` port-bind flake in `server/index.js`**:
   - Bind `server.listen(PORT, HOST, ...)` where `HOST = process.env.HOST || '127.0.0.1'` (matching what the startup log already prints) so tests and local runs don't collide with `0.0.0.0` excluded ranges on Windows.
   - Ensure `server/test/bridge.test.js` passes reliably.
5. **Prevent same-seed journal overwrite in `server/journal.js`**:
   - Make `fileFor(dir, seed)` collision-safe (e.g., append timestamp or incrementing suffix if `match-<seed>.json` already exists, while keeping existing tests/expectations clean — update `server/test/journal.test.js` accordingly).

**Verification:**
```bash
npm run format:check
npm run lint
npm run test:server
npm run test:client
```

---

### WS-5: Verification, Branch Stabilization & Plan Archival

**Goal:** Verify everything together, stabilize `a-bunch-of-changes-`, and archive this plan.

**Owned files:** All modified files (review/verification only), plus `docs/plans/README.md` and `docs/completed-plans/README.md`.

**Tasks:**
1. Run the full gate: `npm run check` and `npm run smoke`.
2. Review `git status` and `git diff` on `a-bunch-of-changes-` (confirm whether deleting `.opencode/` and `opencode.json` is intentional).
3. Commit cleanly (grouped logically: docs restructure/sync, Myeonghwa + audio + compact UI, bug/parity fixes).
4. Add a **Completion Summary** to this plan, move it to `docs/completed-plans/2026-12-27-repo-stabilization-and-doc-sync.md`, update both plan index READMEs, and re-run `npm run links`.

---

## 4. Out of Scope (Future Plans)

Do **not** pull these into WS-1..WS-5; spin them into dedicated future plans when ready:
- **Reconnect / Session Resume (`KI-25` / `KI-26`)**: Mid-game disconnect recovery on `server/` + `web-client/`.
- **Offline CLI Power Unification**: Migrating `engine/game.js`'s legacy inline `powerDraw()` onto `engine/core.js` + `DynamicPool` + `rosters/`.
- **Modularizing Large Files**: Breaking up `server/table.js` (2,257 LOC), `engine/game.js` (1,483 LOC), and `web-client/src/state/store.ts` (1,007 LOC), plus tightening `any` wire payload types in `web-client`.
- **Audio & Asset Optimization**: Adding SFX beyond Myeonghwa's Windsong and optimizing the 22.5 MB `web-client/public/images/sakicardsv13.png` sprite sheet.
- **Additional Character Powers**: Implementing the remaining ~18 design-intent characters in `docs/references/abilities.md`.
- **Real MJAI Subprocess Integration**: Implementing `MjaiSubprocessEvaluator` in `engine/powers/mjaiAdapter.js`.
