/**
 * The Range Desk's arithmetic and its practice run (public/desk/desk-core.js), on made-up candles.
 * The same file runs in the page, so what passes here is what the page shows.
 *
 * Run (from this folder): npx tsx test/desk-core.test.ts
 */
import { createRequire } from "node:module";
const core = createRequire(import.meta.url)("../public/desk/desk-core.js");

let failed = 0;
const ok = (cond: unknown, what: string) => { if (cond) console.log("✓ " + what); else { failed++; console.log("✗ " + what); } };
const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

const T0 = Date.UTC(2026, 10, 30, 15, 0) / 1000; // 10:00 AM New York
const flat = (role: string, p: number) => ({ id: role + p, label: "", role, flat: true, tf: "15m", a: { t: T0, p } });
const plan = { bottom: "", top: "", brk: "", first: 2.5, total: 100, buys: 6, buyZone: 33, sells: 4, sellZone: 33 };
/** 5-minute candles walking through the given closes; each candle runs from the last close to its own. */
const walk = (closes: number[], start = T0, open = closes[0]) => closes.map((c, i) => { const o = i ? closes[i - 1] : open; return { t: start + i * 300, o, h: Math.max(o, c), l: Math.min(o, c), c }; });
const range = [flat("support", 100), flat("resistance", 130)];

// ---- lines and levels
{
  const sloped = { role: "resistance", label: "", flat: false, a: { t: 0, p: 200 }, b: { t: 86400, p: 190 } };
  ok(near(core.valAt(sloped, 43200), 195) && near(core.valAt(sloped, 172800), 180) && near(core.slopePerDay(sloped), -10) && core.valAt(flat("level", 7), 99) === 7, "a line's price at a moment: along its slope, and on past its second point");
  const lv = core.levelsAt([flat("support", 90), flat("support", 100), flat("resistance", 130), flat("resistance", 150), flat("resistance", 95), flat("break", 97), flat("note", 110)], plan, T0, 110);
  ok(lv.bottom === 100 && lv.top === 130 && lv.brk === 97, "the range: the nearest support under the price, the nearest resistance over it; a resistance under the price is not the top");
  ok(core.levelsAt(range, { ...plan, top: 140, brk: "96.5" }, T0, 110).top === 140 && core.levelsAt(range, { ...plan, brk: "96.5" }, T0, 110).brk === 96.5, "a typed number wins over the lines");
  const lad = core.ladder(plan, core.levelsAt(range, plan, T0, 110));
  ok(lad.buys.length === 6 && near(lad.buys[0].p, 109.9) && near(lad.buys[5].p, 100) && near(lad.buys[0].pct, 2.5) && near(lad.buys.reduce((s: number, b: any) => s + b.pct, 0), 100, 1e-3), "buys: six in the lower third, highest first, 2.5% first and growing to 100% together");
  ok(lad.sells.length === 4 && near(lad.sells[0].p, 120.1) && near(lad.sells[3].p, 130) && lad.sells.every((s: any) => s.pct === 25), "sells: four in the upper third, lowest first, a quarter each");
  ok(core.ladder(plan, core.levelsAt([flat("support", 100)], plan, T0, 110)).buys.length === 0, "no resistance over the price: no range, no levels");
  ok(core.etDay(Date.UTC(2026, 11, 1, 4, 30) / 1000) === "2026-11-30" && core.etDay(Date.UTC(2026, 11, 1, 5, 0) / 1000) === "2026-12-01", "the day turns at midnight in New York");
}

const snaps = [{ t: T0, lines: range, plan }];
const run = (candles: any[], s: any[] = snaps, extra: any = {}) => core.practice({ coin: "ETH", snapshots: s, candles, money: 10000, ...extra });

// ---- one clean trip: down through the buys, up through the sells
{
  const r = run(walk([115, 111, 108, 104, 101, 99.9, 104, 112, 119, 122, 125, 128, 131, 131]));
  const buys = r.trades.filter((t: any) => t.kind === "buy"), sells = r.trades.filter((t: any) => t.kind === "sell");
  ok(buys.length === 6 && buys.every((b: any) => b.resting) && near(buys[0].px, 109.9) && near(buys[5].px, 100), "it buys each level as the price reaches it, at the level's own price");
  ok(near(buys[0].usd, 250, 0.01) && near(buys.reduce((s: number, b: any) => s + b.usd, 0), 10000, 0.5), "the first buy is 2.5% of the money; all six together are all of it");
  ok(sells.length === 4 && sells.every((s: any) => s.resting && s.pnl > 0) && near(sells[0].px, 120.1) && near(sells[3].px, 130), "it sells a quarter at each sell level, every sale in profit");
  ok(r.totals.units === 0 && near(r.totals.worth, 10000 + r.totals.banked, 1e-6) && r.totals.banked > 0 && r.days.length === 1 && r.days[0].goal, "it ends flat, and what it banked is what it is worth more");
  const avgBuy = 10000 / buys.reduce((s: number, b: any) => s + b.usd / b.px, 0);
  ok(avgBuy < 104 && r.totals.bankedPct > 15, "the pieces bought lower are bigger, so the average buy sits low in the zone");
}

// ---- no hindsight
{
  const candles = walk([115, 111, 108, 111, 115, 116, 111, 108, 111]);
  const late = [{ t: T0 + 5 * 300, lines: range, plan }];
  const r = run(candles, late);
  ok(r.trades.length > 0 && r.trades.every((t: any) => t.t >= T0 + 5 * 300) && r.start === T0 + 5 * 300, "a drawing saved at 10:25 trades nothing before 10:25, though the price was in the buy zone earlier");
  const moved = [{ t: T0, lines: range, plan }, { t: T0 + 4 * 300, lines: [flat("support", 60), flat("resistance", 90)], plan }];
  const r2 = run(candles, moved);
  ok(r2.trades.filter((t: any) => t.kind === "buy").every((t: any) => t.t < T0 + 4 * 300), "after the lines are redrawn it follows the new ones from that moment (here: no range around the price, so no more buys)");
  ok(r2.notes.some((n: string) => n.includes("no range to trade")), "and it says how many candles had no range");
}

// ---- a candle that opens already through a level
{
  const r = run(walk([105, 104], T0, 105));
  const b = r.trades.filter((t: any) => t.kind === "buy");
  ok(b.length === 3 && b.every((x: any) => !x.resting && x.px === 105) && near(b.reduce((s: number, x: any) => s + x.usd, 0), 10000 * (2.5 + 4.4609 + 7.9598) / 100, 2), "starting inside the buy zone: it takes the levels already passed at the open price, as a taker");
  ok(r.totals.units < b.reduce((s: number, x: any) => s + x.usd, 0) / 105, "and pays the 0.05% for it");
}

// ---- never under cost; nothing bought and sold in the same candle
{
  const lower = [flat("support", 80), flat("resistance", 100)];
  const r = run(walk([115, 108, 104, 104, 96, 99, 101]), [{ t: T0, lines: range, plan }, { t: T0 + 3 * 300, lines: lower, plan }]);
  ok(r.trades.filter((t: any) => t.kind === "sell").length === 0 && r.totals.units > 0 && r.totals.paper < 0, "lines redrawn lower, the new sell levels are under what the pieces cost: it holds, it does not sell at a loss");
  const spike = [{ t: T0, o: 115, h: 131, l: 100, c: 131 }, { t: T0 + 300, o: 131, h: 131, l: 130.5, c: 131 }];
  const r2 = run(spike);
  const s2 = r2.trades.filter((t: any) => t.kind === "sell");
  ok(s2.length === 4 && s2.every((t: any) => t.t === T0 + 300 && !t.resting) && near(s2[0].px, 120.1) && near(s2[3].px, 130) && r2.totals.units === 0, "one candle that goes bottom to top and stays over the top line: the sells wait for the next candle, and are counted at their own levels, not at the better open");
}

// ---- the break
{
  const withBreak = [...range, flat("break", 98)];
  const s = [{ t: T0, lines: withBreak, plan }];
  const poke = run(walk([115, 104, 99, 97.5, 97.8, 99, 104]), s);
  ok(poke.trades.every((t: any) => t.kind === "buy") && poke.totals.units > 0, "two closes under the break price that come back: a test, nothing is cut");
  const broke = run(walk([115, 104, 99, 97.5, 97, 96.5, 96, 99, 104, 108]), s);
  const cut = broke.trades.find((t: any) => t.kind === "cut");
  ok(cut && cut.px === 96.5 && cut.pnl < 0 && broke.totals.units === 0 && broke.days[0].cuts === 1 && broke.totals.aside, "three closes under it: everything is sold at that close, at a loss, and it stands aside");
  ok(broke.trades.filter((t: any) => t.t > cut.t).length === 0, "standing aside: it does not buy the bounce back into the old buy zone");
  const redrawn = run(walk([115, 104, 99, 97.5, 97, 96.5, 96, 99, 104, 108, 104, 100.5]), [...s, { t: T0 + 9 * 300, lines: withBreak, plan }]);
  ok(redrawn.trades.some((t: any) => t.kind === "resume") && redrawn.trades.some((t: any) => t.kind === "buy" && t.t >= T0 + 9 * 300), "a new saved drawing ends the standing aside");
  ok(run(walk([115, 104, 99, 97, 96, 95]), snaps).notes.some((n: string) => n.includes('marked "break"')), "with no break line it says nothing is ever cut");
}

// ---- the day's goal: after it, risk at most half of what was banked
{
  const trip = [115, 111, 108, 104, 101, 99.9, 104, 112, 119, 122, 125, 128, 131, 131];
  const again = [125, 118, 111, 108, 104, 101, 100];
  const r = run(walk([...trip, ...again]), [{ t: T0, lines: [...range, flat("break", 80)], plan }]);
  const banked = r.days[0].banked, late = r.trades.filter((t: any) => t.kind === "buy" && t.t > T0 + trip.length * 300 - 1);
  const risk = late.reduce((s: number, b: any) => s + b.usd * Math.max(0.003, (b.px - 80) / b.px), 0);
  ok(r.days[0].goal && late.length > 0 && risk <= banked / 2 + 0.01 && near(risk, banked / 2, 1) && late.reduce((s: number, b: any) => s + b.usd, 0) < 9000, "goal met, then the price comes back to the buy zone: the new buys together risk half the day's profit and no more (measured down to the break price)");
  const close = run(walk([...trip, ...again]), [{ t: T0, lines: [...range, flat("break", 99)], plan }]);
  ok(close.trades.filter((t: any) => t.kind === "buy" && t.t > T0 + trip.length * 300 - 1).reduce((s: number, b: any) => s + b.usd, 0) > 9000, "with the break price close under the zone the same half-profit budget buys the whole ladder");
  const two = run(walk(trip, T0 + 86400 - 10 * 3600), snaps); // starts at midnight New York
  ok(run(walk(trip, T0 + 13 * 3600 + 40 * 60), snaps).days.length === 2 && two.days.length === 1, "a run across midnight in New York is two days, each with its own count");
}

// ---- nothing to do
{
  ok(run(walk([115, 104]), []).notes[0].includes("No lines saved") && run(walk([115, 104]), [{ t: T0, lines: [], plan }]).totals.days === 0, "no saved lines: it says so and trades nothing");
  ok(run([], snaps).notes[0].includes("next 5-minute candle"), "lines saved a moment ago: it says it starts with the next candle");
}

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
