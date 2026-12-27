# Repository Documents

Core technical specifications, architecture decisions, wire contracts, and structural registers for `saki`.

| Document | Topic |
| --- | --- |
| [`architecture-comparison.md`](architecture-comparison.md) | Why this design over upstream `riichi_advanced` + 5-phase implementation status |
| [`engine-design.md`](engine-design.md) | The 6-primitive power framework, Schrödinger's Wall, Flow vs. Normal economy |
| [`engine-implementation.md`](engine-implementation.md) | End-to-end pure riichi rules walkthrough (tiles, scoring, turn loop, aborts) |
| [`protocol.md`](protocol.md) | WebSocket bridge wire contract (`riichi_mahjong_rs` protocol v6 + Saki extensions) |
| [`turn-loop-merge.md`](turn-loop-merge.md) | Shared `hand-driver` / `turn-core` / `match-flow` boundary between CLI and server |
| [`known-issues.md`](known-issues.md) | Structural fragility register, doc-rot history, and audit log |
| [`provenance.md`](provenance.md) | Vendored upstream WASM build pin and third-party art provenance |

See [`../guides/documenting.md`](../guides/documenting.md) for how to maintain these documents and resolve authority conflicts.
