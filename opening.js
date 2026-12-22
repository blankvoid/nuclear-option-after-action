/* How a briefing opens: PRESENT brings the map up in a way of its own for each look.
 *
 *   RETRO      the tube warms up, a terminal types its start-up, the chart scans in, and
 *              a plotter's crosshair puts each contact down
 *   FLAT       a radar sweep goes round once, uncovering the chart, contacts and all
 *   TACTICAL   a holo table: a wave of hexagons, then the ground swells up out of it, and
 *              the units come down in beams of light
 *   SLAB       the frame is drawn, then the contours from the ground up behind a rising plane
 *   FUSION     a sensor's picture resolving tile by tile out of noise; tracks locked one by one
 *   CASEFILE   drawn by hand: the shore, then the contours, in ink; units ringed; stamped
 *   COLOUR     a presentation's title page, whose picture of the map opens out to the screen
 *   BDF        logged on to the command net, the map's squares reporting in
 *   PALA       Kramenka's splash screen, then the ground raised out of the flat
 *
 * Nothing in them flashes quickly over much of the screen: at most about twice a second.
 *
 * Any key or click goes straight to the briefing. With reduced motion asked for, it's a
 * short fade. All of it is drawn on canvases (the ground's, and one over the units), so a
 * plan's video has it too.
 *
 * Each scene is { time, units: [from, to], order(u) -> 0..1, span, unit(...), turn, ground(g, t), over(g, t) },
 * t in seconds. ground() draws the map: what isn't there yet is a veil over the map picture.
 *
 * window.Opening = { init(app), start(info), stop(), on(), step(now), ground(g), over(), hides(o), marks(), canvas(),
 *                    arrivals(plan, live, t, now, drawings), arrive(g), reveal(g, drawing, pts), arriving() }
 */
(function () {
  'use strict';
  let app = null, S = null, cv = null, g2 = null;
  const TAU = Math.PI * 2;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));   // how far t is from a to b
  const out = (x) => 1 - Math.pow(1 - x, 3), inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const over_ = (x) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);   // past the end a little, and back
  const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };   // the same 0..1 for the same n
  const rgba = (c, a) => Wire.rgba(c, clamp(a));

  // ---------- what the scenes draw with ----------
  const W = () => innerWidth, H = () => innerHeight;
  // the map picture hidden, by this much, all over or outside a path
  function veil(g, a, but) {
    if (a <= 0) return;
    g.fillStyle = rgba(S.look.ui.bg, a);
    if (!but) { g.fillRect(0, 0, W(), H()); return; }
    const p = new Path2D(); p.rect(0, 0, W(), H()); p.addPath(but);
    g.fill(p, 'evenodd');
  }
  // the finished ground, all of it or inside a path (only once the camera's where it'll stay)
  function full(g, a, inside) {
    if (a <= 0 || !S.full) return;
    g.save(); if (inside) g.clip(inside);
    g.globalAlpha = a; g.drawImage(S.full, 0, 0, W(), H()); g.restore();
  }
  // The ground's lines, each drawn as far as upTo(line) says (0 to 1), its heights times
  // rise and no higher than cap. hot: a colour for those being drawn now; tips: a light at each pen
  function lines(g, a, upTo, { rise = 1, cap = Infinity, hot = null, tips = 0, wide = 0 } = {}) {
    if (a <= 0) return;
    const put = Wire.pen(app.map), E = app.E() * rise, paths = [0, 1, 2, 3].map(() => new Path2D()), now = new Path2D(), pens = [], L = S.look, h = Wire.hairline(g);
    for (const l of S.lines) {
      const k = upTo(l);
      if (k <= 0) continue;
      const busy = k < 1, q = put(hot && busy ? now : paths[l.kind], l, k, E, cap);
      if (busy && tips && q && l.kind !== 0 && pens.length < 400) pens.push(q);
    }
    const dim = Wire.groundDim(L), col = L.terrain.contour || L.ui.ui, ui = L.wire || L.ui.ui, faint = app.state.ground === 'picture';
    g.save(); g.globalAlpha = a; g.lineJoin = 'round';
    const line = (p, c, b, w) => { g.strokeStyle = rgba(c, b); g.lineWidth = w; g.stroke(p); };
    line(paths[0], col, (L.flat ? (faint ? 0.45 : 0.55) : faint ? 0.28 : 0.42) * dim, h);
    line(paths[1], col, L.flat ? 0.9 : (faint ? 0.6 : 0.9) * dim, L.flat ? 1.5 : h);
    line(paths[3], ui, 0.24 * dim, h);
    if (L.glow) line(paths[2], L.terrain.coast || L.ui.hi, 0.14, 5);
    line(paths[2], L.terrain.coast || L.ui.hi, 0.85, 1.4);
    if (hot) { if (wide) line(now, hot, 0.16, wide); line(now, hot, 0.9, h); }
    if (tips) { g.fillStyle = rgba(L.ui.hi, 0.9); for (const q of pens) g.fillRect(q[0] - tips / 2, q[1] - tips / 2, tips, tips); }
    g.restore();
  }
  const at = (x, z, up = 0) => app.P()(x / Wire.DEG, z / Wire.DEG, up);   // metres on the map to the screen
  // a circle lying on the ground
  function ring(x, z, r, N = 72) {
    const p = new Path2D(), P = app.P();
    let on = false;
    for (let i = 0; i <= N; i++) { const q = P((x + r * Math.cos(i / N * TAU)) / Wire.DEG, (z + r * Math.sin(i / N * TAU)) / Wire.DEG, 0); if (!q[2]) { on = false; continue; } if (on) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); on = true; }
    return p;
  }
  function text(g, s, x, y, { font, col, a = 1, align = 'left', space = 0, glow = 0 }) {
    if (a <= 0) return 0;
    g.save(); g.font = font; g.fillStyle = col; g.globalAlpha = a; g.textAlign = align; g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = space + 'px';
    if (glow) { g.shadowColor = col; g.shadowBlur = glow; }
    g.fillText(s, x, y);
    const w = g.measureText(s).width; g.restore(); return w;
  }
  // a side's or a maker's mark, h px high about (x, y); k: its outline drawn that far, then filled
  function emblem(g, key, x, y, h, col, k = 1, a = 1) {
    const m = Emblems.mark(key);
    if (!m || a <= 0) return;
    const [vx, vy, vw, vh] = m.viewBox.split(/[\s,]+/).map(Number), s = h / vh;
    g.save(); g.translate(x - vw * s / 2, y - h / 2); g.scale(s, s); g.translate(-vx, -vy); g.globalAlpha = a;
    const ps = S.marks[key] || (S.marks[key] = m.paths.map((d) => new Path2D(d)));
    if (k < 1) { const len = 4 * (vw + vh); g.strokeStyle = col; g.lineWidth = 1.2 / s; g.setLineDash([len * clamp(k * 1.4), len]); for (const p of ps) g.stroke(p); g.setLineDash([]); }
    g.fillStyle = col; g.globalAlpha = a * seg(k, 0.6, 1); for (const p of ps) g.fill(p);
    g.restore();
  }
  // units being brought in, each the scene's own way: unit(g, u, where, age, colour, its foot, all),
  // from span[0] seconds before it shows to span[1] after
  function units(g, sc, list, t) {
    const P = app.P(), [before, after] = sc.span, m = app.big();   // (m: as much bigger as the units are)
    for (const u of list) {
      const age = t - u.at;
      if (age < -before || age > after) continue;
      const q = P(u.lon, u.lat, u.z), b = P(u.lon, u.lat, u.base);
      if (!q[2] || q[0] < -80 || q[1] < -80 || q[0] > W() + 80 || q[1] > H() + 80) continue;
      g.save(); g.translate(q[0], q[1]); g.scale(m, m); g.translate(-q[0], -q[1]);
      sc.unit(g, u, q, age, app.colour(u.o), [q[0] + (b[0] - q[0]) / m, q[1] + (b[1] - q[1]) / m], list);
      g.restore();
    }
  }
  function corners(g, x, y, r, col, a, w = 1.4) {
    g.strokeStyle = col; g.globalAlpha = clamp(a); g.lineWidth = w; g.beginPath();
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const l = r * 0.45; g.moveTo(x + i * r, y + j * (r - l)); g.lineTo(x + i * r, y + j * r); g.lineTo(x + i * (r - l), y + j * r); }
    g.stroke(); g.globalAlpha = 1;
  }
  // squares over the screen, each [x, y, w, h, i]: made once
  function tiles(size) {
    if (S.tiles) return S.tiles;
    const nx = Math.ceil(W() / size), ny = Math.ceil(H() / size), l = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) l.push([i * size, j * size, size, size, j * nx + i, (i + 0.5) / nx, (j + 0.5) / ny]);
    return (S.tiles = l);
  }
  const mono = (px) => '400 ' + px + 'px "Share Tech Mono", monospace', head = (px, w = 600) => w + ' ' + px + 'px Rajdhani, sans-serif';

  // ---------- the scenes ----------
  const SCENES = {
    retro: {
      time: 6.6, units: [4.1, 5.9], order: (u) => u.y, first: '#000',
      span: [0.28, 0.45],
      unit(g, u, q, age, col) {
        const k = age < 0 ? seg(age, -0.28, 0) : 1;
        g.globalAlpha = age < 0 ? 0.5 * k : 0.5 * (1 - age / 0.45); g.fillStyle = '#e8f2ff';
        g.fillRect(0, q[1], W() * (age < 0 ? k : 1), 1); g.fillRect(q[0], 0, 1, H() * (age < 0 ? k : 1));
        if (age >= 0) { g.globalAlpha = 1 - age / 0.45; g.strokeStyle = col; g.lineWidth = 2; g.strokeRect(q[0] - 13, q[1] - 13, 26, 26); }
        g.globalAlpha = 1;
      },
      ground(g, t) {
        const k = seg(t, 1.5, 3.9), y = Math.floor(k * H() / 4) * 4;   // line by line, four at a time
        if (k >= 1) { full(g, 1); return; }
        const p = new Path2D(); p.rect(0, 0, W(), y);
        veil(g, 1, p); full(g, 1, p);
        const b = g.createLinearGradient(0, y - 90, 0, y); b.addColorStop(0, 'rgba(160, 200, 255, 0)'); b.addColorStop(1, 'rgba(160, 200, 255, .35)');
        g.fillStyle = b; g.fillRect(0, y - 90, W(), 90); g.fillStyle = 'rgba(232, 242, 255, .9)'; g.fillRect(0, y, W(), 2);
      },
      over(g, t) {
        const w = W(), h = H(), I = S.info;
        // the terminal: a frame that opens, types, and shuts
        const up = out(seg(t, 0.55, 0.85)), shut = seg(t, 3.75, 4.05);
        if (up > 0 && shut < 1) {
          const bw = w * 0.82, bh = h * 0.62 * up * (1 - shut), x = w * 0.09, y = h * 0.17 + h * 0.31 - bh / 2, s = Math.max(0.7, Math.min(1.5, w / 1300));
          g.save();
          g.fillStyle = 'rgba(4, 18, 90, .62)'; g.fillRect(x, y, bw, bh);
          g.strokeStyle = 'rgba(255, 190, 170, .55)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, bw, bh);
          g.beginPath(); g.rect(x, y, bw, bh); g.clip();
          const strip = g.createLinearGradient(x, 0, x + bw, 0); strip.addColorStop(0, 'rgba(255, 190, 170, .6)'); strip.addColorStop(1, 'rgba(255, 190, 170, .15)');
          g.fillStyle = strip; g.fillRect(x, y, bw, 16);
          text(g, 'CHART 01 // ' + I.map, x + 8, y + 8.5, { font: mono(11), col: '#ffffff', space: 2 });
          let n = Math.floor((t - 0.9) * 105);
          const rows = ['SECTOR   ' + I.map, 'FOCUS    ' + I.title.slice(0, 30), 'SCALE    ' + Math.round((app.map.getZoom() + 1) * 9) + '%', '', 'CHART DATA ....... ' + (t > 3.6 ? 'LOADED' : 'READING'), 'IFF TABLE ......... OK', 'PLOT ROUTES ....... ' + String(I.steps).padStart(2, '0'), 'PLOT CONTACTS ..... ' + String(S.units.length).padStart(2, '0')];
          rows.forEach((r, i) => {
            if (n < 0) return;
            const part = r.slice(0, n), cur = n < r.length || i === rows.length - 1 && Math.floor(t * 4) % 2;
            text(g, part + (cur ? '█' : ''), x + 40 * s, y + 52 * s + i * 25 * s, { font: mono(18 * s), col: '#ffffff', space: 5 * s, glow: 4 });
            n -= r.length + 3;
          });
          const tabs = ['CHART', 'SECTOR', 'FIX', 'HEADING', 'ROUTE', 'RANGE', 'SCALE', 'CONTACT'], tw = (bw - 16) / tabs.length, on = Math.floor(seg(t, 0.9, 3.6) * 7.99);
          tabs.forEach((s2, i) => {
            const tx = x + 8 + i * tw + 4, ty = y + bh - 26;
            if (i === on) { g.fillStyle = 'rgba(255, 170, 140, .55)'; g.fillRect(tx, ty, tw - 8, 17); }
            g.strokeStyle = 'rgba(255, 255, 255, .3)'; g.strokeRect(tx + 0.5, ty + 0.5, tw - 8, 17);
            text(g, s2, tx + tw / 2 - 4, ty + 9.5, { font: mono(10), col: i === on ? '#ffffff' : 'rgba(255,255,255,.6)', align: 'center', space: 2 });
          });
          g.restore();
          if (shut <= 0) {
            text(g, 'LINK 07· CHT'.slice(0, Math.max(0, Math.floor((t - 0.7) * 30))), x, h * 0.085, { font: mono(36), col: '#6cff6c', glow: 8 });
            text(g, 'THEATRE DEFENCE NETWORK // CHART RELAY 12/16', x, h * 0.085 + 30, { font: mono(11), col: 'rgba(120, 200, 255, .7)', space: 3, a: seg(t, 1, 1.2) });
          }
        }
        // each contact put down by the plotter's crosshair
        units(g, this, S.units, S.t);
        // the tube: dark, a bright line across, then open
        const x = out(seg(t, 0.08, 0.3)), y = out(seg(t, 0.3, 0.62));
        if (y < 1) {
          const oh = Math.max(1.5, h / 2 * y);
          g.fillStyle = '#000'; g.fillRect(0, 0, w, h / 2 - oh); g.fillRect(0, h / 2 + oh, w, h);
          if (!y) { g.fillRect(0, 0, w / 2 - w / 2 * x, h); g.fillRect(w / 2 + w / 2 * x, 0, w, h); }
          g.fillStyle = 'rgba(232, 242, 255,' + (1 - 0.92 * Math.min(1, y * 1.8)) + ')'; g.fillRect(w / 2 - w / 2 * x, h / 2 - oh, w * x, oh * 2);
        }
      },
    },

    flat: {
      time: 5.6, units: [0.7, 4.1], order: (u) => u.turn,
      span: [0, 1.1],
      unit(g, u, q, age, col) { g.strokeStyle = col; g.lineWidth = 1.6; for (const d of [0, 0.25]) { const f = seg(age, d, d + 0.8); if (f <= 0 || f >= 1) continue; g.globalAlpha = 1 - f; g.beginPath(); g.arc(q[0], q[1], 6 + 30 * out(f), 0, TAU); g.stroke(); } g.globalAlpha = 1; },
      R: () => Math.hypot(W(), H()) / 2,
      ground(g, t) {
        const k = seg(t, 0.7, 4.1);
        if (k >= 1) { full(g, 1); return; }
        const x = W() / 2, y = H() / 2, R = this.R(), a0 = -Math.PI / 2, a = a0 + k * TAU, p = new Path2D();
        p.moveTo(x, y); p.arc(x, y, R, a0, a); p.closePath();
        veil(g, 1, p); full(g, 1, p);
        if (k > 0) {   // its light, trailing behind it
          const f = g.createConicGradient(a - 0.7, x, y); f.addColorStop(0, rgba(S.look.ui.ui, 0)); f.addColorStop(0.7 / TAU, rgba(S.look.ui.ui, 0.34)); f.addColorStop(0.7 / TAU + 0.0005, rgba(S.look.ui.ui, 0));
          g.save(); g.clip(p); g.fillStyle = f; g.fillRect(0, 0, W(), H()); g.restore();
        }
      },
      over(g, t) {
        const x = W() / 2, y = H() / 2, R = this.R(), k = seg(t, 0.7, 4.1), gone = 1 - seg(t, 4.1, 5), r = Math.min(W(), H()) * 0.44, L = S.look, open_ = out(seg(t, 0, 0.7));
        g.save(); g.globalAlpha = gone; g.strokeStyle = L.ui.ui; g.lineWidth = 1;
        for (let i = 1; i <= 4; i++) { g.globalAlpha = gone * (i === 4 ? 0.8 : 0.25); g.beginPath(); g.arc(x, y, r * i / 4, -Math.PI / 2, -Math.PI / 2 + TAU * open_); g.stroke(); }
        g.globalAlpha = gone * 0.8; g.beginPath();
        for (let d = 0; d < 360 * open_; d += 5) { const a = d * Math.PI / 180 - Math.PI / 2, l = d % 30 ? 5 : 12; g.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); g.lineTo(x + (r + l) * Math.cos(a), y + (r + l) * Math.sin(a)); }
        g.stroke();
        for (let d = 0; d < 360 * open_; d += 30) { const a = d * Math.PI / 180 - Math.PI / 2; text(g, String(d).padStart(3, '0'), x + (r + 26) * Math.cos(a), y + (r + 26) * Math.sin(a), { font: head(12), col: L.ui.ui, align: 'center', a: gone * 0.8 }); }
        if (k > 0 && k < 1) { const a = -Math.PI / 2 + k * TAU; g.globalAlpha = 1; g.strokeStyle = L.ui.hi; g.lineWidth = 1.6; g.shadowColor = L.ui.ui; g.shadowBlur = 10; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R * Math.cos(a), y + R * Math.sin(a)); g.stroke(); }
        g.restore();
        units(g, this, S.units, S.t);
      },
    },

    tactical: {
      time: 6.4, units: [3.6, 5.3], order: (u) => u.far, turn: { b: -24, p: -14, until: 4.4 },
      span: [0.35, 0.7],
      unit(g, u, q, age, col) {
        const k = age < 0 ? seg(age, -0.35, 0) : 1, f = age < 0 ? k : 1 - age / 0.7, top = q[1] - H() * 0.5;
        g.save(); g.globalCompositeOperation = 'lighter';
        const beam = g.createLinearGradient(0, top, 0, q[1]); beam.addColorStop(0, rgba(col, 0)); beam.addColorStop(1, rgba(col, 0.75 * f));
        g.fillStyle = beam; const bw = 1.5 + 5 * f; g.fillRect(q[0] - bw / 2, top, bw, (q[1] - top) * k);
        g.strokeStyle = col; g.lineWidth = 1.2; g.globalAlpha = f;   // a wire octahedron closing on it
        const r = 5 + 26 * (1 - out(seg(age, -0.35, 0.5))), sx = r * Math.cos(age * 7), m = r * 0.4 * Math.sin(age * 7);
        g.beginPath(); for (const [ax, ay] of [[sx, m], [-sx, -m], [-m * 2.5, sx * 0.4], [m * 2.5, -sx * 0.4]]) { g.moveTo(q[0], q[1] - r); g.lineTo(q[0] + ax, q[1] + ay); g.lineTo(q[0], q[1] + r); } g.stroke();
        g.restore();
      },
      ground(g, t) {
        const done = seg(t, 4.5, 5.2), flick = t < 1.6 ? 0.8 + 0.2 * Math.sin(t * 13) : 1, rise = over_(seg(t, 1.5, 4.1));
        veil(g, 1 - done);
        this.hexes(g, t);
        lines(g, flick * (1 - done), (l) => seg(t, 0.7 + 1.9 * l.far + 0.5 * l.rnd, 1.5 + 1.9 * l.far + 0.5 * l.rnd), { rise, hot: S.look.ui.ui, wide: 4, tips: 2 });
        full(g, done);
      },
      // the table's own lattice, lit as the wave goes out across it, then let go
      hexes(g, t) {
        const s = S.view / 17, w = Math.sqrt(3) * s, h = 1.5 * s, P = app.P(), far = S.view * 1.9, wave = out(seg(t, 0.15, 2.6)) * far * 1.15, D = Wire.DEG, col = S.look.hex.colour;
        if (t > 4.6) return;
        const lit = [new Path2D(), new Path2D(), new Path2D(), new Path2D()], fill = new Path2D(), nr = Math.ceil(far / h), nq = Math.ceil(far / w);
        for (let r = -nr; r <= nr; r++) for (let q = -nq; q <= nq; q++) {
          const cx = q * w + (r & 1 ? w / 2 : 0), cz = r * h, d = Math.hypot(cx, cz);
          if (d > wave || d > far) continue;
          const age = (wave - d) / far, b = age < 0.05 ? 0 : age < 0.13 ? 1 : age < 0.26 ? 2 : 3, pts = [];
          for (let i = 0; i < 6; i++) { const a = (60 * i - 30) * Math.PI / 180, p = P((S.cx + cx + s * 0.94 * Math.cos(a)) / D, (S.cz + cz + s * 0.94 * Math.sin(a)) / D, 0); if (p[2]) pts.push(p); }
          if (pts.length < 6 || pts.every((p) => p[0] < 0 || p[1] < 0 || p[0] > W() || p[1] > H())) continue;
          for (const path of b === 0 && hash(r * 31 + q) > 0.45 ? [lit[b], fill] : [lit[b]]) { pts.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1]))); path.closePath(); }
        }
        const a = 1 - seg(t, 3, 4.6);
        g.lineWidth = Wire.hairline(g);
        [0.95, 0.5, 0.28, 0.15].forEach((b, i) => { g.strokeStyle = rgba(col, b * a); g.stroke(lit[i]); });
        g.fillStyle = rgba(col, 0.22 * a); g.fill(fill);
        g.strokeStyle = rgba('#e6f7ff', 0.8 * (1 - seg(t, 1.6, 2.6))); g.lineWidth = 2; g.stroke(ring(S.cx, S.cz, wave));
      },
      over(g, t) {
        // the projector's light, from under the near edge, and motes going up in it
        const a = seg(t, 0, 0.4) * (1 - seg(t, 3.6, 4.8)), w = W(), h = H(), col = S.look.ui.ui;
        if (a > 0) {
          g.save(); g.globalCompositeOperation = 'lighter';
          const b = g.createRadialGradient(w / 2, h * 1.12, 10, w / 2, h * 1.12, h * 1.15); b.addColorStop(0, rgba('#5fe0ff', 0.4 * a)); b.addColorStop(0.5, rgba('#5fe0ff', 0.09 * a)); b.addColorStop(1, rgba('#5fe0ff', 0));
          g.fillStyle = b; g.globalAlpha = 1 / 14;   // (fans one in another, so its edges are soft)
          for (let i = 0; i < 16; i++) { const f = i / 15, n = 0.02 + 0.13 * f, m = 0.25 + 0.6 * f; g.beginPath(); g.moveTo(w * (0.5 - n), h * 1.1); g.lineTo(w * (0.5 - m), -1); g.lineTo(w * (0.5 + m), -1); g.lineTo(w * (0.5 + n), h * 1.1); g.fill(); }
          g.globalAlpha = 1;
          for (let i = 0; i < 90; i++) { const y = 1 - ((hash(i) + t * (0.1 + 0.22 * hash(i + 200))) % 1), x = 0.5 + (hash(i + 90) - 0.5) * (1.25 - y * 0.6); g.fillStyle = rgba(col, 0.75 * a * Math.sin(y * Math.PI)); g.fillRect(x * w, y * h, 1.5, 1.5 + 7 * hash(i + 50)); }
          g.restore();
          // interlacing, and a band rolling up once as it settles
          g.fillStyle = rgba(S.look.ui.bg, 0.35 * a); for (let y = (t * 30) % 4; y < h; y += 4) g.fillRect(0, y, w, 1);
          if (t < 1.4) { g.fillStyle = rgba(col, 0.1 * (1 - t / 1.4)); g.fillRect(0, h * (1 - t / 1.4), w, 26); }
        }
        units(g, this, S.units, S.t);
      },
    },

    slab: {
      time: 6.6, units: [4.1, 5.6], order: (u) => u.high, turn: { b: 16, p: -6, until: 4.6 },
      span: [0, 0.8],
      unit(g, u, q, age, col, b) {   // a line up from the ground, and a square closing on it
        const f = 1 - age / 0.8, k2 = out(seg(age, 0, 0.35));
        g.globalAlpha = f; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] + (q[0] - b[0]) * k2, b[1] + (q[1] - b[1]) * k2); g.stroke();
        g.lineWidth = 1.4; const r = 34 - 22 * k2; g.save(); g.translate(q[0], q[1]); g.rotate(Math.PI / 4); g.strokeRect(-r / 2, -r / 2, r, r); g.restore(); g.globalAlpha = 1;
      },
      ground(g, t) {
        const done = seg(t, 4.7, 5.4), k = seg(t, 1, 4.4), h = k * S.top * 1.02;
        veil(g, 1 - done);
        this.frame(g, seg(t, 0.1, 1.2), 1 - done);
        // each level as the plane comes to it: hot while it's drawn, then cooling to the ground's own
        const when = (l) => (l.kind === 3 ? 1 : 1 + 3.4 * l.level / (S.top * 1.02));
        lines(g, 1 - done, (l) => (l.kind === 3 ? seg(t, 1, 1.4) : seg(t, when(l) - 0.1, when(l) + 0.35 + 0.25 * l.rnd)), { cap: h, hot: '#ff7a3c', wide: 4, tips: 2 });
        full(g, done);
        if (k > 0 && k < 1) this.plane(g, h, t);
      },
      frame(g, k, a) {
        if (k <= 0 || a <= 0) return;
        const [x, z] = [S.map.size[0] / 2, S.map.size[1] / 2], P = app.P(), c = [[-x, -z], [x, -z], [x, z], [-x, z], [-x, -z]], p = new Path2D();
        for (const way of [0, 2]) {   // two pens, from opposite corners
          let on = false;
          for (let i = 0; i <= 96 * k; i++) { const f = i / 48, s = Math.min(1, Math.floor(f)), e = f - s, A = c[(way + s) % 4], B = c[(way + s) % 4 + 1], q = P((A[0] + (B[0] - A[0]) * e) / Wire.DEG, (A[1] + (B[1] - A[1]) * e) / Wire.DEG, 0); if (!q[2]) { on = false; continue; } if (on) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); on = true; }
        }
        const col = S.look.frame;
        for (const [b, w] of [[0.08, 9], [0.2, 4], [0.9, 1.3]]) { g.strokeStyle = rgba(col, b * a); g.lineWidth = w; g.stroke(p); }
      },
      // the plane itself: a sheet of light over what's in view, at that height
      plane(g, h, t) {
        const P = app.P(), z = h * app.E(), n = 12, r = S.view * 1.5, p = new Path2D(), D = Wire.DEG;
        for (let i = -n; i <= n; i++) for (const flip of [0, 1]) {
          let on = false;
          for (let j = -n; j <= n; j++) { const a = i / n * r, b = j / n * r, q = P((S.cx + (flip ? a : b)) / D, (S.cz + (flip ? b : a)) / D, z); if (!q[2]) { on = false; continue; } if (on) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); on = true; }
        }
        g.strokeStyle = rgba(S.look.frame, 0.1 + 0.03 * Math.sin(t * 6)); g.lineWidth = Wire.hairline(g); g.stroke(p);
      },
      over(g, t) {
        // the height it has got to, on a scale at the side
        const a = seg(t, 0.8, 1.1) * (1 - seg(t, 4.5, 5)), k = seg(t, 1, 4.4), x = W() * 0.06, y0 = H() * 0.78, y1 = H() * 0.24, L = S.look;
        if (a > 0) {
          g.globalAlpha = a; g.strokeStyle = L.ui.dim; g.lineWidth = 1; g.beginPath();
          for (let i = 0; i <= 40; i++) { const y = y0 + (y1 - y0) * i / 40; g.moveTo(x, y); g.lineTo(x + (i % 10 ? 6 : 14), y); }
          g.stroke(); g.globalAlpha = 1;
          const y = y0 + (y1 - y0) * k;
          g.fillStyle = rgba(L.frame, 0.9 * a); g.fillRect(x - 6, y, 3, y0 - y); g.fillRect(x - 6, y - 1, 30, 2);
          text(g, String(Math.round(k * S.top)).padStart(4, '0'), x + 34, y, { font: head(30, 700), col: L.ui.hi, a, space: 2, glow: 8 });
          text(g, 'METRES', x + 104, y + 5, { font: head(12), col: L.ui.ui, a, space: 3 });
        }
        units(g, this, S.units, S.t);
      },
    },

    fusion: {
      time: 5.8, units: [3, 5], order: (u) => u.rnd,
      span: [0.45, 0.9],
      unit(g, u, q, age, col) {
        const k = out(seg(age, -0.45, 0)), f = age < 0 ? k : 1 - seg(age, 0.3, 0.9), r = 60 - 46 * k;
        corners(g, q[0], q[1], r, age < 0 ? app.look().ui.ui : col, f);
        text(g, age < 0 ? 'ACQ' : 'TRK ' + String(u.i + 1).padStart(3, '0'), q[0], q[1] + r + 10, { font: mono(10), col: age < 0 ? app.look().ui.ui : col, a: f, align: 'center' });
      },
      at: (q) => 0.7 + 2.3 * (0.55 * hash(q[4]) + 0.45 * Math.hypot(q[5] - 0.5, q[6] - 0.5) * 1.4),   // the middle first, mostly
      ground(g, t) {
        if (t > 3.5) { full(g, 1); return; }
        const p = new Path2D(), flash = [];
        for (const q of tiles(64)) { const age = t - this.at(q); if (age > 0) p.rect(q[0], q[1], q[2], q[3]); if (age > -0.3 && age < 0.5) flash.push([q, age]); }
        veil(g, 1, p); full(g, 1, p);
        // noise where there's no picture yet
        const n = S.noise || (S.noise = noise());
        g.save(); const no = new Path2D(); no.rect(0, 0, W(), H()); no.addPath(p); g.clip(no, 'evenodd');
        // (each lot melting into the next, a few a second: nothing here is to flash)
        const f = Math.floor(t * 2.5), k = t * 2.5 - f;
        for (const [i, a] of [[f, 1 - k], [f + 1, k]]) {
          const ox = Math.floor(hash(i) * 256), oy = Math.floor(hash(i + 3) * 256); g.globalAlpha = 0.24 * Math.sqrt(a);
          for (let y = -oy; y < H(); y += 256) for (let x = -ox; x < W(); x += 256) g.drawImage(n, x, y);
        }
        g.restore();
        for (const [q, age] of flash) { g.fillStyle = rgba(S.look.ui.ui, 0.26 * (age < 0 ? 1 + age / 0.3 : 1 - age / 0.5)); g.fillRect(q[0] + 1, q[1] + 1, q[2] - 2, q[3] - 2); }
      },
      over(g, t) {
        const L = S.look, a = 1 - seg(t, 4.6, 5.2), I = S.info, x = W() * 0.05, y = H() * 0.3;
        const rows = [[0.15, 'SENSOR FUSION // ' + I.map], [0.45, 'SRC 1  EO/IR ........ ACQUIRED'], [0.9, 'SRC 2  SAR .......... ACQUIRED'], [1.4, 'SRC 3  ELINT ........ ACQUIRED'], [2, 'REGISTRATION ........ ' + (t < 3 ? (4.8 * (1 - seg(t, 2, 3)) + 0.3).toFixed(1) + ' M' : 'LOCKED')], [2.9, 'TRACKS .............. ' + String(S.units.filter((u) => t >= u.at).length).padStart(3, '0')]];
        const shown = rows.filter((r) => t > r[0]).length;
        if (a > 0 && shown) { g.fillStyle = rgba(L.ui.bg, 0.75 * a); g.fillRect(x - 14, y - 18, 330, shown * 20 + 16); g.fillStyle = rgba(L.ui.ui, 0.8 * a); g.fillRect(x - 14, y - 18, 2, shown * 20 + 16); }
        rows.forEach(([from, s], i) => { if (t > from) text(g, s.slice(0, Math.floor((t - from) * 90)), x, y + i * 20, { font: mono(14), col: i ? L.ui.ui : L.ui.hi, a, space: 1 }); });
        units(g, this, S.units, S.t);
      },
    },

    casefile: {
      time: 7, units: [4, 5.4], order: (u) => u.x,
      span: [0.1, 1.5],
      unit(g, u, q, age, col, foot, all) {
        if (all.some((o) => o !== u && o.at < u.at && Math.hypot(o.sx - u.sx, o.sy - u.sy) < 30)) return;   // (one ring round those close together)
        const k = out(seg(age, -0.1, 0.4)), a = 1 - seg(age, 0.9, 1.5);
        g.strokeStyle = col; g.lineWidth = 1.8; g.globalAlpha = 0.85 * a; g.beginPath();
        for (let i = 0; i <= 40 * k; i++) { const b = i / 40 * TAU * 1.12 - 2 + u.rnd, r = 17 + 2.5 * Math.sin(b * 1.7 + u.rnd * 9) + i * 0.05; g.lineTo(q[0] + r * Math.cos(b) * 1.15, q[1] + r * Math.sin(b)); }
        g.stroke(); g.globalAlpha = 1;
      },
      ground(g, t) {
        const done = seg(t, 4.1, 5);
        veil(g, 1 - done);
        // ruled in pencil first
        const rule = seg(t, 0.1, 0.9) * (1 - done);
        if (rule > 0) { g.strokeStyle = rgba(S.look.ui.dim, 0.3); g.lineWidth = 1; g.beginPath(); const n = Math.round(W() / 110); for (let i = 1; i < n; i++) { const x = i * W() / n, k = seg(t, 0.1 + 0.4 * i / n, 0.5 + 0.4 * i / n); g.moveTo(x, 0); g.lineTo(x + 1, H() * k); } const m = Math.round(H() / 110); for (let i = 1; i < m; i++) { const y = i * H() / m, k = seg(t, 0.2 + 0.4 * i / m, 0.6 + 0.4 * i / m); g.moveTo(0, y); g.lineTo(W() * k, y + 1); } g.globalAlpha = 1 - done; g.stroke(); g.globalAlpha = 1; }
        // the shore, then the heavier contours, then the rest: from the left, each at a pen's own speed
        const from = [2, 1.4, 0.5, 1.4], over = [1.2, 1.2, 1, 1.6];
        lines(g, 1 - done, (l) => { const s = from[l.kind] + over[l.kind] * (0.75 * l.across + 0.25 * l.rnd); return inOut(seg(t, s, s + 0.35 + Math.min(1, l.len / 160))); }, { tips: 2.5 });
        full(g, done);
      },
      over(g, t) {
        const I = S.info, L = S.look, gone = 1 - seg(t, 6.2, 6.9), type = (s, from) => s.slice(0, Math.max(0, Math.floor((t - from) * 32)));
        const f = (px) => '700 ' + px + 'px "Courier New", monospace', x = W() * 0.06, y = H() * 0.14, rows = ['CASE FILE: ' + I.title.slice(0, 40), 'AREA:      ' + I.map, 'SHEETS:    ' + I.steps];
        rows.forEach((r, i) => text(g, type(r, 0.4 + i * 1.1), x, y + i * 24, { font: f(18), col: L.ui.hi, a: 0.9 * gone }));
        // each unit ringed in red pencil, round and a bit more, not quite true
        units(g, this, S.units, S.t);
        // and the stamp comes down
        const s = seg(t, 5.2, 5.38);
        if (s > 0) {
          const big = 1 + 1.1 * (1 - s * s), col = L.side.red;
          g.save(); g.translate(W() * 0.77 + (s >= 1 && t < 5.46 ? 3 : 0), H() * 0.2); g.rotate(-0.14); g.scale(big, big); g.globalAlpha = 0.82 * s * gone;
          g.font = f(46); const w = 330; g.strokeStyle = col; g.lineWidth = 5; g.strokeRect(-w / 2, -40, w, 80); g.lineWidth = 1.5; g.strokeRect(-w / 2 + 7, -33, w - 14, 66);
          text(g, 'BRIEFING', 0, -6, { font: f(46), col, align: 'center', a: 0.82 * s * gone, space: 4 }); text(g, 'EYES ONLY · NOT TO BE COPIED', 0, 22, { font: f(12), col, align: 'center', a: 0.82 * s * gone });
          g.restore();
        }
      },
    },

    colour: {
      // a page from a well-made presentation: the title and figures on white, the map in a
      // window beside them, which then opens out to the whole screen
      time: 6.6, units: [4.6, 5.7], order: (u) => u.far, turn: { b: 12, p: -8, z: -0.45, until: 4.8, left: 0.42, slide: [3, 4.4] }, first: '#fbfcfd',
      span: [0, 0.8],
      unit(g, u, q, age, col) {   // a clean pulse
        const f = age / 0.8, r = 6 + 26 * out(f);
        g.fillStyle = col; g.globalAlpha = 0.28 * (1 - f); g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.fill();
        g.strokeStyle = col; g.lineWidth = 2; g.globalAlpha = 1 - f; g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.stroke(); g.globalAlpha = 1;
      },
      ground(g, t) {
        const done = seg(t, 4.9, 5.5);
        if (app.state.ground !== 'picture') veil(g, 1 - done);
        lines(g, 1 - done, (l) => { const s = 0.9 + 1.7 * l.far + 0.5 * l.rnd; return out(seg(t, s, s + 0.8)); });
        full(g, done);
      },
      over(g, t) {
        const w = W(), h = H(), I = S.info, page = '#fbfcfd', ink = '#0a1520', grey = '#6b7985', blue = S.look.side.blue, big = inOut(seg(t, 3, 4.3)), gone = seg(t, 2.8, 3.3);
        if (big < 1) {
          // the page, but for the window
          const x = w * 0.47 * (1 - big), y = h * 0.12 * (1 - big), ww = w * (0.47 + 0.53 * big) , hh = h * (0.76 + 0.24 * big), r = 18 * (1 - big), win = new Path2D();
          if (win.roundRect) win.roundRect(x, y, ww, hh, r); else win.rect(x, y, ww, hh);
          const p = new Path2D(); p.rect(0, 0, w, h); p.addPath(win);
          g.save(); g.fillStyle = page; g.shadowColor = 'rgba(20, 40, 60, .28)'; g.shadowBlur = 40; g.shadowOffsetY = 14; g.fill(win);   // (its shadow; then the map shows through)
          g.restore(); g.save(); g.globalCompositeOperation = 'destination-out'; g.fill(win); g.restore();
          g.save(); g.globalCompositeOperation = 'destination-over'; g.fillStyle = page; g.fill(p, 'evenodd'); g.restore();
          // a block of blue across it, drawing the map in behind
          const a = inOut(seg(t, 0.25, 0.8)), b = inOut(seg(t, 0.85, 1.5));
          if (b < 1) { g.save(); g.clip(win); g.fillStyle = page; g.fillRect(x + ww * b, y, ww, hh); g.fillStyle = blue; g.fillRect(x + ww * b, y, ww * Math.max(0, a - b), hh); g.restore(); }
        }
        if (gone < 1) {
          const x = w * 0.07 - 60 * gone * gone, fade = 1 - gone, room = w * 0.36, s = clamp(w / 1500) * 0.5 + 0.55;
          // each line comes up from behind its own edge
          const rise = (str, y, px, from, col, wt, sp = 0) => { const k = out(seg(t, from, from + 0.6)); if (k <= 0) return; g.save(); g.beginPath(); g.rect(x - 4, y - px * 0.62, room + 60, px * 1.2); g.clip(); text(g, str, x, y + px * 1.2 * (1 - k), { font: head(px, wt), col, a: fade, space: sp }); g.restore(); };
          let px = 76 * s; const wrap = () => { const l = ['']; g.font = head(px, 700); for (const word of I.title.split(/\s+/)) { const n = (l[l.length - 1] + ' ' + word).trim(); if (l[l.length - 1] && g.measureText(n).width > room) l.push(word); else l[l.length - 1] = n; } return l; };
          let rows = wrap();
          while (px > 26 && (rows.length > 3 || rows.some((r) => g.measureText(r).width > room))) { px *= 0.92; rows = wrap(); }
          const top = h * 0.44 - rows.length * px * 0.5, foot = top + rows.length * px * 0.98 + 14 * s;
          g.globalAlpha = fade; g.fillStyle = blue; g.fillRect(x, top - px * 0.5 - 44 * s, 52 * s * out(seg(t, 0.2, 0.7)), 4); g.globalAlpha = 1;
          rise('MISSION BRIEFING', top - px * 0.5 - 18 * s, 15 * s, 0.35, blue, 600, 3);
          rows.forEach((r, i) => rise(r, top + i * px * 0.98 + px * 0.14, px, 0.5 + i * 0.12, ink, 700));
          rise(I.map, foot, 21 * s, 0.85, grey, 500, 2);
          g.globalAlpha = fade * 0.25; g.fillStyle = ink; g.fillRect(x, foot + 34 * s, room * out(seg(t, 0.9, 1.7)), 1); g.globalAlpha = 1;
          const air = S.units.filter((u) => u.o.kind === 'air' || u.o.kind === 'heli').length;   // the figures, counting up
          [[air, 'AIRCRAFT'], [S.units.length - air, 'SURFACE UNITS'], [I.steps, 'STEPS']].forEach(([n, name], i) => {
            const k = out(seg(t, 1.1 + i * 0.12, 2.2 + i * 0.12)), cx = x + i * room / 3, a = fade * seg(t, 1.1 + i * 0.12, 1.4 + i * 0.12);
            text(g, String(Math.round(n * k)), cx, foot + 76 * s, { font: head(46 * s, 600), col: ink, a });
            text(g, name, cx, foot + 110 * s, { font: head(14 * s), col: grey, a, space: 1.2 });
          });
        }
        units(g, this, S.units, S.t);
      },
    },

    bdf: {
      time: 5.4, units: [3.6, 4.7], order: (u) => u.x,
      span: [0, 0.7],
      unit(g, u, q, age, col) { corners(g, q[0], q[1], 30 - 16 * out(seg(age, 0, 0.3)), col, 1 - seg(age, 0.3, 0.7)); },
      ground(g, t) {
        if (t > 4.2) { full(g, 1); return; }
        const p = new Path2D(), q = new Path2D(), lit = [];
        for (const b of tiles(80)) { const age = t - (2 + 1.5 * (b[5] * 0.5 + b[6] * 0.5) + 0.25 * hash(b[4])); if (age > 0) p.rect(b[0], b[1], b[2], b[3]); if (age > -0.2 && age < 0.25) { q.rect(b[0] + 3.5, b[1] + 3.5, b[2] - 7, b[3] - 7); if (age < 0.12) lit.push(b); } }
        veil(g, 1, p); full(g, 1, p);
        g.strokeStyle = rgba(S.look.ui.ui, 0.55); g.lineWidth = 1; g.stroke(q);
        g.fillStyle = rgba(S.look.ui.ui, 0.1); for (const b of lit) g.fillRect(b[0] + 4, b[1] + 4, b[2] - 8, b[3] - 8);
      },
      over(g, t) {
        const L = S.look, I = S.info, a = 1 - seg(t, 2, 2.5), x = W() / 2, y = H() * 0.4;
        if (a > 0) {
          emblem(g, 'boscali', x, y, 150, L.ui.hi, seg(t, 0.1, 1.3), a);
          text(g, 'BOSCALI DEFENSE FORCE', x, y + 112, { font: head(26, 700), col: L.ui.hi, align: 'center', space: 6, a: a * seg(t, 0.6, 1) });
          [[0.7, 'COMMAND NET ........ ' + (t > 1.1 ? 'JOINED' : '')], [1.1, 'AUTHENTICATION ..... ' + (t > 1.55 ? 'ACCEPTED' : '')], [1.5, 'ORDERS ............. ' + I.title.slice(0, 26)]].forEach(([from, s], i) => { if (t > from) text(g, s, x - 170, y + 152 + i * 22, { font: mono(14), col: i === 2 ? L.ui.hi : L.ui.ui, a }); });
        }
        units(g, this, S.units, S.t);
      },
    },

    pala: {
      time: 7, units: [4.9, 6.1], order: (u) => u.far, turn: { b: -28, p: -10, until: 5.2 },
      span: [0.4, 0.6],
      unit(g, u, q, age, col, b) {
        const f = age < 0 ? seg(age, -0.4, 0) : 1, r = age < 0 ? 60 * (1 - out(f)) + 8 : 8 + 26 * out(age / 0.6);
        g.globalAlpha = age < 0 ? f : 1 - age / 0.6; g.strokeStyle = age < 0 ? '#ff8a1e' : col; g.lineWidth = 1.6; g.beginPath(); g.ellipse(b[0], b[1], r, r * 0.6, 0, 0, TAU); g.stroke();
        if (age < 0) { g.beginPath(); g.moveTo(q[0], q[1] - 120 * (1 - f)); g.lineTo(q[0], q[1] - 120 * (1 - f) - 34); g.stroke(); }
        g.globalAlpha = 1;
      },
      ground(g, t) {
        const done = seg(t, 5.3, 6);
        veil(g, 1 - done);
        lines(g, (1 - done) * seg(t, 2.1, 2.5), (l) => seg(t, 2.1 + 1.1 * l.far, 2.7 + 1.1 * l.far), { rise: over_(seg(t, 2.9, 4.9)), hot: S.look.ribbon ? '#ff8a1e' : null, wide: 3 });
        if (S.look.frame) SCENES.slab.frame(g, seg(t, 2.1, 3.3), 1 - done);
        full(g, done);
      },
      over(g, t) {
        const L = S.look, I = S.info, k = seg(t, 0.1, 0.45), away = seg(t, 2.2, 2.7), o = '#ff8a1e';
        if (away < 1) {   // the program's own splash, square in the middle of the screen
          const w = 560, h = 320, a = out(k) * (1 - away), s = (0.94 + 0.06 * out(k)) * (1 + 0.12 * away * away);
          g.save(); g.translate(W() / 2, H() / 2); g.scale(s, s); g.translate(-w / 2, -h / 2); g.globalAlpha = a;
          const b = g.createLinearGradient(0, 0, w, h); b.addColorStop(0, '#2a1a0c'); b.addColorStop(1, '#0c0804');
          g.fillStyle = b; g.fillRect(0, 0, w, h); g.strokeStyle = rgba(o, 0.7); g.lineWidth = 1; g.strokeRect(0.5, 0.5, w, h); g.fillStyle = o; g.fillRect(0, 0, w, 4);
          emblem(g, 'kramenka', 96, 118, 110, '#ffffff', seg(t, 0.2, 1), a);
          const tx = (s2, x, y, px, col, sp = 1, wt = 600) => text(g, s2, x, y, { font: head(px, wt), col, a, space: sp });
          tx('KRAMENKA INDUSTRIES', 180, 72, 16, o, 4); tx('TACTICAL SUITE', 178, 108, 42, '#ffffff', 1, 700); tx('4', 470, 108, 42, o, 0, 700); tx('MISSION PLANNING AND BRIEFING', 180, 140, 14, L.ui.ui, 2);
          tx('EXPORT EDITION · LICENSED TO: PALA', 40, 218, 13, L.ui.dim, 2);
          const n = seg(t, 0.5, 2.05), f = n < 0.35 ? n * 0.8 : n < 0.6 ? 0.28 + (n - 0.35) * 0.4 : 0.38 + (n - 0.6) * 1.55;   // (it sticks, as they do)
          g.fillStyle = 'rgba(255, 255, 255, .12)'; g.fillRect(40, 270, w - 80, 6); g.fillStyle = o; g.fillRect(40, 270, (w - 80) * f, 6);
          tx(['CHECKING LICENCE…', 'LOADING TERRAIN: ' + I.map + '…', 'LOADING UNIT LIBRARY…', 'OPENING ' + I.title.slice(0, 32) + '…'][Math.min(3, Math.floor(n * 4))], 40, 252, 13, L.ui.ui, 1);
          g.restore();
        }
        units(g, this, S.units, S.t);
      },
    },

    // less motion asked for
    plain: { span: [0, 0], unit() {}, time: 0.9, units: [0, 0], order: () => 0, ground(g, t) { veil(g, 1 - seg(t, 0.1, 0.8)); full(g, seg(t, 0.1, 0.8)); }, over() {} },
  };
  function noise() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'), d = x.createImageData(256, 256), [r, g, b] = [1, 3, 5].map((i) => parseInt(S.look.ui.ui.slice(i, i + 2), 16));
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(); d.data[i] = r * v; d.data[i + 1] = g * v; d.data[i + 2] = b * v; d.data[i + 3] = v * v * 255; }
    x.putImageData(d, 0, 0); return c;
  }

  // ---------- running one ----------
  // info: { title, steps }. The camera must be on its way to where the briefing starts: the
  // opening waits, dark, till it's there, works out what to draw, and begins
  function start(info) {
    stop();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    S = { scene: SCENES[calm ? 'plain' : app.state.look] || SCENES.plain, look: app.look(), info: Object.assign({}, info), wait: 0, ready: false, t: 0, t0: 0, units: [], lines: [], byUnit: new Map(), marks: {}, done: info.done };
    S.info.title = String(info.title || 'BRIEFING').toUpperCase();
    document.body.classList.add('opening'); cv.hidden = false;
  }
  function ready(now) {
    const { map } = app, R = app.relief(), m = app.terrain(), c = map.getCenter(), D = Wire.DEG, sc = S.scene;
    S.map = m || { size: [80000, 80000] }; S.info.map = String((m && m.name) || 'BLANK MAP').toUpperCase();
    S.cx = c.lng * D; S.cz = c.lat * D;
    S.view = 0.5 * Math.min(W(), H() * 1.5) * D * 360 / (512 * Math.pow(2, map.getZoom()));   // about half of what's across the screen, in metres
    if (sc !== SCENES.plain) S.lines = sc.turn || sc === SCENES.casefile ? Wire.lines(map, R, m, app.state.ground) : [];
    let top = 1;
    S.lines.forEach((l, i) => { l.rnd = hash(i); l.far = clamp(Math.hypot(l.c, l.r) / 1.2); l.across = clamp((l.c + 1) / 2); if (l.far < 1) for (let q = 2; q < l.p.length; q += 3) if (l.p[q] > top) top = l.p[q]; });
    S.top = top;
    S.full = document.createElement('canvas'); S.full.width = Math.round(W() * app.dpr()); S.full.height = Math.round(H() * app.dpr());
    app.drawGround(S.full.getContext('2d'));
    // the units, in the order this look brings them up
    const P = app.P(), [a, b] = sc.units;
    const us = app.units().map((u, i) => {
      const q = P(u.lon, u.lat, u.z), dx = q[0] - W() / 2, dy = q[1] - H() / 2;
      return Object.assign(u, { i, sx: q[0], sy: q[1], rnd: hash(i + 400), x: clamp(q[0] / W()), y: clamp(q[1] / H()), far: clamp(Math.hypot(dx, dy) / Math.hypot(W(), H()) * 2), turn: ((Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU) / TAU, high: u.z });
    });
    if (sc !== SCENES.flat && us.length > 1) {   // (FLAT's come up right under the sweep; the rest evenly, one after another)
      us.sort((p, q) => sc.order(p) - sc.order(q)); us.forEach((u, i) => { u.at = a + (b - a) * i / (us.length - 1); });
    } else for (const u of us) u.at = a + (b - a) * clamp(sc.order(u));
    S.units = us; S.byUnit = new Map(us.map((u) => [u.o, u]));
    S.home = { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), padding: { left: 0, right: 0, top: 0, bottom: 0 } };
    S.ready = true; S.t0 = now;
  }
  // before each frame is drawn: on to its time, and the camera with it
  function step(now) {
    if (!S) return;
    if (!S.ready) { if (++S.wait > 3 && !app.state.gliding || S.wait > 60) ready(now); return; }
    S.t = S.held !== undefined ? S.held : Math.max(0, (now - S.t0) / 1000);
    if (S.t >= S.scene.time) { stop(); return; }
    const T = S.scene.turn;
    if (!T || S.settled) return;
    const k = 1 - inOut(seg(S.t, 0, T.until)), h = S.home;
    S.settled = k <= 0;
    const pad = T.left ? { left: T.left * W() * (1 - inOut(seg(S.t, ...T.slide))), right: 0, top: 0, bottom: 0 } : h.padding;   // (the map's middle off to the right, for now)
    app.map.jumpTo({ padding: pad, center: h.center, zoom: h.zoom + (T.z || 0) * k, bearing: h.bearing + (T.b || 0) * k, pitch: Math.max(0, h.pitch + (T.p || 0) * k) });
  }
  // (hurried on by a key, or done)
  function stop() {
    if (!S) return;
    const s = S; S = null;
    if (s.home && s.scene.turn && !s.settled) app.map.jumpTo(s.home);
    document.body.classList.remove('opening');
    cv.hidden = true; cv.width = cv.height = 1;
    app.redraw();
    if (s.done) s.done();
  }
  function ground(g) { if (!S.ready) { veil(g, 1); return; } g.save(); S.scene.ground(g, S.t); g.restore(); }
  function over() {
    if (!S) return;
    const d = app.dpr(), w = Math.round(W() * d), h = Math.round(H() * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    g2.setTransform(d, 0, 0, d, 0, 0); g2.clearRect(0, 0, W(), H());
    if (!S.ready) { if (S.scene.first) { g2.fillStyle = S.scene.first; g2.fillRect(0, 0, W(), H()); } return; }
    g2.save(); S.scene.over(g2, S.t); g2.restore();
    if (!S.info.film) text(g2, 'ANY KEY SKIPS THIS', W() / 2, H() - 26, { font: '400 11px ' + S.look.ui.font, col: S.look.ui.ui, align: 'center', space: 2, a: 0.6 * seg(S.t, 0.8, 1.2) * (1 - seg(S.t, 3, 3.5)) });
  }
  function hides(o) { if (!S) return waits(o); if (!S.ready) return true; const u = S.byUnit.get(o); return u ? S.t < u.at : S.t < S.scene.units[1]; }
  // how strongly the routes, arrows and drawings show: they come up last, together
  function marks() { return !S ? 1 : S.ready ? seg(S.t, Math.max(S.scene.units[1] - 0.3, 0), S.scene.time - 0.1) : 0; }

  // ---------- units that come later ----------
  // In a plan, a unit that wasn't there a moment ago (its step reached, or just placed)
  // comes in the look's own way, as its opening has it. seen: each token there, and when it
  // shows, in seconds. Presenting, it waits for its entrance; planning, it's there at once,
  // to be picked up. Stepping back brings them without a fuss.
  // Presenting, a step's new drawings are drawn in too, all together, and its units after
  const SHAPES = 0.7;   // seconds a drawing takes; the units needn't wait for the end of it
  let A = null;
  function arrivals(id, live, t, now, shapes) {
    if (!id) { A = null; return; }
    const s = now / 1000, quiet = !A || A.id !== id || !!S || t < A.t - 0.01 || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const seen = new Map(), drawn = new Map(), sc = SCENES[app.state.look] || SCENES.plain, shown = window.Plan.presenting();
    let n = 0, from = s;
    for (const L of shapes) {
      const at = A && !S ? A.drawn.get(L) : undefined;
      drawn.set(L, at !== undefined ? at : quiet || !shown ? -1e9 : s);
      from = Math.max(from, drawn.get(L) + 0.65 * SHAPES);
    }
    for (const o of live) {
      if (!o.planTok || t < o.t0 || t > o.t1) continue;
      const k = o.planTok.id, at = A && A.seen.get(k);
      seen.set(k, at !== undefined && !S ? at : quiet ? -1e9 : shown ? from + sc.span[0] + Math.min(0.6, 0.07 * n++) : s);
    }
    A = { id, t, seen, drawn, s, sc, look: app.state.look, on: false };
    for (const at of drawn.values()) if (s < at + SHAPES + 0.05) A.on = true;
    for (const at of seen.values()) if (s < at + sc.span[1] + 0.05) A.on = true;
  }
  // A new drawing, as much of it as has been drawn: the rest is clipped away. pts: it on the
  // screen, from its start. True when it did (the caller restores g)
  function reveal(g, L, pts) {
    const at = A && A.on && !S ? A.drawn.get(L) : undefined, k = at === undefined ? 1 : (A.s - at) / SHAPES;
    if (k >= 1) return false;
    const q = pts(), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), pad = 60, path = new Path2D(), e = inOut(clamp(k));
    const x0 = Math.max(-pad, Math.min(...xs) - pad), x1 = Math.min(W() + pad, Math.max(...xs) + pad), y0 = Math.max(-pad, Math.min(...ys) - pad), y1 = Math.min(H() + pad, Math.max(...ys) + pad);
    if (A.look === 'retro') path.rect(x0, y0, x1 - x0, Math.max(0, Math.floor((y1 - y0) * e / 6) * 6));   // scanned in, line by line
    else if (A.look === 'fusion') { const n = 36; for (let y = y0, i = 0; y < y1; y += n) for (let x = x0; x < x1; x += n) if (hash(++i) < e) path.rect(x, y, n, n); }   // in tiles
    else if (A.look === 'tactical' || A.look === 'slab' || A.look === 'pala') path.rect(x0, y1 - (y1 - y0) * e, x1 - x0, (y1 - y0) * e);   // from the ground up
    else if (A.look === 'flat') { const x = (x0 + x1) / 2, y = (y0 + y1) / 2; path.moveTo(x, y); path.arc(x, y, Math.hypot(x1 - x0, y1 - y0), -TAU / 4, -TAU / 4 + TAU * e); path.closePath(); }   // swept round
    else path.arc(q[0][0], q[0][1], e * Math.max(...q.map((p) => Math.hypot(p[0] - q[0][0], p[1] - q[0][1]))) + pad * e, 0, TAU);   // from where it starts, as a hand would
    g.save(); g.clip(path);
    return true;
  }
  const waits = (o) => !!(A && A.on && o.planTok && A.seen.get(o.planTok.id) > A.s);
  function arrive(g) {
    if (!A || !A.on || S) return;
    const P = app.P(), us = app.units().filter((u) => u.o.planTok && A.seen.get(u.o.planTok.id) > A.s - A.sc.span[1] - 0.1);
    const nth = [...A.seen.keys()];   // (each the same number all the way through)
    us.forEach((u) => { const i = nth.indexOf(u.o.planTok.id), q = P(u.lon, u.lat, u.z); Object.assign(u, { i, at: A.seen.get(u.o.planTok.id) + i * 1e-6, sx: q[0], sy: q[1], rnd: hash(i + 400) }); });
    g.save(); units(g, A.sc, us, A.s); g.restore();
  }

  function init(a) {
    app = a; cv = document.getElementById('opening'); g2 = cv.getContext('2d');
    addEventListener('pointerdown', (e) => { if (S) { stop(); e.preventDefault(); e.stopPropagation(); } }, true);
    addEventListener('wheel', () => stop(), { capture: true, passive: true });
    addEventListener('resize', () => stop());
  }
  window.Opening = { init, start, stop, on: () => !!S, arrivals, arrive, reveal, arriving: () => !!(A && A.on), step, ground, over, hides, marks, canvas: () => (S ? cv : null),
    hold: (t) => { if (S && S.ready) S.held = t; return !!(S && S.ready); } };   // (from the console: stopped at a moment in it)
})();
