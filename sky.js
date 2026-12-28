/* The weather over the map, from the mission's file (a recording has none): cloud, the more
 * the worse it is, drifting with the wind, and rain under the worst of it. Drawn under the
 * units, each look's own way (its sky, in its file). How much there is and which way it goes
 * are the mission's; where each cloud is isn't known, so that's only scenery.
 *
 * It goes by the recording's time, so pausing, winding back and videos all work.
 *
 * window.Sky = { draw(env, sky, { size, since, pitch, fade }), clouds(weather), STYLES }
 */
(function () {
  'use strict';
  const MOST = 30, R = 100, KINDS = 4;   // clouds at the worst; a stamp's half width, and how many different ones
  const STYLES = Looks.drawings('sky');
  function dice(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // How many clouds, and how many of them have rain, for how bad the weather is (0 to 1)
  function clouds(w) {
    w = Math.max(0, Math.min(1, w || 0));
    const n = Math.round(MOST * w);
    return { n, wet: Math.round(n * Math.max(0, Math.min(1, (w - 0.65) / 0.35))) };
  }
  // Where they are: scattered evenly, the same each time
  const FIELD = Array.from({ length: MOST }, (_, i) => ({ u: (i * 0.754877 + 0.21) % 1, v: (i * 0.56984 + 0.4) % 1, r: 5200 + ((i * 7919) % 100) * 46, kind: i % KINDS }));

  // Each kind is drawn once for a look, and stamped
  let stamps = null, key = '';
  function make(look, kind, rain) {
    const cv = document.createElement('canvas'); cv.width = cv.height = R * 2.6;
    const c = cv.getContext('2d'), rnd = dice(kind * 977 + 31), puffs = [[0, 0, 44]];
    for (let i = 0; i < 6; i++) { const a = (i + rnd() * 0.7) / 6 * Math.PI * 2, d = 30 + rnd() * 20; puffs.push([Math.cos(a) * d * 1.25, Math.sin(a) * d * 0.8, 24 + rnd() * 16]); }
    c.translate(cv.width / 2, cv.height / 2);
    // how far into the cloud a place is: 0 or less outside, 1 at the thickest
    const deep = (x, y) => puffs.reduce((m, [a, b, r]) => Math.max(m, 1 - Math.hypot(x - a, y - b) / r), -1);
    STYLES[look.sky || 'shade'](c, { puffs, deep, rain, rnd, ui: look.ui, rgba: Wire.rgba,
      // the line round all of it, k its size, filled inside
      round(g, k, fill, line, w) {
        const o = document.createElement('canvas'); o.width = o.height = cv.width; const q = o.getContext('2d'); q.translate(cv.width / 2, cv.height / 2);
        const disc = (d) => { q.beginPath(); for (const [x, y, r] of puffs) { q.moveTo(x * k + r * k + d, y * k); q.arc(x * k, y * k, r * k + d, 0, Math.PI * 2); } q.fill(); };
        q.fillStyle = line; disc(0); q.globalCompositeOperation = 'source-in'; q.fillRect(-200, -200, 400, 400);
        q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#000'; disc(-w); q.globalCompositeOperation = 'destination-over'; q.fillStyle = fill; disc(-w);
        g.drawImage(o, -cv.width / 2, -cv.height / 2);
      },
      streaks(g, col, w) {
        g.strokeStyle = col; g.lineWidth = w; g.beginPath();
        for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 170, y = (rnd() - 0.5) * 130; if (deep(x, y) > 0.12) { g.moveTo(x, y + 12); g.lineTo(x - 5, y + 27); } }
        g.stroke();
      },
    });
    return cv;
  }

  function draw(env, sky, o) {
    const { n, wet } = clouds(sky.weather), size = o.size;
    if (!n || !size || o.fade <= 0) return;
    const { ctx, P, look, E } = env, k = look.sky + look.ui.bg + look.ui.ui;
    if (k !== key) { key = k; stamps = new Map(); }
    const DEG = Wire.DEG, W = size[0] * 1.3, H = size[1] * 1.3, a = ((sky.windFrom || 0) + 180) * Math.PI / 180, far = (sky.wind || 0) * o.since;
    const dx = Math.sin(a) * far / W, dy = Math.cos(a) * far / H, z = look.flat ? 0 : (sky.cloud || 0) * E, lie = Math.max(0.35, Math.cos(o.pitch)), wrap = (v) => v - Math.floor(v);
    ctx.save();
    for (let i = 0; i < n; i++) {
      const f = FIELD[i], u = wrap(f.u + dx), v = wrap(f.v + dy), lon = (u - 0.5) * W / DEG, lat = (v - 0.5) * H / DEG, p = P(lon, lat, z);
      if (!p[2]) continue;
      const e = P(lon + f.r / DEG, lat, z), s = P(lon, lat + f.r / DEG, z), r = Math.max(Math.hypot(e[0] - p[0], e[1] - p[1]), Math.hypot(s[0] - p[0], s[1] - p[1])) * 1.3;
      if (!(r > 3) || p[0] < -r || p[1] < -r || p[0] > innerWidth + r || p[1] > innerHeight + r) continue;
      // (it comes and goes at the edges of the map, and thins as you go in close, under it)
      const edge = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 9), close = Math.max(0, Math.min(1, (2400 - r) / 1600));
      ctx.globalAlpha = edge * close * o.fade;
      if (ctx.globalAlpha < 0.02) continue;
      const id = f.kind + (i < wet ? 'r' : ''); let st = stamps.get(id);
      if (!st) stamps.set(id, st = make(look, f.kind, i < wet));
      ctx.drawImage(st, p[0] - r, p[1] - r * lie, r * 2, r * 2 * lie);
    }
    ctx.restore();
  }

  window.Sky = { draw, clouds, STYLES };
})();
