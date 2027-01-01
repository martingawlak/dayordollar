/**
 * The radio player, the same on every site that has this line:
 *   <script src="https://radio.martingawlakcompany.com/radio.js" async></script>
 * The same song at the same moment for everyone (programme.ts). It starts by itself where the browser
 * allows that, otherwise with the first tap, click or key. Everything comes from the radio's own storage,
 * so listeners elsewhere don't use up our sites' daily requests. Published by scripts/radio/publish.sh.
 * A site can move it: #mgc-radio { left: auto; right: 12px; bottom: 80px; z-index: 40; }
 */
import { CROSSFADE, onNow, type Item, type Library } from "./programme";

const HOME = "https://radio.martingawlakcompany.com";
const CODE = `<script src="${HOME}/radio.js" async></script>`;

function radio() {
if (document.getElementById("mgc-radio")) return;
const host = document.createElement("div");
host.id = "mgc-radio";
const root = host.attachShadow({ mode: "open" });
root.innerHTML = `<style>
:host { position: fixed; left: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); z-index: 9990; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.radio { width: max-content; max-width: min(350px, calc(100vw - 24px)); padding: 6px; border-radius: 28px; background: #111; color: #fff; box-shadow: 0 4px 16px rgb(0 0 0 / .25); font: 14px/1.25 system-ui, -apple-system, "Segoe UI", sans-serif; text-align: left; letter-spacing: normal; }
.row { display: flex; align-items: center; gap: 10px; }
button { font: inherit; cursor: pointer; margin: 0; }
button:focus-visible, input:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.play { flex: none; display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; background: #fff; color: #111; }
svg { fill: currentColor; }
.ii, [data-on] .go { display: none; }
[data-on] .ii { display: block; }
p { flex: 1; margin: 0; min-width: 0; }
small { display: block; font-size: 12px; color: #bbb; }
.song { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.get { flex: none; min-height: 44px; padding: 0 14px; border: 1px solid #777; border-radius: 22px; background: none; color: #fff; font-size: 13px; }
.more { padding: 10px 8px 8px; }
input { display: block; width: 100%; height: 40px; padding: 0 10px; border: 1px solid #777; border-radius: 8px; background: #fff; color: #111; font: 16px ui-monospace, Menlo, Consolas, monospace; }
output { display: block; margin-top: 8px; font-size: 13px; }
@media print { :host { display: none; } }
</style>
<div class="radio" hidden>
<div class="row">
<button type="button" class="play" aria-label="Play the radio"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path class="go" d="M8 5v14l11-7z"/><path class="ii" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
<p><small>On the air</small><span class="song"></span></p>
<button type="button" class="get" aria-expanded="false" title="Put this radio on your own site">Get code</button>
</div>
<div class="more" hidden><input readonly aria-label="Code for your site"><output></output></div>
</div>`;
document.body.append(host);
const box = root.querySelector<HTMLElement>(".radio")!, button = root.querySelector<HTMLButtonElement>(".play")!, label = root.querySelector(".song")!;
// Two decks, so the next song comes in under the end of the last one, and one player for the ads.
// The fades are in the files: iPhones don't let a page change the volume.
const decks = [new Audio(), new Audio()] as const, ads = new Audio(), players = [...decks, ads];
players.forEach((p) => (p.preload = "auto"));
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const OFF = "mgc-radio-off";
const remembered = () => { try { return localStorage.getItem(OFF) === "1"; } catch { return false; } };
const remember = (off: boolean) => { try { off ? localStorage.setItem(OFF, "1") : localStorage.removeItem(OFF); } catch {} };
const other = "BroadcastChannel" in window ? new BroadcastChannel("mgc-radio") : null;

let items: Item[] = [], ahead = 0, want = false, turn = 0, misses = 0, loading = false;
let deck = 0, current: Item | undefined, next: Item | undefined;
const now = () => Date.now() + ahead;
const file = (id: string) => `${HOME}/audio/${id}.mp3`;
const isSong = (p: HTMLAudioElement) => p.src.startsWith(HOME);

async function load() {
  // The day's programme is worked out here from the song list; the server only says what time it is.
  const sent = Date.now(), r = await fetch(HOME + "/library.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("radio " + r.status);
  const date = Date.parse(r.headers.get("date") ?? "");
  ahead = date ? date + 500 - (sent + Date.now()) / 2 : 0;
  items = onNow((await r.json()) as Library, now());
  box.hidden = !items.length;
  if (!current) show(playing());
}
const lastsUntil = (ms: number) => items.length > 0 && items[items.length - 1]!.start > ms;
/** During a change two songs are on: the newer one counts. */
const playing = () => items.filter((i) => i.start <= now() && now() < i.start + i.secs * 1000).pop() ?? items.find((i) => i.start > now());

function show(i?: Item) {
  if (!i) return;
  label.textContent = i.artist ? `${i.title}, ${i.artist}` : i.title;
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: i.title, artist: i.artist, album: "Martin Gawlak Company radio" });
}
function paint() {
  box.toggleAttribute("data-on", want);
  host.toggleAttribute("data-on", want);
  button.setAttribute("aria-label", want ? "Pause the radio" : "Play the radio");
}

/** Joins the station live, in the middle of whatever is playing. */
async function tune(): Promise<void> {
  const mine = ++turn;
  if (!lastsUntil(now() + 60e3)) await load().catch(() => {});
  if (mine !== turn || !want) return;
  const i = playing();
  if (!i) { setTimeout(() => mine === turn && want && tune().catch(() => {}), 15e3); return; }
  decks[1 - deck]!.pause();
  ads.pause();
  current = i;
  next = undefined;
  const d = decks[deck]!;
  d.src = file(i.id);
  d.addEventListener("loadedmetadata", () => { const at = (now() - i.start) / 1000; if (at > 2 && at < i.secs - 1) d.currentTime = at; }, { once: true });
  show(i);
  await d.play();
}

/** The change: the next song fades in while this one fades out, with the ad on top. */
function change() {
  const i = next, d = decks[1 - deck]!;
  if (!i || Math.abs(now() - i.start) > 30e3) { tune().catch(() => {}); return; }
  const mine = ++turn;
  deck = 1 - deck;
  current = i;
  next = undefined;
  show(i);
  d.play().catch(() => { if (mine === turn && want) setTimeout(() => mine === turn && want && tune().catch(() => {}), 1000); });
  if (i.ad) { ads.src = file(i.ad); ads.play().catch(() => {}); }
}

decks.forEach((d, n) => {
  d.addEventListener("timeupdate", () => {
    if (!want || n !== deck || !current || !isSong(d)) return;
    const left = current.secs - d.currentTime;
    if (left < 90 && !next) {
      next = items.find((x) => x.start > current!.start);
      if (next) decks[1 - n]!.src = file(next.id);
      else if (!loading) { loading = true; load().catch(() => {}).finally(() => setTimeout(() => (loading = false), 5000)); }
    }
    if (left <= CROSSFADE && d.currentTime > CROSSFADE) change();
    misses = 0;
  });
  // Reached only if the change didn't happen on time (a phone asleep): go on from here.
  d.addEventListener("ended", () => { if (want && n === deck && isSong(d)) change(); });
  d.addEventListener("error", () => { if (want && n === deck && isSong(d) && ++misses < 6) { const m = turn; setTimeout(() => m === turn && want && tune().catch(() => {}), 3000 * misses); } });
  // A phone call or the headset button: show it as paused, and come back live.
  d.addEventListener("pause", () => { const m = turn; if (want && n === deck && isSong(d)) setTimeout(() => { if (want && m === turn && n === deck && d.paused && !d.ended && !d.error) stop(false); }, 400); });
});

function start(asked: boolean) {
  if (want) return;
  want = true;
  if (asked) remember(false);
  // Inside the tap itself: once each player has played, the browser lets it go on by itself.
  if (navigator.userActivation?.isActive !== false) players.forEach((p) => { p.src = SILENCE; p.play().catch(() => {}); });
  tune().then(() => { if (want) { stopWaiting(); other?.postMessage("playing"); } })
    .catch((e) => { if (e?.name === "NotAllowedError") { want = false; paint(); } });
  paint();
}
function stop(asked: boolean) {
  want = false; turn++; current = next = undefined;
  players.forEach((p) => p.pause());
  if (asked) { remember(true); stopWaiting(); }
  paint();
}

// The first tap, click or key anywhere. Scrolling is tried too; few browsers accept it.
const GESTURES = ["pointerup", "touchend", "click", "keydown", "scroll"] as const;
const first = (e: Event) => {
  if (e.target === host) return; // the button answers for itself
  if (e instanceof KeyboardEvent && (e.key === "Escape" || e.key === "Tab" || e.ctrlKey || e.metaKey || e.altKey)) return;
  if (items.length) start(false);
};
const stopWaiting = () => GESTURES.forEach((g) => removeEventListener(g, first, true));

// The same station on anyone's site: one line of HTML, copied with one tap.
const field = root.querySelector("input")!, get = root.querySelector<HTMLButtonElement>(".get")!, more = root.querySelector<HTMLElement>(".more")!, said = root.querySelector("output")!;
field.value = CODE;
get.addEventListener("click", async () => {
  more.hidden = !more.hidden;
  get.setAttribute("aria-expanded", String(!more.hidden));
  if (more.hidden) return;
  field.focus({ preventScroll: true });
  field.select();
  const done = await navigator.clipboard?.writeText(CODE).then(() => true, () => false) || document.execCommand("copy");
  said.textContent = (done ? "Copied." : "Copy this line.") + " Paste it into your site's HTML, just before </body>.";
});

button.addEventListener("click", () => (want ? stop(true) : start(true)));
if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", () => start(true));
  navigator.mediaSession.setActionHandler("pause", () => stop(true));
}
// One sound at a time: another tab's radio, a video on the page, or a YouTube player being clicked.
other?.addEventListener("message", () => want && stop(false));
document.addEventListener("play", (e) => { if (!(e.target as HTMLMediaElement).muted) stop(false); }, true);
addEventListener("blur", () => setTimeout(() => {
  const f = document.activeElement;
  if (want && f instanceof HTMLIFrameElement && /youtube|vimeo|facebook|spotify/.test(f.src)) stop(false);
}));

load().then(() => {
  if (!items.length || remembered()) return;
  GESTURES.forEach((g) => addEventListener(g, first, { capture: true, passive: true }));
  start(false);
}).catch(() => {});
}

if (document.body) radio(); else addEventListener("DOMContentLoaded", radio);
