/* The looks, a file each in looks/, after the Briefing Theatre's styles: the same colours,
 * type, tilt and screen effects, with each one's own way of drawing the ground from the map's layers
 * (see game.js). Changing look recolours the layers, so it takes a moment, not a
 * rebuild.
 *
 * window.Looks = { add(key, look, drawings), drawings(kind, pens), ORDER, LOOKS, isLight(key), get(key), group(key), forSide(side), paint(layers, look) -> canvas }
 */
(function () {
  'use strict';

  // Players are drawn in the side colours; AI units in a muted shade of them, faded
  // toward the background (ai: picks one by hand where that isn't right), so the few
  // players stand out from the hundreds of vehicles. selected: the picked unit's colour.
  // hit: how a hit is marked (app.js). mark: how an objective is (tools.js). sky: its clouds (sky.js)
  // air, heli, ship: the shape of its aircraft and helicopters (app.js) and its ships (ships.js), which its vehicles go with (ground.js)
  // blast: how a nuclear blast is drawn (blasts.js): hot and core its colours, edge its lines'
  // ui: the screen's colours; side: friendly, hostile and the rest; land and sea: colour
  // ramps (land by the map picture's brightness, sea by depth); coast and glow: the shore
  // Nuclear Option's own, one for each side, have what that side would have on its screens.
  // faction: the side it belongs to; badge: its emblem; kicker: its name across the top
  //
  // Each look is a file of its own in looks/, which adds it: its fields, as above, and the
  // drawings that are its own, by kind and by the names its fields use. A drawing is a table of
  // them, or a function that's handed the tools of the file that draws that kind (its pens)
  // and gives one back: see docs/LOOKS.md. The looks are listed in the order index.html loads
  // them, for the menu, M and the demo: the dark screens, then the light ones (paper and
  // daylight), each oldest first, then Nuclear Option's own (after: the look one goes after,
  // for one that isn't in the page: sign.js)
  const LOOKS = {}, ORDER = [], DRAWINGS = { air: [], heli: [], ship: [], vehicle: [], hit: [], mark: [], sky: [], blast: [], dome: [], opening: [], closing: [], phase: [], ending: [] }, ASKED = {};
  function add(key, look, drawings = {}) {
    if (LOOKS[key]) throw new Error('Two looks called ' + key);
    LOOKS[key] = look; ORDER.splice(look.after ? ORDER.indexOf(look.after) + 1 : ORDER.length, 0, key);
    for (const kind of Object.keys(drawings)) { if (!DRAWINGS[kind]) throw new Error(key + ': no such kind of drawing as ' + kind); DRAWINGS[kind].push([key, drawings[kind]]); }
    // (added after the page has loaded: into the tables already handed out)
    for (const kind of Object.keys(drawings)) for (const [all, pens] of ASKED[kind] || []) into(all, kind, pens, key, drawings[kind]);
  }
  function into(all, kind, pens, key, d) {
    for (const [name, x] of Object.entries(typeof d === 'function' ? d(pens) : d)) { if (all[name]) throw new Error(key + ': two called ' + name + ' for ' + kind); all[name] = x; }
  }
  // All the looks' drawings of a kind, in one table by name: asked for once, as the page loads
  function drawings(kind, pens) {
    const all = {};
    for (const [key, d] of DRAWINGS[kind]) into(all, kind, pens, key, d);
    (ASKED[kind] = ASKED[kind] || []).push([all, pens]);
    return all;
  }
  const isLight = (k) => !!(LOOKS[k].ink || LOOKS[k].day);
  const group = (k) => LOOKS[k].group || (isLight(k) ? 'LIGHT' : 'DARK');   // its heading in the list
  const forSide = (side) => ORDER.find((k) => LOOKS[k].faction === side) || null;   // a side's own look

  // ---------- painting ----------
  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function ramp(stops) {   // 256 colours along the stops
    const out = new Uint8Array(768);
    const s = stops.map(([p, c]) => [p, rgb(c)]);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let k = 0; while (k < s.length - 2 && t > s[k + 1][0]) k++;
      const [p0, c0] = s[k], [p1, c1] = s[k + 1], f = Math.max(0, Math.min(1, (t - p0) / ((p1 - p0) || 1)));
      for (let j = 0; j < 3; j++) out[i * 3 + j] = c0[j] + (c1[j] - c0[j]) * f;
    }
    return out;
  }

  // Painting goes a strip of the map at a time, so it can stop between any two for the page to do
  // what it has to. These are generators: each yield is such a place, with the share done
  const ROWS = 32;

  // A grey picture softened (as Game.blurGrey does it), a square at a time, each with enough round it
  // to come out the same. One that's all of a grey, as most of the open sea and the land is, stays as it is
  const SQUARE = 256;
  function* blur(g, w, h, px) {
    const pad = px * 4 + 4, S = SQUARE + pad * 2, out = new Uint8Array(g.length), img = new ImageData(S, S), d = img.data;
    const [x, x2] = [0, 1].map(() => new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true }));
    x2.filter = 'blur(' + px + 'px)';
    for (let y0 = 0; y0 < h; y0 += SQUARE) for (let x0 = 0; x0 < w; x0 += SQUARE) {
      const cols = Math.min(SQUARE, w - x0), rows = Math.min(SQUARE, h - y0), one = g[y0 * w + x0];
      const l = Math.max(0, x0 - pad), r = Math.min(w, x0 + cols + pad), t = Math.max(0, y0 - pad), b = Math.min(h, y0 + rows + pad);
      let same = true;
      for (let y = t; y < b && same; y++) for (let i = y * w + l, e = y * w + r; i < e; i++) if (g[i] !== one) { same = false; break; }
      if (same) { for (let y = y0; y < y0 + rows; y++) out.fill(one, y * w + x0, y * w + x0 + cols); yield; continue; }
      d.fill(0);   // (past the map's edge there's nothing, not black)
      for (let y = t; y < b; y++) for (let i = y * w + l, e = y * w + r, j = ((y - y0 + pad) * S + l - x0 + pad) * 4; i < e; i++, j += 4) { d[j] = d[j + 1] = d[j + 2] = g[i]; d[j + 3] = 255; }
      x.putImageData(img, 0, 0); x2.clearRect(0, 0, S, S); x2.drawImage(x.canvas, 0, 0);
      const o = x2.getImageData(pad, pad, cols, rows).data;
      for (let y = 0, j = 0; y < rows; y++) for (let k = (y0 + y) * w + x0, e = k + cols; k < e; k++, j += 4) out[k] = o[j];
      yield;
    }
    return out;
  }
  // The coast: a thin line where land meets water, and a wider glow (made once per map)
  function* coast(L) {
    if (L._edge) return;
    const n = L.mask.length, step = L.w * ROWS * 4, soft = yield* blur(L.mask, L.w, L.h, 1), edge = new Uint8Array(n);
    for (let a = 0; a < n; a += step) { for (let i = a, e = Math.min(n, a + step); i < e; i++) edge[i] = Math.min(255, Math.abs(L.mask[i] - soft[i]) * 6); yield; }
    const wide = yield* blur(edge, L.w, L.h, 5);
    for (let a = 0; a < n; a += step) { for (let i = a, e = Math.min(n, a + step); i < e; i++) wide[i] = Math.min(255, wide[i] * 4); yield; }
    L._edge = edge; L._glow = wide;
  }

  // Smooth noise, the same everywhere for a given map: a coarse random grid, eased between
  // -> rows(from, to, out)
  function noiseField(w, h, cell, seed) {
    const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, g = new Float32Array(gw * gh);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; g[i] = s / 4294967296 - 0.5; }
    return (from, to, out) => { for (let y = from; y < to; y++) {
      const gy = y / cell, y0 = gy | 0, fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < w; x++) {
        const gx = x / cell, x0 = gx | 0, fx = gx - x0, sx = fx * fx * (3 - 2 * fx), i = y0 * gw + x0;
        const a = g[i] + (g[i + 1] - g[i]) * sx, b = g[i + gw] + (g[i + gw + 1] - g[i + gw]) * sx;
        out[(y - from) * w + x] = a + (b - a) * sy;
      }
    } };
  }

  function* painting(L, look) {
    const T = look.terrain, w = L.w, h = L.h;
    yield* coast(L);
    const sea0 = rgb(T.sea[0]), sea1 = rgb(T.sea[1]);
    const land = T.land ? ramp(T.land) : null;
    const coastC = T.coast ? rgb(T.coast) : null, glowC = T.glow ? rgb(T.glow) : null;
    const C = L.colour, P = L.pic, im = T.imagery, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const cx = c.getContext('2d'), img = new ImageData(w, ROWS), d = img.data;
    let noise = null;
    if (T.texture === 'cloud') noise = noiseField(w, h, 96, 7);
    else if (T.texture === 'noise' || T.texture === 'paper') noise = noiseField(w, h, 3, 11);
    const tex = noise && new Float32Array(w * ROWS);
    for (let y0 = 0; y0 < h; y0 += ROWS) {
    const y1 = Math.min(h, y0 + ROWS), from = y0 * w;
    if (noise) noise(y0, y1, tex);
    for (let i = from, end = y1 * w; i < end; i++) {
      let r, g, b;
      // the land
      if (im) {   // from the ground's colours
        const cr = C[i * 4], cg = C[i * 4 + 1], cb = C[i * 4 + 2];
        let lum = (cr * 77 + cg * 150 + cb * 29) >> 8;
        lum = Math.max(0, Math.min(255, (lum - 128) * im.contrast + 128));
        if (land) {   // its brightness along the look's ramp, with some of its own colour left in
          const k = (lum | 0) * 3, m = im.mix;
          r = cr + (land[k] - cr) * m; g = cg + (land[k + 1] - cg) * m; b = cb + (land[k + 2] - cb) * m;
        } else { r = cr; g = cg; b = cb; }
      } else {    // from the map picture
        const k = P[i] * 3;
        r = land[k]; g = land[k + 1]; b = land[k + 2];
      }
      if (T.texture === 'relief') {   // light from the top left, on the picture's own shading
        const x = i % w, y = (i / w) | 0;
        const a = P[Math.max(0, y - 1) * w + Math.max(0, x - 1)], c = P[Math.min(h - 1, y + 1) * w + Math.min(w - 1, x + 1)];
        const sh = (a - c) * T.amount;
        r += sh; g += sh * 0.95; b += sh * 0.9;
      } else if (T.texture === 'mosaic') {   // flat cells of slightly different shade
        const x = i % w, y = (i / w) | 0, cell = ((x >> 5) * 73856093 ^ (y >> 5) * 19349663) >>> 0;
        const sh = ((cell % 1000) / 1000 - 0.5) * 255 * T.amount;
        r += sh; g += sh; b += sh;
      } else if (tex) {
        const sh = tex[i - from] * 255 * T.amount * 2;
        r += sh; g += sh; b += sh;
      }
      // the sea, by depth, under the land's edge
      const m = L.mask[i] / 255;
      if (m < 1) {
        const dd = L.depth[i] / 255;
        let sr = sea0[0] + (sea1[0] - sea0[0]) * dd, sg = sea0[1] + (sea1[1] - sea0[1]) * dd, sb = sea0[2] + (sea1[2] - sea0[2]) * dd;
        if (tex && T.texture !== 'cloud') { const sh = tex[i - from] * 255 * T.amount * 2; sr += sh; sg += sh; sb += sh; }
        r = sr + (r - sr) * m; g = sg + (g - sg) * m; b = sb + (b - sb) * m;
      }
      // the shore
      if (look.ink) {
        if (coastC) { const e = L._edge[i] / 255; r += (coastC[0] - r) * e; g += (coastC[1] - g) * e; b += (coastC[2] - b) * e; }
      } else {
        if (glowC) { const e = L._glow[i] / 255; r = 255 - (255 - r) * (1 - glowC[0] * e / 255); g = 255 - (255 - g) * (1 - glowC[1] * e / 255); b = 255 - (255 - b) * (1 - glowC[2] * e / 255); }
        if (coastC) { const e = L._edge[i] / 255; r = 255 - (255 - r) * (1 - coastC[0] * e / 255); g = 255 - (255 - g) * (1 - coastC[1] * e / 255); b = 255 - (255 - b) * (1 - coastC[2] * e / 255); }
      }
      const o = (i - from) * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
    cx.putImageData(img, 0, y0);
    yield y1 / h;
    }
    return c;
  }
  // The map's picture in a look, as a canvas: worked on for a few ms at a time, and the page has a
  // turn between. wanted(): false calls it off (-> null); share(f): told how much of it is done, as something's
  // loading: then it's longer at a time, as every turn can cost the map drawn again
  const SLICE = 10, LOADING = 40;
  const turn = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });   // (a timer would add 4 ms to each)
  async function paint(L, look, wanted, share) {
    const job = painting(L, look), slice = share ? LOADING : SLICE;
    for (let t = performance.now(); ;) {
      const s = job.next();
      if (s.done) return s.value;
      if (performance.now() - t < slice) continue;
      if (share && s.value) share(s.value);
      await turn();
      if (wanted && !wanted()) return null;
      t = performance.now();
    }
  }

  window.Looks = { add, drawings, ORDER, LOOKS, isLight, group, forSide, get: (k) => LOOKS[k] || LOOKS.tactical, paint };
})();
