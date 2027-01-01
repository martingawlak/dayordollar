import type { Env } from "../env";
import { onNow, type Library } from "../radio-lib";

/** GET /api/radio: the song on the air now, and what follows for the next 20 minutes (src/components/Radio.astro). */
let kept: { at: number; lib: Library } | undefined;

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const now = Date.now();
  if (!kept || now - kept.at > 60e3) {
    const file = await env.RADIO?.get("library.json");
    kept = { at: now, lib: file ? await file.json<Library>() : { songs: [], ads: [] } };
  }
  return Response.json({ now, items: onNow(kept.lib, now) }, { headers: { "cache-control": "no-store" } });
};
