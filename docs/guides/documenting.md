# Documentation and Planning Guide

This guide defines how documentation, implementation plans, and artifacts are organized,
authored, and kept in sync across `saki`.

---

## 1. Folder Structure

All repository documentation lives under `docs/` and is split by purpose so human
contributors and AI agents can immediately tell **living specs** apart from **plans**,
**background notes**, and **point-in-time artifacts**:

| Folder | Purpose | Living or Point-in-Time? |
| --- | --- | --- |
| [`docs/README.md`](../README.md) | Top-level documentation hub and authority order | Living |
| [`docs/repo/`](../repo/README.md) | Core technical specs: architecture, engine design/implementation, wire protocol, turn-loop boundary, known issues, provenance | Living |
| [`docs/characters/`](../characters/README.md) | Canonical per-character power specifications (`NN_<name>.md`) | Living (canonical) |
| [`docs/guides/`](README.md) | Actionable how-to guides: development setup, coding conventions, and this documentation guide | Living |
| [`docs/plans/`](../plans/README.md) | Active implementation plans authored by the planner for delegation | Active workflow |
| [`docs/completed-plans/`](../completed-plans/README.md) | Archived plans moved here once all tasks and checks pass | Historical archive |
| [`docs/artifacts/`](../artifacts/README.md) | Audits, benchmarks, simulation sweeps, diagrams, screenshots, playtest logs | Point-in-time evidence |
| [`docs/references/`](../references/README.md) | Non-implementation references: full design-intent power catalog, franchise lore, upstream reference engine notes | Reference (non-authoritative) |

> **Why `docs/references/` (plural)?** Root `reference/` is gitignored (for optional
> local clones of upstream `riichi_advanced`) and skipped by `scripts/check-links.mjs`.
> Using `docs/references/` ensures CI link-checking still covers every file inside it.

Workspace-local READMEs (`README.md`, `server/README.md`, `web-client/README.md`,
`web-client/PRODUCT.md`) stay at their package roots and summarize package-specific entry
points, commands, and links back into `docs/`.

---

## 2. Authority Order (Source of Truth)

When two documents disagree, resolve the conflict in this order:

1. **The code** — and the tests that pin its behaviour.
2. **[`docs/characters/NN_*.md`](../characters/README.md)** — canonical per-character specs (must match `engine/powers/rosters/`).
3. **[`docs/repo/`](../repo/README.md)** — technical architecture, protocol, and rule specs.
4. **[`docs/guides/`](README.md)** — setup, conventions, and workflow guides.
5. **[`docs/references/`](../references/README.md)** — design intent, lore, and upstream notes (never authoritative over code or canonical specs).
6. **[`docs/artifacts/`](../artifacts/README.md)** and **[`docs/completed-plans/`](../completed-plans/README.md)** — historical snapshots; do not treat as current behaviour without checking the code.

---

## 3. Rules for Writing & Updating Docs

Follow these rules whenever you add or edit documentation:

1. **Unique H1 title per file.** `npm run links` (`scripts/check-links.mjs`) rejects any
   two markdown files that share the exact same `# Title`. Every subfolder `README.md`,
   plan, and artifact must have a distinct H1.
2. **Cite symbols, not line numbers.** Line numbers go stale on the next refactor. Write
   `` `server/table.js` `resolveCallWindow` `` instead of `server/table.js:142`.
3. **Avoid hardcoding fragile counts.** Prefer pointing to the command (`npm test`) or
   module directory (`engine/powers/rosters/`) instead of repeating exact test counts in
   multiple docs. If you do state a count, update it in the same PR that changes it.
4. **Update docs in the same PR as code changes:**
   - New character power → add `docs/characters/NN_<name>.md`, update
     `docs/characters/README.md`, `docs/repo/protocol.md`, `docs/repo/engine-design.md`,
     and `docs/references/abilities.md`.
   - Wire protocol change → update `docs/repo/protocol.md`.
   - Rule or architecture change → update `docs/repo/engine-implementation.md` /
     `docs/repo/turn-loop-merge.md` and close/update any item in `docs/repo/known-issues.md`.
   - Notable user-facing or milestone change → add an entry to [`CHANGELOG.md`](../../CHANGELOG.md).
5. **Keep links relative and valid.** Always run `npm run links` after moving, renaming,
   or editing any markdown file.
6. **Do not reuse HTML anchor IDs.** Never place two `<a id="...">` tags with the same ID
   in one file (e.g., keep `KI-NN` numbers strictly unique in `docs/repo/known-issues.md`).

---

## 4. Planning Workflow (`plans/` → `completed-plans/`)

Plans are written by the main planner so implementation work can be delegated cleanly to
subagents without overlapping edits or ambiguous scope.

### Creating a plan
1. Create `docs/plans/YYYY-MM-DD-<short-slug>.md` with a unique H1 title.
2. Register the plan in [`docs/plans/README.md`](../plans/README.md).
3. Include these sections in every plan:
   - **Context & Goal** — why this plan exists and what "done" looks like.
   - **Workstreams** — independent tracks with:
     - **Priority & Dependencies** (which tracks can run in parallel vs. sequentially)
     - **Recommended Model / Role** (e.g., fast executor vs. deep reasoning)
     - **Owned Files** (explicit file list so parallel subagents never conflict)
     - **Tasks** (concrete, verifiable bullets citing symbols/paths)
     - **Verification** (exact commands and acceptance criteria)
   - **Out of Scope / Follow-ups** — prevents subagent scope creep.

### Completing and archiving a plan
Once every workstream is implemented and verified (`npm run check` passes):
1. Add a **Completion Summary** at the top of the plan (date, commit/branch, verification
   output, and any deferred follow-ups).
2. Move it with git:
   ```bash
   git mv docs/plans/<file>.md docs/completed-plans/<file>.md
   ```
3. Remove it from [`docs/plans/README.md`](../plans/README.md) and add it to
   [`docs/completed-plans/README.md`](../completed-plans/README.md).
4. Run `npm run links` to confirm no broken references remain.

---

## 5. Artifacts Workflow (`artifacts/`)

Store point-in-time outputs in [`docs/artifacts/`](../artifacts/README.md):
- Codebase audits, balance/simulation tables, benchmark runs, diagrams, and playtest logs.
- Name files `YYYY-MM-DD-<topic>.md` (or group multi-file sets in `YYYY-MM-DD-<topic>/`).
- Link to artifacts from plans or `known-issues.md` as evidence, never as a replacement for
  a living spec in `docs/repo/` or `docs/characters/`.

---

## 6. Verification Checklist

Before finishing any documentation change:

```bash
npm run links          # verify all relative links resolve and all H1 titles are unique
npm run format:check   # verify formatting on tracked code/config files
```
