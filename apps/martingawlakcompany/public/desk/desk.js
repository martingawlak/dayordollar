/* The Range Desk (/desk/, admins only; see functions/desk-lib.ts): draw range lines on live charts, read the
   price levels they give, adjust them by typing. No libraries. Candles come from Coinbase's public feed
   (through the site when the browser cannot reach it). */
(function () {
  'use strict';
  var root = document.getElementById('grd-root');
  if (!root) return;
  var CFG = window.GRD || {}, HDR = CFG.headers || {}, CORE = window.GRDCore;   // desk-core.js: the arithmetic, shared with the practice run
  var TF = { '5m': { sec: 300, g: 300, k: 1 }, '15m': { sec: 900, g: 900, k: 1 }, '1h': { sec: 3600, g: 3600, k: 1 }, '4h': { sec: 14400, g: 3600, k: 4 }, '1d': { sec: 86400, g: 86400, k: 1 } };
  var COINS = { ETH: 'ETH-USD', BTC: 'BTC-USD' };
  var ROLES = ['support', 'resistance', 'break', 'level', 'note'];
  var UP = '#1a8f4c', DOWN = '#c8372d', INK = '#000', GREY = '#8a8a8a';

  function defPlan() { return { bottom: '', top: '', brk: '', first: 2.5, total: 100, buys: 6, buyZone: 33, sells: 4, sellZone: 33 }; }
  var S = { coin: 'ETH', tf: '15m', tool: 'move', snap: true, showAvg: false, showVP: true, showLadder: true,
    lines: { ETH: [], BTC: [] }, plan: { ETH: defPlan(), BTC: defPlan() }, sel: null, draft: null, mouse: null, undo: [], dirty: false, status: 'Loading…' };
  var V = { t0: 0, t1: 0, yz: 1, pmin: 0, pmax: 1 };
  var store = {};                                   // coin|granularity -> { map: {t: row}, oldest, loading, done, series: {tf: []} }

  // ------------------------------------------------------------------ small helpers
  function el(tag, attrs, kids) {
    var n = document.createElement(tag), k;
    for (k in (attrs || {})) { if (k === 'text') n.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function num(v) { var f = parseFloat(v); return isFinite(f) ? f : null; }
  function money(p) { if (p === null || p === undefined || !isFinite(p)) return '–'; return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function uid() { return 'l' + Math.random().toString(36).slice(2, 10); }
  var fmtET = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  function etParts(t) { var p = {}; fmtET.formatToParts(new Date(t * 1000)).forEach(function (x) { p[x.type] = x.value; }); if (p.hour === '24') p.hour = '00'; return p; }
  function etString(t) { var p = etParts(t); return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute; }
  function parseET(s) {                             // "2026-11-30 14:00" in New York time -> unix seconds
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(s).trim());
    if (!m) return null;
    var want = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) / 1000, guess = want, i, p, shown;
    for (i = 0; i < 3; i++) { p = etParts(guess); shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) / 1000; guess += want - shown; }
    return guess;
  }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ------------------------------------------------------------------ candles
  function st(coin, g) { var k = coin + '|' + g; if (!store[k]) store[k] = { map: {}, oldest: null, loading: false, done: false, series: {} }; return store[k]; }
  function fetchJson(url, opts) { return fetch(url, opts || {}).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
  var directOk = true;
  function fetchCandles(product, g, start, end) {
    var direct = 'https://api.exchange.coinbase.com/products/' + product + '/candles?granularity=' + g + '&start=' + new Date(start * 1000).toISOString() + '&end=' + new Date(end * 1000).toISOString();
    var viaSite = function () {
      if (!CFG.rest) return Promise.reject(new Error('no route to the price feed'));
      return fetchJson(CFG.rest + 'candles?product=' + product + '&granularity=' + g + '&start=' + Math.floor(start) + '&end=' + Math.floor(end), { headers: HDR, credentials: 'same-origin' });
    };
    if (!directOk) return viaSite();
    return fetchJson(direct).catch(function () { directOk = false; return viaSite(); });
  }
  function absorb(coin, g, rows) {
    var s = st(coin, g), i, r;
    if (!Array.isArray(rows)) return 0;
    for (i = 0; i < rows.length; i++) { r = rows[i]; s.map[r[0]] = { t: r[0], l: r[1], h: r[2], o: r[3], c: r[4], v: r[5] }; if (s.oldest === null || r[0] < s.oldest) s.oldest = r[0]; }
    s.series = {};
    return rows.length;
  }
  function loadBack(coin, tf, chunks) {             // older history, 300 candles a request
    var g = TF[tf].g, s = st(coin, g);
    if (s.loading || s.done) return Promise.resolve();
    s.loading = true;
    var end = s.oldest !== null ? s.oldest : Math.floor(Date.now() / 1000 / g) * g + g, chain = Promise.resolve(), i;
    for (i = 0; i < chunks; i++) (function (k) {
      chain = chain.then(function () { var e = end - k * 300 * g; return fetchCandles(COINS[coin], g, e - 300 * g, e).then(function (rows) { if (absorb(coin, g, rows) === 0) s.done = true; }); });
    })(i);
    return chain.then(function () { s.loading = false; tick(); }, function (err) { s.loading = false; setStatus('Price feed: ' + err.message); });
  }
  function loadLatest() {
    var coin = S.coin, g = TF[S.tf].g, now = Date.now() / 1000;
    return fetchCandles(COINS[coin], g, now - 12 * g, now + g).then(function (rows) { absorb(coin, g, rows); tick(); }, function () {});
  }
  function series(coin, tf) {
    var def = TF[tf], s = st(coin, def.g);
    if (s.series[tf]) return s.series[tf];
    var keys = Object.keys(s.map).map(Number).sort(function (a, b) { return a - b; }), out = [], cur = null, i, r, b;
    for (i = 0; i < keys.length; i++) {
      r = s.map[keys[i]];
      if (def.k === 1) { out.push(r); continue; }
      b = Math.floor(r.t / def.sec) * def.sec;
      if (!cur || cur.t !== b) { cur = { t: b, o: r.o, h: r.h, l: r.l, c: r.c, v: r.v }; out.push(cur); }
      else { cur.h = Math.max(cur.h, r.h); cur.l = Math.min(cur.l, r.l); cur.c = r.c; cur.v += r.v; }
    }
    s.series[tf] = out;
    return out;
  }
  function lastPrice(coin) { var a = series(coin, S.tf); return a.length ? a[a.length - 1].c : null; }

  // ------------------------------------------------------------------ lines and levels
  function lines() { return S.lines[S.coin]; }
  function valAt(l, t) { return CORE.valAt(l, t); }
  function sideOf(l) { var px = lastPrice(S.coin); return px !== null && valAt(l, Date.now() / 1000) >= px ? 'resistance' : 'support'; }   // above the price now = resistance, below = support
  function slopePerDay(l) { return CORE.slopePerDay(l); }
  function remember() { S.undo.push(JSON.stringify(S.lines)); if (S.undo.length > 60) S.undo.shift(); }
  function touch() { S.dirty = true; setStatus('Not saved yet'); scheduleSave(); try { localStorage.setItem('grd-backup', JSON.stringify({ lines: S.lines, plan: S.plan })); } catch (e) {} }

  function levelsNow() { return CORE.levelsAt(lines(), S.plan[S.coin], Date.now() / 1000, lastPrice(S.coin)); }
  function ladder(lv) { return CORE.ladder(S.plan[S.coin], lv); }   // the buy and sell levels inside the range

  // ------------------------------------------------------------------ layout
  var title = el('h1', { text: 'Range Desk' });
  var sub = el('p', { class: 'grd-sub', text: 'Draw the lines. The price levels are read from them and listed below, where you can type over any number. Times are New York time.' });
  var bar = el('div', { class: 'grd-bar' }), hint = el('p', { class: 'grd-hint' });
  var wrap = el('div', { class: 'grd-chartwrap' }), cv = el('canvas'), ctx = cv.getContext('2d');
  wrap.appendChild(cv);
  var secLines = el('section'), secLevels = el('section'), cols = el('div', { class: 'grd-cols' }, [secLines, secLevels]);
  var statusEl = el('span', { class: 'grd-status' });
  root.appendChild(title); root.appendChild(sub); root.appendChild(bar); root.appendChild(hint); root.appendChild(wrap); root.appendChild(cols);
  function setStatus(s) { S.status = s; statusEl.textContent = s; }
  function setHint() {
    hint.textContent = S.tool === 'line' ? (S.draft ? 'Now click the second point of the line.' : 'Click the first point of the line.')
      : S.tool === 'level' ? 'Click a price to place a flat level.'
      : 'Drag to move the chart. Scroll to zoom. Click a line to select it, drag it or its ends to move it.';
  }
  function btn(text, on, handler, title_) { var b = el('button', { type: 'button', text: text, title: title_ || null, onclick: handler }); if (on) b.className = 'on'; return b; }
  function check(text, key) {
    var c = el('input', { type: 'checkbox' }); c.checked = S[key];
    c.addEventListener('change', function () { S[key] = c.checked; draw(); });
    return el('label', { class: 'grd-check' }, [c, text]);
  }
  function renderBar() {
    bar.textContent = '';
    bar.appendChild(el('div', { class: 'grd-group' }, Object.keys(COINS).map(function (c) { return btn(c, S.coin === c, function () { S.coin = c; S.sel = null; S.draft = null; resetView(); ensureData(); renderAll(); }); })));
    bar.appendChild(el('div', { class: 'grd-group' }, Object.keys(TF).map(function (t) { return btn(t, S.tf === t, function () { S.tf = t; S.draft = null; resetView(); ensureData(); renderAll(); }, 'Chart view'); })));
    bar.appendChild(el('div', { class: 'grd-group' }, [
      btn('Move', S.tool === 'move', function () { setTool('move'); }),
      btn('Draw line', S.tool === 'line', function () { setTool('line'); }, 'A sloped line through two points'),
      btn('Flat level', S.tool === 'level', function () { setTool('level'); }, 'A flat price level'),
    ]));
    bar.appendChild(el('div', { class: 'grd-group' }, [
      btn('−', false, function () { zoom(1.4); }, 'Zoom out'), btn('+', false, function () { zoom(1 / 1.4); }, 'Zoom in'), btn('Latest', false, function () { resetView(); draw(); }, 'Back to the latest candles'),
    ]));
    var u = btn('Undo', false, function () { if (!S.undo.length) return; S.lines = JSON.parse(S.undo.pop()); S.sel = null; touch(); renderAll(); }); u.disabled = !S.undo.length;
    bar.appendChild(u);
    bar.appendChild(check('Snap to candles', 'snap')); bar.appendChild(check('Volume by price', 'showVP')); bar.appendChild(check('Averages', 'showAvg')); bar.appendChild(check('Buy and sell levels', 'showLadder'));
    bar.appendChild(statusEl);
  }
  function setTool(t) { S.tool = t; S.draft = null; renderBar(); setHint(); draw(); }

  // ------------------------------------------------------------------ chart geometry
  var W = 800, H = 520, PL = 4, PR = 78, PT = 8, PB = 24, VH = 0.18, PW, PH, VT, DPR = 1;
  function size() {
    DPR = window.devicePixelRatio || 1; W = Math.max(320, wrap.clientWidth); H = clamp(Math.round(window.innerHeight * 0.6), 380, 760);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); cv.style.height = H + 'px';
    PW = W - PL - PR; var inner = H - PT - PB; PH = Math.round(inner * (1 - VH)) - 6; VT = PT + PH + 6;
  }
  function resetView() { var sec = TF[S.tf].sec, now = Date.now() / 1000; V.t1 = now + 14 * sec; V.t0 = V.t1 - Math.max(60, Math.min(170, Math.floor((PW || 900) / 7))) * sec; V.yz = 1; }
  function ensureData() { var s = st(S.coin, TF[S.tf].g); if (s.oldest === null && !s.loading) loadBack(S.coin, S.tf, 3).then(function () { setStatus(S.dirty ? 'Not saved yet' : S.status === 'Loading…' ? 'Ready' : S.status); }); }
  function xOf(t) { return PL + (t - V.t0) / (V.t1 - V.t0) * PW; }
  function tOf(x) { return V.t0 + (x - PL) / PW * (V.t1 - V.t0); }
  function yOf(p) { return PT + (V.pmax - p) / (V.pmax - V.pmin) * PH; }
  function pOf(y) { return V.pmax - (y - PT) / PH * (V.pmax - V.pmin); }
  function visible() {
    var a = series(S.coin, S.tf), sec = TF[S.tf].sec, lo = 0, hi = a.length, mid;
    while (lo < hi) { mid = (lo + hi) >> 1; if (a[mid].t + sec < V.t0) lo = mid + 1; else hi = mid; }
    var out = [], i; for (i = lo; i < a.length && a[i].t <= V.t1; i++) out.push(a[i]);
    return out;
  }
  function zoom(f, aroundX) {
    var sec = TF[S.tf].sec, c = aroundX === undefined ? V.t1 - 14 * sec : tOf(aroundX), span = clamp((V.t1 - V.t0) * f, 20 * sec, 3000 * sec), r = (c - V.t0) / (V.t1 - V.t0);
    V.t0 = c - span * r; V.t1 = V.t0 + span; draw();
  }
  function niceStep(range, target) { var raw = range / target, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), n = raw / mag; return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag; }

  // ------------------------------------------------------------------ drawing
  var vpNodes = [];
  function draw() {
    if (!PW) return;
    var vis = visible(), sec = TF[S.tf].sec, i, c, x, y, now = Date.now() / 1000;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.font = '11px -apple-system, "Segoe UI", Arial, sans-serif'; ctx.textBaseline = 'middle';
    if (!vis.length) { ctx.fillStyle = GREY; ctx.textAlign = 'center'; ctx.fillText(st(S.coin, TF[S.tf].g).loading ? 'Loading candles…' : 'No candles here. Press Latest.', W / 2, H / 2); maybeLoadMore(); return; }
    var lo = Infinity, hi = -Infinity, vmax = 0;
    for (i = 0; i < vis.length; i++) { if (vis[i].l < lo) lo = vis[i].l; if (vis[i].h > hi) hi = vis[i].h; if (vis[i].v > vmax) vmax = vis[i].v; }
    var mid = (lo + hi) / 2, half = (hi - lo) / 2 * 1.08 * V.yz || 1; V.pmin = mid - half; V.pmax = mid + half;
    // grid and price axis
    var step = niceStep(V.pmax - V.pmin, 8), p;
    ctx.strokeStyle = '#ececec'; ctx.lineWidth = 1; ctx.fillStyle = GREY; ctx.textAlign = 'left';
    for (p = Math.ceil(V.pmin / step) * step; p < V.pmax; p += step) { y = Math.round(yOf(p)) + 0.5; ctx.beginPath(); ctx.moveTo(PL, y); ctx.lineTo(PL + PW, y); ctx.stroke(); ctx.fillText(money(p), PL + PW + 6, y); }
    // time axis
    var tStep = niceTime((V.t1 - V.t0) / Math.max(4, Math.floor(PW / 110))), t, parts, lab;
    ctx.textAlign = 'center';
    for (t = Math.ceil(V.t0 / tStep) * tStep; t < V.t1; t += tStep) {
      x = Math.round(xOf(t)) + 0.5; ctx.beginPath(); ctx.moveTo(x, PT); ctx.lineTo(x, VT + (H - PB - VT)); ctx.stroke();
      parts = etParts(t); lab = tStep >= 86400 ? MON[+parts.month - 1] + ' ' + (+parts.day) : (parts.hour === '00' && parts.minute === '00' ? MON[+parts.month - 1] + ' ' + (+parts.day) : parts.hour + ':' + parts.minute);
      ctx.fillText(lab, x, H - PB / 2);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(PL, PT, PW, H - PT - PB); ctx.clip();
    // volume by price (this view)
    vpNodes = [];
    if (S.showVP) {
      var bins = 48, vp = new Array(bins), bw = (V.pmax - V.pmin) / bins, b0, b1, j, mx = 0;
      for (i = 0; i < bins; i++) vp[i] = 0;
      for (i = 0; i < vis.length; i++) { b0 = clamp(Math.floor((vis[i].l - V.pmin) / bw), 0, bins - 1); b1 = clamp(Math.floor((vis[i].h - V.pmin) / bw), 0, bins - 1); for (j = b0; j <= b1; j++) vp[j] += vis[i].v / (b1 - b0 + 1); }
      for (i = 0; i < bins; i++) if (vp[i] > mx) mx = vp[i];
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      for (i = 0; i < bins; i++) { y = yOf(V.pmin + (i + 1) * bw); ctx.fillRect(PL, y, vp[i] / mx * PW * 0.16, Math.max(1, PH / bins - 1)); }
      var order = vp.map(function (v, k) { return k; }).sort(function (a, b) { return vp[b] - vp[a]; });
      for (i = 0; i < order.length && vpNodes.length < 3; i++) if (vpNodes.every(function (n) { return Math.abs(n.bin - order[i]) > 3; })) vpNodes.push({ bin: order[i], p: V.pmin + (order[i] + 0.5) * bw });
    }
    // candles and volume
    var cw = Math.max(1, Math.floor(sec / (V.t1 - V.t0) * PW * 0.72)), volH = H - PB - VT, up;
    for (i = 0; i < vis.length; i++) {
      c = vis[i]; up = c.c >= c.o; x = xOf(c.t + sec / 2); ctx.strokeStyle = ctx.fillStyle = up ? UP : DOWN;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yOf(c.h)); ctx.lineTo(Math.round(x) + 0.5, yOf(c.l)); ctx.stroke();
      ctx.fillRect(Math.round(x - cw / 2), Math.min(yOf(c.o), yOf(c.c)), cw, Math.max(1, Math.abs(yOf(c.o) - yOf(c.c))));
      ctx.globalAlpha = 0.55; ctx.fillRect(Math.round(x - cw / 2), VT + volH - c.v / vmax * volH, cw, c.v / vmax * volH); ctx.globalAlpha = 1;
    }
    var all = series(S.coin, S.tf);
    if (S.showAvg) { avgLine(all, 21, true, [], '#555'); avgLine(all, 50, false, [5, 3], '#555'); avgLine(all, 200, false, [1, 3], '#000'); }
    // last price
    var last = all[all.length - 1];
    ctx.setLineDash([2, 3]); ctx.strokeStyle = GREY; ctx.beginPath(); y = Math.round(yOf(last.c)) + 0.5; ctx.moveTo(PL, y); ctx.lineTo(PL + PW, y); ctx.stroke(); ctx.setLineDash([]);
    // the buy and sell levels
    var lv = levelsNow(), lad = ladder(lv);
    if (S.showLadder) {
      ctx.textAlign = 'right'; ctx.font = '10px -apple-system, "Segoe UI", Arial, sans-serif';
      lad.buys.forEach(function (b, k) { tickMark(b.p, 'B' + (k + 1), UP); }); lad.sells.forEach(function (s, k) { tickMark(s.p, 'S' + (k + 1), DOWN); });
      ctx.font = '11px -apple-system, "Segoe UI", Arial, sans-serif';
    }
    // lines
    lines().forEach(function (l) { strokeLine(l, l.id === S.sel); });
    if (S.draft && S.mouse) { ctx.strokeStyle = INK; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(xOf(S.draft.t), yOf(S.draft.p)); ctx.lineTo(S.mouse.x, S.mouse.y); ctx.stroke(); ctx.setLineDash([]); dot(xOf(S.draft.t), yOf(S.draft.p)); }
    ctx.restore();
    // labels on the price axis: last price, lines
    axisTag(last.c, money(last.c), GREY, '#fff');
    lines().forEach(function (l) { var v = valAt(l, now); if (v > V.pmin && v < V.pmax) axisTag(v, money(v), l.id === S.sel ? INK : '#fff', l.id === S.sel ? '#fff' : INK, true); });
    // crosshair
    if (S.mouse && S.mouse.x >= PL && S.mouse.x <= PL + PW && S.mouse.y >= PT && S.mouse.y <= PT + PH) {
      ctx.strokeStyle = '#999'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(Math.round(S.mouse.x) + 0.5, PT); ctx.lineTo(Math.round(S.mouse.x) + 0.5, H - PB); ctx.moveTo(PL, Math.round(S.mouse.y) + 0.5); ctx.lineTo(PL + PW, Math.round(S.mouse.y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
      axisTag(pOf(S.mouse.y), money(pOf(S.mouse.y)), INK, '#fff');
      var tl = etString(tOf(S.mouse.x)).slice(5), tw = ctx.measureText(tl).width + 10, tx = clamp(S.mouse.x - tw / 2, PL, PL + PW - tw);
      ctx.fillStyle = INK; ctx.fillRect(tx, H - PB + 2, tw, PB - 4); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(tl, tx + 5, H - PB / 2);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PL + PW + 0.5, PT); ctx.lineTo(PL + PW + 0.5, H - PB); ctx.stroke();
    maybeLoadMore();
  }
  function niceTime(sec) { var opts = [300, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000], i; for (i = 0; i < opts.length; i++) if (opts[i] >= sec) return opts[i]; return 2592000; }
  function avgLine(a, n, exp, dash, color) {
    var i, sum = 0, v = null, k = 2 / (n + 1), started = false;
    ctx.strokeStyle = color; ctx.setLineDash(dash); ctx.beginPath();
    for (i = 0; i < a.length; i++) {
      if (exp) v = v === null ? a[i].c : a[i].c * k + v * (1 - k); else { sum += a[i].c; if (i >= n) sum -= a[i - n].c; v = i >= n - 1 ? sum / n : null; }
      if (v === null || i < n - 1 || a[i].t < V.t0 - TF[S.tf].sec * 2) continue;
      if (a[i].t > V.t1) break;
      if (!started) { ctx.moveTo(xOf(a[i].t + TF[S.tf].sec / 2), yOf(v)); started = true; } else ctx.lineTo(xOf(a[i].t + TF[S.tf].sec / 2), yOf(v));
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  function tickMark(p, text, color) { if (p <= V.pmin || p >= V.pmax) return; var y = Math.round(yOf(p)) + 0.5; ctx.strokeStyle = color; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(PL + PW - 70, y); ctx.lineTo(PL + PW, y); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = color; ctx.fillText(text, PL + PW - 74, y); }
  function strokeLine(l, sel) {
    var y0 = yOf(valAt(l, V.t0)), y1 = yOf(valAt(l, V.t1));
    ctx.strokeStyle = INK; ctx.lineWidth = sel ? 2.5 : 1.25;
    ctx.setLineDash(l.role === 'resistance' ? [8, 5] : l.role === 'break' ? [2, 4] : l.role === 'note' ? [1, 6] : []);
    ctx.beginPath(); ctx.moveTo(PL, y0); ctx.lineTo(PL + PW, y1); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
    var text = (l.label || l.role), tx = PL + PW - 8, ty = y1 - 9;
    ctx.fillStyle = INK; ctx.textAlign = 'right'; if (ty > PT + 6 && ty < PT + PH) ctx.fillText(text, tx, ty);
    if (sel) { dot(xOf(l.a.t), yOf(l.a.p)); if (!l.flat && l.b) dot(xOf(l.b.t), yOf(l.b.p)); }
  }
  function dot(x, y) { ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1; }
  function axisTag(p, text, bg, fg, outline) { var y = clamp(yOf(p), PT + 8, PT + PH - 2); ctx.fillStyle = bg; ctx.fillRect(PL + PW + 1, y - 8, PR - 2, 16); if (outline) { ctx.strokeStyle = INK; ctx.strokeRect(PL + PW + 1.5, y - 7.5, PR - 3, 15); } ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.fillText(text, PL + PW + 6, y); }
  function maybeLoadMore() { var s = st(S.coin, TF[S.tf].g); if (s.oldest !== null && !s.loading && !s.done && V.t0 < s.oldest + 40 * TF[S.tf].sec) loadBack(S.coin, S.tf, 2); }

  // ------------------------------------------------------------------ pointer
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function snapPoint(m) {
    var t = tOf(m.x), p = pOf(m.y), sec = TF[S.tf].sec, a, i, best = null, cand, k, d;
    if (S.snap) {
      a = visible();
      for (i = 0; i < a.length; i++) if (t >= a[i].t && t < a[i].t + sec) { cand = [a[i].h, a[i].l, a[i].o, a[i].c]; for (k = 0; k < 4; k++) { d = Math.abs(yOf(cand[k]) - m.y); if (d < 9 && (best === null || d < best.d)) best = { d: d, p: cand[k] }; } t = a[i].t; break; }
      if (best) p = best.p;
    }
    return { t: Math.round(t), p: Math.round(p * 100) / 100 };
  }
  function hit(m) {                                  // which line, and which part of it, is under the pointer
    var ls = lines(), i, l, d, best = null;
    for (i = ls.length - 1; i >= 0; i--) {
      l = ls[i];
      if (Math.hypot(xOf(l.a.t) - m.x, yOf(l.a.p) - m.y) < 10) return { id: l.id, part: l.flat ? 'body' : 'a' };
      if (!l.flat && l.b && Math.hypot(xOf(l.b.t) - m.x, yOf(l.b.p) - m.y) < 10) return { id: l.id, part: 'b' };
      d = Math.abs(yOf(valAt(l, tOf(m.x))) - m.y);
      if (d < 7 && (best === null || d < best.d)) best = { id: l.id, part: 'body', d: d };
    }
    return best;
  }
  var drag = null;
  cv.addEventListener('pointerdown', function (e) {
    var m = pos(e), h; S.mouse = m; cv.setPointerCapture(e.pointerId);
    if (m.x > PL + PW) { drag = { kind: 'yzoom', y: m.y, yz: V.yz }; return; }
    if (S.tool !== 'move') { drag = { kind: 'tap', x: m.x, y: m.y }; return; }
    h = hit(m);
    if (h) { if (S.sel !== h.id) { S.sel = h.id; renderLines(); } remember(); var l = byId(h.id); drag = { kind: 'line', part: h.part, id: h.id, x: m.x, y: m.y, t: tOf(m.x), p: pOf(m.y), orig: JSON.parse(JSON.stringify(l)), moved: false }; }
    else drag = { kind: 'pan', x: m.x, t0: V.t0, t1: V.t1, moved: false };
    draw();
  });
  cv.addEventListener('pointermove', function (e) {
    var m = pos(e), l, dt, dp, pt; S.mouse = m;
    if (drag && drag.kind === 'pan') { dt = (m.x - drag.x) / PW * (drag.t1 - drag.t0); if (Math.abs(m.x - drag.x) > 3) drag.moved = true; V.t0 = drag.t0 - dt; V.t1 = drag.t1 - dt; }
    else if (drag && drag.kind === 'yzoom') { V.yz = clamp(drag.yz * Math.exp((m.y - drag.y) / 160), 0.2, 8); }
    else if (drag && drag.kind === 'line') {
      l = byId(drag.id); if (!l) { drag = null; return; }
      if (Math.hypot(m.x - drag.x, m.y - drag.y) > 3) drag.moved = true;
      if (drag.moved) {
        if (drag.part === 'a' || drag.part === 'b') { pt = snapPoint(m); l[drag.part] = pt; }
        else { dt = Math.round(tOf(m.x) - drag.t); dp = pOf(m.y) - drag.p; l.a = { t: drag.orig.a.t + (l.flat ? 0 : dt), p: Math.round((drag.orig.a.p + dp) * 100) / 100 }; if (!l.flat && l.b) l.b = { t: drag.orig.b.t + dt, p: Math.round((drag.orig.b.p + dp) * 100) / 100 }; }
        syncRow(l);
      }
    }
    draw();
  });
  cv.addEventListener('pointerup', function (e) {
    var m = pos(e), pt, l;
    if (drag && drag.kind === 'tap' && Math.hypot(m.x - drag.x, m.y - drag.y) < 8 && m.x <= PL + PW) {
      pt = snapPoint(m);
      if (S.tool === 'level') { remember(); l = { id: uid(), label: '', role: 'level', flat: true, tf: S.tf, a: pt }; l.role = sideOf(l); lines().push(l); S.sel = l.id; S.tool = 'move'; touch(); renderAll(); }
      else if (S.tool === 'line') {
        if (!S.draft) { S.draft = pt; setHint(); }
        else if (pt.t !== S.draft.t) { remember(); l = { id: uid(), label: '', role: 'support', flat: false, tf: S.tf, a: S.draft, b: pt }; if (l.b.t < l.a.t) { var sw = l.a; l.a = l.b; l.b = sw; } l.role = sideOf(l); lines().push(l); S.sel = l.id; S.draft = null; S.tool = 'move'; touch(); renderAll(); }
      }
    } else if (drag && drag.kind === 'line') { if (drag.moved) { touch(); renderLevels(); } else S.undo.pop(); renderBar(); }
    else if (drag && drag.kind === 'pan' && !drag.moved && S.sel) { S.sel = null; renderLines(); }
    drag = null; draw();
  });
  cv.addEventListener('pointerleave', function () { if (!drag) { S.mouse = null; draw(); } });
  cv.addEventListener('wheel', function (e) { e.preventDefault(); zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, pos(e).x); }, { passive: false });
  cv.addEventListener('dblclick', function (e) { if (pos(e).x > PL + PW) { V.yz = 1; draw(); } });
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); removeLine(S.sel); }
    if (e.key === 'Escape') { S.draft = null; S.tool = 'move'; renderBar(); setHint(); draw(); }
  });
  function byId(id) { var ls = lines(), i; for (i = 0; i < ls.length; i++) if (ls[i].id === id) return ls[i]; return null; }
  function removeLine(id) { remember(); S.lines[S.coin] = lines().filter(function (l) { return l.id !== id; }); if (S.sel === id) S.sel = null; touch(); renderAll(); }

  // ------------------------------------------------------------------ the lines table (type over anything)
  var rowRefs = {};
  function renderLines() {
    secLines.textContent = ''; rowRefs = {};
    secLines.appendChild(el('h2', { text: S.coin + ' lines' }));
    secLines.appendChild(el('p', { class: 'grd-note', text: 'Every line you draw is listed here with its two points. Type over a price or a time to move it exactly.' }));
    if (!lines().length) { secLines.appendChild(el('p', { class: 'grd-empty', text: 'No lines yet. Press Draw line or Flat level above, then click on the chart.' })); return; }
    var body = el('tbody');
    lines().forEach(function (l) {
      var refs = {}, tr = el('tr', { class: l.id === S.sel ? 'sel' : null });
      function field(cls, value, apply, type) {
        var i = el('input', { type: type || 'text', class: cls, value: value });
        i.addEventListener('focus', function () { if (S.sel !== l.id) { S.sel = l.id; Object.keys(rowRefs).forEach(function (k) { rowRefs[k].tr.className = k === l.id ? 'sel' : ''; }); draw(); } });
        i.addEventListener('change', function () { remember(); var ok = apply(i.value); i.className = cls + (ok === false ? ' bad' : ''); if (ok === false) { S.undo.pop(); return; } touch(); syncRow(l, i); renderLevels(); renderBar(); draw(); });
        return i;
      }
      refs.tr = tr;
      refs.label = field('grd-label', l.label, function (v) { l.label = String(v).slice(0, 60); });
      var role = el('select', {}, ROLES.map(function (r) { var o = el('option', { value: r, text: r }); if (r === l.role) o.selected = true; return o; }));
      role.addEventListener('change', function () { remember(); l.role = role.value; touch(); renderLevels(); renderBar(); draw(); });
      refs.ap = field('grd-price', l.a.p, function (v) { var n = num(v); if (n === null || n <= 0) return false; l.a.p = n; }, 'number'); refs.ap.step = 'any';
      refs.at = l.flat ? null : field('grd-time', etString(l.a.t), function (v) { var t = parseET(v); if (t === null || (l.b && t === l.b.t)) return false; l.a.t = t; });
      refs.bp = l.flat ? null : field('grd-price', l.b.p, function (v) { var n = num(v); if (n === null || n <= 0) return false; l.b.p = n; }, 'number'); if (refs.bp) refs.bp.step = 'any';
      refs.bt = l.flat ? null : field('grd-time', etString(l.b.t), function (v) { var t = parseET(v); if (t === null || t === l.a.t) return false; l.b.t = t; });
      refs.now = el('td', { class: 'grd-num' }); refs.slope = el('td', { class: 'grd-num' });
      tr.appendChild(el('td', {}, [refs.label])); tr.appendChild(el('td', {}, [role]));
      tr.appendChild(el('td', {}, l.flat ? [refs.ap] : [refs.at, ' ', refs.ap])); tr.appendChild(el('td', {}, l.flat ? ['flat'] : [refs.bt, ' ', refs.bp]));
      tr.appendChild(refs.now); tr.appendChild(refs.slope);
      tr.appendChild(el('td', {}, [btn('Show', false, function () { S.sel = l.id; renderLines(); draw(); wrap.scrollIntoView({ block: 'nearest' }); }), ' ', btn('Remove', false, function () { removeLine(l.id); })]));
      body.appendChild(tr); rowRefs[l.id] = refs;
    });
    secLines.appendChild(el('div', { class: 'grd-scroll' }, [el('table', {}, [el('thead', {}, [el('tr', {}, ['Name', 'Kind', 'First point (time, price)', 'Second point (time, price)', 'Price now', 'Per day', ''].map(function (h) { return el('th', { text: h }); }))]), body])]));
    liveCells();
  }
  function syncRow(l, except) {                      // after a drag: put the new numbers into the row without rebuilding it
    var r = rowRefs[l.id]; if (!r) return;
    if (r.ap !== except) r.ap.value = l.a.p; if (r.at && r.at !== except) r.at.value = etString(l.a.t);
    if (r.bp && r.bp !== except) r.bp.value = l.b.p; if (r.bt && r.bt !== except) r.bt.value = etString(l.b.t);
    liveCells();
  }
  function liveCells() { var now = Date.now() / 1000; lines().forEach(function (l) { var r = rowRefs[l.id]; if (!r) return; r.now.textContent = money(valAt(l, now)); var s = slopePerDay(l); r.slope.textContent = l.flat ? '–' : (s >= 0 ? '+' : '') + money(s); }); }

  // ------------------------------------------------------------------ the levels the bot would use
  var lvRefs = null;
  function renderLevels() {
    var plan = S.plan[S.coin];
    secLevels.textContent = ''; lvRefs = {};
    secLevels.appendChild(el('h2', { text: S.coin + ' levels right now' }));
    secLevels.appendChild(el('p', { class: 'grd-note', text: 'Read from your lines at this moment. Type a number to use yours instead; clear it to go back to the line.' }));
    var dl = el('dl', { class: 'grd-levels' });
    [['top', 'Range top'], ['bottom', 'Range bottom'], ['brk', 'Break below']].forEach(function (d) {
      var i = el('input', { type: 'number', step: 'any', class: 'grd-price', value: plan[d[0]] === '' ? '' : plan[d[0]] });
      i.addEventListener('change', function () { plan[d[0]] = num(i.value) === null ? '' : num(i.value); touch(); liveLevels(); draw(); });
      lvRefs[d[0]] = { input: i, from: el('dd', { class: 'grd-from' }) };
      dl.appendChild(el('dt', { text: d[1] })); dl.appendChild(el('dd', {}, [i])); dl.appendChild(lvRefs[d[0]].from);
    });
    secLevels.appendChild(dl);
    lvRefs.summary = el('p', { class: 'grd-note' }); secLevels.appendChild(lvRefs.summary);
    secLevels.appendChild(el('h2', { text: 'Buy and sell levels' }));
    var set = el('div', { class: 'grd-settings' });
    [['first', 'First buy, % of money', 0.1, 100], ['total', 'All buys together, %', 0.1, 100], ['buys', 'Number of buys', 1, 40], ['buyZone', 'Buy in the lower % of range', 1, 100], ['sells', 'Number of sells', 1, 40], ['sellZone', 'Sell in the upper % of range', 1, 100]].forEach(function (d) {
      var i = el('input', { type: 'number', step: 'any', class: 'grd-small', value: plan[d[0]], min: d[2], max: d[3] });
      i.addEventListener('change', function () { var n = num(i.value); if (n === null) { i.value = plan[d[0]]; return; } plan[d[0]] = clamp(n, d[2], d[3]); i.value = plan[d[0]]; touch(); liveLevels(); draw(); });
      set.appendChild(el('label', {}, [d[1], i]));
    });
    secLevels.appendChild(set);
    lvRefs.buys = el('div'); lvRefs.sells = el('div');
    secLevels.appendChild(el('div', { class: 'grd-ladders' }, [el('div', {}, [el('h3', { text: 'Buys, highest first' }), lvRefs.buys]), el('div', {}, [el('h3', { text: 'Sells, lowest first' }), lvRefs.sells])]));
    lvRefs.vp = el('p', { class: 'grd-note grd-vp' }); secLevels.appendChild(lvRefs.vp);
    lvRefs.out = el('textarea', { readonly: 'readonly' });
    secLevels.appendChild(el('details', {}, [el('summary', { text: 'These levels as data' }), el('p', { class: 'grd-note', text: 'What a practice run or the bot would read. Nothing is sent anywhere from this page.' }), lvRefs.out]));
    liveLevels();
  }
  function liveLevels() {
    if (!lvRefs) return;
    var lv = levelsNow(), lad = ladder(lv), plan = S.plan[S.coin];
    ['top', 'bottom', 'brk'].forEach(function (k) {
      var typed = plan[k] !== '' && num(plan[k]) !== null;
      lvRefs[k].input.placeholder = lv[k] === null ? 'no line' : money(lv[k]);
      lvRefs[k].from.textContent = typed ? 'typed by you' : lv[k] === null ? (k === 'brk' ? 'mark a line as "break"' : 'needs a line ' + (k === 'top' ? 'above' : 'below') + ' the price') : 'from: ' + lv.from[k];
    });
    if (lv.px === null) lvRefs.summary.textContent = 'Waiting for the price.';
    else if (lv.top !== null && lv.bottom !== null && lv.top > lv.bottom) lvRefs.summary.textContent = 'Price ' + money(lv.px) + '. The range is ' + money(lv.top - lv.bottom) + ' wide (' + ((lv.top / lv.bottom - 1) * 100).toFixed(2) + '%). Price sits ' + Math.round((lv.px - lv.bottom) / (lv.top - lv.bottom) * 100) + '% of the way up.';
    else lvRefs.summary.textContent = 'Price ' + money(lv.px) + '. Draw a support below and a resistance above the price to get a range.';
    function list(box, arr, word) {
      box.textContent = '';
      if (!arr.length) { box.appendChild(el('p', { class: 'grd-empty', text: 'No range yet.' })); return; }
      box.appendChild(el('table', {}, [el('tbody', {}, arr.map(function (r, i) { return el('tr', {}, [el('td', { text: word + (i + 1) }), el('td', { class: 'grd-num', text: money(r.p) }), el('td', { class: 'grd-num', text: r.pct.toFixed(r.pct < 10 ? 2 : 1) + '%' })]); }))]));
    }
    list(lvRefs.buys, lad.buys, 'B'); list(lvRefs.sells, lad.sells, 'S');
    lvRefs.vp.textContent = '';
    if (S.showVP && vpNodes.length) {
      lvRefs.vp.appendChild(document.createTextNode('Most-traded prices in this view: '));
      vpNodes.forEach(function (n) { lvRefs.vp.appendChild(document.createTextNode(money(n.p))); lvRefs.vp.appendChild(btn('Add', false, function () { remember(); var l = { id: uid(), label: 'volume', role: 'level', flat: true, tf: S.tf, a: { t: Math.round(Date.now() / 1000), p: Math.round(n.p * 100) / 100 } }; lines().push(l); S.sel = l.id; touch(); renderAll(); })); lvRefs.vp.appendChild(document.createTextNode('  ')); });
    }
    lvRefs.out.value = JSON.stringify({ coin: S.coin, asOf: etString(Date.now() / 1000) + ' ET', price: lv.px, top: lv.top, bottom: lv.bottom, breakBelow: lv.brk,
      buys: lad.buys.map(function (b) { return { price: Math.round(b.p * 100) / 100, percentOfMoney: Math.round(b.pct * 100) / 100 }; }),
      sells: lad.sells.map(function (s) { return { price: Math.round(s.p * 100) / 100, percentOfHolding: Math.round(s.pct * 100) / 100 }; }),
      lines: lines().map(function (l) { return { name: l.label, kind: l.role, priceNow: Math.round(valAt(l, Date.now() / 1000) * 100) / 100, perDay: Math.round(slopePerDay(l) * 100) / 100 }; }) }, null, 1);
  }

  // ------------------------------------------------------------------ save and load (the site keeps a dated copy of every change)
  var saveTimer = null, noStorage = false, unlogged = false;
  function scheduleSave() { unlogged = true; clearTimeout(saveTimer); saveTimer = setTimeout(save, 4000); }
  function save(leaving) {
    clearTimeout(saveTimer);
    if (!CFG.rest || noStorage) { setStatus('Kept in this browser only'); return; }
    var headers = { 'Content-Type': 'application/json' }, k; for (k in HDR) headers[k] = HDR[k];
    fetch(CFG.rest + 'state' + (leaving === true ? '?log=1' : ''), { method: 'POST', credentials: 'same-origin', keepalive: leaving === true, headers: headers, body: JSON.stringify({ lines: S.lines, plan: S.plan, ui: { coin: S.coin, tf: S.tf } }) })
      .then(function (r) { if (r.status === 503) { noStorage = true; throw new Error('the site has no storage for the desk yet'); } if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { S.dirty = false; if (j && j.logged) unlogged = false; setStatus('Saved ' + etString(Date.now() / 1000).slice(11) + ' ET'); })
      .catch(function (e) { setStatus('Could not save (' + e.message + '). Kept in this browser.'); });
  }
  // leaving the page: save now, and ask the site for a dated copy of what was drawn
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && (S.dirty || unlogged)) save(true); });
  function adopt(state) {
    if (!state) return;
    ['ETH', 'BTC'].forEach(function (c) {
      if (state.lines && Array.isArray(state.lines[c])) S.lines[c] = state.lines[c].filter(function (l) { return l && l.a && isFinite(l.a.p); });
      if (state.plan && state.plan[c]) { var d = defPlan(), k; for (k in d) if (state.plan[c][k] !== undefined && state.plan[c][k] !== null) d[k] = state.plan[c][k]; S.plan[c] = d; }
    });
    if (state.ui) { if (COINS[state.ui.coin]) S.coin = state.ui.coin; if (TF[state.ui.tf]) S.tf = state.ui.tf; }
  }
  function load() {
    var backup = null; try { backup = JSON.parse(localStorage.getItem('grd-backup') || 'null'); } catch (e) {}
    if (!CFG.rest) { adopt(backup); return Promise.resolve(); }
    return fetchJson(CFG.rest + 'state', { credentials: 'same-origin', headers: HDR }).then(function (r) { if (r && r.storage === false) { noStorage = true; setStatus('Kept in this browser only (the site has no storage for the desk yet)'); } adopt(r && r.state ? r.state : backup); }, function () { adopt(backup); setStatus('Could not load saved lines. Showing this browser\'s copy.'); });
  }

  // ------------------------------------------------------------------ the practice run (pretend money; the rules are in desk-core.js)
  var secPractice = el('section', { class: 'grd-practice' }), practiceBusy = false, practiceLast = null, practiceHave = {};
  root.appendChild(secPractice);
  function loadRange(coin, g, from, to) {            // every candle of size g between two moments
    var chain = Promise.resolve(), a;
    for (a = Math.floor(from / g) * g; a < to; a += 300 * g) (function (start) {
      chain = chain.then(function () { return fetchCandles(COINS[coin], g, start, Math.min(start + 300 * g, to + g)).then(function (rows) { absorb(coin, g, rows); }); });
    })(a);
    return chain;
  }
  function runPractice() {
    if (practiceBusy) return;
    practiceBusy = true; renderPractice(null, 'Working it out…');
    var getLog = CFG.rest ? fetchJson(CFG.rest + 'log', { credentials: 'same-origin', headers: HDR }) : Promise.resolve({ log: [], storage: false });
    getLog.then(function (r) {
      var log = (r && r.log) || [], now = Math.floor(Date.now() / 1000), results = [], chain = Promise.resolve();
      Object.keys(COINS).forEach(function (coin) {
        var snaps = log.map(function (e) { return { t: e.t, lines: (e.lines && e.lines[coin]) || [], plan: (e.plan && e.plan[coin]) || defPlan() }; }), first = null, i;
        for (i = 0; i < snaps.length; i++) if (snaps[i].lines.length) { first = snaps[i].t; break; }
        chain = chain.then(function () {
          if (first === null) { results.push(CORE.practice({ coin: coin, snapshots: snaps, candles: [] })); return null; }
          var from = Math.max(first - 900, now - 60 * 86400), have = practiceHave[coin], known = have && have.from <= from;
          return loadRange(coin, 300, known ? have.to - 900 : from, now).then(function () {
            practiceHave[coin] = { from: known ? have.from : from, to: now };
            results.push(CORE.practice({ coin: coin, snapshots: snaps, candles: series(coin, '5m').filter(function (c) { return c.t >= from; }) }));
          });
        });
      });
      return chain.then(function () { practiceBusy = false; renderPractice(results, r && r.storage === false ? 'The site has no storage for the desk, so there are no dated drawings to run on.' : null); draw(); });
    }).catch(function (e) { practiceBusy = false; renderPractice(null, 'Could not run it (' + e.message + ').'); });
  }
  function signed(x) { return (x >= 0 ? '+' : '−') + money(Math.abs(x)); }
  function cells(tag, arr) { return el('tr', {}, arr.map(function (c, i) { return el(tag, { class: i ? 'grd-num' : null, text: c }); })); }
  function renderPractice(results, message) {
    if (results) practiceLast = results;
    secPractice.textContent = '';
    secPractice.appendChild(el('h2', { text: 'Practice run' }));
    secPractice.appendChild(el('p', { class: 'grd-note', text: 'Pretend money: $10,000 for each coin, trading the levels above over real prices since your first saved drawing. It uses your lines as they were saved at each moment, never later ones. Nothing here is real, and nothing is sent to the bot.' }));
    var again = btn('Run again', false, runPractice); again.disabled = practiceBusy;
    secPractice.appendChild(el('p', { class: 'grd-note' }, [again, '  ', message || (practiceLast ? 'Worked out at ' + etString(Date.now() / 1000).slice(11) + ' ET.' : '')]));
    (practiceLast || []).forEach(function (r) {
      var t = r.totals;
      secPractice.appendChild(el('h3', { text: r.coin }));
      if (t.days) {
        secPractice.appendChild(el('p', {}, ['Banked ' + signed(t.banked) + ' (' + t.bankedPct.toFixed(2) + '% of the money) over ' + t.days + (t.days === 1 ? ' day' : ' days') + ': ' + t.avgDayPct.toFixed(2) + '% a day on average. The 0.5% goal was met on ' + t.goalDays + ' of ' + t.days + '. ' +
          (t.units > 0 ? 'It holds ' + t.holdingPct.toFixed(1) + '% of the money in ' + r.coin + ' at an average of ' + money(t.avgCost) + ' (price ' + money(t.price) + '), ' + signed(t.paper) + ' on paper. ' : 'It holds nothing right now. ') +
          'All told it is worth ' + money(t.worth) + ' (' + (t.worthPct >= 0 ? '+' : '−') + Math.abs(t.worthPct).toFixed(2) + '%).']));
        var body = el('tbody');
        r.days.slice(-30).reverse().forEach(function (d) { body.appendChild(cells('td', [d.date, String(d.buys), String(d.sells), String(d.cuts), signed(d.banked), d.bankedPct.toFixed(2) + '%', d.goal ? 'met' : '–', d.holdingPct.toFixed(1) + '%', signed(d.paper), money(d.worth)])); });
        secPractice.appendChild(el('div', { class: 'grd-scroll' }, [el('table', {}, [el('thead', {}, [cells('th', ['Day (New York)', 'Buys', 'Sells', 'Cuts', 'Banked', 'Of the money', '0.5% goal', 'Held at the close', 'Open pieces, on paper', 'Worth'])]), body])]));
        if (r.trades.length) {
          var tb = el('tbody');
          r.trades.slice(-12).reverse().forEach(function (x) {
            var what = x.kind === 'buy' ? 'Bought' : x.kind === 'sell' ? 'Sold' : x.kind === 'cut' ? 'Cut (break)' : x.kind === 'resume' ? 'Back in: new drawing' : 'Standing aside (break)';
            tb.appendChild(cells('td', [etString(x.t).slice(5), what, x.tag, money(x.px), x.usd ? money(x.usd) : '–', x.kind === 'sell' || x.kind === 'cut' ? signed(x.pnl) : '–', x.kind === 'buy' || x.kind === 'sell' ? (x.resting ? 'resting order' : 'at the open, 0.05% fee') : '–']));
          });
          secPractice.appendChild(el('details', {}, [el('summary', { text: 'Latest moves (' + Math.min(12, r.trades.length) + ' of ' + r.trades.length + ')' }), el('div', { class: 'grd-scroll' }, [el('table', {}, [el('thead', {}, [cells('th', ['When', 'What', 'Level', 'Price', 'Amount', 'Profit', 'How'])]), tb])])]));
        }
      }
      if (r.notes.length) secPractice.appendChild(el('ul', {}, r.notes.map(function (n) { return el('li', { text: n }); })));
    });
  }

  // ------------------------------------------------------------------ go
  function renderAll() { renderBar(); setHint(); renderLines(); renderLevels(); draw(); }
  function tick() { draw(); liveCells(); liveLevels(); }
  window.addEventListener('resize', function () { size(); draw(); });
  size();
  load().then(function () { resetView(); renderAll(); ensureData(); setInterval(loadLatest, 15000); setInterval(tick, 5000); runPractice(); setInterval(runPractice, 300000); });
})();
