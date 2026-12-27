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
