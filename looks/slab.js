/* SLAB: a glowing relief, after Ace Combat 8. Open shapes round hot cores. */
'use strict';
Looks.add('slab', {
  name: 'SLAB', era: 'TILTED RELIEF THEATRE // EMBER', wait: 'CASTING THE RELIEF', pitch: 48, bearing: -8,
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
  fx: { scan: 0, grain: 0.08, vignette: 0.65, bloom: 0.8 }, glow: 10, air: 'vee', heli: 'halo', ship: 'open', label: '600 13px Rajdhani, sans-serif',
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
  heli: ({ disc }) => {
    // SLAB: its vee, narrower, round the same hot core, between the two sides of a rotor's sweep
    const side = (n) => Array.from({ length: 9 }, (_, i) => { const a = 0.75 + i / 8 * 1.6; return [n * 8 * Math.sin(a), -8 * Math.cos(a)]; });
    return { halo: [{ line: [[-3.4, 7], [0, -9], [3.4, 7]], width: 2 }, { line: side(1), width: 1.6 }, { line: side(-1), width: 1.6 }, { fill: disc(0, 1.6, 1.9), hot: true }] };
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
    // called out: a line drawn from it to a word (or only the start of one, where many go at once)
    callout(p, go, f, seed, likely, { many }) {
      const a = Math.min(1, go * 2), b = Math.max(0, go * 2 - 1);
      p.moveTo(-17, -17); p.lineTo(-17 - 25 * a, -17 - 25 * a); if (b && !many) p.lineTo(-42 - 44 * b, -42);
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
  ending: ({ O, clamp, seg, out, rgba, W, H, line, label, facts, ENDED }) => {
    // the map itself, all of it, as the block of ground it's been all along, cut from the table and
    // seen from the south at the look's own turn: drawn once for a map and a size
    const PITCH = 54 * Math.PI / 180, TURN = -8 * Math.PI / 180, FAR = 3.2, THICK = 0.1, TALL = 3.6;   // (tall: how much its heights are drawn up)
    const at = (x, y, z) => { const u = x * Math.cos(TURN) - y * Math.sin(TURN), v = x * Math.sin(TURN) + y * Math.cos(TURN), k = FAR / (FAR + v * Math.sin(PITCH) - z * Math.cos(PITCH)); return [u * k, -(v * Math.cos(PITCH) + z * Math.sin(PITCH)) * k]; };
    let kept = null;
    function block(wide, dpr, look) {
      const R = O.app.relief(), m = O.app.terrain(), of = [wide, dpr].join();
      if (kept && kept.R === R && kept.m === m && kept.of === of) return kept;
      const size = (m && m.size) || [80000, 80000], most = Math.max(...size), hx = size[0] / most / 2, hy = size[1] / most / 2, c = document.createElement('canvas'), q = c.getContext('2d');
      const all = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-THICK, 0.09].map((z) => at(a * hx, b * hy, z)))), x0 = Math.min(...all.map((p) => p[0])), y0 = Math.min(...all.map((p) => p[1])), x1 = Math.max(...all.map((p) => p[0])), y1 = Math.max(...all.map((p) => p[1]));
      const k = wide / (x1 - x0), tall = (y1 - y0) * k, pt = (x, y, z) => { const p = at(x, y, z); return [(p[0] - x0) * k, (p[1] - y0) * k]; };
      c.width = Math.ceil(wide * dpr); c.height = Math.ceil(tall * dpr); q.setTransform(dpr, 0, 0, dpr, 0, 0); q.lineJoin = 'round';
      const poly = (fill, ps) => { q.fillStyle = fill; q.beginPath(); for (const p of ps) q.lineTo(p[0], p[1]); q.closePath(); q.fill(); }, path = (ps, col, w) => { q.strokeStyle = col; q.lineWidth = w; q.beginPath(); for (const p of ps) q.lineTo(p[0], p[1]); q.stroke(); };
      // heights at a grid over it, north row first
      const N = 140, z = new Float32Array((N + 1) * (N + 1)), X = (i) => (i / N * 2 - 1) * hx, Y = (j) => (1 - j / N * 2) * hy;
      if (R) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const r = Math.round(j / N * (R.h - 1)), l = Math.round(i / N * (R.w - 1)), e = Math.max(1, Math.round(R.w / N * 0.6)); let sum = 0, of = 0;   // (evened out over what's round it, or slopes come out in stripes)
        for (let a = -e; a <= e; a += Math.max(1, e >> 1)) for (let b = -e; b <= e; b += Math.max(1, e >> 1)) { const y = r + a, x = l + b; if (y >= 0 && x >= 0 && y < R.h && x < R.w) { sum += R.heights[y * R.w + x]; of++; } }
        z[j * (N + 1) + i] = Math.max(0, sum / of);
      }
      const Z = (i, j) => z[j * (N + 1) + i], up = (v) => v / most * TALL, high = Math.max(1, ...z);
      // its cut sides, in layers, and then the ground, the far rows first
      const side = (from, to, fill) => {
        poly(fill, [...from.map((p) => pt(p[0], p[1], p[2])), pt(to[0][0], to[0][1], -THICK), pt(to[1][0], to[1][1], -THICK)]);
        for (const f of [0.25, 0.5, 0.75]) path([pt(to[1][0], to[1][1], -THICK * f), pt(to[0][0], to[0][1], -THICK * f)], 'rgba(180, 196, 208, .1)', 1);
      };
      const rim = (f) => Array.from({ length: N + 1 }, (_, n) => f(n));
      side(rim((n) => [-hx, Y(n), up(Z(0, n))]), [[-hx, -hy], [-hx, hy]], '#0c0f12'); side(rim((n) => [hx, Y(n), up(Z(N, n))]), [[hx, -hy], [hx, hy]], '#0c0f12');
      const ps = new Array((N + 1) * (N + 1)); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) ps[j * (N + 1) + i] = pt(X(i), Y(j), up(Z(i, j)));
      const step = high > 1200 ? 250 : 100, lines = new Path2D(), coast = new Path2D();
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const n = j * (N + 1) + i, e = [n, n + 1, n + N + 2, n + N + 1], h = e.map((v) => z[v]), mid = (h[0] + h[1] + h[2] + h[3]) / 4;
        const i0 = Math.max(0, i - 1), i1 = Math.min(N, i + 2), j0 = Math.max(0, j - 1), j1 = Math.min(N, j + 2), lit = clamp(0.5 + ((Z(i1, j) + Z(i1, j1) - Z(i0, j) - Z(i0, j1)) * 0.5 + (Z(i, j1) + Z(i1, j1) - Z(i, j0) - Z(i1, j0)) * 0.35) / (high * 0.9)), g0 = mid > 0 ? 30 + 70 * mid / high + 96 * (lit - 0.5) : 9;   // (lit from the north-west)
        const s0 = Math.max(8, Math.min(190, g0)); poly('rgb(' + [s0, s0 * 1.04 + 1, s0 * 1.1 + 3].map(Math.round).join() + ')', [ps[e[0]], ps[e[1]], [ps[e[2]][0], ps[e[2]][1] + 0.7], [ps[e[3]][0], ps[e[3]][1] + 0.7]]);
        const low = Math.min(...h), top = Math.max(...h); if (top <= 0) continue;
        for (let L = Math.floor(low / step) * step; L < top; L += step) {
          const v = L || 1; if (v <= low) continue;
          const on = []; for (let a = 0; a < 4; a++) { const b = (a + 1) % 4; if ((h[a] < v) !== (h[b] < v)) { const f = (v - h[a]) / (h[b] - h[a]), p = ps[e[a]], r = ps[e[b]]; on.push([p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f]); } }
          for (let a = 0; a + 1 < on.length; a += 2) { const to = L ? lines : coast; to.moveTo(on[a][0], on[a][1]); to.lineTo(on[a + 1][0], on[a + 1][1]); }
        }
      }
      q.strokeStyle = 'rgba(164, 173, 182, .3)'; q.lineWidth = 0.7; q.stroke(lines); q.strokeStyle = rgba(look.terrain.coast, 0.75); q.lineWidth = 1; q.stroke(coast);
      side(rim((n) => [X(n), -hy, up(Z(n, N))]), [[hx, -hy], [-hx, -hy]], '#15191d');
      const edge = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy], [-hx, -hy]].map(([x, y]) => pt(x, y, 0)); for (const [b, w] of [[0.08, 9], [0.2, 4], [0.9, 1.3]]) path(edge, rgba(look.frame, b), w);   // (the frame it's in)
      // its front: along the top edge from f = 0 to 1, and down
      const front = (f, d) => pt(-hx + 2 * hx * f, -hy, -THICK * d);
      // a place on it, on its ground
      const spot = (lon, lat) => { const x = lon * Wire.DEG / most, y = lat * Wire.DEG / most, i = Math.round((x / hx + 1) / 2 * N), j = Math.round((1 - y / hy) / 2 * N), on = i >= 0 && j >= 0 && i <= N && j <= N; return [...pt(x, y, on ? up(Z(i, j)) : 0), on]; };
      return (kept = { R, m, of, c, wide, tall, front, spot });
    }
    // the plan on it, small: what's marked out, the way each unit goes and where it ends, crossed out if it's
    // destroyed. Drawn once for a plan too, so it costs no more for having hundreds of units
    let laid = null;
    function lay(B, all, dpr, s, ui) {
      if (laid && laid.B === B && laid.all === all) return laid.c;
      const c = document.createElement('canvas'), q = c.getContext('2d'), u = Math.max(0.8, s), boxes = [], names = []; c.width = Math.ceil(B.wide * dpr); c.height = Math.ceil(B.tall * dpr); q.setTransform(dpr, 0, 0, dpr, 0, 0); q.lineJoin = q.lineCap = 'round';
      const way = (pts) => { q.beginPath(); for (const p of pts) { const z = B.spot(p[0], p[1]); q.lineTo(z[0], z[1]); } };
      // (a long side's cut up, to lie on the ground it goes over)
      const cut = (pts) => pts.flatMap((p, i) => (i ? Array.from({ length: 12 }, (_, k) => [pts[i - 1][0] + (p[0] - pts[i - 1][0]) * (k + 1) / 12, pts[i - 1][1] + (p[1] - pts[i - 1][1]) * (k + 1) / 12]) : [p]));
      const head_ = (a, b, col, r) => { const d = Math.atan2(b[1] - a[1], b[0] - a[0]); q.fillStyle = col; q.beginPath(); for (const [k, f] of [[1, 0], [-0.7, 0.75], [-0.7, -0.75]]) q.lineTo(b[0] + r * (k * Math.cos(d) - f * Math.sin(d)), b[1] + r * (k * Math.sin(d) + f * Math.cos(d))); q.closePath(); q.fill(); };
      for (const L of all.lines) {
        const col = L.col || ui.ui, zone = L.kind === 'zone';
        way(cut(zone ? L.pts.concat([L.pts[0]]) : L.pts)); if (zone) { q.closePath(); q.globalAlpha = 0.2; q.fillStyle = col; q.fill(); }
        q.globalAlpha = zone ? 0.9 : 0.75; q.strokeStyle = col; q.lineWidth = (L.kind === 'axis' ? 5 : 1.4) * u; q.stroke();
        if (L.kind === 'axis') { const z = L.pts.slice(-2).map((p) => B.spot(p[0], p[1])); head_(z[0], z[1], col, 11 * u); }
        if (zone && L.name) { const z = L.pts.map((p) => B.spot(p[0], p[1])); names.push([L.name.toUpperCase(), z.reduce((n, p) => n + p[0], 0) / z.length, z.reduce((n, p) => n + p[1], 0) / z.length, col, 12]); }
      }
      q.globalAlpha = 1; const called = new Set();
      for (const n of all.units) { q.strokeStyle = O.app.colour(n.o); q.globalAlpha = 0.85; q.lineWidth = 1.3 * u; for (const w of n.ways) { way(w.filter((_, i) => i % 4 === 0)); q.stroke(); } }
      q.globalAlpha = 1;
      for (const n of all.units) {
        const [x, y, on] = B.spot(n.at[0], n.at[1]), col = O.app.colour(n.o), r = 5 * u; if (!on) continue;
        q.fillStyle = col; q.strokeStyle = '#050607'; q.lineWidth = 1.2 * u; q.beginPath();
        if (n.cat === 'aircraft' || n.cat === 'heli') { q.moveTo(x, y - r * 1.3); q.lineTo(x + r, y + r * 0.9); q.lineTo(x - r, y + r * 0.9); } else if (n.cat === 'ship') { q.moveTo(x, y - r); q.lineTo(x + r * 1.5, y); q.lineTo(x, y + r); q.lineTo(x - r * 1.5, y); } else if (n.cat === 'nuke') q.arc(x, y, r * 1.6, 0, 7); else q.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
        q.closePath(); q.stroke(); q.fill(); boxes.push([x - r, y - r, x + r, y + r]);
        if (n.dead) { q.strokeStyle = ui.hi; q.lineWidth = 1.8 * u; q.beginPath(); for (const f of [1, -1]) { q.moveTo(x - 7 * u, y - 7 * f * u); q.lineTo(x + 7 * u, y + 7 * f * u); } q.stroke(); }
        const k = n.name && n.o.side + n.name; if (k && !called.has(k)) { called.add(k); names.push([n.name.toUpperCase(), x, y - 16 * u, col, 13]); }
      }
      // names where there's room for them
      for (const [v, x, y, col, px] of names.slice(0, 40)) {
        q.font = '700 ' + px * u + 'px ' + ui.head; const w = q.measureText(v).width / 2 + 3, b = [x - w, y - 8 * u, x + w, y + 8 * u]; if (b[0] < 0 || b[2] > B.wide || boxes.some((o) => o[0] < b[2] && b[0] < o[2] && o[1] < b[3] && b[1] < o[3])) continue;
        boxes.push(b); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineWidth = 3.5 * u; q.strokeStyle = 'rgba(5, 6, 7, .85)'; q.strokeText(v, x, y); q.fillStyle = col; q.fillText(v, x, y);
      }
      laid = { B, all, c }; return c;
    }
    return {
      // SLAB: the ground the whole briefing was about, its phases along the cut face, lit as a line runs by them
      slab(g, t, P) {
        const w = W(), h = H(), { s, ui, look } = P, a = P.a * seg(t, 0, 0.6), n = P.phases.length, hot = '#ff8a3c';
        g.fillStyle = rgba(ui.bg, 0.97 * a); g.fillRect(0, 0, w, h);
        const y = h * 0.13; line(g, ENDED, w / 2, y, { px: 66 * s, w: 700, face: ui.head, col: ui.hi, align: 'center', a: a * seg(t, 0.2, 0.7), space: 7 * s, room: w * 0.88 }); line(g, P.title, w / 2, y + 48 * s, { px: 21 * s, face: ui.head, col: ui.ui, align: 'center', a: a * seg(t, 0.5, 1), space: 4 * s, room: w * 0.8 });
        const top = y + 66 * s, beside = h - Math.max(64, 50 * s) - top, room = (w - Math.min(w * 0.9, beside * 1.45)) / 2 > 180 * s ? beside : Math.min(beside, h - top - (40 + 54 * Math.ceil((P.facts || []).length / 2)) * s), dpr = g.getTransform().a || 1, B = block(Math.round(Math.min(w * 0.9, room * 1.45)), dpr, look), k = out(seg(t, 0.2, 1.5)), x = (w - B.wide) / 2, z = top + (room - B.tall) / 2 + 46 * s * (1 - k), on = (f, d) => { const p = B.front(f, d); return [x + p[0], z + p[1]]; };
        const [bx, by] = on(0.5, 1), glow = g.createRadialGradient(0, 0, 0, 0, 0, B.wide * 0.55); glow.addColorStop(0, rgba('#ff7a3c', 0.2 * a * k)); glow.addColorStop(1, rgba('#ff7a3c', 0));
        g.save(); g.translate(bx, by); g.scale(1, 0.13); g.fillStyle = glow; g.fillRect(-B.wide * 0.6, -B.wide * 0.6, B.wide * 1.2, B.wide * 1.2); g.restore();
        g.save(); g.globalAlpha = a * k; g.drawImage(B.c, x, z, B.wide, B.tall); g.restore();
        // the line, along the front's top edge
        // what it came to, either side of it; or under it, where there's no room
        const half = Math.ceil((P.facts || []).length / 2), o = { cols: 1, high: 68 * s, px: 22 * s, face: ui.head, key: hot, col: ui.hi, a: (i) => a * seg(t, 1.6 + i * 0.2, 2 + i * 0.2) }, free = x - 50 * s;
        if (free > 130 * s) { const fw = Math.min(free, 250 * s); facts(g, { facts: P.facts.slice(0, half) }, 28 * s, top + 40 * s, Object.assign({}, o, { w: fw, align: 'left' })); facts(g, { facts: P.facts.slice(half) }, w - 28 * s - fw, top + 40 * s, Object.assign({}, o, { w: fw, align: 'right' })); }
        else facts(g, P, w * 0.06, z + B.tall + 40 * s, Object.assign({}, o, { w: w * 0.88, cols: 2, high: 54 * s }));
        const run = seg(t, 1.3, 3.3), e = run * run * (3 - 2 * run), p0 = on(0, 0), p1 = on(e, 0); if (e <= 0) return;
        if (P.whole) { g.save(); g.globalAlpha = a; g.beginPath(); g.rect(x, z - 20, e < 1 ? p1[0] - x : B.wide, B.tall + 40); g.clip(); g.drawImage(lay(B, P.whole, dpr, s, ui), x, z, B.wide, B.tall); g.restore(); }   // (the plan, as the line goes by)
        const rule = g.createLinearGradient(p0[0], 0, Math.max(p1[0], p0[0] + 1), 0); rule.addColorStop(0, rgba(hot, 0.35 * a)); rule.addColorStop(1, rgba(hot, a)); g.strokeStyle = rule; g.lineWidth = 2.4 * s; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke();
        for (const [r, b] of [[13, 0.2], [6, 0.5], [2.6, 1]]) { g.fillStyle = rgba(r < 3 ? '#fff1d8' : hot, b * a); g.beginPath(); g.arc(p1[0], p1[1], r * s, 0, 7); g.fill(); }
        const c0 = on(0, 0), c1 = on(1, 0), tilt = (c1[1] - c0[1]) / (c1[0] - c0[0]), cell = (c1[0] - c0[0]) / Math.max(1, n);
        P.phases.forEach((p, i) => {
          const b = a * seg(e, (i + 0.25) / n, (i + 0.6) / n), u = on((i + 0.5) / n, 0), d = on((i + 0.5) / n, 1)[1] - u[1]; if (b <= 0) return;
          const px = Math.min(20 * s, d * 0.2);
          g.save(); g.transform(1, tilt, 0, 1, u[0], u[1]);   // (written on the face, along its slope)
          line(g, P.nos[i], 0, d * 0.21, { px: px * 1.05, w: 700, face: ui.head, col: hot, align: 'center', a: b, room: cell }); label(g, p, 0, d * 0.45, { px, face: ui.head, col: ui.hi, align: 'center', a: b, space: 1.5 * s, room: cell - 12 * s }); g.restore();
          if (i) { const q0 = on(i / n, 0.12), q1 = on(i / n, 0.88); g.strokeStyle = rgba(ui.ui, 0.3 * b); g.lineWidth = 1; g.beginPath(); g.moveTo(...q0); g.lineTo(...q1); g.stroke(); }
        });
      },
    };
  },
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
