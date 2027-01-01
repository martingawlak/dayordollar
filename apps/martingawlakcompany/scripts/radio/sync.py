#!/usr/bin/env python3
"""Puts songs and ads on the radio, from a folder on this computer or from the team's Google Drive folder.

  CLOUDFLARE_API_TOKEN=... python3 scripts/radio/sync.py --from DIR [--go]
      adds what is in DIR (Artist / Album / song, or ads / spot); nothing already on the radio is removed

The rest is about the Drive folder "Radio Program Song Files":

  CLOUDFLARE_API_TOKEN=... python3 scripts/radio/sync.py        look only: says what would change
  CLOUDFLARE_API_TOKEN=... python3 scripts/radio/sync.py --go   copies new songs, updates the list

The folder must be shared as "Anyone with the link: Viewer". In it:
  a folder 00 to 23 (at any depth)   its songs play only in that hour, Fort Pierce time
  a folder named ads                 the 5-second ads, played over each song change
  everything else                    Side / Artist / Album / song, played at any hour
A song taken out of the Drive folder leaves the radio; songs added with --from stay. Needs ffmpeg and ffprobe.
"""
import argparse, hashlib, html, json, os, re, subprocess, sys, tempfile, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

FOLDER = "1Pq8DEiC5kYhGx_omT8B9mQgdTcNT9OlS"
ACCOUNT, BUCKET = "923d5f4feee48b70c60bf0e1e8d5a378", "mgc-radio"
FADE = 5  # CROSSFADE in src/radio/programme.ts
AUDIO = (".mp3", ".wav", ".flac", ".m4a", ".aac", ".aif", ".aiff", ".ogg")
R2 = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/r2/buckets/{BUCKET}/objects/"


def listing(page):
    """(id, name, is_folder) for each entry of Drive's plain folder page."""
    out = []
    for part in page.split('class="flip-entry"')[1:]:
        link = re.search(r'href="https://(?:drive|docs)\.google\.com/([^"]+)"', part)
        name = re.search(r'class="flip-entry-title">(.*?)</div>', part, re.S)
        if not link or not name: continue
        folder = re.search(r"drive/(?:u/\d+/)?folders/([\w-]+)", link[1])
        file = re.search(r"/d/([\w-]+)", link[1])
        if folder or file: out.append(((folder or file)[1], html.unescape(name[1]).strip(), bool(folder)))
    return out


def walk(fid, path=()):
    url = f"https://drive.google.com/embeddedfolderview?id={fid}"
    try: page = urllib.request.urlopen(url, timeout=60).read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        sys.exit(f"Google says {e.code} for {'/'.join(path) or 'the folder'}: it is not shared as 'Anyone with the link'.")
    for i, name, is_folder in listing(page):
        if is_folder: yield from walk(i, path + (name,))
        elif name.lower().endswith(AUDIO): yield i, name, path


def describe(name, path):
    """Title, artist, album, hour and whether it is an ad, from the file's name and folders."""
    path = [p.strip() for p in path]
    hour = next((int(p) for p in path if re.fullmatch(r"[01]\d|2[0-3]", p)), None)
    ad = any(p.lower() == "ads" for p in path)
    rest = [p for p in path if not re.fullmatch(r"[01]\d|2[0-3]", p) and not re.match(r"side [ab]\b", p, re.I)]
    title = re.sub(r"^\d{1,2}\s*[.\-_)]\s*", "", name.rsplit(".", 1)[0]).strip()
    size = lambda s: re.sub(r"\s*\d+\s*(trk|trks|track|tracks|min|mins)\b", "", re.sub(r"\b\d+tr(ac)?ks?\b", "", s, flags=re.I), flags=re.I).strip(" -")
    artist, album = (rest + ["", ""])[:2]
    artist, album = size(artist), size(album)
    if not album and " - " in artist: artist, album = (x.strip() for x in artist.split(" - ", 1))
    if not artist and " - " in title: artist, title = (x.strip() for x in title.split(" - ", 1))
    return dict(title=title, artist=artist, album=album, hour=hour, ad=ad)


def cloud(method, key, data=None, kind="application/octet-stream", cache="public, max-age=31536000, immutable"):
    r = urllib.request.Request(R2 + key, data=data, method=method, headers={"Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"], "Content-Type": kind, "Cache-Control": cache})
    return urllib.request.urlopen(r, timeout=300).read()


def bring(fid, into, ad):
    """Downloads one file, makes an even-volume MP3, stores it. Returns its length."""
    if os.path.isfile(fid): raw, mp3 = None, os.path.join(into, key_of(fid) + ".mp3")
    else: raw, mp3 = os.path.join(into, fid), os.path.join(into, fid + ".mp3")
    try:
        if raw: fetch(fid, raw)
        secs = convert(raw or os.path.abspath(fid), mp3, ad)
        with open(mp3, "rb") as f: cloud("PUT", f"audio/{key_of(fid)}.mp3", f.read(), "audio/mpeg")
        return secs
    finally:
        for p in (raw, mp3):
            if p and os.path.exists(p): os.remove(p)


def fetch(fid, raw):
    with urllib.request.urlopen(f"https://drive.usercontent.google.com/download?id={fid}&export=download&confirm=t", timeout=300) as r, open(raw, "wb") as f:
        if "text/html" in r.headers.get("Content-Type", ""): raise RuntimeError("Google sent a page, not the file")
        while chunk := r.read(1 << 20): f.write(chunk)


def convert(raw, mp3, ad=False):
    """Even volume, no silence at either end, and for songs the 5-second fades in and out."""
    ff = lambda src, dst, af, *more: subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:a:0", "-map_metadata", "-1", "-af", af, "-ar", "44100", "-ac", "2", *more, dst], check=True)
    length = lambda f: float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))
    trim = "silenceremove=start_periods=1:start_threshold=-55dB"
    mid = mp3 + ".wav"
    try:
        ff(raw, mid, f"aresample=44100,{trim},areverse,{trim},areverse,loudnorm=I={-12 if ad else -14}:TP=-1:LRA=11")
        fades = "anull" if ad else f"afade=t=in:d={FADE},afade=t=out:st={length(mid) - FADE:.3f}:d={FADE}"
        ff(mid, mp3, fades, "-b:a", "160k")
    finally:
        if os.path.exists(mid): os.remove(mid)
    return round(length(mp3), 2)


def key_of(fid):
    """The song's id: from the file's contents for a local file, from Drive's id otherwise."""
    if not os.path.isfile(fid): return hashlib.sha1(fid.encode()).hexdigest()[:20]
    with open(fid, "rb") as f: return hashlib.file_digest(f, "sha1").hexdigest()[:20]


def local(top):
    for at, dirs, names in os.walk(top):
        dirs[:] = sorted(d for d in dirs if d != "__MACOSX")
        path = tuple(p for p in os.path.relpath(at, top).split(os.sep) if p != ".")
        for n in sorted(names):
            if n.lower().endswith(AUDIO) and not n.startswith("."): yield os.path.join(at, n), n, path


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--go", action="store_true")
    a.add_argument("--from", dest="top", metavar="DIR")
    a = a.parse_args()
    if a.top and not os.path.isdir(a.top): sys.exit(f"No such folder: {a.top}")
    try: old = json.loads(cloud("GET", "library.json"))
    except urllib.error.HTTPError as e:
        if e.code != 404: raise
        old = {"songs": [], "ads": []}
    had = {s["id"]: s for s in old["songs"] + old["ads"]}
    files, seen = [], set()
    for fid, name, path in (local(a.top) if a.top else walk(FOLDER)):
        d = describe(name, path)
        same = (d["ad"], d["hour"], d["artist"].lower(), d["title"].lower())
        if same in seen: print("twice in the folder, used once:", "/".join(path + (name,))); continue
        seen.add(same); files.append((fid, d))
    new = [(f, d) for f, d in files if key_of(f) not in had]
    print(f"{len(files)} songs and ads in the folder, {len(new)} new")
    if not a.go:
        for _, d in new: print("  new:", d)
        return
    secs, failed = {}, []
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(4) as jobs:
        running = {f: jobs.submit(bring, f, tmp, d["ad"]) for f, d in new}
        for f, d in new:
            try: secs[f] = running[f].result(); print("  stored:", d["artist"], "|", d["title"], secs[f])
            except Exception as e: failed.append(d["title"]); print("  FAILED:", d["title"], e)
    ours = {key_of(f) for f, _ in files}
    stays = lambda s: s["id"] not in ours and (a.top or s.get("kept"))
    lib = {k: [s for s in old[k] if stays(s)] for k in ("songs", "ads")}
    kept = {"kept": True} if a.top else {}
    for f, d in files:
        k = key_of(f); length = secs.get(f) or had.get(k, {}).get("secs")
        if not length: continue
        if d["ad"]: lib["ads"].append(dict(id=k, title=d["title"], secs=length, **kept)); continue
        s = dict(id=k, title=d["title"], artist=d["artist"], album=d["album"], secs=length, **kept)
        if d["hour"] is not None: s["hour"] = d["hour"]
        lib["songs"].append(s)
    cloud("PUT", "library.json", json.dumps(lib, ensure_ascii=False, indent=1).encode(), "application/json", "no-cache")
    print(f"On the air: {len(lib['songs'])} songs, {sum(s['secs'] for s in lib['songs'])/3600:.1f} hours. Ads: {len(lib['ads'])}.")
    if failed: sys.exit("Not copied: " + ", ".join(failed))


if __name__ == "__main__": main()
