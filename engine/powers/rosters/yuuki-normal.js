// rosters/yuuki-normal.js — Yuuki Kataoka (normal-type, first-dealer variant).
// type: 'normal' — outside the Flow economy, no gauge, no tiers.
//
// Active while she remains the FIRST East dealer of the match: the initial
// East 1 hand and every dealer-repeat hand are active, and the power turns off
// permanently once the deal passes to another seat. Every active hand rolls a
// fresh standard normal Z ~ N(0, 1) from the seeded match RNG at the deal.
// Closer to the mean (|Z| smaller) is better:
//   |Z| <= 0.10           -> tenhou setup (tenpai, first draw forced to win)
//   |Z| <= 0.35           -> 0 shanten (tenpai)
//   |Z| <= 0.70           -> 1 shanten
//   |Z| <= 1.10           -> 2 shanten
//   |Z| <= 1.65           -> 3 shanten
//   otherwise             -> 4 shanten
// The opening hand is shaped from live tiles to that exact shanten target
// (core Gaussian Phase 0 shaping; the journal still records the final hand).
// Her draws during each active dealer hand are also improved: tiles that
// reduce shanten / win get a weight boost, stronger the closer the roll was to
// the mean. Each call made by an opponent while the power is active halves the
// current draw boost (the excess above 1.0) for the rest of that hand/round;
// the counter resets at the start of the next hand. Once the dealer seat is no
// longer hers, she is dead weight for the rest of the match (the active/dead
// flags persist through persistentPowerState).
const { norm } = require('../../tiles');
const { shantenOf, hairiOf } = require('../trajectoryPlanner');

const TIERS = Object.freeze([
  Object.freeze({ maxAbsZ: 0.1, shanten: 0, tenhou: true }),
  Object.freeze({ maxAbsZ: 0.35, shanten: 0, tenhou: false }),
  Object.freeze({ maxAbsZ: 0.7, shanten: 1, tenhou: false }),
  Object.freeze({ maxAbsZ: 1.1, shanten: 2, tenhou: false }),
  Object.freeze({ maxAbsZ: 1.65, shanten: 3, tenhou: false }),
  Object.freeze({ maxAbsZ: Infinity, shanten: 4, tenhou: false }),
]);

const WIN_DRAW_MIN = 4.0;
const WIN_DRAW_MAX = 12.0;
const ADVANCE_DRAW_MIN = 1.5;
const ADVANCE_DRAW_MAX = 4.0;
const GAUSSIAN_ATTEMPTS = 220;

function qualityTierForRoll(roll) {
  const abs = Math.abs(roll);
  return TIERS.find((t) => abs <= t.maxAbsZ) || TIERS[TIERS.length - 1];
}

function getHand(state, seat) {
  return (state && state.players && state.players[seat] && state.players[seat].hand) || [];
}

function createYuukiNormalHooks(seat, persistent = {}) {
  const p = persistent && typeof persistent === 'object' ? persistent : {};
  if (!Number.isInteger(p.yuukiNormalHands)) p.yuukiNormalHands = 0;
  p.yuukiNormalHands++;
  if (typeof p.yuukiNormalActive !== 'boolean') p.yuukiNormalActive = false;
  if (typeof p.yuukiNormalDead !== 'boolean') p.yuukiNormalDead = false;
  let shapeSpec = null;
  let opponentCalls = 0; // resets every round/hand (hook instance is per hand)

  // Tracks the consecutive first-East-dealer run across hands:
  //   - hand 1: active iff she is the first East dealer; otherwise permanently dead
  //   - repeat hands: active stays true only while the dealer seat is still hers;
  //     the first hand where she is no longer dealer marks her dead forever.
  function syncActiveDealer(state) {
    if (!state) return p.yuukiNormalActive && !p.yuukiNormalDead;
    if (p.yuukiNormalDead) {
      p.yuukiNormalActive = false;
      return false;
    }
    const dealer = Number.isInteger(state.dealer) ? state.dealer : 0;
    if (p.yuukiNormalHands === 1) {
      const east = state.bakaze === undefined || state.bakaze === null || state.bakaze === 1;
      if (dealer === seat && east) {
        p.yuukiNormalActive = true;
      } else {
        p.yuukiNormalActive = false;
        p.yuukiNormalDead = true;
      }
    } else if (p.yuukiNormalActive && dealer === seat) {
      // Dealer repeat: keep the power on for this repeated hand.
      p.yuukiNormalActive = true;
    } else {
      p.yuukiNormalActive = false;
      p.yuukiNormalDead = true;
    }
    return p.yuukiNormalActive;
  }

  let cacheKey = '';
  let cacheWait = null;
  let cacheShanten = 99;
  function handInfo(hand) {
    const key = hand.map(norm).sort().join(',');
    if (key !== cacheKey) {
      cacheKey = key;
      const h = hairiOf(hand);
      cacheWait = h && h.wait ? h.wait : null;
      cacheShanten = shantenOf(hand);
    }
    return { wait: cacheWait, shanten: cacheShanten };
  }

  return {
    seat,
    meta: {
      type: 'normal',
      name: 'Yuuki Kataoka (First Dealer)',
      school: 'Kiyosumi',
      passiveName: 'First Dealer — Normal Distribution Opening',
      tiers: {},
    },
    getTierInfo() {
      return [];
    },

    // Phase 0: on every active dealer hand (initial East 1 dealer and later
    // dealer repeats), request a fresh Gaussian opening shape. Core rolls
    // N(0,1) from the seeded RNG, maps |Z| to a shanten tier and builds the
    // 13-tile hand. Shape metadata is written back onto this spec object
    // (roll / targetShanten / tenhou / closeness).
    onPreDeal(ctx) {
      const state = ctx && ctx.state ? ctx.state : ctx;
      opponentCalls = 0; // fresh hand/round resets the opponent-call counter
      if (!syncActiveDealer(state)) return;
      if (!Array.isArray(state.dealShape)) state.dealShape = [null, null, null, null];
      shapeSpec = {
        mode: 'gaussian',
        tiers: TIERS.map((t) => ({ maxAbsZ: t.maxAbsZ, shanten: t.shanten, tenhou: !!t.tenhou })),
        attempts: GAUSSIAN_ATTEMPTS,
      };
      state.dealShape[seat] = shapeSpec;
    },

    // Tenhou tier: the opening draw is forced to a live winning wait. Only
    // her first live draw of the hand (dealer opens, so state.lastDrawSeat is
    // still null) is forced; later draws are normal weighted draws.
    onForceDraw(state) {
      if (!syncActiveDealer(state) || !shapeSpec || !shapeSpec.tenhou) return null;
      if (state.lastDrawSeat !== null && state.lastDrawSeat !== undefined) return null;
      const hand = getHand(state, seat);
      const h = hairiOf(hand);
      const waits = h && h.wait ? Object.keys(h.wait).map(norm) : [];
      if (!waits.length) return null;
      const live = Object.keys(state.pool.counts || {})
        .filter((code) => state.pool.get(code) > 0 && waits.includes(norm(code)))
        .sort();
      return live.length ? live[0] : null;
    },

    // Opponent calls counterplay: each call made by another player while the
    // power is active halves the current draw boost (the excess above 1.0) for
    // the rest of this hand. Reset happens in onPreDeal for the next round.
    onOpponentCall(callingSeat, _kind, state) {
      if (callingSeat === seat) return;
      if (!syncActiveDealer(state)) return;
      opponentCalls++;
    },

    // Phase 2: self draw weight boost for shanten-reducing / winning tiles,
    // scaled by how close the opening Gaussian roll was to the mean. After N
    // opponent calls in this hand the boost excess is multiplied by (1/2)^N.
    onPowerDraw(tile, state) {
      if (!syncActiveDealer(state)) return 1.0;
      const hand = getHand(state, seat);
      if (!hand.length) return 1.0;
      const info = handInfo(hand);
      const n = norm(tile);
      if (!info.wait || !Object.prototype.hasOwnProperty.call(info.wait, n)) return 1.0;
      const closeness =
        shapeSpec && Number.isFinite(shapeSpec.closeness) ? Math.max(0, Math.min(1, shapeSpec.closeness)) : 0.5;
      const base =
        info.shanten <= 0
          ? WIN_DRAW_MIN + closeness * (WIN_DRAW_MAX - WIN_DRAW_MIN)
          : ADVANCE_DRAW_MIN + closeness * (ADVANCE_DRAW_MAX - ADVANCE_DRAW_MIN);
      const callScale = Math.pow(0.5, opponentCalls);
      return 1 + (base - 1) * callScale;
    },

    isPowerActive(state) {
      return syncActiveDealer(state);
    },

    getStatus(state) {
      if (syncActiveDealer(state)) {
        const calls = opponentCalls > 0 ? ` · ${opponentCalls} opponent call${opponentCalls === 1 ? '' : 's'}` : '';
        if (shapeSpec && Number.isFinite(shapeSpec.roll)) {
          const label = shapeSpec.tenhou ? 'TENHOU' : `${shapeSpec.targetShanten}-shanten`;
          return `${label} · z=${shapeSpec.roll.toFixed(2)}${calls}`;
        }
        return `First East dealer — awaiting deal${calls}`;
      }
      if (p.yuukiNormalDead && p.yuukiNormalHands > 1) return 'Dead weight — no longer dealer';
      return 'Inactive — not first East dealer';
    },

    getHudAdvice(state) {
      if (syncActiveDealer(state)) {
        const halving = opponentCalls > 0 ? ` Draw boost halved ${opponentCalls}× by opponent calls this round.` : '';
        if (shapeSpec && Number.isFinite(shapeSpec.roll)) {
          const label = shapeSpec.tenhou ? 'guaranteed Tenhou opening' : `${shapeSpec.targetShanten}-shanten opening`;
          return `Dealer normal roll: |z|=${Math.abs(shapeSpec.roll).toFixed(2)} -> ${label}; improving draws boosted.${halving}`;
        }
        return `First East dealer: a normal roll shapes her opening hand and improves her draws.${halving}`;
      }
      if (p.yuukiNormalDead && p.yuukiNormalHands > 1) {
        return 'The deal has passed — dead weight for the rest of the match.';
      }
      return 'Only active while she remains the first East dealer of the match (dealer repeats stay active).';
    },

    _state: () => ({
      hands: p.yuukiNormalHands,
      active: !!(p.yuukiNormalActive && !p.yuukiNormalDead),
      dead: !!p.yuukiNormalDead,
      roll: shapeSpec && Number.isFinite(shapeSpec.roll) ? shapeSpec.roll : null,
      targetShanten: shapeSpec && Number.isInteger(shapeSpec.targetShanten) ? shapeSpec.targetShanten : null,
      tenhou: !!(shapeSpec && shapeSpec.tenhou),
      closeness: shapeSpec && Number.isFinite(shapeSpec.closeness) ? shapeSpec.closeness : null,
      opponentCalls,
      boostScale: Math.pow(0.5, opponentCalls),
    }),
  };
}

module.exports = {
  createYuukiNormalHooks,
  qualityTierForRoll,
  TIERS,
  WIN_DRAW_MIN,
  WIN_DRAW_MAX,
  ADVANCE_DRAW_MIN,
  ADVANCE_DRAW_MAX,
};
