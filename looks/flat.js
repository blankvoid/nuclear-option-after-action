/* FLAT: a plotting table from straight above, after Ace Combat Zero. Its aircraft (the
 * chevron, which COLOUR uses too), helicopters, counters, ticks and ranged blast are also
 * what's drawn if a look names something that isn't there. */
'use strict';
Looks.add('flat', {
  name: 'FLAT', era: 'TOP-DOWN THEATRE // 2D', wait: 'PLOTTING THE THEATRE', pitch: 0, bearing: 0, flat: true,
  hit: 'ticks', mark: 'diamond', sky: 'shade',
  blast: { how: 'ranged', hot: '#ff7a2a', core: '#fff3d6', edge: '#ffd27a' },
  // after Ace Combat Zero's briefings: amber and gold over a dark olive-brown map
  selected: '#6dffcf',   // the unit you've picked: its icon, trail and label
  ui: { bg: '#0b0905', ui: '#e2bd72', hi: '#fff3d6', dim: '#86703f', panel: 'rgba(18, 13, 6, .86)', font: 'Rajdhani, sans-serif', head: 'Rajdhani, sans-serif' },
  side: { blue: '#a8d4ff', red: '#ff3434', green: '#9cf08c', orange: '#ff8040', violet: '#c4a8ff', neutral: '#ece0c4' },
  fx: { scan: 0, grain: 0.1, vignette: 0.6 }, glow: 8, air: 'chevron', heli: 'rotor', ship: 'counter', label: '600 13px Rajdhani, sans-serif',
  grid: ['#d8b870', 0.14], groundDim: 0.8,
  terrain: {
    land: [[0, '#15110a'], [0.6, '#352c1c'], [1, '#a2916a']], sea: ['#060504', '#110e09'],
    coast: '#f2d698', glow: '#6a4614', texture: 'mosaic', amount: 0.06, contour: '#a88c58',
  },
}, {
  air: {
    chevron: { fill: [[0, -8], [6, 6], [0, 2], [-6, 6]] },
  },
  heli: ({ disc }) => ({
    // FLAT: a counter like its ships, solid with the hub cut out, under crossed blades
    rotor: [{ line: [[-6, -7], [6, 5]], width: 1.5 }, { line: [[6, -7], [-6, 5]], width: 1.5 }, { fill: [[0, -7], [2.6, -3], [2.2, 2], [0.8, 4], [0.8, 9], [-0.8, 9], [-0.8, 4], [-2.2, 2], [-2.6, -3]] }, { line: [[-2.5, 8.5], [2.5, 8.5]], width: 1.6 }, { fill: disc(0, -1, 1.3), pale: true }],
  }),
  ship: ({ outline, fill, cut, along, disc }) => ({
    // FLAT, a wargame's counter: solid, with its turrets cut out, the more the longer it is;
    // on a carrier, planes parked down the deck
    counter: {
      body: outline,
      draw(c, a, b, deck, body, { pale }) {
        const marks = [], n = deck ? along(a, 9, 2) : a < 7 ? 0 : along(a, 8);
        for (let i = 0; i < n; i++) {
          const y = -a * 0.35 + (n > 1 ? i / (n - 1) : 0.5) * a * 1.05;
          marks.push(deck ? [[0, y - 2.6], [2.6, y + 2.2], [0, y + 0.9], [-2.6, y + 2.2]] : disc(0, y, Math.min(1.5, b * 0.42)));
        }
        fill(c, body); cut(c, pale, 1, marks);
      },
    },
  }),
  vehicle: ({ fill, cut, box, disc, arms }) => ({
    // FLAT: a wargame's counter, its turret or load cut out
    counter(c, P, kind, { pale }) { arms(c, P, 2); fill(c, ...P.body); if (P.eye) cut(c, pale, 1, [kind === 'support' ? box(P.eye[0], P.eye[1], 4, 4.6) : disc(...P.eye)]); },
  }),
  hit: ({ CORNERS }) => ({
    // four ticks, as a gunsight's
    ticks(p, go) { const a = 27 - 9 * go; for (const [x, y] of CORNERS) { p.moveTo(x * a, y * a); p.lineTo(x * (a + 11), y * (a + 11)); } },
  }),
  blast: ({ TAU, fireball, cross }) => {
    const NICE = [100, 250, 500, 1000, 2000, 5000, 10000, 20000];
    const step = (reach, n) => NICE.find((x) => reach / x <= n) || 50000;
    return {
      // FLAT: ranged like a gunsight: a ring at each round distance as the wave passes it,
      // and a scale of ticks round the edge
      ranged(S) {
        const rim = S.ring(S.R), by = step(S.reach, 5);
        S.fill(rim, S.hot, 0.12 * S.left);
        for (let r = by; r < S.R - by * 0.15; r += by) { S.stroke(S.ring(r), S.edge, 0.5 * S.left, 1); }
        const ticks = new Path2D(), k = S.R / S.reach;
        for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, o = S.R + S.reach * (i % 6 ? 0.03 : 0.075) * k; ticks.addPath(S.line([S.at(Math.cos(a) * S.R, Math.sin(a) * S.R), S.at(Math.cos(a) * o, Math.sin(a) * o)])); }
        S.stroke(ticks, S.edge, 0.85 * S.left, 1.2); S.stroke(rim, S.moving ? S.core : S.hot, 0.95 * S.left, 2.2);
        cross(S, 0.12, S.edge, 0.8 * S.left);
        fireball(S);
      },
    };
  },
  mark: ({ edge, poly }) => ({
    // FLAT's: the corners of a diamond, and a plain counter
    diamond: {
      corners(c, S) {
        const { x, y, d } = S, k = d * 0.42;
        edge(c, S, () => { for (const [u, v] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const ex = x + u * d, ey = y + v * d; c.moveTo(ex + (u ? -u * k : -k), ey + (v ? -v * k : -k)); c.lineTo(ex, ey); c.lineTo(ex + (u ? -u * k : k), ey + (v ? -v * k : k)); } });
      },
      plate(c, S) {
        const { x, y, w, h, nw, big, bg, col } = S;
        c.fillStyle = bg; c.fillRect(x - 2 * big, y - 2 * big, w + 4 * big, h + 4 * big);
        c.fillStyle = col; c.fillRect(x, y, nw, h); c.strokeRect(x, y, w, h);
      },
    },
  }),
  sky: {
    // FLAT: a printer's tint, as a theatre map has for its high ground: rows of fine dots
    shade: Object.assign((c, S) => {
      c.fillStyle = S.rgba(S.ui.hi, 0.07); c.fill(S.path, 'evenodd');
      c.fillStyle = S.tile(8, 8, (t) => { t.fillStyle = S.rgba(S.ui.hi, 0.62); t.beginPath(); for (const [x, y] of [[2, 2], [6, 6]]) { t.moveTo(x + 1.15, y); t.arc(x, y, 1.15, 0, Math.PI * 2); } t.fill(); });
      c.fill(S.path, 'evenodd');
      c.strokeStyle = S.rgba(S.ui.hi, 0.8); c.lineWidth = 1.2 * S.px; c.lineJoin = 'round'; c.stroke(S.path);
    }, { flash: () => '#d9ccff' }),   // (cold: its own cream is what its explosions are)
  },
  opening: ({ O, TAU, seg, out, rgba, W, H, veil, full, text, units, head }) => ({
    // a radar sweep goes round once, uncovering the chart, contacts and all
    flat: {
      time: 5.6, units: [0.7, 4.1], order: (u) => u.turn,
      swept: true,
      reveal(p, x0, y0, x1, y1, k) { const x = (x0 + x1) / 2, y = (y0 + y1) / 2; p.moveTo(x, y); p.arc(x, y, Math.hypot(x1 - x0, y1 - y0), -TAU / 4, -TAU / 4 + TAU * k); p.closePath(); },   // swept round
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
          const f = g.createConicGradient(a - 0.7, x, y); f.addColorStop(0, rgba(O.S.look.ui.ui, 0)); f.addColorStop(0.7 / TAU, rgba(O.S.look.ui.ui, 0.34)); f.addColorStop(0.7 / TAU + 0.0005, rgba(O.S.look.ui.ui, 0));
          g.save(); g.clip(p); g.fillStyle = f; g.fillRect(0, 0, W(), H()); g.restore();
        }
      },
      over(g, t) {
        const x = W() / 2, y = H() / 2, R = this.R(), k = seg(t, 0.7, 4.1), gone = 1 - seg(t, 4.1, 5), r = Math.min(W(), H()) * 0.44, L = O.S.look, open_ = out(seg(t, 0, 0.7));
        g.save(); g.globalAlpha = gone; g.strokeStyle = L.ui.ui; g.lineWidth = 1;
        for (let i = 1; i <= 4; i++) { g.globalAlpha = gone * (i === 4 ? 0.8 : 0.25); g.beginPath(); g.arc(x, y, r * i / 4, -Math.PI / 2, -Math.PI / 2 + TAU * open_); g.stroke(); }
        g.globalAlpha = gone * 0.8; g.beginPath();
        for (let d = 0; d < 360 * open_; d += 5) { const a = d * Math.PI / 180 - Math.PI / 2, l = d % 30 ? 5 : 12; g.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); g.lineTo(x + (r + l) * Math.cos(a), y + (r + l) * Math.sin(a)); }
        g.stroke();
        for (let d = 0; d < 360 * open_; d += 30) { const a = d * Math.PI / 180 - Math.PI / 2; text(g, String(d).padStart(3, '0'), x + (r + 26) * Math.cos(a), y + (r + 26) * Math.sin(a), { font: head(12), col: L.ui.ui, align: 'center', a: gone * 0.8 }); }
        if (k > 0 && k < 1) { const a = -Math.PI / 2 + k * TAU; g.globalAlpha = 1; g.strokeStyle = L.ui.hi; g.lineWidth = 1.6; g.shadowColor = L.ui.ui; g.shadowBlur = 10; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R * Math.cos(a), y + R * Math.sin(a)); g.stroke(); }
        g.restore();
        units(g, this, O.S.units, O.S.t);
      },
    },
  }),
  phase: ({ out, seg, rgba, W, words }) => ({
    // FLAT: two rules drawn out from the middle, with the plotting table's ticks along them
    flat(g, t, P) {
      const w = W(), { y, h, a, k, ui } = P, half = w / 2 * k, dark = g.createLinearGradient(0, 0, w, 0);
      for (const [p, b] of [[0, 0], [0.25, 0.88], [0.75, 0.88], [1, 0]]) dark.addColorStop(p, rgba(ui.bg, b * a * k));
      g.fillStyle = dark; g.fillRect(0, y - h / 2, w, h);
      g.strokeStyle = rgba(ui.ui, 0.85 * a); g.lineWidth = 1.4; g.beginPath();
      for (const j of [-1, 1]) {
        const e = y + j * h / 2;
        g.moveTo(w / 2 - half, e); g.lineTo(w / 2 + half, e);
        for (let d = 0; d < half; d += 26) for (const i of [-1, 1]) { g.moveTo(w / 2 + i * d, e); g.lineTo(w / 2 + i * d, e - j * (d % 130 ? 5 : 11)); }
      }
      g.stroke();
      words(g, P, w / 2, { space: 9, glow: 8, a: out(seg(t, 0.2, 0.6)) });
    },
  }),
  ending: ({ TAU, seg, out, rgba, W, H, line, label, facts, ENDED }) => ({
    // FLAT: a compass rose drawn out on the bare table, and the course as run, a counter to a phase
    flat(g, t, P) {
      const w = W(), h = H(), { s, ui } = P, a = P.a * seg(t, 0, 0.5), k = out(seg(t, 0.15, 1.3)), x = w / 2, most = Math.min(h * 0.32, 240 * s), rows = Math.ceil((P.facts || []).length / 2);
      const tight = w / 2 - most - 60 * s <= 150 * s && h * 0.4 + most + (180 + rows * 56) * s > h, y = h * (tight ? 0.33 : 0.4), r = tight ? Math.max(40 * s, Math.min(most, h - y - (150 + rows * 56) * s)) : most;   // (tight: a small window, taller than it's wide)
      g.fillStyle = rgba(ui.bg, 0.94 * a); g.fillRect(0, 0, w, h);
      g.strokeStyle = rgba(ui.ui, 0.5 * a); g.lineWidth = 1.2; for (const f of [1, 0.93]) { g.beginPath(); g.arc(x, y, r * f, -TAU / 4, -TAU / 4 + TAU * k); g.stroke(); }
      g.beginPath(); for (let i = 0; i < 72 * k; i++) { const c = i / 72 * TAU - TAU / 4, l = i % 18 ? (i % 6 ? 8 : 15) : 26; g.moveTo(x + Math.cos(c) * r, y + Math.sin(c) * r); g.lineTo(x + Math.cos(c) * (r + l * s), y + Math.sin(c) * (r + l * s)); } g.stroke();
      g.fillStyle = rgba(ui.ui, 0.13 * a * k); for (let i = 0; i < 8; i++) { const c = i / 8 * TAU, l = r * (i % 2 ? 0.55 : 0.9) * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(c - 0.2) * l * 0.25, y + Math.sin(c - 0.2) * l * 0.25); g.lineTo(x + Math.cos(c) * l, y + Math.sin(c) * l); g.closePath(); g.fill(); }
      const band = g.createLinearGradient(0, 0, w, 0); for (const [p, b] of [[0, 0], [0.22, 0.94], [0.78, 0.94], [1, 0]]) band.addColorStop(p, rgba(ui.bg, b * a)); g.fillStyle = band; g.fillRect(0, y - 58 * s, w, 116 * s);
      line(g, ENDED, x, y - 10 * s, { px: 68 * s, w: 700, face: ui.head, col: ui.hi, align: 'center', a: a * out(seg(t, 0.3, 0.9)), space: 10 * s, glow: 8, room: w * 0.86 }); line(g, P.title, x, y + 38 * s, { px: 21 * s, face: ui.head, col: ui.ui, align: 'center', a: a * seg(t, 0.6, 1.1), space: 4 * s, room: w * 0.8 });
      // what it came to, in the corners the rose leaves; or under it, where there's no room
      const half = Math.ceil((P.facts || []).length / 2), o = { cols: 1, high: 56 * s, px: 19 * s, face: ui.head, key: ui.ui, col: ui.hi, a: (i) => a * seg(t, 1 + i * 0.15, 1.4 + i * 0.15) }, free = w / 2 - r - 60 * s;
      if (free > 150 * s && !tight) { const fw = Math.min(free, 270 * s), v = y + 82 * s; facts(g, { facts: P.facts.slice(0, half) }, x - r - 40 * s - fw, v, Object.assign({}, o, { w: fw, align: 'left' })); facts(g, { facts: P.facts.slice(half) }, x + r + 40 * s, v, Object.assign({}, o, { w: fw, align: 'right' })); }
      else facts(g, P, w * 0.06, y + r + (tight ? 150 : 180) * s, Object.assign({}, o, { w: w * 0.88, cols: 2 }));
      const n = P.phases.length; if (!n) return;
      const step = Math.min(w * 0.88 / n, 220 * s), at = (i) => x + (i - (n - 1) / 2) * step, z = Math.min(h - 124 * s, y + r + 74 * s), run = out(seg(t, 1.2, 2.6));
      if (n > 1) { g.strokeStyle = rgba(ui.ui, 0.8 * a); g.setLineDash([9 * s, 6 * s]); g.beginPath(); g.moveTo(at(0), z); g.lineTo(at(0) + (at(n - 1) - at(0)) * run, z); g.stroke(); g.setLineDash([]); }
      P.phases.forEach((p, i) => { const b = a * seg(run, i / n, Math.min(1, i / n + 0.2)), c = 9 * s; g.fillStyle = rgba(ui.bg, b); g.fillRect(at(i) - c, z - c, 2 * c, 2 * c); g.strokeStyle = rgba(ui.hi, b); g.lineWidth = 1.8; g.strokeRect(at(i) - c, z - c, 2 * c, 2 * c); label(g, p, at(i), z + 28 * s, { px: 16 * s, face: ui.head, col: ui.hi, align: 'center', a: b, space: 2 * s, room: step - 12 * s }); });
    },
  }),
  closing: ({ O, seg, out, rgba, W, H, text, head, size, LOST, losses }) => ({
    // the counters that came off the table, laid out in rows
    flat: {
      time: 8, still: 7, wait: [5, 7.1],
      over(g, t) {
        const w = W(), h = H(), R = O.S.info.result, L = O.S.look, s = size(), a = seg(t, 0, 0.6) * (1 - seg(t, 7.1, 7.9)), wide = Math.min(w * 0.84, 900 * s), x = (w - wide) / 2, n = R.sides.length, step = 22 * s, across = Math.floor(wide / step), most = across * (n > 2 ? 3 : 4), each = Math.max(1, Math.ceil(Math.max(...R.sides.map((d) => d.all)) / most));
        g.fillStyle = rgba(L.ui.bg, 0.93 * a); g.fillRect(0, 0, w, h);
        const room = (n > 2 ? 3 : 4) * step + 74 * s; let y = h / 2 - (room * n) / 2 + 10 * s;
        text(g, R.title, x, y - 34 * s, { font: head(30 * s, 700), col: L.ui.hi, a, space: 2 }); text(g, 'OFF THE TABLE AFTER ' + R.long + (each > 1 ? '  \u00b7  ONE COUNTER FOR EVERY ' + each : ''), x + wide, y - 32 * s, { font: head(14 * s), col: L.ui.ui, align: 'right', a, space: 2 });
        for (const d of R.sides) {
          g.globalAlpha = a; g.fillStyle = rgba(L.ui.ui, 0.4); g.fillRect(x, y - 8 * s, wide * out(seg(t, 0.3, 1)), 1); g.globalAlpha = 1;
          text(g, d.name, x, y + 12 * s, { font: head(22 * s, 700), col: d.col, a, space: 2 }); text(g, losses(d), x + wide, y + 12 * s, { font: head(16 * s), col: L.ui.hi, align: 'right', a: a * seg(t, 4.4, 4.9), space: 1 });
          const marks = LOST.flatMap(([k]) => Array(Math.ceil(d.lost[k] / each)).fill(k));
          g.strokeStyle = g.fillStyle = d.col; g.lineWidth = 1.6; g.lineJoin = 'round';
          marks.forEach((k, i) => {
            const at = 0.9 + 3.3 * i / Math.max(24, marks.length), f = seg(t, at, at + 0.18); if (f <= 0) return;
            const cx = x + (i % across + 0.5) * step, cy = y + 42 * s + Math.floor(i / across) * step, r = 6.5 * s * (1.5 - 0.5 * f);
            g.globalAlpha = a * f; g.beginPath();
            if (k === 'air') { g.moveTo(cx - r, cy + r * 0.7); g.lineTo(cx, cy - r); g.lineTo(cx + r, cy + r * 0.7); g.lineTo(cx, cy + r * 0.2); } else if (k === 'sea') { g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.7, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r * 0.7, cy); } else g.rect(cx - r * 0.75, cy - r * 0.75, r * 1.5, r * 1.5);
            g.closePath(); g.stroke(); g.globalAlpha = a * f * 0.3; g.fill();
          });
          g.globalAlpha = 1; y += room;
        }
      },
    },
  }),
});
