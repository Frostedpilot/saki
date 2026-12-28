'use strict';
// helpers.js — pure riichi rule helpers, single source of truth for
// engine/game.js and the bridge server (scoring, waits, furiten, bot
// discards/calls, abort conditions, oka/uma).
//
// History: these were originally inline in engine/game.js, then extracted to
// server/helpers.js so the server could reuse them. That put them on the wrong
// side of the boundary — engine/tests had to require() across into server/ —
// and game.js kept its own copies, so two files had to be kept in sync by hand.
// They now live here, in the engine, and both front-ends import them.

const syanten = require('syanten');
const { KINDS, norm, same, toCounts } = require('./tiles');
const { scoreHand } = require('./scoring');
const { RULES } = require('./rules-config');

// ---------------------------------------------------------------- shanten
const shantenOf = (h) => {
  try {
    return syanten(toCounts(h));
  } catch {
    return 99;
  }
};
const hairiOf = (h) => {
  try {
    return syanten.hairi(toCounts(h));
  } catch {
    return {};
  }
};

// Shanten of a concealed hand that owns melds. The shape engine expects the
// 13-tile view, so each meld contributes its three-tile equivalent; a kan's
// fourth copy is not part of the shape. Without this, a hand of 10 concealed
// tiles after an ankan scored as shanten -1 instead of 0 and could never
// declare riichi on the rinshan draw.
const shantenWithMelds = (hand, melds = []) => {
  const melded = [];
  for (const m of melds) {
    if (!m || !Array.isArray(m.tiles)) continue;
    melded.push(...m.tiles.slice(0, m.tiles.length === 4 ? 3 : m.tiles.length));
  }
  return shantenOf([...hand, ...melded]);
};

// Waits of a 13-tile (minus melds) hand: every tile completing the shape.
// Shape-only (han ignored) so furiten/tenpai work for open hands too.
function getWaits(player, players, dead, ctxBase) {
  const waits = [];
  for (const k of KINDS) {
    const ctx = {
      ...ctxBase,
      riichi: false,
      doubleRiichi: false,
      ippatsu: false,
      kanFlag: false,
      lastFlag: false,
      tenhou: false,
    };
    let r;
    try {
      r = scoreHand(player.hand, player.melds, k, false, ctx);
    } catch {
      continue;
    }
    if (r.isAgari) waits.push(norm(k));
  }
  return waits;
}

const isDiscardFuriten = (player, waits) => {
  const disc = new Set(player.discards.map(norm));
  // A tile called by another player leaves the river visually, but it is still
  // one of the discarder's own discards for furiten purposes.
  for (const d of player.calledDiscards || []) disc.add(norm(d));
  return waits.some((w) => disc.has(w));
};

// Why `player` is furiten for their current `waits`, or null. Temporary
// (passed-ron) furiten takes precedence, matching tryRon's blocking order; a
// riichi passer is kept in tempFuriten for the rest of the kyoku, so that
// reason also covers permanent riichi furiten. `is_furiten` / `furiten_reason`
// on TileDrawn and the `[bridge] ron blocked` diagnostics both use this.
function furitenReason(player, waits) {
  if (player.tempFuriten) return 'temp';
  if (isDiscardFuriten(player, waits)) return 'discard';
  return null;
}

// Temp furiten clears on your own draw — UNLESS in riichi, where passing a
// winning tile means permanent furiten for the remainder of the kyoku
// (reference: furiten.majs keeps furiten while status riichi is set).
function clearTempFuritenOnDraw(player) {
  if (!player.riichi && !player.doubleRiichi) player.tempFuriten = false;
}

// Same guard for an own call (pon/chi/kan): taking a tile yourself breaks the
// same-turn furiten even without drawing. Riichi permanent furiten stays.
function clearTempFuritenOnCall(player) {
  if (!player.riichi && !player.doubleRiichi) player.tempFuriten = false;
}
// Ron attempt on a discard with furiten enforcement.
// opts: {chankan, minHan}
function tryRon(qp, disc, ctxShoot, players, dead, opts = {}) {
  const minHan = opts.minHan || 1;
  const r = scoreHand(qp.hand, qp.melds, disc, false, ctxShoot);
  // A failed attempt still carries a machine-readable reason (and, once the
  // shape is complete, the winning-shape waits) so the bridge can explain why
  // Ron was not offered: no-yaku vs below-minHan vs furiten. `blocked` remains
  // reserved for furiten, which is what the CLI's FURITEN warning keys on.
  if (!r.isAgari) return { win: false, r, reason: 'noten' };
  const hasYaku = r.yakuman > 0 || r.han >= 1;
  if (!hasYaku || !(r.yakuman > 0 || r.han >= minHan)) {
    let waits;
    try {
      waits = getWaits(qp, players, dead, ctxShoot);
    } catch {
      waits = [];
    }
    if (!hasYaku) return { win: false, r, waits, reason: 'no-yaku' };
    return { win: false, r, waits, reason: 'below-minHan', minHan };
  }
  const waits = getWaits(qp, players, dead, ctxShoot);
  const furiten = furitenReason(qp, waits);
  if (furiten) return { win: false, blocked: true, reason: furiten, r, waits };
  return { win: true, r, waits };
}

// ------------------------------------------------------------- bot brains
// rand: function returning [0,1) for decision randomness (default Math.random).
// opts:
//   forcedTile — a trap/scripted tile that must be discarded when legal.
//   safeTiles  — Set of genbutsu tiles against a phantom-Riichi threat; a bot
//                that is not close to tenpai folds into this set.
function botDiscard(hand, riichiLocked, banned = [], rand = Math.random, opts = {}) {
  if (riichiLocked) return hand.length - 1;
  if (opts.forcedTile) {
    const forcedIdx = hand.findIndex((t) => norm(t) === norm(opts.forcedTile));
    if (forcedIdx >= 0 && !banned.includes(norm(hand[forcedIdx]))) return forcedIdx;
  }
  const legal = hand.map((_, i) => i).filter((i) => !banned.includes(norm(hand[i])));
  let pool = legal.length ? legal : hand.map((_, i) => i);
  const safe = opts.safeTiles instanceof Set ? opts.safeTiles : null;
  if (safe && safe.size) {
    const safeIdx = pool.filter((i) => safe.has(norm(hand[i])));
    // Fold when the hand is still far from tenpai; a 1-shanten hand keeps
    // pushing most of the time. This is a bias, not a full takeover.
    if (safeIdx.length && (shantenOf(hand) >= 2 || rand() < 0.6)) pool = safeIdx;
  }
  if (rand() < 0.15) return pool[Math.floor(rand() * pool.length)];
  const seen = new Set(),
    uniqIdx = [];
  for (const i of pool) {
    const k = norm(hand[i]);
    if (!seen.has(k)) {
      seen.add(k);
      uniqIdx.push(i);
    }
  }
  let best = [],
    bestS = 99;
  for (const idx of uniqIdx) {
    const rest = hand.filter((_, i) => i !== idx);
    const s = shantenOf(rest);
    if (s < bestS) {
      bestS = s;
      best = [idx];
    } else if (s === bestS) best.push(idx);
  }
  return best[Math.floor(rand() * best.length)];
}

// afterShantenGain < 0 means the call worsens the hand → only accidental.
function botWantsCall(afterShantenGain, closedOnly, rand = Math.random) {
  if (closedOnly) return false;
  if (afterShantenGain < 0) return rand() < 0.05;
  return rand() < 0.55;
}

// Every legal chi for `tile` as a pair of ACTUAL concealed hand tile codes.
// The codes preserve the physical tile: a hand holding both 5m and the red 0m
// offers ['4m','5m'] and ['4m','0m'] as two distinct choices for a 6m discard.
// Only identical code pairs (duplicate copies of the same physical kind) are
// deduplicated. Callers that put tiles on the wire must serialize these codes
// as-is; do not fold them to ranks/norm() or the red-five choice is lost.
function chiOptions(hand, tile) {
  const t = norm(tile);
  if (!t || !/^[1-9][mps]$/.test(t)) return [];
  const n = parseInt(t[0], 10),
    s = t[1];
  // Normal fives before red 0x, so option order is independent of hand order.
  const held = (rank) =>
    (Array.isArray(hand) ? hand : [])
      .filter((h) => typeof h === 'string' && norm(h) === rank + s)
      .sort((a, b) => (a[0] === '0' ? 1 : 0) - (b[0] === '0' ? 1 : 0));
  const patterns = [];
  if (n >= 3) patterns.push([n - 2, n - 1]);
  if (n >= 2 && n <= 8) patterns.push([n - 1, n + 1]);
  if (n <= 7) patterns.push([n + 1, n + 2]);
  const opts = [];
  const seen = new Set();
  for (const [lo, hi] of patterns) {
    const first = held(lo);
    const second = held(hi);
    for (const a of first) {
      for (const b of second) {
        const pair = [a, b];
        const key = `${a},${b}`;
        if (seen.has(key)) continue;
        seen.add(key);
        opts.push(pair);
      }
    }
  }
  return opts;
}

// Match a claimed chi pair against chiOptions() output without losing the red
// five. Exact raw-code pairs win (order-insensitive). Legacy bare ranks (the
// pre-red-five CPU representation, e.g. [2,3] or ['2','3']) are still accepted
// only when they identify exactly one legal physical option; an ambiguous bare
// five request ('4','5' when both 5m and 0m are held) is rejected rather than
// guessing which tile to consume. Returns the canonical option or null.
function matchChiOption(options, chosen) {
  if (!Array.isArray(options) || !Array.isArray(chosen) || chosen.length !== 2) return null;
  const asCode = (x) => (typeof x === 'string' ? x : null);
  const pairKey = (a, b) =>
    [a, b]
      .filter((x) => typeof x === 'string')
      .sort()
      .join(',');
  const ach = asCode(chosen[0]);
  const bch = asCode(chosen[1]);
  if (
    ach !== null &&
    bch !== null &&
    /^(?:[0-9]{1}[mps]|[1-7]z)$/.test(ach) &&
    /^(?:[0-9]{1}[mps]|[1-7]z)$/.test(bch)
  ) {
    const key = pairKey(ach, bch);
    return options.find((o) => Array.isArray(o) && o.length === 2 && pairKey(o[0], o[1]) === key) || null;
  }
  // Bare-rank compatibility: both entries must be a single digit 1-9 (number
  // or numeric string). A rank 0 is not a bare rank from the old API.
  const bare = chosen.map((c) => {
    if (typeof c === 'number' && Number.isInteger(c) && c >= 1 && c <= 9) return c;
    if (typeof c === 'string' && /^[1-9]$/.test(c)) return Number(c);
    return null;
  });
  if (bare.some((x) => x === null)) return null;
  const want = [...bare].sort((a, b) => a - b).join(',');
  if (want.split(',')[0] === want.split(',')[1]) return null; // chi always uses two different ranks
  const matches = options.filter((o) => {
    if (!Array.isArray(o) || o.length !== 2) return false;
    const ranks = o.map((x) => parseInt(norm(x)[0], 10)).sort((a, b) => a - b);
    return ranks.join(',') === want;
  });
  // Ambiguous bare claim: e.g. [4,5] with both 4m+5m and 4m+0m legal.
  return matches.length === 1 ? matches[0] : null;
}

// ------------------------------------------------------------------ rules
// Kuikae ban: after chi with hand tiles a+b, tiles completing the new
// sequence with the same two hand tiles are illegal to discard.
function kuikaeBannedChi(a, b) {
  a = norm(a);
  b = norm(b);
  const suit = a[1];
  const nums = [parseInt(a[0], 10), parseInt(b[0], 10)].sort((x, y) => x - y);
  const d = nums[1] - nums[0],
    out = [];
  if (d === 1) {
    if (nums[0] > 1) out.push(nums[0] - 1 + suit);
    if (nums[1] < 9) out.push(nums[1] + 1 + suit);
  } else if (d === 2) out.push(nums[0] + 1 + suit);
  return out;
}

// Suufon-renda: first-lap discards, all four the same wind (1z-4z).
function isSuufonRenda(discards) {
  if (discards.length !== 4) return false;
  const w = discards.map(norm);
  return ['1z', '2z', '3z', '4z'].includes(w[0]) && w.every((x) => x === w[0]);
}
// Suukaikan: 4+ kans abort unless one player declared them all.
function isSuukaikanAbort(kansBy) {
  const total = kansBy.reduce((a, b) => a + b, 0);
  if (total < 4) return false;
  return !kansBy.some((n) => n === total && total >= 4);
}
// Nagashi mangan: fully closed hand (ankan ok), non-empty discards,
// every discard terminal/honor, and none of those discards may have been
// claimed by another player. A called tile leaves the river, so without the
// explicit counter a player whose only non-terminal discard was ponned would
// still qualify after the fact.
function isNagashi(pl) {
  if (!pl.discards.length) return false;
  if ((pl.discardsCalled || 0) > 0) return false;
  if (!pl.melds.every((m) => !m.open)) return false;
  return pl.discards.every((d) => {
    const k = norm(d);
    return k[1] === 'z' || k[0] === '1' || k[0] === '9';
  });
}
// Terminals + honors count (aka 0m counts as 5m, not a terminal).
function countYaochuu(hand) {
  return hand.filter((t) => {
    const k = norm(t);
    return k[1] === 'z' || k[0] === '1' || k[0] === '9';
  }).length;
}
// Kyuushu-kyuuhai counts DISTINCT kinds, not tiles: 九種九牌 literally means "nine
// kinds of honours and terminals", and riichi.wiki's Tochuu ryuukyoku page puts it
// as "9 different types". Four 1m plus three 1p plus two 9s is nine tiles but only
// three kinds, and is not a legal declaration.
function distinctYaochuu(hand) {
  const kinds = new Set();
  for (const t of hand) {
    const k = norm(t);
    if (k[1] === 'z' || k[0] === '1' || k[0] === '9') kinds.add(k);
  }
  return kinds.size;
}

function canRiichi(score, wallLeft) {
  return score >= RULES.riichiValue && wallLeft >= RULES.minWallForRiichi;
}

function bakazeOf(kyoku) {
  return kyoku < 4 ? 1 : 2;
}
function roundLabel(kyoku) {
  return `${bakazeOf(kyoku) === 1 ? 'EAST' : 'SOUTH'} ${(kyoku % 4) + 1}`;
}

function clearAllIppatsu(P) {
  for (const p of P) {
    p.ippatsu = false;
    p.ippatsuJustDeclared = false;
  }
}

// Ankan after riichi changes waits → chombo; only legal if waits unchanged.
function waitsSetEq(a, b) {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}
function ankanKeepsWaits(pl, kanTile) {
  // Fail closed: unknown waits or missing copies => treat as wait-changing
  // (caller rejects the kan with a message instead of crashing or chomboing).
  // An empty array counts as unknown: it is truthy, so a bare `!riichiWaits`
  // check would let it through and then compare [] against a computed set.
  if (!pl.riichiWaits || pl.riichiWaits.length === 0) return false;
  if (!kanTile) return false;
  const rest = [...pl.hand];
  for (let c = 0; c < 4; c++) {
    const i = rest.findIndex((x) => same(x, kanTile));
    if (i < 0) return false;
    rest.splice(i, 1);
  }
  const kanMeld = { tiles: pl.hand.filter((x) => same(x, kanTile)), open: false, type: 'kan' };
  const after = getWaits({ hand: rest, melds: [...pl.melds, kanMeld] }, [], [], { dora: [], bakaze: 1, jikaze: 1 });
  return waitsSetEq([...pl.riichiWaits].sort(), [...after].sort());
}

// Oka/uma placement (points, zero-sum, ties share averaged uma). Not used by
// the current prototype (GameOver sends raw scores) but kept for parity.
function applyOkaUma(scores) {
  const UMA = [20, 10, -10, -20],
    OKA = 20;
  const order = [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a]);
  const rows = [0, 1, 2, 3].map((seat) => ({ seat, score: scores[seat], uma: 0, oka: 0, total: 0, place: 0 }));
  const bySeat = Object.fromEntries(rows.map((r) => [r.seat, r]));
  let rank = 0,
    i = 0;
  while (i < 4) {
    let j = i;
    while (j + 1 < 4 && scores[order[j + 1]] === scores[order[i]]) j++;
    const group = order.slice(i, j + 1);
    const avgUma = group.reduce((s, _, k) => s + UMA[rank + k], 0) / group.length;
    for (const seat of group) {
      bySeat[seat].uma = avgUma;
      bySeat[seat].place = rank + 1;
      if (rank === 0) bySeat[seat].oka = OKA / group.length;
      bySeat[seat].total = (scores[seat] - 30000) / 1000 + bySeat[seat].uma + bySeat[seat].oka;
    }
    rank += group.length;
    i = j + 1;
  }
  return rows.sort((a, b) => b.total - a.total || a.seat - b.seat);
}

module.exports = {
  shantenOf,
  shantenWithMelds,
  hairiOf,
  getWaits,
  isDiscardFuriten,
  furitenReason,
  tryRon,
  botDiscard,
  botWantsCall,
  chiOptions,
  matchChiOption,
  kuikaeBannedChi,
  countYaochuu,
  distinctYaochuu,
  canRiichi,
  bakazeOf,
  roundLabel,
  clearAllIppatsu,
  ankanKeepsWaits,
  clearTempFuritenOnDraw,
  clearTempFuritenOnCall,
  isSuufonRenda,
  isSuukaikanAbort,
  isNagashi,
  applyOkaUma,
};
