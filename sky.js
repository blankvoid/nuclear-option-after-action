/* The weather over the map, from the mission's file (a recording has none): cloud, the more
 * the worse it is, drifting with the wind, and rain under the worst of it. Drawn under the
 * units, each look's own way (its sky, in its file). How much there is and which way it goes
 * are the mission's; where each cloud is isn't known, nor how tall, so that's only scenery.
 *
 * On a flat look a cloud is a drawing laid on the map. On a tilted one it can be solid: it
 * stands at the mission's height, over its shadow, with its rain falling to the ground. It's
 * made once for the way the map's turned, then stamped, so only turning the map costs more.
 *
 * It goes by the recording's time, so pausing, winding back and videos all work.
 *
 * window.Sky = { draw(env, sky, { size, since, pitch, fade, units, big }), clouds(weather), STYLES }
 */
(function () {
  'use strict';
  const MOST = 30, R = 100, KINDS = 4;   // clouds at the worst; a stamp's half width, and how many different ones
  const STYLES = Looks.drawings('sky');
  const TALL = 0.62, HALF = 120, FINE = 2;   // a solid cloud: how tall for its width; its picture's half width, and pixels to each unit of it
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
  let stamps = null, key = '', views = null, turned = '';
  function puffsOf(kind) {
    const rnd = dice(kind * 977 + 31), puffs = [[0, 0, 44]];
    for (let i = 0; i < 6; i++) { const a = (i + rnd() * 0.7) / 6 * Math.PI * 2, d = 30 + rnd() * 20; puffs.push([Math.cos(a) * d * 1.25, Math.sin(a) * d * 0.8, 24 + rnd() * 16]); }
    return { puffs, rnd };
  }
  // On a flat look, the outline a weather chart would give it: drawn out and uneven, no two
  // sides alike. field: how far in a place is (0 at the edge, 1 in the middle)
  function chartOf(kind) {
    const { puffs } = puffsOf(kind), rnd = dice(kind * 389 + 7), lean = (rnd() - 0.5) * 1.1, co = Math.cos(lean), si = Math.sin(lean), p = Array.from({ length: 6 }, () => rnd() * 6.283);
    const field = (x, y) => {
      const u = (x * co + y * si) * 0.92, v = (y * co - x * si) * 1.3; let f = 0;
      for (const [a, b, r] of puffs) f += Math.exp(-((u - a) ** 2 + (v - b) ** 2) / (r * r * 0.5));
      f += Math.min(1, f * 1.6) * (0.3 * Math.sin(u * 0.075 + p[0] + 1.4 * Math.sin(v * 0.05 + p[1])) + 0.2 * Math.sin(v * 0.13 + u * 0.06 + p[2]) + 0.12 * Math.sin(u * 0.21 - v * 0.11 + p[3]));   // (less of it further out, or there'd be crumbs)
      return Math.min(1, (f - 0.4) / 1.2) - Math.max(0, (Math.hypot(x, y) - 98) / 24);
    };
    return field;
  }
  // The lines round everywhere the field's over a level: closed, each a list of points
  function edges(field, level) {
    const G = 5, N = 26, next = new Map(), out = [], v = new Map(), at = (i, j) => { const k = i * 100 + j; if (!v.has(k)) v.set(k, field(i * G, j * G) - level); return v.get(k); };
    const cross = (i, j, k, l) => { const a = at(i, j), b = at(k, l), q = a / (a - b); return [(i + (k - i) * q) * G, (j + (l - j) * q) * G]; }, id = (p) => p[0].toFixed(3) + ',' + p[1].toFixed(3);
    for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], go = [], come = [];
      for (let e = 0; e < 4; e++) { const a = c[e], b = c[(e + 1) % 4], x = at(...a) > 0, y = at(...b) > 0; if (x !== y) (x ? go : come).push(cross(...(x ? a : b), ...(x ? b : a))); }   // (the same way round for both cells, so the ends meet)
      go.forEach((p, k) => next.set(id(p), [p, come[k]]));
    }
    while (next.size) {
      const l = []; let k = next.keys().next().value;
      while (next.has(k)) { const [p, q] = next.get(k); next.delete(k); l.push(p); k = id(q); }
      if (l.length > 24) out.push(l);
    }
    return out;
  }
  function sheet(w, h, k) {   // a canvas with 0, 0 in its middle, k pixels to a unit
    const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);
    return [cv, c];
  }
  // what a look draws one with: S
  function pens(look, puffs, rnd, rain, cv, more) {
    // how far into the cloud a place is: 0 or less outside, 1 at the thickest
    const deep = (x, y) => puffs.reduce((m, [a, b, r]) => Math.max(m, 1 - Math.hypot(x - a, y - b) / r), -1);
    return Object.assign({ puffs, deep, rain, rnd, ui: look.ui, rgba: Wire.rgba,
      // the line round all of it, k its size, filled inside
      round(g, k, fill, line, w) {
        const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const q = o.getContext('2d'); q.setTransform(g.getTransform());
        const disc = (d) => { q.beginPath(); for (const [x, y, r] of puffs) if (r * k + d > 0) { q.moveTo(x * k + r * k + d, y * k); q.arc(x * k, y * k, r * k + d, 0, Math.PI * 2); } q.fill(); };
        q.fillStyle = line; disc(0); q.globalCompositeOperation = 'source-in'; q.fillRect(-200, -200, 400, 400);
        q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#000'; disc(-w); q.globalCompositeOperation = 'destination-over'; q.fillStyle = fill; disc(-w);
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(o, 0, 0); g.restore();
      },
      streaks(g, col, w) {
        const inside = more && more.field ? more.field : deep; g.strokeStyle = col; g.lineWidth = w; g.beginPath();
        for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 170, y = (rnd() - 0.5) * 130; if (inside(x, y) > 0.12) { g.moveTo(x, y + 12); g.lineTo(x - 5, y + 27); } }
        g.stroke();
      },
    }, more);
  }
  function make(look, kind, rain) {
    const [cv, c] = sheet(R * 2.6, R * 2.6, 2), { puffs, rnd } = puffsOf(kind), field = chartOf(kind);
    const trace = (g, l) => { g.beginPath(); for (const e of l) { e.forEach((p, i) => { const q = e[(i + 1) % e.length], x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2; if (i) g.quadraticCurveTo(p[0], p[1], x, y); else g.moveTo(x, y); }); g.closePath(); } };
    STYLES[look.sky || 'shade'](c, pens(look, puffs, rnd, rain, cv, { field, edges: (level) => edges(field, level), trace }));
    return cv;
  }

  // A solid cloud: domes on a flat base, cut across into slices (a look's slice draws each, h
  // from 0 at the base to 1), or whatever its solid draws in the round
  const cut = (puffs, h) => puffs.map(([x, y, r]) => [x, y, r * Math.sqrt(Math.max(0, 1 - (h / r) ** 2))]).filter((p) => p[2] > 1);
  function slices(look, style, kind, rain) {
    const id = kind + (rain ? 'r' : ''); let l = stamps.get(id);
    if (l) return l;
    const { puffs } = puffsOf(kind), top = Math.max(...puffs.map((p) => p[2])) * 0.94;
    l = [];
    for (let i = 0; i < style.layers; i++) {
      const k = i / (style.layers - 1), at = cut(puffs, k * top), [cv, c] = sheet(R * 2.2, R * 2.2, 1.6);
      style.slice(c, pens(look, at, dice(kind * 131 + i * 17 + 5), rain, cv, { h: k }));
      l.push({ cv, up: k * top * TALL });
    }
    stamps.set(id, l); return l;
  }
  function solid(look, style, kind, rain, b, pitch) {
    const id = kind + (rain ? 'r' : ''); let cv = views.get(id), c;
    if (cv) return cv;
    [cv, c] = sheet(HALF * 2, HALF * 2, FINE);
    const co = Math.cos(b), si = Math.sin(b), lie = Math.cos(pitch), up = Math.sin(pitch);
    if (style.solid) {
      const { puffs, rnd } = puffsOf(kind);
      // (at: a place in the cloud, on the picture; back: how far off it is)
      style.solid(c, pens(look, puffs, rnd, rain, cv, { tall: TALL, at: (x, y, h) => [x * co + y * si, (y * co - x * si) * lie - h * TALL * up], back: (x, y) => x * si - y * co }));
    } else for (const s of slices(look, style, kind, rain)) {
      c.save(); c.transform(co, -si * lie, si, co * lie, 0, -s.up * up); c.drawImage(s.cv, -R * 1.1, -R * 1.1, R * 2.2, R * 2.2); c.restore();
    }
    views.set(id, cv); return cv;
  }
  function shadow(look, style, kind, b, pitch) {
    const id = 's' + kind; let cv = views.get(id), c, flat = stamps.get(id);
    if (cv) return cv;
    if (!flat) { const { puffs, rnd } = puffsOf(kind); let g; [flat, g] = sheet(R * 2.2, R * 2.2, 1); style.shadow(g, pens(look, puffs, rnd, false, flat)); stamps.set(id, flat); }
    [cv, c] = sheet(HALF * 2, HALF * 2, 1);
    c.transform(Math.cos(b), -Math.sin(b) * Math.cos(pitch), Math.sin(b), Math.cos(b) * Math.cos(pitch), 0, 0); c.drawImage(flat, -R * 1.1, -R * 1.1, R * 2.2, R * 2.2);
    views.set(id, cv); return cv;
  }
  // Rain, as a strip that joins up with itself, so it can fall
  const FALL = 256;
  function rainOf(look, style) {
    let cv = stamps.get('rain');
    if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = 200; cv.height = FALL;
    const c = cv.getContext('2d'), rnd = dice(77), [col, w, n] = style.rain(look.ui, Wire.rgba);
    c.lineWidth = w; c.strokeStyle = col; c.beginPath();
    for (let i = 0; i < n; i++) { const x = 100 + (rnd() + rnd() - 1) * 92, y = rnd() * FALL, l = 16 + rnd() * 26; for (const d of [0, -FALL]) { c.moveTo(x, y + d); c.lineTo(x - l * 0.12, y + d + l); } }
    c.stroke(); stamps.set('rain', cv); return cv;
  }
  let veil = null;   // (one curtain at a time, thinned toward the ground)
  function curtain(ctx, img, x, y, w, h, off) {
    if (!veil) { veil = document.createElement('canvas'); veil.width = 200; veil.height = FALL; }
    const c = veil.getContext('2d'); c.globalCompositeOperation = 'copy'; c.drawImage(img, 0, off); c.globalCompositeOperation = 'source-over'; c.drawImage(img, 0, off - FALL);
    const g = c.createLinearGradient(0, 0, 0, FALL); g.addColorStop(0, '#000'); g.addColorStop(0.7, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalCompositeOperation = 'destination-in'; c.fillStyle = g; c.fillRect(0, 0, 200, FALL);
    ctx.drawImage(veil, x - w / 2, y, w, h);
  }

  // Units come first: cloud's thinned behind each, and behind the name to its right, softly
  // enough that it's the unit you notice. (o.units: where they are on the screen, [x, y, named])
  const THIN = 0.75;
  let layer = null, hole = null;
  function over(ctx, o, paint) {
    const at = o.units ? o.units() : [];
    if (!at.length) { paint(ctx); return; }
    if (!layer) layer = document.createElement('canvas');
    if (layer.width !== ctx.canvas.width || layer.height !== ctx.canvas.height) { layer.width = ctx.canvas.width; layer.height = ctx.canvas.height; }
    const c = layer.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, layer.width, layer.height); c.setTransform(ctx.getTransform());
    if (!hole) { hole = document.createElement('canvas'); hole.width = hole.height = 64; const h = hole.getContext('2d'), g = h.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#000'); g.addColorStop(0.6, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)'); h.fillStyle = g; h.fillRect(0, 0, 64, 64); }
    paint(c);
    c.save(); c.globalCompositeOperation = 'destination-out'; c.globalAlpha = THIN; const b = o.big || 1;
    for (const [x, y, named] of at) { c.drawImage(hole, x - 24 * b, y - 24 * b, 48 * b, 48 * b); if (named) c.drawImage(hole, x - 22 * b, y - 34 * b, 240 * b, 68 * b); }
    c.restore();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(layer, 0, 0); ctx.restore();
  }

  function drawSolid(env, sky, o, style, n, wet, place) {
    const { ctx, P, look, E } = env, z = (sky.cloud || 0) * E, deg = env.map.getBearing(), b = deg * Math.PI / 180, view = Math.round(deg * 2) + '/' + Math.round(o.pitch * 115);
    if (view !== turned || !views) { turned = view; views = new Map(); }
    const all = [];
    for (let i = 0; i < n; i++) {
      const f = FIELD[i], { u, v, lon, lat, wide } = place(f), p = P(lon, lat, z);
      if (!p[2]) continue;
      const e = P(lon + Math.cos(b) * wide, lat - Math.sin(b) * wide, z), r = Math.hypot(e[0] - p[0], e[1] - p[1]);
      const low = env.raised ? env.gh(lon, lat) * E : 0, q = low < z ? P(lon, lat, low) : null;   // (a hill can stand higher than the cloud)
      const y1 = q && q[2] ? Math.max(p[1], q[1]) : p[1];
      if (!(r > 3) || p[0] < -r * 1.2 || p[0] > innerWidth + r * 1.2 || y1 < -r || p[1] > innerHeight + r) continue;
      const a = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 9) * Math.max(0, Math.min(1, (1300 - r) / 900)) * o.fade;
      if (a > 0.02) all.push({ f, p, q: q && q[2] ? q : null, r, a, wet: i < wet });
    }
    all.sort((x, y) => x.p[1] - y.p[1]);   // the far ones first
    if (!all.length) return;
    const put = (ctx, cv, x, y, r) => { const w = r * HALF / R; ctx.drawImage(cv, x - w, y - w, w * 2, w * 2); };
    ctx.save();
    for (const c of all) if (c.q) { ctx.globalAlpha = c.a; put(ctx, shadow(look, style, c.f.kind, b, o.pitch), c.q[0], c.q[1], c.r); }
    ctx.restore();
    over(ctx, o, (ctx) => { ctx.save(); for (const c of all) {
      if (c.wet && c.q) {
        const h = Math.max(c.q[1] - c.p[1], c.r * 0.3) + c.r * 0.25 * Math.cos(o.pitch);
        ctx.globalAlpha = c.a; curtain(ctx, rainOf(look, style), (c.p[0] + c.q[0]) / 2, c.p[1], c.r * 1.7, h, Math.floor((o.since * 90 + c.f.r) % FALL));
      }
      ctx.globalAlpha = c.a * (style.alpha || 1); put(ctx, solid(look, style, c.f.kind, c.wet, b, o.pitch), c.p[0], c.p[1], c.r);
    } ctx.restore(); });
  }

  function draw(env, sky, o) {
    const { n, wet } = clouds(sky.weather), size = o.size;
    if (!n || !size || o.fade <= 0) return;
    const { ctx, P, look, E } = env, k = look.sky + look.ui.bg + look.ui.ui;
    if (k !== key) { key = k; stamps = new Map(); views = null; }
    const DEG = Wire.DEG, W = size[0] * 1.3, H = size[1] * 1.3, a = ((sky.windFrom || 0) + 180) * Math.PI / 180, far = (sky.wind || 0) * o.since;
    const dx = Math.sin(a) * far / W, dy = Math.cos(a) * far / H, z = look.flat ? 0 : (sky.cloud || 0) * E, lie = Math.max(0.35, Math.cos(o.pitch)), wrap = (v) => v - Math.floor(v);
    const grow = Math.max(1, Math.sqrt(size[0] * size[1]) / 81920) ** 0.85;   // (bigger on the bigger maps, or a storm there would be a few clouds)
    const place = (f) => { const u = wrap(f.u + dx), v = wrap(f.v + dy); return { u, v, wide: f.r * grow / DEG, lon: (u - 0.5) * W / DEG, lat: (v - 0.5) * H / DEG }; };
    const style = STYLES[look.sky];
    if (style && typeof style === 'object') { drawSolid(env, sky, o, style, n, wet, place); return; }
    const all = [];
    for (let i = 0; i < n; i++) {
      const f = FIELD[i], { u, v, lon, lat, wide } = place(f), p = P(lon, lat, z);
      if (!p[2]) continue;
      const e = P(lon + wide, lat, z), s = P(lon, lat + wide, z), r = Math.max(Math.hypot(e[0] - p[0], e[1] - p[1]), Math.hypot(s[0] - p[0], s[1] - p[1])) * 1.55;
      if (!(r > 3) || p[0] < -r || p[1] < -r || p[0] > innerWidth + r || p[1] > innerHeight + r) continue;
      // (it comes and goes at the edges of the map, and thins as you go in close, under it)
      const edge = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 9), close = Math.max(0, Math.min(1, (2400 - r) / 1600));
      const alpha = edge * close * o.fade;
      if (alpha < 0.02) continue;
      const id = f.kind + (i < wet ? 'r' : ''); let st = stamps.get(id);
      if (!st) stamps.set(id, st = make(look, f.kind, i < wet));
      all.push([alpha, st, p[0] - r, p[1] - r * lie, r * 2, r * 2 * lie]);
    }
    if (all.length) over(ctx, o, (c) => { c.save(); for (const [alpha, ...at] of all) { c.globalAlpha = alpha; c.drawImage(...at); } c.restore(); });
  }

  window.Sky = { draw, clouds, STYLES, THIN };
})();
