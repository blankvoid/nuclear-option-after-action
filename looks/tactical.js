/* TACTICAL: a tilted holo table, after Ace Combat 7. Light: slices, beams and hexagons. */
'use strict';
Looks.add('tactical', {
  name: 'TACTICAL', era: 'TILTED HOLO TABLE // CRIMSON', wait: 'RAISING THE HOLO TABLE', pitch: 55, bearing: 0,
  hit: 'cell', mark: 'hexes', sky: 'lattice',
  blast: { how: 'hex', hot: '#ff9a4d', core: '#fff6dc', edge: '#5fe0ff' },
  selected: '#ffe14d',   // the unit you've picked: its icon, trail and label
  ribbon: 4.5,   // trails as ribbons across the wings, this many px from the track to a tip
  ui: { bg: '#02040a', ui: '#8fd4ff', hi: '#e6f7ff', dim: '#47708a', panel: 'rgba(4, 12, 24, .82)', font: '"Share Tech Mono", monospace', head: 'Rajdhani, sans-serif' },
  side: { blue: '#5fe0ff', red: '#ff3f9e', green: '#6effa0', orange: '#ffdc6e', violet: '#e27bff', neutral: '#dcebf5' },
  fx: { scan: 0, grain: 0.08, vignette: 0.7, bloom: 1 }, glow: 10, air: 'dart', heli: 'hexed', ship: 'slices', label: '600 13px Rajdhani, sans-serif',
  grid: ['#8cb4dc', 0.16],
  // after Ace Combat 7's briefings: cyan and magenta, a hexagon lattice, beams on targets
  hex: { size: 1500, colour: '#5fe0ff', alpha: 0.32 }, beam: 140,
  terrain: {
    land: [[0, '#040d1a'], [0.45, '#123a52'], [1, '#8fe3ff']], sea: ['#02060e', '#062236'],
    coast: '#dcf0ff', glow: '#2e6680', texture: 'cloud', amount: 0.025,
  },
}, {
  air: {
    dart: { fill: [[0, -10], [4.5, 7], [0, 3.5], [-4.5, 7]] },
  },
  heli: ({ disc }) => {
    // TACTICAL: its dart, slimmer and with a tail, in a cell of the lattice
    const cell = disc(0, 0, 8.6, 6);
    return { hexed: [{ fill: [[0, -8], [2.7, 1.5], [0.9, 3], [0.9, 10.5], [-0.9, 10.5], [-0.9, 3], [-2.7, 1.5]] }, { line: cell, width: 1.2, closed: true, alpha: 0.85 }, { fill: cell, alpha: 0.16 }] };
  },
  ship: ({ outline, trace, fill, cut, line, box, along }) => ({
    // TACTICAL, a hologram: the ship in slices of light, bow to stern, off the table
    slices: {
      body: outline,
      draw(c, a, b, deck, body, { pale }) {
        const n = along(a, 3.2, 4), h = 2 * a / n;
        fill(c, body);
        c.save(); c.beginPath(); trace(c, body); c.clip();
        cut(c, pale, 0.78, Array.from({ length: n - 1 }, (_, i) => box(0, -a + (i + 1) * h, b * 2, h * 0.42)));
        c.restore();
        if (deck) line(c, body, 0.9, true);
      },
    },
  }),
  vehicle: ({ trace, fill, cut, box, arms }) => ({
    // TACTICAL: a hologram in slices
    slices(c, P, kind, { pale }) {
      arms(c, P, 1.7); fill(c, ...P.body);
      c.save(); c.beginPath(); for (const b of P.body) trace(c, b); c.clip();
      cut(c, pale, 0.78, [-3, 0.9, 4.4].map((y) => box(0, y, 12, 1.3)));
      c.restore();
    },
  }),
  hit: {
    // its cell of the table lights up, comes apart into its six sides, and goes dark. Flat on
    // the table, so that a town's worth of them going at once can still be told apart
    cell(p, go, f, seed, likely, { lie }) {
      const r = 32, out = r * (0.7 + 0.3 * go + 0.35 * f), half = r * (0.42 - 0.08 * go - 0.12 * f), lit = r * 0.9 * (1 - Math.min(1, f / 0.55) ** 2), glow = new Path2D();
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, x = Math.cos(a), y = Math.sin(a), m = out * 0.866, turn = (i % 2 ? 1 : -1) * 0.5 * f, c = Math.cos(turn) * half, s = Math.sin(turn) * half;
        const dx = -y * c + x * s, dy = x * c + y * s;   // along the side, which turns a little as it goes
        p.moveTo(x * m - dx, (y * m - dy) * lie); p.lineTo(x * m + dx, (y * m + dy) * lie);
        const b = a + Math.PI / 6; glow[i ? 'lineTo' : 'moveTo'](Math.cos(b) * lit, Math.sin(b) * lit * lie);
      }
      glow.closePath();
      return { width: 3.2, glow };
    },
  },
  blast: ({ TAU, ease, rgba, shell, fireball }) => ({
    // TACTICAL: the table's hexagon lattice lights up as the wave crosses it, under a beam
    // and a honeycomb dome
    hex(S) {
      const s = S.reach / 13, w = Math.sqrt(3) * s, front = new Path2D(), lit = new Path2D();
      for (let q = -14; q <= 14; q++) for (let r = -10; r <= 10; r++) {
        const x = (q + (r & 1) / 2) * w, y = r * 1.5 * s, d = Math.hypot(x, y);
        if (d > S.R) continue;
        const pts = [];
        for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; pts.push(S.at(x + Math.cos(a) * s * 0.88, y + Math.sin(a) * s * 0.88)); }
        if (pts.some((p) => !p[2])) continue;
        (S.moving && S.R - d < s * 3 ? front : lit).addPath(S.line([...pts, pts[0]]));
      }
      S.fill(lit, S.edge, 0.1 * S.left); S.stroke(lit, S.edge, 0.42 * S.left, 1);
      S.fill(front, S.hot, 0.38); S.stroke(front, S.core, 0.85, 1.2);
      S.stroke(S.ring(S.R), S.hot, S.moving ? 0.95 : 0.7 * S.left, 2);
      shell(S, 'honeycomb');
      if (S.going > 0) {   // the beam
        const [x, y] = S.c0, top = y - 230 * S.big * ease(S.age / 1.2), gr = S.g.createLinearGradient(0, y, 0, top);
        gr.addColorStop(0, rgba(S.core, 0.75 * S.going)); gr.addColorStop(1, rgba(S.hot, 0));
        S.g.fillStyle = gr; S.g.beginPath(); S.g.moveTo(x - 3 * S.big, y); S.g.lineTo(x + 3 * S.big, y); S.g.lineTo(x + 10 * S.big, top); S.g.lineTo(x - 10 * S.big, top); S.g.closePath(); S.g.fill();
      }
      fireball(S);
    },
  }),
  dome: ({ TAU, own, ball }) => ({
    // a honeycomb force field, some panels brighter than others; it goes a panel at a time
    honeycomb(S) {
      const on = ball(S), N = 7, w = Math.sqrt(3), faint = new Path2D(), lit = new Path2D();
      for (let q = -N - 4; q <= N + 4; q++) for (let r = -N - 1; r <= N + 1; r++) {
        const x = (q + (r & 1) / 2) * w, y = r * 1.5, d = Math.hypot(x, y) / (N * 1.5), k = own(S.seed, q * 31 + r * 7);
        if (d > 0.98 || k > S.going * 1.05) continue;
        const pts = [];
        for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, px = x + Math.cos(a) * 0.9, py = y + Math.sin(a) * 0.9; pts.push(on(Math.atan2(py, px), 1 - Math.min(1, Math.hypot(px, py) / (N * 1.5)))); }
        if (pts.some((p) => !p[2])) continue;
        (Math.sin(S.age * 3 + k * 40) > 0.75 || S.going < 1 && k > S.going * 0.8 ? lit : faint).addPath(S.line([...pts, pts[0]]));
      }
      const a = 0.4 + 0.6 * S.going;
      S.fill(faint, S.edge, 0.05 * a); S.stroke(faint, S.edge, 0.34 * a, 1);
      S.fill(lit, S.edge, 0.24 * a); S.stroke(lit, S.core, 0.7 * a, 1.1);
    },
  }),
  mark: ({ edge, poly }) => ({
    // TACTICAL: a hexagon of the table's lattice lit round it, and a cut plate of light
    hexes: {
      num: 'col', chip: 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)',
      corners(c, S) {
        const at = (i, r) => [S.x + Math.cos(i * Math.PI / 3) * r, S.y + Math.sin(i * Math.PI / 3) * r], r = S.d * 1.12;
        edge(c, S, () => { for (let i = 0; i < 6; i += 2) { const a = at(i, r), b = at(i + 1, r); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); const m = at(i + 2, r); c.lineTo(b[0] + (m[0] - b[0]) * 0.25, b[1] + (m[1] - b[1]) * 0.25); } });
      },
      plate(c, S) {
        const { x, y, w, h, nw, big, col } = S, k = h / 2, words = w > nw;
        c.fillStyle = S.rgba(S.bg, 0.86); poly(c, [[x, y + k], [x + k * 0.6, y], [x + w - k * 0.6, y], [x + w, y + k], [x + w - k * 0.6, y + h], [x + k * 0.6, y + h]]); c.fill();
        c.fillStyle = S.rgba(col, 0.16); c.fill(); c.lineWidth = big; c.stroke();
        c.fillStyle = S.rgba(col, 0.3); poly(c, [[x, y + k], [x + k * 0.6, y], [x + nw - k * 0.6, y], [x + nw, y + k], [x + nw - k * 0.6, y + h], [x + k * 0.6, y + h]]); c.fill(); if (words) c.stroke();
      },
    },
  }),
  sky: {
    // TACTICAL: slices of the lattice, one floating over another, brightest round the edge: big
    // cells for the mass of it, and smaller for what's smaller, each where nothing bigger is
    lattice: {
      layers: 6, alpha: 0.72, flash: () => '#a596ff', glow: 3, bolt: false,   // (violet: cyan's the friendly side's, and amber's what blows up. A hologram has no bolt: its hexes light)
      cells(c, S, draw) {
        const deep = (l, x, y) => l.reduce((m, [a, b, r]) => Math.max(m, r - Math.hypot(x - a, y - b)), -99), at = S.puffs, by = [0, 1, 2].map((n) => at.filter((p) => (S.h === undefined ? p[4] : p[3]) === n));
        [15, 9.5, 5.5].forEach((s, n) => {
          const nx = Math.ceil(110 / (s * 1.732)), ny = Math.ceil(110 / (s * 1.5)), over = by.slice(0, n).flat();
          for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) {
            const x = i * s * 1.732 + (j & 1 ? s * 0.866 : 0), y = j * s * 1.5, k = deep(by[n], x, y); if (k <= 0 || deep(over, x, y) > -s * 0.35) continue;
            c.beginPath(); for (let a = 0; a < 6; a++) c.lineTo(x + Math.sin(a * Math.PI / 3) * s * 0.9, y + Math.cos(a * Math.PI / 3) * s * 0.9); c.closePath(); draw(k < s, n);
          }
        });
      },
      slice(c, S) {
        this.cells(c, S, (rim, n) => { c.fillStyle = S.rgba(S.ui.ui, 0.05 + 0.07 * S.h); c.fill(); c.lineWidth = rim ? [1.3, 1.1, 0.9][n] : 0.7; c.strokeStyle = S.rgba(rim ? S.ui.hi : S.ui.ui, rim ? 0.14 + 0.26 * S.h : 0.14); c.stroke(); });
      },
      shadow(c, S) { this.cells(c, S, () => { c.fillStyle = S.rgba(S.ui.bg, 0.5); c.fill(); c.lineWidth = 0.8; c.strokeStyle = S.rgba(S.ui.ui, 0.14); c.stroke(); }); },
    },
  },
  opening: ({ O, seg, out, over_, hash, rgba, W, H, veil, full, lines, ring, units }) => ({
    // a holo table: a wave of hexagons, then the ground swells up out of it, and
    // the units come down in beams of light
    tactical: {
      time: 6.4, units: [3.6, 5.3], order: (u) => u.far, turn: { b: -24, p: -14, until: 4.4 },
      reveal: (p, x0, y0, x1, y1, k) => p.rect(x0, y1 - (y1 - y0) * k, x1 - x0, (y1 - y0) * k),   // from the ground up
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
        lines(g, flick * (1 - done), (l) => seg(t, 0.7 + 1.9 * l.far + 0.5 * l.rnd, 1.5 + 1.9 * l.far + 0.5 * l.rnd), { rise, hot: O.S.look.ui.ui, wide: 4, tips: 2 });
        full(g, done);
      },
      // the table's own lattice, lit as the wave goes out across it, then let go
      hexes(g, t) {
        const s = O.S.view / 17, w = Math.sqrt(3) * s, h = 1.5 * s, P = O.app.P(), far = O.S.view * 1.9, wave = out(seg(t, 0.15, 2.6)) * far * 1.15, D = Wire.DEG, col = O.S.look.hex.colour;
        if (t > 4.6) return;
        const lit = [new Path2D(), new Path2D(), new Path2D(), new Path2D()], fill = new Path2D(), nr = Math.ceil(far / h), nq = Math.ceil(far / w);
        for (let r = -nr; r <= nr; r++) for (let q = -nq; q <= nq; q++) {
          const cx = q * w + (r & 1 ? w / 2 : 0), cz = r * h, d = Math.hypot(cx, cz);
          if (d > wave || d > far) continue;
          const age = (wave - d) / far, b = age < 0.05 ? 0 : age < 0.13 ? 1 : age < 0.26 ? 2 : 3, pts = [];
          for (let i = 0; i < 6; i++) { const a = (60 * i - 30) * Math.PI / 180, p = P((O.S.cx + cx + s * 0.94 * Math.cos(a)) / D, (O.S.cz + cz + s * 0.94 * Math.sin(a)) / D, 0); if (p[2]) pts.push(p); }
          if (pts.length < 6 || pts.every((p) => p[0] < 0 || p[1] < 0 || p[0] > W() || p[1] > H())) continue;
          for (const path of b === 0 && hash(r * 31 + q) > 0.45 ? [lit[b], fill] : [lit[b]]) { pts.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1]))); path.closePath(); }
        }
        const a = 1 - seg(t, 3, 4.6);
        g.lineWidth = Wire.hairline(g);
        [0.95, 0.5, 0.28, 0.15].forEach((b, i) => { g.strokeStyle = rgba(col, b * a); g.stroke(lit[i]); });
        g.fillStyle = rgba(col, 0.22 * a); g.fill(fill);
        g.strokeStyle = rgba('#e6f7ff', 0.8 * (1 - seg(t, 1.6, 2.6))); g.lineWidth = 2; g.stroke(ring(O.S.cx, O.S.cz, wave));
      },
      over(g, t) {
        // the projector's light, from under the near edge, and motes going up in it
        const a = seg(t, 0, 0.4) * (1 - seg(t, 3.6, 4.8)), w = W(), h = H(), col = O.S.look.ui.ui;
        if (a > 0) {
          g.save(); g.globalCompositeOperation = 'lighter';
          const b = g.createRadialGradient(w / 2, h * 1.12, 10, w / 2, h * 1.12, h * 1.15); b.addColorStop(0, rgba('#5fe0ff', 0.4 * a)); b.addColorStop(0.5, rgba('#5fe0ff', 0.09 * a)); b.addColorStop(1, rgba('#5fe0ff', 0));
          g.fillStyle = b; g.globalAlpha = 1 / 14;   // (fans one in another, so its edges are soft)
          for (let i = 0; i < 16; i++) { const f = i / 15, n = 0.02 + 0.13 * f, m = 0.25 + 0.6 * f; g.beginPath(); g.moveTo(w * (0.5 - n), h * 1.1); g.lineTo(w * (0.5 - m), -1); g.lineTo(w * (0.5 + m), -1); g.lineTo(w * (0.5 + n), h * 1.1); g.fill(); }
          g.globalAlpha = 1;
          for (let i = 0; i < 90; i++) { const y = 1 - ((hash(i) + t * (0.1 + 0.22 * hash(i + 200))) % 1), x = 0.5 + (hash(i + 90) - 0.5) * (1.25 - y * 0.6); g.fillStyle = rgba(col, 0.75 * a * Math.sin(y * Math.PI)); g.fillRect(x * w, y * h, 1.5, 1.5 + 7 * hash(i + 50)); }
          g.restore();
          // interlacing, and a band rolling up once as it settles
          g.fillStyle = rgba(O.S.look.ui.bg, 0.35 * a); for (let y = (t * 30) % 4; y < h; y += 4) g.fillRect(0, y, w, 1);
          if (t < 1.4) { g.fillStyle = rgba(col, 0.1 * (1 - t / 1.4)); g.fillRect(0, h * (1 - t / 1.4), w, 26); }
        }
        units(g, this, O.S.units, O.S.t);
      },
    },
  }),
  phase: ({ seg, out, rgba, W, words }) => ({
    // TACTICAL: a cut plate of light opening on the table, and a gleam run across it
    tactical(g, t, P) {
      const { y, h, s, k, a, ui } = P, w = Math.min(W() * 0.94, 980 * s) * (0.3 + 0.7 * k), x = (W() - w) / 2, c = 26 * s, p = new Path2D();
      p.moveTo(x + c, y - h / 2); p.lineTo(x + w, y - h / 2); p.lineTo(x + w, y + h / 2 - c); p.lineTo(x + w - c, y + h / 2); p.lineTo(x, y + h / 2); p.lineTo(x, y - h / 2 + c); p.closePath();
      g.fillStyle = rgba(ui.bg, 0.86 * a * k); g.fill(p); g.fillStyle = rgba('#5fe0ff', 0.09 * a * k); g.fill(p);
      g.save(); g.clip(p);
      const at = x - 200 * s + (w + 400 * s) * out(seg(t, 0.3, 1.3)), shine = g.createLinearGradient(at - 130 * s, 0, at + 130 * s, 0);
      for (const [q, b] of [[0, 0], [0.5, 0.28], [1, 0]]) shine.addColorStop(q, rgba('#5fe0ff', b * a));
      g.fillStyle = shine; g.fillRect(x, y - h / 2, w, h); g.restore();
      for (const [b, l] of [[0.16, 9], [0.95, 1.6]]) { g.strokeStyle = rgba('#5fe0ff', b * a * k); g.lineWidth = l; g.stroke(p); }
      words(g, P, W() / 2, { space: 9, glow: 14, small: '#ff3f9e', room: w - 80 * s, a: seg(t, 0.2, 0.55) });
    },
  }),
  ending: ({ TAU, seg, out, inOut, rgba, W, H, line, label, facts, ENDED }) => ({
    // TACTICAL: the table's light draws in to one hexagon, and a cell is lit for every phase
    tactical(g, t, P) {
      const w = W(), h = H(), { s, ui, look } = P, a = P.a, far = Math.hypot(w, h) / 2 * 1.2, full = Math.min(h * 0.43, w * 0.46), rows = Math.ceil((P.facts || []).length / 2), tight = w / 2 - full <= 180 * s && h * 0.47 + full * 0.87 + (20 + rows * 66) * s > h, home = tight ? Math.min(full, (h * 0.64 - (20 + rows * 66) * s) / 0.87) : full, k = inOut(seg(t, 0, 1.1)), r = far + (home - far) * k, x = w / 2, y = h * (tight ? 0.36 : 0.47), cy = '#5fe0ff', hot = '#ff3f9e', hex = (u, v, q, turn = 0) => { const p = new Path2D(); for (let i = 0; i < 6; i++) p.lineTo(u + q * Math.cos(i * TAU / 6 + turn), v + q * Math.sin(i * TAU / 6 + turn)); p.closePath(); return p; };
      g.fillStyle = rgba(ui.bg, 0.95 * a * seg(t, 0, 0.8)); g.fillRect(0, 0, w, h);
      const lit = g.createRadialGradient(x, y, 0, x, y, r); lit.addColorStop(0, rgba(cy, 0.16 * a * k)); lit.addColorStop(1, rgba(cy, 0.02 * a * k)); g.fillStyle = lit; g.fill(hex(x, y, r));
      for (const [f, b, l] of [[1, 0.16, 10], [1, 0.95, 1.8], [0.955, 0.35, 1]]) { g.strokeStyle = rgba(cy, b * a); g.lineWidth = l; g.stroke(hex(x, y, r * f)); }
      const turn = out(seg(t, 0.6, 2.4)); g.strokeStyle = rgba(hot, 0.85 * a * turn); g.lineWidth = 4 * s; for (const i of [0, 2, 4]) { const c = (i + 2 - 2 * turn) * TAU / 6, d = c + 0.32, q = r * 1.045; g.beginPath(); g.moveTo(x + q * Math.cos(c), y + q * Math.sin(c)); g.lineTo(x + q * (Math.cos(c) + (Math.cos(c + TAU / 6) - Math.cos(c)) * 0.22), y + q * (Math.sin(c) + (Math.sin(c + TAU / 6) - Math.sin(c)) * 0.22)); g.stroke(); }
      const shade = g.createLinearGradient(0, 0, w, 0); for (const [p, b] of [[0, 0], [0.2, 0.8], [0.8, 0.8], [1, 0]]) shade.addColorStop(p, rgba(ui.bg, b * a * k)); g.fillStyle = shade; g.fillRect(0, y - 84 * s, w, 110 * s);
      line(g, ENDED, x, y - 38 * s, { px: 70 * s, w: 700, face: ui.head, col: ui.hi, align: 'center', a: a * seg(t, 0.7, 1.2), space: 10 * s, glow: 16, room: w * 0.88 }); line(g, P.title, x, y + 10 * s, { px: 22 * s, face: ui.head, col: hot, align: 'center', a: a * seg(t, 1, 1.4), space: 4 * s, glow: 6, room: Math.min(w * 0.8, home * 1.8) });
      // what it came to, down either side of it; or under it, where there's no room
      const free = w / 2 - home - 30 * s, half = Math.ceil((P.facts || []).length / 2), o = { cols: 1, high: 66 * s, px: 21 * s, face: ui.head, key: hot, col: ui.hi, a: (i) => a * seg(t, 1.5 + i * 0.15, 1.8 + i * 0.15) };
      if (free > 150 * s && !tight) { const fw = Math.min(free - 24 * s, 260 * s), z = y - (half * 66 / 2 - 14) * s; facts(g, { facts: P.facts.slice(0, half) }, x - home - 30 * s - fw, z, Object.assign({}, o, { w: fw, align: 'left' })); facts(g, { facts: P.facts.slice(half) }, x + home + 30 * s, z, Object.assign({}, o, { w: fw, align: 'right' })); }
      else facts(g, P, w * 0.06, y + home * 0.87 + 40 * s, Object.assign({}, o, { w: w * 0.88, cols: 2 }));
      const n = P.phases.length; if (!n) return; const row = n > 4 ? Math.ceil(n / 2) : n, step = Math.min(home * 1.55 / row, 150 * s), c = 18 * s;   // (past four, in two rows)
      P.phases.forEach((p, i) => { const low = i >= row, u = x + (low ? i - row - (n - row - 1) / 2 : i - (row - 1) / 2) * step, z = y + (n > 4 ? 60 : 78) * s + (low ? 88 * s : 0), b = a * seg(t, 1.4 + i * 0.18, 1.7 + i * 0.18); g.fillStyle = rgba(cy, 0.3 * b); g.fill(hex(u, z, c)); g.strokeStyle = rgba(cy, 0.95 * b); g.lineWidth = 1.5; g.stroke(hex(u, z, c)); line(g, P.nos[i], u, z + s, { px: 17 * s, w: 700, face: ui.head, col: ui.hi, align: 'center', a: b, room: c * 1.4 }); label(g, p, u, z + c + 16 * s, { px: 15 * s, face: ui.head, col: ui.ui, align: 'center', a: b, space: s, room: step - 8 * s }); });
    },
  }),
  closing: ({ O, TAU, seg, out, inOut, rgba, W, H, text, head, size, losses }) => ({
    // the table powers down from its edges in, and those still there are the last lights on it
    tactical: {
      time: 8.8, still: 7.4, wait: [5.6, 5.7],
      over(g, t) {
        const w = W(), h = H(), R = O.S.info.result, L = O.S.look, s = size(), far = Math.hypot(w, h) / 2 * 1.2, open = far * (1 - inOut(seg(t, 0.2, 2.4))), a = 1 - seg(t, 7.6, 8.7), bg = L.ui.bg;
        if (open > 1) { const d = g.createRadialGradient(w / 2, h / 2, open * 0.72, w / 2, h / 2, open); d.addColorStop(0, rgba(bg, 0)); d.addColorStop(1, rgba(bg, 0.96)); g.fillStyle = d; } else g.fillStyle = rgba(bg, 0.96 * a);
        g.fillRect(0, 0, w, h);
        if (open > 30) for (const [f, b, wide] of [[0.98, 0.5, 1.4], [0.9, 0.16, 5]]) { g.strokeStyle = rgba(L.hex.colour, b * seg(t, 0.2, 0.6) * seg(open, 30, 200)); g.lineWidth = wide; g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(w / 2 + open * f * Math.cos(i * TAU / 6), h / 2 + open * f * Math.sin(i * TAU / 6)); g.stroke(); }
        const lit = seg(t, 1, 2.2);
        if (lit > 0) {
          g.save(); g.globalCompositeOperation = 'lighter';
          for (const u of O.S.units) {
            if (!R.alive.has(u.o)) continue;
            const small = u.o.side === 'neutral', b = (small ? 0.14 : 1) * lit * (1 - seg(t, 5.7 + 1.3 * u.rnd, 6 + 1.3 * u.rnd)); if (b <= 0) continue;
            const r = small ? 0.7 * s : (u.o.kind === 'ground' || u.o.kind === 'building' ? 1.2 : 2.4) * s; g.fillStyle = O.app.colour(u.o);
            if (!small) { g.globalAlpha = 0.16 * b; g.fillRect(u.sx - 3 * r, u.sy - 3 * r, 6 * r, 6 * r); } g.globalAlpha = b; g.fillRect(u.sx - r, u.sy - r, 2 * r, 2 * r);
          }
          g.restore();
        }
        const T = seg(t, 2.1, 2.7) * (1 - seg(t, 6.8, 7.3)), n = R.sides.length, y = h * 0.74;
        if (T <= 0) return;
        g.fillStyle = rgba(bg, 0.8 * T); g.fillRect(0, y - 50 * s, w, 130 * s); g.fillStyle = rgba(L.ui.ui, 0.35 * T); g.fillRect(w * 0.5 * (1 - out(seg(t, 2.1, 3))), y - 50 * s, w * out(seg(t, 2.1, 3)), 1);
        text(g, R.title + '  //  ' + R.long, w / 2, y - 26 * s, { font: head(16 * s), col: L.ui.ui, align: 'center', space: 4, a: T });
        R.sides.forEach((d, i) => {
          const x = w / 2 + (i - (n - 1) / 2) * Math.min(w / n, 430 * s), b = T * seg(t, 2.4 + i * 0.25, 2.9 + i * 0.25);
          text(g, d.name, x, y + 6 * s, { font: head(30 * s, 700), col: d.col, align: 'center', space: 3, a: b, glow: 8 });
          text(g, 'LOST  ' + losses(d), x, y + 34 * s, { font: head(16 * s), col: L.ui.hi, align: 'center', space: 1, a: b }); if (d.side !== 'neutral') text(g, d.left + ' STILL THERE', x, y + 56 * s, { font: head(14 * s), col: L.ui.ui, align: 'center', space: 2, a: b * 0.85 });
        });
      },
    },
  }),
});
