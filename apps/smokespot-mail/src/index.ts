import PostalMime from "postal-mime";

interface Env { DB: D1Database; FORWARD_TO: string }

const MAX_BODY = 300_000; // characters kept of each body; a D1 row holds 2 MB
const MAX_FILE = 1_500_000; // bytes; bigger files are named here and are whole in the forwarded copy
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

export default {
  async email(message, env) {
    const raw = await new Response(message.raw).arrayBuffer();
    // Saved first, so a message is kept even when Gmail turns the copy away.
    let id = 0, saveError: unknown;
    try { id = await save(raw, message, env); } catch (e) { saveError = e; console.error("not saved", e); }
    try {
      await message.forward(env.FORWARD_TO);
    } catch (e) {
      console.error("copy not sent", e);
      if (saveError) throw saveError; // neither worked: the sender's server is told and tries again
      await env.DB.prepare("UPDATE mail SET copy_error = ?2 WHERE id = ?1").bind(id, reason(e)).run();
    }
  },
} satisfies ExportedHandler<Env>;

async function save(raw: ArrayBuffer, message: ForwardableEmailMessage, env: Env): Promise<number> {
  const mail = await PostalMime.parse(raw).catch((e) => { console.error("unreadable", e); return null; });
  const files = (mail?.attachments ?? []).map((a) => ({
    name: (a.filename || "attachment").slice(0, 200),
    bytes: typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content),
  }));
  const row = await env.DB.prepare(
    "INSERT INTO mail (received_at, from_name, from_address, to_address, subject, text, html) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id",
  ).bind(
    new Date().toISOString(),
    (mail?.from?.name ?? "").slice(0, 200),
    (mail?.from?.address || message.from).slice(0, 320),
    message.to.slice(0, 320),
    (mail?.subject ?? "").slice(0, 500),
    (mail ? mail.text ?? "" : new TextDecoder().decode(raw)).slice(0, MAX_BODY),
    (mail?.html ?? "").slice(0, MAX_BODY),
  ).first<{ id: number }>();
  for (const f of files) {
    await env.DB.prepare("INSERT INTO mail_file (mail_id, name, size, data) VALUES (?1, ?2, ?3, ?4)")
      .bind(row!.id, f.name, f.bytes.length, f.bytes.length <= MAX_FILE ? f.bytes : null).run()
      .catch((e) => console.error("file not saved", f.name, e));
  }
  return row!.id;
}
