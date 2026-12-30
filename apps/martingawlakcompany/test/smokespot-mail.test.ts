/**
 * The smokespot@ inbox end to end: mail in (apps/smokespot-mail), then the page (functions/smokespot-mail.ts), on a
 * real local D1. No network.
 *
 * Run (from this folder): npx tsx test/smokespot-mail.test.ts
 */
import { readFileSync } from "node:fs";
import { SignJWT } from "jose";
import { getPlatformProxy } from "wrangler";
import receiver from "../../smokespot-mail/src/index";
import { onRequest } from "../functions/smokespot-mail";

let failed = 0;
const ok = (cond: unknown, what: string) => { if (cond) console.log("✓ " + what); else { failed++; console.log("✗ " + what); } };
const local = await getPlatformProxy({ configPath: new URL("../../smokespot-mail/wrangler.toml", import.meta.url).pathname, persist: false, remoteBindings: false });
const DB = local.env.DB as any;
const sql = readFileSync(new URL("../migrations/smokespot-mail.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
for (const s of sql.split(";").map((x) => x.trim()).filter(Boolean)) await DB.prepare(s).run();

const TO = "smokespot@martingawlakcompany.com";
let copies: string[] = [];
const deliver = (raw: string, o: { gmail?: string; db?: any } = {}) =>
  (receiver as any).email({ from: "bounce@mail.example.com", to: TO, raw: new Response(raw).body, forward: async (a: string) => { if (o.gmail) throw new Error(o.gmail); copies.push(a); } }, { DB: o.db ?? DB, FORWARD_TO: "me@example.com" });
const eml = (h: string, body: string) => `${h}\r\nTo: ${TO}\r\nMIME-Version: 1.0\r\n${body}`.replace(/\r?\n/g, "\r\n");
const html = (subject: string, b: string) => eml(`From: Instagram <security@mail.instagram.com>\nSubject: ${subject}`, `Content-Type: text/html; charset=utf-8\n\n${b}`);

await deliver(html("Reset your password", `<p>Hi</p><a href="https://www.instagram.com/reset?a=1&amp;b=2">Reset password</a><script>top.x=1</script>`));
await deliver(eml("From: =?UTF-8?Q?Jos=C3=A9?= <jose@example.com>\nSubject: Invoice", `Content-Type: multipart/mixed; boundary=b\n\n--b\nContent-Type: text/plain\n\nSee https://example.com/x?a=1&b=2 <script>\n--b\nContent-Type: application/pdf; name="in voice.pdf"\nContent-Disposition: attachment; filename="in voice.pdf"\nContent-Transfer-Encoding: base64\n\nJVBERi0=\n--b--\n`));
ok(copies.join() === "me@example.com,me@example.com", "both messages are also copied to Gmail");
await deliver(html("Held back", "<p>hello</p>"), { gmail: "550 rejected" });
const held = await DB.prepare("SELECT * FROM mail WHERE subject = 'Held back'").first();
ok(held?.copy_error === "550 rejected", "Gmail refuses the copy: the message is still kept, with the reason");
const broken = { prepare() { throw new Error("db down"); } };
copies = []; await deliver(html("x", "y"), { db: broken }); ok(copies.length === 1, "the inbox is down: the Gmail copy still goes");
ok(await deliver(html("x", "y"), { db: broken, gmail: "no" }).then(() => false, () => true), "both fail: the sender is told, so it tries again");
await deliver("not really an email"); ok((await DB.prepare("SELECT count(*) n FROM mail").first()).n === 4, "a malformed message is kept too");
await deliver(html("Huge", "é".repeat(900_000))); ok((await DB.prepare("SELECT count(*) n FROM mail WHERE subject = 'Huge'").first()).n === 1, "a very long message is kept");

const SECRET = "test-session-secret-test-session-secret";
const cookie = async (email: string) => "__Host-mgc_session=" + await new SignJWT({ user: { id: email, email } }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(SECRET));
const ADMIN = await cookie("hello@martingawlakcompany.com"), MEMBER = await cookie("ann@example.com");
const O = "https://martingawlakcompany.com";
const go = (q: string, c?: string, init: RequestInit = {}) => (onRequest as any)({ request: new Request(O + "/smokespot-mail" + q, { ...init, headers: { ...(c ? { cookie: c } : {}), ...(init.headers as object) } }), env: { SESSION_SECRET: SECRET, SSO_ISSUER: "", SSO_CLIENT_ID: "", SSO_CLIENT_SECRET: "", DESK_ADMINS: "hello@martingawlakcompany.com", LOUNGE: DB } }) as Promise<Response>;

ok((await go("")).status === 302, "not signed in: sent to sign in");
for (const q of ["", "?id=1", "?file=1"]) ok((await go(q, MEMBER)).status === 404, `another member: Not found ${q}`);
const list = await (await go("", ADMIN)).text();
ok(list.includes("Reset your password") && list.includes("José") && list.includes("5 unread"), "the list shows every message and the unread count");
const one = await go("?id=1", ADMIN), body = await one.text();
ok(body.includes("security@mail.instagram.com") && body.includes("instagram.com/reset") && /sandbox="(?!.*allow-scripts)/.test(body), "a reset email opens, in a frame that can't run scripts");
ok(!body.includes("<script>top.x"), "the sender's code never reaches the page itself");
ok((await (await go("", ADMIN)).text()).includes("4 unread"), "opening it marks it read");
const two = await (await go("?id=2", ADMIN)).text();
ok(two.includes('href="https://example.com/x?a=1&#38;b=2"') && !two.includes("<script>\n") && two.includes("in voice.pdf"), "a plain message: links work, tags are shown as text, the file is listed");
const f = await go("?file=1", ADMIN);
ok((await f.text()) === "%PDF-" && f.headers.get("content-disposition")!.startsWith("attachment"), "the file downloads whole");
const post = (o: string) => go("", ADMIN, { method: "POST", headers: { origin: o }, body: new URLSearchParams({ id: "2", do: "delete" }) });
ok((await post("https://evil.example")).status === 403, "delete from another site is refused");
await post(O); ok((await go("?id=2", ADMIN)).status === 404 && (await go("?file=1", ADMIN)).status === 404, "delete removes the message and its file");
if (process.argv[2]) (await import("node:fs")).writeFileSync(process.argv[2], body), (await import("node:fs")).writeFileSync(process.argv[2] + ".list.html", list);
await local.dispose();
if (failed) process.exit(1);
