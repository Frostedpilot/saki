# Engine Implementation — How a Real Game Runs

Scope: pure riichi core only. Character rosters (`engine/powers/rosters/*`) are
intentionally omitted here; see `docs/references/abilities.md` for those.

> **Citation style.** This document refers to code by **file and symbol name**, not by
> line number. The previous revision carried ~40 `file.js:123` citations that went stale
> the moment code moved. If you need coordinates, read the file.

There are two implementations of the same rules. They share helpers and
libraries, but have different wall models:

| Layer | Files | Wall model | Used by |
|---|---|---|---|
| Offline reference game | `engine/game.js`, `engine/cli.js` | Pre-shuffled 136-array, `wall.pop()` | CLI demo, `--selftest`, rule truth |
| Modular match core | `engine/core.js`, `engine/tiles.js`, `engine/scoring.js`, `engine/rng.js`, `engine/powers/dynamicPool.js`, `engine/powers/index.js`, `engine/powers/flowManager.js`, `engine/powers/trajectoryPlanner.js` | `DynamicPool` inventory + weighted sample | `server/table.js` `Table` (network game) |
| Netplay glue | `server/table.js`, `server/room.js`, `engine/helpers.js`, `server/protocol.js` | Delegates draws to `core.executeDrawStep` | Real client matches |
| Reused rule math | `riichi` (yaku/score), `syanten` (shanten/hairi) npm packages | — | Both layers |

`engine/helpers.js` is an explicit extract of `engine/game.js` logic so the
server reuses identical waits/furiten/bot/kuikae code.

---

## 1. Tiles, RNG, scoring primitives

### 1.1 Tile codes — `engine/tiles.js`

- 34 normalized kinds: `1m–9m, 1p–9p, 1s–9s, 1z–7z` (`KINDS`).
- Physical pool is 136 tiles: 4 copies per kind, except one `5m/5p/5s` is
  replaced by aka `0m/0p/0s` (`POOL_KINDS`, plus `fullCounts()` for the
  carve-out counts).
- `norm` / `akaToFive`: `0x -> 5x`. All comparisons that should ignore red
  fives use `norm` / `same`.
- `fullCounts()` returns the conservation baseline the audit checks against.
- `toCounts(hand)` converts to `[[m x9],[p x9],[s x9],[z x7]]` for `syanten`.
- `toHandStr(hand)` serializes to `riichi`-lib form (`111m22p...`).
- `DORA_NEXT`: indicator -> actual dora (wraps `9->1`, `7z->1z`).
- `isSimple` / `isTerminalOrHonor` are small classifiers.

`engine/game.js` **imports** these from `./tiles` (it no longer duplicates them —
that dedup was completed; see `architecture-comparison.md` §5). `engine/cli.js`
keeps no copy of them: it is a 38-line `eval`-only wrapper around `riichi`.

### 1.2 RNG — `engine/rng.js`

- `mulberry32(seed)` deterministic PRNG.
- `RNG` wrapper with `next() / int(n) / fork(salt)` and a call counter.
- `createRNG(seed)`: seeded `RNG`, or a `Math.random` shim when seed is null.
- `core.createMatchState({seed})` threads one `RNG` through the whole hand, so
  same seed + same inputs = same deal and draws. `engine/game.js` now does the
  same: `--seed N` creates one RNG per match, reachable as `ctx.rng` and passed
  to `buildWall`, `powerDraw` and the bot brains. It no longer replaces
  `Math.random`.

### 1.3 Scoring wrapper — `engine/scoring.js`

`scoreHand(closed, melds, winTile, isTsumo, ctx)`:

1. Build string: `toHandStr(closed)` + `+meld` per meld + `+winTile` if ron +
   `+d<dora...>` if any dora.
2. Build extra flags: `t` (tenhou) + `w` (double riichi) / `r` (riichi) +
   `i` (ippatsu) + `k` (kan/rinshan/chankan) + `h` (haitei/houtei) +
   `{bakaze}{jikaze}`.
3. `new Riichi(str)`, `disableHairi()` (lib hairi is ~7000x slower; engine uses
   `syanten` directly), `calc()`.

Important: the lib returns `isAgari=true` for any complete shape even with no
yaku. Both game layers therefore require `r.yakuman > 0 || r.han >= 1`
(`Table.isAWin` in `server/table.js`; the `tsumoOk` / `tryRon` gates in
`engine/game.js`). Overtime adds `minHan=2` (see §7).

`shantenOf` / `hairiOf` in `engine/helpers.js` are thin
`syanten(toCounts(hand))` wrappers that return `99` / `{}` on throw.

---

## 2. Wall, dead wall, deal

### 2.1 Offline wall — `engine/game.js` `buildWall`

```js
buildWall() // 4x each of 34 kinds, swap one 5m/5p/5s -> 0m/0p/0s, Fisher-Yates
```

- `const dead = wallFull.splice(0, 14)` becomes the wanpai. The layout is
  documented in the comment directly above it: `dead[0..3]` = rinshan
  replacement tiles, dora indicators at `dead[4,6,8,10,12]`, ura indicators at
  `dead[5,7,9,11,13]`.
- `doraInd = [dead[4]]`, `uraInd = [dead[5]]`; `revealKanDora()` pushes
  `dead[4+kanCount*2]` / `dead[5+kanCount*2]`.
- `baseDora()` maps `doraInd` through `DORA_NEXT`.
- Deal: 13 tiles each in dealer order — a double `for k<13, for i<4` pushing
  `wall.pop()` into `P[(dealer+i)%4].hand`.

### 2.2 Modular wall — `engine/core.js` + `engine/powers/dynamicPool.js`

- `createMatchState({seed, nSeats})`: creates `rng`, `pool = DynamicPool.full(rng)`,
  `flow`, empty `players`, `deadWall = []`.
- `setupDeadWall(state)`: 14 uniform `pool.sample()`s.
- `dealHands(state)`: 13 rounds over seats.
- After setup + deal: `pool.total() == 70` (`136-14-52`), asserted in tests.
- `DynamicPool.sample(weights)`:
  `P(t) = count[t]*W(t) / sum(count[k]*W(k))`. Tiles with count 0 can never be
  drawn; `W == 0` excludes a tile. `weights` is a map or `(tile)=>multiplier`.
- `reveal` / `decrement` remove a copy; throws on drawing an exhausted tile
  (conservation violation).
- `reserveSlot` / `takeSlot` bind a tile to a named slot (rinshan/haitei
  mechanism); `core.exchangeDeadWallSlot` / `core.sampleRinshan`
  do the physical wanpai swap while keeping the dead wall exactly 14 tiles.
- `audit(partitions)` checks hands + discards + melds + dead + live ==
  `fullCounts()`; used in long-horizon tests.

The server uses this path: `core.createMatchState`, `core.setupDeadWall`,
`core.dealHands`, then `core.executeDrawStep(seat, state)` every turn
(`Table` constructor and `Table.playTurn` in `server/table.js`).

---

## 3. Match loop and turn calculation

### 3.1 Outer loop — `engine/game.js` `main`

State: `scores=[25000 x4]`, `dealer=0`, `honba=0`, `riichiCarry=0`
(riichi sticks in points), `overtime=false`, per-kyoku `ctx`.

- `KYOKU_N`: the `--kyoku` flag, `4` = tonpuusen, `8` = full hanchan.
- `bakazeOf(kyoku)`: `kyoku<4 ? East : South`; `jikazeOf(p) = ((p-dealer+4)%4)+1`
  is a per-kyoku closure over `dealer`.
- `for kyoku in 0..KYOKU_N-1`: build wall, dead wall, deal, kyuushu check
  (§6), then the inner turn loop.
- `turn` starts at `dealer`; normal advance is `turn=(turn+1)%4`. A successful
  pon/daiminkan/chi instead sets `turn=(caller+1)%4` and `continue`s, skipping
  the normal advance (three separate sites in the call branches).
- Bookkeeping per kyoku: `rinshanIdx`, `kanCount`, `kansBy[4]`, `callsMade`,
  `drawsThisKyoku`, `firstLapDiscards`, `fourRiichiPending`.
- `drawsThisKyoku` + `callsMade` + `me.discards/melds` lengths jointly define
  "first turn" for double riichi / tenhou / chihou.

### 3.2 Server equivalent — `server/table.js` `Table`

`Table.run()` loops `playOneHand()` until `kyoku == totalRounds` (full hanchan: 8 rounds, East + South).
`playOneHand()` builds seeded `state`, registers powers, deals, then loops
`playTurn(turn)` until `poolTotal() == 0` or a win object returns.
`keepDealer` / `honba` / `kyoku--` replay logic mirrors `game.js` (§7), including the
abortive draws, chombo and nagashi paths (server detections are gated by
`RULES.serverAborts` through `MF.abortEnabled`; all five are enabled — see §7.2).
`resolveCallWindow` returns `{end:false,next}` or `{end:true,winner,winBy}`.

---

## 4. Draw → tsumo → discard

Per turn (`engine/game.js` turn body; `Table.playTurn` in `server/table.js`):

1. Temp furiten clears on your own draw — **but only when you are not riichi**:
   `if (!me.riichi && !me.doubleRiichi) me.tempFuriten = false;` in `game.js`,
   and `H.clearTempFuritenOnDraw(me)` in `table.js`. Permanent furiten while
   riichi is correct standard behaviour and is pinned by
   `engine/tests/furiten-riichi.test.js`. (An earlier revision of this document
   described this as an open bug; it was fixed.)
2. `ctx.jikaze = jikazeOf(turn)`.
3. `turnStart = TC.beginTurn(me, { callsMade, drawsThisKyoku, wallLeft:
   wallFull.length })`; `isLastDraw = turnStart.isLastDraw`.
4. `t = wall.pop()` (offline) or `core.executeDrawStep(seat, state)` (server:
   trajectory → `computeDrawWeights` → `pool.sample` → push to hand →
   `onPostDraw`). Returns `null` when empty → hand ends.
5. `me.hand.push(t)`; `firstDrawOfKyoku = turnStart.firstDraw` (closed hand, no
   calls, `drawsThisKyoku<=4`).

### 4.1 Kan declaration on the drawn turn (§5 covers resolution)

- Detect `ankanTile` (any normalized kind with count 4 in hand) and `ponUp`
  (existing pon meld + 4th copy in hand).
- Gate: `kanCount<4 && rinshanIdx<4`.
- Bots: ankan with p=0.5 (skipped if it would change riichi waits), kakan with
  p=0.35. Server bots use `decide.next()` with the same probabilities in
  `Table.botDecision`.
- Humans are prompted; illegal riichi-changing ankan warns and can become
  chombo.

### 4.2 Tsumo check — `engine/game.js` `tsumoOk` / `tsumoWin`

Build `tsumoFlags` from `turnStart.tsumoFlags`, then set
`riichi/doubleRiichi/ippatsu`, `kanFlag=afterKan`, `lastFlag=turnStart.tsumoFlags.last
&& !afterKan`, `tenhou=turnStart.tsumoFlags.tenhou && !afterKan`.
`scoreHand(hand, melds, t, true, flags)`; win requires
`isAgari && (yakuman>0 || han>=minHan)` where `minHan` is 2 in overtime
(ryanhan-shibari) and 1 otherwise, computed once per kyoku. Humans confirm;
bots always declare (offline) or via `wantTsumo` (server). Win path calls
`tsumoWin()`, which **rescores** with `finalDoraFor()` (ura added only for riichi
winners) and re-derives tenhou through the same `TC.beginTurn` call with
`!rinshan`.

### 4.3 Discard + riichi

- Discard index: human input or `botDiscard(hand, riichiLocked, banned)` in
  `engine/helpers.js`: if riichi-locked, tsumogiri (`hand.length-1`);
  else 15% random, else argmin shanten over unique discards.
- Riichi gate, checked **before** the cut using the same `di` (avoids
  epsilon-random disagreement): closed hand, some discard leaves 0-shanten,
  `canRiichi(score, wallLeft)` = `score>=1000 && wallLeft>=4`
  (`engine/helpers.js`), probability 0.45 (or 1.0 with `--riichi-always`).
  Humans confirm; `declareRiichi()` sets
  `riichi/doubleRiichi(first-turn)/ippatsu/ippatsuJustDeclared`, subtracts 1000
  pts to `riichiPool`, snapshots `riichiWaits` via `getWaits`, and arms
  `fourRiichiPending` when all four are riichi.
- After the cut: `turn-core.resolveDiscard` keeps ippatsu on the declaring
  discard (`ippatsuJustDeclared`) and clears it on the declarer's next
  discard. The server uses the same reducer.
- `isHoutei = wallFull.length == 0` is captured for the following ron check.
- Server validates the same rules in `Table.validateAct`: open hand cannot
  riichi, tenpai discard required, riichi player may only tsumogiri, tile must
  be in hand.

---

## 5. Kan, rinshan, dora, chankan

All three kan types share: `revealKanDora()`, `callsMade++`,
`clearAllIppatsu(P)` (any call kills everyone's ippatsu), `kansBy[seat]++`,
suukaikan check, rinshan draw `dead[rinshanIdx++]`, rinshan tsumo check with
`kanFlag=true`.

| Kind | Trigger | Tiles moved | Notes |
|---|---|---|---|
| Ankan (closed) | 4 copies in hand after draw | 4 hand tiles → `{open:false,type:'kan'}` meld | Kokushi-only chankan exception checked first: closed 13 + no melds + `国士無双` yaku only |
| Kakan (added) | pon meld + 4th copy drawn | 1 hand tile appended to pon, `type='kan'` | Full `collectRon(chankan)` **before** upgrading; 3 hits = abort, else wins immediately |
| Daiminkan (open) | Opponent discard + 3 copies in hand | 3 hand tiles + discard → `{open:true,type:'kan'}` | Offered in the pon branch when `nSame>=3`, bot p=0.25; consumes the discard (`me.discards.pop()`) |

- `isSuukaikanAbort(kansBy)`: total>=4 and not all by one player → abortive
  draw (`engine/game.js` `isSuukaikanAbort`, mirrored in `engine/helpers.js`).
  Solo quad continues with a log line.
- Rinshan win calls `tsumoWin(..., rinshan=true)`; else fall through to the
  normal discard path (`discardAfterCall`).
- Kan dora: `revealKanDora` exposes the next indicator pair and rebroadcasts
  (`server/table.js`); `ctx.dora = baseDora()` refreshes.
- Ankan after riichi: legal only if waits are unchanged
  (`ankanKeepsWaits` in `engine/helpers.js`, comparing `riichiWaits` before
  vs after). Offline humans can force it and eat a chombo mangan penalty +
  replay; bots skip it. The server applies the same penalty: `Table.classifyHumanKan`
  marks a wait-changing ankan `{ chombo: true }`, `Table.doOwnKan` warns, does not
  apply the kan, and settles the mangan payment + replay through `chomboHand`. Kakan
  while in riichi is refused on both front-ends (never a chombo).

---

## 6. Ron, furiten, calls, kuikae

### 6.1 Waits and furiten — `engine/helpers.js`

- `getWaits(player, players, dead, ctxBase)`: try all 34 `KINDS` as ron tiles
  with neutral flags; collect those with `isAgari`. Shape-only so open tenpai
  works. Karaten (all copies visible) still counts as tenpai for ryukyoku.
- `isDiscardFuriten`: any wait present (normalized) in own discards,
  including called tiles removed from the visible river (`calledDiscards`).
- `furitenReason(player, waits)`: `'temp'` if `tempFuriten` is set (includes
  permanent riichi furiten), else `'discard'` for any wait in own
  discards/called discards, else `null`. It is the single source for
  `TileDrawn.furiten_reason` and the bridge's ron-block logs.
- `tryRon`: score the discard → require yaku (`han>=minHan` or yakuman) →
  recompute waits → `tempFuriten` blocks → discard furiten blocks → else win.
  A failed attempt now also carries a diagnostic `reason`
  (`'noten' | 'no-yaku' | 'below-minHan' | 'temp' | 'discard'`) and, once the
  shape is complete, `waits`; `blocked:true` remains reserved for furiten.
- Temp furiten is set when a human passes an available ron in
  `collectRon` (`engine/game.js`), or when any player with a valid ron claim
  responds Pass in the server call window (`Table.resolveCallWindow`). It is
  cleared on the player's own next draw by `clearTempFuritenOnDraw` **or by
  their own call (pon/chi/kan) via `clearTempFuritenOnCall`**; both no-op while
  `riichi` or `doubleRiichi` is set (permanent riichi furiten survives).
- Kakan chankan resolves the physical fourth tile from the hand before scoring,
  so robbing a red five keeps the `0m/0p/0s` aka-dora token in the win and
  displayed winning tile.

### 6.2 Ron collection

- Offline `collectRon(tile, fromTurn, {houtei, chankan, minHan})`: iterate
  `k=1..3` (turn order), build per-seat shoot ctx
  (`riichi/double/ippatsu/kanFlag/lastFlag`), call `tryRon`, prompt humans.
  Returns `hits` in turn order.
- `ronWinResultMulti` rescores each hitter with final (ura-inclusive) dora and
  tags `CHANKAN / HOUTEI / IPPATSU / DOUBLE RON`.
- 3 hits = triple ron → abortive draw, not a win (four sites: plain discard,
  kakan, pon/chi follow-up discards). 1–2 hits = ron / double ron; the discarder
  pays each winner `ten+300*honba`, and sticks go to the nearest winner.
- Server `Table.resolveCallWindow` generalizes this to a simultaneous window:
  gather ron/pon/daiminkan/chi candidates, poll humans and bots concurrently
  (bots: ron always, daiminkan 0.25, pon via `botWantsCall(shantenGain)`,
  chi 0.35), then arbitrate **Ron > Pon/Daiminkan > Chi**. Passing a ron sets
  `tempFuriten`.
- Diagnostics: `Table.resolveCallWindow` logs one `[bridge]` line per affected
  seat per window. `ron blocked P<n> on <tile>: reason=discard furiten` /
  `reason=temp furiten` includes waits, matching discards, full
  discards/calledDiscards and tempFuriten/riichi; `ron not offered` covers
  `reason=no-yaku`, `reason=below minHan` (han/minHan/yakuman/yaku list) and
  `reason=predicate`. Marking a passer logs `temp furiten set for P<n>`.
  `callCandidates` exposes these as `ronBlocked` / `ronDenied`.

### 6.3 Pon / chi priority and kuikae

- The pon loop runs `k=1..3` and stops at the first claim; chi is only offered
  to `nx=(turn+1)%4` (kamicha) **if no pon claimed**. Riichi seats are skipped
  for both.
- `chiOptions(hand, tile)` (`engine/helpers.js`): honors excluded; returns
  every legal pair of **actual concealed hand tile codes** for
  ryanmen/kanchan/penchan shapes. Red `0x` is not folded into normal `5x`: a
  hand holding both `5m` and `0m` offers `['4m','5m']` and `['4m','0m']` for a
  `6m` discard. Only identical code pairs are deduplicated; option order is
  independent of hand order (normal five before red). Callers (CLI CPU/human
  chi, `turn-core.callCandidates`/`arbitrateCalls`, server) keep these codes.
- `matchChiOption(options, chosen)` resolves a claimed pair against those
  options without `norm()`: exact raw codes are matched order-insensitively
  and canonicalized. Legacy unambiguous bare ranks (old CPU `[2,3]`) still
  work; an ambiguous bare five claim is rejected rather than guessing.
  `arbitrateCalls` never substitutes a different (e.g. red/plain) option for
  an invalid supplied pair.
- Server `CallAvailable.Chi.options` serializes each actual-code pair with
  `sakiToTile`, so normal five is `{index:4,red_dora:false}` and red five is
  `{index:4,red_dora:true}` (e.g. `[[4m,5m],[4m,0m]]` for a `6m` discard).
  `doOpenChi` validates against the actual options, then removes exactly the
  matched physical codes by raw string equality (`'0m'` never consumes `'5m'`),
  pre-resolving both indices before mutating. Meld, `PlayerCalled` tiles,
  `HandUpdated` and the journal all carry the chosen raw codes. Kuikae still
  uses normalized ranks (`4m+5m` and `4m+0m` both ban `3m` and `6m` for a 6m
  chi).
- Pon meld: 2 hand copies + discard; chi meld: 2 hand tiles + discard; in both
  cases the discard is popped from the discarder's river and `callsMade++`,
  ippatsu cleared.
- Kuikae: after chi with hand tiles `a,b`, `kuikaeBannedChi(a,b)`
  (`engine/helpers.js`) computes the forbidden discards (e.g. chi 2-3 bans 1,4).
  `discardAfterCall(pl, seat, ..., banned)` enforces it: humans re-prompt, bots
  filter via `botDiscard(..., banned)`. After pon the 4th copy is banned.

---

## 7. End-of-hand rules and match settlement

### 7.1 Riichi extras

- Double riichi and tenhou/chihou share `turn-core.beginTurn`: closed hand, no
  calls, and `drawsThisKyoku <= 4`. The CLI's double-riichi test and
  `Table.isFirstDraw` both delegate to it; `tsumoWin` re-derives tenhou through
  the same call rather than a looser copy.
- Ippatsu: set on riichi; the declaring discard keeps it, the declarer's next
  discard clears it (`turn-core.resolveDiscard`), and any call clears it for
  everyone (`clearAllIppatsu`). The server now uses the same model. Ura dora is
  revealed only for riichi winners at rescore (`finalDoraFor`).

### 7.2 Abortive draws

Checked only when the discard produces no ron (wins take precedence). All five are
implemented on both front-ends; each side gates its detections through
`engine/match-flow.js abortEnabled` against its own set — `RULES.aborts` (offline) or
`RULES.serverAborts` (server) in `engine/rules-config.js` — and both sets enable all five.

- Kyuushu-kyuuhai: 9+ terminals/honors in the deal; declarer chooses abort
  (honba+1, same dealer replay) or play on; bots keep kokushi-shaped 9-distinct
  hands (`countYaochuu`).
- Suufon-renda: first discard of each seat with no calls, all same wind
  `1z–4z` (`isSuufonRenda`).
- Suukaikan: split 4+ kans (`isSuukaikanAbort`).
- Suucha-riichi: 4th riichi declared (`fourRiichiPending`); abort after its
  discard if unclaimed.
- Triple ron, including the chankan variant.
- All aborts: `honba++`, sticks stay (`riichiCarry = ctx.riichiPool`), `kyoku--`
  replay, same dealer.

### 7.3 Exhaustive draw, nagashi, noten

- Tenpai test: `getWaits(...) > 0` per seat.
- Nagashi mangan (`isNagashi`): closed hand (ankan ok) + every discard
  terminal/honor + non-empty river. Replaces noten exchange; each qualifier
  gets a mangan tsumo payment (`+100*honba`), sticks to the first.
- Else noten: 1 tenpai `+3000/-1000`, 2 `+1500/-1500`, 3 `+1000/-3000`.
- Dealer repeats on tenpai (`keepDealer = tenpai[dealer]`, `kyoku--`).

### 7.4 Points, honba, sticks, match end

- Tsumo: dealer win → each pays `oya + 100*honba`; non-dealer → dealer pays
  `ko[0]`, others `ko[1]`, each `+100*honba`; winner takes `riichiPool`.
- Chombo (wait-changing ankan after riichi; both front-ends): the offender pays a
  mangan tsumo penalty (shared `manganPayment`), honba unchanged, sticks carry,
  and the hand replays. Kakan while in riichi is refused, not penalised.
- Dealer win → renchan (`honba++`, `kyoku--`).
- All-last extras: agari-yame (leading dealer may end), enchousen/overtime
  (dealer win or dealer tenpai at all-last continues; `minHan=2`
  ryanhan-shibari), tobi bust-out (`score<0` ends match).
- Match result: `applyOkaUma` has a single definition in `engine/helpers.js`
  (`engine/game.js` imports it and does not re-export a copy): 25k start vs 30k
  target, oka +20 split among tied 1sts, uma `+20/+10/-10/-20` averaged over ties,
  zero-sum totals. The server does not apply it: `GameOver` carries raw scores and
  the client derives standings from them.

---

## 8. Bots, human I/O, selftest

- `botDiscard` (above) + `botWantsCall(gain)`: 0.05 if call worsens shanten,
  else 0.55 unless `--closed-only`.
- Flags: `--powers`, `--human -1|0..3`, `--seed`, `--kyoku`,
  `--closed-only=1`, `--riichi-always=1`, `--demo-abort=NAME`,
  `--force-abort=NAME`, `--selftest=1`.
  Parsed by the `args` block near the top of `game.js`; the accepted
  `--powers` keys are the `POWERS` array (`none`, `saki`, `kuro`, `koromo`,
  `yuuki`, `hisa`).
- `--demo-abort=NAME` injects an abortive-draw **settlement** after the next clean
  discard, bypassing detection. `--force-abort=NAME` instead forces one abortive
  draw's **detection** to report true so `main()`'s own wiring, accumulator, guard
  and shared settlement all run: `suufon-renda`, `suukaikan`, `suucha-riichi`,
  `triple-ron`. (`kyuushu-kyuuhai` has no force flag.)
- `node game.js --selftest=1` runs `selftest()` from `engine/selftest.js` — 48
  deterministic checks covering ippatsu, chankan, rinshan, haitei/houtei, double
  riichi, ura/kan dora, waits/furiten, double/triple ron eligibility, kyuushu counts,
  all abort helpers, riichi gate, nagashi, kuikae bans, ankan wait preservation,
  oka/uma. It prints `SELFTEST PASS (48 checks)`. The checks were extracted from
  `game.js` (KI-11); the entry point is now only the match loop and its adapter.
- `node cli.js eval <hand>` scores one hand through the `riichi` package; it is the
  only mode left (`play`/`demo` belonged to the removed standalone engine).
- `npm test` runs `tests/*.test.js` (conservation, determinism, slots, flow)
  plus the selftest. See `docs/guides/development.md` §5 — the test script needs the
  glob form, not a bare directory.

---

## 9. How it glues together (read order)

1. `engine/tiles.js` + `engine/rng.js` + `engine/scoring.js`: stateless facts.
2. `engine/game.js` `main()`: match loop → kyoku setup → `cliAdapter` over
   `engine/hand-driver.js` (`playHand` / `playTurn`) → per-turn
   kan/tsumo/discard/ron/calls → settlement → rotation. Start here for the
   full rules picture, then read `hand-driver.js` for the shared skeleton.
3. `engine/helpers.js`: same pure rules, importable by the server.
4. `engine/core.js` + `engine/powers/dynamicPool.js`: stateful pool version of
   deal/draw/slots with audit.
5. `server/table.js` `Table`: event-driven mirror of (2) — `playTurn` (= draw +
   kan + tsumo + discard), `resolveCallWindow` (= ron/pon/chi arbitration),
   `doOwnKan` / `doOpenCall` / `doOpenChi`, `finishHand` (= settlement +
   rotation). Draws go through `core.executeDrawStep`; all other rulings reuse
   (3).
6. `engine/powers/index.js` (dispatcher), `flowManager.js` (0–150 gauge,
   +1.5/discard), `trajectoryPlanner.js` (shanten/hairi/ukeire/bridges): the
   supernatural hook layer. Per-turn weights flow
   `getActiveTrajectory → computeDrawWeights → pool.sample → onPostDraw`
   (`core.executeDrawStep`). Roster files plug into this dispatcher and are out
   of scope for this document.
