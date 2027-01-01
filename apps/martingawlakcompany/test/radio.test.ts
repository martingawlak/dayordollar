/**
 * The radio's programme: the same for everyone, never silent, songs overlapping under the ads. No network.
 * Run (from this folder): npx tsx test/radio.test.ts
 */
import { CROSSFADE, hourAt, midnight, onNow, programme, type Library, type Song } from "../src/radio/programme";

let failed = 0;
const ok = (c: unknown, what: string) => { if (c) console.log("✓ " + what); else { failed++; console.log("✗ " + what); } };
const songs = (n: number, more: Partial<Song> = {}, tag = "s"): Song[] => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, title: `${tag} ${i}`, artist: `a${i % 12}`, album: `b${i % 20}`, secs: 150 + ((i * 37) % 160), ...more }));
const ads = [{ id: "ad1", title: "one", secs: 5 }, { id: "ad2", title: "two", secs: 5 }];
const DAY = 864e5, noon = Date.parse("2027-01-05T17:00:00Z");

ok(midnight(noon) === Date.parse("2027-01-05T05:00:00Z"), "midnight in winter");
ok(midnight(Date.parse("2027-07-05T03:59:59Z")) === Date.parse("2027-07-04T04:00:00Z"), "midnight in summer");
for (const [d, hours] of [["2027-03-14", 23], ["2027-11-07", 25]] as const) {
  const m = midnight(Date.parse(d + "T23:00:00Z")), n = midnight(m + 26 * 3600e3);
  ok(hourAt(m) === 0 && hourAt(n) === 0 && n - m === hours * 3600e3, `clock change ${d}: ${hours} hours`);
}

const lib: Library = { songs: songs(22), ads };
const day = midnight(noon), full = programme(lib, noon, day + DAY);
ok(JSON.stringify(full) === JSON.stringify(programme(lib, noon + 5 * 3600e3, day + DAY)), "every listener gets the same day");
ok(JSON.stringify(programme(lib, noon, noon)) === JSON.stringify(full.slice(0, programme(lib, noon, noon).length)), "asking early or late gives the same songs");
ok(full.slice(0, 9).map((i) => i.id).join() !== programme(lib, noon + DAY, day + DAY + 3600e3).slice(0, 9).map((i) => i.id).join(), "tomorrow is a different shuffle");
ok(full.every((i, k) => !k || Math.abs(i.start - full[k - 1]!.start - (full[k - 1]!.secs - CROSSFADE) * 1000) < 1), "every song overlaps the one before by 5 seconds, all day");
ok(full.every((i, k) => i.ad && (!k || i.ad !== full[k - 1]!.ad)), "an ad at every change, taking turns");
ok(programme({ songs: songs(22), ads: [] }, noon, noon).every((i) => !i.ad), "no ads yet: plain crossfades");
ok(new Set(full.map((i) => i.id)).size === 22, "every song plays");
ok(full.every((i, k) => !full.slice(Math.max(0, k - 10), k).some((x) => x.id === i.id)), "a song rests for at least 10 others");

const hours: Library = { songs: [...songs(40), ...songs(30, { hour: 20 }, "eight"), ...songs(3, { hour: 7 }, "seven")], ads: [] };
const p = programme(hours, noon, day + DAY), from = (i: { start: number }) => hourAt(i.start);
ok(p.filter((i) => from(i) === 20).every((i) => i.id.startsWith("eight")) && p.filter((i) => i.id.startsWith("eight")).every((i) => from(i) === 20), "an hour with its own songs plays those, and only then");
const seven = p.filter((i) => from(i) === 7).map((i) => i.id);
ok(seven.some((i) => i.startsWith("seven")) && seven.some((i) => /^s\d/.test(i)) && p.every((i) => !i.id.startsWith("seven") || from(i) === 7), "a short hour is topped up from the general songs");

ok(onNow({ songs: [], ads }, noon).length === 0, "no songs: no radio, not just ads");
for (const n of [1, 2, 22]) ok([0, 6, 23.9].every((h) => { const at = day + h * 3600e3, now = onNow({ songs: songs(n), ads: [] }, at); return now[0]!.start <= at && now.at(-1)!.start > at + 14 * 60e3; }), `${n} song${n > 1 ? "s" : ""} still fill the day`);
const big: Library = { songs: songs(2000), ads }, t0 = performance.now(); onNow(big, day + DAY - 1800e3);
console.log(`  2000 songs, end of day: ${(performance.now() - t0).toFixed(0)} ms`);
if (failed) process.exit(1);
