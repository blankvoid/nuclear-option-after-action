/* BDF: the Boscali Defense Force's own. A staff officer's symbols, and nothing for show. */
'use strict';
Looks.add('bdf', {
  name: 'BDF', era: 'BOSCALI COMMAND NET // RESTRICTED', wait: 'BOSCALI COMMAND NET // STAND BY', pitch: 0, bearing: 0, flat: true,
  hit: 'frame', mark: 'staff', sky: 'chart',
  blast: { how: 'plot', hot: '#ffc04a', core: '#fff4d0', edge: '#f0f5f2' },
  group: 'NUCLEAR OPTION', faction: 'violet', badge: 'boscali', kicker: 'BDF COMMAND NET // RESTRICTED',
  ground: 'picture',   // the ground it's shown on when a side's plan puts it on
  // The BDF builds its own: a grey-green map of a temperate country under a hard
  // grid, the units in the alliance map colours, and nothing for show
  selected: '#ffffff',   // the unit you've picked: its icon, trail and label
  ui: { bg: '#0a0f0e', ui: '#b9c8c0', hi: '#f0f5f2', dim: '#64746c', panel: 'rgba(12, 18, 16, .9)', font: '"Share Tech Mono", monospace', head: 'Rajdhani, sans-serif' },
  side: { blue: '#80e0ff', red: '#ff6e6e', green: '#a8ffa8', orange: '#ffe066', violet: '#b8a4ff', neutral: '#d6e0da' },
  fx: { scan: 0, grain: 0.05, vignette: 0.35 }, glow: 3, air: 'frame', heli: 'bowtie', ship: 'frames', label: '600 12px Rajdhani, sans-serif',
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
  air: {
    // BDF, with its ships: an outline, its nose filled in
    frame: (() => { const o = [[0, -9.5], [6.8, 7], [0, 3], [-6.8, 7]]; return { fill: o, parts: [{ fill: o, pale: true, alpha: 0.75 }, { line: o, width: 1.4, closed: true }, { fill: [[0, -9.5], [3.1, -2], [-3.1, -2]] }] }; })(),
  },
  heli: {
    // the bow tie armies draw for a rotor, and the tick its vehicles have for where it's heading
    bowtie: [{ fill: [[-8.5, -5], [0, 0], [-8.5, 5]] }, { fill: [[8.5, -5], [0, 0], [8.5, 5]] }, { line: [[0, 0], [0, -9.5]], width: 1.6 }],
  },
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
    // BDF: a chart doesn't make up where the clouds are. It marks the ground that reaches up
    // to them, hatched, and the key has the rest. S.path is that ground,
    // and S.at the map's middle, so the hatching stays put on the ground as the map moves
    chart(c, S) {
      const px = S.px, gap = 7 * px, from = ((S.at[0] + S.at[1]) % gap + gap) % gap;
      c.save(); c.clip(S.path, 'evenodd');
      c.fillStyle = S.rgba(S.ui.hi, 0.09); c.fillRect(0, 0, S.w, S.h);
      c.strokeStyle = S.rgba(S.ui.hi, 0.42); c.lineWidth = px; c.beginPath();
      for (let k = from; k < S.w + S.h; k += gap) { c.moveTo(k, 0); c.lineTo(k - S.h, S.h); }
      c.stroke(); c.restore();
      c.strokeStyle = S.rgba(S.ui.hi, 0.9); c.lineWidth = 1.6 * px; c.lineJoin = 'round'; c.stroke(S.path);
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
  ending: ({ seg, out, rgba, W, H, text, line, facts, factRows, emblem, mono, ENDED }) => ({
    // BDF: the order's last page: what was in it, a line ruled off, and somebody to sign for it
    bdf(g, t, P) {
      const w = W(), h = H(), { s, ui, look } = P, a = P.a * seg(t, 0, 0.5), n = P.phases.length, pw = Math.min(w * 0.92, 760 * s), more = factRows(P, 2), ph = (300 + n * 30 + (more ? more * 26 + 14 : 0)) * s, x = (w - pw) / 2, y = (h - ph) / 2 - 10 * s, col = look.selected;
      g.fillStyle = rgba(ui.bg, 0.93 * a); g.fillRect(0, 0, w, h); g.strokeStyle = rgba(ui.ui, 0.5 * a); g.lineWidth = 1; g.strokeRect(x, y, pw, ph); g.fillStyle = rgba(col, a); g.fillRect(x, y - 2, 120 * s * out(seg(t, 0.1, 0.6)), 4);
      emblem(g, 'boscali', x + 62 * s, y + 58 * s, 66 * s, ui.hi, seg(t, 0.2, 1.1), a);
      line(g, ENDED, x + 116 * s, y + 46 * s, { px: 48 * s, w: 700, face: ui.head, col: ui.hi, a: a * seg(t, 0.3, 0.7), space: 5 * s, room: pw - 140 * s });
      line(g, 'BOSCALI DEFENSE FORCE // ORDER COMPLETE AS READ', x + 118 * s, y + 82 * s, { px: 15 * s, w: 400, face: ui.font, col: ui.ui, a: a * seg(t, 0.5, 0.9), space: s, room: pw - 140 * s });
      const row = (v, i, c) => { const from = 0.9 + i * 0.16; line(g, v, x + 30 * s, y + (146 + i * 30) * s, { px: 18 * s, w: 400, face: ui.font, col: c, a: a * seg(t, from, from + 0.15), space: s, room: pw - 60 * s }); };
      g.fillStyle = rgba(ui.ui, 0.4 * a); g.fillRect(x + 24 * s, y + 116 * s, (pw - 48 * s) * out(seg(t, 0.6, 1)), 1);
      row('SUBJECT     ' + P.title, 0, ui.hi); P.phases.forEach((p, i) => row('PHASE ' + P.nos[i].padEnd(6) + p, i + 1, ui.ui));
      const end = y + (146 + (n + 1) * 30) * s, b = a * seg(t, 2.4, 2.8); g.fillStyle = rgba(ui.ui, 0.4 * b); g.fillRect(x + 24 * s, end, pw - 48 * s, 1);
      facts(g, P, x + 30 * s, end + 24 * s, { w: pw - 60 * s, cols: 2, high: 26 * s, px: 16 * s, flat: true, w0: 400, w1: 400, face: ui.font, key: ui.ui, col: ui.hi, a: (i) => a * seg(t, 2.3 + i * 0.1, 2.5 + i * 0.1) });
      text(g, 'ACKNOWLEDGE', x + 30 * s, y + ph - 40 * s, { font: mono(18 * s), col, a: b, space: 3 * s }); g.strokeStyle = rgba(ui.ui, 0.7 * b); g.beginPath(); g.moveTo(x + 190 * s, y + ph - 30 * s); g.lineTo(x + pw - 30 * s, y + ph - 30 * s); g.stroke();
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
