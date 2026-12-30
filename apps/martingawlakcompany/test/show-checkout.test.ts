/** /api/show-checkout against a fake Stripe and a fake Bandturo. Run (from this folder): npx tsx test/show-checkout.test.ts */
import { onRequestGet, onRequestPost } from "../functions/api/show-checkout";

let failed = 0;
const ok = (c: unknown, what: string) => { if (c) console.log("✓ " + what); else { failed++; console.log("✗ " + what); } };
let body: URLSearchParams | null = null, onSale = true, session: any = {}, taxBps: any = 700;
globalThis.fetch = (async (u: any, i: any) => {
  const s = String(u);
  if (s === "https://bandturo.com/shows/big-night/info.json") return Response.json({ slug: "big-night", title: "Big Night", when: "Thu", place: "The Room", price_cents: 1500, tax_bps: taxBps, on_sale: onSale, image: "https://bandturo.com/wp-content/uploads/a.png" });
  if (s.startsWith("https://bandturo.com/")) return Response.json({}, { status: 404 });
  if (s === "https://api.stripe.com/v1/checkout/sessions") { body = i.body; return Response.json({ id: "cs_live_abcdefghijkl", url: "https://checkout.stripe.com/c/1" }); }
  if (s === "https://api.stripe.com/v1/checkout/sessions/cs_live_abcdefghijkl") return Response.json(session);
  return Response.json({ error: { message: "no" } }, { status: 404 });
}) as any;
const call = async (fn: any, q: string) => { const r = await fn({ request: new Request("https://martingawlakcompany.com/api/show-checkout?" + q), env: { STRIPE_SECRET_KEY: "sk_test" } }); return { status: r.status, j: await r.json() as any }; };
const CODE = "ABCDEFGHJKLMNPQR";

const a = await call(onRequestPost, `show=big-night&quantity=3&code=${CODE}&price_cents=1`);
ok(a.j.id === "cs_live_abcdefghijkl" && a.j.url, "opens a checkout");
ok(body!.get("line_items[0][price_data][unit_amount]") === "1500" && body!.get("line_items[0][quantity]") === "3", "at Bandturo's price, not the caller's");
ok(body!.get("success_url") === `https://bandturo.com/shows/ticket/${CODE}/` && body!.get("metadata[code]") === CODE, "back to the buyer's own ticket");
ok(body!.get("line_items[1][price_data][unit_amount]") === "315" && body!.get("line_items[1][quantity]") === "1" && body!.get("line_items[1][price_data][product_data][name]") === "Sales tax (7%)" && body!.get("metadata[tax_cents]") === "315", "7% tax on the whole order, on its own line");
const life = Number(body!.get("expires_at")) - Date.now() / 1000;
ok(life > 1800 && life < 1900, "unpaid checkouts end after half an hour");
for (const q of [`show=big-night&quantity=11&code=${CODE}`, `show=big-night&quantity=1&code=x`, `show=../x&quantity=1&code=${CODE}`]) ok((await call(onRequestPost, q)).status === 400, "refused: " + q);
ok((await call(onRequestPost, `show=nope&quantity=1&code=${CODE}`)).status === 404, "unknown show");
for (const t of [undefined, 0, -5, 99999, "700"]) { taxBps = t; await call(onRequestPost, `show=big-night&quantity=1&code=${CODE}`); ok(!body!.has("line_items[1][quantity]"), "no tax line for a rate of " + t); }
onSale = false;
ok((await call(onRequestPost, `show=big-night&quantity=1&code=${CODE}`)).status === 404, "off sale");
session = { status: "complete", payment_status: "paid", amount_total: 4500, metadata: { kind: "bandturo-show", show: "big-night", code: CODE, quantity: "3" }, customer_details: { name: "Ann", email: "ann@example.com" } };
const g = await call(onRequestGet, "session_id=cs_live_abcdefghijkl");
ok(g.j.paid === true && g.j.code === CODE && g.j.amount === 4500 && g.j.email === "ann@example.com", "says it was paid");
session.payment_status = "unpaid";
ok((await call(onRequestGet, "session_id=cs_live_abcdefghijkl")).j.paid === false, "not until the money is in");
session.metadata = { sku: "x" };
ok((await call(onRequestGet, "session_id=cs_live_abcdefghijkl")).status === 404, "says nothing about other purchases");
ok((await call(onRequestGet, "session_id=../customers")).status === 400, "only checkout ids");
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
