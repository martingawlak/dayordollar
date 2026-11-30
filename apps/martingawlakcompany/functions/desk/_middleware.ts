import { getSessionUser } from "@mgc/sso";
import { isDeskAdmin, json } from "../desk-lib";
import type { Env } from "../env";

/**
 * The lock on /desk/ and everything under it, the page's own files included (functions/desk-lib.ts).
 * Not signed in: sent to sign in and brought straight back. Signed in but not an admin: "Not found",
 * the same answer a page that does not exist gives. Nothing under /desk/ is cached or indexed.
 */
export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const url = new URL(request.url);
  const user = await getSessionUser(request, env);
  if (!user) {
    if (url.pathname.startsWith("/desk/api/")) return json({ error: "Sign in first." }, 401);
    return new Response(null, { status: 302, headers: { location: `/auth/login?returnTo=${encodeURIComponent("/desk/")}`, "cache-control": "no-store" } });
  }
  if (!isDeskAdmin(user, env)) {
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });
  }
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set("cache-control", "no-store");
  out.headers.set("x-robots-tag", "noindex, nofollow");
  return out;
};
