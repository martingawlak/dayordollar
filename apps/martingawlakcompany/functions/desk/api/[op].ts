import { cleanState, deskAdmin, drawingsOf, json, type DeskState } from "../../desk-lib";
import type { Env } from "../../env";

/**
 * The Range Desk's data (functions/desk-lib.ts). Admins only: the middleware has already checked, and each
 * request is checked again here on purpose.
 *
 *   GET  /desk/api/state               the saved drawings, or { state: null }
 *   POST /desk/api/state[?log=1]       save; writes a dated copy when ten minutes have passed or log=1
 *   GET  /desk/api/log                 every dated copy, oldest first (what the practice run reads)
 *   GET  /desk/api/candles?product=ETH-USD&granularity=900&start=<unix>&end=<unix>
 *                                      public Coinbase candles, for a browser that cannot reach Coinbase itself
 */
const MAX_BYTES = 200_000;
const LOG_EVERY_SECONDS = 600;
const PRODUCTS = ["ETH-USD", "BTC-USD"];
const GRANULARITIES = [300, 900, 3600, 86400];

export const onRequest: PagesFunction<Env> = async ({ request, env, params }) => {
  const admin = await deskAdmin(request, env);
  if (!admin) return json({ error: "Not allowed." }, 403);
  const url = new URL(request.url);
  const op = String(params.op ?? "");

  if (request.method === "GET" && op === "candles") return candles(url);

  if (request.method === "GET" && op === "state") {
    if (!env.DESK) return json({ state: null, storage: false });
    return json({ state: await env.DESK.get<DeskState>("state", "json"), storage: true });
  }

  if (request.method === "GET" && op === "log") {
    if (!env.DESK) return json({ log: [], storage: false });
    // one key a month ("logm:2026-11", a list); the first few copies were one key each ("log:<unix>")
    const names = (await env.DESK.list({ prefix: "log", limit: 1000 })).keys.map((k) => k.name).sort();
    const keys = [...names.filter((n) => n.startsWith("log:")).slice(-20), ...names.filter((n) => n.startsWith("logm:")).slice(-24)];
    const parts = await Promise.all(keys.map((k) => env.DESK!.get<unknown>(k, "json")));
    const log = parts.flatMap((p) => (Array.isArray(p) ? p : p ? [p] : [])) as { t: number }[];
    log.sort((x, y) => x.t - y.t);
    return json({ log, storage: true });
  }

  if (request.method === "POST" && op === "state") {
    // only this site's own page may save: a header a plain form cannot send, and the same origin
    const origin = request.headers.get("origin");
    if (request.headers.get("x-desk") !== "1" || (origin !== null && origin !== url.origin)) return json({ error: "Not allowed." }, 403);
    if (!env.DESK) return json({ error: "Storage is not set up yet.", storage: false }, 503);
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return json({ error: "Too much to save." }, 413);
    let input: unknown;
    try { input = JSON.parse(raw); } catch { return json({ error: "Could not read what was sent." }, 400); }
    const now = Math.floor(Date.now() / 1000);
    const state = cleanState(input, now);
    const prev = await env.DESK.get<DeskState>("state", "json");
    state.loggedAt = prev?.loggedAt ?? 0;
    state.unlogged = !!prev?.unlogged || drawingsOf(prev) !== drawingsOf(state);
    let logged = false;
    if (state.unlogged && (url.searchParams.get("log") === "1" || now - state.loggedAt >= LOG_EVERY_SECONDS)) {
      const month = `logm:${new Date(now * 1000).toISOString().slice(0, 7)}`;
      const copies = (await env.DESK.get<unknown[]>(month, "json")) ?? [];
      copies.push({ t: now, by: admin.id, lines: state.lines, plan: state.plan });
      await env.DESK.put(month, JSON.stringify(copies));
      state.loggedAt = now;
      state.unlogged = false;
      logged = true;
    }
    await env.DESK.put("state", JSON.stringify(state));
    return json({ ok: true, saved: now, logged });
  }

  return json({ error: "Not found." }, 404);
};

async function candles(url: URL): Promise<Response> {
  const product = url.searchParams.get("product") ?? "";
  const g = Number(url.searchParams.get("granularity"));
  const start = Number(url.searchParams.get("start"));
  const end = Number(url.searchParams.get("end"));
  if (!PRODUCTS.includes(product) || !GRANULARITIES.includes(g)) return json({ error: "Unknown market or candle size." }, 400);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || (end - start) / g > 300) return json({ error: "Bad time range." }, 400);
  const upstream = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${g}&start=${new Date(start * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`;
  try {
    const res = await fetch(upstream, { headers: { "user-agent": "range-desk" } });
    if (!res.ok) return json({ error: "Could not reach the price feed." }, 502);
    const rows = await res.json();
    return Array.isArray(rows) ? json(rows) : json({ error: "The price feed sent something unreadable." }, 502);
  } catch {
    return json({ error: "Could not reach the price feed." }, 502);
  }
}
