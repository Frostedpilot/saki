# Completed Plans

Archive of finished implementation plans moved from [`../plans/`](../plans/) after all tasks and verification gates passed.

## Archiving rules

- Move the plan file here with `git mv docs/plans/<file>.md docs/completed-plans/<file>.md`.
- Add a brief **Completion Summary** at the top of the plan (completion date, verification results, and any follow-up items spun out into new plans or [`../repo/known-issues.md`](../repo/known-issues.md)).
- Update the tables in [`../plans/README.md`](../plans/README.md) and this file.

## Archive

| Plan | Completed | Scope / summary |
| --- | --- | --- |
| [`2026-12-27-repo-stabilization-and-doc-sync.md`](2026-12-27-repo-stabilization-and-doc-sync.md) | 2026-12-27 | Repo stabilization, documentation sync and quick parity fixes: docs reorganized under `docs/{repo,guides,references,plans,completed-plans,artifacts}/`; all 13 shipped powers documented; link checker hardened for fragments and duplicate anchors; daiminkan/journal/HOST/allowlist/sprite parity fixes; Myeonghwa, Windsong audio and compact 1080p UI committed. Verified with `npm run check` and `npm run smoke`. |
| [`2026-12-28-suzu-ueshige-power.md`](2026-12-28-suzu-ueshige-power.md) | 2026-12-28 | Suzu Ueshige (`suzu`) normal-type power: persistent opponent-won-points counter activating strictly above 30,000, dormant neutral draws, 6–9 ×2.0 base / ×4.0 advancing weights, Junchan/Chanta ×2.0/×3.0 stacked (×8.0/×12.0) boosts, HUD modes; engine roster + 18 tests, server wiring + 6 tests, web client guide/card/badge + tests, canonical spec and 14-power docs sync (6 Flow + 8 Normal). Verified with `npm run check` and `npm run links`. |
| [`2026-12-29-table-call-furiten-ui-fixes.md`](2026-12-29-table-call-furiten-ui-fixes.md) | 2026-12-29 | Bugfix round: physical red-five vs normal-five chi options, furiten/ron diagnostics + persistent FURITEN badge, center score bands, 0.7× called melds at each calling player's right corner with inward continuation, responsive HUD/action-bar/log clearance, and side-tile rotation. Verified with `npm run check` and live browser stress checks at four viewports. |
