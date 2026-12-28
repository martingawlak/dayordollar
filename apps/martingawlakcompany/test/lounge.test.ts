/**
 * The cigar lounge signups: what is accepted, and the spreadsheet file. No network.
 *
 * Run (from this folder): npx tsx test/lounge.test.ts
 */
import { readFileSync } from "node:fs";
import { FORM_WORDS, csvCell, readSignup, showPhone } from "../functions/lounge-lib";

let failed = 0;
const ok = (cond: unknown, what: string) => { if (cond) console.log("✓ " + what); else { failed++; console.log("✗ " + what); } };
const read = (o: Record<string, string>) => readSignup((k) => o[k]) as any;

for (const p of ["(772) 555-0142", "772.555.0142", "+1 772 555 0142", "17725550142"]) ok(read({ phone: p }).signup?.phone === "7725550142", `phone ${p}`);
ok(read({ email: " Pat@Example.com " }).signup?.email === "pat@example.com", "email alone is enough");
ok(read({ phone: "555-0142" }).error, "a 7-digit phone is refused");
ok(read({ email: "pat@" }).error, "a broken email is refused");
ok(read({ first_name: "Pat" }).error, "a name alone is refused: no way to reach them");
ok(showPhone("7725550142") === "772-555-0142" && showPhone("") === "", "phone shown with dashes");
ok(csvCell('=1+"2"') === `"'=1+""2"""`, "a formula in a name is harmless in the spreadsheet");
const page = readFileSync(new URL("../public/fort-pierce-cigar-lounge/index.html", import.meta.url), "utf8").replace(/&amp;/g, "&");
ok(FORM_WORDS.every((w) => page.includes(w)), "the page shows the same words that are kept with each signup");
if (failed) process.exit(1);
