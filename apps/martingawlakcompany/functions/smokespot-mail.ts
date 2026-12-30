import { getSessionUser } from "@mgc/sso";
import { isDeskAdmin } from "./desk-lib";
import type { Env } from "./env";

/**
 * /smokespot-mail: the inbox for smokespot@martingawlakcompany.com, for the same admins as the Range Desk
 * (DESK_ADMINS). apps/smokespot-mail saves the mail; tables in migrations/smokespot-mail.sql.
 *   GET  the list (?before=<id> for older)   ?id=<id> one message   ?file=<id> an attachment
 *   POST id + do=delete|unread
 */
interface Mail { id: number; received_at: string; from_name: string; from_address: string; to_address: string; subject: string; text: string; html: string; is_read: number; copy_error: string | null }
interface File { id: number; name: string; size: number; kept: number }

const PAGE = 50;
const PRIVATE = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const user = await getSessionUser(request, env);
  if (!user) return new Response(null, { status: 302, headers: { ...PRIVATE, location: `/auth/login?returnTo=${encodeURIComponent("/smokespot-mail")}` } });
  if (!isDeskAdmin(user, env)) return new Response("Not found", { status: 404, headers: PRIVATE });
  const db = env.LOUNGE;
  if (!db) return new Response("The inbox is not set up yet.", { status: 503, headers: PRIVATE });

  if (request.method === "POST") {
    if (request.headers.get("origin") !== url.origin) return new Response("Not allowed.", { status: 403, headers: PRIVATE });
    const form = await request.formData(), id = Number(form.get("id"));
    if (Number.isInteger(id) && form.get("do") === "delete") {
      await db.batch([db.prepare("DELETE FROM mail_file WHERE mail_id = ?1").bind(id), db.prepare("DELETE FROM mail WHERE id = ?1").bind(id)]);
    } else if (Number.isInteger(id) && form.get("do") === "unread") {
      await db.prepare("UPDATE mail SET is_read = 0 WHERE id = ?1").bind(id).run();
    }
    return new Response(null, { status: 303, headers: { ...PRIVATE, location: "/smokespot-mail" } });
  }
  if (request.method !== "GET") return new Response("Not allowed.", { status: 405, headers: PRIVATE });

  if (url.searchParams.has("file")) {
    const f = await db.prepare("SELECT name, data FROM mail_file WHERE id = ?1 AND data IS NOT NULL").bind(Number(url.searchParams.get("file"))).first<{ name: string; data: number[] }>();
    if (!f) return new Response("Not found", { status: 404, headers: PRIVATE });
    // Always a download, never opened as a page on this site.
    return new Response(new Uint8Array(f.data), { headers: { ...PRIVATE, "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}` } });
  }

  if (url.searchParams.has("id")) {
    const m = await db.prepare("SELECT * FROM mail WHERE id = ?1").bind(Number(url.searchParams.get("id"))).first<Mail>();
    if (!m) return page("Not found", `<p><a class="b" href="/smokespot-mail">Back to inbox</a></p><p>That message is gone.</p>`, 404);
    if (!m.is_read) await db.prepare("UPDATE mail SET is_read = 1 WHERE id = ?1").bind(m.id).run();
    const { results: files } = await db.prepare("SELECT id, name, size, data IS NOT NULL AS kept FROM mail_file WHERE mail_id = ?1 ORDER BY id").bind(m.id).all<File>();
    // The sender's HTML runs no scripts: the frame's sandbox and this page's content policy both forbid them.
    const body = m.html
      ? `<iframe title="Message" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcdoc="${esc(`<base target="_blank"><meta name="viewport" content="width=device-width"><style>body{margin:12px;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>${m.html}`)}"></iframe>`
      : `<pre>${esc(m.text || "(No text in this message.)").replace(/https?:\/\/[^\s<>&]+(?:&#38;[^\s<>&]+)*/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`)}</pre>`;
    return page(m.subject || "(No subject)", `<p><a class="b" href="/smokespot-mail">Back to inbox</a></p>
<h1>${esc(m.subject || "(No subject)")}</h1>
<p class="who">${m.from_name ? `<b>${esc(m.from_name)}</b><br>` : ""}${esc(m.from_address)}<br><small>To ${esc(m.to_address)}, ${esc(when(m.received_at))}</small></p>
${m.copy_error ? `<p class="warn">Gmail did not accept a copy of this message: ${esc(m.copy_error)}</p>` : ""}
${files.length ? `<ul class="files">${files.map((f) => `<li>${f.kept ? `<a href="?file=${f.id}">${esc(f.name)}</a>` : `${esc(f.name)}: too big to keep here, see the Gmail copy`} <small>${size(f.size)}</small></li>`).join("")}</ul>` : ""}
${body}
<form method="post"><input type="hidden" name="id" value="${m.id}"><button name="do" value="unread">Mark unread</button> <button name="do" value="delete" data-sure>Delete</button></form>`);
  }

  const before = Number(url.searchParams.get("before")) || Number.MAX_SAFE_INTEGER;
  const { results } = await db.prepare("SELECT id, received_at, from_name, from_address, subject, substr(text, 1, 160) AS text, is_read, copy_error FROM mail WHERE id < ?1 ORDER BY id DESC LIMIT ?2").bind(before, PAGE + 1).all<Mail>();
  const unread = (await db.prepare("SELECT count(*) AS n FROM mail WHERE is_read = 0").first<{ n: number }>())!.n;
  const rows = results.slice(0, PAGE).map((m) => `<li class="${m.is_read ? "" : "new"}"><a href="?id=${m.id}"><span class="top"><b>${m.is_read ? "" : `<i>New</i> `}${esc(m.from_name || m.from_address)}</b><small>${esc(when(m.received_at))}</small></span><span>${esc(m.subject || "(No subject)")}</span><small class="cut">${esc(m.text.replace(/\s+/g, " "))}</small></a></li>`).join("\n");
  return page("Inbox", `<h1>Inbox</h1><p class="who">smokespot@martingawlakcompany.com, ${unread} unread. New mail shows up by itself.</p>
<p><a class="b" href="/smokespot-mail">Refresh</a></p>
${rows ? `<ul class="list">${rows}</ul>` : "<p>No mail yet.</p>"}
${results.length > PAGE ? `<p><a class="b" href="?before=${results[PAGE - 1].id}">Older mail</a></p>` : ""}`, 200, !url.searchParams.has("before"));
};

function page(title: string, body: string, status = 200, refresh = false): Response {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${refresh ? '<meta http-equiv="refresh" content="20">' : ""}<title>${esc(title)}</title>
<style>*{box-sizing:border-box}body{margin:0 auto;max-width:50rem;padding:1.5rem 1.25rem 4rem;background:#17100b;color:#f1e7d4;font:1.0625rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}h1{font-size:1.5rem;line-height:1.25;margin:.5rem 0}a{color:#d9b26a}small,.who{color:#c4b196}.who b{color:#f1e7d4}
.list{list-style:none;padding:0;margin:1rem 0}.list li{border-top:1px solid #4a3828}.list a{display:block;padding:.85rem 0;color:inherit;text-decoration:none}.list span{display:block}.list b{font-weight:400}.list .new b,.list .new span{font-weight:700}.list i{font-style:normal;font-size:.8rem;background:#d9b26a;color:#17100b;padding:.1rem .4rem}.top{display:flex!important;justify-content:space-between;gap:1rem}.top small{white-space:nowrap;font-weight:400}.cut{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.warn{border:1px solid #d9b26a;padding:.75rem 1rem}.files{padding-left:1.2rem}iframe{width:100%;height:70vh;border:0;background:#fff}pre{white-space:pre-wrap;font:inherit;border-top:1px solid #4a3828;padding-top:1rem}form{margin-top:1rem}
button,.b{display:inline-block;min-height:2.75rem;padding:.6rem 1rem;border:1px solid #d9b26a;background:none;color:#f1e7d4;font:inherit;text-decoration:none;cursor:pointer}</style>
${body}
<script nonce="${nonce}">var f=document.querySelector('iframe');if(f){var fit=function(){try{f.style.height=Math.max(200,f.contentDocument.documentElement.scrollHeight+20)+'px'}catch(e){}};f.addEventListener('load',fit);fit()}
var d=document.querySelector('[data-sure]');if(d)d.addEventListener('click',function(e){if(!confirm('Delete this message?'))e.preventDefault()})</script></html>`, {
    status,
    headers: { ...PRIVATE, "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; style-src 'unsafe-inline' https:; img-src https: data:; font-src https: data:; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` },
  });
}
