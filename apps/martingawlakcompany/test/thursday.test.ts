/**
 * The /timetravelers/ night: this Thursday until 1:30 AM Friday in Fort
 * Pierce, then next Thursday; and card checkouts for it carry that date.
 *
 * Run (from this folder): npx tsx test/thursday.test.ts
 */
import { nightLabel, nightOf } from "../src/lib/thursday";
import { onRequestGet } from "../functions/api/checkout";

let failed = 0;
const ok = (cond: unknown, what: string) => { if (cond) console.log("✓ " + what); else { failed++; console.log("✗ " + what); } };
const at = (iso: string) => nightOf(new Date(iso));

ok(at("2026-12-28T15:00:00Z") === "2027-01-07", "before the first night: Jan 7");
ok(at("2027-01-11T15:00:00Z") === "2027-01-14", "Monday: that week's Thursday");
ok(at("2027-01-14T23:30:00Z") === "2027-01-14", "Thursday 6:30 PM: tonight");
ok(at("2027-01-15T06:29:00Z") === "2027-01-14", "Friday 1:29 AM: still Thursday night");
ok(at("2027-01-15T06:30:00Z") === "2027-01-21", "Friday 1:30 AM: next Thursday");
ok(at("2027-01-14T05:00:00Z") === "2027-01-14", "Thursday 12 AM: that day");
ok(at("2027-07-09T05:00:00Z") === "2027-07-08", "summer time: Friday 1 AM EDT is still Thursday night");
ok(at("2027-07-09T05:30:00Z") === "2027-07-15", "summer time: Friday 1:30 AM EDT rolls over");
ok(nightLabel("2026-12-31") === "Thu, Dec 31", "label");

let body: URLSearchParams | undefined;
globalThis.fetch = (async (_: unknown, init?: RequestInit) => {
  body = new URLSearchParams(String(init?.body));
  return new Response(JSON.stringify({ url: "https://checkout.stripe.test/1" }), { status: 200 });
}) as typeof fetch;
const env = { STRIPE_SECRET_KEY: "sk_test", SESSION_SECRET: "x".repeat(40), SSO_ISSUER: "", SSO_CLIENT_ID: "", SSO_CLIENT_SECRET: "" };
const res = await (onRequestGet as any)({ request: new Request("https://martingawlakcompany.com/api/checkout?slug=time-machine-both&quantity=2"), env });
const night = nightOf();
ok(res.status === 303, "ticket checkout redirects to Stripe");
ok(body!.get("line_items[0][price_data][unit_amount]") === "2000" && body!.get("line_items[0][quantity]") === "2", "$20 each, two of them");
ok(body!.get("metadata[event_date]") === night && body!.get("payment_intent_data[metadata][event_date]") === night, "dated for the night on sale");
ok(body!.get("line_items[0][price_data][product_data][name]")!.endsWith(" · " + nightLabel(night)), "the date is on the line item");
ok(body!.get("success_url")!.startsWith(`https://bandturo.com/timetravelers/?paid=${night}&`), "back to bandturo.com/timetravelers/ when paid");
ok(!body!.has("metadata[drinks]"), "no drinks choice sent: none recorded");
const buy = (q: string) => (onRequestGet as any)({ request: new Request("https://martingawlakcompany.com/api/checkout?" + q), env });
await buy("slug=time-machine-potions&drinks=mocktails");
ok(body!.get("metadata[drinks]") === "mocktails" && body!.get("line_items[0][price_data][product_data][name]")!.includes("five magic potions (mocktails) · ") && body!.get("line_items[0][price_data][unit_amount]") === "1000", "the choice is on the receipt, $10");
await buy("slug=time-machine-potions&drinks=anything");
ok(!body!.has("metadata[drinks]"), "only cocktails or mocktails");
await buy("slug=time-machine-entry&drinks=cocktails");
ok(!body!.has("metadata[drinks]"), "entry alone has no drinks");
await (onRequestGet as any)({ request: new Request("https://martingawlakcompany.com/api/checkout?slug=gawlak-family-legacy-starter-deck-100-cards"), env });
ok(!body!.has("metadata[event_date]") && body!.get("success_url")!.includes("/checkout/success/"), "other items: unchanged");
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
