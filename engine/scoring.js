// scoring.js — wrapper around riichi / agari libraries (Spec §7, Phase 3).
// Pure rules: yaku/han/fu validation. No supernatural logic here.
const Riichi = require('riichi');
const { toHandStr, norm } = require('./tiles');

function meldStr(m) {
  return toHandStr(m.tiles);
}

// The pinned `riichi` 1.2.0 library has no separate closed-kan notation: a
// four-tile furo is an *open* kan, and a closed kan is represented as a
// two-tile furo (a pair) whose `length === 2` branch is what the library's
// menzen check, closed-kan fu (32/16 vs 8/16) and kan-yaku checks look for.
//
// Serialising an ankan as four tiles therefore marks the whole hand open:
// riichi, menzen tsumo, ippatsu and every other menzen-only yaku silently
// vanish, and the kan is scored as an open one. Emit two physical copies for a
// closed kan instead. Keep an aka token when the quad contains one, so the
// library's red-dora count stays correct (it counts one `0` per tile token and
// then doubles the pair for dora/fu purposes internally).
function scoringMeldStr(m) {
  const closedKan =
    Array.isArray(m.tiles) && m.tiles.length === 4 && (m.open === false || /ankan/i.test(String(m.type || '')));
  if (closedKan) {
    const aka = m.tiles.filter((t) => t[0] === '0');
    const plain = m.tiles.filter((t) => t[0] !== '0');
    return toHandStr([...aka.slice(0, 2), ...plain].slice(0, 2));
  }
  return meldStr(m);
}

// ctx: {dora[], bakaze, jikaze, riichi, doubleRiichi, ippatsu, kanFlag(k), lastFlag(h), tenhou(t)}
function scoreHand(closed, melds, winTile, isTsumo, ctx) {
  let str = toHandStr(closed);
  for (const m of melds) str += '+' + scoringMeldStr(m);
  // Keep the physical winning tile: `norm()` would turn a ron on the red five
  // (0m) into a plain 5m and silently drop the aka-dora han.
  if (!isTsumo) str += '+' + winTile;
  if (ctx.dora && ctx.dora.length) str += '+d' + ctx.dora.map(norm).join('');
  let ex = '';
  if (ctx.tenhou) ex += 't';
  ex += ctx.doubleRiichi ? 'w' : ctx.riichi ? 'r' : '';
  if (ctx.ippatsu) ex += 'i';
  if (ctx.kanFlag) ex += 'k';
  if (ctx.lastFlag) ex += 'h';
  ex += `${ctx.bakaze}${ctx.jikaze}`;
  str += '+' + ex;
  const inst = new Riichi(str);
  inst.disableHairi();
  return inst.calc();
}

module.exports = { scoreHand, meldStr, scoringMeldStr };
