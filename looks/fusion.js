/* FUSION: a sensor's picture, put together from several. Heat, noise and brackets. */
'use strict';
Looks.add('fusion', {
  name: 'FUSION', era: 'CLASSIFIED SENSOR FUSION // MODERN', wait: 'FUSING SENSOR DATA', pitch: 28, bearing: 0,
  hit: 'cross', mark: 'gates', sky: 'cold',
  blast: { how: 'heat', hot: '#ffb43c', core: '#ffffff', edge: '#9dffb8' },
  selected: '#fff04a',   // the unit you've picked: its icon, trail and label
  ribbon: 5,   // trails as ribbons across the wings, this many px from the track to a tip
  ui: { bg: '#020604', ui: '#7fe0a0', hi: '#e4ffee', dim: '#3f7a54', panel: 'rgba(3, 12, 7, .84)', font: '"Share Tech Mono", monospace', head: '"Share Tech Mono", monospace' },
  side: { blue: '#96ebd7', red: '#ff4840', green: '#cdff6e', orange: '#ffb43c', violet: '#b6a8ff', neutral: '#c8dccd' },
  fx: { scan: 0.12, grain: 0.16, vignette: 0.75, bloom: 0.45 }, glow: 7, air: 'hot', heli: 'hot', ship: 'heat', label: '400 11px "Share Tech Mono", monospace',
  grid: ['#6fcf94', 0.12],
  terrain: {
    // the ground's own imagery, greyed and tinted like a sensor's picture
    imagery: { mix: 0.75, contrast: 1.25 },
    land: [[0, '#030a06'], [0.5, '#24402e'], [1, '#b0e0bc']], sea: ['#010403', '#06140d'],
    coast: '#b9e6c6', glow: '#1f5a36', texture: 'noise', amount: 0.06,
  },
}, {
  air: ({ box }) => {
    // FUSION, with its ships: a heat signature, cool wings and its engines hot at the back
    const o = [[0, -10], [1.9, -4], [7.8, 5], [2.4, 4.4], [1.8, 7.6], [-1.8, 7.6], [-2.4, 4.4], [-7.8, 5], [-1.9, -4]];
    return { hot: { fill: o, parts: [{ line: o, width: 1.2, closed: true }, { fill: o, alpha: 0.35 }, { fill: box(0, 4.8, 2.2, 4.4), hot: true }] } };
  },
  heli: ({ disc, box }) => {
    // its rotor's a faint ring, its engines hot under the hub
    const o = [[0, -7], [2.7, -3.4], [2.3, 2.6], [-2.3, 2.6], [-2.7, -3.4]];
    return { hot: [{ line: o, width: 1.2, closed: true }, { line: [[0, 2.6], [0, 9.5]], width: 1.3 }, { line: [[-2, 9.5], [2, 9.5]], width: 1.2 }, { fill: o, alpha: 0.35 }, { line: disc(0, -1, 8, 18), width: 0.9, closed: true, alpha: 0.6 }, { fill: box(0, 0.4, 3, 3), hot: true }] };
  },
  ship: ({ fill, line }) => ({
    // FUSION, what a heat camera makes of it: rings, one in another, to a hot middle, aft
    // where its engines are; its heading out in front
    heat: {
      body: (a, b) => [[0, -a * 0.7], [b * 0.8, -a * 0.35], [b, a * 0.45], [b * 0.55, a], [-b * 0.55, a], [-b, a * 0.45], [-b * 0.8, -a * 0.35]],
      draw(c, a, b, deck, body, { hot }) {
        const g = c.globalAlpha, ring = (f) => body.map(([x, y]) => [x * f, a * 0.35 + (y - a * 0.35) * f]);
        c.lineJoin = 'round';
        line(c, body, 1.2, true); line(c, [[0, -a], [0, -a * 0.7]], 1.5);
        c.globalAlpha = g * 0.4; fill(c, ring(0.68)); c.globalAlpha = g;
        if (a > 9) line(c, ring(0.66), 0.9, true);
        c.fillStyle = hot; fill(c, ring(deck ? 0.36 : 0.3));
      },
    },
  }),
  vehicle: ({ fill, line, box, arms, backed }) => ({
    // FUSION: a heat signature: cool outside, its engine hot at the back
    heat(c, P, kind, { hot, pale }) {
      backed(c, P, pale); const a = c.globalAlpha;
      c.globalAlpha = a * 0.32; fill(c, ...P.body); c.globalAlpha = a;
      for (const b of P.body) line(c, b, 1.2, true); arms(c, P, 1.3);
      c.fillStyle = hot; fill(c, kind === 'support' ? box(0, -5, 3.4, 1.8) : box(0, 5, 5, 2));
    },
  }),
  hit: ({ SIDEWAYS }) => ({
    // a sensor's crosshair, drawn outward, with a scale along its arms and its readout
    cross(p, go) {
      const a = 19, b = 19 + 34 * go;
      for (const [x, y] of SIDEWAYS) {
        p.moveTo(x * a, y * a); p.lineTo(x * b, y * b);
        for (const [d, w] of [[27, 6], [35, 4], [43, 3]]) if (d < b) { p.moveTo(x * d - y * w, y * d - x * w); p.lineTo(x * d + y * w, y * d + x * w); }
      }
      return { width: 2, word: 'HIT' };
    },
  }),
  blast: ({ own, clamp, shell, fireball, cross }) => ({
    // FUSION: a sensor's heat picture, uneven at the edges and cooling, bracketed
    heat(S) {
      const cool = clamp(S.age / (S.b.took * 1.8)), rough = (n) => (a) => 1 + 0.035 * Math.sin(a * 5 + own(S.seed, n) * 9) + 0.025 * Math.sin(a * 11 + own(S.seed, n + 7) * 9);
      const bands = [[1, S.edge, 0.13], [0.8, S.edge, 0.14], [0.58, S.hot, 0.2], [0.36, S.hot, 0.3], [0.18, S.core, 0.7]];
      bands.forEach(([k, col, a], n) => {
        const p = S.ring(S.R * k * (n ? 1 - cool * 0.12 * n : 1), n ? rough(n) : null), hot = n < 2 ? 1 : 1 - cool * 0.75;
        S.fill(p, col, a * hot * S.left); S.stroke(p, col, (n ? 0.4 : 0.95) * hot * S.left, n ? 1 : 1.8);
      });
      const c = S.R * 1.12, k = c * 0.22, br = new Path2D();
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) br.addPath(S.line([S.at(x * c, y * (c - k)), S.at(x * c, y * c), S.at(x * (c - k), y * c)]));
      S.stroke(br, S.edge, 0.9 * S.left, 1.5);
      cross(S, 1.12, S.edge, 0.28 * S.left);
      shell(S, 'points');
      fireball(S);
    },
  }),
  dome: ({ TAU, own, ball }) => ({
    // a scanner's points, thinning as it goes, with the line it's sweeping up them
    points(S) {
      const on = ball(S), N = 760, sweep = (S.age * 0.45) % 1.25, cold = new Path2D(), warm = new Path2D(), d = 2.1 * S.big;
      for (let i = 0; i < N; i++) {   // (spread evenly, by the golden angle)
        if (own(S.seed, i) > S.going) continue;
        const up = Math.asin((i + 0.5) / N) / (Math.PI / 2), p = on(i * 2.399963, up);
        if (!p[2]) continue;
        const near = Math.abs(up - sweep) < 0.07, k = near ? d * 1.7 : d;
        (near ? warm : cold).rect(p[0] - k / 2, p[1] - k / 2, k, k);
      }
      S.fill(cold, S.edge, 0.85); S.fill(warm, S.core, 0.95);
      for (const up of [0, 0.25, 0.5, 0.75]) { const l = []; for (let i = 0; i <= 48; i++) l.push(on(i / 48 * TAU, up)); S.stroke(S.line(l), S.edge, 0.3 * S.going, 1); }
      if (sweep < 1) { const l = []; for (let i = 0; i <= 48; i++) l.push(on(i / 48 * TAU, sweep)); S.stroke(S.line(l), S.core, 0.6 * S.going, 1.1); }
    },
  }),
  mark: ({ edge }) => ({
    // FUSION: a tracking gate, and its number and words in square brackets
    gates: {
      num: 'col', chip: 'none', chipLine: true,
      corners(c, S) {
        const { x, y } = S, r = S.d * 0.95, k = r * 0.5;
        edge(c, S, () => {
          for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(x + u * r, y + v * (r - k)); c.lineTo(x + u * r, y + v * r); c.lineTo(x + u * (r - k), y + v * r); }
          for (const [u, v] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { c.moveTo(x + u * r, y + v * r); c.lineTo(x + u * (r + k * 0.6), y + v * (r + k * 0.6)); }
        }, 1.6);
      },
      plate(c, S) {
        const { x, y, w, h, nw, big } = S, k = 4 * big;
        c.fillStyle = S.rgba(S.bg, 0.82); c.fillRect(x, y, w, h);
        c.lineWidth = 1.2 * big; c.beginPath();
        for (const [a, s] of [[x, 1], [x + w, -1]]) { c.moveTo(a + s * k, y); c.lineTo(a, y); c.lineTo(a, y + h); c.lineTo(a + s * k, y + h); }
        if (w > nw) { c.moveTo(x + nw, y + 4 * big); c.lineTo(x + nw, y + h - 4 * big); }
        c.stroke();
      },
    },
  }),
  sky: {
    // FUSION: a cloud of returns, each a point, cold and dark inside
    cold: {
      layers: 9, flash: (ui) => ui.hi, glow: 0.45,   // (a night sensor has no colour to see it in: it just overloads)
      // its lightning's more of its points, burnt out along where it went
      bolt(c, S) {
        c.fillStyle = '#ffffff'; c.beginPath();
        S.runs.forEach((run, k) => { for (let i = 1; i < run.length; i++) { const [a, b] = [run[i - 1], run[i]], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (5 * S.px))); for (let j = 0; j < n; j++) { const t = j / n, x = a[0] + (b[0] - a[0]) * t + (S.rnd() - 0.5) * 7 * S.px, y = a[1] + (b[1] - a[1]) * t + (S.rnd() - 0.5) * 7 * S.px, d = (k ? 1.4 : 2.1) * S.px * (0.7 + S.rnd()); c.moveTo(x + d, y); c.arc(x, y, d, 0, Math.PI * 2); } } });
        c.fill();
      },
      slice(c, S) {
        for (const [x, y, r] of S.puffs) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, S.rgba(S.ui.bg, 0.12)); g.addColorStop(1, S.rgba(S.ui.bg, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
        // (each lobe has returns of its own: fewer and stronger from the big, a fine dust from the small)
        for (const p of S.puffs) {
          const [x0, y0, r, n] = p, big = [2.6, 1.9, 1.4][n], many = r * r * [0.1, 0.09, 0.2][n];
          for (let i = 0; i < many; i++) {
            const a = S.rnd() * 6.283, d = Math.sqrt(S.rnd()) * r, x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d, k = S.deep(x, y), rim = 1 - d / r; if (k > rim + 0.02) continue;   // (inside another)
            if (S.h > 0.8 || S.rnd() > rim * 1.7) { c.fillStyle = S.rgba(S.ui.ui, [0.3, 0.2, 0.24][n] + 0.6 * S.h * S.rnd() + 0.2 * S.rnd()); c.fillRect(x, y, big, big); }
          }
        }
      },
      shadow(c, S) { for (const [x, y, r] of S.puffs) { const g = c.createRadialGradient(x, y, r * 0.3, x, y, r); g.addColorStop(0, S.rgba(S.ui.bg, 0.32)); g.addColorStop(1, S.rgba(S.ui.bg, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); } },
    },
  },
  opening: ({ O, seg, out, hash, rgba, W, H, veil, full, text, units, corners, tiles, mono }) => {
    function noise() {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const x = c.getContext('2d'), d = x.createImageData(256, 256), [r, g, b] = [1, 3, 5].map((i) => parseInt(O.S.look.ui.ui.slice(i, i + 2), 16));
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(); d.data[i] = r * v; d.data[i + 1] = g * v; d.data[i + 2] = b * v; d.data[i + 3] = v * v * 255; }
      x.putImageData(d, 0, 0); return c;
    }
    return {
      // a sensor's picture resolving tile by tile out of noise; tracks locked one by one
      fusion: {
        time: 5.8, units: [3, 5], order: (u) => u.rnd,
        read: { since: 0.3, from: 5, to: 5.2, text: (I) => 'SENSOR FUSION ' + I.map + ' SRC 1 EO/IR ACQUIRED SRC 2 SAR ACQUIRED SRC 3 ELINT ACQUIRED REGISTRATION LOCKED TRACKS 000' },   // (all of them counted)
        reveal(p, x0, y0, x1, y1, k) { const n = 36; for (let y = y0, i = 0; y < y1; y += n) for (let x = x0; x < x1; x += n) if (hash(++i) < k) p.rect(x, y, n, n); },   // in tiles
        span: [0.45, 0.9],
        unit(g, u, q, age, col) {
          const k = out(seg(age, -0.45, 0)), f = age < 0 ? k : 1 - seg(age, 0.3, 0.9), r = 60 - 46 * k;
          corners(g, q[0], q[1], r, age < 0 ? O.app.look().ui.ui : col, f);
          text(g, age < 0 ? 'ACQ' : 'TRK ' + String(u.i + 1).padStart(3, '0'), q[0], q[1] + r + 10, { font: mono(10), col: age < 0 ? O.app.look().ui.ui : col, a: f, align: 'center' });
        },
        at: (q) => 0.7 + 2.3 * (0.55 * hash(q[4]) + 0.45 * Math.hypot(q[5] - 0.5, q[6] - 0.5) * 1.4),   // the middle first, mostly
        ground(g, t) {
          if (t > 3.5) { full(g, 1); return; }
          const p = new Path2D(), flash = [];
          for (const q of tiles(64)) { const age = t - this.at(q); if (age > 0) p.rect(q[0], q[1], q[2], q[3]); if (age > -0.3 && age < 0.5) flash.push([q, age]); }
          veil(g, 1, p); full(g, 1, p);
          // noise where there's no picture yet
          const n = O.S.noise || (O.S.noise = noise());
          g.save(); const no = new Path2D(); no.rect(0, 0, W(), H()); no.addPath(p); g.clip(no, 'evenodd');
          // (each lot melting into the next, a few a second: nothing here is to flash)
          const f = Math.floor(t * 2.5), k = t * 2.5 - f;
          for (const [i, a] of [[f, 1 - k], [f + 1, k]]) {
            const ox = Math.floor(hash(i) * 256), oy = Math.floor(hash(i + 3) * 256); g.globalAlpha = 0.24 * Math.sqrt(a);
            for (let y = -oy; y < H(); y += 256) for (let x = -ox; x < W(); x += 256) g.drawImage(n, x, y);
          }
          g.restore();
          for (const [q, age] of flash) { g.fillStyle = rgba(O.S.look.ui.ui, 0.26 * (age < 0 ? 1 + age / 0.3 : 1 - age / 0.5)); g.fillRect(q[0] + 1, q[1] + 1, q[2] - 2, q[3] - 2); }
        },
        over(g, t) {
          const L = O.S.look, a = 1 - seg(t, 5.2, 5.7), I = O.S.info, x = W() * 0.05, y = H() * 0.3;
          const rows = [[0.15, 'SENSOR FUSION // ' + I.map], [0.45, 'SRC 1  EO/IR ........ ACQUIRED'], [0.9, 'SRC 2  SAR .......... ACQUIRED'], [1.4, 'SRC 3  ELINT ........ ACQUIRED'], [2, 'REGISTRATION ........ ' + (t < 3 ? (4.8 * (1 - seg(t, 2, 3)) + 0.3).toFixed(1) + ' M' : 'LOCKED')], [2.9, 'TRACKS .............. ' + String(O.S.units.filter((u) => t >= u.at).length).padStart(3, '0')]];
          const shown = rows.filter((r) => t > r[0]).length;
          if (a > 0 && shown) { g.fillStyle = rgba(L.ui.bg, 0.75 * a); g.fillRect(x - 14, y - 18, 330, shown * 20 + 16); g.fillStyle = rgba(L.ui.ui, 0.8 * a); g.fillRect(x - 14, y - 18, 2, shown * 20 + 16); }
          rows.forEach(([from, s], i) => { if (t > from) text(g, s.slice(0, Math.floor((t - from) * 90)), x, y + i * 20, { font: mono(14), col: i ? L.ui.ui : L.ui.hi, a, space: 1 }); });
          units(g, this, O.S.units, O.S.t);
        },
      },
    };
  },
  phase: ({ seg, hash, rgba, W, corners, words }) => ({
    // FUSION: a gate closing on it, and the words found in the noise
    fusion(g, t, P) {
      const { y, h, s, k, a, ui } = P, w = Math.min(W() * 0.92, 920 * s), f = Math.floor(t * 24), found = seg(t, 0.2, 0.95), MESS = '#%&/=+*<>01';
      g.fillStyle = rgba(ui.bg, 0.86 * a * k); g.fillRect(W() / 2 - w / 2, y - h / 2, w, h);
      if (found < 1) for (let i = 0; i < 90; i++) { g.fillStyle = rgba(ui.ui, 0.28 * a * hash(i + f)); g.fillRect(W() / 2 + (hash(i * 3 + f) - 0.5) * w, y + (hash(i * 7 + f) - 0.5) * h, (10 + 50 * hash(i)) * s, 2 * s); }
      const o = 40 * s * (1 - k), l = 30 * s, x0 = W() / 2 - w / 2 - o, x1 = W() / 2 + w / 2 + o, y0 = y - h / 2 - o, y1 = y + h / 2 + o;
      g.strokeStyle = rgba(ui.hi, 0.95 * a); g.lineWidth = 2 * s; g.beginPath();
      for (const [x, i] of [[x0, 1], [x1, -1]]) for (const [v, j] of [[y0, 1], [y1, -1]]) { g.moveTo(x + i * l, v); g.lineTo(x, v); g.lineTo(x, v + j * l); }
      g.stroke();
      words(g, P, W() / 2, { space: 4, glow: 7, room: w - 70 * s, as: (v, n) => [...v].map((c, i) => (c === ' ' || hash(i * 5 + n * 31) < found ? c : MESS[Math.floor(hash(i + n * 9 + f * 3) * MESS.length)])).join('') });
    },
  }),
  ending: ({ seg, out, hash, rgba, W, H, line, facts, ENDED }) => ({
    // FUSION: the feed goes to noise, and what's found in it is that there's no more
    fusion(g, t, P) {
      const w = W(), h = H(), { s, ui } = P, a = P.a, f = Math.floor(t * 20), k = out(seg(t, 0, 0.7)), found = seg(t, 0.6, 1.7), n = P.phases.length, x = w / 2, y = h * 0.37 - n * 10 * s, MESS = '#%&/=+*<>01', find = (v, q) => [...v].map((c, i) => (c === ' ' || hash(i * 5 + 31) < q ? c : MESS[Math.floor(hash(i + f * 3) * MESS.length)])).join('');
      g.fillStyle = rgba(ui.bg, 0.95 * a * k); g.fillRect(0, 0, w, h);
      const thin = 1 - 0.88 * seg(t, 0.5, 2.2); for (let i = 0; i < 260 * thin; i++) { const still = t > 2.2 ? 0 : f; g.fillStyle = rgba(ui.ui, 0.2 * a * k * hash(i + still)); g.fillRect(hash(i * 3 + still) * w, hash(i * 7 + still) * h, (10 + 70 * hash(i)) * s, 2 * s); }
      const bw = Math.min(w * 0.92, 940 * s), bh = 190 * s, o = 60 * s * (1 - k), l = 34 * s, x0 = x - bw / 2 - o, x1 = x + bw / 2 + o, y0 = y - bh / 2 - o, y1 = y + bh / 2 + o;
      g.strokeStyle = rgba(ui.hi, 0.95 * a); g.lineWidth = 2 * s; g.beginPath(); for (const [q, i] of [[x0, 1], [x1, -1]]) for (const [v, j] of [[y0, 1], [y1, -1]]) { g.moveTo(q + i * l, v); g.lineTo(q, v); g.lineTo(q, v + j * l); } g.stroke();
      line(g, 'BRIEFING FEED // NO FURTHER TRAFFIC', x, y - 58 * s, { px: 16 * s, w: 400, face: ui.font, col: ui.ui, align: 'center', a: a * seg(t, 0.5, 0.8), space: 2 * s, room: bw - 50 * s });
      line(g, find(ENDED, found), x, y - 6 * s, { px: 62 * s, w: 700, face: ui.head, col: ui.hi, align: 'center', a: a * seg(t, 0.4, 0.7), space: 4 * s, glow: 7, room: bw - 60 * s }); line(g, P.title, x, y + 56 * s, { px: 20 * s, w: 400, face: ui.font, col: ui.ui, align: 'center', a: a * seg(t, 1, 1.4), space: 2 * s, room: bw - 60 * s });
      const cw = Math.min(bw, 640 * s); P.phases.concat(['LINK']).forEach((p, i) => { const from = 1.5 + i * 0.2, z = y1 + (44 + i * 30) * s; if (t < from) return; const last = i === n, name = last ? 'LINK' : 'PHASE ' + P.nos[i] + '  ' + p, end = last ? 'CLOSED' : 'RECEIVED', col = last ? ui.hi : ui.ui, b = a * seg(t, from, from + 0.15);
        const used = line(g, name, x - cw / 2, z, { px: 18 * s, w: 400, face: ui.font, col, a: b, space: s, room: cw - 130 * s }); line(g, end, x + cw / 2, z, { px: 18 * s, w: 400, face: ui.font, col, align: 'right', a: b, space: s, room: 120 * s }); g.fillStyle = rgba(ui.ui, 0.35 * b); for (let d = x - cw / 2 + used + 12 * s; d < x + cw / 2 - 112 * s; d += 9 * s) g.fillRect(d, z + 4 * s, 2 * s, 2 * s); });
      const fw = cw; facts(g, P, x - fw / 2, y1 + (84 + n * 30) * s, { w: fw, cols: 2, high: 25 * s, px: 16 * s, flat: true, w0: 400, w1: 400, face: ui.font, key: ui.ui, col: ui.hi, a: (i) => a * seg(t, 3.1 + i * 0.12, 3.3 + i * 0.12) });
    },
  }),
  closing: ({ O, seg, hash, rgba, W, H, text, corners, mono, size, table }) => ({
    // the picture goes dark, what it still held is let go a track at a time, and the file's sealed
    fusion: {
      time: 8.2, still: 7.2, wait: [6.6, 7.3],
      over(g, t) {
        const w = W(), h = H(), R = O.S.info.result, L = O.S.look, s = size(), a = seg(t, 0, 1.2) * (1 - seg(t, 7.3, 8.1)), shut = seg(t, 5.9, 6.1);
        g.fillStyle = rgba(L.ui.bg, 0.86 * a + 0.1 * shut * a); g.fillRect(0, 0, w, h);
        const held = O.S.units.filter((u) => R.alive.has(u.o) && u.o.side !== 'neutral' && u.sx > 0 && u.sy > 0 && u.sx < w && u.sy < h); let on = 0;
        held.forEach((u, i) => { const go = 3.4 + 2.2 * u.rnd; if (t < go) on++; const b = a * (1 - seg(t, go, go + 0.35)); if (b > 0 && i < 300) corners(g, u.sx, u.sy, (7 + 10 * seg(t, go, go + 0.35)) * s, O.app.colour(u.o), 0.85 * b, 1.2); });
        const x = w * 0.06, y = h * 0.24, rows = ['COLLECTION ENDS // ' + R.title.slice(0, 24), 'DURATION ........ ' + R.long, '', ...table(R, 12, 9), '', 'TRACKS IN VIEW .. ' + String(on).padStart(3), t > 5.7 ? 'TRACK FILE ...... SEALED' : ''], tall = (rows.length * 24 + 20) * s;
        g.fillStyle = rgba(L.ui.bg, 0.85 * a); g.fillRect(x - 16, y - 22 * s, 470 * s, tall); g.fillStyle = rgba(L.ui.ui, 0.8 * a); g.fillRect(x - 16, y - 22 * s, 2, tall);
        rows.forEach((r, i) => { const from = i > rows.length - 2 ? 5.7 : 0.5 + i * 0.24; if (t > from) text(g, r.slice(0, Math.floor((t - from) * 80)), x, y + i * 24 * s, { font: mono(17 * s), col: i && i !== rows.length - 1 ? L.ui.ui : L.ui.hi, a, space: 1 }); });
      },
    },
  }),
});
