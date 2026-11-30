/**
 * The Range Desk (/desk/): the lock and the saving, against a fake KV and a fake price feed (no network).
 * Only a signed-in member whose email is in DESK_ADMINS gets in: the page, its files and its data alike.
 *
 * Run (from this folder): npx tsx test/desk.test.ts
 */
import { SignJWT } from "jose";
import { onRequest as gate } from "../functions/desk/_middleware";
import { onRequest as api } from "../functions/desk/api/[op]";

let failed = 0;
const ok = (cond: unknown, what: string) => { if (cond) console.log("✓ " + what); else { failed++; console.log("✗ " + what); } };

const SECRET = "test-session-secret-test-session-secret";
const session = async (email: string) => "__Host-mgc_session=" + await new SignJWT({ user: { id: "acct-" + email, email } })
  .setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(SECRET));
const ADMIN = await session("Hello@MartinGawlakCompany.com"), MEMBER = await session("ann@example.com"), NO_EMAIL = await session("");

class FakeKV {
  map = new Map<string, string>();
  puts = 0;
  async get(key: string, type?: string) { const v = this.map.get(key); return v === undefined ? null : type === "json" ? JSON.parse(v) : v; }
  async put(key: string, value: string) { this.puts++; this.map.set(key, value); }
  async list({ prefix }: { prefix: string }) { return { keys: [...this.map.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; }
}
const kv = new FakeKV();
const baseEnv = { SESSION_SECRET: SECRET, SSO_ISSUER: "", SSO_CLIENT_ID: "", SSO_CLIENT_SECRET: "", DESK_ADMINS: "someone@example.com, hello@martingawlakcompany.com" };

let nextCalls = 0;
const visit = (path: string, cookie?: string, env: Record<string, unknown> = baseEnv) => {
  nextCalls = 0;
  return (gate as any)({ request: new Request("https://martingawlakcompany.com" + path, { headers: cookie ? { cookie } : {} }), env, next: async () => { nextCalls++; return new Response("the page", { headers: { "cache-control": "public, max-age=600" } }); } }) as Promise<Response>;
};
const call = (method: string, op: string, opts: { cookie?: string; body?: unknown; headers?: Record<string, string>; env?: Record<string, unknown>; query?: string } = {}) =>
  (api as any)({
    request: new Request("https://martingawlakcompany.com/desk/api/" + op + (opts.query ?? ""), {
      method, headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.headers ?? {}) },
      body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
    }),
    env: opts.env ?? { ...baseEnv, DESK: kv }, params: { op },
  }) as Promise<Response>;
const SAVE = { "x-desk": "1", origin: "https://martingawlakcompany.com", "content-type": "application/json" };
const line = (p: number) => ({ id: "l1", label: "day low", role: "support", flat: false, tf: "15m", a: { t: 1796000000, p }, b: { t: 1796050000, p: p + 5 } });

// ---- the lock
{
  const r = await visit("/desk/");
  ok(r.status === 302 && r.headers.get("location") === "/auth/login?returnTo=%2Fdesk%2F" && nextCalls === 0, "not signed in: sent to sign in, to come straight back; the page is not served");
  const a = await visit("/desk/api/state");
  ok(a.status === 401 && nextCalls === 0, "not signed in: the data answers 401");
  const m = await visit("/desk/desk.js", MEMBER);
  ok(m.status === 404 && nextCalls === 0, "a signed-in member who is not an admin: Not found, even for the page's own files");
  ok((await visit("/desk/", NO_EMAIL)).status === 404, "a session with no email (a wallet-only sign-in): Not found");
  ok((await visit("/desk/", ADMIN, { ...baseEnv, DESK_ADMINS: undefined })).status === 404, "DESK_ADMINS not set: closed to everybody, the admin included");
  const g = await visit("/desk/", ADMIN);
  ok(g.status === 200 && nextCalls === 1 && (await g.text()) === "the page", "the admin (email matched without regard to capitals): the page");
  ok(g.headers.get("cache-control") === "no-store" && g.headers.get("x-robots-tag") === "noindex, nofollow", "never cached, never indexed");
}

// ---- the data: checked again, whatever the middleware did
{
  ok((await call("GET", "state")).status === 403 && (await call("GET", "state", { cookie: MEMBER })).status === 403 && (await call("POST", "state", { cookie: MEMBER, headers: SAVE, body: { lines: { ETH: [line(1600)] } } })).status === 403 && kv.puts === 0, "the data refuses everyone but the admin, and stores nothing for them");
  const empty = await (await call("GET", "state", { cookie: ADMIN })).json() as any;
  ok(empty.state === null && empty.storage === true, "nothing saved yet: { state: null }");
  ok((await call("POST", "state", { cookie: ADMIN, headers: { ...SAVE, "x-desk": "" }, body: {} })).status === 403 && (await call("POST", "state", { cookie: ADMIN, headers: { ...SAVE, origin: "https://evil.example" }, body: {} })).status === 403 && kv.puts === 0, "a save from another site, or without the page's own header, is refused");
  ok((await call("POST", "state", { cookie: ADMIN, headers: SAVE, body: "not json" })).status === 400 && (await call("POST", "state", { cookie: ADMIN, headers: SAVE, body: "x".repeat(200_001) })).status === 413, "unreadable or oversized saves are refused");

  const messy = {
    lines: { ETH: [line(1600), { id: "<b>", label: "<script>x</script>" + "y".repeat(90), role: "boss", flat: true, a: { t: "1796000000", p: "1650.5" }, extra: 1 }, { a: { p: "nope" } }, { flat: false, a: { t: 5, p: 1 }, b: { t: 5, p: 2 } }], DOGE: [line(1)] },
    plan: { ETH: { bottom: "1500", top: "", first: 999, buys: 3.6, evil: true } }, ui: { coin: "BTC", tf: "9m" }, admin: true,
  };
  const s1 = await (await call("POST", "state", { cookie: ADMIN, headers: SAVE, body: messy })).json() as any;
  const st = (await (await call("GET", "state", { cookie: ADMIN })).json() as any).state;
  ok(s1.ok && s1.logged === true && st.lines.ETH.length === 2 && st.lines.BTC.length === 0 && !("DOGE" in st.lines) && !("admin" in st), "a save keeps the two real lines and drops the rest (bad points, a zero-length line, unknown coins, extra fields)");
  const flat = st.lines.ETH[1];
  ok(flat.role === "level" && flat.flat === true && flat.a.p === 1650.5 && flat.a.t === 1796000000 && !/[<>]/.test(flat.label) && flat.label.length <= 60 && /^[a-zA-Z0-9_-]+$/.test(flat.id) && !("extra" in flat) && !("b" in flat), "each line is cleaned: known kind, numbers as numbers, a plain name, a safe id");
  ok(st.plan.ETH.bottom === 1500 && st.plan.ETH.top === "" && st.plan.ETH.first === 100 && st.plan.ETH.buys === 4 && !("evil" in st.plan.ETH) && st.plan.BTC.first === 2.5 && st.ui.coin === "BTC" && st.ui.tf === "15m", "settings are clamped; a typed level is kept, an empty one stays empty");

  const logs = async () => ((await (await call("GET", "log", { cookie: ADMIN })).json()) as any).log as any[];
  ok((await logs()).length === 1 && (await logs())[0].lines.ETH.length === 2, "the first save writes a dated copy");
  const s2 = await (await call("POST", "state", { cookie: ADMIN, headers: SAVE, body: { lines: { ETH: [line(1610)] } } })).json() as any;
  ok(s2.logged === false && (await logs()).length === 1, "a change a moment later is saved without another dated copy (one every ten minutes)");
  await new Promise((r) => setTimeout(r, 1100)); // dated copies are keyed by the second
  const s3 = await (await call("POST", "state", { cookie: ADMIN, headers: SAVE, body: { lines: { ETH: [line(1610)] } }, query: "?log=1" })).json() as any;
  ok(s3.logged === true && (await logs()).length === 2 && (await logs())[1].lines.ETH[0].a.p === 1610, "leaving the page (log=1) writes the dated copy of what changed");
  const s4 = await (await call("POST", "state", { cookie: ADMIN, headers: SAVE, body: { lines: { ETH: [line(1610)] } }, query: "?log=1" })).json() as any;
  ok(s4.logged === false && (await logs()).length === 2, "leaving with nothing changed writes no copy");
  ok((await call("GET", "log")).status === 403 && (await call("GET", "nothing", { cookie: ADMIN })).status === 404, "the dated copies are admin-only too; unknown requests are Not found");
}

// ---- no storage yet: the page still works, in the browser
{
  const env = { ...baseEnv };
  const g = await (await call("GET", "state", { cookie: ADMIN, env })).json() as any;
  ok(g.state === null && g.storage === false && (await call("POST", "state", { cookie: ADMIN, headers: SAVE, body: {}, env })).status === 503, "without the DESK namespace: loads empty and says so; saving answers 503");
}

// ---- candles through the site
{
  const asked: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => { const u = String(input instanceof Request ? input.url : input); asked.push(u); if (!u.startsWith("https://api.exchange.coinbase.com/")) throw new Error("no network in tests: " + u); return new Response(JSON.stringify([[1796000000, 1, 2, 1.5, 1.8, 10]]), { headers: { "content-type": "application/json" } }); }) as typeof fetch;
  const q = (product: string, g: number, start: number, end: number) => call("GET", "candles", { cookie: ADMIN, query: `?product=${product}&granularity=${g}&start=${start}&end=${end}` });
  ok((await q("DOGE-USD", 900, 1796000000, 1796090000)).status === 400 && (await q("ETH-USD", 60, 1796000000, 1796003600)).status === 400 && (await q("ETH-USD", 900, 1796000000, 1796000000 + 900 * 301)).status === 400 && asked.length === 0, "candles: only ETH and BTC, only the four sizes, at most 300 at a time; nothing else is fetched");
  const r = await q("ETH-USD", 900, 1796000000, 1796090000);
  ok(r.status === 200 && ((await r.json()) as any[])[0][4] === 1.8 && asked.length === 1 && asked[0].includes("/products/ETH-USD/candles?granularity=900"), "candles: asks Coinbase's public feed and passes the rows on");
  ok((await call("GET", "candles", { query: "?product=ETH-USD&granularity=900&start=1&end=2" })).status === 403 && asked.length === 1, "candles: admin-only like the rest");
}

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
