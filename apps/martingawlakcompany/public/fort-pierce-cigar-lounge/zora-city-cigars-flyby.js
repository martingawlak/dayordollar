/* A lit Zora City cigar drifts across the screen, once, when the first photo scrolls into view.
   Skipped for people who ask their device for less motion. */
(function () {
  var photo = document.querySelector('#room img');
  if (!photo || !window.IntersectionObserver || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  var FLIGHT = 6.4, color = new Image(), maps = new Image(), started = false;
  function fetchArt() { if (!color.src) { color.src = 'img/zora-city-cigars-wrapper-band-ash.webp'; maps.src = 'img/zora-city-cigars-surface.webp'; } }

  var near = new IntersectionObserver(function (e) {
    if (e[0].isIntersecting) { near.disconnect(); fetchArt(); }
  }, { rootMargin: '900px 0px' });
  near.observe(photo);
  var seen = new IntersectionObserver(function (e) {
    if (!e[0].isIntersecting || started) return;
    started = true; seen.disconnect();
    fetchArt(); Promise.all([color.decode(), maps.decode()]).then(fly).catch(function () {});
  }, { threshold: 0.4 });
  seen.observe(photo);

  /* Sound: only for people who already have the page's music on. */
  var ac = null, button = document.getElementById('pause'), song = document.getElementById('song');
  function soundOn() { return button && button.dataset.on === '1' && song && !song.paused; }
  function wake() { // phones only allow sound that starts from a tap
    var A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    if (!ac) ac = new A();
    if (button.dataset.on === '1') ac.resume(); else ac.suspend();
  }
  if (button) button.addEventListener('click', wake);
  document.addEventListener('songstart', wake);
  function score(ac, out, t0) { // whoosh passing left to right, ember crackle, glitter chimes
    var rate = ac.sampleRate, n = Math.round(rate * FLIGHT), buf = ac.createBuffer(1, n, rate), d = buf.getChannelData(0), i, low = 0;
    for (i = 0; i < n; i++) { low = 0.96 * low + 0.04 * (Math.random() * 2 - 1); d[i] = low * 4; }
    var air = ac.createBufferSource(), band = ac.createBiquadFilter(), g = ac.createGain(), pan = ac.createStereoPanner ? ac.createStereoPanner() : null, end = t0 + FLIGHT, mid = t0 + FLIGHT / 2;
    air.buffer = buf; band.type = 'bandpass'; band.Q.value = 0.8;
    band.frequency.setValueAtTime(260, t0); band.frequency.linearRampToValueAtTime(950, t0 + 1.3); band.frequency.linearRampToValueAtTime(420, mid); band.frequency.linearRampToValueAtTime(1100, end - 1.1); band.frequency.linearRampToValueAtTime(240, end);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.3, t0 + 1.2); g.gain.linearRampToValueAtTime(0.09, mid); g.gain.linearRampToValueAtTime(0.32, end - 1); g.gain.linearRampToValueAtTime(0, end);
    air.connect(band); band.connect(g);
    if (pan) { pan.pan.setValueAtTime(-0.8, t0); pan.pan.linearRampToValueAtTime(0.8, end); g.connect(pan); pan.connect(out); } else g.connect(out);
    air.start(t0); air.stop(end);
    var tick = ac.createBuffer(1, Math.round(rate * 0.012), rate), e = tick.getChannelData(0);
    for (i = 0; i < e.length; i++) e[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / e.length, 5);
    for (i = 0; i < 26; i++) { var c = ac.createBufferSource(), cg = ac.createGain(); c.buffer = tick; c.playbackRate.value = 0.5 + Math.random(); cg.gain.value = 0.02 + 0.07 * Math.random(); c.connect(cg); cg.connect(out); c.start(t0 + 0.9 + Math.random() * (FLIGHT - 2)); }
    var notes = [1174.7, 1318.5, 1480, 1760, 1975.5, 2349.3, 2637]; // D major pentatonic
    for (i = 0; i < 17; i++) {
      var at = t0 + 0.7 + i * 0.32 + Math.random() * 0.16, o = ac.createOscillator(), og = ac.createGain(), v = 0.013 + Math.random() * 0.016;
      o.frequency.value = notes[Math.floor(Math.random() * notes.length)] * (Math.random() < 0.3 ? 2 : 1);
      og.gain.setValueAtTime(0, at); og.gain.linearRampToValueAtTime(v, at + 0.008); og.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
      o.connect(og); og.connect(out); o.start(at); o.stop(at + 1.15);
    }
  }
  function playSound() {
    if (!soundOn()) return;
    var A = window.AudioContext || window.webkitAudioContext; if (!ac && A) ac = new A();
    if (ac && ac.state !== 'closed') { var m = ac.createGain(); m.gain.value = 0.8; m.connect(ac.destination); score(ac, m, ac.currentTime + 0.05); }
  }
  document.addEventListener('visibilitychange', function () { if (ac) { if (document.hidden) ac.suspend(); else if (soundOn() || button.dataset.on === '1') ac.resume(); } });

  function dot(rgb) { // a soft puff
    var c = document.createElement('canvas'), g, x; c.width = c.height = 64; x = c.getContext('2d');
    g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(' + rgb + ',1)'); g.addColorStop(0.35, 'rgba(' + rgb + ',.45)'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c;
  }

  /* The cigar itself: a real 3D shape (WebGL2), lit from the upper left. Returns null if the browser can't. */
  function model(color, maps) {
    var cv = document.createElement('canvas'), g = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!g) return null;
    var LEN = 2, RAD = 0.119, N = 120, A = 72, P = [], I = [], i, j, x, r, slope;
    function radius(s) { var c = 0.128, q = Math.max(0, (s - (LEN - c)) / c); return RAD * (0.955 + 0.045 * Math.min(1, s / 0.5)) * Math.pow(Math.max(0, 1 - Math.pow(q, 2.7)), 1 / 2.7); }
    // position 3, normal 3, texture 2; rows run foot face, then along the body to the rounded cap
    function row(s, r, nx, u) { for (j = 0; j <= A; j++) { var a = j / A * 2 * Math.PI - Math.PI, y = Math.sin(a), z = Math.cos(a), k = Math.sqrt(1 - nx * nx); P.push(s - 1, -y * r, z * r, nx, -y * k, z * k, u, j / A); } }
    for (i = 0; i <= 8; i++) row(0.012 * (1 - i / 8), radius(0) * i / 8, -0.995, 0.012 + 0.05 * (1 - i / 8));
    for (i = 0; i <= N; i++) { x = i / N; x = x < 0.7 ? x / 0.7 * 0.92 : 0.92 + 0.08 * Math.sin((x - 0.7) / 0.3 * Math.PI / 2); r = radius(x * LEN); slope = (radius(Math.min(LEN, x * LEN + 0.0015)) - radius(x * LEN - 0.0015)) / 0.003; row(x * LEN, r, Math.min(0.999, -slope / Math.sqrt(1 + slope * slope)), x); }
    for (i = 0; i < N + 9; i++) for (j = 0; j < A; j++) { var o = i * (A + 1) + j; I.push(o, o + 1, o + A + 1, o + 1, o + A + 2, o + A + 1); }
    var vs = '#version 300 es\nin vec3 p,n;in vec2 t;uniform mat3 R;uniform vec2 asp;out vec3 N,X,U,Q;out vec2 T;void main(){Q=R*p;N=R*n;X=R*vec3(1,0,0);U=cross(N,X);T=t;float d=4.2-Q.z;gl_Position=vec4(Q.x*asp.x*4.2,Q.y*asp.y*4.2,-(d-4.2)*.3,d);gl_Position.z=(d-4.2)*.5*d/2.;}';
    var fs = '#version 300 es\nprecision highp float;in vec3 N,X,U,Q;in vec2 T;uniform sampler2D C,M;uniform float glow;out vec4 o;void main(){' +
      'vec3 c=pow(texture(C,T).rgb,vec3(2.2));float v=clamp(fract(T.y),.002,.998)*.5;vec2 b=(texture(M,vec2(T.x,v)).rg-.502)*2.5;vec3 m=texture(M,vec2(T.x,v+.5)).rgb;' +
      'vec3 n0=normalize(N),x=normalize(X-n0*dot(X,n0)+1e-4),y=normalize(cross(n0,x)),n=normalize(n0+x*b.x-y*b.y),e=normalize(vec3(0,0,4.2)-Q);' +
      'vec3 l=normalize(vec3(-.3,.75,.62)),h=normalize(l+e),l2=normalize(vec3(.6,-.7,.4)),l3=normalize(vec3(.7,.35,-.35));' +
      'float d=max(dot(n,l),0.),s=max(dot(n,h),0.),rim=pow(1.-max(dot(n,e),0.),3.);' +
      'vec3 k=c*(.2+.1*max(n.y,0.)+1.3*d+vec3(.24,.19,.14)*max(dot(n,l2),0.)+.5*max(dot(n,l3),0.));' +
      'k+=vec3(1,.93,.82)*m.b*(.2*pow(s,24.)+.09*pow(s,90.))+c*rim*.5;' +
      'vec3 f=reflect(-e,n);float v2=.3+1.6*exp(-pow((f.y-.62)/.2,2.))+.8*exp(-pow((f.y+.5+.3*f.x)/.16,2.))+.9*exp(-pow((f.x-.55)/.12,2.));' +
      'k=mix(k,vec3(1,.7,.25)*v2*.62+k*.35,m.r);k+=vec3(2.6,.55,.06)*m.g*1.5*glow;k=1.-exp(-k*1.6);o=vec4(pow(k,vec3(1./2.2)),1);}';
    function sh(t, src) { var z = g.createShader(t); g.shaderSource(z, src); g.compileShader(z); return z; }
    var pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, vs)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, fs));
    ['p', 'n', 't'].forEach(function (a, q) { g.bindAttribLocation(pr, q, a); }); g.linkProgram(pr); if (!g.getProgramParameter(pr, g.LINK_STATUS)) return null; g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array(P), g.STATIC_DRAW);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), g.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(function (a) { g.enableVertexAttribArray(a[0]); g.vertexAttribPointer(a[0], a[1], g.FLOAT, false, 32, a[2]); });
    var ani = g.getExtension('EXT_texture_filter_anisotropic');
    [color, maps].forEach(function (im, q) {
      g.activeTexture(g.TEXTURE0 + q); g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im); g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      if (ani) g.texParameterf(g.TEXTURE_2D, ani.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    });
    var at = function (n) { return g.getUniformLocation(pr, n); }, uR = at('R'), uA = at('asp'), uG = at('glow'); g.uniform1i(at('C'), 0); g.uniform1i(at('M'), 1);
    g.enable(g.DEPTH_TEST); g.clearColor(0, 0, 0, 0);
    return {
      cv: cv, size: function (w, h) { cv.width = Math.round(w); cv.height = Math.round(h); g.viewport(0, 0, cv.width, cv.height); },
      // roll about its own length, then turn (yaw), then tilt; span = canvas width in cigar lengths
      draw: function (yaw, tilt, roll, glow, span, ratio) {
        var a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(tilt), d = Math.sin(tilt), e = Math.cos(roll), f = Math.sin(roll);
        // columns of Rz(tilt) * Ry(yaw) * Rx(roll)
        g.uniformMatrix3fv(uR, false, [c * a, d * a, -b, c * b * f - d * e, d * b * f + c * e, a * f, c * b * e + d * f, d * b * e - c * f, a * e]);
        g.uniform2f(uA, 1 / span, ratio / span); g.uniform1f(uG, glow);
        g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.drawElements(g.TRIANGLES, I.length, g.UNSIGNED_SHORT, 0);
        var z = b, w = 4.2 / (4.2 - z); return { x: -c * a * w, y: d * a * w, w: w }; // where the lit end lands, in half-lengths from the middle
      }
    };
  }

  function fly() {
    var body = model(color, maps); if (!body) return;
    var cv = document.createElement('canvas'), c = cv.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 2), W, H;
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none';
    document.body.appendChild(cv);
    function size() { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
    size(); addEventListener('resize', size);
    var len = Math.min(W * 0.84, 800), tall = len * 0.13, k = Math.max(len / 820, 0.5), SPAN = 1.5, RATIO = 1.5; // drawing box: 1.5 lengths wide, 1 tall
    body.size(len * SPAN * dpr, len * SPAN / RATIO * dpr);
    var puff = dot('232,229,224'), wisps = [[], [], []], bits = [], t = 0, last = 0, debt = 0, gdebt = 0;

    function pose(s) {
      var p = s / FLIGHT, z = 2 * p - 1;
      return { x: W / 2 + (0.36 * z + 0.64 * z * z * z) * (W / 2 + len * 0.62),
        y: H * (0.5 - 0.13 * z) + Math.sin(s * 1.9) * 13 * k + Math.sin(s * 3.1 + 1) * 4 * k,
        yaw: -0.98 * z + 0.1 * Math.sin(s * 1.7), tilt: 0.13 + 0.09 * Math.sin(s * 1.45 + 0.4) + 0.02 * Math.sin(s * 3.7),
        roll: 0.12 - 2.3 * z * z * z - 0.25 * z, zoom: 1.08 - 0.3 * z * z };
    }
    function wind(x, y, s) { // slow swirls riding on a breeze that comes in gusts
      var a = x * 0.0085 / k, b = y * 0.011 / k, g = 0.6 + 0.4 * Math.sin(s * 1.3), m = Math.cos(b * 3.9 - a * 1.3 + s * 1.6), n = Math.sin(a * 3.6 + b + s * 1.4);
      return [(24 * g + 32 * Math.sin(b * 1.7 + s * 0.9) + 20 * m - 8 * n) * k, (-40 + 30 * Math.cos(a * 1.5 - s * 0.8) + 5 * m + 22 * n) * k];
    }
    function frame(now) {
      var dt = last ? Math.min((now - last) / 1000, 0.04) : 0.016; last = now; t += dt;
      var o = pose(t), flying = t < FLIGHT, i, j, q, w, size2 = len * o.zoom, fx = 0, fy = 0, end;
      if (flying) { end = body.draw(o.yaw, o.tilt, o.roll, 0.85 + 0.2 * Math.sin(t * 5) + 0.1 * Math.sin(t * 13), SPAN, RATIO); fx = o.x + end.x * size2 / 2; fy = o.y + end.y * size2 / 2; }
      var cos = end ? -end.x : 1, sin = end ? -end.y : 0;
      if (flying) {
        for (debt += dt * 75; debt > 1; debt--) for (j = 0; j < 3; j++)
          wisps[j].push({ x: fx, y: fy + (j - 1) * tall * 0.2 + Math.sin(t * (5 + j * 2.3) + j * 2) * tall * 0.1, t: 0, l: 2.5 + j * 0.45, n: 0.7 + 0.3 * Math.sin(t * 7 + j * 4) });
        for (gdebt += dt * (W < 700 ? 38 : 75); gdebt > 1; gdebt--) {
          q = Math.random() - 0.5;
          bits.push({ x: o.x + cos * q * len, y: o.y + sin * q * len + (Math.random() - 0.5) * tall * 1.5, vx: 25 + Math.random() * 60, vy: -28 + Math.random() * 40,
            r: (W < 700 ? 0.4 : 0.7) + Math.pow(Math.random(), 2) * 1.3, t: 0, l: 1.5 + Math.random() * 1.7, s: 3 + Math.random() * 6, f: Math.random() * 6.3, gold: Math.random() < 0.62 });
        }
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);

      for (j = 0; j < 3; j++) {
        var line = wisps[j]; while (line.length && line[0].t > line[0].l) line.shift();
        for (i = 0; i < line.length; i++) {
          q = line[i]; q.t += dt; w = wind(q.x, q.y + j * 37, t); var u = Math.min(1, q.t * 2.2); q.x += w[0] * u * dt; q.y += w[1] * u * dt;
          var n = line[i + 1], age = Math.min(1, q.t / q.l), d = (7 + 46 * Math.pow(age, 1.2)) * k, dx = n ? n.x - q.x : 0, dy = n ? n.y - q.y : 0, gap = Math.sqrt(dx * dx + dy * dy);
          c.globalAlpha = Math.max(0, Math.min(1, q.t * 7) * Math.pow(1 - age, 1.6) * 0.5 * q.n * Math.min(1, gap * 3 / d));
          var L = Math.max(d, gap * 2.6);
          c.save(); c.translate(q.x + dx / 2, q.y + dy / 2); if (gap > 0.5) c.rotate(Math.atan2(dy, dx)); c.drawImage(puff, -L / 2, -d / 2, L, d); c.restore();
        }
      }
      c.globalAlpha = 1;
      if (flying) {
        c.drawImage(body.cv, o.x - size2 * SPAN / 2, o.y - size2 * SPAN / RATIO / 2, size2 * SPAN, size2 * SPAN / RATIO);
      }
      for (i = bits.length; i--;) {
        q = bits[i]; q.t += dt; if (q.t > q.l) { bits.splice(i, 1); continue; }
        w = wind(q.x, q.y, t); q.vy += 16 * dt; q.x += (q.vx * 0.6 + w[0] * 0.7) * dt; q.y += (q.vy + (w[1] + 34 * k) * 0.6) * dt;
        var turn = Math.cos(q.t * q.s + q.f), hit = Math.pow(Math.abs(turn), 7), fade = Math.min(1, q.t * 5) * Math.min(1, (q.l - q.t) * 2);
        c.save(); c.translate(q.x, q.y); c.rotate(q.f + q.t); c.globalAlpha = fade * (0.28 + 0.72 * hit);
        c.fillStyle = q.gold ? (hit > 0.5 ? '#ffe9a8' : '#d3a03a') : (hit > 0.5 ? '#ffffff' : '#aeb6c0');
        c.fillRect(-q.r, -q.r * Math.max(0.2, Math.abs(turn)), q.r * 2, q.r * 2 * Math.max(0.2, Math.abs(turn)));
        if (hit > 0.8 && q.r > 0.9) { c.globalAlpha = fade * (hit - 0.8) * 4; c.fillRect(-q.r * 3.6, -0.35, q.r * 7.2, 0.7); c.fillRect(-0.35, -q.r * 3.6, 0.7, q.r * 7.2); }
        c.restore();
      }
      if (flying || bits.length || wisps[0].length || wisps[1].length || wisps[2].length) requestAnimationFrame(frame);
      else { removeEventListener('resize', size); cv.remove(); var x = body.cv.getContext('webgl2').getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    }
    playSound(); requestAnimationFrame(frame);
  }
})();
