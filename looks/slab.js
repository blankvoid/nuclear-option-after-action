/* SLAB: a glowing relief, after Ace Combat 8. Open shapes round hot cores. */
'use strict';
Looks.add('slab', {
  name: 'SLAB', era: 'TILTED RELIEF THEATRE // EMBER', pitch: 48, bearing: -8,
  hit: 'callout', mark: 'callouts', sky: 'strata',
  blast: { how: 'dome', hot: '#ff8a3c', core: '#fff1d8', edge: '#ffc48a' },
  selected: '#7dffb4',   // the unit you've picked: its icon, trail and label
  ribbon: 7,   // trails as ribbons across the wings, this many px from the track to a tip
  // after Ace Combat 8's briefings: charcoal relief, the enemy a hot orange-red, the
  // other side a cool blue, the map a slab in a glowing blue frame
  ui: { bg: '#050607', ui: '#b4c4d0', hi: '#f2f6fa', dim: '#5e6870', panel: 'rgba(8, 10, 12, .86)', font: 'Rajdhani, sans-serif', head: 'Rajdhani, sans-serif' },
  side: { blue: '#7cc8ff', red: '#ff5a2a', green: '#78f582', orange: '#ffb03c', violet: '#c48cff', neutral: '#e1e6ea' },
  // (an observer's replay keeps the factions' own colours, amber and violet, so it
  // doesn't look like a friend-or-foe one: those are the blue and the orange-red)
  fx: { scan: 0, grain: 0.08, vignette: 0.65, bloom: 0.8 }, glow: 10, air: 'vee', ship: 'open', label: '600 13px Rajdhani, sans-serif',
  grid: ['#9aa6b0', 0.16], frame: '#5fd0ff',
  terrain: {
    land: [[0, '#0e0f11'], [0.5, '#33363b'], [1, '#b0b4b8']], sea: ['#040506', '#0b0e12'],
    coast: '#d8ecff', glow: '#2a5a7a', texture: 'relief', amount: 0.6, contour: '#a4adb6',
  },
}, {
  air: {
    // after Ace Combat 8's, as the Briefing Theatre's SLAB has it: two wings meeting at the
    // nose, open at the back, with a dot inside (dot: its radius)
    vee: { lines: [[[-7, 7], [0, -9], [7, 7]]], dot: 2.2 },
  },
  ship: ({ outline, strip, fill, line, along, disc, between }) => ({
    // SLAB, with its open vee: a hull open at the stern round a hot core; a carrier has the
    // lights of its landing strip instead
    open: {
      body: (a, b, deck) => { const p = outline(a, b, deck); return deck ? [[-b * 0.6, a], [-b, a * 0.55], [-b, -a * 0.2], [-b * 0.45, -a * 0.6], [-b * 0.3, -a], [b * 0.5, -a], [b, -a * 0.6], [b, a]] : [p[3], p[4], p[0], p[1], p[2]]; },
      loose: true,
      draw(c, a, b, deck, body, { hot }) {
        c.lineCap = c.lineJoin = 'round';
        line(c, body, 1.8);
        c.fillStyle = hot;
        const s = strip(a, b), n = along(a, 7, 4);
        if (deck) for (let i = 0; i < n; i++) fill(c, disc(...between(s, i / (n - 1)), i ? 1 : 1.7));
        else fill(c, disc(0, a * 0.4, Math.min(2.1, b * 0.52)));
      },
    },
  }),
  vehicle: ({ fill, line, disc, arms, backed }) => ({
    // SLAB: open at the back, a hot core in it
    open(c, P, kind, { hot, pale }) {
      backed(c, P, pale); c.lineCap = c.lineJoin = 'round';
      P.body.forEach((b, i) => { const n = b.length, back = i === P.body.length - 1; line(c, back ? (n === 4 ? [b[3], b[0], b[1], b[2]] : [b[4], b[5], b[0], b[1], b[2], b[3]]) : b, 1.6, !back); });
      arms(c, P, 1.7);
      if (P.eye) { c.fillStyle = hot; fill(c, disc(...P.eye)); }
    },
  }),
  hit: {
    // called out: a line drawn from it to a word
    callout(p, go) {
      const a = Math.min(1, go * 2), b = Math.max(0, go * 2 - 1);
      p.moveTo(-17, -17); p.lineTo(-17 - 25 * a, -17 - 25 * a); if (b) p.lineTo(-42 - 44 * b, -42);
      return { width: 2, word: go > 0.75 ? 'HIT' : '', at: [-84, -52], from: 'left', size: 17 };
    },
  },
  blast: ({ TAU, fireball }) => ({
    // SLAB: a dome of light swelling off the relief, and the ember of its rim left behind
    dome(S) {
      const rim = S.ring(S.R);
      S.fill(rim, S.hot, 0.13 * S.left);
      if (S.going > 0) {
        const lift = (S.zb - S.zg), low = S.wave > lift ? Math.asin(Math.max(-1, -lift / S.wave)) : -Math.PI / 2, a = S.going;
        for (const f of [0, 0.2, 0.4, 0.6, 0.8]) { const u = Math.max(0, low) + (Math.PI / 2) * f, p = S.level(S.wave * Math.cos(u), S.zb + S.wave * Math.sin(u)); S.fill(p, S.hot, 0.05 * a); S.stroke(p, S.edge, (0.5 - f * 0.35) * a, 1); }
        for (let i = 0; i < 12; i++) {
          const az = i / 12 * TAU, l = [];
          for (let k = 0; k <= 14; k++) { const u = low + (Math.PI / 2 - low) * k / 14; l.push(S.abs(Math.cos(az) * S.wave * Math.cos(u), Math.sin(az) * S.wave * Math.cos(u), S.zb + S.wave * Math.sin(u))); }
          S.stroke(S.line(l), S.edge, 0.28 * a, 1);
        }
      }
      S.stroke(rim, S.hot, (S.moving ? 0.35 : 0.2) * S.left, 9); S.stroke(rim, S.moving ? S.core : S.hot, 0.95 * S.left, 2.2);
      fireball(S);
    },
  }),
  mark: ({ edge }) => ({
    // SLAB: an open ring, broken in three, and a line of writing on a rule with a hot end
    callouts: {
      num: 'col', words: 'hi', hang: true, chip: 'inset(0 0 0 0 round 50%)',
      corners(c, S) { edge(c, S, () => { for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + 0.35 + i * Math.PI * 2 / 3; c.moveTo(S.x + Math.cos(a) * S.d, S.y + Math.sin(a) * S.d); c.arc(S.x, S.y, S.d, a, a + 1.4); } }); },
      plate(c, S) {
        const { x, y, w, h, nw, big, col } = S, g = c.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, S.rgba(S.bg, 0.92)); g.addColorStop(0.75, S.rgba(S.bg, 0.8)); g.addColorStop(1, S.rgba(S.bg, 0.35));
        c.fillStyle = g; c.fillRect(x, y, w, h);
        c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + w, y + h); c.stroke();
        c.fillStyle = S.rgba(col, 0.28); c.fillRect(x, y, nw, h); c.fillStyle = col; c.fillRect(x, y, 3 * big, h);
      },
    },
  }),
  sky: {
    // SLAB: a model of a cloud in cut layers, as its ground is
    strata: {
      layers: 7, alpha: 0.75, flash: (ui) => ui.hi, glow: 2.5, bolt: false,   // (white: it's a relief in greys, and ember's its only colour. No bolt: its rings light, from the inside)
      slice(c, S) { S.round(c, 1, S.rgba(S.ui.ui, 0.05 + 0.05 * S.h), S.rgba(S.ui.ui, 0.34 + 0.36 * S.h), 1.3); },
      shadow(c, S) { S.round(c, 1, S.rgba(S.ui.bg, 0.55), S.rgba(S.ui.ui, 0.2), 1); },
    },
  },
  opening: ({ O, seg, out, rgba, W, H, veil, full, lines, text, units, head, frame }) => ({
    // the frame is drawn, then the contours from the ground up behind a rising plane
    slab: {
      time: 6.6, units: [4.1, 5.6], order: (u) => u.high, turn: { b: 16, p: -6, until: 4.6 },
      reveal: (p, x0, y0, x1, y1, k) => p.rect(x0, y1 - (y1 - y0) * k, x1 - x0, (y1 - y0) * k),   // from the ground up
      span: [0, 0.8],
      unit(g, u, q, age, col, b) {   // a line up from the ground, and a square closing on it
        const f = 1 - age / 0.8, k2 = out(seg(age, 0, 0.35));
        g.globalAlpha = f; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] + (q[0] - b[0]) * k2, b[1] + (q[1] - b[1]) * k2); g.stroke();
        g.lineWidth = 1.4; const r = 34 - 22 * k2; g.save(); g.translate(q[0], q[1]); g.rotate(Math.PI / 4); g.strokeRect(-r / 2, -r / 2, r, r); g.restore(); g.globalAlpha = 1;
      },
      ground(g, t) {
        const done = seg(t, 4.7, 5.4), k = seg(t, 1, 4.4), h = k * O.S.top * 1.02;
        veil(g, 1 - done);
        frame(g, seg(t, 0.1, 1.2), 1 - done);
        // each level as the plane comes to it: hot while it's drawn, then cooling to the ground's own
        const when = (l) => (l.kind === 3 ? 1 : 1 + 3.4 * l.level / (O.S.top * 1.02));
        lines(g, 1 - done, (l) => (l.kind === 3 ? seg(t, 1, 1.4) : seg(t, when(l) - 0.1, when(l) + 0.35 + 0.25 * l.rnd)), { cap: h, hot: '#ff7a3c', wide: 4, tips: 2 });
        full(g, done);
        if (k > 0 && k < 1) this.plane(g, h, t);
      },
      // the plane itself: a sheet of light over what's in view, at that height
      plane(g, h, t) {
        const P = O.app.P(), z = h * O.app.E(), n = 12, r = O.S.view * 1.5, p = new Path2D(), D = Wire.DEG;
        for (let i = -n; i <= n; i++) for (const flip of [0, 1]) {
          let on = false;
          for (let j = -n; j <= n; j++) { const a = i / n * r, b = j / n * r, q = P((O.S.cx + (flip ? a : b)) / D, (O.S.cz + (flip ? b : a)) / D, z); if (!q[2]) { on = false; continue; } if (on) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); on = true; }
        }
        g.strokeStyle = rgba(O.S.look.frame, 0.1 + 0.03 * Math.sin(t * 6)); g.lineWidth = Wire.hairline(g); g.stroke(p);
      },
      over(g, t) {
        // the height it has got to, on a scale at the side
        const a = seg(t, 0.8, 1.1) * (1 - seg(t, 4.5, 5)), k = seg(t, 1, 4.4), x = W() * 0.06, y0 = H() * 0.78, y1 = H() * 0.24, L = O.S.look;
        if (a > 0) {
          g.globalAlpha = a; g.strokeStyle = L.ui.dim; g.lineWidth = 1; g.beginPath();
          for (let i = 0; i <= 40; i++) { const y = y0 + (y1 - y0) * i / 40; g.moveTo(x, y); g.lineTo(x + (i % 10 ? 6 : 14), y); }
          g.stroke(); g.globalAlpha = 1;
          const y = y0 + (y1 - y0) * k;
          g.fillStyle = rgba(L.frame, 0.9 * a); g.fillRect(x - 6, y, 3, y0 - y); g.fillRect(x - 6, y - 1, 30, 2);
          text(g, String(Math.round(k * O.S.top)).padStart(4, '0'), x + 34, y, { font: head(30, 700), col: L.ui.hi, a, space: 2, glow: 8 });
          text(g, 'METRES', x + 104, y + 5, { font: head(12), col: L.ui.ui, a, space: 3 });
        }
        units(g, this, O.S.units, O.S.t);
      },
    },
  }),
  phase: ({ seg, out, rgba, W, words }) => ({
    // SLAB: no box, only the dark drawn in and a rule running out under the words, hot at its end
    slab(g, t, P) {
      const w = W(), { y, h, s, a, k, ui } = P, x = Math.max(24 * s, w * 0.5 - 520 * s), dark = g.createLinearGradient(0, y - h, 0, y + h), e = out(seg(t, 0.1, 1.1));
      for (const [p, b] of [[0, 0], [0.32, 0.86], [0.68, 0.86], [1, 0]]) dark.addColorStop(p, rgba(ui.bg, b * a * k));
      g.fillStyle = dark; g.fillRect(0, y - h, w, h * 2);
      const end = x + (w - 2 * x) * e, low = y + 64 * s, rule = g.createLinearGradient(x, 0, Math.max(end, x + 1), 0);
      rule.addColorStop(0, rgba(ui.ui, 0.25 * a)); rule.addColorStop(0.7, rgba(ui.ui, 0.7 * a)); rule.addColorStop(1, rgba('#ff8a3c', a));
      g.fillStyle = rule; g.fillRect(x, low, end - x, 2 * s);
      for (const [r, b] of [[13, 0.2], [6, 0.5], [2.6, 1]]) { g.fillStyle = rgba(r < 3 ? '#fff1d8' : '#ff8a3c', b * a); g.beginPath(); g.arc(end, low + s, r * s, 0, 7); g.fill(); }
      words(g, P, x + 16 * s * (1 - k), { align: 'left', space: 6, small: '#ff8a3c', room: w - 2 * x, a: k });
    },
  }),
  ending: ({ seg, out, rgba, W, H, line, label, ENDED }) => ({
    // SLAB: a block of ground for each phase, each stood up higher than the last, and a flag on the top one
    slab(g, t, P) {
      const w = W(), h = H(), { s, ui, look } = P, a = P.a * seg(t, 0, 0.6), names = P.phases.length ? P.phases : ['COMPLETE'], n = names.length, hot = look.selected || ui.hi;
      g.globalAlpha = a; g.fillStyle = rgba(ui.bg, 0.95); g.fillRect(0, 0, w, h); g.globalAlpha = 1;
      line(g, ENDED, w / 2, h * 0.16, { px: 66 * s, w: 700, face: ui.head, col: ui.hi, align: 'center', a: a * seg(t, 0.2, 0.7), space: 7 * s, room: w * 0.88 }); line(g, P.title, w / 2, h * 0.16 + 50 * s, { px: 21 * s, face: ui.head, col: ui.ui, align: 'center', a: a * seg(t, 0.5, 1), space: 4 * s, room: w * 0.8 });
      const step = Math.min(w * 0.92 / n, 210 * s), r = Math.min(step * 0.44, 84 * s), e = r * 0.43, y = h * 0.76 - e, most = h * 0.3, poly = (c, ...q) => { g.fillStyle = c; g.beginPath(); for (const [u, v] of q) g.lineTo(u, v); g.closePath(); g.fill(); };
      g.globalAlpha = a; names.forEach((p, i) => {
        const x = w / 2 + (i - (n - 1) / 2) * step, k = out(seg(t, 0.5 + i * 0.2, 1.7 + i * 0.2)), z = y - (10 * s + most * (i + 1) / n * k), top = i === n - 1;
        const heat = g.createRadialGradient(x, y + e, 0, x, y + e, r * 1.5); heat.addColorStop(0, rgba('#ff7a3c', 0.28 * k)); heat.addColorStop(1, rgba('#ff7a3c', 0)); g.save(); g.translate(0, (y + e) * 0.6); g.scale(1, 0.4); g.fillStyle = heat; g.fillRect(x - r * 2, y + e - r * 2, r * 4, r * 4); g.restore();
        poly('#14181b', [x - r, z], [x, z + e], [x, y + e], [x - r, y]); poly('#22282c', [x + r, z], [x, z + e], [x, y + e], [x + r, y]);
        g.strokeStyle = rgba('#b4c4d0', 0.13); g.lineWidth = 1; g.beginPath(); for (let c = y - 14 * s; c > z + 3; c -= 14 * s) { g.moveTo(x - r, c); g.lineTo(x, c + e); g.lineTo(x + r, c); } g.stroke();   // (its contours)
        poly(top ? rgba(hot, 0.3) : '#2e363b', [x - r, z], [x, z - e], [x + r, z], [x, z + e]); g.strokeStyle = top ? hot : ui.ui; g.lineWidth = 1.5; g.beginPath(); for (const q of [[x - r, z], [x, z - e], [x + r, z], [x, z + e], [x - r, z]]) g.lineTo(...q); g.stroke();
        if (top) { const f = out(seg(t, 1.6 + i * 0.2, 2.1 + i * 0.2)), m = 70 * s * f; if (f > 0) { g.strokeStyle = ui.hi; g.lineWidth = 2.2 * s; g.beginPath(); g.moveTo(x, z); g.lineTo(x, z - m); g.stroke(); poly(hot, [x, z - m], [x + 44 * s * f, z - m + 12 * s], [x, z - m + 25 * s * f]); } }
        else line(g, String(i + 1), x, z, { px: r * 0.6, w: 700, face: ui.head, col: ui.hi, align: 'center', a: a * k, room: r });
        label(g, p + (P.more && top ? ' +' + P.more : ''), x, y + e + 26 * s, { px: 18 * s, face: ui.head, col: top ? ui.hi : ui.ui, align: 'center', a: a * k, space: 2 * s, room: step - 10 * s });
      });
    },
  }),
  closing: ({ O, seg, out, over_, rgba, W, H, text, head, size, losses }) => ({
    // each side's losses, stood up out of the ground as a block of it: the higher, the more
    slab: {
      time: 8, still: 7, wait: [4, 7.1],
      over(g, t) {
        const w = W(), h = H(), R = O.S.info.result, L = O.S.look, s = size(), a = seg(t, 0, 0.7) * (1 - seg(t, 7.1, 7.9)), n = R.sides.length, most = Math.max(1, ...R.sides.map((d) => d.all)), y = h * 0.7, step = Math.min(w / (n + 0.4), 360 * s);
        g.globalAlpha = a; g.fillStyle = rgba(L.ui.bg, 0.93); g.fillRect(0, 0, w, h);
        text(g, R.title, w / 2, h * 0.14, { font: head(34 * s, 700), col: L.ui.hi, align: 'center', space: 3, a }); text(g, 'LOSSES IN ' + R.long, w / 2, h * 0.14 + 30 * s, { font: head(15 * s), col: L.ui.ui, align: 'center', space: 4, a });
        const poly = (c, ...q) => { g.fillStyle = c; g.beginPath(); for (const [x, z] of q) g.lineTo(x, z); g.closePath(); g.fill(); };
        R.sides.forEach((d, i) => {
          const x = w / 2 + (i - (n - 1) / 2) * step, k = out(seg(t, 0.8 + i * 0.3, 3 + i * 0.3)), tall = 8 * s + d.all / most * h * 0.32 * k, r = 92 * s, e = 40 * s, z = y - tall;
          const heat = g.createRadialGradient(x, y + e, 0, x, y + e, r * 1.7); heat.addColorStop(0, rgba('#ff7a3c', 0.3 * k)); heat.addColorStop(1, rgba('#ff7a3c', 0)); g.fillStyle = heat; g.save(); g.translate(0, (y + e) * 0.6); g.scale(1, 0.4); g.fillRect(x - r * 2, y + e - r * 2, r * 4, r * 4); g.restore();
          poly('#14181b', [x - r, z], [x, z + e], [x, y + e], [x - r, y]); poly('#22282c', [x + r, z], [x, z + e], [x, y + e], [x + r, y]);
          g.strokeStyle = rgba('#b4c4d0', 0.13); g.lineWidth = 1; g.beginPath(); for (let c = y - 14 * s; c > z + 3; c -= 14 * s) { g.moveTo(x - r, c); g.lineTo(x, c + e); g.lineTo(x + r, c); } g.stroke();   // (its contours)
          poly(rgba(d.col, 0.24), [x - r, z], [x, z - e], [x + r, z], [x, z + e]);
          g.strokeStyle = d.col; g.lineWidth = 1.6; g.beginPath(); for (const q of [[x - r, z], [x, z - e], [x + r, z], [x, z + e], [x - r, z]]) g.lineTo(...q); g.stroke();
          text(g, String(Math.round(d.all * k)), x, z, { font: head(38 * s, 700), col: L.ui.hi, align: 'center', a });
          text(g, d.name, x, y + e + 34 * s, { font: head(24 * s, 700), col: d.col, align: 'center', space: 3, a }); text(g, losses(d), x, y + e + 60 * s, { font: head(15 * s), col: L.ui.ui, align: 'center', space: 1, a: a * seg(t, 2.6, 3.2) });
        });
      },
    },
  }),
});
