# Documentation index

Saki's documentation is organized by purpose under `docs/` so you always know **where a
doc lives** and **which document to believe** when two disagree. For the full
documentation and planning workflow, see
[`guides/documenting.md`](guides/documenting.md).

## Folder map

| Folder | Contents |
| --- | --- |
| [`repo/`](repo/README.md) | Core technical specs: architecture, engine design & implementation, protocol v6, turn-loop merge, known issues, provenance |
| [`characters/`](characters/README.md) | Canonical per-character power specs (`01_`–`14_`, matching `engine/powers/rosters/`) |
| [`guides/`](guides/README.md) | Actionable how-to guides: documentation workflow, local development, coding conventions |
| [`plans/`](plans/README.md) | Active implementation plans for delegation to subagents |
| [`completed-plans/`](completed-plans/README.md) | Archived plans moved here after completion and verification |
| [`artifacts/`](artifacts/README.md) | Point-in-time reports, audits, benchmarks, diagrams, and playtest logs |
| [`references/`](references/README.md) | Non-implementation references: full design-intent power catalog, franchise lore, upstream reference notes |

---

## Authority order

When two documents disagree, resolve it in this order:

1. **The code.** Then the test that pins it.
2. **[`characters/NN_*.md`](characters/README.md)** — per-character specs. Most carefully
   maintained; match the roster constants in `engine/powers/rosters/`.
3. **[`repo/`](repo/README.md)** — architecture, protocol, engine design/implementation,
   and `known-issues.md`.
4. **[`guides/`](guides/README.md)** — setup, conventions, and documentation rules.
5. **[`references/abilities.md`](references/abilities.md)** — **design intent, not
   current behaviour** for unimplemented characters.

---

## Quick links

### Core repository documents ([`repo/`](repo/README.md))

| Doc | Authority | Notes |
| --- | --- | --- |
| [`../README.md`](../README.md) | current | Quick start, layout, rules-variant table |
| [`repo/protocol.md`](repo/protocol.md) | current | Protocol v6 wire contract |
| [`repo/known-issues.md`](repo/known-issues.md) | current | Structural fragility register + doc rot |
| [`repo/provenance.md`](repo/provenance.md) | current | Pinned upstream WASM build + third-party art provenance |
| [`repo/turn-loop-merge.md`](repo/turn-loop-merge.md) | current | Shared `hand-driver` / `turn-core` / `match-flow` boundary |
| [`repo/architecture-comparison.md`](repo/architecture-comparison.md) | current | Ours vs upstream `riichi_advanced` + phase status |
| [`repo/engine-implementation.md`](repo/engine-implementation.md) | current | How a game runs end to end (server parity synced: aborts, chombo, oka/uma) |
| [`repo/engine-design.md`](repo/engine-design.md) | design | The 6 primitives, Flow economy, lifecycle |

### Guides ([`guides/`](guides/README.md))

| Doc | Notes |
| --- | --- |
| [`guides/documenting.md`](guides/documenting.md) | Folder rules, authority order, planning & archiving workflow |
| [`guides/development.md`](guides/development.md) | Setup, run flags, test matrix, env vars, troubleshooting |
| [`guides/conventions.md`](guides/conventions.md) | Code style, module boundaries, adding a character, commits |

### Character documents ([`characters/`](characters/README.md))

All 14 shipped powers have canonical specs (`01_saki_miyanaga.md` through
`14_suzu_ueshige.md`), including `12_saki_miyanaga_normal.md` for `saki-normal`,
`13_yuu_matsumi.md` for `yuu` (Yuu Matsumi, `engine/powers/rosters/achiga.js`) and
`14_suzu_ueshige.md` for `suzu` (Suzu Ueshige, `engine/powers/rosters/suzu.js`).

### Reference documents ([`references/`](references/README.md))

| Doc | Notes |
| --- | --- |
| [`references/abilities.md`](references/abilities.md) | Full cast catalog — 14 implemented, ~18 design intent |
| [`references/saki-characters.md`](references/saki-characters.md) | Franchise lore and full cast (not an implementation doc) |
| [`references/reference-riichi-advanced.md`](references/reference-riichi-advanced.md) | Notes on the upstream Elixir/Rust/Z3 engine (cites gitignored `reference/`) |

---

## Reconciled: `abilities.md` vs the character specs

The character specs describe a post-redesign pass that `abilities.md` originally missed.
If you find a discrepancy between `abilities.md` and a spec, **the spec still wins** —
treat it as a bug and fix `abilities.md`.

| Mechanic | Was (pre-redesign) | Now — spec + code |
| --- | --- | --- |
| Saki — passive tolerance | within +20% of start score | **within 1500 pts** of 25,000 (`01`, `kiyosumi.js`) |
| Saki — defensive Flow bonus | +20% | **+50% bonus** → +3.0% instead of +1.5% (`01`) |
| Saki — triplet draw weight | +15% | **×1.35** (`01`) |
| Nodoka — max-ukeire bonus | gauge doubles | **+3.5%**, not +1.5% (`02`) |
| Nodoka — T1 duration | next 2 turns | **next 3 draws** (`02`) |
| Nodoka — T2 | 90%-accurate, grants Ron immunity | **intersection of 100% safe tiles**, no Ron immunity (`02`) |
| Nodoka — T4 multiplier | *(missing)* | **×4.0** (`02`) |
| Yuuki — East/South flow | +50% / −50% | **+3.0% / +0.75%** (`03`) |
| Yuuki — speed-tile weight | +25% | **+30%** (`03`) |
| Yuuki — turn clock | 4 s | **6 s** (`03`, `engine-design.md`) |
| Yuuki — T1 window | turns 1–6 | **turns 1–5** (`03`) |
| Yuuki — T4 | 75% forced opponent deal-in | **redesigned out** ("No Mind Control", `03`) |
| Koromo — T1 window | 2 s turn decision | **5 s threshold, −5% Flow/sec** (`06`) |
| Koromo — T3 wall gate / multiplier | 15 tiles / *(missing)* | **≤20 tiles / ×2.5** (`06`, `koromo.js`) |
| Koromo — T4 wall gate | *(missing)* | **≤14 tiles** (`06`, `koromo.js`) |
| Hisa — hell-wait multiplier | *(missing)* | **×3.0** (`05`) |
| Hisa — T1 | declares a "Bluff Riichi" | **redesigned out** — "Phantom Intimidation", no Riichi (`05`) |
| Hisa — T3 | 75% | **70%** (`05`) |
| Hisa — T4 | wall <20, 1000-pt cap, 2 furiten rotations, Haitei 90% | **wall <25, 50% mitigation, 4 s timer, Haitei 85%** (`05`, `hisa.js`) |
| Mako — flow ramp | +15%/turn from T7 | **+2.5% at T7, +0.5%/turn** (`04`) |
| Mako — Spectacle Removal | −15% def / +30% read | **−10% def / +35% read** (`04`) |
| Yuu Matsumi | "Thermal Affinity" | **"Hot Dams"** (Manzu + Chun), `MANZU_CHUN_BIAS = 2.0` (`achiga.js`) |
