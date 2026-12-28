# Saki PvP Mahjong: Complete Character Abilities & Ruleset

## Power Types: Flow Economy vs Normal Passive

Every roster power carries a `meta.type`, and both types coexist on the same table.

- **Flow (default):** The classic economy. Gauge charges 0–150, characters arm Tiers 1–4 and spend gauge to activate tradecraft (draw bias, wall manipulation, dead-wall reroutes). Example: Saki (Ridge Resonance), Koromo, Hisa.
- **Normal:** Passives that live *outside* the Flow economy. The seat's gauge is pinned at `0`, no Flow tiers can be armed or activated, and the power never drains or banks. It is normally always active (full strength), may be dormant until a condition is met (Suzu Ueshige stays neutral until opponents have won more than 30,000 points, then awakens permanently), or — for special cases like normal-type Saki or Kuro — be disabled by a triggering event (Kuro's lasts the rest of the match). A normal power may still carry a single manual activation through `UsePower` (Kuro's Dora Send; Myeonghwa's Windsong). Example: Yuu Matsumi — Hot Dams (Manzu + Chun); Suzu Ueshige — Explosion; Saki's normal-type variant (Ridge Bias); Kuro Matsumi (Dragon Road).
- The engine routes every hook by type: `powerTypeOf(seat)` reads the roster `meta.type`; normal seats are no-ops against every FlowManager mutation and are ignored by tier-arm commands.
- The client renders normal-type powers as a **PASSIVE pill** (dashed border, no meter, no Tier console) driven by `evSuperpowerIndicator` events carrying `type: 'normal'` and `gauge: null`.

## High School Rosters & Core Superpower Overview

### Kiyosumi High

- **Saki Miyanaga**: score equilibrium + Rinshan Kaihou (wins off dead wall after kan; replacement tile affinity; dead-wall Dora control; bounded 4-Kan climax). *Normal-type variant `saki-normal` ([spec](../characters/12_saki_miyanaga_normal.md)): Ridge Bias — always-on 4th-copy kan magnetism, 100% Rinshan at tenpai, disabled by any opponent kan.*
- **Nodoka Haramura**: Digital / Nodocchi mode (online-speed efficiency, mathematical board sight, absolute immunity to stealth/distortion debuffs).
- **Yuuki Kataoka**: East-round blitz specialist (dominant early leads in Ton, sugar crash in Nan, fast-hand acceleration). *Normal-type variant `yuuki-normal`: First Dealer — normal rolls shape her opening hand from 4 shanten to Tenhou and boost her draws on every hand while she remains the first East dealer (dealer repeats stay active); dead weight once the deal passes to another seat.*
- **Mako Someya**: Parlor memory archive (removes glasses to cross-reference table flow against historical parlor records).
- **Hisa Takei**: Bad-wait intimidation (jigoku-machi / Hell-wait multiplier, bluff Riichi, table presence with temporary Furiten pressure).

### Ryuumonbuchi High (Nagano)

- **Koromo Amae**: Haitei Raoyue (last-tile miracle self-draw, shanten suppression aura, lunar cycle scaling). *Normal-type variant `koromo-normal`: Lunar Clock — 8-hand moon cycle advancing on every hand including dealer repeats, linear illumination 0→1→0, opponent calls cloud illumination down to a 50% floor at 4 calls, dora/red/yakuhai high-value bias, opponents draw useless tiles more often, and a locked Haitei anchor guarantees a winning last tile below 20 live tiles.*
- **Touka Ryuumonbuchi**: Spotlight aura + Chisui (attention economy, flood/current control, emotionless Cold Stance with instant gauge refund).
- **Momoko Touyoko**: Stealth presence (Mu - silenced discard cues, semi-transparent river, stealth Riichi).
- **Hajime Kunihiro**: Sleight of hand & misdirection (manacled defensive containment transitioning into River Mirage illusions and draw sleights).

### Tsuruga Academy & Kazekoshi Girls' School (Nagano)

- **Kaori Senoo (Tsuruga)**: Absolute novice grace (irregular starting hands, accidental Yakuman engine, immune to standard river logic).
- **Mihoko Fukuji (Kazekoshi Captain)**: Heterochromatic foresight (danger radar, shanten perception, damage mitigation and 1-turn Furiten locks).
- **Kana Ikeda (Kazekoshi)**: Cornered feline (desperation surge under [unspecified] conditions, high-risk comeback carry).

### Achiga Girls Academy (Nara - Side-A Protagonists)

- **Kuro Matsumi (Vanguard)**: Dragon Road (normal-type passive — dora/red siphon: opponents cannot draw or be dealt dora or red tiles, Kuro always gets 3 copies of each active dora kind and all 3 red fives, and the 4th dora has a 50% dead-wall loss chance; her starting tiles and live draws follow a hypergeometric `P = min(1, D/R)` funnel; kan dora adds only live copies left in the wall to her guaranteed pool, rolling the 50% loss coin only when all 4 copies are live; at overflow every Kuro draw is dora from the pool and opponents keep zero dora weight until forced or another power interacts; disabled for the rest of the match if she discards any dora/red; one-shot send of a chosen dora to an opponent's next draw).
- **Yuu Matsumi (2nd)**: Hot Dams (Manzu + Chun) — normal-type passive, Manzu/Chun draws biased ×2.0, outside the Flow economy; no "chill" debuff in the implemented version. See the [spec](../characters/13_yuu_matsumi.md).
- **Shizuno Takakamo (Captain)**: Deep Mountain (suppresses all supernatural abilities and wall manipulation in the deep wall; late-game damage dampener).
- **Ako Atarashi (Middle)**: Meld conductor (musical calling timing, turn timer choke, tempo theft without violating turn invariants).

### Senriyama Girls' High (North Osaka)

- **Toki Onjouji (Vanguard)**: Multi-turn precognition (Ichijun/Nijun/Sanjun Saki, Ippatsu Tsumo, timeline shattered by open calls).

### Himematsu High (South Osaka)

- **Kyouko Suehara (Captain)**: Tournament pragmatist (hyper-speed discards, fundamental anti-monster field suppression).
- **Hiroe & Kinue Atago (Ace & Defense)**: Sisterhood stance shift (aggressive vanguard pressure pivoting into defensive castle with emergency damage mitigation).
- **Suzu Ueshige (Vanguard)**: Explosion — normal-type threshold passive: dormant (every draw ×1.0) until opponents have won strictly more than 30,000 points across the match; then permanently active with 6–9 high-number bias ×2.0 (×4.0 on advancing 6–9 tiles) and a Junchan/Chanta completion surge (×2.0 at 1-shanten / ×3.0 at tenpai on needed tiles, stacking to ×8.0 / ×12.0 on 7–9). See the [spec](../characters/14_suzu_ueshige.md).

### Shiraitodai High (West Tokyo - National Champions)

- **Teru Miyanaga (Vanguard Ace)**: Shoumakyou mirror + Escalation Helix (turn-1 survey, ascending Tsumo streak capping in direct Yakuman value overrides).
- **Sumire Hirose (2nd)**: Target sniper (Nerai-Uchi, designated quarry focus, direct Ron strikes).
- **Takami Shibuya (Middle)**: Harvest Time — normal-type passive; Takami's own first discard each hand is banked, and in All Last the latest 13 return as her starting hand (earlier discards ignored; dealer repeats repeat the harvest).
- **Awai Oohoshi (Captain - 1st-Year Monster)**: Spatial distortion (forces 5-to-6 shanten starting hands on opponents, seeded high-density Double Riichi setup, corner dead-wall control).

### Rinkai Girls' High (East Tokyo)

- **Myeonghwa Choe**: Wind Specialization / Windsong (normal-type passive — before hand 17, starts with three copies of her seat wind and, in South round, three copies of the South round wind; from physical hand 17 onward Wind God Ascendant drops the South round-wind ability, keeps the guaranteed seat-wind triplet, and makes her live draws weigh all four winds ×3.0 (live draws have no wind weighting before ascension); once per hanchan, sing to grant a ×2.0 luck boost to improving/winning draws for the current round).
---

## Detailed Character Ability Mechanics

> ### ⚠️ Read this before using this document as a rules reference
>
> **Implemented (14 characters)** — these match `engine/powers/rosters/*.js` and the
> per-character specs in [`characters/`](../characters/):
> Saki Miyanaga, Saki (normal-type variant), Nodoka Haramura, Yuuki Kataoka, Yuuki
> Kataoka (normal-type variant), Mako Someya, Hisa Takei, Koromo Amae, Koromo Amae
> (normal-type variant), Kuro Matsumi, Yuu Matsumi, Suzu Ueshige, Takami Shibuya,
> Myeonghwa Choe.
>
> **Design intent only (18 characters)** — Touka Ryuumonbuchi onward. **There is no
> code and no spec for these.** Several still carry `[unspecified]` markers where a
> numeric value was never written down; nothing can recover them. Treat them as a wish
> list, not as behaviour.
>
> Where the pre-redesign numbers appeared here previously, they have been corrected
> against the character specs. See
> [`known-issues.md`](../repo/known-issues.md) for the full rot register.

### Kiyosumi High

#### 1. Saki Miyanaga

**Thematic Passive: Platitude Equilibrium (±0)**

- Mechanic: Saki gains a **+50% bonus** on defensive Flow generation — discarding a *Genbutsu* (100% safe) tile against an active opponent Riichi awards **+3.0% Flow instead of the +1.5% baseline**. Paying Ron/Tsumo damage under **4,000 points** grants a further **+10% flat Flow**.
- The Twist: If Saki's net score delta is **within 1,500 points** of her starting score (**25,000**), she receives a passive **×1.35** draw-weight boost toward forming closed triplets (Koutsu) to facilitate Kans.
- Strategic Impact: If Saki takes a massive lead or falls into a deep deficit, this passive shuts off. Saki players balance early scores near zero to bank meter for an endgame dead-wall blow.

> Canonical source: [`characters/01_saki_miyanaga.md`](../characters/01_saki_miyanaga.md); constants `EQUILIBRIUM_BAND = 1500`, `TRIPLET_AFFINITY = 1.35` in `engine/powers/rosters/kiyosumi.js`.

**Active Skill: Ridge Resonance (Rinshan Kaihou)**

*Consumes Flow Gauge upon declaring any Kan (closed or open). Every tier first attempts to
pin the on-deck rinshan with `guaranteeRinshanSlot` (`core.exchangeDeadWallSlot`):
the first sorted live winning wait validated by `scoreHand` with the Rinshan-Kaihou yaku
when one exists (`win`), otherwise the live tile with the strongest shanten reduction
(`advance`), then the first live ukeire kind; an exhausted kind is never pinned. Kan-dora
is seeded on every tier to the held tile that maximizes the dora (most copies held,
then wait membership, then kind order).*

- Tier 1 (25% Flow) – Ridge Glimmer: Pins the on-deck rinshan as above (`win` branch at tenpai with a live wait, else `advance`). Its `rinshanWeights` helper keeps legacy 10.0x/3.0x audit weights (`RINSHAN_WAIT_WEIGHT = 10.0`, `UKEIRE_WEIGHT = 3.0`); the delivered guarantee is the physical pin, not the weight.
- Tier 2 (50% Flow) – Twin Ridges: Requires 2 closed triplets. Pins the current rinshan as above and chains the NEXT slot with the 4th copy of triplet #2 (the second sorted closed triplet kind) for an immediate second Kan, returning a 5.0x live-wait weight (`TWIN_WAIT_WEIGHT`, via `waitBoostWeights`) used when the next slot must be sampled instead of physically chained. If the chain tile is exhausted but the current guarantee still succeeded, the tier costs the full 50 — no refund. Only when the current guarantee is also unavailable (`g === null && kanTile === null`) does it fall back to Tier-1 weights, consuming 40: `TIER2_COST = 50` less `TIER2_REFUND = 10` (20% of the cost).
- Tier 3 (100% Flow) – Triple Summit (San Kantsu): Requires 2 closed triplets + 1 closed pair. Pins the current rinshan, chains up to two following slots with live 4th-copy triplets, and seeds the best kan-dora. Its `winProbabilityWeights` helper calibrates one shared live-wait multiplier so the combined wait draw probability is ~80% (`SUMMIT_WIN_PROBABILITY = 0.8`); the pin still guarantees the current slot.
- Tier 4 (150% Overdrive) – Suukantsu Bounded Climax: Requires 3 closed triplets. Pins the current rinshan and chains the next two slots. When an exact live wait exists it is also pinned into the far slot `min(rinshanIdx + 3, deadWall.length - 1)` (normally `deadWall[3]`; double-yakuman path); otherwise a live completer (`firstLiveUkeire`, else the lowest live pool tile) goes into `deadWall[rinshanIdx + 2]` and the current guarantee still applies (San Kantsu path). The full 150 is consumed on both branches.

#### 2. Nodoka Haramura

**Thematic Passive: Etopen's Anchor**

- Mechanic (Human Stance): While Flow is **below 50%**, discarding the tile that yields the maximum possible *Uke-ire* awards **+3.5% Flow instead of the +1.5% baseline**. Playing a sub-optimal discard with **more than 3 tiles less acceptance** than the optimum inflicts a **-10% Flow** penalty.
- The Twist (Nodocchi Mode): Once Flow Gauge reaches **50%**, she enters "Nodocchi Mode."
- Becomes 100% immune to all information-distortion and vision debuffs (sees through stealth discards, blurred rivers, and fake tells).
- While in Human Stance she suffers a **-10% defense rating** against Hell-waits and Suji traps.

> Canonical source: [`characters/02_nodoka_haramura.md`](../characters/02_nodoka_haramura.md).

**Active Skill: Digital Execution (Theory of Probability)**

*Consumes Flow Gauge during regular draw step.*

- Tier 1 (25% Flow) – Statistical Filter: Triggered on the draw step during **Turns 1–8**. For her **next 3 draws**, sets `W(t) = 0.0` for isolated terminal/honor tiles (`1m, 9m, 1p, 9p, 1s, 9s, 1z–7z`) that do not form pairs or triplets with her hand, compressing live sampling to suited middle tiles (`2–8`) for a **+35%** hand-advancement rate.
- Tier 2 (50% Flow) – Optimal Discard Matrix: Runs `getWaits` across all 3 opponents, then highlights the **intersection of 100% safe tiles** (Genbutsu against every active threat) with a cyan digital reticle. If she holds no safe tile, her draw is resampled exclusively from the Genbutsu subset. **There is no Ron immunity and no accuracy percentage** — an earlier design granted "Ron immunity for that turn", which breaks the engine and was removed.
- Tier 3 (100% Flow) – Machine Shanten Compression: On the draw step during **Turns 5–10** at Shanten 1 or 2. Computes the two optimal bridge tiles (B1, B2) toward Tenpai and sets `W(B1) = 15.0`, `W(B2) = 15.0` for her **next 2 draws**, guaranteeing closed Tenpai within 2 turns without breaking tile conservation.
- Tier 4 (150% Overdrive) – Absolute EV Singularity: In Tenpai, Turn 7+. Lasts **3 consecutive turns**; each drawn tile carries **0% deal-in risk** (sampled only from common safe tiles), and her draw weight for her declared winning wait is multiplied by **×4.0**.

> Note the design inversion: rather than making her *discards* Ron-immune, she only *draws* safe tiles. Player agency is preserved.

#### 3. Yuuki Kataoka

**Thematic Passive: Fast-Twitch Metabolism (Taco Rush)**

- Mechanic (Round Wind Inversion):
  - East Rounds (Ton): Flow generation is **+3.0% per legal discard** (a +100% boost over the +1.5% baseline). Simple numbers (`2–8`) and East Wind tiles (`1z`) receive a **+30% draw-weight bias** (`W(t) × 1.30`). Decision timers for **all 4 players** are reduced to **6 seconds**.
  - Accelerators: calling an open meld (Chi/Pon) on **turns 1–5** awards **+10% flat Flow**; winning as Dealer (Oya) in East grants **+25% Flow**.
  - South Rounds (Nan - Sugar Crash): Flow generation drops to **+0.75% per legal discard** (a -50% penalty). Dealing in during South increases the score payout by **+15%** and drains **25% Flow**.

> Canonical source: [`characters/03_yuuki_kataoka.md`](../characters/03_yuuki_kataoka.md). The turn clock is **6 seconds**, not the 4 originally specified; `docs/repo/engine-design.md` agrees.

**Active Skill: Caloric Surge (Taco Power)**

*Consumes Flow Gauge during draw or before calling an open meld.*

- Tier 1 (25% Flow) – Quick Bite: Usable on the draw step during **turns 1–5**. Instantly pulls a single tile from the wall that completes a sequence or open meld call (Chi/Pon).
- Tier 2 (50% Flow) – Spicy Southward Defense: Usable in the South round to temporarily stave off the "Sugar Crash." Negates the -50% gauge penalty and grants immunity against 1 direct Ron call during the current hand.
- Tier 3 (100% Flow) – East Wind Onslaught: Usable only while Dealer (Oya) in East. Multiplies the draw weight of East Wind honor tiles (`1z`) and active Dora tiles by **×3.0**. On winning, the active Dora indicator is swapped with an unseen matching dead-wall tile, awarding a legal **+2 Han** bonus.
- Tier 4 (150% Overdrive) – Ultimate Fiesta / Row-1 Blitz: Turn 1 of any East round hand. **No mind control** — the server guides her first 3 draws along a pure Tanyao/Yakuhai trajectory to guarantee Tenpai by **Turn 4**, then boosts her Tsumo draw weight for her winning tile to **75%** across **Turns 4–7**. Opponents are pressured into discarding dangerous tiles organically because they have had no time to build safe tiles; their agency is untouched. *(This replaces an earlier design that gave opponents a flat 75% chance to deal directly into her wait, which was removed as mind control.)*

#### 3b. Yuuki Kataoka (Normal-Type Variant: First Dealer)

*Normal-type power: always on at full strength while active, no Flow cost, no tiers.*

- **While she remains the first East dealer:** active on the first hand when `state.dealer === seat` and the round wind is East, and stays on through every dealer-repeat hand while the dealer seat is still hers. Every active hand rolls a fresh normal distribution. Once a hand starts with the deal belonging to another seat (or she was never the first East dealer), the persistent state marks her permanently dead weight for the rest of the match — no shaping, no draw boost, no forced draw even if she later becomes dealer again.
- **Normal roll:** at the deal of each active dealer hand, core rolls `Z ~ N(0, 1)` from the seeded match RNG (`core.sampleStandardNormal`, Box-Muller). Closer to the mean is better: `|Z| <= 0.10` gives a tenhou setup; `<= 0.35` gives 0 shanten; `<= 0.70` gives 1; `<= 1.10` gives 2; `<= 1.65` gives 3; otherwise 4 shanten.
- **Shaped opening hand:** core builds a 13-tile hand to that exact shanten target from the live inventory (tile conservation exact; journal recorded as the existing `shape` action). 0-shanten hands are guaranteed a live winning wait. A tenhou-roll hand is tenpai and her first live draw is forced to a winning tile, scoring Tenhou on the opening tsumo.
- **Better draws:** during each active dealer hand, shanten-reducing/winning tiles (`hairiOf(hand).wait`) get boosted draw weight scaled by `closeness = max(0, 1 - |Z| / 3)`: winning waits `4.0..12.0`, advancing tiles `1.5..4.0`; all other tiles stay `1.0`. **Counterplay:** every call made by another player (chi/pon/daiminkan/ankan/kakan) while the power is active halves the current draw boost (the excess above `1.0`) for the rest of that hand — `weight = 1 + (base - 1) * (1/2)^calls`; the counter resets at the start of the next round/hand. Once the deal passes to another seat every draw weight is `1.0`.

> Canonical source: [`characters/08_yuuki_kataoka_normal.md`](../characters/08_yuuki_kataoka_normal.md); tier table `TIERS` in `engine/powers/rosters/yuuki-normal.js`.

#### 4. Mako Someya

**Thematic Passive: The Parlor Archive**

- Mechanic: Mako starts each hand with **0% Flow generation** through **Turns 1–6** (dormant observation phase). From **Turn 7** onwards she gains **+2.5% Flow**, ramping **+0.5% per subsequent turn** (+3.0% on Turn 8, +3.5% on Turn 9, and so on).
- The Twist (Spectacle Removal): Activating an active skill removes her glasses. While glasses are off, she suffers **-10% defense resistance** against closed Riichi hands, but gains **+35% tile-reading accuracy** against any player who has made open melds (Chi/Pon/Kan), surfacing their likely waiting shapes on her HUD.

> Canonical source: [`characters/04_mako_someya.md`](../characters/04_mako_someya.md); ramp is computed as `2.5 + (turnCount - 7) * 0.5` in `engine/powers/rosters/mako.js`.
**Active Skill: Spindle Territory (Visual Memory Archive)**

*Consumes Flow Gauge during draw or discard.*

- Tier 1 (25% Flow) – Match Recognition: Compares the discard pond to historical layouts. Highlights guaranteed safe discards for 2 turns against the leading opponent.
- Tier 2 (50% Flow) – Flow Reroute: For the next 3 draws, adjusts the live wall so Mako draws tiles that mimic a winning parlor layout, increasing personal draw efficiency (Uke-ire) by +40%.
- Tier 3 (100% Flow) – River Mirroring: Targeted at one opponent. For the next 4 turns, Mako draws tiles that directly choke that opponent's discards, siphoning their tempo.
- Tier 4 (150% Overdrive) – Omnipresent Parlor Recall: Highlights every hidden Tenpai wait across all three opponents for the rest of the hand. Winning grants an automatic +1 Han / +20 Fu bonus.

#### 5. Hisa Takei

**Thematic Passive: The Gambler's Bravado**

- Mechanic (The "Bad Wait" Paradox):
  - Entering Tenpai on a multi-sided sequence wait (Ryanmen, 5–8 winning tiles live) imposes a -30% draw weight on winning tiles.

  - Entering Tenpai on an "ugly" wait (single-tile Tanki, middle Kanchan, edge Penchan, or Jigoku-machi / Hell-wait with tile remaining) multiplies draw weight for that exact tile by **×3.0**.

- The Twist (Showmanship Slam): When Hisa declares Riichi, all 3 opponents lose **10% Flow Gauge** due to intimidation. However, dealing into an opponent while in Riichi increases point payout penalties by +25%.
**Active Skill: Hell-Wait Intimidation (Jigoku Shoushuu)**

*Consumes Flow Gauge on draw, Tenpai, or Riichi declaration.*

- Tier 1 (25% Flow) – Phantom Intimidation: In 1-Shanten during Row 2 (Turns 7–12). Projects a **Riichi-level threat aura** *without formally declaring Riichi* — opponent bots and HUD danger meters evaluate her as Riichi Tenpai and bias heavily toward defensive folding for 3 turns, while she remains free to advance her hand legally. **No Riichi is declared and the no-ten penalty is never waived**: a fake Riichi would be Chombo. *(This replaces an earlier "Bluff Riichi" tier.)*
- Tier 2 (50% Flow) – Jigoku Trap Forge: When shifting into a 1-tile wait, Hisa locates the single remaining copy of that tile in `remainingPool` and injects it into the upcoming draw sequence of an opponent who is folding — they evaluate it as safe and deal directly into her wait.
- Tier 3 (100% Flow) – Chaos Slap Tsumo: Usable in Tenpai on a 1-tile or 2-tile ugly wait. For 3 turns, her draw weight for that remaining tile jumps to **70%**. Winning via Tsumo drains **25% Flow Gauge** from all 3 opponents.
- Tier 4 (150% Overdrive) – Absolute Hell Dominance: Activated when the live wall drops **below 25 tiles** while in Hell-wait Tenpai. Rather than illegally disabling Ron prompts, the engine establishes Hell-Machi Dominance:
  - Her draw probability for her 1-tile wait on the final turns is set to **85%** (Haitei Gravitation).
  - If she deals in during this window her payout damage is **dampened by 50%** — replacing an earlier flat 1,000-point cap.
  - Opponents who hold her winning tile have their turn decision window slashed to **4 seconds**, pressuring misplays.

> Canonical source: [`characters/05_hisa_takei.md`](../characters/05_hisa_takei.md). The wall gate is `< 25` in both the spec and `engine/powers/rosters/hisa.js`.

#### 5b. Saki Miyanaga (Normal-Type Variant: Ridge Bias)

**Normal-Passive: Ridge Bias / Ridge Resonance**

*Normal-type power: always on at full strength while active, no Flow cost, no tiers, no gauge.*

- **Draw bias:** Whenever Saki holds a triplet (3 copies) of a tile in her concealed hand or an open pon, the 4th copy draws at **×4.0** weight (`KAN_BIAS_WEIGHT = 4.0`). Aka-aware: a `0m` copy satisfies a `5m` triplet. **At tenpai, the live fourth copy draws at ×30.0** (`TENPAI_KAN_BIAS_WEIGHT = 30.0`) — the completed hand is fishing for the kan/rinshan line. Tenpai is `shantenOf(reconstructedAnalysisHand) <= 0` on a 13-tile-equivalent hand (kan melds count as one 3-tile set; a syanten `-1` shape still counts); non-tenpai hands keep the ×4.0 base weight.
- **Kan guarantee:** When Saki declares a Kan (closed, added, or open), the on-deck dead-wall replacement slot (`rinshanIdx`, default 0) is pinned off-standard via a physical dead-wall swap:
  - If `winningWaits` finds a live wait that `scoreHand` accepts as a win (with Rinshan Kaihou, `kanFlag: true`), the first sorted live wait is placed on the Rinshan slot — a guaranteed Rinshan Kaihou Tsumo on the next draw. The hand is scored with the real dora, round wind, seat wind and riichi flags before pinning.
  - Otherwise the slot is pinned to a live tile that strictly lowers her reconstructed shanten (a kan meld counts as one 3-tile set; strongest shanten gain first, then kind order). There is no flat/ukeire fallback on this variant: if neither branch yields a live tile the hook declines (`no-live-tile`) and leaves the dead wall untouched. An exhausted tile kind is never pinned.
- **Weakness (Kan Disable):** A Kan declared by any *other* player disables her power for the rest of that hand — the server fans the event out via `broadcastPlayerKan`; `onPlayerKan` sets a hook-instance `disabled` flag, and the server builds fresh hooks each hand so it clears next hand. Her own Kan does not disable her.
- The passive is always full strength regardless of gauge, and she never participates in the Flow economy on this variant.

> Canonical source: [`characters/12_saki_miyanaga_normal.md`](../characters/12_saki_miyanaga_normal.md); implementation `engine/powers/rosters/saki-normal.js` (`KAN_BIAS_WEIGHT = 4.0`, `TENPAI_KAN_BIAS_WEIGHT = 30.0`).

### Ryuumonbuchi High

#### 1. Koromo Amae

**Thematic Passive: Lunar Phase Resonance (Getsuei)**

- Mechanic (The Lunar Clock):
  - Crescent Phase (Hands 1–2): Flow Gauge generation is reduced by -25%.
  - Full Moon Phase (Hands 3–4 or Dealer streaks): Flow Gauge generation spikes by +50%. At or above 50% Flow Gauge, she reveals when opponents enter 1-Shanten or Tenpai via visual HUD pulses.
- The Twist (Lonely Child Syndrome): If an opponent wins a Haneman or higher off Koromo's direct discard, the Moon resets to "New Moon" for 2 hands (disabling aura reading and locking passive gauge gain).
**Active Skill: Oceanic Descent (Haitei Raoyue & Shanten Suppress)**

*Consumes Flow Gauge during draw or end-game turns.*

- Tier 1 (25% Flow) – Chilling Gaze: For 3 turns, opponents who take longer than **5 seconds** to discard lose **5% Flow Gauge per second** of hesitation, siphoning their meter into Koromo's pool. *(No unplayable 2-second window — the drain is gradual and always leaves the opponent a legal move.)*
- Tier 2 (50% Flow) – Oceanic Shanten Mire: For 4 turns, all opponents' draw weight for tiles decreasing their Shanten count is penalised by **-40%** (`W(t) × 0.60`).
- Tier 3 (100% Flow) – Haitei Gravity (Ocean Moon): When the live wall drops to **20 tiles or fewer**, Koromo's hand-advancing draw weight multiplies by **×2.5**. Opponents outside of closed Riichi have their Ron payout capped at Mangan. Her Haitei Raoyue win chance jumps to **75%**.
- Tier 4 (150% Overdrive) – Submerged Abyss / Haitei Raoyue: Usable in Tenpai when the live wall has **14 or fewer** tiles remaining. Opponents suffer an **-80% draw-weight penalty** for Tenpai-completing tiles. Koromo's winning wait is reserved via `pool.reserveSlot` and pinned as the very last live tile; her Overdrive win rate falls by **-25% per opponent meld** called, so a table that keeps calling melds can steal the Haitei tile outright.

> Canonical source: [`characters/06_koromo_amae.md`](../characters/06_koromo_amae.md). The wall gates are `<= 20` (T3) and `<= 14` (T4) in both the spec and `engine/powers/rosters/koromo.js`. Counterplay: opponent open meld calls (Chi/Pon) consume wall tiles, reducing Overdrive win probability by 25% per call.

#### 1b. Koromo Amae (Normal-Type Variant: Lunar Clock)

**Normal-Passive: Lunar Clock (8-Hand Moon Cycle)**

*Normal-type power: always on at full strength, no Flow cost, no tiers.*

- **Eight-hand cycle, repeating through the whole match:** the moon advances on **every physical hand**, including dealer repeats and overtime, with linear phase maxima `0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25` (New Moon, Waxing Crescent, First Quarter, Waxing Gibbous, Full Moon, Waning Gibbous, Last Quarter, Waning Crescent; hand 9 wraps to New Moon).
- **Clouding the moon:** every committed call/meld by another seat (chi, pon, daiminkan, ankan, kakan) dims the current hand: `cloudFactor = max(0.5, 1 - calls / 8)` — 4 calls reduce effective illumination to 50% of the phase maximum, and it never falls lower. Own calls are ignored; the counter resets every hand (including dealer repeats). Effective illumination is `L = phaseMax × cloudFactor`.
- **Illumination draw weights:** Koromo's shanten-advancing draws get `1 + 1.5L`; winning waits get `1 + 4L`. When live wall `<= 14`, winning waits are multiplied again by `1 + 2L`, so at Full Moon the late-wall win weight is `15.0` and at New Moon it fades to `1.0`.
- **High-value yaku bias:** while `L > 0.3`, active dora kinds, any red five, dragons, round wind and seat wind also draw toward value: advancing/winning high-value tiles multiply by `1 + L`; non-advancing high-value tiles get at least weight `max(base, 1 + L)`.
- **Opponent field aura:** every other seat draws **useless tiles to their current hand** more often — tiles outside their current shanten-reducing / winning wait set get weight `× (1 + L)`. Melds (including kans) are materialized as one 3-tile set for the analysis.
- **Locked Haitei anchor:** once live wall is strictly below **20** tiles and Koromo is tenpai, her best live winning wait is pinned in `state.haiteiAnchor`. The anchored physical tile is held out of opponents' weights (engine reservation) and Koromo's own early draws, and is guaranteed to be the very last live tile (`takeHaiteiAnchor`). If she changes her wait/hand after the anchor is set, the anchor tile **does not change**. If she is not tenpai below 20, a later tenpai while still below 20 can still pin; no live waiting tile means no anchor. The shared reservation composes with Kuro's dora fence (anchor tile stays reserved; `takeHaiteiAnchor` runs before Kuro's forced-draw lockout on the final tile).

> Canonical source: [`characters/10_koromo_amae_normal.md`](../characters/10_koromo_amae_normal.md); implementation `engine/powers/rosters/koromo-normal.js` (`KOROMO_NORMAL` constants).

#### 2. Touka Ryuumonbuchi

**Thematic Passive: The Spotlight (Ojou-sama's Pride)**

- Mechanic: If another player holds the lead or is in Riichi, Touka gains +30% bonus Flow Gauge generation. If Touka leads by [unspecified] points, gauge gain drops by -20%.
- The Twist (Cold Stance Trigger): Facing high-efficiency opponents (Nodoka or Yuuki), Touka enters "Cold State." She gains immunity to intimidation and mental debuffs, but her deal-in vulnerability against stealth discards (Momoko) increases by +20%.
**Active Skill: Flood Control & Cold Execution (Chisui)**

*Consumes Flow Gauge on draw, call, or discard.*

- Tier 1 (25% Flow) – Chisui: Flow Surge: Calling Chi/Pon complies strictly with standard turn order (melded tile forms the 14th tile followed by immediate discard to maintain hand conservation). Upon executing the meld, Touka receives an instant 100% Flow Gauge refund for this skill and is permitted to reposition one concealed tile into her discard river with safe-tile priority before Ron calls resolve.
- Tier 2 (50% Flow) – River Gate (Current Control): For 3 discards across the table, opponents to her right and across are 35% less likely to draw connecting edge/terminal tiles.
- Tier 3 (100% Flow) – Cold Awakening (Pure Execution): Enters Cold State for the hand. Hand efficiency (Uke-ire) jumps by +60%, and all points won on completed hands are multiplied by [unspecified].
- Tier 4 (150% Overdrive) – Grand Deluge (Chisui Cataclysm): For 2 full rotations, discards from all players are magnetically funneled to match Touka’s waiting tiles. Opponents have a 70% probability of being forced to discard directly into her wait for an inescapable Ron.

#### 3. Momoko Touyoko ("Stealth Momo")

**Thematic Passive: Negative Presence (Mu)**

- Mechanic (The Forgotten Player): Momoko's discards produce no audio cues, and river tiles appear semi-transparent and faded on opponent screens.
  - Digital Counter-Measure: Opponents in digital/analytical stances (Nodoka's Nodocchi Mode) bypass this stealth entirely.
- The Twist: While Momoko's hand is closed and unrevealed, Flow Gauge generates +25% faster. If an opponent calls Chi/Pon on her discard, her stealth shatters for 3 turns and she loses 15% Flow Gauge.
**Active Skill: Vanishing Point (Stealth Riichi)**

*Consumes Flow Gauge on draw, Tenpai, or Riichi.*

- Tier 1 (25% Flow) – Fade Out: For 3 turns, hides whether Momoko's drawn tile was kept or discarded (Tsumogiri indicator is masked).
- Tier 2 (50% Flow) – Cambered Wait: Activated when entering Tenpai. Obscures the specific numeric value of her last 2 discards in the river, inducing misjudged Suji lines and boosting deal-in chance by +35%.
- Tier 3 (100% Flow) – Silent Riichi: Declares Riichi without table slams, banners, or visible 1,000-pt sticks. Opponent HUDs do not register her Riichi state. Opponents holding a winning tile see only a subtle static distortion.
- Tier 4 (150% Overdrive) – Total Erasure (The Ghost Ron): Momoko vanishes from the table for 2 full rotations (cannot be targeted by active skills; danger rating registers 0%). Discarding into her wait during this window inflicts a direct Ron with a flat +2 Han ambush bonus.

#### 4. Hajime Kunihiro

**Thematic Passive: The Magician's Restraint (The Manacled Shark)**

- Mechanic (Chained Containment): Hajime begins every match in chained manacles as atonement for past cheating:
  - Chained State (Default): Point payouts on deal-ins are reduced by 15%, and she earns +25% bonus Flow Gauge whenever she folds or discards safe tiles (Genbutsu).
- The Twist (Unlocking the Chains): If Hajime's score drops below [unspecified] **or** Touka Ryuumonbuchi falls into 3rd/4th place at the table, her chains shatter. She trades defensive damage mitigation for offensive sleight-of-hand draw manipulation.
**Active Skill: Sleight of Hand (Prestidigitation)**

*Consumes Flow Gauge on discard or draw.*

- Tier 1 (25% Flow) – River Mirage: Rearranges the visual client projection of her discard pond for 3 turns. Discards project a false Suji aura, causing opponent danger analyzers to rate live middle tiles as low-risk safe tiles.
- Tier 2 (50% Flow) – Phantom River Swap (Visual Glamour): Rather than illegally tampering with dead-wall memory or injecting tiles into server state, Hajime casts a visual glamour over her discard river:
  - Hajime's next discard is registered accurately on the server, but client screens render it as a completely dead terminal or honor tile.
  - Opponents relying on visual river readings to calculate safe tiles (Genbutsu) fall into Furiten traps, misjudging her active waits while deterministic server logs remain 100% intact.
- Tier 3 (100% Flow) – Card Mechanic's Shuffle: For 3 turns, alters upcoming wall draws. Her next draw is guaranteed to be a tile that directly completes a concealed sequence or triplet, while opponent draws are diverted to off-suit junk tiles.
- Tier 4 (150% Overdrive) – Grand Illusion (The Phantom Ron): Activated upon declaring Riichi or entering Tenpai. For 2 rotations, Hajime masks her true winning tile behind a visual illusion of a completely different tile suit. Any opponent holding her winning tile evaluates it as 100% Genbutsu, practically guaranteeing a direct Ron hit that awards an automatic +2 Han / +30 Fu sleight-of-hand execution bonus.

### Tsuruga Academy & Kazekoshi Girls' School

#### 1. Kaori Senoo (Tsuruga Academy)

**Thematic Passive: Absolute Beginner’s Grace (Shoshinsha)**

- Mechanic: Starting hands receive a +30% bonus chance to spawn with 4+ terminal/honor tiles (Yaochuu) or 3 natural pairs. Opponents calling Ron on her discards during turns 1–5 suffer a 25% point reduction.
- The Twist: Kaori generates 0% Flow Gauge from standard defensive play (folding, reading Suji). She generates Flow exclusively when drawing isolated honors/terminals or surviving turns in 3-Shanten or worse.
**Active Skill: Miracle Chaos (Accidental Yakuman Engine)**

*Consumes Flow Gauge on draw.*

- Tier 1 (25% Flow) – Beginner’s Shuffle: For 2 turns, Kaori automatically discards her least efficient middle tile (3–7), drawing an unseen terminal or wind/dragon honor from the wall.
- Tier 2 (50% Flow) – Honor Magnetism: For 3 draws, multiplies the probability of drawing Dragon tiles (Haku, Hatsu, Chun) and Wind honors by [unspecified].
- Tier 3 (100% Flow) – Kokushi Trajectory (Thirteen Orphans Alignment): If Kaori holds at least 7 unique terminal/honor tiles, her next 3 draws are guaranteed to pull missing unique terminals, pushing her into Kokushi Musou Tenpai.
- Tier 4 (150% Overdrive) – The Idiot-Savant Yakuman: Enters full novice trance. If in Tenpai on any terminal/honor Yakuman wait (Kokushi Musou, Daisangen, or Suuankou), winning draw probability spikes to 75% over the next 2 turns, unlocking an unblockable Yakuman strike.

#### 2. Mihoko Fukuji (Kazekoshi Captain)

**Thematic Passive: Maternal Foresight (The Captain's Seal)**

- Mechanic (The Closed Eye): Mihoko begins every hand with her right eye closed:
  - Generates +25% Flow Gauge from observing opponent actions (melds, Riichi calls, honor discards). Point payouts on minor deal-ins (below [unspecified] points) are reduced by 15%.
- The Twist (Opening the Eye): When Flow Gauge reaches 50% or higher, she opens her heterochromatic right eye:
  - Gains Omniscient River Perception: displays exact Shanten status of all 3 opponents on HUD and grants full immunity to visual camouflage (such as Momoko's stealth).
**Active Skill: Heterochromatic Insight (Heaven’s Eye / Mirror Gate)**

*Consumes Flow Gauge on discard or opponent draw.*

- Tier 1 (25% Flow) – Danger Scan: Scans her hand against all active opponents. Highlights any tile carrying a chance of dealing into a hidden Tenpai with a red danger outline.
- Tier 2 (50% Flow) – Flow Intervention: Forces an opponent currently in Tenpai to have their next draw rerouted to an ineffective tile, delaying their winning turn by 1 rotation.
- Tier 3 (100% Flow) – Full Spectrum Vision: For 3 turns, opponent discard ponds are annotated with exact waiting tiles and danger ratings. Mihoko gains a +50% draw efficiency boost to advance her hand without breaking safe-tile rules.
- Tier 4 (150% Overdrive) – Mirror Gate Tactical Lockout: Mihoko activates absolute defensive reads for 3 full rotations:
  - Discarding into an opponent's Ron wait does not cause illegal network misfires; instead, the deal-in damage is capped to a maximum of 1,000 points (Tanyao flat base), completely insulating her against Mangan/Yakuman ambushes.
  - The opponent whose wait was triggered is placed into Temporary Furiten for 1 full rotation, forcing them to miss further win opportunities on that tile.
  - If Mihoko enters Tenpai during this window, her own winning draw probability is multiplied by [unspecified].

#### 3. Kana Ikeda (Kazekoshi Girls' School)

**Thematic Passive: Cornered Feline (The Desperation Surge)**

- Mechanic (The Underdog Engine):
  - Above [unspecified] points, plays standard Riichi with baseline draw rates.
  - When score drops below [unspecified] points (or in 4th place), "Cat Instinct" engages: Flow Gauge generation accelerates by +60%, and all hands completed gain a natural +1 Han bonus.
- The Twist: If an opponent calls Riichi while Kana holds 1st place, she loses 15% Flow Gauge from panic, and her next draw has a 20% higher chance of being unsafe.
**Active Skill: Wildcat Counter (Ikeda Comeback Burst)**

*Consumes Flow Gauge on draw or call.*

- Tier 1 (25% Flow) – Cat Scratch: Usable only in 3rd or 4th place. Instantly draws a tile connecting into a high-scoring Dora or Aka-Dora sequence.
- Tier 2 (50% Flow) – Desperation Shanten Compression: Usable under [unspecified] conditions. Compresses 1 Shanten step over the next 2 turns, drawing high-value tiles (Dora, honors) from the wall.
- Tier 3 (100% Flow) – Sanbaiman Roar: Usable in Tenpai while trailing in last place. For 3 turns, winning draw weight is boosted by +65%. Winning forces the hand payout to a minimum of Haneman (6 Han) or Sanbaiman (11 Han) if already high-value.
- Tier 4 (150% Overdrive) – Nine-Lives Reversal: Usable when at risk of elimination (score below [unspecified]). Payouts on direct deal-ins are capped at 1,000 pts for 3 turns. Her next drawn tile is guaranteed to hit Tsumo on a completed high-value hand, draining maximum points from all 3 opponents simultaneously.

### Achiga Girls Academy

#### 1. Kuro Matsumi (Vanguard)

**Normal-Passive: Dragon Road (Dora Siphon)**

*Normal-type power: always on at full strength while active, no Flow cost, no tiers.*

- **Opening-hand funnel:** while active, the other three seats' starting hands are dealt/reshaped without any tile matching the opening dora indicator or any red five (banned tiles return to the wall and are replaced by non-dora tiles, conserving all 136 tiles). Kuro's own 13 starting tiles are treated as draws from the same wall funnel: with `D` live dora and `R` draw slots left (current tile + remaining opening tiles + her future live draws), each tile is dora with probability `min(1, D / R)` — the hypergeometric marginal. She therefore can and often does start with dora/red. All final hands are journaled as `shape` actions.
- **Opening dora quota — 3 guaranteed, 4th 50% lost:** for the opening dora kind, Kuro always draws 3 copies; the 4th copy has a 50% chance to be lost in the dead wall instead of drawn to her hand (stored in `state.kuroDoraPlan`). All 3 red fives are always guaranteed and never lost. A five-suit kind includes its red copy among the guaranteed copies, making all four of that kind eligible. The opening allocation swaps any red five in the opening indicator/ura slots for its normal-five twin, moves dead-wall copies of the opening kind and reds into the live pool, and parks the lost 4th (if any) in a safe unrevealed dead-wall slot.
- **Kan dora (after flip; live-wall copies only):** when a kan indicator flips, `enforceDoraOwnership` allocates the new kind once. Copies still live in the wall are added to Kuro's guaranteed draw pool. The 50% dead-wall loss coin is rolled only when all 4 copies are live in the wall; on a lost roll one live copy moves to a safe unrevealed dead-wall slot, otherwise nothing moves. Fewer than 4 live copies means no coin, no relocation, and the dead wall is left untouched; opponent-held/discarded copies are not moved.
- **Opponent lockout & exceptions:** `applyFieldAura` zeroes **every** live dora/red code for opponents, so they never draw dora/red from the live pool except when nothing but dora remain (forced all-zero fallback) or when another power forces/interacts with the draw. `pendingDraw`/`planDraws`/`haiteiAnchor` reservations are left alone; Kuro's explicit Dora Send remains an exception.
- **Funnel (live draws):** live dora (the tile after every revealed dora indicator, including kan dora) and red fives (`0m`/`0p`/`0s`) are fenced for Kuro. On each of her live draws, with `D` fenced dora and `R` remaining draws, `onForceDraw` rolls against `P = min(1, D / R)`: a success takes a fenced dora, a failure suppresses dora for that draw so a non-dora is sampled. More draws left lowers the chance; more dora raises it; once `D >= R` the probability is `1` and every remaining draw is forced to be dora. This is equivalent to uniformly assigning each remaining dora to one of her remaining draw slots (quota sampling). `computeDoraDrawChance(state, seat)` exposes the current rate.
- **Overflow:** overflow happens only when Kuro's remaining draws < live dora after a new kan-dora kind. No special dead-wall handling: the normal funnel has `capacity == drawsLeft`, so every remaining Kuro draw is dora taken from the live pool while opponents keep zero draw weight for live dora/red. Opponents can only get dora when nothing but dora remain (forced) or another power interacts — e.g., Koromo T4's anchored `haiteiAnchor` dora on the final tile is delivered by `takeHaiteiAnchor` before Kuro's funnel, while a last tile drawn by Kuro clears the anchor and goes to Kuro's forced draw.
- **Rinshan protection:** before an opponent's kan replacement draw, `prepareRinshanDraw` swaps a dead-wall dora/red in that rinshan slot with a safe dead-wall slot (or non-dora live tile), so only Kuro can draw dead-wall dora as rinshan.
- **Dora Repulsion:** discarding any dora or red tile (including a riichi declaration discard, riichi or not) disables Dragon Road for the rest of the match, including the one-shot activation. The flag persists across hands through `persistentPowerState`.

**Single Activation: Dora Send (`UsePower`)**

- Once per match, at any point in a hand, Kuro chooses a live dora/red tile and an opposing seat. The tile is reserved into that opponent's `pendingDraw`, becoming their next live draw. It can target any opponent who is not already holding a pending/planned draw; a failed attempt does not spend the one shot. Sent as `{ UsePower: { tile, target } }` and broadcast as `PowerActivated` (`event_type: 'DORA_SEND'`).

> Canonical source: [`characters/07_kuro_matsumi.md`](../characters/07_kuro_matsumi.md); constants `DORA_FUNNEL_WEIGHT = 1000.0` and helpers `computeDoraDrawChance` (`P = min(1, D/R)`), `allocateKanDoraKind`, `enforceDoraSafety`, `protectRinshanDraw` in `engine/powers/rosters/kuro.js`.

#### 2. Yuu Matsumi (2nd / Deputy)

**Normal-Passive: Hot Dams (Manzu + Chun)**

*Normal-type power: always on at full strength, no Flow cost, no tiers.*

- Mechanic: Draw weight is multiplied by **×2.0** (`MANZU_CHUN_BIAS = 2.0`) on every warm tile — the Manzu (Characters) suit (1m–9m, including Aka-Dora `0m`) and the Red Dragon (Chun, `7z`). All other draws are neutral (`×1.0`). `isWarmTile` normalizes the tile first; `onPowerDraw` is unconditional (hand content is ignored) and always active.
- She lives entirely outside the Flow economy: gauge stays pinned at `0`, never accumulates, never drains, and tier commands are ignored for her seat.
- Contributes to Hon'itsu / Chin'itsu Manzu and Chun waits without any strategic overhead — the twist is that she simply *is* warm: no "chill" debuff or metered tradecraft exists in the implemented version.

> Canonical source: [`characters/13_yuu_matsumi.md`](../characters/13_yuu_matsumi.md); implementation `engine/powers/rosters/achiga.js` (`createYuuHooks`, `isWarmTile`, `MANZU_CHUN_BIAS = 2.0`).

#### 3. Shizuno Takakamo (Captain)

**Thematic Passive: The Mountain Depths (Deep Wall Neutralizer)**

- Mechanic (The Anti-Supernatural Zone):
  - Turns 1–11 (Early/Mid Game): Flow Gauge generation is standard; no wall manipulation.
  - Turn 12+ / Last 30 Tiles (The Deep Wall): Activates the "Deep Mountain." In this zone, all opponents' supernatural draw weights, tile magnetism, and guaranteed win scripts are dampened by 70%.
- The Twist: Extremely vulnerable to early blitzkrieg rushers (Yuuki) aiming to win within the first 6–8 turns before the Mountain awakens.
**Active Skill: Mountain Path Command (Wall Unification)**

*Consumes Flow Gauge on draw or in late turns.*

- Tier 1 (25% Flow) – Trail Cleansing: Immediately cleanses active vision or information debuffs affecting her client HUD.
- Tier 2 (50% Flow) – Deep Trail Ascent: Usable when the wall is below 35 tiles. Increases Shizuno's draw efficiency (Uke-ire) by +45% while advancing the table's "Deep Mountain" dampening effect by 5 turns.
- Tier 3 (100% Flow) – Mountain Sovereignty (Zone Lockdown): Locks the wall when [unspecified] tiles remain. For 4 turns, completely silences all opponent active skills and passives (100% suppression) while Shizuno alone receives an un-dampened +50% draw weight.
- Tier 4 (150% Overdrive) – Apex of Mount Achiga (Mountain Sanctuary): Activated in the final 15 tiles of the wall. Preserving the integrity of Ron declarations without toxic total game lockouts:
  - Discarding into opponent waits inflicts a strict Damage Dampener: deal-in damage is capped at 1,000 points.
  - Opponents entering Tenpai in this zone are placed in Late-Wall Hesitation (Turn timers slashed to 2 seconds).
Shizuno gains an 85% chance to draw her winning tile on the penultimate or final turn, taking the hand through a crushing late-wall Tsumo.

#### 4. Ako Atarashi (Middle / Center)

**Thematic Passive: Melodic Cadence (The Meld Conductor)**

- Mechanic (Rhythm & Tempo Theft):
When Ako calls an open meld (Chi/Pon), the player who discarded the called tile loses 2 seconds of decision time on their next turn, and their next draw utility is reduced by -20%.

Each completed meld grants Ako a stacking +10% Flow Gauge generation for the rest of the hand.

- The Twist: Each open meld exposes her hand: she suffers a stacking +8% increase in point damage taken if she deals into an opponent's closed Riichi.
**Active Skill: Rhythmic Shift (Cadence Manipulation)**

*Consumes Flow Gauge on opponent discard or draw.*

- Tier 1 (25% Flow) – Staccato Rhythm (Priority Tempo): Adheres strictly to standard Riichi seat calling constraints (Chi from Kamicha only; Pon/Kan from any seat). When Ako executes any call, the player whose tile was claimed has their turn-decision window reduced to 1.5 seconds for their subsequent turn, and Ako gains an immediate +1 Han bonus on completed speed hands.
- Tier 2 (50% Flow) – Tempo Choke: Upon completing an open meld, forces the next player's draw to be an ineffective terminal or honor tile from the live wall.
- Tier 3 (100% Flow) – Allegro Rush (Lightning Tanyao/Yakuhai): For 3 turns, draw efficiency for speed melds (Tanyao, Yakuhai) spikes by +70%. Opponents attempting to declare Riichi must pay double the Riichi stick cost (2,000 pts).
- Tier 4 (150% Overdrive) – Grand Symphony (The Rhythmic Blitz): For 4 turns, Ako's open calling potential reaches peak efficiency without desynchronizing network turn loops:
  - Every meld called grants an immediate Turn Choke (slashing the discarded player's timer and locking their Flow gain for 1 turn).
  - Rather than creating an illegal 15-tile Taahai hand, Ako maintains strict tile counts ([unspecified] exact hand-size invariant) while each meld adds a stacking +1 Han tempo escalation, transforming rapid open hands into lethal Mangan or Haneman finishes.

### Senriyama Girls' High

#### 1. Toki Onjouji (Vanguard Prodigy)

**Thematic Passive: Fragile Oracle (Frail Precognitive)**

- Mechanic (The Foresight Rhythm): While no open calls (Chi/Pon/Kan) occur, Toki maintains sync with the deterministic live wall. Flow Gauge charges +25% faster, and declaring Riichi gives an inherent +40% bonus probability to hit Ippatsu.
- The Twist (Physical Exhaustion & Disruption Shatter):
  - Call Vulnerability: The instant any player declares an open meld (Chi/Pon/Kan), the timeline splinters. Toki's precognition collapses: her next draw is randomized, and she loses 10% Flow Gauge.
  - Physical Toll: Activating Tier 2 or higher skills drains 1,000 points from her personal score if she fails to win that hand.
**Active Skill: Chrono Perception (Ichijun Saki / Future Sight)**

*Consumes Flow Gauge on draw, Tenpai, or Riichi.*

- Tier 1 (25% Flow) – One Turn Ahead (Ichijun): Displays an ethereal ghost preview of her exact next draw and the next discard of the player to her left, planning turns with 100% certainty.
- Tier 2 (50% Flow) – Two Turns Ahead (Nijun): Extends forecast to 2 full rotations (showing her next 2 draws and upcoming danger discards across the board). Declaring Riichi here raises Ippatsu draw weight to 70%, provided no call interrupts.
- Tier 3 (100% Flow) – Three Turns Ahead (Sanjun Collapse): Projects 3 full turns into the future, highlighting all hidden waits across the board. Winning draw weight multiplies by [unspecified].
  - Toll: If the hand ends in an exhaustive draw or she deals in, Flow Gauge generation is locked at 0% for the next hand.
- Tier 4 (150% Overdrive) – Singularity of Destiny (Ippatsu Tsumo Miracle): Locks the table into an immutable timeline. Open calls (Chi/Pon/Kan) are disabled for all opponents for 1 full rotation. Toki declares Riichi, and the engine guarantees her winning tile arrives on the very next draw, scoring an unavoidable Riichi + Ippatsu + Menzen Tsumo strike with an automatic +2 Han temporal bonus.

### Himematsu High

#### 1. Kyouko Suehara (Captain)

**Thematic Passive: Tournament Grit (Kansai Pragmatist)**

- Mechanic: Zero supernatural aura, but elite tournament-tested fundamentals:
  - Gains +25% bonus Flow Gauge generation when making fast, mathematically optimal discards within 2 seconds.
Reads supernatural match tempo: if an opponent possesses an active supernatural aura or charges a high meter, Kyouko's defense resistance against their direct Ron calls increases by +15%.

- The Twist: When seated against reality-warping monsters (Saki, Koromo, Teru), activating a Tier 3+ skill inflicts cognitive overload on Suehara: her own draw efficiency (Uke-ire) is penalized by -10% for 2 turns as she over-hedges against miracles.
**Active Skill: Strategic Blitz (Information & Velocity)**

*Consumes Flow Gauge on draw, call, or discard.*

- Tier 1 (25% Flow) – Quick Read (Pond Scouting): Scans opponent discard ponds against competitive templates, identifying the single safest suit on the board with 90% accuracy for 3 turns.
- Tier 2 (50% Flow) – Velocity Snip (Fast Hand Acceleration): Pulls a sequential bridge tile from the wall to instantly jump into Tenpai, cutting off slow high-value setups.
- Tier 3 (100% Flow) – Tempo Choke (Disruptive Speed): For 3 rotations, all players' turn decision timers are slashed to 2.5 seconds. Any player running out of time auto-discards (Tsumogiri). Kyouko's own winning draw probability is boosted by +50%.
- Tier 4 (150% Overdrive) – The Captain’s Counter-Assault (Anti-Monster Checkmate): For 3 turns, all supernatural draw-weight bonuses and tile magnetism across the entire table are suppressed to 0%. Winning during this window grants an automatic +2 Han / +30 Fu tactical execution bonus, crushing table leaders with pure fundamentals.

#### 2. Hiroe & Kinue Atago (Ace & Defense Anchor)

**Thematic Passive: Sisterhood Synergy (Kansai Bravado)**

- Mechanic (Dynamic Stance Shifting):
  - Hiroe Stance (Offensive Vanguard - Default): Generates +20% extra Flow Gauge when pursuing open hands and pushing forward into danger. Discards trigger false danger alarms on opponent assist meters.
  - Kinue Stance (Defensive Anchor): Activates automatically whenever score drops below [unspecified] **or** an opponent declares closed Riichi. Payouts on deal-ins are reduced by 20%, and safe-tile draw rates increase by +30%.
- The Twist: In Hiroe (Offensive) Stance, pushing through against an opponent's Riichi imposes a -15% defense penalty for 2 turns if she refuses to fold.
**Active Skill: Atago Dominance (Kansai Whirlwind)**

*Consumes Flow Gauge on draw, call, or Riichi.*

- Tier 1 (25% Flow) – Sister’s Warning (Kinue's Guard): Highlights the safest tile in her hand against all declared threats for the current turn.
- Tier 2 (50% Flow) – Kansai Push (Hiroe's Drive): Guarantees that her next 2 draws advance her hand toward Tenpai (Uke-ire), bypassing defensive locks.
- Tier 3 (100% Flow) – Ace Vanguard Rush: Activated upon declaring Riichi. For 2 turns, winning draw weight (Tsumo) multiplies by [unspecified], and opponents cannot call Chi/Pon on her discards.
- Tier 4 (150% Overdrive) – Unbreakable Castle of South Osaka: Combines Hiroe's firepower with Kinue's defense for 3 turns. Rather than breaking Oshihiki with total Ron bans, any deal-in she incurs is mitigated by 80% (capped at 1,000 points). Winning during this window inflicts a 50% Flow Gauge drain across all three opponents and grants an automatic +2 Han / +20 Fu bonus.

#### 3. Suzu Ueshige (Vanguard)

**Normal-Passive: Explosion — 6–9 Surge / Junchan–Chanta**

*Normal-type power: no Flow cost, no tiers, no manual activation; dormant until activated automatically by opponent-won points.*

- **Dormant & threshold:** she starts every match inactive and all draws are neutral (`×1.0`). A persistent counter (`persistent.suzuOpponentPoints`) accumulates the total points won by other players on settled hands: opponent Ron, Tsumo, each non-Suzu winner of a Double Ron, and Nagashi Mangan all count (even when Suzu is the discarder); Suzu's own wins and exhaustive-draw/noten exchanges do not. Once the counter is **strictly greater than 30,000** (`SUZU_THRESHOLD = 30000`) she activates permanently for the rest of the match. Exactly 30,000 stays dormant. `onSettlement` returns `{ suzuActivated: true }` only on the activating hand.
- **High-number bias:** while active, every `6`–`9` tile in Manzu, Pinzu and Souzu draws at **×2.0** (`HIGH_NUMBER_BOOST`); `1`–`5` tiles, red fives and honors stay at `×1.0` at this layer.
- **Advancing bonus:** a `6`–`9` tile that advances her hand (the `hairiOf` wait set of her concealed hand plus melds; kans count as one 3-tile set) draws at **×4.0** (`×2.0` base × `×2.0` `ADVANCING_BOOST`). Other `6`–`9` tiles stay at `×2.0`, and non-`6`–`9` advancing tiles get no advancing layer.
- **Junchan / Chanta completion surge:** when her hand is 1-shanten or tenpai toward Junchan (Terminal in Each Set) or Chanta (Outside Hand), tiles she needs draw **×2.0** at 1-shanten (`SURGE_ONE_SHANTEN`) and **×3.0** at tenpai (`SURGE_TENPAI`). Locked melds must be legal for the target — only `123`/`789` sequences and terminal triplets/quads for Junchan, plus honor triplets/quads (and honor pairs) for Chanta; any incompatible or malformed meld disqualifies that target. Completed hands must contain at least one terminal sequence, so pure Honroutou / Chinroutou waits are excluded. Surge multipliers stack with the `6`–`9` layers: a needed `7`/`8`/`9` that advances draws **×8.0** at 1-shanten and **×12.0** at tenpai, needed non-`6`–`9` tiles draw ×2.0 / ×3.0, and `6` caps at ×4.0 because it never participates in Junchan or Chanta.
- **HUD:** the normal passive pill shows `Inactive — N/30,000 opponent points` while dormant and switches to `Active — 6-9 Surge` or the current mode (Junchan/Chanta 1-shanten or tenpai) with advice explaining the stacking weights.

> Canonical source: [`characters/14_suzu_ueshige.md`](../characters/14_suzu_ueshige.md); implementation `engine/powers/rosters/suzu.js` (`createSuzuHooks`, `SUZU_THRESHOLD = 30000`, `HIGH_NUMBER_BOOST = 2.0`, `ADVANCING_BOOST = 2.0`, `SURGE_ONE_SHANTEN = 2.0`, `SURGE_TENPAI = 3.0`).

### Shiraitodai High

#### 1. Teru Miyanaga (Vanguard Ace & Inter-High Champion)

**Thematic Passive: Shoumakyou (Mirror of the Demonic Realm) & The Escalation Helix**

- Mechanic (The Observation Turn & The Winning Streak):
- Phase 1: Shoumakyou (Hand 1 Scouting): During the first hand, Teru generates 0% natural Flow Gauge and cannot win via Ron. Instead, she surveys the table. For every opponent activating an active skill, entering Tenpai, or calling melds, Teru logs their tendencies, permanently gaining a stacking +10% defense resistance against that player for the match.
- Phase 2: The Escalation Helix: Winning her first hand engages the Escalation Helix. Subsequent wins in an unbroken streak forcibly increase in base scoring tier:
  - Wins are heavily biased toward Menzen Tsumo, draining equal points from all three opponents.
- The Twist (Streak Shatter): If an opponent scores any win or forces an exhaustive draw where Teru is not in Tenpai, the Escalation Helix instantly resets to Stage 0.
**Active Skill: Absolute Dominion (The Endless Escalation)**

*Consumes Flow Gauge on draw, Tenpai, or round start.*

- Tier 1 (25% Flow) – Shoumakyou: Piercing Reflection: Focuses her mirror on an opponent for 3 turns, revealing their Shanten distance and Tsumogiri status. Teru's hand-advancing draw weight increases by +35%.
- Tier 2 (50% Flow) – Helix Momentum: Usable after winning hand. Guarantees hand structure naturally accommodates at least +1 additional Han (prioritizing Dora, Pinfu, or flushes) and boosts winning draw chance by +50%.
- Tier 3 (100% Flow) – Unbroken Orbit (The Tsumo Mandate): Usable in Tenpai during an active streak. For 3 rotations, live wall filters dead tiles, granting a 75% probability to hit Menzen Tsumo. Opponents cannot call Chi/Pon on discards.
- Tier 4 (150% Overdrive) – Escalation Capstone (Ascending Yakuman Surge): Usable on Streak Hand 5 or higher.
  - Rather than demanding impossible 136-tile wall rewrites to assemble a physical shape mid-hand, the engine applies an Active Hand Value Override:
  - Unseen live wall draws are heavily weighted (90% Tsumo probability) toward completing Teru's active closed wait.
  - When she wins, the engine applies a Flat Score Override to Yakuman value (32,000 pts / 48,000 pts Oya), regardless of whether the hand is an official Yakuman pattern, fulfilling the narrative inevitability of Chuuren Poutou safely within the rules engine.

#### 2. Sumire Hirose (Deputy)

**Thematic Passive: The Master Archer (Nerai-Uchi / Target Sniping)**

- Mechanic (The Target Lock): At the start of each hand, Sumire designates one specific player as her Designated Target:
  - Winning tile waits have a draw attraction into the Target's hand, heavily tempting them to draw and discard her winning tile.
  - Calling Ron on her Designated Target increases point payout by +25% and drains 20% of their Flow Gauge.
- The Twist: Non-targeted opponents declaring Riichi inflict a -20% defensive penalty on Sumire, and her target lock breaks if she folds or deals into an untargeted opponent.
**Active Skill: Piercing Arrow (Sharpshooter’s Release)**

*Consumes Flow Gauge on draw, Tenpai, or opponent discard.*

- Tier 1 (25% Flow) – Bowstring Tension: Scans Designated Target's river for 3 turns, highlighting their most frequently discarded suits and boosting Sumire's draw efficiency within those suits by +30%.
- Tier 2 (50% Flow) – Arrowhead Calibration: Activated when in Tenpai. Over the target's next 2 turns, their probability of drawing Sumire's winning tile from the wall increases by +45%.
- Tier 3 (100% Flow) – Nerai-Uchi: Heartseeker Shot: Places the Designated Target under the Sniped State for 4 turns: target's safety evaluation and Suji logic are scrambled on HUD, and discarding into Sumire's wait yields an unavoidable Ron with +1 Han / +20 Fu.
- Tier 4 (150% Overdrive) – The Tiger Princess Release (ToraHime Apocalypse): Locks onto all three opponents simultaneously for 3 turns. Discard river appears completely safe (0% danger rating). Any opponent discarding into her wait suffers a devastating Direct Ron Haneman / Baiman, transferring 100% of the point cost onto the dealing player while refunding 50% of Sumire's Flow Gauge.

#### 3. Takami Shibuya (Middle / Center)

**Normal-Passive: Harvest Time (Autumn Granary)**

*Normal-type power: always on at full strength, no Flow cost, no tiers.*

- **Harvest:** Takami's own first discard of every hand (including dealer-repeat hands) is banked in the persistent granary. Opponent discards and her later discards in the same hand are ignored.
- **All Last payoff:** every server match is a full 8-hand hanchan, so All Last is South 4 (kyoku index 7). When All Last — or a repeated/continued All Last hand — begins, `onPreDeal` selects harvested tiles from newest to oldest, keeping up to 13 and respecting the four-copy physical limit of each exact tile code (red fives remain distinct codes). Earlier discards beyond the latest 13 are ignored.
- **Starting hand:** the selected tiles are reserved from the full pool before the wanpai and other hands are allocated, become her 13-tile starting hand (with a normal random fill when fewer than 13 were harvested), and conserve all 136 tiles. The hand is journaled with `harvest` + `shape` actions.
- **Repeat:** if the dealer keeps the deal / enchousen continues in All Last, the repeated hand harvests its first discards again and the next repeated All Last starting hand uses the newest 13 tiles.

> Canonical source: [`characters/09_takami_shibuya.md`](../characters/09_takami_shibuya.md); implementation `engine/powers/rosters/takami.js`.

#### 4. Awai Oohoshi (Captain & 1st-Year Monster)

**Thematic Passive: Spatial Distortion (The Cursed Starting Wall)**

- Mechanic (The 5-to-6 Shanten Curse): At the start of every hand where Awai has Flow Gauge, the engine applies an initial distribution penalty to all three opponents:
  - Opponents are heavily biased to deal with fragmented 5-Shanten or 6-Shanten hands with initial pair/sequence counts reduced by -40%.
  - Awai's starting hand is curated to sit within 1-Shanten or 2-Shanten.
- The Twist: If an opponent overcomes the terrible start and declares Riichi before Awai enters Tenpai, Awai suffers an "Ego Shock": loses 20% Flow Gauge and Double Riichi skills are locked out for that hand.
**Active Skill: Sovereign of the Corner (Double Riichi & Dead-Wall Cornering)**

*Consumes Flow Gauge on turn 1, draw, or Riichi.*

- Tier 1 (25% Flow) – Corner Wall Squeeze: Forces opponents to draw exclusively from the cold outer corners of the wall (low-utility terminals and guest winds) for 3 turns.
- Tier 2 (50% Flow) – Turn-1 Seeded Resonance (Pre-Deal Tenpai Bias):
  - Rather than illegally swapping physical hand tiles mid-turn, if Awai enters the hand with Flow Gauge, the server-side deck shuffler biases her initial 13-tile deal with dense block cohesion (0-Shanten or 9-tile Uke-ire 1-Shanten).
  - This delivers an 80% natural probability of entering Tenpai on Turn 1 for an authentic, rules-compliant Double Riichi (W-Riichi) declaration without violating tile conservation.
- Tier 3 (100% Flow) – Four-Corner Multiplier (Corner Dora Bonus): Usable upon declaring Riichi/Double Riichi. Rather than rewriting memory pointers for the dead wall, Awai’s winning resolution gains an automatic additive +4 Han ("Corner Force") modifier, simulating a quadruple Ura-Dora payout without desyncing anticheat logs.
- Tier 4 (150% Overdrive) – The Queen's Dominion (Double-Riichi Yakuman Gate): Declares Turn-1 Double Riichi with an unblockable aura: opponents' decision timers are cut to 2 seconds and open calls are disabled for 2 rotations. Her winning self-draw probability is set to 85%, delivering a Double Riichi + Ippatsu + Menzen Tsumo + Corner Force strike (Sanbaiman / Counted Yakuman).

#### 5. Myeonghwa Choe (Rinkai)

**Normal-Passive: Wind Specialization (Venter)**

*Normal-type power: always on at full strength, no Flow cost, no tiers.*

- **Opening wind triplets (hands 1–16):** every opening hand reserves three copies of her seat wind before the wanpai and other hands are dealt. In South round it also reserves three copies of the round wind (South) when distinct; a double wind is three copies total. Remaining slots are filled randomly and tile conservation is exact.
- **No pre-ascension wind draw affinity:** during hands 1–16 her live draws are unweighted — every tile, including all four winds (`1z`–`4z`), is ×1.0 unless Windsong boosts it.
- **Wind God Ascendant (>16 physical hands):** once more than 16 physical hands have been played (hand 17 onward, counting dealer repeats and overtime), the South round-wind ability disappears: opening hands still reserve three copies of her seat wind every hand, but never the South round-wind triplet (even in South round). From that hand on her live draws weight all four wind kinds (`1z`–`4z`) at ×3.0; non-winds remain ×1.0.

**Once-per-Hanchan Activation: Windsong (`UsePower`)**

- Sing to boost her luck for the rest of the current round (hand): tiles in `hairiOf(analysisHand).wait` (improving/winning draws) draw at ×2.0. After Wind God Ascendant this stacks multiplicatively with ×3.0 wind weight (a wind wait reaches ×6.0); before ascension a wind wait reaches only ×2.0. Expires next hand; the one-shot persists for the match. Sent as `{ UsePower: {} }` and broadcast as `PowerActivated` (`event_type: 'WINDSONG'`) with a cut-in, log entry and synthesized wind chime.

> Canonical source: [`characters/11_myeonghwa_choe.md`](../characters/11_myeonghwa_choe.md); implementation `engine/powers/rosters/myeonghwa.js` (`WIND_DRAW_WEIGHT = 3.0`, `LUCK_BOOST = 2.0`, `ASCENSION_AFTER_HANDS = 16`).
