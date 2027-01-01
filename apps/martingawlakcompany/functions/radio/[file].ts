import type { Env } from "../env";

/** GET /radio/<id>.mp3: one song or ad from storage, in parts when asked (iPhones only play audio served in parts). */
export const onRequest: PagesFunction<Env, "file"> = async ({ request, env, params }) => {
  const name = String(params.file);
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed.", { status: 405 });
  if (!/^[a-z0-9]{6,40}\.mp3$/.test(name) || !env.RADIO) return new Response("Not found", { status: 404 });
  const key = `audio/${name}`, head = await env.RADIO.head(key);
  if (!head) return new Response("Not found", { status: 404 });
  const size = head.size, headers = new Headers({
    "content-type": "audio/mpeg", "accept-ranges": "bytes", etag: head.httpEtag,
    "cache-control": "public, max-age=31536000, immutable", "x-robots-tag": "noindex",
  });
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  let from = 0, to = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(to, Number(m[2])); }
    else from = Math.max(0, size - Number(m[2]));
    if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    headers.set("content-range", `bytes ${from}-${to}/${size}`);
  }
  headers.set("content-length", String(to - from + 1));
  const status = headers.has("content-range") ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const body = await env.RADIO.get(key, { range: { offset: from, length: to - from + 1 } });
  return body ? new Response(body.body, { status, headers }) : new Response("Not found", { status: 404 });
};
