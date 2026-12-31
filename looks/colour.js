/* COLOUR: daylight over the ground's own colours, like a well-made modern map or presentation. */
'use strict';
Looks.add('colour', {
  name: 'COLOUR', era: 'DAYLIGHT FLYOVER // MODERN', wait: 'PREPARING THE FLYOVER', pitch: 50, bearing: 0, day: true,
  hit: 'pin', mark: 'pills', sky: 'soft',
  blast: { how: 'discs', hot: '#ff7a1a', core: '#e3203a', edge: '#ffc21a', word: '#c23a00' },
  // The one in daylight: the ground in its own colours under a pale sky, light glass
  // panels, and the units solid chips of colour edged in white, like a modern map's
  selected: '#00b8a0',   // the unit you've picked: its icon, trail and label
  ribbon: 6,   // trails as ribbons across the wings, this many px from the track to a tip
  ui: { bg: '#e6ecf1', ui: '#2a3946', hi: '#0a1520', dim: '#77858f', panel: 'rgba(247, 250, 252, .84)', font: 'Rajdhani, sans-serif', head: 'Rajdhani, sans-serif' },
  side: { blue: '#1f6bff', red: '#e3203a', green: '#0f9c4c', orange: '#ff7400', violet: '#8a38ff', neutral: '#55626c' },
  ai: { blue: '#5b8de0', red: '#d65a6a', green: '#4a9a6a', orange: '#e8964a', violet: '#9a74dc', neutral: '#86919a' },
  fx: { scan: 0, grain: 0.03, vignette: 0.18 }, glow: 0, air: 'chevron', heli: 'model', ship: 'wake', label: '600 12px Rajdhani, sans-serif',
  edge: true,   // the edge is the screen's colour: here white
  grid: ['#2a3946', 0.1], road: '#46535e', roadEdge: 0.4,   // roads a slate line on a faint light edge
  terrain: {
    imagery: { mix: 0, contrast: 1.05 },
    sea: ['#2c6a94', '#5d9cbf'], coast: null, glow: null, contour: '#3f4f5c',
  },
}, {
  heli: ({ disc }) => ({
    // COLOUR: a painted model, its rotor a blur over it
    model: [{ fill: [[0, -7], [2.6, -3], [2.2, 2], [0.8, 4], [0.8, 9], [-0.8, 9], [-0.8, 4], [-2.2, 2], [-2.6, -3]] }, { line: [[-2.6, 8.5], [2.6, 8.5]], width: 1.7 }, { fill: disc(0, -1, 8.2, 20), alpha: 0.24 }, { line: disc(0, -1, 8.2, 20), width: 0.9, closed: true, alpha: 0.6 }, { fill: [[0, -5.6], [1.4, -3.4], [-1.4, -3.4]], pale: true }],
  }),
  ship: ({ outline, strip, fill, line, band, box, inset, disc }) => ({
    // COLOUR, seen from a plane: a pale deck with its bridge on it, or a carrier's painted
    // strip and island, and a wake behind it when it's under way
    wake: {
      body: outline,
      draw(c, a, b, deck, body, { pale, way }) {
        const own = c.fillStyle, g = c.globalAlpha;
        if (way > 0) {
          const long = (6 + a * 0.9) * way;
          c.save(); c.strokeStyle = pale; c.shadowBlur = 0; c.lineCap = 'round';
          for (const [f, k] of [[0.5, 0.85], [1, 0.4]]) { c.globalAlpha = g * k; for (const x of [-1, 1]) line(c, [[x * b * 0.6, a + 1.5], [x * (b * 0.6 + long * 0.3 * f), a + 1.5 + long * f]], 1.5); }
          c.restore();
        }
        fill(c, body);
        c.fillStyle = pale; c.globalAlpha = g * 0.75; fill(c, inset(body, a, b, 1.4)); c.globalAlpha = g; c.fillStyle = own;
        if (deck) { fill(c, band(strip(a, b), 1.5)); fill(c, box(b * 0.6, -a * 0.02, b * 0.34, a * 0.34)); } else { fill(c, box(0, a * 0.2, b * 0.9, a * 0.42)); if (a > 9) fill(c, disc(0, -a * 0.32, b * 0.3)); }
      },
    },
  }),
  vehicle: ({ fill, cut, box, disc, inset, arms }) => ({
    // COLOUR: a painted model seen from above: a pale top, the turret or load on it
    wake(c, P, kind, { pale }) {
      arms(c, P, 2); fill(c, ...P.body);
      cut(c, pale, 0.72, P.body.map((b) => { const xs = b.map((p) => p[0]), ys = b.map((p) => p[1]), my = (Math.min(...ys) + Math.max(...ys)) / 2, h = Math.max(...ys) - my, w = Math.max(...xs); return inset(b.map(([x, y]) => [x, y - my]), h, w, 1.2).map(([x, y]) => [x, y + my]); }));
      if (P.eye) fill(c, kind === 'support' ? box(P.eye[0], P.eye[1], 4, 5) : disc(...P.eye));
    },
  }),
  hit: {
    // a pin dropped on it, as on a phone's map
    pin(p, go, f, seed, likely) {
      const up = 46 * (1 - go), r = 14, y = -44 - up, solid = new Path2D();
      for (const q of [p, solid]) { q.moveTo(0, -15 - up); q.quadraticCurveTo(-3, -26 - up, -r * 0.88, y + r * 0.48); q.arc(0, y, r, Math.PI * 0.84, Math.PI * 2.16); q.quadraticCurveTo(3, -26 - up, 0, -15 - up); q.closePath(); }
      return { width: 2, solid, word: likely ? '' : '!', at: [0, y + 1], from: 'center', size: 20, on: true };
    },
  },
  blast: ({ TAU, rgba, shell }) => ({
    // COLOUR: soft shaded discs edged in white, as on a modern map
    discs(S) {
      for (const [k, col] of [[1, S.edge], [0.55, S.hot], [0.24, S.core]]) {
        const p = S.ring(Math.min(S.R, S.reach * k));
        S.fill(p, col, 0.27 * S.left); S.stroke(p, '#ffffff', 0.95 * S.left, k === 1 ? 2.6 : 1.4);
      }
      if (S.moving) S.stroke(S.ring(S.R), S.hot, 0.9, 1.6);
      shell(S, 'bubble');
      const f = 1 - S.age / Math.max(4, S.b.took);
      if (f > 0) { const r = Math.max(6 * S.big, S.b.r0 * 2 * S.pxm); S.g.fillStyle = rgba('#ffffff', f); S.g.beginPath(); S.g.arc(S.c[0], S.c[1], r, 0, TAU); S.g.fill(); S.g.strokeStyle = rgba(S.core, f); S.g.lineWidth = 2.5 * S.big; S.g.stroke(); }
    },
  }),
  dome: ({ TAU, rgba, trace, ball }) => ({
    // the cloud a shock wave wrings out of damp air: a glassy bubble, clear in the middle,
    // with the sun on its shoulder
    bubble(S) {
      const on = ball(S), all = new Path2D(), g = S.g, a = S.going;
      for (let k = 0; k < 22; k++) { const l = []; for (let i = 0; i < 40; i++) l.push(on(i / 40 * TAU, k / 22)); if (l.every((p) => p[2])) all.addPath(trace(l)); }
      const top = on(0, 1), [x, y] = S.c, r = Math.max(4, S.wave * S.pxm);
      const gr = g.createRadialGradient(x, y, r * 0.35, x, y, r * 1.02);
      gr.addColorStop(0, rgba('#ffffff', 0.05 * a)); gr.addColorStop(0.7, rgba('#ffffff', 0.2 * a)); gr.addColorStop(1, rgba('#ffffff', 0.72 * a));
      g.fillStyle = gr; g.fill(all);
      for (const up of [0.22, 0.44]) { const l = []; for (let i = 0; i < 48; i++) l.push(on(i / 48 * TAU, up)); S.stroke(trace(l), '#ffffff', 0.4 * a, 1); }
      if (!top[2]) return;
      const sx = x + (top[0] - x) * 0.62 - r * 0.36, sy = y + (top[1] - y) * 0.62, sun = g.createRadialGradient(sx, sy, 0, sx, sy, r * 0.34);
      sun.addColorStop(0, rgba('#ffffff', 0.8 * a)); sun.addColorStop(1, rgba('#ffffff', 0));
      g.save(); g.clip(all); g.fillStyle = sun; g.fillRect(sx - r, sy - r, r * 2, r * 2); g.restore();
    },
  }),
  mark: ({ edge, pill }) => ({
    // COLOUR: a clean ring, and a white pill with its number on a disc
    pills: {
      words: 'hi', chip: 'inset(0 0 0 0 round 50%)',
      corners(c, S) {
        const a = c.globalAlpha; c.beginPath(); c.arc(S.x, S.y, S.d, 0, Math.PI * 2);
        c.fillStyle = S.col; c.globalAlpha = a * 0.13; c.fill(); c.globalAlpha = a;
        c.strokeStyle = '#ffffff'; c.lineWidth = 5 * S.big; c.stroke(); c.strokeStyle = S.col; c.lineWidth = 2.5 * S.big; c.stroke();
      },
      plate(c, S) {
        const { x, y, w, h, nw, big } = S;
        c.save(); c.shadowColor = 'rgba(20, 40, 60, .35)'; c.shadowBlur = 6 * big; c.shadowOffsetY = 1.5 * big; c.fillStyle = '#ffffff'; pill(c, x, y, w, h); c.fill(); c.restore();
        c.fillStyle = S.col; pill(c, x + 1.5 * big, y + 1.5 * big, nw - 3 * big, h - 3 * big); c.fill();
      },
    },
  }),
  sky: {
    // COLOUR: white cloud with the sun on top of it, and its shadow on the ground
    soft: {
      layers: 9, alpha: 0.6, flash: () => '#e2dbff',   // (violet, as a storm's is by day: a warm one would look like something blowing up)
      slice(c, S) {
        const lit = (k) => { const a = S.dark ? [138, 153, 168] : [186, 200, 214], b = S.dark ? [232, 237, 242] : [255, 255, 255]; return a.map((v, i) => Math.round(v + (b[i] - v) * k)); };
        // (each lobe is lit on its own top, or they'd all run into one; the small are crisper)
        for (const [x, y, r, n, up] of S.puffs) { const q = lit(Math.max(0, Math.min(1, 0.12 + 0.5 * S.h + 0.5 * up))), g = c.createRadialGradient(x, y, r * [0.5, 0.45, 0.35][n], x, y, r); g.addColorStop(0, 'rgba(' + q + ',.46)'); g.addColorStop(1, 'rgba(' + q + ',0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
      },
      shadow(c, S) { for (const [x, y, r] of S.puffs) { const g = c.createRadialGradient(x, y, r * 0.3, x, y, r); g.addColorStop(0, S.rgba('#16283a', 0.2)); g.addColorStop(1, S.rgba('#16283a', 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); } },
    },
  },
  opening: ({ O, TAU, clamp, seg, out, inOut, W, H, veil, full, lines, text, units, head }) => ({
    // a presentation's title page, whose picture of the map opens out to the screen
    colour: {
      // a page from a well-made presentation: the title and figures on white, the map in a
      // window beside them, which then opens out to the whole screen
      time: 6.6, units: [4.6, 5.7], order: (u) => u.far, turn: { b: 12, p: -8, z: -0.45, until: 4.8, left: 0.42, slide: [3, 4.4] }, first: '#fbfcfd',
      read: { since: 0.8, from: 2.45, to: 2.8, most: 0.75, text: (I) => 'MISSION BRIEFING ' + I.title + ' ' + I.map + ' 0 AIRCRAFT 0 SURFACE UNITS 0 STEPS' },
      span: [0, 0.8],
      unit(g, u, q, age, col) {   // a clean pulse
        const f = age / 0.8, r = 6 + 26 * out(f);
        g.fillStyle = col; g.globalAlpha = 0.28 * (1 - f); g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.fill();
        g.strokeStyle = col; g.lineWidth = 2; g.globalAlpha = 1 - f; g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.stroke(); g.globalAlpha = 1;
      },
      ground(g, t) {
        const done = seg(t, 4.9, 5.5);
        if (O.app.state.ground !== 'picture') veil(g, 1 - done);
        lines(g, 1 - done, (l) => { const s = 0.9 + 1.7 * l.far + 0.5 * l.rnd; return out(seg(t, s, s + 0.8)); });
        full(g, done);
      },
      over(g, t) {
        const w = W(), h = H(), I = O.S.info, page = '#fbfcfd', ink = '#0a1520', grey = '#6b7985', blue = O.S.look.side.blue, big = inOut(seg(t, 3, 4.3)), gone = seg(t, 2.8, 3.3);
        if (big < 1) {
          // the page, but for the window
          const x = w * 0.47 * (1 - big), y = h * 0.12 * (1 - big), ww = w * (0.47 + 0.53 * big) , hh = h * (0.76 + 0.24 * big), r = 18 * (1 - big), win = new Path2D();
          if (win.roundRect) win.roundRect(x, y, ww, hh, r); else win.rect(x, y, ww, hh);
          const p = new Path2D(); p.rect(0, 0, w, h); p.addPath(win);
          g.save(); g.fillStyle = page; g.shadowColor = 'rgba(20, 40, 60, .28)'; g.shadowBlur = 40; g.shadowOffsetY = 14; g.fill(win);   // (its shadow; then the map shows through)
          g.restore(); g.save(); g.globalCompositeOperation = 'destination-out'; g.fill(win); g.restore();
          g.save(); g.globalCompositeOperation = 'destination-over'; g.fillStyle = page; g.fill(p, 'evenodd'); g.restore();
          // a block of blue across it, drawing the map in behind
          const a = inOut(seg(t, 0.25, 0.8)), b = inOut(seg(t, 0.85, 1.5));
          if (b < 1) { g.save(); g.clip(win); g.fillStyle = page; g.fillRect(x + ww * b, y, ww, hh); g.fillStyle = blue; g.fillRect(x + ww * b, y, ww * Math.max(0, a - b), hh); g.restore(); }
        }
        if (gone < 1) {
          const x = w * 0.07 - 60 * gone * gone, fade = 1 - gone, room = w * 0.36, s = clamp(w / 1500) * 0.5 + 0.55;
          // each line comes up from behind its own edge
          const rise = (str, y, px, from, col, wt, sp = 0) => { const k = out(seg(t, from, from + 0.6)); if (k <= 0) return; g.save(); g.beginPath(); g.rect(x - 4, y - px * 0.62, room + 60, px * 1.2); g.clip(); text(g, str, x, y + px * 1.2 * (1 - k), { font: head(px, wt), col, a: fade, space: sp }); g.restore(); };
          let px = 76 * s; const wrap = () => { const l = ['']; g.font = head(px, 700); for (const word of I.title.split(/\s+/)) { const n = (l[l.length - 1] + ' ' + word).trim(); if (l[l.length - 1] && g.measureText(n).width > room) l.push(word); else l[l.length - 1] = n; } return l; };
          let rows = wrap();
          while (px > 26 && (rows.length > 3 || rows.some((r) => g.measureText(r).width > room))) { px *= 0.92; rows = wrap(); }
          const top = h * 0.44 - rows.length * px * 0.5, foot = top + rows.length * px * 0.98 + 14 * s;
          g.globalAlpha = fade; g.fillStyle = blue; g.fillRect(x, top - px * 0.5 - 44 * s, 52 * s * out(seg(t, 0.2, 0.7)), 4); g.globalAlpha = 1;
          rise('MISSION BRIEFING', top - px * 0.5 - 18 * s, 15 * s, 0.35, blue, 600, 3);
          rows.forEach((r, i) => rise(r, top + i * px * 0.98 + px * 0.14, px, 0.5 + i * 0.12, ink, 700));
          rise(I.map, foot, 21 * s, 0.85, grey, 500, 2);
          g.globalAlpha = fade * 0.25; g.fillStyle = ink; g.fillRect(x, foot + 34 * s, room * out(seg(t, 0.9, 1.7)), 1); g.globalAlpha = 1;
          const air = O.S.units.filter((u) => u.o.kind === 'air' || u.o.kind === 'heli').length;   // the figures, counting up
          [[air, 'AIRCRAFT'], [O.S.units.length - air, 'SURFACE UNITS'], [I.steps, 'STEPS']].forEach(([n, name], i) => {
            const k = out(seg(t, 1.1 + i * 0.12, 2.2 + i * 0.12)), cx = x + i * room / 3, a = fade * seg(t, 1.1 + i * 0.12, 1.4 + i * 0.12);
            text(g, String(Math.round(n * k)), cx, foot + 76 * s, { font: head(46 * s, 600), col: ink, a });
            text(g, name, cx, foot + 110 * s, { font: head(14 * s), col: grey, a, space: 1.2 });
          });
        }
        units(g, this, O.S.units, O.S.t);
      },
    },
  }),
  phase: ({ out, seg, over_, rgba, W, text, words }) => ({
    // COLOUR: a clean white panel slid up, its number on a disc
    colour(g, t, P) {
      const { s, h, a, k, ui } = P, w = Math.min(W() * 0.92, 900 * s), x = (W() - w) / 2, y = P.y + 40 * s * (1 - k), r = 46 * s, col = '#1f6bff', d = Math.max(0, over_(seg(t, 0.15, 0.6)));
      g.save(); g.globalAlpha = a * k; g.shadowColor = 'rgba(10, 21, 32, .35)'; g.shadowBlur = 34 * s; g.shadowOffsetY = 10 * s; g.fillStyle = 'rgba(250, 252, 254, .97)'; g.beginPath(); g.roundRect(x, y - h / 2, w, h, 16 * s); g.fill(); g.restore();
      g.fillStyle = rgba(col, a); g.beginPath(); g.arc(x + 82 * s, y, r * d, 0, 7); g.fill();
      text(g, String(P.n), x + 82 * s, y + 3 * s, { font: '700 ' + 54 * s * Math.max(0.01, d) + 'px ' + ui.head, col: '#ffffff', align: 'center', a: a * seg(t, 0.2, 0.5) });
      words(g, Object.assign({}, P, { y }), x + 158 * s, { align: 'left', space: 2, small: col, room: w - 190 * s, a: out(seg(t, 0.15, 0.55)) });
    },
  }),
  ending: ({ O, TAU, seg, out, inOut, W, H, line, label, facts, ENDED }) => {
    // the map's own skylines, looking east over it, where the sun comes up: north to the left, the far
    // third of it, the middle and the near, each from 0 to 1 of its highest; made up, with no map
    let kept = null;
    function ridges() {
      const R = O.app.relief(); if (kept && kept.R === R) return kept.l;
      const N = 240, l = [2, 1, 0].map((third) => {
        const v = Array.from({ length: N + 1 }, (_, i) => {
          if (!R) { const q = i / N * 6.3 * (1.7 + 0.7 * third) + third; return 0.4 + 0.25 * Math.sin(q) + 0.12 * Math.sin(q * 2.4); }
          const r = Math.round(i / N * (R.h - 1)); let top = 0; for (let c = Math.floor(R.w * third / 3), to = Math.floor(R.w * (third + 1) / 3), by = Math.max(1, R.w >> 9); c < to; c += by) top = Math.max(top, R.heights[r * R.w + c]); return top;
        });
        return v.map((_, i) => (v[Math.max(0, i - 1)] + 2 * v[i] + v[Math.min(N, i + 1)]) / 4);
      }), high = R ? Math.max(1, ...l.flat()) : 1;
      kept = { R, l: l.map((v) => { const own = Math.max(high * 0.45, ...v); return v.map((q) => q / own); }) };
      return kept.l;
    }
    return {
    // COLOUR: the sun comes up on the day it's all for (a replay's closing has it go down)
    colour(g, t, P) {
      const w = W(), h = H(), { s, ui } = P, a = P.a * inOut(seg(t, 0, 0.9)), k = out(seg(t, 0.2, 5.5)), low = h * 0.55, mix = (p, q) => 'rgb(' + p.map((v, i) => Math.round(v + (q[i] - v) * k)).join() + ')', y = low + 70 * s - 190 * s * k, r = 54 * s;
      g.globalAlpha = a; const sky = g.createLinearGradient(0, 0, 0, low); sky.addColorStop(0, mix([12, 22, 58], [38, 104, 190])); sky.addColorStop(0.6, mix([40, 48, 104], [104, 164, 222])); sky.addColorStop(1, mix([150, 88, 110], [255, 206, 140])); g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.save(); g.beginPath(); g.rect(0, 0, w, low); g.clip(); const glow = g.createRadialGradient(w / 2, y, r * 0.6, w / 2, y, r * 6); glow.addColorStop(0, 'rgba(255, 226, 160, .7)'); glow.addColorStop(1, 'rgba(255, 200, 120, 0)'); g.fillStyle = glow; g.fillRect(0, 0, w, low); g.fillStyle = '#fff0c4'; g.beginPath(); g.arc(w / 2, y, r, 0, TAU); g.fill(); g.restore();
      ridges().forEach((ridge, n) => {
        const [up, dark, lit] = [[165, [44, 40, 78], [120, 146, 178]], [115, [34, 32, 66], [78, 108, 144]], [62, [24, 26, 54], [46, 74, 106]]][n], foot = low + (6 + n * 16) * s;
        g.fillStyle = mix(dark, lit); g.beginPath(); g.moveTo(0, h); ridge.forEach((v, i) => g.lineTo(i / (ridge.length - 1) * w, foot - v * up * s)); g.lineTo(w, h); g.closePath(); g.fill();
      });
      g.globalAlpha = 1; const put = (v, z, from, px, wt, f = 1, space = 2) => line(g, v, w / 2, z, { px: px * s, w: wt, face: ui.head, col: '#ffffff', align: 'center', a: P.a * f * seg(t, from, from + 0.6), space: space * s, room: w * 0.88 });
      put(ENDED, h * 0.2, 0.4, 66, 700, 1, 4); put(P.title, h * 0.2 + 52 * s, 0.7, 23, 600, 0.95);
      const n = P.phases.length; if (n) { const wide = Math.min(w * 0.88, n * 210 * s), step = wide / n, z = low + (h - low) * 0.27; P.phases.forEach((p, i) => { const x = w / 2 + (i - (n - 1) / 2) * step, b = P.a * out(seg(t, 1.2 + i * 0.16, 1.7 + i * 0.16)); g.globalAlpha = b; g.fillStyle = '#1f6bff'; g.beginPath(); g.arc(x, z, 20 * s, 0, TAU); g.fill(); g.globalAlpha = 1; line(g, P.nos[i], x, z + 1.5 * s, { px: 22 * s, w: 700, face: ui.head, col: '#ffffff', align: 'center', a: b, room: 27 * s }); g.globalAlpha = 1; label(g, p, x, z + 40 * s, { px: 17 * s, w: 600, face: ui.head, col: '#ffffff', align: 'center', a: b, space: s, room: step - 14 * s }); }); }
      const m = (P.facts || []).length, cols = w < 900 * s ? 2 : m > 6 ? 4 : Math.max(1, m), rows = Math.ceil(m / cols), fw = Math.min(w * 0.94, cols * 230 * s); facts(g, P, (w - fw) / 2, h - (P.hint || h > 500 ? Math.max(64 * s, 58) : 24 * s) - rows * 44 * s, { w: fw, cols, high: 44 * s, px: 18 * s, face: ui.head, key: '#ffce8c', col: '#ffffff', a: (i) => P.a * seg(t, 2 + i * 0.1, 2.5 + i * 0.1) });
      return '#ffffff';
    },
    };
  },
  closing: ({ O, TAU, seg, out, inOut, W, H, text, head, size, losses }) => ({
    // the day ends: the sun goes down over the map, with the figures against the sky
    colour: {
      time: 8.8, still: 7.6, wait: [6.9, 7.7], hint: '#ffffff',
      over(g, t) {
        const w = W(), h = H(), R = O.S.info.result, s = size(), a = inOut(seg(t, 0, 1.6)) * (1 - inOut(seg(t, 7.7, 8.7))), low = h * 0.66, k = seg(t, 0.4, 6.8), n = R.sides.length;
        g.globalAlpha = a;
        const mix = (p, q) => 'rgb(' + p.map((v, i) => Math.round(v + (q[i] - v) * k)).join() + ')';
        const sky = g.createLinearGradient(0, 0, 0, low); sky.addColorStop(0, mix([54, 88, 140], [14, 22, 52])); sky.addColorStop(0.6, mix([214, 140, 120], [64, 44, 92])); sky.addColorStop(1, mix([255, 190, 110], [214, 92, 60])); g.fillStyle = sky; g.fillRect(0, 0, w, low);
        const y = low - 90 * s + 190 * s * k, r = 58 * s;
        g.save(); g.beginPath(); g.rect(0, 0, w, low); g.clip(); const glow = g.createRadialGradient(w / 2, y, r * 0.6, w / 2, y, r * 6); glow.addColorStop(0, 'rgba(255, 210, 130, .55)'); glow.addColorStop(1, 'rgba(255, 170, 90, 0)'); g.fillStyle = glow; g.fillRect(0, 0, w, low);
        g.fillStyle = '#ffe2a6'; g.beginPath(); g.arc(w / 2, y, r, 0, TAU); g.fill(); g.restore();
        g.globalAlpha = a * 0.94; const ground = g.createLinearGradient(0, low, 0, h); ground.addColorStop(0, mix([92, 62, 70], [34, 24, 44])); ground.addColorStop(1, mix([44, 34, 48], [10, 10, 22])); g.fillStyle = ground; g.fillRect(0, low, w, h - low);   // (the map, just there under it)
        g.globalAlpha = 1;
        const T = a * seg(t, 1.2, 1.9);
        text(g, R.title, w / 2, h * 0.17, { font: head(40 * s, 700), col: '#ffffff', align: 'center', space: 2, a: T }); text(g, [R.map, R.long].filter(Boolean).join('  \u00b7  '), w / 2, h * 0.17 + 34 * s, { font: head(17 * s), col: '#ffffff', align: 'center', space: 2, a: T * 0.85 });
        R.sides.forEach((d, i) => {
          const x = w / 2 + (i - (n - 1) / 2) * Math.min(w / n, 420 * s), b = a * out(seg(t, 1.9 + i * 0.3, 2.7 + i * 0.3)), up = 14 * s * (1 - b), z = low + (h - low) * 0.2 + up;
          g.globalAlpha = b; g.fillStyle = d.col; g.fillRect(x - 26 * s, z - 20 * s, 52 * s, 4 * s); g.globalAlpha = 1;
          text(g, d.name + ' LOST ' + d.all, x, z + 8 * s, { font: head(28 * s, 700), col: '#ffffff', align: 'center', space: 1, a: b }); text(g, losses(d), x, z + 38 * s, { font: head(16 * s), col: '#ffffff', align: 'center', space: 1, a: b * 0.85 });
        });
      },
    },
  }),
});
