/**
 * The radio station's programme: what is on the air at any moment, the same for every listener.
 * Nothing is stored or scheduled: the day is worked out from the date, the hour and the song list.
 *
 *  - Random through every song, and a song rests until at least half of the others have played.
 *  - 24 hourly programmes, 00 to 23, Fort Pierce time. A song with an hour plays only in that hour,
 *    and an hour with an hour's worth of its own songs plays nothing else. Until songs are given
 *    hours, every hour plays everything.
 *  - Songs overlap by 5 seconds (the fades are in the files: scripts/radio/sync.py), with a
 *    5-second ad on top of each change, taking turns. With no ads yet it is a plain crossfade.
 */
export interface Song { id: string; title: string; artist: string; album?: string; secs: number; /** 0-23: only in this hour. */ hour?: number }
export interface Ad { id: string; title: string; secs: number }
export interface Library { songs: Song[]; ads: Ad[] }
/** `ad`: plays at the moment this song starts, over the end of the song before it. */
export interface Item { id: string; title: string; artist: string; start: number; secs: number; ad?: string }

export const CROSSFADE = 5;
const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const wall = (ms: number) => Object.fromEntries(clock.formatToParts(ms).map((p) => [p.type, p.value])) as Record<string, string>;
export const hourAt = (ms: number) => Number(wall(ms).hour);

/** Midnight in Fort Pierce before this moment, right on the two clock-change days too. */
export function midnight(ms: number): number {
  const sinceMidnight = (t: number) => { const w = wall(t); return (Number(w.hour) * 3600 + Number(w.minute) * 60 + Number(w.second)) * 1000; };
  const whole = Math.floor(ms / 1000) * 1000;
  const guess = whole - sinceMidnight(whole), off = sinceMidnight(guess);
  return off === 0 ? guess : off > 12 * 3600e3 ? guess + (24 * 3600e3 - off) : guess - off;
}

function random(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The programme from midnight up to `until`. */
export function programme(lib: Library, at: number, until: number): Item[] {
  const all = lib.songs.filter((s) => s.secs >= 4 * CROSSFADE);
  if (!all.length) return [];
  const general = all.filter((s) => s.hour === undefined), day = midnight(at), w = wall(day);
  const rnd = random(`${w.year}-${w.month}-${w.day}`);
  // One line of songs per hour: taken from the front half, put back at the end.
  const lines = new Map<number, Song[]>(), last = new Map<string, number>();
  const line = (hour: number) => {
    let l = lines.get(hour);
    if (!l) {
      const own = all.filter((s) => s.hour === hour);
      const from = own.reduce((n, s) => n + s.secs, 0) >= 3600 ? own : own.concat(general);
      l = from.length ? [...from] : [...all]; // only other hours have songs: better those than silence
      for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j]!, l[i]!]; }
      if (lines.size) l.sort((a, b) => (last.get(a.id) ?? 0) - (last.get(b.id) ?? 0));
      lines.set(hour, l);
    }
    return l;
  };
  const general24 = !all.some((s) => s.hour !== undefined), items: Item[] = [], end = (until - day) / 1000;
  let ad = Math.floor(day / 864e5), hour = -1, hourEnds = day;
  for (let t = 0; t < end; ) {
    const now = day + t * 1000;
    if (now >= hourEnds) { hour = general24 ? 0 : hourAt(now); hourEnds = (Math.floor(now / 3600e3) + 1) * 3600e3; }
    const l = line(hour), half = Math.max(1, Math.ceil(l.length / 2));
    const s = l.splice(Math.floor(rnd() * half), 1)[0]!;
    l.push(s);
    last.set(s.id, t + 1);
    items.push({ id: s.id, title: s.title, artist: s.artist, start: now, secs: s.secs, ...(lib.ads.length ? { ad: lib.ads[ad++ % lib.ads.length]!.id } : {}) });
    t += s.secs - CROSSFADE;
  }
  return items;
}

/** What is on now and for the next while. Midnight starts a new day, so the next day's start is joined on. */
export function onNow(lib: Library, now: number, ahead = 20 * 60e3): Item[] {
  const until = now + ahead, next = midnight(midnight(now) + 26 * 3600e3);
  const today = programme(lib, now, Math.min(until, next));
  const items = until > next ? today.concat(programme(lib, next, until)) : today;
  return items.filter((i) => i.start + i.secs * 1000 > now && i.start < until);
}
