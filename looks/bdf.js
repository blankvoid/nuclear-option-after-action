/* BDF: the Boscali Defense Force's own. A staff officer's symbols, and nothing for show. */
'use strict';
Looks.add('bdf', {
  name: 'BDF', era: 'BOSCALI COMMAND NET // RESTRICTED', pitch: 0, bearing: 0, flat: true,
  hit: 'frame', mark: 'staff', sky: 'chart',
  blast: { how: 'plot', hot: '#ffc04a', core: '#fff4d0', edge: '#f0f5f2' },
  group: 'NUCLEAR OPTION', faction: 'violet', badge: 'boscali', kicker: 'BDF COMMAND NET // RESTRICTED',
  ground: 'picture',   // the ground it's shown on when a side's plan puts it on
  // The BDF builds its own: a grey-green map of a temperate country under a hard
  // grid, the units in the alliance map colours, and nothing for show
  selected: '#ffffff',   // the unit you've picked: its icon, trail and label
  ui: { bg: '#0a0f0e', ui: '#b9c8c0', hi: '#f0f5f2', dim: '#64746c', panel: 'rgba(12, 18, 16, .9)', font: '"Share Tech Mono", monospace', head: 'Rajdhani, sans-serif' },
  side: { blue: '#80e0ff', red: '#ff6e6e', green: '#a8ffa8', orange: '#ffe066', violet: '#b8a4ff', neutral: '#d6e0da' },
  fx: { scan: 0, grain: 0.05, vignette: 0.35 }, glow: 3, air: 'chevron', ship: 'frames', label: '600 12px Rajdhani, sans-serif',
  grid: ['#c8d8d0', 0.24], groundDim: 0.85,
  // TACTICAL's lattice in the BDF's grey-green, over the sea only (the land keeps its
  // squares), fitted to the game's 1 km squares: each cell two squares across, its
  // upright sides on the grid's lines (up and down it can't fit: a cell is 1.73 km
  // from one row to the next)
  hex: { size: 2000 / Math.sqrt(3), colour: '#c8d8d0', alpha: 0.32, sea: true },
  terrain: {
    land: [[0, '#121a17'], [0.5, '#2f3d36'], [1, '#a4b4a8']], sea: ['#070b0d', '#0e171b'],
    coast: '#cfe0d6', glow: null, texture: 'relief', amount: 0.3, contour: '#a4bcae',   // the relief gentler, so the contours lead
  },
}, {
  ship: ({ outline, trace, fill, line, box, along }) => ({
    // BDF, off the damage control board: an outline in compartments, the bow one filled in;
    // a carrier's have a passage down the middle
    frames: {
      body: outline,
      draw(c, a, b, deck, body) {
        const n = along(a, 6.5, 2), at = (i) => -a + 2 * a * i / n;
        line(c, body, 1.4, true);
        c.save(); c.beginPath(); trace(c, body); c.clip();
        fill(c, box(0, (at(0) + at(1)) / 2, b * 2, at(1) - at(0)));
        for (let i = 2; i < n; i++) line(c, [[-b, at(i)], [b, at(i)]], 0.9);
        if (deck) line(c, [[0, at(1)], [0, a]], 0.9);
        c.restore();
      },
    },
  }),
  vehicle: ({ fill, line, cut, box, disc }) => ({
    // BDF: a staff officer's map symbols, as armies draw them: a frame with a sign in it.
    // They stay upright; a tick on the frame has its heading
    frames(c, P, kind, { pale, turn = 0 }) {
      const w = 8, h = 5.4, f = box(0, 0, w * 2, h * 2);
      cut(c, pale, 0.75, [f]); line(c, f, 1.4, true);
      c.lineCap = 'round'; c.beginPath(); c.lineWidth = 1.3;
      if (kind === 'armour') { c.moveTo(-2, -2.2); c.lineTo(2, -2.2); c.arc(2, 0, 2.2, -Math.PI / 2, Math.PI / 2); c.lineTo(-2, 2.2); c.arc(-2, 0, 2.2, Math.PI / 2, Math.PI * 1.5); }   // a track
      else if (kind === 'defence') { c.moveTo(-w, h); c.bezierCurveTo(-w * 0.6, -h * 0.75, w * 0.6, -h * 0.75, w, h); }   // a dome over it
      else if (kind === 'support') { c.moveTo(-w, h * 0.4); c.lineTo(w, h * 0.4); }   // supply
      c.stroke();
      if (kind === 'artillery') fill(c, disc(0, 0, 2.2));   // a cannonball
      const x = Math.sin(turn), y = -Math.cos(turn), k = Math.min(w / Math.max(1e-6, Math.abs(x)), h / Math.max(1e-6, Math.abs(y)));
      line(c, [[x * k, y * k], [x * (k + 3.4), y * (k + 3.4)]], 1.6);
    },
  }),
  hit: ({ SIDEWAYS }) => ({
    // a plain frame with a tick at each side, and the word
    frame(p, go) { const a = 34 - 10 * go; p.rect(-a, -a, a * 2, a * 2); for (const [x, y] of SIDEWAYS) { p.moveTo(x * a, y * a); p.lineTo(x * (a + 9), y * (a + 9)); } return { width: 2.8, word: 'HIT' }; },
  }),
  blast: ({ fireball, hatch }) => ({
    // BDF: a staff officer's plot: two plain rings, lines to the compass points, hatching
    plot(S) {
      const rim = S.ring(S.R);
      S.stroke(hatch(S, S.R, 13, 1), S.hot, 0.5 * S.left, 1.2);
      S.stroke(rim, S.hot, 0.95 * S.left, 2); S.stroke(S.ring(S.R * 0.94), S.hot, 0.6 * S.left, 1);
      const l = new Path2D(); for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) l.addPath(S.line([S.at(x * S.R * 0.12, y * S.R * 0.12), S.at(x * S.R * 1.1, y * S.R * 1.1)]));
      S.stroke(l, S.edge, 0.75 * S.left, 1);
      if (S.moving) { S.g.setLineDash([7, 5]); S.stroke(S.ring(S.reach), S.edge, 0.6, 1); S.g.setLineDash([]); }   // how far it will go
      const r = 6 * S.big, [x, y] = S.c0, d = new Path2D(); d.rect(x - r, y - r, r * 2, r * 2);
      S.stroke(d, S.edge, 0.95 * S.left, 1.6);
      fireball(S, 0.8);
    },
  }),
  mark: ({ edge }) => ({
    // BDF: a flag on a staff, as on a staff map, and its target boxed with a tick each side
    staff: {
      hang: true,
      corners(c, S) {
        const { x, y } = S, r = S.d * 0.95;
        edge(c, S, () => { c.rect(x - r, y - r, r * 2, r * 2); for (const [u, v] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { c.moveTo(x + u * r, y + v * r); c.lineTo(x + u * r * 0.62, y + v * r * 0.62); } }, 1.8);
      },
      plate(c, S) {
        const { x, y, w, h, nw, big } = S;
        c.fillStyle = S.rgba(S.bg, 0.94); c.fillRect(x, y, w, h); c.fillStyle = S.col; c.fillRect(x, y, nw, h);
        c.lineWidth = 1.2 * big; c.strokeRect(x, y, w, h);
        if (w > nw) { c.globalAlpha *= 0.5; c.lineWidth = 0.8 * big; c.strokeRect(x + nw + 2 * big, y + 2 * big, w - nw - 4 * big, h - 4 * big); }
      },
    },
  }),
  sky: {
    // BDF: as an aviation weather chart has it: a finely scalloped line round the area, and
    // hatching across it where there's rain
    chart(c, S) {
      const all = S.edges(0);
      c.fillStyle = S.rgba(S.ui.ui, 0.07); S.trace(c, all); c.fill();
      if (S.rain) { c.save(); c.clip(); c.strokeStyle = S.rgba(S.ui.ui, 0.3); c.lineWidth = 0.9; c.beginPath(); for (let k = -240; k < 240; k += 8) { c.moveTo(k - 60, 120); c.lineTo(k + 60, -120); } c.stroke(); c.restore(); }
      c.strokeStyle = S.rgba(S.ui.hi, 0.72); c.lineWidth = 1.3; c.beginPath();
      for (const e of all) {
        const d = [0]; for (let i = 0; i < e.length; i++) { const p = e[i], q = e[(i + 1) % e.length]; d.push(d[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
        const whole = d[e.length], n = Math.max(4, Math.round(whole / 11)), at = (s) => { let i = 0; while (i < e.length - 1 && d[i + 1] < s) i++; const p = e[i], q = e[(i + 1) % e.length], f = (s - d[i]) / (d[i + 1] - d[i] || 1); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; };
        for (let k = 0; k < n; k++) {
          const p = at(k / n * whole), q = at((k + 1) / n * whole % whole), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; let o = [q[1] - p[1], p[0] - q[0]];
          if (S.field(m[0] + o[0] * 0.3, m[1] + o[1] * 0.3) > S.field(m[0] - o[0] * 0.3, m[1] - o[1] * 0.3)) o = [-o[0], -o[1]];   // (outward)
          c.moveTo(p[0], p[1]); c.quadraticCurveTo(m[0] + o[0] * 0.75, m[1] + o[1] * 0.75, q[0], q[1]);
        }
      }
      c.stroke();
    },
  },
  opening: ({ O, seg, out, hash, rgba, W, H, veil, full, text, emblem, units, corners, tiles, mono, head }) => ({
    // logged on to the command net, the map's squares reporting in
    bdf: {
      time: 5.4, units: [3.6, 4.7], order: (u) => u.x,
      span: [0, 0.7],
      unit(g, u, q, age, col) { corners(g, q[0], q[1], 30 - 16 * out(seg(age, 0, 0.3)), col, 1 - seg(age, 0.3, 0.7)); },
      ground(g, t) {
        if (t > 4.2) { full(g, 1); return; }
        const p = new Path2D(), q = new Path2D(), lit = [];
        for (const b of tiles(80)) { const age = t - (2 + 1.5 * (b[5] * 0.5 + b[6] * 0.5) + 0.25 * hash(b[4])); if (age > 0) p.rect(b[0], b[1], b[2], b[3]); if (age > -0.2 && age < 0.25) { q.rect(b[0] + 3.5, b[1] + 3.5, b[2] - 7, b[3] - 7); if (age < 0.12) lit.push(b); } }
        veil(g, 1, p); full(g, 1, p);
        g.strokeStyle = rgba(O.S.look.ui.ui, 0.55); g.lineWidth = 1; g.stroke(q);
        g.fillStyle = rgba(O.S.look.ui.ui, 0.1); for (const b of lit) g.fillRect(b[0] + 4, b[1] + 4, b[2] - 8, b[3] - 8);
      },
      over(g, t) {
        const L = O.S.look, I = O.S.info, a = 1 - seg(t, 2, 2.5), x = W() / 2, y = H() * 0.4;
        if (a > 0) {
          emblem(g, 'boscali', x, y, 150, L.ui.hi, seg(t, 0.1, 1.3), a);
          text(g, 'BOSCALI DEFENSE FORCE', x, y + 112, { font: head(26, 700), col: L.ui.hi, align: 'center', space: 6, a: a * seg(t, 0.6, 1) });
          [[0.7, 'COMMAND NET ........ ' + (t > 1.1 ? 'JOINED' : '')], [1.1, 'AUTHENTICATION ..... ' + (t > 1.55 ? 'ACCEPTED' : '')], [1.5, 'ORDERS ............. ' + I.title.slice(0, 26)]].forEach(([from, s], i) => { if (t > from) text(g, s, x - 170, y + 152 + i * 22, { font: mono(14), col: i === 2 ? L.ui.hi : L.ui.ui, a }); });
        }
        units(g, this, O.S.units, O.S.t);
      },
    },
  }),
  phase: ({ out, seg, rgba, W, emblem, words }) => ({
    // BDF: an order's heading, wiped across: two rules, the arms, and the words from the left
    bdf(g, t, P) {
      const w = W(), { y, h, s, k, a, ui } = P, x = Math.max(24 * s, w * 0.5 - 470 * s);
      g.beginPath(); g.rect(0, y - h, w * k, h * 2); g.clip();
      g.fillStyle = rgba(ui.bg, 0.9 * a); g.fillRect(0, y - h / 2, w, h);
      g.fillStyle = rgba(ui.ui, 0.7 * a); g.fillRect(0, y - h / 2, w, 1.5); g.fillRect(0, y + h / 2 - 1.5, w, 1.5);
      g.fillStyle = rgba(P.look.selected, a); g.fillRect(x, y - h / 2 - 2, 120 * s, 4);
      emblem(g, 'boscali', x + 62 * s, y, 62 * s, ui.hi, out(seg(t, 0.15, 0.9)), a);
      words(g, P, x + 150 * s, { align: 'left', space: 5, room: w - x - 170 * s });
    },
  }),
  closing: ({ O, seg, rgba, W, H, text, emblem, mono, head, size, table }) => ({
    // the BDF's own return: the figures, a line of remarks, and filed
    bdf: {
      time: 8.4, still: 7.4, wait: [5.3, 7.5],
      over(g, t) {
        const w = W(), h = H(), I = O.S.info.result, L = O.S.look, s = size(), a = seg(t, 0, 0.6) * (1 - seg(t, 7.5, 8.3)), own = I.sides.find((d) => d.side === L.faction), R = Object.assign({}, I, { sides: [...I.sides].sort((p, q) => (q === own) - (p === own)) });
        const pw = 620 * s, ph = 520 * s, x = (w - pw) / 2, y = (h - ph) / 2;
        g.fillStyle = rgba(L.ui.bg, 0.9 * a); g.fillRect(0, 0, w, h); g.strokeStyle = rgba(L.ui.ui, 0.5 * a); g.lineWidth = 1; g.strokeRect(x, y, pw, ph);
        emblem(g, 'boscali', x + 64 * s, y + 62 * s, 72 * s, L.ui.hi, seg(t, 0.2, 1.2), a);
        text(g, 'BOSCALI DEFENSE FORCE', x + 120 * s, y + 46 * s, { font: head(26 * s, 700), col: L.ui.hi, a, space: 4 }); text(g, 'RETURN OF LOSSES // RESTRICTED', x + 120 * s, y + 76 * s, { font: mono(15 * s), col: L.ui.ui, a, space: 1 });
        g.fillStyle = rgba(L.ui.ui, 0.4 * a); g.fillRect(x + 24 * s, y + 116 * s, pw - 48 * s, 1);
        const rows = ['OPERATION   ' + R.title.slice(0, 32), 'DURATION    ' + R.long, '', ...table(R, 12, 11), '', 'REMARKS     ' + (!own ? 'RETURN MADE AS AN OBSERVER.' : own.all ? 'NEXT OF KIN TO BE INFORMED.' : 'NOTHING TO REPORT.')];
        rows.forEach((r, i) => { const from = 0.9 + i * 0.32; if (t > from) text(g, r, x + 28 * s, y + (150 + i * 31) * s, { font: mono(18 * s), col: i < 2 || i === 7 || i === 9 ? L.ui.hi : L.ui.ui, a: a * seg(t, from, from + 0.12), space: 1 }); });
        if (t > 5) { text(g, 'FILED', x + pw - 60 * s, y + ph - 24 * s, { font: mono(18 * s), col: L.ui.hi, align: 'center', a: a * seg(t, 5, 5.15), space: 3 }); g.strokeStyle = rgba(L.ui.hi, 0.8 * a); g.strokeRect(x + pw - 104 * s, y + ph - 40 * s, 88 * s, 30 * s); }
      },
    },
  }),
});
