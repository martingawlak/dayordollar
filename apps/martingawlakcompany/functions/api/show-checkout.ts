import type { Env } from "../env";

/**
 * Card checkout for shows sold on bandturo.com/shows/<slug>/. Bandturo's server calls this; it holds no Stripe key.
 *
 * POST /api/show-checkout?show=<slug>&quantity=<n>&code=<ticket code> → { id, url }
 *   The title and price come from bandturo.com, never from the caller.
 * GET /api/show-checkout?session_id=<id> → { status, paid, show, code, quantity, amount, name, email }
 *   Only for checkouts made here. The id is Stripe's long random one, which only the buyer and Bandturo have.
 */
const BANDTURO = "https://bandturo.com";
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

interface Show { slug: string; title: string; when: string; place: string; price_cents: number; /** sales tax in hundredths of a percent: 700 is 7% */ tax_bps?: number; on_sale: boolean; image: string }

const stripe = async (env: Env, path: string, body?: URLSearchParams): Promise<any> => {
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions" + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body,
  });
  const j = (await res.json()) as any;
  if (!res.ok) throw new Error(j?.error?.message ?? `Stripe answered ${res.status}`);
  return j;
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const q = new URL(request.url).searchParams;
  const slug = q.get("show") ?? "", code = q.get("code") ?? "", quantity = Number(q.get("quantity"));
  if (!/^[a-z0-9_-]{1,80}$/.test(slug) || !/^[A-Za-z0-9]{16}$/.test(code) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return json({ error: "Bad request" }, 400);
  const show = await fetch(`${BANDTURO}/shows/${slug}/info.json`).then((r) => (r.ok ? (r.json() as Promise<Show>) : null)).catch(() => null);
  if (!show || !show.on_sale || !Number.isInteger(show.price_cents) || show.price_cents < 100) return json({ error: "That show is not on sale." }, 404);
  const bps = Number.isInteger(show.tax_bps) && show.tax_bps! > 0 && show.tax_bps! <= 2000 ? show.tax_bps! : 0;
  const tax = Math.round((show.price_cents * quantity * bps) / 10000);
  const params = new URLSearchParams({
    mode: "payment",
    success_url: `${BANDTURO}/shows/ticket/${code}/`,
    cancel_url: `${BANDTURO}/shows/${slug}/`,
    // Unpaid seats go back on sale after this (Stripe's shortest is 30 minutes).
    expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60),
    "line_items[0][quantity]": String(quantity),
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(show.price_cents),
    "line_items[0][price_data][product_data][name]": `Ticket: ${show.title}`.slice(0, 250),
    "line_items[0][price_data][product_data][description]": `${show.when} · ${show.place}`.slice(0, 500),
  });
  if (show.image.startsWith(BANDTURO + "/")) params.set("line_items[0][price_data][product_data][images][0]", show.image);
  if (tax) {
    params.set("line_items[1][quantity]", "1");
    params.set("line_items[1][price_data][currency]", "usd");
    params.set("line_items[1][price_data][unit_amount]", String(tax));
    params.set("line_items[1][price_data][product_data][name]", `Sales tax (${bps / 100}%)`);
  }
  for (const [k, v] of Object.entries({ kind: "bandturo-show", site: "bandturo.com", show: slug, code, quantity: String(quantity), tax_cents: String(tax) })) {
    params.set(`metadata[${k}]`, v);
    params.set(`payment_intent_data[metadata][${k}]`, v);
  }
  try {
    const s = await stripe(env, "", params);
    return json({ id: s.id, url: s.url });
  } catch (e) {
    console.error("show checkout failed", e instanceof Error ? e.message : e);
    return json({ error: "Checkout is unavailable right now." }, 502);
  }
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const id = new URL(request.url).searchParams.get("session_id") ?? "";
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) return json({ error: "Bad request" }, 400);
  try {
    const s = await stripe(env, "/" + id);
    if (s.metadata?.kind !== "bandturo-show") return json({ error: "Not found" }, 404);
    return json({
      status: s.status, paid: s.status === "complete" && s.payment_status === "paid", show: s.metadata.show, code: s.metadata.code,
      quantity: Number(s.metadata.quantity), amount: s.amount_total, name: s.customer_details?.name ?? "", email: s.customer_details?.email ?? "",
    });
  } catch (e) {
    console.error("show checkout lookup failed", e instanceof Error ? e.message : e);
    return json({ error: "Not found" }, 404);
  }
};
