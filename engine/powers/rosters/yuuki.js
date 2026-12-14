// rosters/yuuki.js — Yuuki Kataoka (full skill tree).
// Archetype: Tempo Economist + Trajectory Shaper.
// Primary Window: Row 1 (Turns 1–6) in East Rounds.
const { norm, DORA_NEXT } = require('../../tiles');
const { shantenOf, hairiOf, getOptimalBridges } = require('../trajectoryPlanner');
const { scalePassiveWeight } = require('../awakening');
const { RULES } = require('../../rules-config');
const MF = require('../../match-flow');

const TIER1_COST = 25;
const TIER2_COST = 50;
const TIER3_COST = 100;
const TIER4_COST = 150;
const EAST_FLOW_PER_DISCARD = 3.0; // +100% boost in East
const SOUTH_FLOW_PER_DISCARD = 0.75; // -50% penalty in South
const OPEN_MELD_FLOW = 10; // +10% for calling melds turns 1–5
const DEALER_WIN_FLOW = 25; // +25% for winning as Dealer in East
const SOUTH_DAMAGE_MULTIPLIER = 1.15; // +15% payout in South
const SOUTH_DRAIN = 25; // 25% flow drain on deal-in South
const SPEED_AFFINITY = 1.3; // +30% for simples + East wind in East
const T2_SAFE_DRAWS = 2; // T2 filters the next two draw steps

function isSimpleTile(tile) {
  const n = norm(tile);
  return n[1] !== 'z' && n[0] >= '2' && n[0] <= '8';
}

function choosePlanTarget(hand) {
  const counts = {};
  for (const t of hand) counts[norm(t)] = (counts[norm(t)] || 0) + 1;
  const honors = Object.keys(counts)
    .filter((k) => k[1] === 'z' && counts[k] >= 2)
    .sort((a, b) => counts[b] - counts[a]);
  if (hand.filter(isSimpleTile).length >= 9) return { type: 'tanyao' };
  if (honors.length) return { type: 'yakuhai', tile: honors[0] };
  return { type: 'general' };
}

function targetPenalty(hand, target) {
  if (target.type === 'tanyao') return hand.filter((t) => !isSimpleTile(t)).length * 20;
  if (target.type === 'yakuhai') {
    const have = hand.filter((t) => norm(t) === target.tile).length;
    const otherHonors = hand.filter((t) => t[1] === 'z' && norm(t) !== target.tile).length;
    return (3 - Math.min(3, have)) * 10 + otherHonors * 3;
  }
  return 0;
}

// Yuuki T4's "Turn-4 Tenpai Guarantee". Greedy search with a two-draw
// lookahead over three draw/discard steps from the current 13-tile hand. The
// chosen draw tiles are reserved for her and the discards are forced for a CPU
// seat; a human keeps discard agency, so the plan is abandoned if they deviate.
// `reachedTenpai` reports whether the script actually achieved the guarantee
// (some deals are impossible).
function planTenpaiByTurn4(hand, pool) {
  const target = choosePlanTarget(hand);
  const liveKinds = pool && pool.counts ? Object.keys(pool.counts).filter((k) => pool.get(k) > 0) : [];
  if (!liveKinds.length) return null;
  const cache = new Map();
  const shanten = (h) => {
    const key = h.map(norm).sort().join(',');
    if (!cache.has(key)) cache.set(key, shantenOf(h));
    return cache.get(key);
  };
  let node = { hand: [...hand], draws: [], discards: [], used: {}, s: shanten(hand), score: shanten(hand) * 100 };
  for (let step = 0; step < 3; step++) {
    const drawChoices = [];
    for (const d of liveKinds) {
      if ((node.used[d] || 0) >= (pool.get(d) || 0)) continue;
      const h14 = [...node.hand, d];
      const s = shanten(h14);
      drawChoices.push({ d, h14, s, score: s * 100 + targetPenalty(h14, target) });
    }
    if (!drawChoices.length) break;
    drawChoices.sort((a, b) => a.score - b.score);
    let best = null;
    // Greedy with a two-draw lookahead: the best discard for each of the two
    // most promising draws, then keep the stronger resulting hand.
    for (const draw of drawChoices.slice(0, 2)) {
      const seen = new Set();
      let bestDiscard = null;
      for (let i = 0; i < draw.h14.length; i++) {
        const key = norm(draw.h14[i]);
        if (seen.has(key)) continue;
        seen.add(key);
        const h13 = draw.h14.filter((_, j) => j !== i);
        const s = shanten(h13);
        const score = s * 100 + targetPenalty(h13, target);
        if (!bestDiscard || score < bestDiscard.score) {
          bestDiscard = { h13, discard: draw.h14[i], s, score };
        }
      }
      if (!bestDiscard) continue;
      const next = {
        hand: bestDiscard.h13,
        draws: [...node.draws, draw.d],
        discards: [...node.discards, bestDiscard.discard],
        used: { ...node.used, [draw.d]: (node.used[draw.d] || 0) + 1 },
        s: bestDiscard.s,
        score: bestDiscard.score,
      };
      if (!best || next.score < best.score) best = next;
    }
    if (!best) break;
    node = best;
  }
  if (node.draws.length !== 3) return null;
  return {
    draws: node.draws,
    discards: node.discards,
    yaku: target.type,
    reachedTenpai: node.s === 0,
  };
}

function clearPlan(state, seat) {
  if (!state) return;
  if (state.planDraws) state.planDraws[seat] = null;
  if (state.planDiscards) state.planDiscards[seat] = null;
  if (state.planYaku) state.planYaku[seat] = null;
}

function getHand(state, seat) {
  return (state.players[seat] && state.players[seat].hand) || [];
}

function isEastRound(state) {
  // bakaze: 1=East, 2=South, 3=West, 4=North
  return !state.bakaze || state.bakaze === 1;
}

function isSouthRound(state) {
  return state.bakaze === 2;
}

function isDora(tile, state) {
  if (!state.doraIndicators || !state.doraIndicators.length) return false;
  const dora = DORA_NEXT(state.doraIndicators[0]);
  return norm(tile) === norm(dora);
}

function isSpeedTile(tile) {
  const n = norm(tile);
  if (/^[2-8][mps]$/.test(n)) return true;
  if (n === '1z') return true;
  return false;
}

function createYuukiHooks(seat) {
  let tier1TurnsLeft = 0;
  let tier2Active = false;
  let tier2DrawsLeft = 0;
  let tier3Active = false;
  let tier4TurnsLeft = 0;
  let tier4Guaranteed = false;
  let sugarCrashCleansed = false;

  return {
    seat,
    meta: {
      type: 'flow',
      name: 'Yuuki Kataoka',
      school: 'Kiyosumi',
      tiers: {
        passive: 0,
        quickBite: TIER1_COST,
        spicyDefense: TIER2_COST,
        eastWindOnslaught: TIER3_COST,
        ultimateFiesta: TIER4_COST,
      },
    },

    // Phase 0: T4's Turn-4 guarantee begins at the deal. When T4 is armed for
    // this hand, request a fast simple/East-shaped 13-tile hand (the spec's
    // ~2.0–2.5 shanten setup). The core owns the actual weighted redraw and the
    // conservation check; normal deals are untouched.
    onPreDeal(ctx) {
      const state = ctx && ctx.state ? ctx.state : ctx;
      if (!state || !isEastRound(state)) return;
      const armed = state.armedTiers && state.armedTiers[seat];
      if (armed !== 4 && armed !== 'auto') return;
      if (!Array.isArray(state.dealShape)) state.dealShape = [null, null, null, null];
      state.dealShape[seat] = {
        targetShanten: 2,
        attempts: 60,
        simpleWeight: 1.5,
        eastWeight: 1.3,
      };
    },

    // Phase 2: draw weight hook.
    onPowerDraw(tile, state) {
      const n = norm(tile);
      const hand = getHand(state, seat);
      void hand;

      // T4: Ultimate Fiesta — Blitzkrieg: 75% win on turns 4–7 (East only)
      if (tier4TurnsLeft > 0 && isEastRound(state)) {
        const h = hairiOf(hand);
        const waits = h && h.wait ? Object.keys(h.wait) : [];
        if (waits.includes(n)) return 3.0; // boosted winning wait
      }

      // T3: East Wind Onslaught — East wind + Dora at 3.0x
      if (tier3Active && isEastRound(state)) {
        if (n === '1z' || isDora(tile, state)) return 3.0;
      }

      // T1: Quick Bite — connector tiles at 8.0
      if (tier1TurnsLeft > 0) {
        const bridges = getOptimalBridges(hand, state.pool, 4);
        if (bridges.includes(n)) return 8.0;
      }

      // T2: Spicy Southward Defense — for the next two draws, exclude tiles
      // that are live waits of an opponent in Riichi. This is a filter, not a
      // safe-tile magnet: if every remaining kind is dangerous the pool's
      // all-zero fallback still draws instead of stranding the wall.
      if (tier2DrawsLeft > 0) {
        let danger = null;
        for (const p of state.players || []) {
          if (!p || p.seat === seat || !p.riichi) continue;
          const waits =
            Array.isArray(p.riichiWaits) && p.riichiWaits.length
              ? p.riichiWaits
              : (() => {
                  const h = hairiOf(p.hand || []);
                  return h && h.wait ? Object.keys(h.wait) : [];
                })();
          if (!waits.length) continue;
          if (!danger) danger = new Set();
          for (const w of waits) danger.add(norm(w));
        }
        if (danger && danger.has(n)) return 0.0;
      }

      // Passive: East round speed tile affinity
      if (isEastRound(state)) {
        if (isSpeedTile(tile)) {
          if (state && state.enableAwakening) {
            const flow = state.flow ? state.flow.get(seat) : 0;
            return scalePassiveWeight(SPEED_AFFINITY, flow, state, seat);
          }
          return SPEED_AFFINITY;
        }
      }

      return 1.0;
    },

    // Phase 1: flow generation modifier.
    // Returns the flow-per-turn for this seat (replaces base if non-standard).
    onFlowGeneration(state) {
      if (isSouthRound(state) && !sugarCrashCleansed) {
        return SOUTH_FLOW_PER_DISCARD; // -50% penalty
      }
      if (isEastRound(state)) {
        return EAST_FLOW_PER_DISCARD; // +100% boost
      }
      return undefined; // use engine default
    },

    // Open meld hook: +10% flow on turns 1–5. Opening the hand also abandons
    // any T4 closed-hand script.
    onOpenMeld(state, turn) {
      clearPlan(state, seat);
      if (turn >= 1 && turn <= 5) {
        return { flowDelta: OPEN_MELD_FLOW };
      }
      return { flowDelta: 0 };
    },

    // A kan or riichi changes the closed-hand shape, so the T4 script is no
    // longer guaranteed. Abandon it rather than force an illegal discard.
    onKanDeclared(state) {
      clearPlan(state, seat);
      return { activated: false, reason: 'plan-cancelled' };
    },

    onDeclareRiichi(state) {
      clearPlan(state, seat);
    },

    // T2's safe-draw filter lasts two draw steps, not two turns.
    onPostDraw(_tile, _state) {
      if (tier2DrawsLeft > 0) {
        tier2DrawsLeft--;
        if (tier2DrawsLeft === 0) tier2Active = false;
      }
    },

    // Thematic accelerator: East-round blitz also shortens the table clock.
    // Table.turnClockFor takes the shortest value offered by any seat, so this
    // applies to all four players while Yuuki is seated.
    getTurnClock(state) {
      return isEastRound(state) ? 6 : 10;
    },

    // T3: East Wind Onslaught — after the weight phase, align the first dora
    // indicator with an unseen dead-wall tile whose dora appears exactly twice
    // in Yuuki's winning shape. The swap is a dead-wall-to-dead-wall exchange:
    // no tile leaves the 136-tile pool, and the displaced indicator becomes an
    // unseen tile in the same slot. The table records it in the journal and
    // re-scores with the new indicator.
    beforeWinScore(result, state) {
      if (!tier3Active || !isEastRound(state) || !result || result.winner !== seat) return {};
      const dead = state && state.deadWall;
      if (!Array.isArray(dead) || dead.length < RULES.deadWallLength) return {};
      const hand = getHand(state, seat);
      const melds = (state.players[seat] && state.players[seat].melds) || [];
      const counts = {};
      const shape = [...hand, ...melds.flatMap((m) => m.tiles || [])];
      if (result.type === 'ron' && result.winTile) shape.push(result.winTile);
      for (const t of shape) {
        counts[norm(t)] = (counts[norm(t)] || 0) + 1;
      }
      const indicatorSlot = MF.doraIndicatorSlots(0).dora;
      const revealed = new Set();
      const kanCount = Number.isInteger(state.kanCount) ? state.kanCount : 0;
      for (let k = 0; k <= kanCount; k++) {
        const slots = MF.doraIndicatorSlots(k);
        if (!slots.revealed) continue;
        revealed.add(slots.dora);
        revealed.add(slots.ura);
      }
      for (let slot = RULES.rinshanSlots; slot < dead.length; slot++) {
        if (slot === indicatorSlot || revealed.has(slot)) continue;
        const dora = norm(DORA_NEXT(dead[slot]));
        if ((counts[dora] || 0) === 2) {
          return {
            doraSwap: { from: indicatorSlot, to: slot },
            event: { type: 'DORA_ALIGNMENT', tier: 3 },
          };
        }
      }
      return {};
    },

    // T1: Quick Bite — connector bias for next draw.
    tryActivateTier1(state, turn) {
      const flow = state.flow;
      if (!flow || !flow.canAfford(seat, TIER1_COST)) return { ok: false, reason: 'insufficient-flow' };
      const curTurn =
        turn !== undefined
          ? turn
          : state.players && state.players[seat] && state.players[seat].discards
            ? state.players[seat].discards.length + 1
            : 1;
      if (curTurn > 5) return { ok: false, reason: 'turn-gate' };
      flow.consume(seat, TIER1_COST);
      tier1TurnsLeft = 1; // affects next draw only
      return { ok: true, event: { type: 'QUICK_BITE', tier: 1 } };
    },

    // T2: Spicy Southward Defense — cleanse sugar crash + filter dangerous tiles.
    tryActivateTier2(state) {
      const flow = state.flow;
      if (!flow || !flow.canAfford(seat, TIER2_COST)) return { ok: false, reason: 'insufficient-flow' };
      if (!isSouthRound(state)) return { ok: false, reason: 'not-south' };
      flow.consume(seat, TIER2_COST);
      tier2Active = true;
      tier2DrawsLeft = T2_SAFE_DRAWS;
      sugarCrashCleansed = true;
      return { ok: true, event: { type: 'SPICY_DEFENSE', tier: 2 } };
    },

    // T3: East Wind Onslaught — East wind + Dora at 3.0x (East round dealer only).
    tryActivateTier3(state, isDealer) {
      const flow = state.flow;
      if (!flow || !flow.canAfford(seat, TIER3_COST)) return { ok: false, reason: 'insufficient-flow' };
      if (!isEastRound(state)) return { ok: false, reason: 'not-east' };
      const curDealer = isDealer !== undefined ? isDealer : state.dealer === seat;
      if (!curDealer) return { ok: false, reason: 'not-dealer' };
      flow.consume(seat, TIER3_COST);
      tier3Active = true;
      return { ok: true, event: { type: 'EAST_WIND_ONSLAUGHT', tier: 3 } };
    },

    // T4: Ultimate Fiesta — Turn-1 blitz. The three-draw script aims at a
    // Tanyao/Yakuhai tenpai by turn 4; the winning-wait draw weight then stays
    // boosted through turns 4–7. A script that cannot reach tenpai is not
    // installed (forcing discards without the guarantee is worse than normal
    // bot play); `guaranteed` reports which case occurred.
    tryActivateTier4(state, turn) {
      const flow = state.flow;
      if (!flow || !flow.canAfford(seat, TIER4_COST)) return { ok: false, reason: 'insufficient-flow' };
      if (!isEastRound(state)) return { ok: false, reason: 'not-east' };
      const curTurn =
        turn !== undefined
          ? turn
          : state.players && state.players[seat] && state.players[seat].discards
            ? state.players[seat].discards.length + 1
            : 1;
      if (curTurn !== 1) return { ok: false, reason: 'turn-gate' };
      const hand = getHand(state, seat);
      const plan = shantenOf(hand) === 0 ? null : planTenpaiByTurn4(hand, state.pool);
      flow.consume(seat, TIER4_COST);
      tier4TurnsLeft = 4;
      tier4Guaranteed = !!(plan && plan.reachedTenpai);
      // Only install a script that actually reaches tenpai. A best-effort
      // script would force discards without delivering the guarantee, which is
      // worse than letting the normal bot play the hand.
      if (plan && plan.reachedTenpai) {
        if (!Array.isArray(state.planDraws)) state.planDraws = [null, null, null, null];
        if (!Array.isArray(state.planDiscards)) state.planDiscards = [null, null, null, null];
        if (!Array.isArray(state.planYaku)) state.planYaku = [null, null, null, null];
        state.planDraws[seat] = plan.draws.slice();
        state.planDiscards[seat] = plan.discards.slice();
        state.planYaku[seat] = plan.yaku;
      }
      return {
        ok: true,
        plan: plan && plan.reachedTenpai ? { draws: plan.draws, discards: plan.discards, yaku: plan.yaku } : null,
        guaranteed: !!(plan && plan.reachedTenpai),
        event: { type: 'ULTIMATE_FIESTA', tier: 4, guaranteed: !!(plan && plan.reachedTenpai) },
      };
    },

    getTierInfo(state) {
      const flow = state.flow ? state.flow.get(seat) : 0;
      const turn =
        state.players && state.players[seat] && state.players[seat].discards
          ? state.players[seat].discards.length + 1
          : 1;
      const isDealer = state.dealer === seat;

      const t1Pre = turn <= 5;
      const t2Pre = isSouthRound(state);
      const t3Pre = isEastRound(state) && isDealer;
      const t4Pre = isEastRound(state) && turn === 1;

      return [
        {
          tier: 1,
          name: 'Quick Bite',
          cost: TIER1_COST,
          canAfford: flow >= TIER1_COST,
          canActivate: flow >= TIER1_COST && t1Pre,
        },
        {
          tier: 2,
          name: 'Spicy Defense',
          cost: TIER2_COST,
          canAfford: flow >= TIER2_COST,
          canActivate: flow >= TIER2_COST && t2Pre,
        },
        {
          tier: 3,
          name: 'East Wind Onslaught',
          cost: TIER3_COST,
          canAfford: flow >= TIER3_COST,
          canActivate: flow >= TIER3_COST && t3Pre,
        },
        {
          tier: 4,
          name: 'Ultimate Fiesta',
          cost: TIER4_COST,
          canAfford: flow >= TIER4_COST,
          canActivate: flow >= TIER4_COST && t4Pre,
        },
      ];
    },

    activateTier(state, tier, extraArg) {
      switch (tier) {
        case 1:
          return this.tryActivateTier1(state, extraArg);
        case 2:
          return this.tryActivateTier2(state);
        case 3:
          return this.tryActivateTier3(state, extraArg);
        case 4:
          return this.tryActivateTier4(state, extraArg);
        default:
          return { ok: false, reason: 'invalid-tier' };
      }
    },

    onTurnStart(state, { armedTier = 0 } = {}) {
      if (armedTier === 0) return { activated: false, reason: 'conserve' };
      if (armedTier === 'auto') {
        for (const t of [4, 3, 2, 1]) {
          const r = this.activateTier(state, t);
          if (r && r.ok) return { activated: true, tier: t, result: r };
        }
        return { activated: false, reason: 'no-tier-eligible' };
      }
      if (armedTier >= 1 && armedTier <= 4) {
        const r = this.activateTier(state, armedTier);
        if (r && r.ok) return { activated: true, tier: armedTier, result: r };
        return { activated: false, reason: (r && r.reason) || 'activation-failed' };
      }
      return { activated: false, reason: 'invalid-tier' };
    },

    // Lifecycle: decrement durations.
    onTurnEnd(_state) {
      if (tier1TurnsLeft > 0) tier1TurnsLeft--;
      if (tier4TurnsLeft > 0) tier4TurnsLeft--;
    },

    // Settlement: South round deal-in drain + damage multiplier.
    onSettlement(result, state) {
      clearPlan(state, seat);
      if (isSouthRound(state) && result && result.type === 'ron' && result.from === seat) {
        if (state.flow) state.flow.drainFlow(seat, SOUTH_DRAIN);
        return { scoreMultiplier: SOUTH_DAMAGE_MULTIPLIER };
      }
      if (result && result.winner === seat && isEastRound(state) && result.isDealer) {
        return { flowDelta: DEALER_WIN_FLOW };
      }
      return {};
    },

    // HUD status line: compact, table-visible state for the badge.
    getStatus() {
      const parts = [];
      if (tier2DrawsLeft > 0) parts.push(`Safe draws ${tier2DrawsLeft}`);
      if (tier3Active) parts.push('Dora alignment ready');
      if (tier4TurnsLeft > 0) parts.push(tier4Guaranteed ? 'Blitz: T4 script' : 'Blitz: no tenpai script');
      return parts.join(' · ');
    },

    _state: () => ({
      tier1TurnsLeft,
      tier2Active,
      tier2DrawsLeft,
      tier3Active,
      tier4TurnsLeft,
      sugarCrashCleansed,
    }),
    _resetTiers: () => {
      tier1TurnsLeft = 0;
      tier2Active = false;
      tier2DrawsLeft = 0;
      tier3Active = false;
      tier4TurnsLeft = 0;
      tier4Guaranteed = false;
      sugarCrashCleansed = false;
    },
  };
}

module.exports = {
  createYuukiHooks,
  isSpeedTile,
  isEastRound,
  isSouthRound,
  planTenpaiByTurn4,
  YUUKI: {
    TIER1_COST,
    TIER2_COST,
    TIER3_COST,
    TIER4_COST,
    EAST_FLOW_PER_DISCARD,
    SOUTH_FLOW_PER_DISCARD,
    OPEN_MELD_FLOW,
    DEALER_WIN_FLOW,
    SOUTH_DAMAGE_MULTIPLIER,
    SOUTH_DRAIN,
    SPEED_AFFINITY,
  },
};
