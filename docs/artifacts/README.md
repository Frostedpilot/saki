# Documentation Artifacts

Persistent outputs generated during research, audits, testing, and planning — kept out of the repo root and separate from canonical specifications.

## What belongs here

- Codebase audit reports, gap analyses, and architecture snapshots
- Performance benchmarks, simulation sweeps (e.g., 600-seed abort sweeps), and balance tables
- Diagrams, UI screenshots, before/after captures, and playtest/replay summaries

## Naming & hygiene

- Prefix time-bound artifacts with `YYYY-MM-DD-<topic>.md` (or group multi-file artifacts in a dated subfolder `YYYY-MM-DD-<topic>/`).
- Every markdown file here must have a **unique H1 title** (enforced by `npm run links`).
- Do **not** commit large raw binaries (videos, multi-MB dumps) unless tracked intentionally; prefer compact markdown tables, SVG/Mermaid diagrams, or compressed PNGs.
- Artifacts are **point-in-time evidence**, not living specs — see [`../guides/documenting.md`](../guides/documenting.md).
