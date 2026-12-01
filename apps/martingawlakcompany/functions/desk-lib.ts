/**
 * THE RANGE DESK (/desk/): Martin's private chart page. He draws range lines on live ETH and BTC candles,
 * the page reads the price levels from them, and he can type over any number. Admins only.
 *
 * Who is an admin: a signed-in member (the shared accounts service) whose proven email is listed in the
 * DESK_ADMINS variable (comma-separated). No variable, nobody: the desk is closed by default.
 *
 * Where it is kept: the DESK KV namespace. "state" is the current drawings and settings; "logm:<year-month>"
 * is that month's dated copies (at most one every ten minutes, and one when the page is left), so the practice
 * run on the page uses what was drawn at the time and never a later drawing. Without the DESK binding the page still works and keeps its lines in the browser.
 */
import { getSessionUser, type SessionUser } from "@mgc/sso";
import type { Env } from "./env";

export const json = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
  });

export function isDeskAdmin(user: SessionUser | null, env: Env): boolean {
  const email = user?.email?.trim().toLowerCase();
  if (!email) return false;
  return (env.DESK_ADMINS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).includes(email);
}

/** The signed-in admin, or null. Every /desk/ route asks this; the middleware asks first. */
export async function deskAdmin(request: Request, env: Env): Promise<SessionUser | null> {
  const user = await getSessionUser(request, env);
  return isDeskAdmin(user, env) ? user : null;
}

const COINS = ["ETH", "BTC"] as const;
const ROLES = ["support", "resistance", "break", "level", "note"];
const VIEWS = ["5m", "15m", "1h", "4h", "1d"];

export interface DeskPoint { t: number; p: number }
export interface DeskLine { id: string; label: string; role: string; flat: boolean; tf: string; a: DeskPoint; b?: DeskPoint }
export interface DeskPlan { bottom: number | ""; top: number | ""; brk: number | ""; first: number; total: number; buys: number; buyZone: number; sells: number; sellZone: number }
export interface DeskState {
  lines: Record<string, DeskLine[]>;
  plan: Record<string, DeskPlan>;
  ui: { coin: string; tf: string };
  saved: number;
  /** When a dated copy was last written, and whether anything changed since. */
  loggedAt?: number;
  unlogged?: boolean;
}

const num = (v: unknown, min: number, max: number, fallback: number): number => {
  const f = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(f) ? Math.max(min, Math.min(max, f)) : fallback;
};
/** A typed number that may be left empty ("" = work it out from the lines). */
const numOrEmpty = (v: unknown): number | "" => {
  const f = num(v, 0, 1e9, NaN);
  return Number.isFinite(f) ? f : "";
};
const text = (v: unknown, max: number): string => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
const point = (v: any): DeskPoint | null =>
  v && typeof v === "object" && Number.isFinite(num(v.p, 0, 1e9, NaN)) ? { t: Math.round(num(v.t, 0, 4e9, 0)), p: num(v.p, 0, 1e9, 0) } : null;

/** Whatever the browser sent, reduced to exactly the shape above. Nothing else is ever stored. */
export function cleanState(input: any, now: number): DeskState {
  const out: DeskState = { lines: {}, plan: {}, ui: { coin: "ETH", tf: "15m" }, saved: now };
  for (const coin of COINS) {
    const lines: DeskLine[] = [];
    const raw = Array.isArray(input?.lines?.[coin]) ? input.lines[coin].slice(0, 200) : [];
    for (const l of raw) {
      const a = point(l?.a);
      if (!a) continue;
      const flat = !!l.flat;
      const b = flat ? null : point(l.b);
      if (!flat && (!b || b.t === a.t)) continue;
      const id = text(l.id, 24).replace(/[^a-zA-Z0-9_-]/g, "") || "l" + crypto.randomUUID().slice(0, 8);
      const line: DeskLine = { id, label: text(l.label, 60), role: ROLES.includes(l.role) ? l.role : "level", flat, tf: VIEWS.includes(l.tf) ? l.tf : "", a };
      if (b) line.b = b;
      lines.push(line);
    }
    out.lines[coin] = lines;
    const p = input?.plan?.[coin] ?? {};
    out.plan[coin] = {
      bottom: numOrEmpty(p.bottom), top: numOrEmpty(p.top), brk: numOrEmpty(p.brk),
      first: num(p.first, 0.1, 100, 2.5), total: num(p.total, 0.1, 100, 100),
      buys: Math.round(num(p.buys, 1, 40, 6)), buyZone: num(p.buyZone, 1, 100, 33),
      sells: Math.round(num(p.sells, 1, 40, 4)), sellZone: num(p.sellZone, 1, 100, 33),
    };
  }
  if (input?.ui?.coin === "BTC") out.ui.coin = "BTC";
  if (VIEWS.includes(input?.ui?.tf)) out.ui.tf = input.ui.tf;
  return out;
}

export const drawingsOf = (s: Pick<DeskState, "lines" | "plan"> | null): string => (s ? JSON.stringify([s.lines, s.plan]) : "");
