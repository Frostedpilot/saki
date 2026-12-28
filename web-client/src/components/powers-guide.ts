import { html, TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { GameStore } from '../state/store';
import { renderSakiCard } from './saki-card';
import { dialogRef, handleDialogKeydown } from './modal-a11y';

export type PowerType = 'flow' | 'normal';

export interface PowerTierGuide {
  tier: number;
  cost: number;
  name: string;
  text: string;
}

export interface PowerGuideEntry {
  key: string;
  character: string;
  school: string;
  powerName: string;
  type: PowerType;
  summary: string;
  passiveName: string;
  passive: string[];
  tiers?: PowerTierGuide[];
  notes?: string[];
}

export const POWER_GUIDE_ENTRIES: PowerGuideEntry[] = [
  // ---------------------------------------------------------------- Flow
  {
    key: 'saki',
    character: 'Saki Miyanaga',
    school: 'Kiyosumi High',
    powerName: 'Rinshan Kaihou / Ridge Resonance',
    type: 'flow',
    summary:
      'A score-equilibrium passive that rewards staying near the start score, plus the dead wall’s premier kan-and-rinshan finisher.',
    passiveName: 'Platitude Equilibrium',
    passive: [
      'While her net score delta stays within ±1,500 of her 25,000 start score, closed-triplet draw weight is boosted ×1.35.',
      'Defensive play feeds the gauge: discarding a Genbutsu tile against an opponent’s Riichi awards bonus Flow generation, and taking under 4,000 damage grants a flat Flow refund.',
      'If she pulls far ahead or falls deep behind, the equilibrium bonus switches off — Saki has to manage her score as well as her hand.',
    ],
    tiers: [
      {
        tier: 1,
        cost: 25,
        name: 'Ridge Glimmer',
        text: 'On a kan, pins the upcoming rinshan replacement to a live winning wait at tenpai, or the best live advancing tile otherwise. The kan-dora indicator is seeded toward a useful held tile.',
      },
      {
        tier: 2,
        cost: 50,
        name: 'Twin Ridges',
        text: 'Guarantees the current rinshan as above and chains the next dead-wall slot with the fourth copy of a second triplet when available, setting up an immediate second kan.',
      },
      {
        tier: 3,
        cost: 100,
        name: 'Triple Summit',
        text: 'Guarantees the current rinshan and chains further slots with fourth copies while steering the kan-dora toward her strongest held tiles.',
      },
      {
        tier: 4,
        cost: 150,
        name: 'Suukantsu Climax',
        text: 'Requires three closed triplets. Guarantees the rinshan with an exact live wait and pins the far dead-wall slot to a live wait for the double-yakuman Suukantsu line.',
      },
    ],
    notes: [
      'Kan declarations spend the armed tier; the guarantee is never an exhausted tile kind.',
      'Every tier keeps the on-deck rinshan guaranteed — the higher tiers add chained kans, extra value and yakuman potential.',
    ],
  },
  {
    key: 'nodoka',
    character: 'Nodoka Haramura',
    school: 'Kiyosumi High',
    powerName: 'Digital Mahjong',
    type: 'flow',
    summary:
      'A calculating efficient-play engine that converts good discards into Flow, then spends it on probability filters and safe-tile control.',
    passiveName: 'Etopen’s Anchor / Nodocchi Mode',
    passive: [
      'Below 50% Flow (Human Stance): discarding the tile with the maximum Uke-ire gain awards +3.5% Flow instead of the +1.5% baseline. A clearly suboptimal discard loses Flow.',
      'At 50% Flow she enters Nodocchi Mode: immune to information-distortion and vision debuffs, with the HUD showing clean reads of the table.',
      'Human Stance carries a small defensive weakness against hell-waits and suji traps; efficient play is how she reaches Nodocchi Mode.',
    ],
    tiers: [
      {
        tier: 1,
        cost: 25,
        name: 'Statistical Filter',
        text: 'On turns 1–8, for the next 3 draws set the weight of isolated terminal/honor tiles to 0, compressing draws toward suited middle tiles for faster hand advancement.',
      },
      {
        tier: 2,
        cost: 50,
        name: 'Optimal Discard Matrix',
        text: 'Highlights the intersection of tiles that are 100% safe (Genbutsu) against every opponent threat. If she holds no safe tile, her draw is sampled only from the safe subset — no Ron immunity is granted.',
      },
      {
        tier: 3,
        cost: 100,
        name: 'Machine Shanten Compression',
        text: 'During turns 5–10 at 1–2 shanten, computes the two best bridge tiles toward tenpai and sets both weights to ×15.0 for her next two draws.',
      },
      {
        tier: 4,
        cost: 150,
        name: 'Absolute EV Singularity',
        text: 'At tenpai on turn 7 or later, lasts 3 turns: every drawn tile comes from the common safe subset (0% deal-in risk) while her winning wait draws at ×4.0.',
      },
    ],
    notes: [
      'Her defense is about drawing safely rather than blocking opponents’ Ron buttons — player agency is always preserved.',
      'T2 has no “Ron immunity” and no accuracy roll; it strictly computes the safe-tile intersection.',
    ],
  },
  {
    key: 'yuuki',
    character: 'Yuuki Kataoka',
    school: 'Kiyosumi High',
    powerName: 'East Wind Blitz / Tacos',
    type: 'flow',
    summary:
      'An East-round tempo monster who charges fast with simple tiles and fast calls, then fights a South-round sugar crash.',
    passiveName: 'Fast-Twitch Metabolism (Taco Rush)',
    passive: [
      'East rounds: +3.0% Flow per legal discard (double the baseline). Simple numbers 2–8 and East Wind tiles receive ×1.30 draw weight, and table decision clocks tighten to 6 seconds.',
      'East accelerators: calling an open meld on turns 1–5 grants +10% flat Flow; winning as dealer in East grants +25% Flow.',
      'South rounds (Sugar Crash): Flow generation falls to +0.75% per discard, and dealing in during South increases the payout by 15% while draining 25% Flow.',
    ],
    tiers: [
      {
        tier: 1,
        cost: 25,
        name: 'Quick Bite',
        text: 'On draws during turns 1–5, pulls a single live tile that completes a sequence or enables an open Chi/Pon call.',
      },
      {
        tier: 2,
        cost: 50,
        name: 'Spicy Southward Defense',
        text: 'South-round stabilization: suppresses the Sugar Crash Flow penalty and grants protection against one direct Ron during the current hand.',
      },
      {
        tier: 3,
        cost: 100,
        name: 'East Wind Onslaught',
        text: 'While dealer in East: East Wind honor tiles and active dora draw at ×3.0. On winning, swaps the active dora indicator with an unseen matching dead-wall tile for a legal +2 han bonus.',
      },
      {
        tier: 4,
        cost: 150,
        name: 'Ultimate Fiesta',
        text: 'On turn 1 of an East hand, guides her first 3 draws along a pure Tanyao/Yakuhai trajectory to reach tenpai by turn 4, then boosts her winning-wait tsumo weight to 75% across turns 4–7.',
      },
    ],
    notes: [
      'T4 is not mind control: it only shapes her own draws and keeps the guarantee inside tile conservation.',
      'Opponents can calm her down by calling melds and by surviving into the South round, where her Flow economy naturally slows.',
    ],
  },
  {
    key: 'mako',
    character: 'Mako Someya',
    school: 'Kiyosumi High',
    powerName: 'Memory Vision / Parlor Archive',
    type: 'flow',
    summary:
      'Dormant early, then a ramping archive specialist who spends late-game Flow on river reads, wall reroutes and hidden-wait recall.',
    passiveName: 'The Parlor Archive',
    passive: [
      'Turns 1–6 are a dormant observation phase with 0% Flow generation.',
      'From turn 7 onward she gains +2.5% Flow, ramping +0.5% per subsequent turn (+3.0% on turn 8, +3.5% on turn 9, and so on).',
      'With glasses off after activating a skill: −10% defense against closed Riichi hands, but +35% tile-reading accuracy against players who have made open melds (surfacing likely waits on her HUD).',
    ],
    tiers: [
      {
        tier: 1,
        cost: 25,
        name: 'Match Recognition',
        text: 'Compares the discard pond against historical parlor layouts and highlights guaranteed safe discards against the leading opponent for 2 turns.',
      },
      {
        tier: 2,
        cost: 50,
        name: 'Flow Reroute',
        text: 'For her next 3 draws, tilts the live wall toward a winning parlor-layout pattern, increasing personal Uke-ire efficiency by 40%.',
      },
      {
        tier: 3,
        cost: 100,
        name: 'River Mirroring',
        text: 'Targets one opponent for 4 turns: her draws mimic and choke that opponent’s river, siphoning their tempo.',
      },
      {
        tier: 4,
        cost: 150,
        name: 'Omnipresent Parlor Recall',
        text: 'Highlights every hidden tenpai wait across all three opponents for the rest of the hand. Winning grants an automatic +1 han / +20 fu bonus.',
      },
    ],
    notes: [
      'Her whole economy starts late — the earlier you pressure her, the less Flow she has to spend.',
      'Removing the glasses is a real trade-off: hand-reading accuracy rises while closed-Riichi defense drops.',
    ],
  },
  {
    key: 'hisa',
    character: 'Hisa Takei',
    school: 'Kiyosumi High',
    powerName: 'Bad-Wait Chaos / Hell-Wait Intimidation',
    type: 'flow',
    summary:
      'A gambler who weaponizes ugly waits, bluff Riichi pressure, trap tiles and late-wall hell-wait dominance.',
    passiveName: 'The Gambler’s Bravado',
    passive: [
      'Bad-wait paradox: entering tenpai on a wide ryanmen wait imposes a −30% draw weight on winning tiles; tanki, kanchan, penchan and hell waits multiply the exact winning tile by ×3.0.',
      'Showmanship Slam: declaring Riichi drains 10% Flow from all three opponents. The risk: dealing in while in Riichi increases the payout penalty by 25%.',
      'Her hand is built to win ugly — normal multi-sided waits are weaker for her than a sharp single-tile wait.',
    ],
    tiers: [
      {
        tier: 1,
        cost: 25,
        name: 'Phantom Intimidation',
        text: 'At 1-shanten during turns 7–12, projects a Riichi-level threat aura for 3 turns without actually declaring Riichi. Opponents read her as tenpai and fold, while she remains free to advance legally without any chombo risk.',
      },
      {
        tier: 2,
        cost: 50,
        name: 'Jigoku Trap Forge',
        text: 'When shifting into a 1-tile wait, finds the last remaining copy of that winning tile and injects it into the upcoming draw sequence of an opponent who is folding — they evaluate it as safe and discard into her wait.',
      },
      {
        tier: 3,
        cost: 100,
        name: 'Chaos Slap Tsumo',
        text: 'At tenpai on a 1- or 2-tile ugly wait, boosts the remaining winning-tile weight to 70% for 3 turns. Winning by tsumo drains 25% Flow from all three opponents.',
      },
      {
        tier: 4,
        cost: 150,
        name: 'Absolute Hell Dominance',
        text: 'When the live wall is below 25 tiles in hell-wait tenpai: win-tile draw probability rises to 85% on the final turns, deal-in damage during the window is dampened by 50%, and opponents holding her winning tile get 4-second decision clocks.',
      },
    ],
    notes: [
      'T1 is a perception war, not a fake Riichi declaration — no no-ten penalty is waived and no chombo is triggered.',
      'T2 uses the real remaining copy of her wait; if none is live, the trap has nothing to place.',
    ],
  },
  {
    key: 'koromo',
    character: 'Koromo Amae',
    school: 'Ryuumonbuchi High',
    powerName: 'Haitei Raoyue / Darkness',
    type: 'flow',
    summary:
      'A deep-wall executioner whose lunar phase scales Flow generation and whose overdrive reserves the final tile of the live wall.',
    passiveName: 'Lunar Phase Resonance (Getsuei)',
    passive: [
      'The lunar clock modulates Flow generation: crescent hands reduce generation (−25%), while full-moon hands and dealer streaks accelerate it (+50%).',
      'At 50% Flow or more in the full-moon phase, her HUD reveals opponents entering 1-shanten or tenpai with lunar pulses.',
      'Lonely Child Syndrome: if an opponent scores a Haneman or higher off her direct discard, the moon resets to New Moon for 2 hands, disabling her aura read and locking passive gauge gain.',
    ],
    tiers: [
      {
        tier: 1,
        cost: 25,
        name: 'Chilling Gaze',
        text: 'For 3 turns, opponents who take longer than 5 seconds to discard lose 5% Flow per second of hesitation, siphoned into Koromo’s pool.',
      },
      {
        tier: 2,
        cost: 50,
        name: 'Oceanic Shanten Mire',
        text: 'For 4 turns, all three opponents’ draw weight for tiles that would decrease their shanten is multiplied by ×0.60 (−40%).',
      },
      {
        tier: 3,
        cost: 100,
        name: 'Haitei Gravity',
        text: 'With 20 or fewer live tiles: Koromo’s advancing draw weight becomes ×2.5, her final-tile winning wait weight rises to 75%, and opponents outside closed Riichi have their Ron payout capped at Mangan.',
      },
      {
        tier: 4,
        cost: 150,
        name: 'Submerged Abyss / Haitei Raoyue',
        text: 'At tenpai with 14 or fewer live tiles: opponents’ tenpai-completing draws are dampened ×0.20 (−80%) and Koromo’s best winning wait is pinned as the very last live tile. Each opponent meld call reduces her Overdrive win rate by 25%; three calls steal the anchored tile outright.',
      },
    ],
    notes: [
      'T4 is an engine-level Haitei anchor: the pinned reservation is delivered at the final live tile and is visible through the HUD status line.',
      'Calls matter against her: every opponent Chi/Pon/Kan advances the wall and weakens the abyss anchor.',
    ],
  },

  // ---------------------------------------------------------------- Normal
  {
    key: 'saki-normal',
    character: 'Saki Miyanaga',
    school: 'Kiyosumi High',
    powerName: 'Ridge Bias / Ridge Resonance (Normal)',
    type: 'normal',
    summary:
      'The always-on “Extreme” Saki: fourth-copy kan magnetism and a pinned rinshan replacement, balanced by a clean opponent-kan weakness.',
    passiveName: 'Ridge Bias / Ridge Resonance',
    passive: [
      'Whenever Saki holds a triplet of a tile — concealed or as an open pon — the live fourth copy draws at ×4.0 weight. At tenpai that fourth copy jumps to ×30.0 weight, fishing for the kan/rinshan line.',
      'Aka-aware: a red five counts as the matching five for triplet and fourth-copy checks.',
      'Whenever she declares a kan, the replacement dead-wall slot is pinned: if she is tenpai on the kan, the exact live winning wait is placed on the rinshan slot for a 100% Rinshan Kaihou tsumo. Otherwise, when no live winning wait exists, the slot is pinned to a live tile that strictly lowers her shanten (strongest gain first, never an exhausted kind); if no such tile exists, the kan declines without altering the dead wall.',
      'Weakness: any kan declared by another player in the same hand disables her power for the rest of that hand. Her own kan does not.',
    ],
    notes: ['No gauge, no tiers, no arming — the passive and her own kan guarantee are always on unless severed.'],
  },
  {
    key: 'yuuki-normal',
    character: 'Yuuki Kataoka',
    school: 'Kiyosumi High',
    powerName: 'First Dealer — Normal Distribution Opening',
    type: 'normal',
    summary:
      'A dealer-run specialist who rolls a Gaussian opening hand each active hand and becomes dead weight the moment the deal passes.',
    passiveName: 'First Dealer — Normal Distribution Opening',
    passive: [
      'Active while she remains the first East dealer of the match — the initial East 1 deal and every dealer-repeat hand. Once a hand starts with another seat as dealer, she is permanently dead weight for the rest of the match, even if she later becomes dealer again.',
      'Every active hand rolls Z ~ N(0, 1). Closer to the mean is better: |Z| ≤ 0.10 gives a Tenhou setup (forced winning first draw); ≤ 0.35 gives 0 shanten; ≤ 0.70 gives 1; ≤ 1.10 gives 2; ≤ 1.65 gives 3; otherwise 4 shanten.',
      'Her opening hand is reshaped to the exact rolled shanten target from the live inventory, conserving all 136 tiles. A Tenhou roll forces her first live draw to be a winning tile, scoring Tenhou on the opening tsumo.',
      'Active dealer hands boost shanten-reducing draws scaled by closeness to the mean: winning waits from ×4.0 up to ×12.0, advancing tiles from ×1.5 up to ×4.0.',
      'Counterplay: every call by another player while active halves the current draw-boost excess for the rest of that hand (÷2, ÷4, ÷8, …); the counter resets next hand. Her own calls do not count.',
    ],
    notes: [
      'No Flow gauge or tiers — the entire power is a fresh normal roll per active dealer hand plus opponent-call counterplay.',
    ],
  },
  {
    key: 'yuu',
    character: 'Yuu Matsumi',
    school: 'Achiga Girls Academy',
    powerName: 'Hot Dams (Manzu + Chun)',
    type: 'normal',
    summary: 'A straightforward constant affinity: every Manzu tile and the Red Dragon draws twice as often.',
    passiveName: 'Hot Dams',
    passive: [
      'Draw weight is ×2.0 for every warm tile: all Manzu tiles 1m–9m (including the red 0m) and the Red Dragon Chun (7z). All other tiles stay at ×1.0.',
      'Always on at full strength; no gauge, no tiers, no activation and no strings attached.',
    ],
    notes: [
      'Naturally nudges her toward Honitsu / Chinitsu Manzu and Chun-based yakuhai hands, simply by making those tiles more likely.',
    ],
  },
  {
    key: 'kuro',
    character: 'Kuro Matsumi',
    school: 'Achiga Girls Academy',
    powerName: 'Dragon Road (Dora Siphon)',
    type: 'normal',
    summary:
      'A table-wide dora ownership rule: opponents are locked out of dora and red fives, while Kuro’s opening hand and live draws funnel those tiles to her.',
    passiveName: 'Dragon Road (Dora Siphon)',
    passive: [
      'Opponents never draw or get dealt live dora or red fives. Kuro receives 3 guaranteed copies of each active dora kind; the 4th copy has a 50% chance to be lost in the dead wall instead. All 3 red fives are always guaranteed, and a five-suit dora kind includes its red copy.',
      'Opening hand and live draws use a hypergeometric funnel: with D live dora copies and R remaining draw slots, each draw is dora with probability min(1, D/R). Once D ≥ R, every remaining Kuro draw is forced to be dora.',
      'Kan dora is allocated after the indicator flips from the copies still live in the wall. The 50% loss coin is rolled only when all 4 copies of the new kind are live; otherwise no dead-wall change happens and opponent-held copies stay where they are.',
      'Opponent lockout covers every live dora/red code; if the wall runs down to nothing but dora, the engine’s all-zero fallback still forces a draw. Other powers’ forced draws and reservations are not scrubbed.',
      'Rinshan protection: an opponent’s kan replacement slot is kept off dead-wall dora/red; Kuro may still draw dead-wall dora on her own rinshan.',
      'Dora Repulsion: discarding any dora or red tile — including a Riichi declaration discard — disables Dragon Road for the rest of the match, including the one-shot send.',
      'One single activation per match: Dora Send chooses a live dora/red and an opposing seat, reserving that tile as that opponent’s next live draw. Failed attempts do not spend the one shot.',
    ],
    notes: [
      'Overflow (fewer remaining draws than live dora after a kan) simply means every remaining Kuro draw is dora while opponents keep zero live-dora weight.',
      'Her opponent lockout is the reason cross-power interactions matter — e.g. another power forcing a dora draw can bypass the wall weights.',
    ],
  },
  {
    key: 'takami',
    character: 'Takami Shibuya',
    school: 'Shiraitodai High',
    powerName: 'Harvest Time (Autumn Granary)',
    type: 'normal',
    summary:
      'A cross-hand banker who stores her own first discard every hand, then returns in All Last with the latest thirteen as her starting hand.',
    passiveName: 'Harvest Time (Autumn Granary)',
    passive: [
      'In every hand, Takami’s own first discard is banked into a persistent granary. Opponents’ discards and her later discards in the hand are ignored.',
      'Dealer repeats repeat the harvest: each repeated hand banks its first discard too, appending to the same granary.',
      'In All Last (the final hand of an 8-hand hanchan, South 4) — and on every repeated All-Last or enchousen hand — the newest 13 harvested tiles become her starting hand. Earlier discards beyond the newest 13 are ignored, and repeated tile kinds respect the physical four-copy limit (red fives remain distinct).',
      'If fewer than 13 tiles have been collected, the harvested tiles are included and the remaining starting slots are filled by a normal deal. The reservation happens before the wanpai and other hands are dealt, so tile conservation stays exact.',
    ],
    notes: [
      'Before All Last she has no draw bias or active tiers: the entire power is planning which first discard each hand leaves behind.',
    ],
  },
  {
    key: 'koromo-normal',
    character: 'Koromo Amae',
    school: 'Ryuumonbuchi High',
    powerName: 'Lunar Clock (Normal)',
    type: 'normal',
    summary:
      'A match-long lunar cycle that scales Koromo’s draws and opponent suppression across hands, with a locked Haitei anchor waiting below 20 live tiles.',
    passiveName: 'Lunar Clock (8-Hand Moon Cycle)',
    passive: [
      'The moon advances on every physical hand, including dealer repeats and overtime, repeating every 8 hands. Phase maxima are linear: New Moon 0 → Waxing Crescent 0.25 → First Quarter 0.5 → Waxing Gibbous 0.75 → Full Moon 1 → Waning Gibbous 0.75 → Last Quarter 0.5 → Waning Crescent 0.25, then wrap.',
      'Clouding the moon: every committed call/meld by another seat dims the current hand. cloudFactor = max(0.5, 1 − calls/8) — 4 calls reduce effective illumination to 50% of the phase maximum, and it never falls lower. Own calls are ignored; clouds reset every hand.',
      'Self draw weights use effective L = phaseMax × cloudFactor: advancing tiles draw at 1 + 1.5L; winning waits at 1 + 4L. When live wall ≤ 14, winning waits multiply again by 1 + 2L, reaching 15.0 at Full Moon and fading to 1.0 at New Moon.',
      'High-value bias when L > 0.3: active dora kinds, red fives, dragons, round wind and seat wind also draw toward value. Advancing/winning high-value tiles multiply by 1 + L; non-advancing high-value tiles get at least weight max(base, 1 + L).',
      'Opponent field aura: all other seats draw useless tiles — tiles outside their current shanten-reducing/winning wait set — more often, with weight ×(1 + L). Melds including kans count as one 3-tile set in the analysis.',
      'Locked Haitei anchor: once live wall is strictly below 20 tiles and Koromo is tenpai, her best live winning wait is pinned into the engine’s reservation and held out of opponents’ weights and her own early draws until the final live tile. If she changes her wait/hand after the anchor is set, the anchor tile does not change.',
    ],
    notes: [
      'If another seat draws the last live tile, the anchor clears and the last tile is still the pinned tile. If all waits are dead, no anchor is set; reaching tenpai later below 20 can still pin one.',
      'Her anchor composes with Kuro’s dora fence — a reserved final dora goes to the anchored Haitei tile rather than the funnel.',
    ],
  },
  {
    key: 'myeonghwa',
    character: 'Myeonghwa Choe',
    school: 'Rinkai Girls’ High',
    powerName: 'Wind Specialization / Windsong',
    type: 'normal',
    summary:
      'The God of Wind opens with guaranteed seat-wind triplets — plus the South round-wind triplet before hand 17 — then ascends to weight every live wind draw ×3.0 and sings once per hanchan to sharpen her luck for a round.',
    passiveName: 'Wind Specialization (Venter)',
    passive: [
      'Every starting hand receives three copies of Myeonghwa’s seat wind, reserved from the live pool before the wanpai and other hands are dealt. Until physical hand 16, South round also adds three copies of the round wind (South); when seat and round wind are the same, the double wind is three copies total so the four-copy physical limit is respected.',
      'Before ascension her live draws have no wind weighting: every tile, wind or not, stays at ×1.0 unless Windsong boosts it.',
      'Wind God Ascendant: once more than 16 physical hands have been played (hand 17 onward, counting dealer repeats and overtime), the South round-wind ability disappears — starting hands still guarantee three copies of her seat wind, but never the South round wind. From that hand on, her live draws weight every wind tile (East, South, West, North) ×3.0; non-winds stay at ×1.0.',
      'Windsong (once per hanchan): sing to boost her luck for the rest of the current round (hand). Tiles that improve her hand or complete her wait draw ×2.0; after Wind God Ascendant this stacks multiplicatively with the ×3.0 wind weight (a wind wait reaches ×6.0). The boost expires next hand; the one shot stays spent for the match.',
    ],
    notes: [
      'Normal-type: no Flow gauge or tiers. Every opening triplet — seat wind, plus South round wind before hand 17 — uses the Phase 0 pre-deal reservation path; Wind God Ascendant switches on the ×3.0 live-wind draw weight via a persistent hand counter.',
      'The Sing button appears on her own passive badge while Windsong is unused and activation is allowed. Activation broadcasts Windsong with a cut-in, log entry and synthesized wind-chime cue.',
    ],
  },
  {
    key: 'suzu',
    character: 'Suzu Ueshige',
    school: 'Himematsu High',
    powerName: 'Explosion — 6–9 Surge / Junchan–Chanta',
    type: 'normal',
    summary:
      'A dormant sleeping dragon who wakes once opponents have won more than 30,000 points, then surges toward high-number tiles and Junchan / Chanta completions.',
    passiveName: 'Explosion (Threshold Awakening)',
    passive: [
      'Dormant until the table wakes her: Suzu starts the match with no active power and every tile draws at ×1.0. She accumulates the total points won by other players across the whole match — every opponent Ron, Tsumo, each winner in a Double Ron, and Nagashi Mangan count; her own wins and exhaustive-draw noten exchanges do not. Once that total strictly exceeds 30,000, her passive activates for the rest of the match.',
      'High-Number Bias: while active, every 6–9 tile across Manzu, Pinzu and Souzu receives a base draw-weight boost of ×2.0. Tiles 1–5 and honors stay at ×1.0 at this layer.',
      'Hand-Advancing Bonus on 6–9: any 6–9 tile that advances her current hand — reduces shanten or completes tenpai, counting both closed tiles and open/closed melds — gains an additional ×2.0, stacking with the base bias to ×4.0 total.',
      'Junchan / Chanta Completion Surge: at 1-shanten or tenpai toward Junchan (Terminal in Each Set) or Chanta (Outside Hand), every tile she needs to reach tenpai or complete the hand gains ×2.0 at 1-shanten on needed advancing tiles and ×3.0 at tenpai on needed winning waits. It stacks multiplicatively with the 6–9 layers: a needed 7–9 tile that advances the hand reaches ×8.0 at 1-shanten and ×12.0 at tenpai, non-6–9 completion tiles (such as 1–3 or Chanta honors) reach ×2.0 / ×3.0, and 6 caps at ×4.0 because it never participates in Junchan or Chanta.',
      'Meld legality: locked melds must fit the target yaku — only 123/789 sequences and terminal triplets/quads for Junchan, plus honor triplets/quads for Chanta. Any incompatible meld disqualifies that target. Completed hands must include at least one terminal sequence, so pure Honroutou / Chinroutou hands are never misclassified.',
    ],
    notes: [
      'Normal-type: no Flow gauge, no tiers, no arming and no manual activation — her gauge is pinned at 0 and the passive runs entirely on table state.',
      'Counterplay: win hands yourself or keep opponent payouts low. The threshold counts only what other players win and is strictly greater than 30,000, so exactly 30,000 opponent points leaves her dormant.',
      'Her HUD passive pill shows dormant progress toward the 30,000 threshold, then the active state and current mode (general 6–9 surge, or Junchan / Chanta 1-shanten / tenpai boost).',
    ],
  },
];

const POWER_GUIDE_BY_KEY = new Map<string, PowerGuideEntry>(POWER_GUIDE_ENTRIES.map((entry) => [entry.key, entry]));

/** Look up canonical display metadata for a roster key (never expose raw ids to players). */
export function getPowerGuideEntry(key: string | null | undefined): PowerGuideEntry | undefined {
  if (!key) return undefined;
  return POWER_GUIDE_BY_KEY.get(String(key).toLowerCase().trim());
}

/** First, recognizable part of a power's full name (e.g. "Rinshan Kaihou"). */
export function shortenPowerName(powerName: string): string {
  return powerName.split(' / ')[0].split(' (')[0].split(' — ')[0].trim();
}

function humanizeKey(key: string): string {
  return String(key || 'none')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getPowerCharacterName(key: string | null | undefined): string {
  const entry = getPowerGuideEntry(key);
  if (entry) return entry.character;
  if (!key || key === 'none') return 'No Power';
  return humanizeKey(key);
}

export function getPowerShortName(key: string | null | undefined): string {
  const entry = getPowerGuideEntry(key);
  if (entry) return shortenPowerName(entry.powerName);
  if (!key || key === 'none') return 'Standard Riichi';
  return humanizeKey(key);
}

export function getPowerFullName(key: string | null | undefined): string {
  const entry = getPowerGuideEntry(key);
  if (entry) return entry.powerName;
  if (!key || key === 'none') return 'Standard Riichi';
  return humanizeKey(key);
}

export function getPowerKindLabel(key: string | null | undefined): 'Flow' | 'Normal' | 'Standard' {
  const entry = getPowerGuideEntry(key);
  if (!entry) return 'Standard';
  return entry.type === 'normal' ? 'Normal' : 'Flow';
}

export function getPowerOptionLabel(key: string): string {
  if (key === 'none') return 'No Superpower — Standard Riichi';
  return `${getPowerCharacterName(key)} — ${getPowerShortName(key)} (${getPowerKindLabel(key)})`;
}

export function getPowerOptionGroups(): {
  flow: PowerGuideEntry[];
  normal: PowerGuideEntry[];
} {
  return {
    flow: POWER_GUIDE_ENTRIES.filter((entry) => entry.type === 'flow'),
    normal: POWER_GUIDE_ENTRIES.filter((entry) => entry.type === 'normal'),
  };
}

/** Turn a wire event token such as QUICK_BITE into readable title case. */
export function humanizePowerEventType(raw: string | null | undefined): string {
  const text = String(raw || 'Power')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!text) return 'Power';
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderTier(tier: PowerTierGuide): TemplateResult {
  return html`
    <div class="power-guide-tier" data-tier="${tier.tier}">
      <div class="power-guide-tier__head">
        <span class="power-guide-tier__badge">T${tier.tier}</span>
        <span class="power-guide-tier__name">${tier.name}</span>
        <span class="power-guide-tier__cost">${tier.cost} Flow</span>
      </div>
      <p class="power-guide-tier__text">${tier.text}</p>
    </div>
  `;
}

function renderPowerCard(entry: PowerGuideEntry): TemplateResult {
  return html`
    <article class="power-guide-card power-guide-card--${entry.type}" data-power="${entry.key}">
      <div class="power-guide-card__header">
        <div class="power-guide-card__portrait">${renderSakiCard({ character: entry.key, placement: 'bottom' })}</div>
        <div class="power-guide-card__heading">
          <div class="power-guide-card__school">${entry.school}</div>
          <h3 class="power-guide-card__character">${entry.character}</h3>
          <div class="power-guide-card__power">${entry.powerName}</div>
          <div class="power-guide-card__tags">
            <span class="power-guide-card__type power-guide-card__type--${entry.type}"
              >${entry.type.toUpperCase()}</span
            >
            <code class="power-guide-card__key">${entry.key}</code>
          </div>
        </div>
      </div>

      <p class="power-guide-card__summary">${entry.summary}</p>

      <div class="power-guide-card__section">
        <div class="power-guide-card__section-label">Passive · ${entry.passiveName}</div>
        <ul class="power-guide-card__list">
          ${entry.passive.map((line) => html`<li>${line}</li>`)}
        </ul>
      </div>

      ${
        entry.tiers && entry.tiers.length
          ? html`
              <div class="power-guide-card__section">
                <div class="power-guide-card__section-label">Active Tiers · spend armed Flow</div>
                <div class="power-guide-card__tiers">${entry.tiers.map(renderTier)}</div>
              </div>
            `
          : ''
      }
      ${
        entry.notes && entry.notes.length
          ? html`
              <div class="power-guide-card__section power-guide-card__section--notes">
                <div class="power-guide-card__section-label">Counterplay & Notes</div>
                <ul class="power-guide-card__list">
                  ${entry.notes.map((line) => html`<li>${line}</li>`)}
                </ul>
              </div>
            `
          : ''
      }
    </article>
  `;
}

export function renderPowersGuide(store: GameStore, options?: { overlay?: boolean }): TemplateResult {
  const overlay = Boolean(options?.overlay);
  const flowEntries = POWER_GUIDE_ENTRIES.filter((entry) => entry.type === 'flow');
  const normalEntries = POWER_GUIDE_ENTRIES.filter((entry) => entry.type === 'normal');
  const backLabel = overlay ? '← Back to Match' : '← Back to Lobby';

  const page = html`
    <div class="powers-page ${overlay ? 'powers-page--overlay' : ''}">
      <div class="powers-page__inner">
        <header class="powers-header">
          <div>
            <div class="powers-header__eyebrow">SAKI MAHJONG · ROSTER REFERENCE</div>
            <h1 class="powers-header__title">Character Power <span>Mechanics</span></h1>
            <p class="powers-header__subtitle">
              All ${POWER_GUIDE_ENTRIES.length} implemented roster powers, how their passives work, and what every
              active tier does.
            </p>
          </div>
          <button
            class="powers-back-btn"
            type="button"
            ?data-autofocus=${overlay}
            @click=${() => store.closePowersGuide()}
          >
            ${backLabel}
          </button>
        </header>

        <section class="powers-intro" aria-label="Power types">
          <div class="powers-intro__box powers-intro__box--flow">
            <h2>Flow Powers <span>${flowEntries.length}</span></h2>
            <p>
              Flow seats build a 0–150 gauge through passive hand actions and character-specific bonuses. They arm Tiers
              1–4 (25 / 50 / 100 / 150 Flow) in the HUD and spend the armed tier when its trigger fires — building a
              bank and choosing when to cash it in is the heart of a Flow kit.
            </p>
          </div>
          <div class="powers-intro__box powers-intro__box--normal">
            <h2>Normal Powers <span>${normalEntries.length}</span></h2>
            <p>
              Normal seats are always-on passives outside the Flow economy: their gauge is pinned at 0, they never arm
              or spend tiers, and their rules either apply automatically or trigger from table events. Most have no
              manual button at all; Kuro’s Dora Send and Myeonghwa’s Windsong are the one-shot exceptions.
            </p>
          </div>
        </section>

        <section class="powers-section" aria-labelledby="flow-powers-heading">
          <div class="powers-section__heading">
            <h2 id="flow-powers-heading">Flow Roster</h2>
            <p>Bank Flow, arm a tier, and trigger it at the right moment.</p>
          </div>
          <div class="powers-grid">${flowEntries.map(renderPowerCard)}</div>
        </section>

        <section class="powers-section" aria-labelledby="normal-powers-heading">
          <div class="powers-section__heading">
            <h2 id="normal-powers-heading">Normal Roster</h2>
            <p>Always-on rule-bending passives with no gauge or tier costs.</p>
          </div>
          <div class="powers-grid">${normalEntries.map(renderPowerCard)}</div>
        </section>

        <footer class="powers-footer">
          <p>
            <strong>No Superpower</strong> selects standard Riichi: no passive, no gauge and no wall manipulation. Every
            power above is loaded from the server roster by its registry key.
          </p>
          <button class="powers-back-btn" type="button" @click=${() => store.closePowersGuide()}>${backLabel}</button>
        </footer>
      </div>
    </div>
  `;

  if (!overlay) return page;
  return html`
    <div
      class="powers-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Character power guide"
      ${ref(dialogRef('powers-guide'))}
      @keydown=${(e: KeyboardEvent) =>
        handleDialogKeydown(e, e.currentTarget as HTMLElement, () => store.closePowersGuide())}
    >
      ${page}
    </div>
  `;
}
