# Turn-loop merge (KI-04, audit item 23)

**Status: merged.** Every deterministic layer is shared, including the pure single-turn
decisions (turn start, discard bookkeeping, own kan, call candidates, call priority) and
the interactive scheduling itself: both front-ends are adapters over `playHand` /
`playTurn`. What remains front-end-specific is I/O, the draw model, character powers and
the settlement shape. This document records the boundary, the intentional divergences
that made a naive merge unsafe, and how the port was phased.

## What "shared" means today

Both front-ends (`engine/game.js` and `server/table.js`) already call the same code for
everything below. A change here cannot land in one side only:

| Layer | Module | Notes |
| --- | --- | --- |
| Rule predicates | `engine/helpers.js` | waits, furiten, ron, bot brains, chis, aborts, nagashi, oka/uma, riichi eligibility |
| Single-turn decisions | `engine/turn-core.js` | turn start/tenhou window, discard + ippatsu bookkeeping, own-kan availability, call candidates, call priority |
| Hand-level driver | `engine/hand-driver.js` | `playHand` / `playTurn` own turn order and the draw→tsumo/kan/riichi/discard→call skeleton; both front-ends are adapters over it, owning only I/O, powers, draw model and settlement |
| Hand transition | `engine/match-flow.js` | `handOutcome` (canonical) and `postHandFlow` (adapter); dealer repeat, honba, kyoku |
| Score arithmetic | `engine/match-flow.js` | `winPayments`, `manganPayment`, `nagashiPayments`, `notenPayments` |
| Abort switch | `engine/match-flow.js` | `abortEnabled` (`RULES.aborts` / `RULES.serverAborts`) |
| Dead-wall layout | `engine/match-flow.js` | `doraIndicatorSlots` |
| Numeric config | `engine/rules-config.js` | both front-ends read it; pinned by `rules-config-parity.test.js` |
| Conservation | `engine/invariants.js` | wanpai-aware audit (server only, behind `SAKI_INVARIANTS`) |

What each adapter still owns is the transport- and presentation-specific half of the same
skeleton:

- **Offline (`game.js cliAdapter`)** — prompts via `readline`/`ask`, the legacy inline
  `powerDraw` rig, printing, and the match-log settlement shape.
- **Network (`table.js Table`)** — the async phase machine around the driver
  (`TURN_ACT → CALL_WINDOW → CALL_DISCARD → ROUND_END`), WebSocket actions through
  `request()`/`submitAction()`, a `DynamicPool` weighted draw, the `engine/powers`
  dispatcher, timers and the wire settlement shape.

That is a deliberate boundary, not unfinished work. Collapsing the adapters further would
mean pretending a blocking CLI and an awaited network phase machine are the same control
model. The port was still a substantial rewrite (roughly 500 lines per side), which is why
it was staged behind the characterisation net.

## Intentional divergences (do not "fix" one side blindly)

These are the places where the drivers behave differently. Each is a rules decision, not a
copy/paste accident. A shared loop must either preserve them as explicit policy or the two
sides must agree on one rule first.

| Area | Offline | Server | Why it exists |
| --- | --- | --- | --- |
| Kyuushu prompt | human may abort or play on | humans auto play on (CPU may abort) | no deal-time prompt exists on the wire |
| Agari-yame / enchousen | dealer is prompted; overtime persisted explicitly | auto-end if dealer leads; overtime exits on rotation | human vs bot match control |
| Powers | inline `powerDraw` rig (kuro/saki/yuuki/koromo/hisa) | `engine/powers` roster + FlowManager | two different feature sets |
| Draw model | pre-shuffled array, `pop()` | `DynamicPool` weighted sampling | deterministic replay vs weightable draws |
| `winBy` shape | `{type, from, wins[], tile, tag}` / `{type:'tsumo', r}` | `{type, from, hits[], tile, flags}` / `{type:'tsumo', seat, ...}` | each is consumed by its own settlement code |
| Turn clock | none (blocks on `ask`) | `turnClockFor` + `turnTimer` (advisory) | CLI vs network |
| Invariants | `assertConserved` after deal/discard | `assertConserved` behind `SAKI_INVARIANTS` | test-time only online |

Anything in that table that changes is a **rules change**, and should be reviewed as one.

The **nagashi dealer** question was resolved in favour of the server's reading: nagashi
mangan is a win, so the dealer repeats only when the dealer is one of the nagashi seats (a
tenpai dealer does *not* also repeat if someone else nagashi'd). `handOutcome` now encodes
that once for both drivers.

The **first-lap aborts** are now ordered identically. Suufon-renda requires that no call
was made, so both drivers check it after the call window — a call on the 4th first-lap
discard voids it. Suucha-riichi is unaffected by the ordering: when all four players are in
riichi, none of them can pon/chi/kan, so the only possible claim is ron, which takes
precedence in both.

The **chombo** is now a penalty on both sides, not a refusal. An ankan after riichi that
changes the waits is declarable: the server marks it (`classifyHumanKan` →
`{kind:'ankan', chombo:true}`), `doOwnKan` warns the offender, does **not** apply the kan,
and settles the same mangan tsumo penalty + replay as `game.js`. Honba is unchanged and
the riichi sticks carry (the shared `handOutcome({kind:'chombo'})` transition). Unknown
wait snapshots fall into the same branch rather than silently legalising the kan.
Kakan-in-riichi is still refused — a riichi hand has no open pon, and `game.js` refuses it
too rather than treating it as a chombo.

The **ippatsu expiry** is now unified as well. The server used to clear ippatsu only on a
call, which could leave it live for the rest of the hand; it now uses the standard
declarer-discard model through `turn-core.resolveDiscard`: the declaring discard itself
does not clear ippatsu, the declarer's next discard does, and any call clears it earlier
(`clearAllIppatsu`). This is a rule change, not a mechanical extraction.

## The adapter boundary that was adopted

The pre-merge design sketch was `playHand(adapter, matchState)`, with the adapter owning
all I/O and the environment:

```
deal()                         -> initial hands, dead wall, indicators
draw(seat, source)             -> tile | null   (source: 'wall' | 'rinshan')
score(seat, flags)             -> scorer result
prompt(seat, request)          -> decision      (CLI readline or WebSocket request)
broadcast(event)               -> void          (console or ev* messages)
applyCall(seat, kind, tiles)   -> void
settle(outcome)                -> applied scores
now() / wait(ms)               -> void          (bot pacing, turn clock)
```

What shipped is finer-grained than that sketch — `playTurn` calls adapter hooks such as
`checkKyuushu`, `startTurn`, `drawTurn`, `chooseTurnAction`, `executeDiscard`,
`resolveCallWindow` and `settle` — but the split is the same. The shared module owns:
turn order, draw → kan/tsumo/riichi/discard, the ron window and its seat ordering, the
call-priority arbitration, kan/rinshan bookkeeping, abort checks, and the hand outcome.
The adapter owns every `await`, every message, and the power/draw model.

The hard part was the **concurrent call window**: the server polls all candidates at once and
resolves early on a ron, while the CLI asks them in seat order. Each adapter exposes that as
`resolveCallWindow`, so the shared driver never needs to know which model is underneath.

## Phased plan (each phase keeps the suite green)

1. **Rule parity first.** Make the two sides agree on every divergence in the table above,
   or mark each as an explicit config policy (`RULES.*`). *Done for the numeric ones:
   `minWallForRiichi`, `maxKan`, `rinshanSlots`; the rinshan temp-furiten clear; the
   agari-yame test (`dealerLeads`); and chombo-as-penalty, now settled through the shared
   `handOutcome` transition.*
2. **Canonical outcome.** `handOutcome({kind, winnerSeats, tenpaiSeats, nagashiSeats,
   dealer})` returns `{honba, keepDealer, kyokuRepeat}`. **Done.** `game.js` calls it directly
   for chombo/abort/win/exhaustive; `server/table.js` keeps its `postHandFlow` call, which
   now delegates to `handOutcome`, so there is one policy. Match-END policy (tobi,
   agari-yame, enchousen) stays at the driver because the CLI prompts and the server does
   not.
3. **Single-turn core.** Extract `beginTurn` / `resolveDiscard` / `resolveCalls` as pure
   functions over a canonical state, still driven by each loop. This is where most of the
   duplication is. **Done.** `engine/turn-core.js` owns `beginTurn` (first-draw/tenhou
   window, last draw, tsumo flags), `resolveDiscard` (first-lap accumulation and ippatsu
   expiry), `kanOptions` (own kan), `callCandidates` (ron/pon/daiminkan/chi) and
   `arbitrateCalls` (priority). Both drivers call it. What remains is the scheduling
   itself: phase 4.
4. **Shared driver.** One `playHand(adapter)` and two thin adapters. **Done:** both
   front-ends use `playHand` *and* `playTurn`. `game.js` supplies `cliAdapter` (prompts,
   `powerDraw`, printing, settlement shape) and `Table` supplies the server adapter
   (events, timers, power hooks, wire settlement).
5. **Clean up the old shape.** The inline loops are gone — phase 4d replaced the CLI turn
   body with `cliAdapter`. The source-scan guards stay, but their job has narrowed: they
   pin each adapter to `turn-core` / `hand-driver` instead of checking two copies against
   each other.

Phases 1–3 were incremental and reviewable. Phase 4 was the 2–3 day rewrite; it landed
on its own branch and, in the event, changed no rule — the only behavioural difference
found was hand-index preservation in the CLI's discard.

## Decision

Everything deterministic is merged: the hand outcome, the single-turn decisions, the
ippatsu rule and the turn scheduling itself. The adapters stay separate because they
encode genuinely different control models (blocking CLI vs awaited network phases) and a
few declared differences (powers, draw model, settlement shape). If a specific divergence
is wrong, fix that rule in `turn-core` / `hand-driver` / `match-flow` rather than in one
adapter — the parity guards in `engine/tests/rules-config-parity.test.js` and the
`hand-driver` tests protect that boundary.

See also: [KI-04](known-issues.md#ki-04), [conventions §4.3](../guides/conventions.md).
