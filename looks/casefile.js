/* CASEFILE: a photocopied case file from the 1980s. Pen, pencil and a rubber stamp. */
'use strict';
Looks.add('casefile', {
  name: 'CASEFILE', era: 'PHOTOSTAT CASE FILE // 1980s', wait: 'PULLING THE FILE', pitch: 0, bearing: -2, ink: true, flat: true,
  hit: 'pen', mark: 'pencilled', sky: 'pencil',
  blast: { how: 'pencil', hot: '#c4261c', core: '#7a120c', edge: '#be1e18' },
  selected: '#b0108a',   // the unit you've picked: its icon, trail and label
  ui: { bg: '#d9d3c1', ui: '#3a2e22', hi: '#1c150e', dim: '#7a6a56', panel: 'rgba(236, 229, 210, .92)', font: '"Courier New", monospace', head: '"Courier New", monospace' },
  side: { blue: '#2846aa', red: '#be1e18', green: '#1e6e32', orange: '#c2600c', violet: '#6a3a9a', neutral: '#322c24' },
  // AI units: a lighter ink by hand, as fading toward the paper left them tan on tan
  ai: { blue: '#6a80c4', red: '#cc6a5a', green: '#5a9468', orange: '#cf8a4a', violet: '#9474bc', neutral: '#7a6e5e' },
  groundDim: 0.8,   // the contours a touch lighter, behind the units
  fx: { scan: 0, grain: 0.14, vignette: 0.4 }, glow: 0, air: 'inked', heli: 'inked', ship: 'sketch', label: '700 12px "Courier New", monospace',
  grid: ['#5a4a38', 0.18],
  terrain: {
    // a photocopy: the map picture's detail in ink on paper, the sea a shade darker
    land: [[0, '#ece5d1'], [0.3, '#d4cab0'], [0.65, '#8c806a'], [1, '#3a3228']], sea: ['#b4ab94', '#c6bda6'],
    coast: '#2e2820', glow: null, texture: 'paper', amount: 0.05,
  },
}, {
  air: ({ wobble }) => {
    // CASEFILE, with its ships: gone round twice in ink, and hatched down one side
    const o = [[0, -9.5], [3.4, -1], [6.8, 7], [0, 3], [-6.8, 7], [-3.4, -1]];
    const hatch = [-4.6, -2.4, -0.2, 2, 4.2].map((y) => ({ line: [[Math.max(0, (y - 2) * 1.7), y + 0.7], [(y + 8.4) * 0.41, y - 0.7]], width: 0.8 }));
    return { inked: { fill: o, parts: [{ fill: o, pale: true, alpha: 0.75 }, { line: wobble(o, 0), width: 1.4, closed: true }, { line: wobble(o, 2.2), width: 0.7, closed: true }, ...hatch] } };
  },
  heli: ({ disc, wobble }) => {
    // the rotor's sweep in one loose line, and the machine under it
    const o = [[0, -5.5], [2.8, -2.5], [2.3, 2], [0, 4.2], [-2.3, 2], [-2.8, -2.5]];
    return { inked: [{ fill: o, pale: true, alpha: 0.75 }, { line: wobble(disc(0, -1, 7.4), 1), width: 0.8, closed: true }, { line: wobble(o, 0), width: 1.3, closed: true }, ...[-2.4, -0.2, 2].map((y) => ({ line: [[0, y + 0.8], [2.3, y - 0.6]], width: 0.8 })), { line: [[0, 4.2], [0.3, 10]], width: 1.4 }, { line: [[-2.2, 9.6], [2.4, 9.2]], width: 1.2 }] };
  },
  ship: ({ outline, strip, trace, line }) => ({
    // CASEFILE, sketched in ink from a photograph: gone round twice, not quite the same way
    // each time, and hatched down one side; a carrier's strip is dashed in
    sketch: {
      body: outline,
      draw(c, a, b, deck, body) {
        const off = (k) => body.map(([x, y], i) => [x + 0.55 * Math.sin(i * 2.4 + k), y + 0.7 * Math.cos(i * 3.1 + k)]);
        c.lineJoin = c.lineCap = 'round';
        line(c, off(0), 1.3, true); line(c, off(2.2), 0.7, true);
        c.save(); c.beginPath(); trace(c, body); c.clip();
        for (let y = -a; y < a + b; y += 2.8) line(c, [[deck ? b * 0.45 : 0, y + b * 0.4], [b, y - b * 0.4]], 0.8);
        c.restore();
        if (deck) { c.setLineDash([3, 2.4]); line(c, strip(a, b), 1.1); c.setLineDash([]); }
      },
    },
  }),
  vehicle: ({ trace, line, arms, backed }) => ({
    // CASEFILE: sketched in ink, hatched down one side
    sketch(c, P, kind, { pale }) {
      backed(c, P, pale); c.lineCap = c.lineJoin = 'round';
      P.body.forEach((b, n) => {
        for (const [k, w] of [[0, 1.3], [2.2, 0.6]]) line(c, b.map(([x, y], i) => [x + 0.5 * Math.sin(i * 2.4 + k + n), y + 0.5 * Math.cos(i * 3.1 + k)]), w, true);
        c.save(); c.beginPath(); trace(c, b); c.clip(); for (let y = -8; y < 10; y += 2.3) line(c, [[0.4, y + 2], [5, y - 1.4]], 0.7); c.restore();
      });
      arms(c, P, 1.5);
    },
  }),
  hit: {
    // ringed in pen, by hand: each hit's ring its own (seed: where it starts, how round it
    // is, which way it leans, how far past the start it runs), and the same on every replay
    pen(p, go, f, seed) {
      const own = (n) => { const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };   // 0 to 1, the same each time it's asked
      const from = -2.9 + own(1) * 1.6, laps = 6.6 + own(2) * 2.6, wide = 1.02 + own(3) * 0.2, tall = 0.9 + own(4) * 0.14, lean = (own(5) - 0.5) * 0.9, out = 3 + own(6) * 5, lump = own(7) * 6;
      const c = Math.cos(lean), s = Math.sin(lean);
      for (let n = 0; n <= 48 * go; n++) {
        const a = from + n / 48 * laps, r = 25 + n / 48 * out + Math.sin(a * 2 + lump) * 1.2 + Math.sin(n * 0.37 + lump * 2) * 0.9;
        const x = Math.cos(a) * r * wide, y = Math.sin(a) * r * tall;
        p[n ? 'lineTo' : 'moveTo'](x * c - y * s, x * s + y * c);
      }
      return { width: 2.8, word: go > 0.7 ? 'HIT' : '' };
    },
  },
  blast: ({ TAU, own, ease, rgba, radiusAt, cross, hatch }) => ({
    // CASEFILE: timed by hand. Shaded outward in a tight spiral of grease pencil behind a
    // heavy front, drawn afresh six times a second as an animator would; a ring left where it
    // was at each round number of seconds, and the last one gone over and hatched
    pencil(S) {
      const g = S.g, b = S.b; g.lineCap = g.lineJoin = 'round';
      const lean = (a, n = 1) => 1 + 0.02 * Math.sin(a * 2 + own(S.seed, n) * 6) + 0.012 * Math.sin(a * 3 + own(S.seed, n + 1) * 6);
      const loop = (r, n, over, close = 0) => { const l = []; for (let i = 0; i <= 90; i++) { const a = own(S.seed, n + 2) * 6 + i / 90 * TAU * over, k = r * lean(a, n) * (1 + i / 90 * close); l.push(S.at(Math.cos(a) * k, Math.sin(a) * k)); } return S.line(l); };
      // (as many turns as there's room for on the screen, about 8 px apart)
      const turns = Math.max(5, Math.min(18, Math.round(S.reach * S.pxm / (8 * S.big)))), n = turns * 26, scrawl = [];
      for (let i = 0; i <= n * S.R / S.reach; i++) { const f = i / n, a = f * turns * TAU + own(S.seed, 3) * 6, r = S.reach * f * lean(a) * (1 + 0.012 * Math.sin(i * 1.7)); scrawl.push(S.at(Math.cos(a) * r, Math.sin(a) * r)); }
      S.stroke(S.line(scrawl), S.hot, (0.32 + 0.33 * S.going) * S.left, 2);
      const every = [1, 2, 5, 10, 20].find((x) => b.took / x <= 5.5) || 60, small = S.reach * S.pxm < 60 * S.big;
      for (let k = 1; k * every < Math.min(S.age, b.took * 0.93); k++) {
        const r = Math.sqrt(Math.max(0, Math.min(b.reach, radiusAt(b.o, b.t + k * every)) ** 2 - S.high ** 2)), a = -0.62 + own(S.seed, k + 20) * 0.3, p = S.at(Math.cos(a) * r, Math.sin(a) * r);
        if (!r) continue;
        S.stroke(loop(r, k * 5 + 30, 1.04), S.core, 0.75 * S.left, 1.4);
        if (small || !p[2]) continue;
        g.font = 'italic 700 ' + 14 * S.big + 'px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';   // when it was there
        g.lineWidth = 4 * S.big; g.strokeStyle = rgba(S.paper, 0.95 * S.left); g.strokeText(k * every + 's', p[0], p[1]); g.fillStyle = rgba(S.core, S.left); g.fillText(k * every + 's', p[0], p[1]);
      }
      if (S.moving) {
        const beat = Math.floor(S.age * 6) * 11 + 100, rays = new Path2D();
        S.stroke(loop(S.R, beat, 1.06), S.hot, 0.95, 4.2); S.stroke(loop(S.R * 0.975, beat + 5, 1.03), S.core, 0.7, 1.6);
        for (let i = 0; i < 28; i++) {   // flicks of the pencil, outward
          const a = (i + own(beat, i) * 0.7) / 28 * TAU, r0 = S.R + S.reach * 0.035, r1 = r0 + S.reach * (0.04 + 0.075 * own(beat, i + 50));
          rays.addPath(S.line([S.at(Math.cos(a) * r0, Math.sin(a) * r0), S.at(Math.cos(a) * r1, Math.sin(a) * r1)]));
        }
        S.stroke(rays, S.hot, 0.85, 2.2);
      } else {
        const go = ease((S.age - b.took) / 1.5);
        S.stroke(loop(S.reach, 1, 0.02 + 1.1 * go, 0.035 * go), S.hot, 0.95 * S.left, 3.6);
        S.stroke(hatch(S, S.reach * 0.96, 11, go), S.hot, 0.32 * S.left, 1.8);
      }
      cross(S, 0.09, S.core, 0.9 * S.left, true);
    },
  }),
  mark: ({ hash }) => ({
    // CASEFILE: gone round twice in ink, and a typed strip pasted on, its number circled
    pencilled: {
      num: 'col', words: 'col', chipLine: true, chipRound: true,
      corners(c, S) {
        const o = hash(S.seed) * 6.3, a = c.globalAlpha;
        for (const [w, st, k] of [[4.5, S.bg, 0.7], [1.7, S.col, 1]]) {
          c.strokeStyle = st; c.lineWidth = w * S.big; c.globalAlpha = a * k; c.beginPath();
          for (let i = 0; i <= 52; i++) { const q = i / 52, t = o + q * 12.2, r = S.d * (1 + 0.09 * Math.sin(t * 1.5 + o) + 0.1 * (q - 0.5)); c.lineTo(S.x + Math.cos(t) * r * 1.08, S.y + Math.sin(t) * r * 0.95); }
          c.stroke();
        }
        c.globalAlpha = a;
      },
      plate(c, S) {
        const { x, y, w, h, nw, big } = S;
        c.save(); c.translate(x + w / 2, y + h / 2); c.rotate((hash(S.seed) - 0.5) * 0.035); c.translate(-x - w / 2, -y - h / 2);
        c.fillStyle = 'rgba(40, 30, 16, .25)'; c.fillRect(x + 1.5 * big, y + 2 * big, w, h);
        c.fillStyle = '#f3edda'; c.fillRect(x, y, w, h); c.strokeStyle = S.rgba(S.ui.ui, 0.45); c.lineWidth = 0.8 * big; c.strokeRect(x, y, w, h);
        c.strokeStyle = S.col; c.lineWidth = 1.4 * big; c.beginPath(); c.ellipse(x + nw / 2, y + h / 2, nw * 0.42, h * 0.42, 0.3, 0.2, 6.9); c.stroke();
        c.restore();
      },
    },
  }),
  sky: {
    // CASEFILE: marked on by hand: gone round twice in pencil, and shaded just inside the line,
    // so what's in the middle of it can still be read
    pencil: Object.assign((c, S) => {
      const px = S.px, N = 8;   // (strokes to a tile; each runs on into the next tile's)
      c.fillStyle = S.rgba(S.ui.ui, 0.06); c.fill(S.path, 'evenodd');
      c.save(); c.clip(S.path, 'evenodd'); c.lineJoin = 'round';
      const shaded = (wide, slip, a) => {
        c.strokeStyle = S.tile(48, 48, (t) => { for (let i = -N; i < N; i++) { const k = (i + N) % N, x = i * 48 / N + slip, bow = Math.sin(k * 2.4) * 2.2; t.strokeStyle = S.rgba(S.ui.ui, a * (0.7 + 0.3 * Math.sin(k * 4.1))); t.lineWidth = 1 + 0.35 * Math.sin(k * 1.7); t.beginPath(); t.moveTo(x, 48); t.quadraticCurveTo(x + 24 + bow, 24 + bow, x + 48, 0); t.stroke(); } });
        c.lineWidth = wide * 2 * px; c.stroke(S.path);
      };
      shaded(20, 0, 0.7); shaded(9, 3, 0.6);
      c.restore();
      c.strokeStyle = S.rgba(S.ui.ui, 0.9); c.lineWidth = 1.7 * px; c.stroke(S.path);
      c.save(); c.translate(1.6 * px, -1.2 * px); c.strokeStyle = S.rgba(S.ui.ui, 0.4); c.lineWidth = 0.9 * px; c.stroke(S.path); c.restore();
    }, { flash: () => '#51467a' }),   // (on pale paper, lightning has to be dark: carbon paper's violet, as brown looks like a stain)
  },
  opening: ({ O, TAU, seg, out, inOut, rgba, W, H, veil, full, lines, text, units }) => ({
    // drawn by hand: the shore, then the contours, in ink; units ringed; stamped
    casefile: {
      time: 7, units: [4, 5.4], order: (u) => u.x,
      read: { since: 5.4, from: 5.5, to: 6.2, text: () => 'BRIEFING EYES ONLY NOT TO BE COPIED' },   // (the stamp: the rest's been up a while)
      lines: true,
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
        if (rule > 0) { g.strokeStyle = rgba(O.S.look.ui.dim, 0.3); g.lineWidth = 1; g.beginPath(); const n = Math.round(W() / 110); for (let i = 1; i < n; i++) { const x = i * W() / n, k = seg(t, 0.1 + 0.4 * i / n, 0.5 + 0.4 * i / n); g.moveTo(x, 0); g.lineTo(x + 1, H() * k); } const m = Math.round(H() / 110); for (let i = 1; i < m; i++) { const y = i * H() / m, k = seg(t, 0.2 + 0.4 * i / m, 0.6 + 0.4 * i / m); g.moveTo(0, y); g.lineTo(W() * k, y + 1); } g.globalAlpha = 1 - done; g.stroke(); g.globalAlpha = 1; }
        // the shore, then the heavier contours, then the rest: from the left, each at a pen's own speed
        const from = [2, 1.4, 0.5, 1.4], over = [1.2, 1.2, 1, 1.6];
        lines(g, 1 - done, (l) => { const s = from[l.kind] + over[l.kind] * (0.75 * l.across + 0.25 * l.rnd); return inOut(seg(t, s, s + 0.35 + Math.min(1, l.len / 160))); }, { tips: 2.5 });
        full(g, done);
      },
      over(g, t) {
        const I = O.S.info, L = O.S.look, gone = 1 - seg(t, 6.2, 6.9), type = (s, from) => s.slice(0, Math.max(0, Math.floor((t - from) * 32)));
        const f = (px) => '700 ' + px + 'px "Courier New", monospace', x = W() * 0.06, y = H() * 0.14, rows = ['CASE FILE: ' + I.title.slice(0, 40), 'AREA:      ' + I.map, 'SHEETS:    ' + I.steps];
        rows.forEach((r, i) => text(g, type(r, 0.4 + i * 1.1), x, y + i * 24, { font: f(18), col: L.ui.hi, a: 0.9 * gone }));
        // each unit ringed in red pencil, round and a bit more, not quite true
        units(g, this, O.S.units, O.S.t);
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
  }),
  phase: ({ seg, out, rgba, W, text, words }) => ({
    // CASEFILE: a divider dropped into the file, typed on, and the last part stamped closed
    casefile(g, t, P) {
      const { s, h, a, k, ui } = P, w = Math.min(W() * 0.92, 860 * s), red = P.look.side.red, m = seg(t, 0.75, 0.9);
      let n = Math.floor(Math.max(0, t - 0.2) * 110);
      g.globalAlpha = a; g.translate(W() / 2, P.y - 60 * s * (1 - k)); g.rotate(-0.012 - 0.03 * (1 - k));
      const card = (d) => { g.beginPath(); g.moveTo(-w / 2 + d, -h / 2 + d); g.lineTo(-w / 2 + 24 * s + d, -h / 2 + d); g.lineTo(-w / 2 + 34 * s + d, -h / 2 - 24 * s + d); g.lineTo(-w / 2 + 164 * s + d, -h / 2 - 24 * s + d); g.lineTo(-w / 2 + 174 * s + d, -h / 2 + d); g.lineTo(w / 2 + d, -h / 2 + d); g.lineTo(w / 2 + d, h / 2 + d); g.lineTo(-w / 2 + d, h / 2 + d); g.closePath(); };
      card(5); g.fillStyle = 'rgba(40, 24, 4, ' + 0.3 * k + ')'; g.fill();
      card(0); g.fillStyle = '#e6d7ae'; g.globalAlpha = a * k; g.fill(); g.strokeStyle = 'rgba(90, 64, 24, .6)'; g.lineWidth = 1; g.stroke();
      text(g, 'PART ' + P.n, -w / 2 + 99 * s, -h / 2 - 9 * s, { font: '700 ' + 14 * s + 'px ' + ui.head, col: ui.ui, align: 'center', a: a * k });
      words(g, Object.assign({}, P, { y: 0 }), -w / 2 + 34 * s, { align: 'left', small: red, room: w - 68 * s, as: (v) => { const c = v.slice(0, Math.max(0, n)); n -= v.length; return c; } });
      if (!P.was || m <= 0) return;
      const big = (1 + 1.2 * (1 - m * m)) * s, ink = 0.75 * m * a;
      g.translate(w / 2 - 120 * s, -h / 2 + 34 * s); g.rotate(-0.13); g.scale(big, big); g.globalAlpha = ink; g.strokeStyle = red; g.lineWidth = 3; g.strokeRect(-92, -20, 184, 40);
      text(g, 'PHASE ' + P.was.n + ' CLOSED', 0, 1, { font: '700 18px ' + ui.head, col: red, align: 'center', a: ink });
    },
  }),
  ending: ({ seg, out, inOut, rgba, W, H, text, facts, factRows, ENDED }) => ({
    // CASEFILE: the folder's shut, a label typed for it, and stamped as read out
    casefile(g, t, P) {
      const w = W(), h = H(), { s, look, ui } = P, k = inOut(seg(t, 0, 0.8)), c = Math.sin(k * Math.PI / 2), up = Math.cos(k * Math.PI / 2), edge = Math.max(1, w * c), b = 0.12 * h * up, red = look.side.red, face = '"Courier New", monospace', n0 = P.phases.length;
      g.globalAlpha = P.a; g.fillStyle = 'rgba(30, 20, 8, ' + 0.35 * k * P.a + ')'; g.fillRect(edge, 0, w - edge, h);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(edge, -b); g.lineTo(edge, h + b); g.lineTo(0, h); g.closePath();   // (the cover, hinged down the left)
      const card = g.createLinearGradient(0, 0, edge, 0); card.addColorStop(0, '#b39766'); card.addColorStop(0.03, '#cdb484'); card.addColorStop(1, '#d6bf92'); g.fillStyle = card; g.fill(); g.fillStyle = 'rgba(40, 24, 4, ' + 0.3 * up + ')'; g.fill();
      g.scale(c, 1); g.strokeStyle = 'rgba(90, 64, 24, .35)'; g.lineWidth = 1; g.beginPath(); for (const x of [26, 32]) { g.moveTo(x * s, 0); g.lineTo(x * s, h); } g.stroke();
      const lw = Math.min(w * 0.86, 760 * s), more = factRows(P, 2), lh = (210 + n0 * 28 + (more ? more * 25 + 8 : 0)) * s; g.translate(w / 2, h * 0.44); g.save(); g.rotate(-0.012);
      g.fillStyle = 'rgba(60, 40, 10, .28)'; g.fillRect(-lw / 2 + 3, -lh / 2 + 4, lw, lh); g.fillStyle = '#ece5d2'; g.fillRect(-lw / 2, -lh / 2, lw, lh); g.strokeStyle = rgba(red, 0.6); g.lineWidth = 1.5; g.strokeRect(-lw / 2 + 8, -lh / 2 + 8, lw - 16, lh - 16);
      let n = Math.floor(Math.max(0, t - 0.9) * Math.max(110, (P.title.length + P.phases.join('').length + n0 * 11 + 24) / 2)); const type = (v, y, px, wt) => { if (n > 0) { g.save(); g.font = wt + ' ' + px * s + 'px ' + face; const f = Math.min(1, (lw - 100 * s) / g.measureText(v).width); g.restore(); text(g, v.slice(0, n), -lw / 2 + 34 * s, y, { font: wt + ' ' + px * s * f + 'px ' + face, col: ui.hi, a: 0.92 * P.a }); } n -= v.length + 2; };
      type(ENDED, -lh / 2 + 56 * s, 50, 700); type('FILE: ' + P.title, -lh / 2 + 104 * s, 20, 700); P.phases.forEach((p, i) => type('PART ' + P.nos[i] + '  ' + p, -lh / 2 + (142 + i * 28) * s, 18, 400));
      facts(g, P, -lw / 2 + 34 * s, -lh / 2 + (150 + n0 * 28) * s, { w: lw - 68 * s, cols: 2, high: 25 * s, px: 16 * s, flat: true, w0: 400, w1: 700, face, key: ui.hi, col: ui.hi, say: (v) => v.replace('\u2192', 'to'), a: (i) => 0.92 * P.a * (t > 2.3 + i * 0.08 ? 1 : 0) });
      g.restore(); const m = seg(t, 3, 3.18);
      if (m > 0) { const big = (1 + 1.1 * (1 - m * m)) * s, ink = 0.8 * m * P.a; g.translate(lw / 2 - 170 * s, lh / 2 + 34 * s); g.rotate(-0.14); g.scale(big, big); g.globalAlpha = ink; g.strokeStyle = red; g.lineWidth = 5; g.strokeRect(-150, -40, 300, 80); g.lineWidth = 1.5; g.strokeRect(-143, -33, 286, 66); text(g, 'READ OUT', 0, -5, { font: '700 42px ' + face, col: red, align: 'center', a: ink, space: 2 }); text(g, 'ANY QUESTIONS IN WRITING', 0, 22, { font: '700 12px ' + face, col: red, align: 'center', a: ink, space: 2 }); }
      return '#5a4526';
    },
  }),
  closing: ({ O, seg, out, inOut, rgba, W, H, text, size, table }) => ({
    // the folder's shut, with the losses typed on its label, and stamped; then it's opened again
    casefile: {
      time: 8.6, still: 7.5, wait: [5.8, 7.6], hint: '#5a4526',
      over(g, t) {
        const w = W(), h = H(), R = O.S.info.result, L = O.S.look, s = size(), k = inOut(seg(t, 0.2, 1.1)) * (1 - inOut(seg(t, 7.6, 8.5))), f = (px, b = 700) => b + ' ' + px + 'px "Courier New", monospace';
        if (k <= 0) return;
        const c = Math.sin(k * Math.PI / 2), up = Math.cos(k * Math.PI / 2), edge = Math.max(1, w * c), b = 0.12 * h * up;   // (the cover, hinged down the left)
        g.fillStyle = 'rgba(30, 20, 8, ' + 0.35 * k + ')'; g.fillRect(edge, 0, w - edge, h);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(edge, -b); g.lineTo(edge, h + b); g.lineTo(0, h); g.closePath();
        const card = g.createLinearGradient(0, 0, edge, 0); card.addColorStop(0, '#b39766'); card.addColorStop(0.03, '#cdb484'); card.addColorStop(1, '#d6bf92');
        g.fillStyle = card; g.fill(); g.fillStyle = 'rgba(40, 24, 4, ' + 0.3 * up + ')'; g.fill();
        g.save(); g.scale(c, 1);
        g.strokeStyle = 'rgba(90, 64, 24, .35)'; g.lineWidth = 1; g.beginPath(); for (const x of [26, 32]) { g.moveTo(x * s, 0); g.lineTo(x * s, h); } g.stroke();   // (creased where it folds)
        // the label, gummed on a little crooked
        const rows = ['CASE FILE: ' + R.title.slice(0, 30), 'AREA:      ' + R.map, 'DURATION:  ' + R.long, '', ...table(R, 12, 10)], lw = 610 * s, lh = 330 * s;
        g.save(); g.translate(w * 0.5, h * 0.44); g.rotate(-0.012);
        g.fillStyle = 'rgba(60, 40, 10, .28)'; g.fillRect(-lw / 2 + 3, -lh / 2 + 4, lw, lh); g.fillStyle = '#ece5d2'; g.fillRect(-lw / 2, -lh / 2, lw, lh);
        g.strokeStyle = rgba(L.side.red, 0.6); g.lineWidth = 1.5; g.strokeRect(-lw / 2 + 8, -lh / 2 + 8, lw - 16, lh - 16);
        let n = Math.floor(Math.max(0, t - 1.3) * 95);
        rows.forEach((r, i) => { if (n > 0) text(g, r.slice(0, n), -lw / 2 + 32 * s, -lh / 2 + (44 + i * 31) * s, { font: f(19 * s), col: L.ui.hi, a: 0.9 }); n -= r.length + 3; });
        g.restore();
        const m = seg(t, 4.7, 4.88);
        if (m > 0) {
          const big = 1 + 1.1 * (1 - m * m), col = L.side.red, a = 0.8 * m;
          g.save(); g.translate(w * 0.5 + 170 * s + (m >= 1 && t < 4.96 ? 3 : 0), h * 0.44 + 232 * s); g.rotate(-0.16); g.scale(big * s, big * s); g.globalAlpha = a;
          g.strokeStyle = col; g.lineWidth = 5; g.strokeRect(-190, -42, 380, 84); g.lineWidth = 1.5; g.strokeRect(-183, -35, 366, 70);
          text(g, 'CASE CLOSED', 0, -5, { font: f(46), col, align: 'center', a, space: 2 }); text(g, 'RETURN TO REGISTRY', 0, 23, { font: f(12), col, align: 'center', a, space: 3 }); g.restore();
        }
        g.restore();
      },
    },
  }),
});
