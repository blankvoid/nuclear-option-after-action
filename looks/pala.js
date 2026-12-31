/* PALA: PALA's own, bought from Kramenka. Glossy facets, and the maker's name on everything. */
'use strict';
Looks.add('pala', {
  name: 'PALA', era: 'KRAMENKA TACTICAL SUITE // EXPORT', wait: 'KRAMENKA TACTICAL SUITE // STAND BY', pitch: 42, bearing: 0,
  hit: 'angles', mark: 'wedges', sky: 'facets',
  blast: { how: 'cloud', hot: '#ff8a1e', core: '#fff0d0', edge: '#ffbe78' },
  group: 'NUCLEAR OPTION', faction: 'orange', badge: 'kramenka', kicker: 'KRAMENKA TACTICAL SUITE 4 // EXPORT LICENCE: PALA',
  ground: 'contour',
  // PALA buys its own off the shelf: Kramenka's mission planner as sold abroad. Desert
  // sand in a glossy 3D view, white type, the maker's orange round the map and its
  // name on the screen
  selected: '#b6ff3c',   // the unit you've picked: its icon, trail and label
  ribbon: 5,   // trails as ribbons across the wings, this many px from the track to a tip
  ui: { bg: '#0a0704', ui: '#e9ddd0', hi: '#ffffff', dim: '#8a7a66', panel: 'rgba(16, 11, 6, .88)', font: 'Rajdhani, sans-serif', head: 'Rajdhani, sans-serif' },
  side: { blue: '#4ec2ff', red: '#ff3b2f', green: '#8ee07a', orange: '#ffa030', violet: '#c792ff', neutral: '#efe3cc' },
  fx: { scan: 0, grain: 0.06, vignette: 0.6, bloom: 0.7 }, glow: 9, air: 'delta', heli: 'prop', ship: 'facets', label: '700 13px Rajdhani, sans-serif',
  grid: ['#ff9a3c', 0.12], frame: '#ff8a1e',
  terrain: {
    land: [[0, '#140d06'], [0.45, '#5a3e22'], [1, '#f0cf98']], sea: ['#040302', '#0c0905'],
    coast: '#ffd9a0', glow: '#8a4a10', texture: 'relief', amount: 0.5, contour: '#c8955a',
  },
}, {
  air: {
    delta: { fill: [[0, -9], [7, 7], [-7, 7]] },
  },
  heli: ({ disc }) => {
    // PALA: its delta drawn out into a tail, over a rotor cut in eight flat facets
    const o = disc(0, 0, 8.4, 8), dart = [[0, -9], [3.6, 3], [1, 4], [1, 10], [-1, 10], [-1, 4], [-3.6, 3]];
    return { prop: [{ fill: dart }, { fill: o, alpha: 0.28 }, { fill: [o[0], o[1], o[2], o[3], o[4]], alpha: 0.28 }, { line: o, width: 0.9, closed: true, alpha: 0.7 }] };
  },
  ship: ({ fill, line, between }) => ({
    // PALA, with its delta: armour in hard facets, one side in shade, and the ridge lit; a
    // carrier's ridge runs along its strip
    facets: {
      body: (a, b, deck) => (deck ? [[-b * 0.2, -a], [b * 0.5, -a], [b, -a * 0.45], [b, a], [-b * 0.55, a], [-b, a * 0.4], [-b, -a * 0.1]] : [[0, -a], [b, a * 0.45], [b * 0.65, a], [-b * 0.65, a], [-b, a * 0.45]]),
      draw(c, a, b, deck, body, { hot }) {
        const g = c.globalAlpha, [top, end] = deck ? [[-b * 0.2, -a], [b * 0.2, a]] : [[0, -a], [0, a]];
        const port = deck ? [top, end, body[4], body[5], body[6]] : [top, end, body[3], body[4]], star = deck ? [top, body[1], body[2], body[3], end] : [top, body[1], body[2], end];
        fill(c, star); c.globalAlpha = g * 0.4; fill(c, port); c.globalAlpha = g;
        line(c, body, 0.9, true);
        c.strokeStyle = hot; line(c, [top, between([top, end], 0.8)], 1.1);
      },
    },
  }),
  vehicle: ({ fill, line, cut, arms }) => ({
    // PALA: two facets, one in shade, and a lit edge
    facets(c, P, kind, { hot }) {
      const a = c.globalAlpha;
      arms(c, P, 1.8);
      for (const b of P.body) {
        const ys = b.map((p) => p[1]), x = Math.max(...b.map((p) => p[0])), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const wedge = [[0, y0 - 0.8], [x, y0 + 1.4], [x, y1 - 1], [x * 0.7, y1]], left = wedge.map(([u, v]) => [-u, v]);
        cut(c, '#000000', 0.5, [[...left, [0, y1]]]);
        fill(c, [...wedge, [0, y1]]); c.globalAlpha = a * 0.42; fill(c, [...left, [0, y1]]); c.globalAlpha = a;
        c.save(); c.strokeStyle = hot; line(c, [[0, y0 - 0.8], [0, y1 - 1]], 0.9); c.restore();
      }
    },
  }),
  hit: {
    // two slim angles closing from the sides, with a small word: an expensive display's
    angles(p, go) { const a = 44 - 14 * go; for (const x of [-1, 1]) { p.moveTo(x * (a - 9), -20); p.lineTo(x * a, -11); p.lineTo(x * a, 11); p.lineTo(x * (a - 9), 20); } return { width: 2, word: 'HIT', size: 12 }; },
  },
  blast: ({ ease, shell, fireball }) => ({
    // PALA: Kramenka's own model of the cloud, turned out of rings, over a glossy shock ring
    cloud(S) {
      for (const [k, a] of [[1, 0.1], [0.97, 0.05], [0.9, 0.05], [0.8, 0.05]]) S.fill(S.ring(S.R * k), S.hot, a * S.left);
      const rim = S.ring(S.R); S.stroke(rim, S.hot, 0.25 * S.left, 8); S.stroke(rim, S.moving ? S.core : S.hot, 0.95 * S.left, 2);
      shell(S, 'plates');
      const up = ease(S.age / (S.b.took * 1.7)), H = S.reach * 0.62 * up, wide = S.reach * 0.2 * (0.35 + 0.65 * up), a = S.left ** 1.6;
      for (let i = 0; i <= 26; i++) {   // from the foot up: a skirt, a stem, then the cap
        const f = i / 26, cap = f > 0.62 ? Math.sqrt(Math.max(0, 1 - ((f - 0.78) / 0.22) ** 2)) : 0;
        const r = Math.max(wide * (0.24 + 0.4 * Math.exp(-f * 14)), wide * cap), p = S.level(r, S.zg + H * f);
        S.fill(p, S.hot, (cap ? 0.07 : 0.05) * a); S.stroke(p, f > 0.6 ? S.core : S.edge, (cap ? 0.7 : 0.42) * a, 1.1);
      }
      fireball(S);
    },
  }),
  dome: ({ TAU, clamp, trace, ball }) => ({
    // plates of armour, lit from one side, as Kramenka models everything
    plates(S) {
      const on = ball(S), ROWS = 4, COLS = 14, seams = new Path2D(), shade = Array.from({ length: 7 }, () => new Path2D());
      const at = (row, i) => on((i + (row & 1) / 2) / COLS * TAU, row / ROWS);
      const plate = (l, az, up) => {
        if (l.some((p) => !p[2])) return;
        const light = clamp(0.5 + 0.5 * Math.cos(az / COLS * TAU + 2.4) * Math.cos(up * 1.4) + 0.25 * up), p = trace(l);
        shade[Math.min(6, Math.floor(light * 7))].addPath(p); seams.addPath(p);
      };
      for (let row = 0; row < ROWS; row++) for (let i = 0; i < COLS; i++) {
        const o = row & 1;   // (every other row half a plate along)
        plate([at(row, i), at(row, i + 1), at(row + 1, i + o)], i + 0.5 + o / 2, row / ROWS);
        if (row < ROWS - 1) plate([at(row + 1, i + o), at(row + 1, i + o - 1), at(row, i)], i + o / 2, (row + 0.6) / ROWS);
      }
      shade.forEach((p, i) => S.fill(p, i > 4 ? S.edge : S.hot, (0.05 + i * 0.024) * S.going));
      S.stroke(seams, S.edge, 0.6 * S.going, 1);
    },
  }),
  mark: ({ edge, poly }) => ({
    // PALA: cut on the slant, like everything Kramenka makes: two wedges closing on it
    wedges: {
      chip: 'polygon(28% 0, 100% 0, 72% 100%, 0 100%)',
      corners(c, S) {
        const { x, y, d } = S;
        edge(c, S, () => { for (const s of [-1, 1]) { c.moveTo(x - s * d * 1.05, y + s * d * 0.1); c.lineTo(x - s * d * 0.3, y - s * d * 0.95 * -1); c.lineTo(x + s * d * 0.5, y + s * d * 0.95); } });
        c.fillStyle = S.col; for (const s of [-1, 1]) { poly(c, [[x + s * d * 1.35, y - 3 * S.big], [x + s * d * 0.95, y], [x + s * d * 1.35, y + 3 * S.big]]); c.fill(); }
      },
      plate(c, S) {
        const { x, y, w, h, nw, big } = S, k = 5 * big, cut = (a, b) => poly(c, [[a + k, y], [b + k, y], [b - k, y + h], [a - k, y + h]]);
        c.fillStyle = S.rgba(S.bg, 0.92); cut(x, x + w); c.fill(); c.lineWidth = 1.2 * big; c.stroke();
        c.fillStyle = S.col; cut(x, x + nw); c.fill();
      },
    },
  }),
  sky: {
    // PALA: cloud cut in flat planes, lit from one side
    facets: {
      alpha: 0.42, even: true, flash: () => '#e0daff', glow: 0.5,   // (cold, against all its amber; any brighter and its planes are lost)
      // its lightning's low-poly too: a shard, in two planes, tapering to its end
      bolt(c, S) {
        S.runs.forEach((run, k) => {
          const p = k ? run : run.filter((q, i) => i % 2 === 0 || i === run.length - 1), n = p.length - 1, wide = S.r * (k ? 0.022 : 0.036), off = (i, side) => [p[i][0], p[i][1] + side * wide * (1 - i / n)];
          for (const [side, col] of [[-1, '#ffffff'], [1, S.col]]) { c.beginPath(); p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](...q)); for (let i = n; i >= 0; i--) c.lineTo(...off(i, side)); c.closePath(); c.fillStyle = col; c.fill(); }
        });
      },
      solid(c, S) {
        const N = 6, faces = [];
        for (const [x, y, r] of S.puffs) {
          const t = S.rnd(), ring = (k, h, o) => Array.from({ length: N }, (_, i) => { const a = (i + t + o) / N * Math.PI * 2; return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, h * r]; });
          const low = ring(1, 0, 0), mid = ring(0.8, 0.58, 0.5), top = [x, y, r * 0.96];
          for (let i = 0; i < N; i++) { const j = (i + 1) % N; faces.push([low[i], low[j], mid[i]], [mid[i], low[j], mid[j]], [mid[i], mid[j], top]); }
        }
        const mean = (f, k) => (f[0][k] + f[1][k] + f[2][k]) / 3;
        faces.sort((a, b) => S.back(mean(b, 0), mean(b, 1)) - S.back(mean(a, 0), mean(a, 1)) || mean(a, 2) - mean(b, 2));
        const [d, l] = [S.ui.bg, S.ui.ui].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
        c.lineWidth = 0.6; c.lineJoin = 'round';
        for (const f of faces) {
          const [p, q, s] = f.map((v) => S.at(...v)); if ((q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]) <= 0) continue;   // (it faces away)
          const u = f[1].map((v, i) => v - f[0][i]), w = f[2].map((v, i) => v - f[0][i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], z = Math.hypot(...n) || 1;
          const k = (S.dark ? 0.12 : 0.24) + 0.62 * Math.max(0, (-0.5 * n[0] - 0.45 * n[1] + 0.74 * n[2]) / z);
          c.fillStyle = c.strokeStyle = 'rgb(' + d.map((v, i) => Math.round(v + (l[i] - v) * k)) + ')';
          c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.lineTo(...s); c.closePath(); c.fill(); c.stroke();
        }
      },
      shadow(c, S) { c.fillStyle = S.rgba(S.ui.bg, 0.5); c.beginPath(); for (const [x, y, r] of S.puffs) { for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); } c.fill(); },
    },
  },
  opening: ({ O, TAU, seg, out, over_, rgba, W, H, veil, full, lines, text, emblem, units, head, frame }) => ({
    // Kramenka's splash screen, then the ground raised out of the flat
    pala: {
      time: 7, units: [4.9, 6.1], order: (u) => u.far, turn: { b: -28, p: -10, until: 5.2 },
      reveal: (p, x0, y0, x1, y1, k) => p.rect(x0, y1 - (y1 - y0) * k, x1 - x0, (y1 - y0) * k),   // from the ground up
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
        lines(g, (1 - done) * seg(t, 2.1, 2.5), (l) => seg(t, 2.1 + 1.1 * l.far, 2.7 + 1.1 * l.far), { rise: over_(seg(t, 2.9, 4.9)), hot: O.S.look.ribbon ? '#ff8a1e' : null, wide: 3 });
        if (O.S.look.frame) frame(g, seg(t, 2.1, 3.3), 1 - done);
        full(g, done);
      },
      over(g, t) {
        const L = O.S.look, I = O.S.info, k = seg(t, 0.1, 0.45), away = seg(t, 2.2, 2.7), o = '#ff8a1e';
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
        units(g, this, O.S.units, O.S.t);
      },
    },
  }),
  phase: ({ out, seg, rgba, W, text, emblem, words }) => ({
    // PALA: two slanted wedges meeting, as everything Kramenka makes does, and the maker's name
    pala(g, t, P) {
      const w = W(), { y, h, s, k, a, ui } = P, cut = 60 * s, hot = '#ff8a1e', side = (x0, x1) => { g.beginPath(); g.moveTo(x0 + cut / 2, y - h / 2); g.lineTo(x1 + cut / 2, y - h / 2); g.lineTo(x1 - cut / 2, y + h / 2); g.lineTo(x0 - cut / 2, y + h / 2); g.closePath(); };
      const meet = w * 0.5 - 380 * s, on = Math.max(meet, 120 * s);
      side(-cut, on * k); const o = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); o.addColorStop(0, rgba('#ffa64a', a)); o.addColorStop(0.5, rgba(hot, a)); o.addColorStop(1, rgba('#c45c06', a)); g.fillStyle = o; g.fill();
      side(w - (w - on - 12 * s) * k, w + cut); g.fillStyle = rgba(ui.bg, 0.93 * a); g.fill(); g.strokeStyle = rgba(hot, 0.8 * a); g.lineWidth = 1.5; g.stroke();
      emblem(g, 'kramenka', on - 66 * s, y, 58 * s, '#1a0f04', 1, a * seg(t, 0.2, 0.5));
      const b = out(seg(t, 0.25, 0.65));
      words(g, P, on + 62 * s + 40 * s * (1 - b), { align: 'left', space: 4, small: hot, room: w - on - 100 * s, a: b });
      text(g, 'KRAMENKA TACTICAL SUITE 4', w - 24 * s, y + h / 2 + 14 * s, { font: '600 ' + 11 * s + 'px ' + ui.head, col: ui.ui, align: 'right', space: 2, a: 0.7 * a * b });
    },
  }),
  ending: ({ seg, out, rgba, W, H, line, facts, emblem, ENDED }) => ({
    // PALA: Kramenka's two wedges, the height of the screen, and what the briefing cost
    pala(g, t, P) {
      const w = W(), h = H(), { s, ui } = P, a = P.a, k = out(seg(t, 0, 0.7)), hot = '#ff8a1e', cut = 150 * s, on = Math.max(150 * s, w * 0.24), side = (x0, x1) => { g.beginPath(); g.moveTo(x0 + cut / 2, 0); g.lineTo(x1 + cut / 2, 0); g.lineTo(x1 - cut / 2, h); g.lineTo(x0 - cut / 2, h); g.closePath(); };
      g.fillStyle = rgba('#0c0804', 0.97 * a * seg(t, 0.4, 0.7)); g.fillRect(0, 0, w, h);
      side(w - (w - on - 14 * s) * k, w + cut); const d = g.createLinearGradient(0, 0, w, h); d.addColorStop(0, rgba('#2a1a0c', 0.97 * a)); d.addColorStop(1, rgba('#0c0804', 0.97 * a)); g.fillStyle = d; g.fill();
      side(-cut, on * k); const o = g.createLinearGradient(0, 0, 0, h); o.addColorStop(0, rgba('#ffa64a', a)); o.addColorStop(0.5, rgba(hot, a)); o.addColorStop(1, rgba('#c45c06', a)); g.fillStyle = o; g.fill();
      emblem(g, 'kramenka', on * 0.46, h * 0.42, Math.min(130 * s, on * 0.6), '#1a0f04', 1, a * seg(t, 0.4, 0.8));
      const x = on + 100 * s, room = w - x - 40 * s, tx = (v, y, from, px, col, wt = 600, space = 2) => { const b = out(seg(t, from, from + 0.45)); line(g, v, x + 40 * s * (1 - b), y, { px: px * s, w: wt, face: ui.head, col, a: a * b, space: space * s, room }); };
      const top = h * 0.42 - (P.phases.length * 17 + 30) * s;
      tx(ENDED, top, 0.4, 62, '#ffffff', 700, 4); tx(P.title + (P.map ? '  \u00b7  ' + P.map : ''), top + 46 * s, 0.55, 20, hot, 600, 3);
      P.phases.forEach((p, i) => { const y = top + (96 + i * 34) * s, b = a * out(seg(t, 0.8 + i * 0.12, 1.2 + i * 0.12)); g.fillStyle = rgba(hot, b); g.beginPath(); g.moveTo(x + 4 * s, y - 9 * s); g.lineTo(x + 14 * s, y - 9 * s); g.lineTo(x + 9 * s, y + 9 * s); g.lineTo(x - s, y + 9 * s); g.closePath(); g.fill(); line(g, p, x + 28 * s, y, { px: 21 * s, face: ui.head, col: ui.ui, a: b, space: 2 * s, room: room - 28 * s }); });
      const cols = room > 620 * s ? 4 : 2, from = top + (118 + P.phases.length * 34) * s; facts(g, P, x, from, { w: room, cols, high: 52 * s, px: 18 * s, align: 'left', face: ui.head, key: hot, col: '#ffffff', a: (i) => a * out(seg(t, 1.6 + i * 0.08, 2 + i * 0.08)) });
      const low = h - Math.max(96 * s, 98), under = Math.max(low, Math.min(h - (P.hint ? 60 : 34), from + Math.ceil((P.facts || []).length / cols) * 52 * s + 4 * s));   // (under the last of those)
      tx('THANK YOU FOR BRIEFING WITH KRAMENKA.', under, 2.2, 18, hot, 700, 1); tx('THIS PRESENTATION USED ' + P.steps + ' OF YOUR 500 LICENSED STEPS.', under + h - Math.max(70 * s, 74) - low, 2.4, 13, ui.ui);
    },
  }),
  closing: ({ O, seg, out, rgba, W, H, text, emblem, head, size, LOST }) => ({
    // PALA's report is Kramenka's, and it has something to sell
    pala: {
      time: 8.4, still: 7.4, wait: [4.4, 7.5],
      over(g, t) {
        const W0 = W(), H0 = H(), R = O.S.info.result, L = O.S.look, s = size() * 1.05, o = '#ff8a1e', own = R.sides.find((d) => d.side === L.faction), sides = [...R.sides].sort((p, q) => (q === own) - (p === own)), n = sides.length;
        const a = out(seg(t, 0, 0.6)) * (1 - seg(t, 7.5, 8.2)), w = 680, h = 230 + n * 96, k = out(seg(t, 0.9, 3.4));
        g.fillStyle = rgba(L.ui.bg, 0.86 * a); g.fillRect(0, 0, W0, H0);
        g.save(); g.translate(W0 / 2, H0 / 2); g.scale(s * (0.96 + 0.04 * a), s * (0.96 + 0.04 * a)); g.translate(-w / 2, -h / 2); g.globalAlpha = a;
        const b = g.createLinearGradient(0, 0, w, h); b.addColorStop(0, '#2a1a0c'); b.addColorStop(1, '#0c0804'); g.fillStyle = b; g.fillRect(0, 0, w, h); g.strokeStyle = rgba(o, 0.7); g.lineWidth = 1; g.strokeRect(0.5, 0.5, w, h); g.fillStyle = o; g.fillRect(0, 0, w, 4);
        g.fillStyle = 'rgba(255, 255, 255, .04)'; g.beginPath(); g.moveTo(w * 0.5, 0); g.lineTo(w, 0); g.lineTo(w, h * 0.7); g.closePath(); g.fill();   // (gloss)
        const tx = (s2, x, y, px, col, sp = 1, wt = 600, al = 'left', f = 1) => text(g, s2, x, y, { font: head(px, wt), col, a: a * f, space: sp, align: al });
        emblem(g, 'kramenka', 62, 62, 64, '#ffffff', seg(t, 0.1, 0.8), a);
        tx('SESSION SUMMARY', 112, 48, 30, '#ffffff', 2, 700); tx(R.title.slice(0, 34) + '  \u00b7  ' + R.long, 112, 78, 15, L.ui.ui, 2);
        sides.forEach((d, i) => {
          const y = 116 + i * 96; g.globalAlpha = a; g.fillStyle = 'rgba(255, 255, 255, .06)'; g.fillRect(24, y, w - 48, 84); g.fillStyle = d.col; g.fillRect(24, y, 4, 84);
          tx(d.name, 44, y + 30, 26, d.col, 2, 700); tx(d === own ? 'ASSETS EXPENDED' : own ? 'OTHER ASSETS RETIRED' : 'ASSETS RETIRED', 44, y + 58, 14, L.ui.dim, 2);
          LOST.forEach(([key, name], j) => { const x = 330 + j * 130; tx(String(Math.round(d.lost[key] * k)), x, y + 34, 38, '#ffffff', 0, 700, 'center'); tx(name, x, y + 64, 13, L.ui.ui, 2, 600, 'center'); });
        });
        const y = 116 + n * 96 + 30, f = seg(t, 3.7, 4.2);
        tx(own && own.all ? 'REPLACEMENTS FOR ALL ' + own.all + ' ITEMS ARE AVAILABLE TO ORDER.' : 'THANK YOU FOR CHOOSING KRAMENKA.', 24, y, 19, o, 1, 700, 'left', f);
        tx(own && own.all ? 'YOUR KRAMENKA REPRESENTATIVE HAS BEEN SENT A COPY OF THIS SUMMARY.' : 'YOUR EXPORT LICENCE REMAINS VALID.', 24, y + 26, 13, L.ui.ui, 2, 600, 'left', f);
        g.restore();
      },
    },
  }),
});
