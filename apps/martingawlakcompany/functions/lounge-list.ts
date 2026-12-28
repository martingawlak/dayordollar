import { getSessionUser } from "@mgc/sso";
import { isDeskAdmin } from "./desk-lib";
import { csvCell, showPhone } from "./lounge-lib";
import type { Env } from "./env";

/**
 * /lounge-list: the cigar lounge signups, for the same admins as the Range Desk (DESK_ADMINS).
 *   GET            the list      GET ?csv=1   a spreadsheet file      POST id   take someone off
 */
interface Row { id: number; first_name: string; last_name: string; email: string; phone: string; consent: string; created_at: string }

const PRIVATE = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const user = await getSessionUser(request, env);
  if (!user) return new Response(null, { status: 302, headers: { ...PRIVATE, location: `/auth/login?returnTo=${encodeURIComponent("/lounge-list")}` } });
  if (!isDeskAdmin(user, env)) return new Response("Not found", { status: 404, headers: PRIVATE });
  if (!env.LOUNGE) return new Response("The list is not set up yet.", { status: 503, headers: PRIVATE });

  if (request.method === "POST") {
    if (request.headers.get("origin") !== url.origin) return new Response("Not allowed.", { status: 403, headers: PRIVATE });
    const id = Number((await request.formData()).get("id"));
    if (Number.isInteger(id)) await env.LOUNGE.prepare("DELETE FROM signups WHERE id = ?1").bind(id).run();
    return new Response(null, { status: 303, headers: { ...PRIVATE, location: "/lounge-list" } });
  }
  if (request.method !== "GET") return new Response("Not allowed.", { status: 405, headers: PRIVATE });

  const { results } = await env.LOUNGE.prepare("SELECT * FROM signups ORDER BY id DESC").all<Row>();
  if (url.searchParams.has("csv")) {
    const lines = [["First name", "Last name", "Email", "Phone", "Signed up", "Form wording"], ...results.map((r) => [r.first_name, r.last_name, r.email, showPhone(r.phone), r.created_at, r.consent])];
    return new Response("\ufeff" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"), {
      headers: { ...PRIVATE, "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="cigar-lounge-signups.csv"' },
    });
  }
  const items = results.map((r) => {
    const name = `${r.first_name} ${r.last_name}`.trim();
    return `<li><div><b>${esc(name || "No name given")}</b>${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ""}${r.phone ? `<a href="tel:+1${esc(r.phone)}">${esc(showPhone(r.phone))}</a>` : ""}<small>${esc(day(r.created_at))}</small></div>
<form method="post" onsubmit="return confirm('Take this person off the list?')"><input type="hidden" name="id" value="${r.id}"><button aria-label="Remove ${esc(name || r.email || showPhone(r.phone))}">Remove</button></form></li>`;
  }).join("\n");
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cigar lounge signups</title>
<style>body{margin:0 auto;max-width:44rem;padding:2rem 1.25rem 4rem;background:#17100b;color:#f1e7d4;font:1.0625rem/1.5 system-ui,sans-serif}h1{font-size:1.6rem;margin:0 0 .25rem}p{color:#c4b196;margin:.25rem 0 1.25rem}a{color:#d9b26a}ul{list-style:none;padding:0;margin:1.5rem 0}li{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:.9rem 0;border-top:1px solid #4a3828}li div{min-width:0;overflow-wrap:anywhere}b,li a,small{display:block}li a{padding:.2rem 0}small{color:#c4b196}button,.b{display:inline-block;min-height:2.75rem;padding:.6rem 1rem;border:1px solid #d9b26a;background:none;color:#f1e7d4;font:inherit;text-decoration:none;cursor:pointer;box-sizing:border-box}</style>
<h1>Cigar lounge signups</h1><p>${results.length === 1 ? "1 person" : `${results.length} people`}. When someone texts STOP or asks to stop emails, remove them here.</p>
${results.length ? `<a class="b" href="?csv=1">Download spreadsheet</a><ul>${items}</ul>` : "<p>Nobody has signed up yet.</p>"}</html>`, { headers: { ...PRIVATE, "content-type": "text/html; charset=utf-8" } });
};
