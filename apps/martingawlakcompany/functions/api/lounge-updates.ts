import { CONSENT, readSignup } from "../lounge-lib";
import type { Env } from "../env";

/**
 * POST /api/lounge-updates  (first_name, last_name, email, phone, company[honeypot])
 * The page's script gets JSON back; without the script the form lands back on the page.
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  const answer = (status: number, error = "") =>
    wantsJson
      ? new Response(JSON.stringify(error ? { error } : { ok: true }), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })
      : new Response(null, { status: 303, headers: { location: `/fort-pierce-cigar-lounge/?updates=${error ? (status === 400 ? "check" : "error") : "ok"}#updates`, "cache-control": "no-store" } });

  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(request.url).origin) return answer(403, "Not allowed.");
  const form = await request.formData().catch(() => null);
  if (!form) return answer(400, "Could not read the form.");
  // Bots fill the hidden "company" field; pretend success.
  if (form.get("company")) return answer(200);

  const read = readSignup((k) => form.get(k));
  if ("error" in read) return answer(400, read.error);
  const { first, last, email, phone } = read.signup;
  try {
    if (!env.LOUNGE) throw new Error("no LOUNGE binding");
    // Signing up twice keeps one row, and a blank name never replaces a name.
    await env.LOUNGE.prepare(
      `INSERT INTO signups (first_name, last_name, email, phone, consent, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (email, phone) DO UPDATE SET
         first_name = CASE WHEN excluded.first_name = '' THEN first_name ELSE excluded.first_name END,
         last_name = CASE WHEN excluded.last_name = '' THEN last_name ELSE excluded.last_name END`,
    ).bind(first, last, email, phone, CONSENT, new Date().toISOString()).run();
  } catch (e) {
    console.error("lounge signup not saved", e instanceof Error ? e.message : e);
    return answer(500, "Sorry, that didn't save. Please try again or call 772-834-1114.");
  }
  return answer(200);
};
