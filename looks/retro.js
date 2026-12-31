/* RETRO: a CRT chart terminal, after Ace Combat 04 and 5. Everything's in blocks and lines, as
 * an old machine would draw it. */
'use strict';
Looks.add('retro', {
  name: 'RETRO', era: 'CRT CHART TERMINAL // FLAT', wait: 'LOADING FROM TAPE', pitch: 0, bearing: 0, flat: true,
  hit: 'flag', mark: 'blocks', sky: 'dither',
  blast: { how: 'blocks', hot: '#ffe25a', core: '#fff8b0', edge: '#ffd94a' },
  // after Ace Combat 04 and 5: a saturated blue chart under a crosshair, the units in
  // strong colours with a navy edge so they stand off the blue, the ground behind them
  chart: true, edge: true, groundDim: 0.72,
  selected: '#fff04a',   // the unit you've picked: its icon, trail and label
  ui: { bg: '#04157a', ui: '#9cc8ff', hi: '#e8f2ff', dim: '#6a8fd0', panel: 'rgba(4, 18, 90, .82)', font: '"Share Tech Mono", monospace', head: '"Share Tech Mono", monospace' },
  side: { blue: '#ffffff', red: '#ff6ad2', green: '#7dffa0', orange: '#ffd94a', violet: '#c9a2ff', neutral: '#d2e6ff' },
  // AI units: dimmer by hand, as fading toward the navy would sink them into the blue ground
  ai: { blue: '#c8d8f0', red: '#d070b8', green: '#78d090', orange: '#d8b850', violet: '#a890e0', neutral: '#a8bce0' },
  fx: { scan: 0.35, grain: 0.12, vignette: 0.55 }, glow: 6, air: 'arrow', heli: 'pixels', ship: 'pegs', label: '600 12px Rajdhani, sans-serif',
  grid: ['#a0c8ff', 0.16],
  terrain: {
    land: [[0, '#1838b8'], [0.6, '#2e5ad8'], [1, '#a8c8ff']], sea: ['#04137a', '#0a2ca8'],
    coast: '#c8e0ff', glow: '#3a6cf0', texture: null, contour: '#7aa4ff',
  },
}, {
  air: {
    arrow: { lines: [[[0, 8], [0, -8]], [[-5, -2], [0, -8], [5, -2]]] },
  },
  heli: ({ box }) => ({
    // RETRO: in blocks, its blades in steps
    pixels: [{ fill: box(0, -1.5, 4.6, 7.6) }, { fill: box(0, 5.5, 1.8, 7) }, { fill: box(0, 8.4, 5.4, 1.8) }, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => [{ fill: box(x * 4, -1.5 + y * 4, 2.4, 2.4) }, { fill: box(x * 6.4, -1.5 + y * 6.4, 2.4, 2.4) }]), { fill: box(0, -1.5, 1.9, 1.9), pale: true }],
  }),
  ship: ({ fill, cut, box, bowOf }) => {
    // An outline in steps, as an old screen has it: rows of blocks, each as wide as the shape there
    function stepped(a, b, deck) {
      const rows = Math.max(5, Math.round(a / 1.5)), h = 2 * a / rows, right = [], left = [];
      for (let i = 0; i < rows; i++) {
        const y = -a + i * h, w = deck ? (i ? 1 : 0.6) : Math.min(1, Math.ceil(3 * (i + 0.5) * h / bowOf(a, b)) / 3);
        right.push([b * w, y], [b * w, y + h]); left.unshift([-b * w, y + h], [-b * w, y]);
      }
      return right.concat(left);
    }
    return {
      // RETRO, the board game's pieces, in blocks: a peg hole for each hit it takes to sink one,
      // two for a boat to five for a carrier
      pegs: {
        body: stepped,
        draw(c, a, b, deck, body, { pale }) {
          const n = a < 7 ? 2 : a < 12 ? 3 : a < 16 ? 4 : 5, d = Math.min(2.4, b * 0.75), from = n > 2 ? -0.5 : -0.05;
          fill(c, body); cut(c, pale, 1, Array.from({ length: n }, (_, i) => box(0, a * (from + (0.75 - from) * i / (n - 1)), d, d)));
        },
      },
    };
  },
  vehicle: ({ cut, box }) => {
    // RETRO's, a sprite each as an old game would have them, a block 1.7 px across
    const SPRITES = {
      armour: ['...#...', '...#...', '...#...', '.#####.', '#######', '##...##', '##...##', '#######', '#######', '##...##'],
      defence: ['#.....#', '##...##', '.#...#.', '.##.##.', '..###..', '#######', '##.#.##', '#######', '##...##'],
      artillery: ['...#...', '#..#..#', '#..#..#', '#..#..#', '#######', '#######', '#.#.#.#', '#######', '##...##'],
      support: ['.#####.', '.#...#.', '.#####.', '...#...', '#######', '#.....#', '#.###.#', '#.....#', '#######'],
      plain: ['...#...', '...#...', '#######', '#.....#', '#.....#', '#.....#', '#######'],
    };
    return {
      // RETRO: a sprite
      pegs(c, P, kind, { pale }) {
        const rows = SPRITES[kind], u = 1.7, x0 = -rows[0].length * u / 2, y0 = -rows.length * u / 2;
        cut(c, pale, 0.8, [box(0, 0, 7 * u, rows.length * u)]);
        c.beginPath(); rows.forEach((row, j) => { for (const m of row.matchAll(/#+/g)) c.rect(x0 + m.index * u, y0 + j * u, m[0].length * u, u); }); c.fill();
      },
    };
  },
  hit: {
    // a flag over it, blinking for the first second as an old screen would
    flag(p, go, f, seed, likely) {
      const w = likely ? 27 : 23, solid = new Path2D();
      for (const q of [p, solid]) { q.moveTo(-w, -58); q.lineTo(w, -58); q.lineTo(w, -34); q.lineTo(6, -34); q.lineTo(0, -22); q.lineTo(-6, -34); q.lineTo(-w, -34); q.closePath(); }
      return { width: 2, solid, word: 'HIT', at: [0, -45], from: 'center', size: 17, on: true, strong: f < 0.34 && Math.floor(f * 18) % 2 ? 0.25 : 1 };
    },
  },
  blast: ({ rgba }) => ({
    // RETRO: filled in block by block, as an old machine would draw a circle
    blocks(S) {
      const N = 14, s = S.reach / N, front = new Path2D(), rest = new Path2D(), blink = S.age < 1.2 && Math.floor(S.age * 8) % 2;
      const j = Math.floor(S.R / s);   // the wave goes out a block at a time
      for (let x = -N; x <= N; x++) for (let y = -N; y <= N; y++) {
        const d = Math.round(Math.hypot(x, y));
        if (d > j) continue;
        const edge = d === j;
        if (!edge && (S.moving && j - d < 3 ? false : (x + y) & 1)) continue;   // (chequered behind it)
        const pts = [[-0.44, -0.44], [0.44, -0.44], [0.44, 0.44], [-0.44, 0.44]].map(([a, b]) => S.at((x + a) * s, (y + b) * s));
        if (pts.some((p) => !p[2])) continue;
        (edge ? front : rest).addPath(S.line([...pts, pts[0]]));
      }
      S.fill(rest, S.hot, (S.moving ? 0.42 : 0.24) * S.left); S.fill(front, blink ? S.hot : S.core, (S.moving ? 0.9 : 0.55) * S.left);
      if (S.age < S.b.took) {   // its fire: a square of light, in steps
        const r = Math.max(6 * S.big, Math.round(S.b.r0 * 2 * S.pxm / 4) * 4), [x, y] = S.c;
        S.g.fillStyle = rgba(S.core, 1); S.g.fillRect(x - r, y - r / 2, r * 2, r); S.g.fillRect(x - r / 2, y - r, r, r * 2);
      }
    },
  }),
  mark: () => ({
    // RETRO: in blocks, and a plate with a hard shadow, as a menu had
    blocks: {
      corners(c, S) {
        const p = 3 * S.big, n = 4, sq = (i, j, o) => c.fillRect(Math.round(S.x + i * p - p / 2) - o, Math.round(S.y + j * p - p / 2) - o, p + o * 2, p + o * 2), a = c.globalAlpha;
        const at = []; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) at.push([u * n, v * n], [u * (n - 1), v * n], [u * n, v * (n - 1)], [u * (n - 2), v * n], [u * n, v * (n - 2)]);
        c.fillStyle = S.bg; c.globalAlpha = a * 0.8; for (const [i, j] of at) sq(i, j, 1.5 * S.big); c.globalAlpha = a; c.fillStyle = S.col; for (const [i, j] of at) sq(i, j, 0);
      },
      plate(c, S) {
        const { x, y, w, h, nw, big, bg, col } = S, b = 2 * big;
        c.fillStyle = 'rgba(0, 0, 0, .55)'; c.fillRect(x + 3 * big, y + 3 * big, w, h);
        c.fillStyle = col; c.fillRect(x, y, w, h); c.fillStyle = bg; if (w > nw) c.fillRect(x + nw, y + b, w - nw - b, h - b * 2);
      },
    },
  }),
  sky: {
    // RETRO: a terminal can only light whole cells of its screen: the edge goes in steps, lit,
    // and inside it's dithered. The cells are the map's, so they don't crawl as it moves
    dither: Object.assign((c, S) => {
      const q = (S.sample ? 2 : 4) * S.px, from = S.at.map((v) => Math.floor(-v / q)), nw = Math.ceil(S.w / q) + 1, nh = Math.ceil(S.h / q) + 1, x0 = S.at[0] + from[0] * q, y0 = S.at[1] + from[1] * q;
      const cv = S.canvas(nw, nh), g = cv.getContext('2d', { willReadFrequently: true });
      g.setTransform(1 / q, 0, 0, 1 / q, -x0 / q, -y0 / q); g.fill(S.path, 'evenodd');
      const px = g.getImageData(0, 0, nw, nh), d = px.data, on = new Uint8Array(nw * nh), col = parseInt(S.ui.hi.slice(1), 16);
      for (let i = 0; i < on.length; i++) on[i] = d[i * 4 + 3] > 127 ? 1 : 0;
      for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
        const k = j * nw + i, edge = on[k] && ((i > 0 && !on[k - 1]) || (i < nw - 1 && !on[k + 1]) || (j > 0 && !on[k - nw]) || (j < nh - 1 && !on[k + nw]));
        d[k * 4] = col >> 16; d[k * 4 + 1] = col >> 8 & 255; d[k * 4 + 2] = col & 255;
        d[k * 4 + 3] = !on[k] ? 0 : edge ? 215 : (i + from[0] + j + from[1]) & 1 ? 0 : 92;
      }
      g.putImageData(px, 0, 0);
      c.save(); c.imageSmoothingEnabled = false; c.drawImage(cv, x0, y0, nw * q, nh * q); c.restore();
    }, {
      // and the weather's printed out, as it prints everything
      // (a storm: the tube flares at its edges, in steps, in a terminal's bright cyan)
      storm(c, S) { c.fillStyle = S.rgba('#7ff6ff', 0.13 * S.bright); for (let i = 0; i < 5; i++) { const b = (5 - i) * 6 * S.px; c.fillRect(0, 0, S.w, b); c.fillRect(0, S.h - b, S.w, b); c.fillRect(0, b, b, S.h - b * 2); c.fillRect(S.w - b, b, b, S.h - b * 2); } },
      say(w) { const line = (a, b) => (a + ' ').padEnd(9, '.') + ' ' + b; return { head: 'WX REPORT · ' + w.much, rows: [line('SKY', w.name), w.cloud && line('CLOUD', w.cloud), w.wind && line('WIND', w.wind)], ground: 'GROUND &gt; ' + w.cloud }; },
    }),
  },
  opening: ({ O, seg, out, W, H, veil, full, text, units, mono }) => ({
    // the tube warms up, a terminal types its start-up, the chart scans in, and
    // a plotter's crosshair puts each contact down
    retro: {
      time: 6.6, units: [4.1, 5.9], order: (u) => u.y, first: '#000',
      read: { since: 1, from: 3.61, to: 3.75, most: 0.55, text: (I) => 'SECTOR ' + I.map + ' FOCUS ' + I.title.slice(0, 30) + ' SCALE 0 CHART DATA LOADED IFF TABLE OK PLOT ROUTES 0 PLOT CONTACTS 0' },
      reveal: (p, x0, y0, x1, y1, k) => p.rect(x0, y0, x1 - x0, Math.max(0, Math.floor((y1 - y0) * k / 6) * 6)),   // scanned in, line by line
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
        const w = W(), h = H(), I = O.S.info;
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
          const rows = ['SECTOR   ' + I.map, 'FOCUS    ' + I.title.slice(0, 30), 'SCALE    ' + Math.round((O.app.map.getZoom() + 1) * 9) + '%', '', 'CHART DATA ....... ' + (t > 3.6 ? 'LOADED' : 'READING'), 'IFF TABLE ......... OK', 'PLOT ROUTES ....... ' + String(I.steps).padStart(2, '0'), 'PLOT CONTACTS ..... ' + String(O.S.units.length).padStart(2, '0')];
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
        units(g, this, O.S.units, O.S.t);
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
  }),
  phase: ({ seg, W, text, mono, words }) => ({
    // RETRO: a message window with a hard shadow, typed into
    retro(g, t, P) {
      const w = Math.min(W() * 0.94, 900 * P.s), { y, h, s, k, a } = P, x = (W() - w) / 2, tall = h * k, top = y - tall / 2;
      let n = Math.floor(Math.max(0, t - 0.25) * 90);
      g.fillStyle = 'rgba(0, 4, 40, ' + 0.6 * a + ')'; g.fillRect(x + 8, top + 8, w, tall);
      g.fillStyle = 'rgba(4, 18, 90, ' + 0.95 * a + ')'; g.fillRect(x, top, w, tall);
      g.strokeStyle = 'rgba(232, 242, 255, ' + 0.8 * a + ')'; g.lineWidth = 2; g.strokeRect(x + 1, top + 1, w - 2, tall - 2);
      if (k < 0.9) return;
      g.fillStyle = 'rgba(232, 242, 255, ' + 0.8 * a + ')'; g.fillRect(x, top, w, 14 * s); text(g, 'MESSAGE', x + 8 * s, top + 7.5 * s, { font: mono(11 * s), col: P.ui.bg, a });
      words(g, Object.assign({}, P, { y: y + 8 * s }), x + 34 * s, { align: 'left', space: 3, room: w - 68 * s, as: (v) => { const c = v.slice(0, Math.max(0, n)), on = n > 0 && n < v.length; n -= v.length; return c + (on ? '\u2588' : ''); } });
    },
  }),
  ending: ({ seg, W, H, text, facts, factRows, ENDED }) => ({
    // RETRO: the tape runs out: a full screen of the machine's own blue, and it's ready for another
    retro(g, t, P) {
      const w = W(), h = H(), { s, ui } = P, a = P.a, k = seg(t, 0, 0.5), down = Math.floor(k * h / 24 + 1) * 24, bw = Math.min(w * 0.9, 860 * s), n0 = P.phases.length, more = factRows(P, 2), bh = (300 + n0 * 32 + (more ? more * 26 + 6 : 0)) * s, x = (w - bw) / 2, y = (h - bh) / 2 - 8 * s;
      g.fillStyle = 'rgba(4, 21, 122, ' + 0.97 * a + ')'; g.fillRect(0, 0, w, Math.min(h, down)); if (k < 1) { g.fillStyle = 'rgba(232, 242, 255, ' + 0.5 * a + ')'; g.fillRect(0, down - 3, w, 3); return; }
      g.fillStyle = 'rgba(0, 4, 40, ' + 0.6 * a + ')'; g.fillRect(x + 10, y + 10, bw, bh); g.fillStyle = 'rgba(4, 18, 90, ' + a + ')'; g.fillRect(x, y, bw, bh); g.strokeStyle = 'rgba(232, 242, 255, ' + 0.8 * a + ')'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
      g.fillStyle = 'rgba(232, 242, 255, ' + 0.8 * a + ')'; g.fillRect(x, y, bw, 22 * s); text(g, 'CHART 01 // END OF TAPE', x + 10 * s, y + 12 * s, { font: '400 ' + 14 * s + 'px ' + ui.font, col: ui.bg, a, space: 1 });
      let n = Math.floor(Math.max(0, t - 0.6) * Math.max(75, (P.title.length + P.phases.join('').length + n0 * 12 + 20) / 3.6)); const rows = [], type = (v, z, px, col) => { const on = n > 0 && n < v.length; if (n > 0) { g.save(); g.font = '400 ' + px * s + 'px ' + ui.font; if ('letterSpacing' in g) g.letterSpacing = 3 * s + 'px'; const f = Math.min(1, (bw - 72 * s) / g.measureText(v + '\u2588').width); g.restore(); text(g, v.slice(0, n) + (on ? '\u2588' : ''), x + 36 * s, y + z * s, { font: '400 ' + px * s * f + 'px ' + ui.font, col, a, space: 3 * s * f, glow: 4 }); } n -= v.length + 3; };
      type(ENDED, 82, 60, '#ffffff'); type(P.title, 136, 22, ui.ui);
      P.phases.forEach((p, i) => { const z = 186 + i * 32, go = n > 0; type('PHASE ' + P.nos[i] + '  ' + p, z, 20, '#e8f2ff'); if (go && n > -3) text(g, 'OK', x + bw - 36 * s, y + z * s, { font: '400 ' + 20 * s + 'px ' + ui.font, col: P.look.selected, align: 'right', a, space: 2 * s }); });
      facts(g, P, x + 36 * s, y + (200 + n0 * 32) * s, { w: bw - 72 * s, cols: 2, high: 26 * s, px: 17 * s, flat: true, w0: 400, w1: 400, face: ui.font, key: ui.ui, col: '#ffffff', say: (v) => v.replace('\u2192', '>'), a: (i) => a * (t > 4.2 + i * 0.12 ? 1 : 0) });
      if (n > 0) text(g, 'READY.' + (t > 6 || Math.floor(t * 2) % 2 ? '\u2588' : ''), x + 36 * s, y + bh - 44 * s, { font: '400 ' + 20 * s + 'px ' + ui.font, col: P.look.selected, a, space: 3 * s });
    },
  }),
  closing: ({ O, seg, out, W, H, text, mono, size, table }) => ({
    // the result comes up a line at a time, and then somebody switches the set off
    retro: {
      time: 8.4, still: 7.2, wait: [5.5, 5.59],
      over(g, t) {
        const w = W(), h = H(), R = O.S.info.result, s = size(), off = seg(t, 5.6, 5.85), back = seg(t, 7.3, 8.3);
        if (t < 5.85) {
          g.fillStyle = 'rgba(4, 21, 122, ' + 0.8 * seg(t, 0, 0.5) + ')'; g.fillRect(0, 0, w, h);
          const up = out(seg(t, 0.3, 0.6)), bw = Math.min(w * 0.86, 760 * s), bh = 400 * s * up, x = (w - bw) / 2, y = (h - bh) / 2;
          if (up > 0) {
            g.save(); g.fillStyle = 'rgba(4, 18, 90, .9)'; g.fillRect(x, y, bw, bh); g.strokeStyle = 'rgba(255, 190, 170, .55)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, bw, bh);
            g.beginPath(); g.rect(x, y, bw, bh); g.clip();
            const strip = g.createLinearGradient(x, 0, x + bw, 0); strip.addColorStop(0, 'rgba(255, 190, 170, .6)'); strip.addColorStop(1, 'rgba(255, 190, 170, .15)');
            g.fillStyle = strip; g.fillRect(x, y, bw, 16); text(g, 'CHART 01 // END OF TAPE', x + 8, y + 8.5, { font: mono(11), col: '#ffffff', space: 2 });
            const rows = [R.title.slice(0, 34), 'TIME ON CHART  ' + R.long, '', ...table(R), '', 'END OF RECORDING'], all = rows.reduce((n, r) => n + r.length + 4, 0);
            let n = Math.floor(seg(t, 0.7, 4.3) * all);
            rows.forEach((r, i) => {
              if (n <= 0) return;
              const cur = n < r.length || i === rows.length - 1 && Math.floor(t * 2.5) % 2;
              text(g, r.slice(0, n) + (cur ? '\u2588' : ''), x + 36 * s, y + (54 + i * 32) * s, { font: mono(19 * s), col: '#ffffff', space: 3 * s, glow: 4 }); n -= r.length + 4;
            });
            g.restore();
          }
        }
        if (t < 5.6) return;
        // the picture falls in to a line, the line to a dot, and the dot takes its time
        g.fillStyle = '#000';
        if (t >= 7.3) { const y = Math.floor(back * h / 4) * 4; g.fillRect(0, y, w, h - y); if (back < 1) { g.fillStyle = 'rgba(232, 242, 255, .6)'; g.fillRect(0, y, w, 2); } return; }
        const half = h / 2 * (1 - off * off) + 1; g.fillRect(0, 0, w, h / 2 - half); g.fillRect(0, h / 2 + half, w, h / 2);
        if (off < 1) return;
        g.fillRect(0, 0, w, h);
        const k = 1 - out(seg(t, 5.85, 6.2)), a = 1 - seg(t, 6.3, 7.1), l = Math.max(5, w * 0.9 * k);
        g.globalAlpha = a; g.fillStyle = '#e8f2ff'; g.shadowColor = '#9cc8ff'; g.shadowBlur = 18; g.fillRect(w / 2 - l / 2, h / 2 - 1.5 - (k ? 0 : 1), l, k ? 3 : 5);
      },
    },
  }),
});
