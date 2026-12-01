/* The Range Desk's arithmetic, with no page in it, so the same code draws the levels on the page, runs the
   practice run, and can be tested on its own (test/desk-core.test.ts).

   levelsAt  the range top, bottom and break price a set of lines gives at one moment
   ladder    the buy and sell levels inside that range
   practice  the practice run: pretend money trading those levels over real 5-minute candles, using the lines
             as they were saved at each moment and never later ones */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.GRDCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function num(v) { var f = parseFloat(v); return isFinite(f) ? f : null; }

  /** A line's price at time t (unix seconds). A flat level is the same price at every time. */
  function valAt(l, t) { if (l.flat || !l.b || l.b.t === l.a.t) return l.a.p; return l.a.p + (l.b.p - l.a.p) * (t - l.a.t) / (l.b.t - l.a.t); }
  function slopePerDay(l) { if (l.flat || !l.b || l.b.t === l.a.t) return 0; return (l.b.p - l.a.p) / (l.b.t - l.a.t) * 86400; }

  /** Bottom = the highest support (or level) at or under the price; top = the lowest resistance (or level) at or
      over it; break = the highest line marked "break". A number typed into the plan wins over the lines. */
  function levelsAt(lines, plan, t, px) {
    var out = { px: px, bottom: null, top: null, brk: null, from: {} }, i, p, l;
    plan = plan || {}; lines = lines || [];
    if (px !== null && px !== undefined) for (i = 0; i < lines.length; i++) {
      l = lines[i]; p = valAt(l, t);
      if ((l.role === 'support' || l.role === 'level') && p <= px && (out.bottom === null || p > out.bottom)) { out.bottom = p; out.from.bottom = l.label || l.role; }
      if ((l.role === 'resistance' || l.role === 'level') && p >= px && (out.top === null || p < out.top)) { out.top = p; out.from.top = l.label || l.role; }
      if (l.role === 'break' && (out.brk === null || p > out.brk)) { out.brk = p; out.from.brk = l.label || 'break line'; }
    }
    if (num(plan.bottom) !== null) { out.bottom = num(plan.bottom); out.from.bottom = 'typed'; }
    if (num(plan.top) !== null) { out.top = num(plan.top); out.from.top = 'typed'; }
    if (num(plan.brk) !== null) { out.brk = num(plan.brk); out.from.brk = 'typed'; }
    return out;
  }

  /** Buys spread over the lower part of the range, highest first, each piece larger than the one before so they
      add up to `total` percent of the money. Sells spread over the upper part, lowest first, in equal shares. */
  function ladder(plan, lv) {
    var out = { buys: [], sells: [] }, w, n, zt, zb, i, first, total, m, lo, hi, sum, size;
    if (!plan || lv.bottom === null || lv.top === null || !(lv.top > lv.bottom)) return out;
    w = lv.top - lv.bottom; n = Math.max(1, Math.round(plan.buys)); first = plan.first; total = Math.max(first, plan.total);
    zt = lv.bottom + w * plan.buyZone / 100;
    m = 1;
    if (n > 1 && total > first * n) { lo = 1; hi = 50; for (i = 0; i < 60; i++) { m = (lo + hi) / 2; sum = first * (Math.pow(m, n) - 1) / (m - 1); if (sum > total) hi = m; else lo = m; } }
    size = first;
    for (i = 0; i < n; i++) { out.buys.push({ p: n === 1 ? zt : zt - (zt - lv.bottom) * i / (n - 1), pct: n > 1 && total <= first * n ? total / n : size }); size *= m; }
    n = Math.max(1, Math.round(plan.sells)); zb = lv.top - w * plan.sellZone / 100;
    for (i = 0; i < n; i++) out.sells.push({ p: n === 1 ? lv.top : zb + (lv.top - zb) * i / (n - 1), pct: 100 / n });
    return out;
  }

  var dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
  /** The New York calendar day of a moment, as YYYY-MM-DD. */
  function etDay(t) { return dayFmt.format(new Date(t * 1000)); }

  /**
   * THE PRACTICE RUN for one coin. Nothing here is real money.
   *
   *   input.snapshots  [{ t, lines, plan }] oldest first: what was saved, and when
   *   input.candles    [{ t, o, h, l, c }] 5-minute candles, oldest first
   *   input.money      the pretend pot (10,000)
   *
   * The rules, each one Martin's (2026-11-30) unless marked as a stand-in:
   *   - At every candle the lines are the ones saved at or before that candle opened. A later drawing never
   *     reaches back.
   *   - The lower the price in the buy zone, the more it holds: on reaching buy level k it holds the first k
   *     pieces. An order resting at its level fills at that price; if the candle opens already through the
   *     level it fills at the open and pays the taker fee.
   *   - The higher the price in the sell zone, the less it holds: at sell level j of m it keeps (m - j) / m of
   *     what it held. It never sells under what its pieces cost on average, and never what it bought in the
   *     same candle. A sell is always counted at its level's price, never better. If the price runs over the
   *     top line while it holds, the sell levels of the range it left still stand (stand-in: his "hold the
   *     breakout and sell as it cools" is not in here yet).
   *   - A break: `breakCloses` candles in a row closing under the break price (stand-in for his "confirmed
   *     with price and volume"; a poke that comes back is a test). Everything held is sold at that close, at a
   *     loss if need be, and it stands aside until the next saved drawing.
   *   - The day (New York time) has a goal. Once the day has banked that much, new buys together risk at most
   *     half of it, measured down to the break price, or to the range bottom when no break is marked.
   */
  function practice(input) {
    var money = input.money || 10000, goal = (input.goalPct === undefined ? 0.5 : input.goalPct) / 100;
    var taker = (input.takerBps === undefined ? 5 : input.takerBps) / 1e4, need = input.breakCloses || 3;
    var snaps = input.snapshots || [], cs = input.candles || [];
    var out = { coin: input.coin, money: money, start: null, end: null, days: [], trades: [], notes: [], totals: null };
    var first = null, i, k, j;
    for (i = 0; i < snaps.length; i++) if (snaps[i].lines && snaps[i].lines.length) { first = snaps[i].t; break; }
    var cash = money, units = 0, cost = 0, href = 0, sellStep = 0, aside = false, below = 0, si = -1, lastSnapT = null, prevClose = null;
    var day = null, noRange = 0, used = 0, noBreak = false, lastPx = null;
    function trade(t, kind, tag, px, usd, pnl, resting) { out.trades.push({ t: t, kind: kind, tag: tag, px: px, usd: usd, pnl: pnl, resting: resting }); }
    function closeDay(px) {
      out.days.push({ date: day.date, base: day.base, buys: day.buys, sells: day.sells, cuts: day.cuts, banked: day.banked, bankedPct: day.base > 0 ? day.banked / day.base * 100 : 0,
        goal: day.banked >= goal * day.base && day.banked > 0, holdingPct: cash + cost > 0 ? cost / (cash + cost) * 100 : 0, paper: units * px - cost, worth: cash + units * px });
    }
    if (first !== null) for (i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c.t < first) { prevClose = c.c; continue; }
      while (si + 1 < snaps.length && snaps[si + 1].t <= c.t) si++;
      var snap = snaps[si];
      if (!snap) { prevClose = c.c; continue; }
      if (lastSnapT !== snap.t) { if (aside) { aside = false; trade(c.t, 'resume', 'new drawing', c.o, 0, 0, false); } lastSnapT = snap.t; below = 0; }
      var d = etDay(c.t);
      if (!day || day.date !== d) { if (day) closeDay(prevClose); day = { date: d, base: cash + cost, buys: 0, sells: 0, cuts: 0, banked: 0, risk: 0 }; }
      if (out.start === null) out.start = c.t;
      used++;
      var lv = levelsAt(snap.lines, snap.plan, c.t, prevClose === null ? c.o : prevClose), boughtNow = 0;
      if (lv.brk === null) noBreak = true;
      // the price is over every resistance while it still holds: the sell levels of the range it just left still stand
      var top = lv.top, sellOnly = false, q, v, ref = prevClose === null ? c.o : prevClose;
      if (top === null && lv.bottom !== null && units > 0) {
        for (q = 0; q < snap.lines.length; q++) if (snap.lines[q].role === 'resistance' || snap.lines[q].role === 'level') { v = valAt(snap.lines[q], c.t); if (v < ref && v > lv.bottom && (top === null || v > top)) top = v; }
        sellOnly = top !== null;
      }
      if (lv.bottom !== null && top !== null && top > lv.bottom) {
        var lad = ladder(snap.plan, { bottom: lv.bottom, top: top }), base = cash + cost, cum = 0;
        if (sellOnly) noRange++;
        if (!aside && !sellOnly) for (k = 0; k < lad.buys.length; k++) {
          cum += lad.buys[k].pct;
          if (c.l > lad.buys[k].p) break;
          var usd = cum / 100 * base - cost;
          if (usd < 1) continue;
          var resting = c.o > lad.buys[k].p, fill = resting ? lad.buys[k].p : c.o;
          if (day.banked > 0 && day.banked >= goal * day.base) {
            var stopAt = lv.brk !== null ? lv.brk : lv.bottom, dist = Math.max(0.003, (fill - stopAt) / fill);
            usd = Math.min(usd, Math.max(0, day.banked / 2 - day.risk) / dist);
            if (usd >= 1) day.risk += usd * dist;
          }
          usd = Math.min(usd, cash);
          if (usd < 1) continue;
          var got = usd * (1 - (resting ? 0 : taker)) / fill;
          cash -= usd; units += got; cost += usd; boughtNow += got; href = units; sellStep = 0; day.buys++;
          trade(c.t, 'buy', 'B' + (k + 1), fill, usd, 0, resting);
        }
        if (units - boughtNow > 1e-12) for (j = sellStep; j < lad.sells.length; j++) {
          if (c.h < lad.sells[j].p) break;
          var sellUnits = Math.min(units - boughtNow, units - href * (1 - (j + 1) / lad.sells.length));
          if (sellUnits <= 1e-12) { sellStep = j + 1; continue; }
          var restingS = c.o < lad.sells[j].p, fillS = lad.sells[j].p, avg = cost / units;
          if (fillS * (1 - (restingS ? 0 : taker)) <= avg) break;
          var proceeds = sellUnits * fillS * (1 - (restingS ? 0 : taker)), share = avg * sellUnits;
          cash += proceeds; units -= sellUnits; cost -= share; day.banked += proceeds - share; day.sells++; sellStep = j + 1;
          trade(c.t, 'sell', 'S' + (j + 1), fillS, proceeds, proceeds - share, restingS);
          if (units < 1e-9) { units = 0; cost = 0; href = 0; sellStep = 0; }
        }
      } else noRange++;
      if (lv.brk !== null) {
        below = c.c < lv.brk ? below + 1 : 0;
        if (below >= need && !aside) {
          if (units > 0) { var back = units * c.c * (1 - taker); cash += back; day.banked += back - cost; day.cuts++; trade(c.t, 'cut', 'break', c.c, back, back - cost, false); units = 0; cost = 0; href = 0; sellStep = 0; }
          else trade(c.t, 'aside', 'break', c.c, 0, 0, false);
          aside = true;
        }
      }
      prevClose = c.c; lastPx = c.c; out.end = c.t;
    }
    if (day) closeDay(lastPx);
    var banked = 0, goalDays = 0, sumPct = 0;
    for (i = 0; i < out.days.length; i++) { banked += out.days[i].banked; sumPct += out.days[i].bankedPct; if (out.days[i].goal) goalDays++; }
    var worth = cash + units * (lastPx || 0);
    out.totals = { days: out.days.length, banked: banked, bankedPct: banked / money * 100, avgDayPct: out.days.length ? sumPct / out.days.length : 0, goalDays: goalDays,
      worth: out.days.length ? worth : money, worthPct: out.days.length ? (worth / money - 1) * 100 : 0, holdingPct: cash + cost > 0 ? cost / (cash + cost) * 100 : 0, paper: units * (lastPx || 0) - cost,
      units: units, avgCost: units > 0 ? cost / units : null, aside: aside, price: lastPx };
    if (first === null) out.notes.push('No lines saved for ' + (input.coin || 'this coin') + ' yet. Draw a support and a resistance and it starts from there.');
    else if (!used) out.notes.push('Your first lines were saved moments ago. It starts with the next 5-minute candle.');
    else {
      if (noRange) out.notes.push(noRange + ' of ' + used + ' five-minute candles had no range to trade: it needs a support under the price and a resistance over it.');
      if (noBreak) out.notes.push('No line is marked "break", so nothing is ever cut: a falling price just leaves it holding.');
      if (aside) out.notes.push('The break price was confirmed. It is standing aside until you save a new drawing.');
      out.notes.push('Orders resting at their level are counted at no fee; a fill at the open, or a cut, pays 0.05%. Gas is left out.');
    }
    if (out.trades.length > 200) out.trades = out.trades.slice(-200);
    return out;
  }

  return { valAt: valAt, slopePerDay: slopePerDay, levelsAt: levelsAt, ladder: ladder, etDay: etDay, practice: practice };
});
