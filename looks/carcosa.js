/* CARCOSA's own: a look that changes as the recording plays. After Robert W. Chambers'
 * The King in Yellow (1895): a play nobody should read to the end.
 *
 * It begins as a respectable playbill on ivory paper. The further into the fight, and the
 * more it has cost, the deeper it goes: the paper yellows, the border grows, those shot down
 * rise as black stars and are joined into constellations, the paper cracks where they fell,
 * somebody writes round the edge of the map, the players turn out to be on strings, and a
 * stain comes through that is a sign, drawn a little further each time you look. A nuclear
 * blast leaves something at its centre. All of it can be put down to the age of the paper,
 * until the last pages (fall(): the last 30 seconds), when it can't. Then the bill is put up
 * again, and behind it the rest of the map goes, and the paper it was on (gone()). When it's
 * taken down there's only the dark, and the sign, and whoever was still flying.
 * It follows the recording's time, so winding back takes it all back.
 *
 * The pace: next to nothing at first; by two thirds of the way plainly not the page it was;
 * and until the last pages nothing that gets in the way of reading the map.
 *
 * One rule: it never lies about the fight. Units, names, counts, times, marks and the wave
 * of a blast are as true as in any other look. Only the scenery and the stage directions
 * (always in brackets) can't be trusted.
 *
 * window.Carcosa = { SIGN, depth(rec, t), fall(rec, t), gone(rec, t), shards(rec, size), bill(g, w, h, a, o), dress(look, d, fall), under(env, rec), strings(env, rec, players), words(env, rec, speed), cue(rec, t, weather, clock, speed), thunder(env, rec, clouds, weather, clock, speed, units), night(rec, t), aside(rec, o, t, speed), reopens(rec, t), held(rec), closing(rec, t) }
 */
(function () {
  'use strict';
  const TAU = Math.PI * 2, STEPS = 24;   // (the paper changes this many times from first to last, too little each time to catch)
  const clamp = (x) => Math.max(0, Math.min(1, x)), seg = (x, a, b) => clamp((x - a) / (b - a)), ease = (x) => 1 - (1 - clamp(x)) ** 3;
  const own = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };   // 0 to 1, the same each time it's asked

  // ---------- the sign ----------
  // (ink(): see below.) One line that never lifts, about a middle of 0, 0 and some 1.3 each way (down is +y): a
  // thread let down from above, wound in on itself, out through its own coil, to a hook.
  // Then three strokes over it, for a crown
  const SIGN = (() => {
    const line = [];
    for (let i = 0; i <= 16; i++) { const f = i / 16; line.push([0.07 * Math.sin(f * Math.PI * 1.5) * (1 - f), -1.4 + 0.68 * f]); }
    for (let i = 1; i <= 110; i++) { const f = i / 110, a = -Math.PI / 2 + f * TAU * 1.62, r = 0.72 - 0.56 * f ** 1.25; line.push([Math.cos(a) * r * 1.08, Math.sin(a) * r]); }
    const [x, y] = line[line.length - 1], to = [[x, y], [x - 0.22, y - 0.3], [-0.62, 0.42], [-0.2, 0.98]], on = [[-0.2, 0.98], [0.02, 1.27], [0.42, 1.2], [0.3, 0.92]];
    for (const p of [to, on]) for (let i = 1; i <= 26; i++) { const f = i / 26, g = 1 - f; line.push([0, 1].map((k) => g ** 3 * p[0][k] + 3 * g * g * f * p[1][k] + 3 * g * f * f * p[2][k] + f ** 3 * p[3][k])); }
    for (let k = 0; k < 6; k++) for (let i = 9; i < 26; i++) line[i] = [0, 1].map((j) => (line[i - 1][j] + 2 * line[i][j] + line[i + 1][j]) / 4);   // (the hand doesn't stop to turn the corner)
    const crown = [-0.62, -0.2, 0.42].map((a, i) => { const l = []; for (let k = 0; k <= 24; k++) { const r = 0.84 + (0.3 + 0.08 * (i & 1)) * k / 24, b = a + 0.1 * Math.sin(k / 24 * Math.PI); l.push([Math.sin(b) * r, -Math.cos(b) * r]); } return l; });
    return { line, crown, ink };
  })();
  // As a pen writes it: a broad nib, held at a slant, so it's thin going one way and thick the
  // other, pressed harder here and there, and lifted off to a point. l: a line, as above.
  // Gives its two edges, point for point, and where the ink ran thin and the nib's two tines
  // left the paper bare between them: [left, right, [[from, points]]]
  function nib(l, wide, seed, on = 0.06, off = 0.16) {
    const n = l.length, left = [], right = [], bare = [];
    l.forEach(([x, y], i) => {
      const a = l[Math.max(0, i - 1)], b = l[Math.min(n - 1, i + 1)], way = Math.atan2(b[1] - a[1], b[0] - a[0]), f = i / (n - 1), k = f * 9 + seed, j = Math.floor(k), m = k - j;
      const press = 0.8 + 0.4 * (own(j) + (own(j + 1) - own(j)) * m * m * (3 - 2 * m)), thin = Math.abs(Math.sin(way + 0.62)), w = wide * (0.13 + 0.87 * thin ** 1.3) * press * Math.min(1, 0.25 + f / on) * Math.min(1, 0.04 + (1 - f) / off) + 0.0035 * (own(i * 3 + seed) - 0.5);
      left.push([x - Math.sin(way) * w, y + Math.cos(way) * w]); right.push([x + Math.sin(way) * w, y - Math.cos(way) * w]);
    });
    for (let i = 0; i < n / 5; i++) {   // (more of them as the ink runs out)
      const from = Math.floor(own(i + seed * 3) ** 0.7 * n), long = 5 + Math.floor(own(i + seed * 5) * 16), f = 0.16 + 0.68 * own(i + seed * 7);
      if (from > 6 && from + long < n - 3) bare.push([from + long, Array.from({ length: long }, (_, j) => { const a = left[from + j], b = right[from + j], h = f + 0.05 * Math.sin(j * 0.5 + i); return [a[0] + (b[0] - a[0]) * h, a[1] + (b[1] - a[1]) * h]; })]);
    }
    return [left, right, bare];
  }
  // What's written of the sign by the time go (0 to 1) of its line and crown (0 to 1) are done:
  // outlines to be filled (each by itself: they cross), with the ink that flew off the pen;
  // and .bare, lines to be drawn over them in the paper's colour
  function ink(go, crown = 0) {
    const pen = ink.pen || (ink.pen = [nib(SIGN.line, 0.066, 4), ...SIGN.crown.map((l, i) => nib(l.slice().reverse(), 0.042, 20 + i * 7, 0.1, 0.8))]), out = [];
    out.bare = [];
    pen.forEach(([l, r, bare], i) => {
      const f = i ? seg(crown, (i - 1) / 3, i / 3) : go, n = Math.ceil(l.length * f);
      if (n > 1) out.push(l.slice(0, n).concat(r.slice(0, n).reverse()));
      for (const [to, q] of bare) if (to < n) out.bare.push(q);
    });
    if (go > 0) { const [x, y] = SIGN.line[0]; out.push(Array.from({ length: 11 }, (_, i) => { const a = i / 11 * TAU, r = 0.03 * (0.75 + 0.5 * own(i + 3)); return [x + Math.cos(a) * r, y + Math.sin(a) * r * 1.25]; })); }   // (where the pen was put down)
    for (let i = 0; i < 13; i++) {   // flung off the turns
      const at = 0.12 + 0.86 * own(i + 210); if (go < at) continue;
      const k = Math.floor(at * (SIGN.line.length - 2)), [x, y] = SIGN.line[k], [u, v] = SIGN.line[k + 1], way = Math.atan2(v - y, u - x) + (own(i + 230) - 0.5) * 1.4, far = 0.13 + 0.3 * own(i + 250) ** 2, r = 0.004 + 0.013 * own(i + 270) ** 2;
      out.push(Array.from({ length: 7 }, (_, j) => { const a = j / 7 * TAU, p = Math.cos(a) * r * 1.9, q = Math.sin(a) * r; return [x + Math.cos(way) * (far + p) - Math.sin(way) * q, y + Math.sin(way) * (far + p) + Math.cos(way) * q]; }));
    }
    return out;
  }

  // The same, on a canvas: at() puts a point of it on the screen. px: how wide the bare lines are
  function pen(g, l, at, col, paper, px, thin = 0.5) {
    const run = (q) => { const p = q.map(at); if (p.some((v) => v[2] === false)) return false; g.beginPath(); g.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);   // (curves through them: it's looked at from close up)
      const e = p[p.length - 1]; g.lineTo(e[0], e[1]); return true; }, a = g.globalAlpha;
    g.fillStyle = col; for (const q of l) if (run(q)) { g.closePath(); g.fill(); }
    g.strokeStyle = paper; g.lineWidth = px; g.lineCap = 'round'; g.globalAlpha = a * thin; for (const q of l.bare) if (run(q)) g.stroke();
    g.globalAlpha = a;
  }

  // ---------- how deep it has gone ----------
  // Those lost, in order: { t, lon, lat, alt, kind, by (its killer's pilot), o }
  function lost(rec) {
    if (rec._lost && rec._lost.from === rec.kills.length) return rec._lost;
    const l = [];
    for (const k of rec.kills) {
      const o = k.victim, s = o && o.st.length && ACMI.stateAt(o, Math.min(o.destroyedAt === null ? k.t : o.destroyedAt, o.t1));
      if (s) l.push({ t: k.t, lon: s.lon, lat: s.lat, alt: s.alt, kind: o.kind, by: k.shooter && k.shooter.pilot, o });
    }
    l.sort((a, b) => a.t - b.t); l.from = rec.kills.length;
    return (rec._lost = l);
  }
  const before = (l, t) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m].t <= t) a = m + 1; else b = m; } return a; };
  function depth(rec, t) {
    if (!rec) return 0;
    const through = clamp((t - rec.start) / ((rec.end - rec.start) || 1)), l = lost(rec);
    return l.length ? 0.6 * through + 0.4 * before(l, t) / l.length : through;
  }

  // The last pages: the last 30 seconds (or the last eighth, of a short one). fall(): 0 until
  // they begin, and 1 when there's a third of them left. In that third the bill comes back, and
  // behind it everything that's left goes: gone(), 0 to 1. None of it for a plan, which has to
  // stay fit to work on
  const lasts = (rec) => Math.min(30, (rec.end - rec.start) / 8), left = (rec, t) => (rec.end - t) / (lasts(rec) / 3 || 1);
  const closing = (rec, t) => !!rec && !rec.isPlan && left(rec, t) <= 1;   // (played no faster than it happened, so the bill can be read)
  const fall = (rec, t) => (rec && !rec.isPlan ? seg(t, rec.end - lasts(rec), rec.end - lasts(rec) / 3) : 0);
  const gone = (rec, t) => (rec && !rec.isPlan ? 1 - seg(left(rec, t), 0.27, 0.86) : 0);

  // ---------- the paper ----------
  const mixed = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const PAPER = [[241, 235, 214], [233, 200, 78]], PANEL = [[250, 246, 231], [244, 219, 118]];
  // the line over the title: what the house has to say for itself, act by act
  const HOUSE = ['FOR ONE NIGHT ONLY', 'ACT I', 'ACT I, AS WRITTEN', 'INTERVAL. PLEASE REMAIN MASKED', 'ACT II', 'ACT II, AS YOU WROTE IT', 'THERE IS NO THIRD ACT'];   // (a plan's only a rehearsal)
  let worn = -1;
  // The look's colours for this depth; true if they've changed since it last asked
  function dress(look, d, falling = 0, going = 0, plan = false) {
    const n = Math.round(clamp(d) * STEPS), now = n + (falling > 0 ? 100 : 0) + (going > 0.7 ? 200 : 0) + renamed(plan ? 0 : d) * 1000 + (plan ? 1e6 : 0);
    if (now === worn) return false;
    look.called = (name, i) => called(name, i, plan ? 0 : d);   // (a plan is worked on, so its towns keep their names)
    worn = now;
    const f = n / STEPS;
    look.ui.bg = hex(mixed(...PAPER, f));
    look.ui.panel = 'rgba(' + mixed(...PANEL, f).map(Math.round).join(', ') + ', .92)';
    look.fx.vignette = 0.3 + 0.55 * f;
    if (look.hex) look.hex.turned = seg(f, 0.35, 0.95);   // the waves, one by one, turn round
    look.dark = going > 0.7;   // (what's written on the page itself, over the dark)
    look.halo = falling > 0 ? 6 : 3;   // (names have to be read over the dark, too)
    look.kicker = plan ? 'IN REHEARSAL' : HOUSE[falling > 0 ? HOUSE.length - 1 : Math.min(HOUSE.length - 2, Math.floor(f * (HOUSE.length - 1)))];
    return true;
  }

  // ---------- the border ----------
  // Two rules round the page, and in its corners a plant of the kind that got into everything
  // in the 1890s. It grows. Drawn once for each size of it, then stamped
  let page = null, pageKey = '';
  function border(W, H, dpr, n, ink) {
    const key = [W, H, dpr, n, ink].join();
    if (key === pageKey) return page;
    pageKey = key;
    if (!page) page = document.createElement('canvas');
    page.width = Math.round(W * dpr); page.height = Math.round(H * dpr);
    const g = page.getContext('2d'), d = n / STEPS; g.scale(dpr, dpr); g.strokeStyle = g.fillStyle = ink; g.lineCap = g.lineJoin = 'round';
    g.globalAlpha = 0.5; g.lineWidth = 1.6; g.strokeRect(5.5, 5.5, W - 11, H - 11); g.lineWidth = 0.6; g.strokeRect(9.5, 9.5, W - 19, H - 19);
    // a stem along an edge: long lazy waves, a curl thrown off at each, a leaf between
    const stem = (long, grown, seed) => {
      const at = (x) => 15 + 9 * Math.sin(x / 47 + seed) * Math.min(1, x / 60) + x * 0.012, end = long * grown;
      if (end < 4) return;
      g.lineWidth = 1.9; g.beginPath(); g.moveTo(10, 10); for (let x = 12; x <= end; x += 4) g.lineTo(x, at(x)); g.stroke();
      for (let i = 0, x = 34; x < end; i++, x += 40 + 26 * own(seed + i)) {
        const k = ease((end - x) / 120), size = (9 + 17 * own(seed * 3 + i)) * (0.7 + 0.6 * d), up = i & 1 ? -1 : 1;
        if (up > 0) {   // a curl, inward over the page
          g.lineWidth = 1.2; g.beginPath(); let px = x, py = at(x);
          g.moveTo(px, py);
          for (let j = 0; j <= 44 * k; j++) { const a = -0.2 + j / 44 * TAU * 1.35, r = size * (1 - j / 52); px = x + size * 1.3 + Math.cos(Math.PI + a) * r * 1.1; py = at(x) + size * 0.7 + Math.sin(Math.PI + a) * -r; g.lineTo(px, py); }
          g.stroke(); g.beginPath(); g.arc(px, py, 1.9 * k, 0, TAU); g.fill();
        } else {   // a leaf
          const l = size * 0.9 * k, y = at(x); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * 0.4, y + l * 0.9, x + l * 1.35, y + l * 0.55); g.quadraticCurveTo(x + l * 0.7, y + l * 0.1, x, y); g.fill();
        }
      }
    };
    g.globalAlpha = 0.34 + 0.2 * d;
    [[1, 1, 0, 0], [-1, 1, W, 0], [-1, -1, W, H], [1, -1, 0, H]].forEach(([sx, sy, x, y], i) => {
      g.save(); g.translate(x, y); g.scale(sx, sy); stem(W * 0.47, 0.14 + 0.86 * d, i * 2.3 + 1);
      g.transform(0, 1, 1, 0, 0, 0); stem(H * 0.47, 0.18 + 0.82 * d, i * 1.7 + 5); g.restore();
    });
    return page;
  }

  // ---------- under the units ----------
  // black, six points, none of them quite the same (or not so you'd see: there are 48)
  const STARS = Array.from({ length: 48 }, (_, seed) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12 + own(seed) * 0.5) * TAU, k = i & 1 ? 0.32 : 0.75 + 0.5 * own(seed + i); return [Math.cos(a) * k, Math.sin(a) * k]; }));
  // They're drawn once, side by side, and stamped: the big ones over the small. CELL: px each has
  const CELL = 20; let stamps = null, stampKey = '';
  function starSheet(k, big, ink) {
    const key = [k, big, ink].join(); if (key === stampKey) return stamps;
    stampKey = key; if (!stamps) stamps = document.createElement('canvas');
    const c = Math.ceil(CELL * big * k); stamps.width = c * 48; stamps.height = c * 2; stamps.cell = c;
    const g = stamps.getContext('2d'); g.fillStyle = ink;
    STARS.forEach((s, i) => [6.5, 3].forEach((r, row) => { g.beginPath(); s.forEach(([x, y], j) => g[j ? 'lineTo' : 'moveTo']((i + 0.5) * c + x * r * big * k, (row + 0.5) * c + y * r * big * k)); g.closePath(); g.fill(); }));
    return stamps;
  }
  const RISES = 90, HIGH = 2600, STAR_LIFE = 360, FADES = 60;   // seconds a star takes to come up, and how far, in metres; how long it's there, and how much of that it's going (a long game has thousands: all of them kept, turning the map was half as fast)

  // ---------- cracks ----------
  // A crack from a place, wandering out and forking: { p: its points as lon, lat, height, s:
  // how far along the whole each piece is (0 to 1), piece by piece }. long: in metres
  const DEG = 111319.49;
  function crack(lon, lat, long, arms, seed, from = 0, way = null) {
    const out = [], stride = long / 13;
    let n = 0; const rnd = () => own(seed * 7.3 + n++);
    const walk = (x, y, a, k, forks) => {
      const p = [[lon + x / DEG, lat + y / DEG]], s = [k];
      while (k < 1) {
        a += (rnd() - 0.5) * 1.15; const l = stride * (0.55 + 0.9 * rnd());
        x += Math.cos(a) * l; y += Math.sin(a) * l; k += l / long; p.push([lon + x / DEG, lat + y / DEG]); s.push(k);
        if (forks && rnd() < 0.24) walk(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.7), k + 0.06, forks - 1);
      }
      out.push({ p, s });
    };
    const spin = rnd() * TAU;
    for (let i = 0; i < arms; i++) { const a = way === null ? spin + (i + 0.6 * rnd()) / arms * TAU : way; walk(Math.cos(a) * from, Math.sin(a) * from, a, 0, 2); }
    return out;
  }
  // The recording's: one where each aircraft and ship was lost (but not two on top of each other)
  function cracks(rec, size) {
    const l = lost(rec);
    if (rec._cracks && rec._cracks.of === l) return rec._cracks;
    const out = [], apart = Math.max(1800, Math.min(size[0], size[1]) / 24);
    l.forEach((s, i) => {
      if (s.kind !== 'air' && s.kind !== 'heli' && s.kind !== 'sea' || out.some((c) => Math.hypot(c.lon - s.lon, c.lat - s.lat) * DEG < apart)) return;
      out.push({ t: s.t, lon: s.lon, lat: s.lat, arms: crack(s.lon, s.lat, 4200 + 5200 * own(i + 40), 3 + Math.floor(own(i) * 2), i + 1) });
    });
    out.of = l; return (rec._cracks = out);
  }
  // and the paper's own, in from its edges: { at: how deep it's gone when this one starts }
  function edges(size) {
    if (edges.of === size.join()) return edges.all;
    const all = [], x = size[0] / 2, y = size[1] / 2;
    for (let i = 0; i < 14; i++) {
      const f = own(i * 3 + 2) * 1.7 - 0.85, [u, v] = [[-x, y * f], [x * f, y], [x, y * f], [x * f, -y]][i % 4], long = Math.min(x, y) * (0.45 + 0.5 * own(i + 70));
      all.push({ at: 0.14 + 0.05 * i, arms: crack(u / DEG, v / DEG, long, 1, i + 900, 0, Math.atan2(-v, -u) + own(i) - 0.5) });
    }
    edges.of = size.join(); return (edges.all = all);
  }
  // ---------- the shards ----------
  // For the last pages the whole map is a sheet of glass, struck at each nuclear blast (without
  // one, where the last few were lost). It's cut once, into some 200 pieces, as glass goes:
  // long straight cracks out from where it was struck, short ones across between them, further
  // apart further out, and the big pieces left split again. After that they only move: under
  // a thousand points a frame, however big the map.
  // Each: { c: its middle, p: its corners (lon, lat), far: from where it was struck (0 to 1),
  // held: whether there's anyone on it in the last pages: if so it doesn't fall }
  function split(p, x, y, a) {   // a convex shape in two, along the line through x, y at angle a
    const nx = -Math.sin(a), ny = Math.cos(a), two = [[], []], side = (v) => (v[0] - x) * nx + (v[1] - y) * ny;
    p.forEach((v, i) => {
      const w = p[(i + 1) % p.length], u = side(v), z = side(w);
      two[u < 0 ? 0 : 1].push(v);
      if (u < 0 !== z < 0) { const f = u / (u - z), c = [v[0] + (w[0] - v[0]) * f, v[1] + (w[1] - v[1]) * f]; two[0].push(c); two[1].push(c); }
    });
    return two.filter((q) => q.length > 2);
  }
  const area = (p) => Math.abs(p.reduce((a, v, i) => { const w = p[(i + 1) % p.length]; return a + v[0] * w[1] - w[0] * v[1]; }, 0)) / 2;
  const middle = (p) => [0, 1].map((k) => p.reduce((a, v) => a + v[k], 0) / p.length);
  function shards(rec, size) {
    const of = size.join() + '|' + (rec.blasts || []).length + '|' + rec.kills.length;
    if (rec._shards && rec._shards.of === of) return rec._shards;
    const X = size[0] / 2, Y = size[1] / 2, struck = [];
    let n = 0; const rnd = () => own(++n * 1.37 + 60);
    const strike = (s, most) => { const x = s.lon * DEG, y = s.lat * DEG; if (struck.length < most && Math.abs(x) < X * 0.97 && Math.abs(y) < Y * 0.97 && !struck.some((q) => Math.hypot(q[0] - x, q[1] - y) < X * 0.22)) struck.push([x, y]); };
    for (const b of (rec.blasts || []).slice().reverse()) strike(b, 5);
    if (!struck.length) for (const l of lost(rec).filter((q) => q.kind === 'air' || q.kind === 'heli' || q.kind === 'sea').reverse()) strike(l, 2);
    if (!struck.length) struck.push([X * 0.1, Y * 0.1]);
    let pieces = [];
    const spokes = struck.length > 2 ? 13 : struck.length > 1 ? 17 : 23;
    struck.forEach(([x, y], me) => {
      let cell = [[-X, -Y], [X, -Y], [X, Y], [-X, Y]];   // the ground nearer this one than another
      struck.forEach(([u, v], other) => { if (other !== me && cell.length) cell = split(cell, (x + u) / 2, (y + v) / 2, Math.atan2(v - y, u - x) + Math.PI / 2).find((q) => { const c = middle(q); return Math.hypot(c[0] - x, c[1] - y) < Math.hypot(c[0] - u, c[1] - v); }) || []; });   // (not on a slant: three wouldn't meet, and would leave a hole)
      if (cell.length < 3) return;
      const spin = rnd() * TAU, at = Array.from({ length: spokes }, (_, i) => spin + (i + 0.75 * rnd()) / spokes * TAU);
      at.forEach((a, i) => {
        const b = i + 1 < spokes ? at[i + 1] : at[0] + TAU, mid = (a + b) / 2, on = (q, ang, sign) => { const c = middle(q); return sign * ((c[0] - x) * -Math.sin(ang) + (c[1] - y) * Math.cos(ang)) > 0; };
        let w = split(cell, x, y, a).find((q) => on(q, a, 1)); w = w && split(w, x, y, b).find((q) => on(q, b, -1));
        if (!w) return;
        for (let r = X * (0.035 + 0.03 * rnd()); r < X * 2.4; r *= 1.75 + 0.75 * rnd()) {   // across, on the slant
          const two = split(w, x + Math.cos(mid) * r, y + Math.sin(mid) * r, mid + Math.PI / 2 + (rnd() < 0.5 ? -1 : 1) * (0.35 + 0.6 * rnd()));
          if (two.length < 2) continue;
          two.sort((p, q) => Math.hypot(middle(p)[0] - x, middle(p)[1] - y) - Math.hypot(middle(q)[0] - x, middle(q)[1] - y)); pieces.push({ q: two[0], x, y }); w = two[1];
        }
        pieces.push({ q: w, x, y });
      });
    });
    while (pieces.length < 200) {   // the biggest, again, into splinters
      let big = 0; pieces.forEach((p, i) => { p.a = p.a || area(p.q); if (p.a > pieces[big].a) big = i; });
      // from its corner nearest where it was struck (or any), across: each half has a point there
      const p = pieces[big], c = middle(p.q), near = p.q.slice().sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.y) - Math.hypot(b[0] - p.x, b[1] - p.y)), v = near[rnd() < 0.6 ? 0 : Math.floor(rnd() * near.length)];
      const two = split(p.q, v[0] + (c[0] - v[0]) * 0.001, v[1] + (c[1] - v[1]) * 0.001, Math.atan2(c[1] - v[1], c[0] - v[0]) + (rnd() - 0.5) * 0.25);
      if (two.length < 2) break;
      pieces.splice(big, 1, ...two.map((q) => ({ q, x: p.x, y: p.y })));
    }
    pieces = pieces.filter((p) => area(p.q) > 1);
    const out = pieces.map((p, i) => { const c = middle(p.q), xs = p.q.map((v) => v[0]), ys = p.q.map((v) => v[1]); return { q: p.q, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], seed: i, far: Math.hypot(c[0] - p.x, c[1] - p.y), held: false, c: [c[0] / DEG, c[1] / DEG], p: p.q.map((v) => [v[0] / DEG, v[1] / DEG]) }; });
    const most = Math.max(...out.map((c) => c.far)); for (const c of out) c.far /= most;
    const began = rec.end - lasts(rec);
    for (const o of rec.objects || []) {
      if (o.t1 < began || !['air', 'heli', 'sea', 'ground', 'para'].includes(o.kind) || o.destroyedAt !== null && o.destroyedAt < began) continue;
      for (let k = 0; k <= (o.kind === 'ground' ? 0 : 10); k++) {
        const s = ACMI.stateAt(o, began + (rec.end - began) * k / 10); if (!s) continue;
        const x = s.lon * DEG, y = s.lat * DEG;
        for (const c of out) if (!c.held && x >= c.box[0] && x <= c.box[2] && y >= c.box[1] && y <= c.box[3]) { let a = 0, b = 0; c.q.forEach((v, i) => { const w = c.q[(i + 1) % c.q.length]; if ((w[0] - v[0]) * (y - v[1]) - (w[1] - v[1]) * (x - v[0]) > 0) a++; else b++; }); if (!a || !b) c.held = true; }
      }
    }
    // and the other blasts: a star of cracks each, in the order they went off
    out.stars = [];
    for (const b of rec.blasts || []) {
      const x = b.lon * DEG, y = b.lat * DEG;
      if (Math.abs(x) > X || Math.abs(y) > Y || [...struck, ...out.stars.map((q) => q.at)].some((q) => Math.hypot(q[0] - x, q[1] - y) < X * 0.02)) continue;
      const arms = 6 + Math.floor(rnd() * 4), spin = rnd() * TAU, lines = [];
      for (let i = 0; i < arms; i++) {
        let a = spin + (i + 0.7 * rnd()) / arms * TAU, u = x, v = y; const long = X * (0.025 + 0.055 * rnd()), l = [[u / DEG, v / DEG]];
        for (let k = 0; k < 3; k++) { a += (rnd() - 0.5) * 0.3; u += Math.cos(a) * long / 3; v += Math.sin(a) * long / 3; l.push([Math.max(-X, Math.min(X, u)) / DEG, Math.max(-Y, Math.min(Y, v)) / DEG]); }
        lines.push(l);
      }
      for (let i = 0; i < arms; i++) if (rnd() < 0.45) lines.push([lines[i][1].slice(), lines[(i + 1) % arms][1].slice()]);   // and across, here and there
      out.stars.push({ at: [x, y], lines });
    }
    out.of = of; return (rec._shards = out);
  }
  let pit = null;
  // The paper round the map goes last, from the map outwards: the whole screen, cut up once for
  // its size. Each: { q: corners, c: its middle }
  function panes(W, H) {
    if (panes.of === W + ',' + H) return panes.all;
    let n = 0; const rnd = () => own(++n * 0.917 + 33), all = [[[0, 0], [W, 0], [W, H], [0, H]]];
    while (all.length < 90) {
      let big = 0; all.forEach((p, i) => { if (area(p) > area(all[big])) big = i; });
      const p = all[big], v = p[Math.floor(rnd() * p.length)], c = middle(p), two = split(p, c[0] + (v[0] - c[0]) * 0.3 * rnd(), c[1] + (v[1] - c[1]) * 0.3 * rnd(), Math.atan2(c[1] - v[1], c[0] - v[0]) + (rnd() - 0.5) * 0.7);
      if (two.length < 2) break;
      all.splice(big, 1, ...two);
    }
    panes.of = W + ',' + H; return (panes.all = all.map((q) => ({ q, c: middle(q) })));
  }
  function shatter(env, rec, size, down, Z, going) {
    const { ctx: g, P, look, big } = env, W = innerWidth, H = innerHeight, hair = new Path2D(), sky = new Path2D(), falling = [], whole = [], dark = [], gaps = new Set(), rims = [];
    const add = (path, l) => { l.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]))); path.closePath(); };
    const all = shards(rec, size);
    all.stars.forEach((s, i) => {
      const to = 3 * ease(seg(down, 0.04 + 0.5 * i / all.stars.length, 0.12 + 0.5 * i / all.stars.length)); if (to <= 0) return;
      for (const l of s.lines) {
        let a = P(l[0][0], l[0][1], Z(l[0])); if (!a[2] || a[0] < -200 || a[1] < -200 || a[0] > W + 200 || a[1] > H + 200) continue;
        hair.moveTo(a[0], a[1]);
        for (let k = 1; k < l.length && k - 1 < to; k++) { const q = P(l[k][0], l[k][1], Z(l[k])), f = Math.min(1, to - k + 1); if (!q[2]) break; hair.lineTo(a[0] + (q[0] - a[0]) * f, a[1] + (q[1] - a[1]) * f); a = q; }
      }
    });
    const drop = (l, m, go, seed) => { const z = 1 - 0.8 * go * go, a = (own(seed + 21) - 0.5) * 3 * go * go, cs = Math.cos(a) * z, sn = Math.sin(a) * z, flat = 1 - 0.7 * go * own(seed + 9); return [l.map((q) => { const u = (q[0] - m[0]) * flat, v = q[1] - m[1]; return [m[0] + u * cs - v * sn, m[1] + u * sn + v * cs + 70 * go * go * big]; }), 1 - go * go]; };
    for (const c of all) {
      if (down < 0.16 * c.far) continue;   // the cracks run right across in the first few seconds, and it holds, for a while
      const m = P(c.c[0], c.c[1], Z(c.c)); if (!m[2]) continue;
      const l = []; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, ok = true;
      for (const v of c.p) { const q = P(v[0], v[1], Z(v)); if (!q[2]) { ok = false; break; } l.push(q); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      if (!ok || x1 < 0 || x0 > W || y1 < 0 || y0 > H) continue;
      const start = 0.3 + 0.34 * c.far + 0.24 * own(c.seed + 77), late = 0.36 * own(c.seed + 55), go = Math.max(c.held || own(c.seed + 87) > 0.8 ? 0 : seg(down, start, start + 0.13), seg(going, late, late + 0.14)), wide = 9 * big * seg(down, 0.14 + 0.3 * c.far, 1.05) ** 1.4;
      // each corner drawn in by its own amount, so a gap runs from nothing to wide, as when a pane has slipped
      const kept = l.map((q, i) => { const dx = m[0] - q[0], dy = m[1] - q[1], r = Math.hypot(dx, dy) || 1, by = Math.min(r * 0.45, wide * own(c.seed * 7 + i) ** 1.6) / r; return [q[0] + dx * by, q[1] + dy * by]; });
      if (go > 0) {   // it drops away from you, turning, into the dark
        dark.push(l);
        if (go < 1) falling.push(drop(kept, m, go, c.seed));
        for (let i = 0; i < 3; i++) { const v = l[Math.floor(own(c.seed * 5 + i) * l.length)], f = 0.75 * own(c.seed * 9 + i); sky.rect(m[0] + (v[0] - m[0]) * f, m[1] + (v[1] - m[1]) * f, 1.4 * big, 1.4 * big); }   // (and there are stars down there)
      } else { if (wide > 0.3) l.forEach((q, i) => { const j = (i + 1) % l.length; const o = [q, l[j], kept[j], kept[i]]; dark.push(o); gaps.add(o); }); rims.push(kept); whole.push(l); }
    }
    g.lineJoin = 'miter'; g.miterLimit = 2;
    // (piece by piece: as one shape, all over the screen, it takes a browser several times as long)
    const each = (l, how) => { for (const q of l) { g.beginPath(); add(g, q); g[how](); } };
    const edge = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => P(u * size[0] / 2 / DEG, v * size[1] / 2 / DEG, 0)), paper = [], split_ = [];
    if (going >= 0.5 && edge.every((q) => q[2])) { dark.length = 0; dark.push(edge); }   // (every piece is on its way: one hole, the size of the map)
    if (going > 0.3) panes(W, H).forEach(({ q, c }, i) => {
      const far = Math.hypot(c[0] - W / 2, c[1] - H / 2) / Math.hypot(W / 2, H / 2), start = 0.5 + 0.26 * far + 0.1 * own(i + 610), go = seg(going, start, start + 0.14);
      if (going > 0.3 + 0.2 * far) split_.push(q);
      if (go <= 0) return;
      dark.push(q); if (go < 1) paper.push(drop(q, c, go, i + 640));
      for (let k = 0; k < 2; k++) sky.rect(c[0] + 120 * (own(i * 3 + k) - 0.5), c[1] + 120 * (own(i * 5 + k) - 0.5), 1.4 * big, 1.4 * big);
    });
    // the dark, on a canvas of its own, so what's down in it only shows through the holes: some
    // stars, and the sign, a long way under the map (so it moves against it as you turn)
    const k = g.getTransform().a || 1, pw = Math.round(W * k), ph = Math.round(H * k);
    if (!pit) pit = document.createElement('canvas');
    const v = pit.getContext('2d'); if (pit.width !== pw || pit.height !== ph) { pit.width = pw; pit.height = ph; } else { v.setTransform(1, 0, 0, 1, 0, 0); v.globalCompositeOperation = 'source-over'; v.globalAlpha = 1; v.clearRect(0, 0, pw, ph); }
    v.setTransform(k, 0, 0, k, 0, 0); v.fillStyle = v.strokeStyle = look.ui.hi; v.lineWidth = 1; for (const q of dark) { v.beginPath(); add(v, q); v.fill(); if (!gaps.has(q)) v.stroke(); }
    v.globalCompositeOperation = 'source-atop'; v.fillStyle = '#e9c84e'; v.globalAlpha = 0.8 * down; v.fill(sky);
    const least = Math.min(size[0], size[1]), wide = least * 0.34 / DEG, under = -least * 0.12, a0 = P(0, 0, under), b0 = P(wide, 0, under);
    // (at the last it comes up, and turns to face you, wherever you are over the map)
    const up = seg(going, 0.35, 1) ** 2 * (3 - 2 * seg(going, 0.35, 1)), near = Math.min(W, H) * 0.29, face = ([x, y]) => { const p = up < 1 ? P(x * wide, 0.1 * wide - y * wide, under) : [0, 0, true], u = W / 2 + x * near, w = H * 0.47 + y * near; return [p[0] + (u - p[0]) * up, p[1] + (w - p[1]) * up, p[2]]; };
    if (a0[2] && b0[2]) { v.globalAlpha = 0.95 * seg(down, 0.25, 0.7); pen(v, ink(0.74 + 0.26 * seg(down, 0.3, 0.75), seg(down, 0.75, 0.97)), face, '#e0bc43', look.ui.hi, Math.max(0.8, (Math.hypot(a0[0] - b0[0], a0[1] - b0[1]) * (1 - up) + near * up) * 0.007), 0.85); }
    g.globalAlpha = 1; g.drawImage(pit, 0, 0, W, H);
    g.strokeStyle = look.ui.hi; g.lineWidth = 0.9 * big; g.globalAlpha = 0.8; each(whole, 'stroke'); g.globalAlpha *= 1 - seg(going, 0.2, 0.5); g.stroke(hair);
    g.save(); g.translate(0.9 * big, 0.9 * big); g.strokeStyle = '#fffbe6'; g.lineWidth = 0.8 * big; g.globalAlpha = 0.6; each(rims, 'stroke'); g.restore();
    if (split_.length) {   // (only outside the map: inside it, it's gone already)
      g.save(); if (edge.every((q) => q[2])) { const out = new Path2D(); out.rect(0, 0, W, H); add(out, edge); g.clip(out, 'evenodd'); g.strokeStyle = look.ui.hi; g.lineWidth = 0.9 * big; g.globalAlpha = 0.8; each(split_, 'stroke'); for (const [l, a] of paper) { g.globalAlpha = a; g.fillStyle = look.ui.bg; each([l], 'fill'); } }
      g.restore();
    }
    for (const [l, a] of falling) { const p = new Path2D(); add(p, l); g.globalAlpha = a; g.fillStyle = look.ui.bg; g.fill(p); g.strokeStyle = '#fffbe6'; g.stroke(p); }
    g.globalAlpha = 1;
  }

  // ---------- the writing ----------
  // Round and round the map, outside its edge, in a hand nobody can read: words of a few
  // strokes, in the order they're written. Metres from the map's middle.
  // Nobody can read most of it. From the second time round there's something said, here and
  // there, for whoever goes in close. HAND: how each letter is written, without lifting: x (0
  // to 4) and height (4 is the line, c the tallest), point by point
  const HAND = { a: '48180614344844', b: '0c0434463807', c: '4818061444', d: '47180614454c44', e: '06463818061444', f: '4b2c1a141838', g: '481806144548412001', h: '0c0407284744', i: '181424', k: '0c0406381644', l: '1c1424', m: '08040718272427384744', n: '080407284744', o: '2806244628', p: '08000728462405', r: '0804072848', s: '481807453404', t: '1c183818152444', u: '080524454844', v: '082448', w: '0814273448', y: '08244810' };
  const SAID = ['it is only the paper', 'have you seen the yellow sign', 'he was here before the map', 'do not read the second act', 'the coast has moved', 'you turned the page yourself', 'no mask', 'strange is the night', 'we have kept your seat', 'there were two moons in it when i drew this'];
  function writing(size) {
    if (writing.of === size.join()) return writing.words;
    const words = [], hx = size[0] / 2, hy = size[1] / 2;
    let n = 0; const rnd = () => own(++n * 0.731 + 9);
    for (let ring = 0; ring < 6; ring++) {
      const o = 1500 + ring * 1650, sides = [[[-hx - o, hy + o], [hx + o, hy + o]], [[hx + o, hy + o], [hx + o, -hy - o]], [[hx + o, -hy - o], [-hx - o, -hy - o]], [[-hx - o, -hy - o], [-hx - o, hy + o]]];
      for (const [[ax, ay], [bx, by]] of sides) {
        const long = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / long, uy = (by - ay) / long;
        for (let at = 0; at < long - 3000;) {
          const say = ring && own(ring * 50 + words.length) < 0.045 ? SAID[Math.floor(own(words.length + ring) * SAID.length)] : '';
          if (say && at + say.length * 560 < long - 3000) {
            for (const w of say.split(' ')) {
              const pts = [];
              for (const c of w) { const h = HAND[c]; for (let k = 0; k < h.length; k += 2) { const u = at + h[k] * 95 + 50 * rnd(), v = (parseInt(h[k + 1], 16) - 4) * 108 + 50 * rnd(); pts.push([(ax + ux * u - uy * v) / DEG, (ay + uy * u + ux * v) / DEG]); } at += 520; }
              words.push(pts); at += 480;
            }
            continue;
          }
          const letters = 2 + Math.floor(rnd() * 6), pts = [], put = (u, v) => pts.push([(ax + ux * u - uy * v) / DEG, (ay + uy * u + ux * v) / DEG]);
          for (let k = 0; k < letters; k++) {
            const w = 380 + 220 * rnd(), tall = rnd() < 0.24 ? 1050 : rnd() < 0.14 ? -620 : 420 + 140 * rnd();
            put(at, 0); put(at + w * 0.62, tall); put(at + w * (0.3 + 0.3 * rnd()), tall * 0.45); at += w; put(at, 60 * rnd());
          }
          words.push(pts); at += 520 + 500 * rnd();
        }
      }
    }
    writing.of = size.join(); return (writing.words = words);
  }

  // Those lost, from the i-th to the n-th: a black star each, rising, and a line through each
  // player's own, till they've had their time. links: where each player's line has got to. Risen, they go on the page that's kept
  let settled = 0, links = new Map();
  function upThere({ P, E, raised, gh }, s, up) {   // where one is on the screen, risen this far
    if (s.h === undefined) s.h = gh(s.lon, s.lat);
    return P(s.lon, s.lat, ((raised ? Math.max(s.alt, s.h) : Math.max(0, s.alt - s.h)) + (E ? up : 0)) * E);
  }
  // The picked player's own, all of them, however long ago: their constellation, over the rest.
  // One star is drawn and stamped, and each line's by itself: some have hundreds
  let mark = null, markKey = '';
  function starMark(k, col, paper) {
    const key = [k, col, paper].join(); if (key === markKey) return mark;
    markKey = key; mark = document.createElement('canvas'); mark.width = mark.height = Math.ceil(24 * k);
    const g = mark.getContext('2d'); g.scale(k, k); g.translate(12, 12); g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = paper; g.fillStyle = col;
    g.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, w = (i & 1 ? 0.3 : i % 4 ? 0.62 : 1) * 9; g[i ? 'lineTo' : 'moveTo'](Math.sin(a) * w, -Math.cos(a) * w); }   // (eight points, long and short by turns)
    g.closePath(); g.stroke(); g.fill(); return mark;
  }
  function constellation(env, rec, pilot) {
    const { ctx: g, t, look, big } = env, W = innerWidth, H = innerHeight, l = lost(rec), n = before(l, t), at = [], lines = [], had = new Set(), paper = look.dark ? look.ui.hi : look.ui.bg, col = look.dark ? '#62d2c2' : look.selected;
    let p = null;
    for (let i = 0; i < n; i++) {
      const s = l[i], age = t - s.t; if (s.by !== pilot) continue;
      const q = upThere(env, s, ease(age / RISES) * HIGH), to = ease(age / 4); if (!q[2]) { p = null; continue; }
      const cell = Math.round(q[0] / 3) * 8192 + Math.round(q[1] / 3), seen = had.has(cell);   // (as in stars())
      if (p && Math.hypot(q[0] - p[0], q[1] - p[1]) > 3 && !(Math.max(p[0], q[0]) < 0 || Math.min(p[0], q[0]) > W || Math.max(p[1], q[1]) < 0 || Math.min(p[1], q[1]) > H)) lines.push([p[0], p[1], p[0] + (q[0] - p[0]) * to, p[1] + (q[1] - p[1]) * to]);
      p = q;
      if (!seen && q[0] > -20 && q[1] > -20 && q[0] < W + 20 && q[1] < H + 20) { had.add(cell); at.push([q[0], q[1], ease(age / 2) * (s.kind === 'air' || s.kind === 'heli' || s.kind === 'sea' ? 1 : 0.75)]); }
    }
    if (!at.length && !lines.length) return;
    const rule = (c, w, a) => { g.strokeStyle = c; g.lineWidth = w * big; g.globalAlpha = a; for (const [x, y, u, v] of lines) { g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); } };
    g.save(); g.lineCap = 'butt'; rule(paper, 3.5, 0.5); rule(col, 1.5, 0.9);
    const m = starMark((g.getTransform().a || 1) * big, col, paper); g.globalAlpha = 1;
    for (const [x, y, k] of at) { const w = 24 * big * k; g.drawImage(m, x - w / 2, y - w / 2, w, w); }
    g.restore();
  }
  function stars(g, env, rec, i, n, d, prior) {
    const { P, E, raised, gh, t, look, big } = env, W = innerWidth, H = innerHeight, l = lost(rec), sheet = starSheet(g.getTransform().a || 1, big, look.ui.hi), c = sheet.cell, small = [], large = [], had = new Set();
    let lines = new Path2D(), some = 0; g.strokeStyle = look.ui.hi; g.lineWidth = 0.8; g.globalAlpha = 0.16 + 0.2 * d;
    for (i = Math.max(i, before(l, t - STAR_LIFE)); i < n; i++) {
      const s = l[i], age = t - s.t, fade = Math.min(1, (STAR_LIFE - age) / FADES), up = ease(age / RISES) * HIGH, big_ = s.kind === 'air' || s.kind === 'heli' || s.kind === 'sea';
      const q = upThere(env, s, up);
      if (!q[2]) { if (s.by) prior.delete(s.by); continue; }
      const cell = (Math.round(q[0] / 3) * 8192 + Math.round(q[1] / 3)) * 2 + (big_ ? 1 : 0);   // (one on top of another isn't drawn: there can be thousands, on a few airbases)
      if (q[0] > -20 && q[1] > -20 && q[0] < W + 20 && q[1] < H + 20 && !had.has(cell)) { if (fade === 1) had.add(cell); (big_ ? large : small).push(q[0], q[1], ease(age / 2), i % 48, fade); }
      if (s.by) {   // (a line goes with the older of its two)
        const p = prior.get(s.by), to = ease(age / 4); q[3] = fade; prior.set(s.by, q);
        if (p && p[3] < 1) { const a = g.globalAlpha; g.globalAlpha = a * Math.max(0, p[3]); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + (q[0] - p[0]) * to, p[1] + (q[1] - p[1]) * to); g.stroke(); g.globalAlpha = a; }
        else if (p) { lines.moveTo(p[0], p[1]); lines.lineTo(p[0] + (q[0] - p[0]) * to, p[1] + (q[1] - p[1]) * to); if (++some % 12 === 0) { g.stroke(lines); lines = new Path2D(); } }
      }
    }
    g.stroke(lines);
    [small, large].forEach((l, row) => { for (let j = 0; j < l.length; j += 5) { g.globalAlpha = (row ? 0.72 : 0.4) * l[j + 4]; const w = CELL * big * l[j + 2]; g.drawImage(sheet, l[j + 3] * c, (1 - row) * c, c, c, l[j] - w / 2, l[j + 1] - w / 2, w, w); } });
    g.globalAlpha = 1;
  }

  let layer = null, wornKey = '';
  function wear(env, rec, m, d, down, last, dpr) {
    const { P, E, raised, gh, t, look } = env, W = innerWidth, H = innerHeight, ink = look.ui.hi;
    if (!layer) layer = document.createElement('canvas');
    const g = layer.getContext('2d'), lw = Math.round(W * dpr), lh = Math.round(H * dpr);
    if (layer.width !== lw || layer.height !== lh) { layer.width = lw; layer.height = lh; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, lw, lh); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineCap = 'butt'; g.lineJoin = 'bevel';
    const words = writing(m), wrote = words.length * Math.min(1, 0.55 * seg(d, 0.16, 1) ** 1.5 + 0.45 * last);
    g.strokeStyle = ink; g.globalAlpha = 0.34 + 0.3 * down; g.lineWidth = 0.9; g.beginPath();
    let some = 0;   // (a few words at a time, and a crack at a time below: see shatter())
    for (let i = 0; i < wrote; i++) {
      const w = words[i], q0 = P(w[0][0], w[0][1], 0);
      if (!q0[2] || q0[0] < -150 || q0[1] < -80 || q0[0] > W + 150 || q0[1] > H + 80) continue;
      const upTo = Math.ceil(w.length * Math.min(1, wrote - i)); g.moveTo(q0[0], q0[1]);
      for (let k = 1; k < upTo; k++) { const q = P(w[k][0], w[k][1], 0); if (q[2]) g.lineTo(q[0], q[1]); }
      if (++some % 12 === 0) { g.stroke(); g.beginPath(); }
    }
    g.stroke();

    // the cracks: a hair at first, with a lip of paper along it that catches the light
    const Z = (p) => { if (!raised) return 0; if (p[2] === undefined) p[2] = gh(p[0], p[1]); return p[2] * E; }, on = (q) => q[2] && q[0] > -300 && q[1] > -300 && q[0] < W + 300 && q[1] < H + 300;
    const all = [];
    const run = (arms, to) => arms.forEach((arm) => {
      const { p, s } = arm, fine = new Path2D();
      if (s[0] >= to) return;
      let a = P(p[0][0], p[0][1], Z(p[0]));
      if (!on(a)) return;
      all.push(fine); fine.moveTo(a[0], a[1]);
      for (let i = 1; i < p.length && s[i - 1] < to; i++) {
        const f = Math.min(1, (to - s[i - 1]) / (s[i] - s[i - 1])), e = P(p[i][0], p[i][1], Z(p[i]));
        if (!e[2]) return;
        const x = a[0] + (e[0] - a[0]) * f, y = a[1] + (e[1] - a[1]) * f; fine.lineTo(x, y);
        a = e;
      }
    });
    for (const c of cracks(rec, m)) { const age = t - c.t; if (age > 0) run(c.arms, 0.14 * ease(age / 1.5) + 0.34 * seg(age, 5, 900) * (0.5 + 0.5 * d)); }
    for (const c of edges(m)) if (d > c.at) run(c.arms, 0.75 * Math.sqrt((d - c.at) / (1.05 - c.at)));
    g.save(); g.translate(0.9, 1); g.strokeStyle = 'rgb(255, 250, 226)'; g.globalAlpha = 0.6; g.lineWidth = 1; for (const c of all) g.stroke(c); g.restore();
    g.globalAlpha = 0.42 + 0.1 * d; g.lineWidth = 0.7 + 0.25 * d; for (const c of all) g.stroke(c);
    settled = before(lost(rec), t - RISES); links = new Map(); stars(g, env, rec, 0, settled, d, links);
  }

  // ---------- the curtain ----------
  // From a toy theatre: printed on card in flat red and brass, each with one darker tone for
  // its shade, the folds put in by hand in ink, and cut out with scissors, so that the card
  // shows at its edges. Four stiff widths, two a side, each cut across at the lower third: eight
  // pieces, which the cords draw open at the cut, and then pull off
  const RED = '#a23f2e', REDDER = '#74281f', BRASS = '#cda550', BRASSY = '#96702f', INK = '#24180c', CARD = '#efe4c4';
  // One piece, wide across, from up above the top of the screen; way: 1 for the left side of the
  // stage, -1 for the right; seed: which piece it is, no two being alike. Returns { trace, down }, to cut
  // it with: lines through points, and points down the cloth at u (0 to 1) of the way across
  function drape(g, across, H, up, way, seed) {
    const R = (n) => own(seed * 23.3 + n * 1.618), n = Math.max(3, Math.round(across / 78)), size = Math.max(0.75, Math.min(1.4, H / 900)), hem = H * 0.93;
    const cuts = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 0 : i === n ? 1 : (i + (R(i) - 0.5) * 0.7) / n)), snip = (y, r) => 0.9 * Math.sin(y / 61 + r) + 0.5 * Math.sin(y / 23 + r * 2), X = (u, y) => { const x = across * u + snip(y, seed) * u + snip(y, seed + 2) * (1 - u); return way > 0 ? x : across - x; };
    const fold = (i, f) => cuts[i] + (i && i < n ? (0.1 * Math.sin(f * 4 + R(i + 40) * 6) + (R(i + 60) - 0.5) * 0.55 * Math.max(0, f) ** 1.5) / n : 0), gap = (i) => cuts[i + 1] - cuts[i];
    const foot = (u) => { let i = 0; while (i < n - 1 && u > fold(i + 1, 0.93)) i++; const a = fold(i, 0.93), q = clamp((u - a) / (fold(i + 1, 0.93) - a)); return hem + size * (9 + 9 * R(i + 80)) * Math.sin(q * Math.PI) ** 0.8; };   // (the hem hangs in a scallop at each fold)
    const at = (u, off) => { const y = foot(u) - off * size; return [X(u, y), y]; }, M = 90;
    const trace = (pts) => { const l = new Path2D(); pts.forEach((q, i) => l[i ? 'lineTo' : 'moveTo'](q[0], q[1])); return l; };
    const down = (u, y0, y1, N = 22) => Array.from({ length: N + 1 }, (_, i) => { const y = y0 + (y1 - y0) * i / N; return [X(u(y / H), y), y]; });
    const row = (off, a = 0, b = 1, N = M) => Array.from({ length: N + 1 }, (_, i) => at(a + (b - a) * i / N, off));
    // a pen's stroke down the cloth: pressed harder here and there, and lifted at its ends
    const pen = (u, y0, y1, wide, r) => { const l = down(u, y0, y1), k = (i) => wide * size * (0.55 + 0.45 * Math.sin(i * 0.7 + r * 9)) * Math.min(1, (i + 0.4) / 3, (l.length - 0.6 - i) / 3) / 2; g.fill(trace([...l.map((q, i) => [q[0] - k(i), q[1]]), ...l.map((q, i) => [q[0] + k(i), q[1]]).reverse()])); };
    const outline = trace([...down(() => 1, -up, foot(1), 60), ...row(0).reverse(), ...down(() => 0, -up, foot(0), 60).reverse()]); outline.closePath();
    g.save(); g.lineJoin = 'round'; g.lineCap = 'butt';
    g.save(); g.translate(13 * size * way, 11 * size); g.fillStyle = 'rgba(36,24,12,0.34)'; g.fill(outline); g.restore();   // its shadow: card's, so hard
    g.strokeStyle = INK; g.lineWidth = 11 * size; g.stroke(outline); g.strokeStyle = CARD; g.lineWidth = 8.6 * size; g.stroke(outline); g.fillStyle = RED; g.fill(outline);
    // the shade down one side of each fold, hatched off into the light, and ink where it's deepest
    const deep = [];
    for (let i = way > 0 ? 0 : 1; i < (way > 0 ? n : n + 1); i++) {
      const wide = way > 0 ? gap(i) : gap(i - 1), r = R(i + 100), s = (f) => wide * (0.24 + 0.2 * r) * (0.72 + 0.28 * Math.sin(f * 5 + r * 7)) * (1.25 - 0.45 * f), e = foot(fold(i, 0.93)) - 50 * size;
      deep.push([i, s]); g.fillStyle = REDDER; g.fill(trace([...down((f) => fold(i, f), -up, e + 30), ...down((f) => fold(i, f) + way * s(f), -up, e + 30).reverse()]));
      g.strokeStyle = INK; g.lineWidth = 1.15 * size; const from = H * (0.02 + 0.3 * R(i + 120)), to = H * (0.5 + 0.34 * R(i + 140)), l = new Path2D();
      for (let y = from, j = 0; y < to; y += 10 * size, j++) { const f = y / H, u = fold(i, f) + way * s(f), end = Math.min(1, (y - from) / 90, (to - y) / 90), long = wide * (0.1 + 0.16 * own(i * 31 + j)) * end; l.moveTo(X(u - way * s(f) * 0.45 * end, y), y); l.quadraticCurveTo(X(u + way * long * 0.4, y), y + 1.5 * size, X(u + way * long, y), y + 6 * size); }
      g.stroke(l); g.fillStyle = INK;
      if (r > 0.35) { const a = H * 0.5 * R(i + 160) - 20, b = a + H * (0.35 + 0.4 * r); g.fill(trace([...down((f) => fold(i, f), a, Math.min(b, e)), ...down((f) => fold(i, f) + way * s(f) * 0.42 * Math.sin(clamp((f * H - a) / (Math.min(b, e) - a)) * Math.PI) ** 0.7, a, Math.min(b, e)).reverse()])); }
      pen((f) => fold(i, f), -up, e, 3.6, r);
      if (wide * across > 46) pen((f) => fold(i, f) + way * wide * (0.66 + 0.06 * Math.sin(f * 6 + r * 5)), H * 0.55 * R(i + 180) - 10, Math.min(e, H * (0.55 + 0.4 * R(i + 200))), 1.7, r + 0.3);
    }
    // the trim: a brass band with red lozenges, and a fringe
    const strip = (top, low, a = 0, b = 1, N = M) => trace([...row(top, a, b, N), ...row(low, a, b, N).reverse()]);
    g.fillStyle = BRASS; g.fill(strip(50, 0)); g.fillStyle = BRASSY; for (const [i, s] of deep) { const u = fold(i, 0.93), v = clamp(u + way * s(0.93)); g.fill(strip(50, 0, Math.min(u, v), Math.max(u, v), 6)); }
    const z = Math.round(across / (25 * size)), loz = new Path2D(), thread = new Path2D(), m = Math.round(across / (6.2 * size));
    for (let i = 0; i < z; i++) { [[0.12, 34], [0.5, 43.5], [0.88, 34], [0.5, 24.5]].forEach(([d, up], j) => { const q = at((i + d) / z, up + 1.6 * (own(i * 5 + j) - 0.5)); loz[j ? 'lineTo' : 'moveTo'](q[0], q[1]); }); loz.closePath(); }
    for (let i = 1; i < m; i++) { const u = (i + 0.5 * (own(i * 3) - 0.5)) / m, a = at(u, 16), b = at(u, 1 + 5 * own(i * 7)); thread.moveTo(a[0], a[1]); thread.lineTo(b[0], b[1]); }
    g.fillStyle = RED; g.fill(loz); g.strokeStyle = INK; g.lineWidth = 1.3 * size; g.stroke(loz); g.lineWidth = 1.1 * size; g.stroke(thread);
    for (const [off, k] of [[50, 2.2], [46, 0.9], [21, 0.9], [17, 2]]) { g.lineWidth = k * size; g.stroke(trace(row(off))); }
    g.restore(); return { trace, down, size };
  }
  // Each width drawn once for a screen's size, and cut in two. The lower piece goes on up behind the
  // upper, so that there's card behind the cut however far it's opened; an inner one no further than the upper
  // hides, as the outer width is behind them both. pose(inner, way): how each is
  // held, { tie (0 hanging, to 1 drawn open), rock (radians), out (px it's been pulled) }: drawn open,
  // the upper swings out at its foot, and the lower hangs from the same corner, its foot swung back in.
  // Returns, for each side, where the cord's tied to the inner one, and the outline of all of it
  const CUT = 0.66, BEHIND = 0.5, OPEN = 0.25;   // of the screen's height; and of its width, how far the cut's drawn
  let cards = null;
  function drapes(g, W, H, pose) {
    const k = g.getTransform().a || 1, of = [W, H, k].join(), half = W / 2, up = H * 0.35, PAD = 34, spans = [[-60, half * 0.57 + 60], [half * 0.48, half * 0.52 + 7]];   // (from, wide: they overlap a little)
    const most = Math.min(0.6, Math.asin(Math.min(0.565, OPEN * W / (H * (CUT + 0.14))))), letDown = (a) => (0.93 - CUT) * H * (1 / Math.cos(a) - 1);   // how far an upper piece turns; and how much a lower one's let down, for its hem to be on the floor still
    const sheet = (wide, y0, y1) => { const c = document.createElement('canvas'); c.width = Math.ceil((wide + 2 * PAD) * k); c.height = Math.ceil((y1 - y0) * k); const q = c.getContext('2d'); q.setTransform(k, 0, 0, k, PAD * k, -y0 * k); return [c, q]; };
    if (!cards || cards.of !== of) {
      cards = { of, all: [0, 1].flatMap((inner) => [1, -1].map((way, i) => {
        const wide = spans[inner][1], seed = 1 + inner * 2 + i, [whole, q] = sheet(wide, -up, H), { trace, down, size } = drape(q, wide, H, up, way, seed), low = H * (CUT - BEHIND);
        // the cut: scissors, so not quite straight, nor quite level
        const cut = Array.from({ length: 31 }, (_, n) => { const u = n / 30; return [(way > 0 ? u : 1 - u) * wide, H * CUT + size * ((own(seed * 7) - 0.5) * 16 * (1 - u) + 1.6 * Math.sin(u * 7 + seed) + 0.8 * Math.sin(u * 19 + seed * 3))]; });
        const all = [[-PAD, wide + PAD], [wide + PAD, -PAD]][way > 0 ? 0 : 1], ends = (y) => [[all[1], y], [all[0], y]], line = [[all[0], cut[0][1]], ...cut, [all[1], cut[30][1]]];
        const [top, a] = sheet(wide, -up, H * CUT + 30 * size), edge = trace(cut); a.lineJoin = 'round';
        a.fillStyle = 'rgba(36,24,12,0.34)'; a.fill(trace([...cut.map(([x, y]) => [x + 13 * size * way, y - 2]), ...cut.map(([x, y]) => [x + 13 * size * way, y + 13 * size]).reverse()]));   // (its shadow, on the piece under it)
        for (const [c, l] of [[INK, 11], [CARD, 8.6]]) { a.strokeStyle = c; a.lineWidth = l * size; a.stroke(edge); }
        a.save(); a.clip(trace([...line, ...ends(-up)])); a.drawImage(whole, -PAD, -up, whole.width / k, whole.height / k); a.restore();
        const [foot, b] = sheet(wide, low, H); b.save();
        if (inner) {   // up to where the upper's cut is, drawn right open: in from its outer corner, and that's an edge too
          const X = (d) => (way > 0 ? wide - d : d), a2 = most * 1.95 + 0.06, y = H * CUT, drop = letDown(most * 0.95), tip = [X(wide * Math.cos(a2)), y - drop - wide * Math.sin(a2)], side = trace([[X(wide), y + 4], tip]);
          for (const [c, l] of [[INK, 11], [CARD, 8.6]]) { b.strokeStyle = c; b.lineWidth = l * size; b.stroke(side); }
          b.clip(trace([[X(wide + PAD), H], [X(wide + PAD), y + 4], [X(wide), y + 4], tip, [X(0), y - drop], [X(-PAD), y - drop], [X(-PAD), H]]));
        }
        b.drawImage(whole, -PAD, -up, whole.width / k, whole.height / k); b.restore();
        const box = (y0, y1) => { const p = trace([...down(() => 1, y0, y1), ...down(() => 0, y0, y1).reverse()]); p.closePath(); return p; };
        return { inner, way, wide, x: way > 0 ? spans[inner][0] : W - spans[inner][0] - wide, top: { c: top, y: -up, edge: box(-up, H * CUT) }, foot: { c: foot, y: low, edge: box(inner ? H * CUT : low, H * 0.94) } };
      })) };
    }
    const sides = { 1: { edge: new Path2D(), way: 1 }, [-1]: { edge: new Path2D(), way: -1 } }, DEGS = 180 / Math.PI;
    const put = cards.all.map((q) => {
      const { tie, rock, out } = pose(q.inner, q.way), turn = most * tie * (q.inner ? 1 : 0.9) + rock, back = most * tie * 0.95 - rock * 1.6, px = q.x + q.wide / 2, py = -H * 0.14, x = q.way > 0 ? q.x + q.wide : q.x, y = H * CUT;
      const top = new DOMMatrix().translateSelf(px - q.way * (out + 0.06 * W * tie), py).rotateSelf(q.way * turn * DEGS).translateSelf(-px, -py), at = top.transformPoint({ x, y });
      const foot = new DOMMatrix().translateSelf(at.x, at.y).rotateSelf(-q.way * back * DEGS).translateSelf(-x, -y + letDown(back));
      if (q.inner) Object.assign(sides[q.way], { x: at.x, y: at.y });
      return { q, top, foot };
    });
    // the inner width is in front of the outer, both pieces of it, and each upper piece in front of its lower
    for (const p of put) for (const which of ['foot', 'top']) {   // (the outer ones come first in it)
      const c = p.q[which], m = p[which]; g.save(); g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.drawImage(c.c, p.q.x - PAD, c.y, c.c.width / k, c.c.height / k); g.restore();
      sides[p.q.way].edge.addPath(c.edge, m.translate(p.q.x, 0));
    }
    return [sides[1], sides[-1]];
  }
  // One side's cord: from the wall, round the cloth at x, y, and the tassel it ends in, printed and
  // inked the same way. k: how big; edge: the cloth, for their shadow to fall on; taut: 0 hanging to 1
  function cord(g, x, y, way, k, sway, edge, taut) {
    const from = way > 0 ? -12 : innerWidth + 12, long = Math.abs(x - from), at = (f) => [from + (x - from) * f, y - 46 * k * (1 - f) + 24 * k * (1 - 1.1 * taut) * Math.sin(f * Math.PI)];
    const run = (dx, dy, w, c) => { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); for (let i = 0; i <= 30; i++) { const [u, v] = at(i / 30); g[i ? 'lineTo' : 'moveTo'](u + dx * k, v + dy * k); } g.stroke(); };
    const skirt = () => { g.beginPath(); g.moveTo(-9, 41); g.quadraticCurveTo(-12, 64, -17, 90); for (let i = 0; i <= 8; i++) g.lineTo(-17 + 4.25 * i, 92 + 6 * own(i * 3 + 1)); g.quadraticCurveTo(12, 64, 9, 41); g.closePath(); };
    g.save(); g.lineJoin = 'round'; g.lineCap = 'butt';
    g.save(); g.clip(edge); run(way * 3, 10, 15, REDDER); g.translate(x + way * 7 * k, y + 9 * k); g.rotate(sway); g.scale(k, k); g.fillStyle = REDDER; g.beginPath(); g.arc(0, 26, 12, 0, TAU); g.fill(); skirt(); g.fill(); g.restore();
    run(0, 0, 17, INK); run(0, 0, 13, BRASS); run(0, 4, 5, BRASSY);
    g.fillStyle = INK; g.beginPath(); const n = Math.max(3, Math.round(long / (11 * k)));   // its twist, each a flick of the pen
    for (let i = 0; i < n; i++) { const [u, v] = at((i + 0.5) / n), h = way * k, d = 1.1 + 0.9 * own(i * 5); g.moveTo(u - 6 * h, v - 6.5 * k); g.quadraticCurveTo(u + (1 + d) * h, v - 1.5 * k, u + 6 * h, v + 6.5 * k); g.quadraticCurveTo(u + (1 - d) * h, v + 1.5 * k, u - 6 * h, v - 6.5 * k); }
    g.fill();
    g.translate(x, y); g.rotate(sway); g.scale(k, k); g.strokeStyle = INK; g.lineWidth = 2.2;
    // a part of the tassel: flat, its right side in the darker brass, inked round
    const part = (shape, split) => { shape(); g.fillStyle = BRASS; g.fill(); g.save(); g.clip(); g.fillStyle = BRASSY; g.beginPath(); split(); g.fill(); g.restore(); shape(); g.stroke(); };
    const lines = (w, f) => { g.lineWidth = w; g.beginPath(); f(); g.stroke(); g.lineWidth = 2.2; };
    part(skirt, () => { g.moveTo(3, 40); g.lineTo(6, 100); g.lineTo(30, 100); g.lineTo(30, 40); });
    lines(1.1, () => { for (let i = -4; i <= 4; i++) { g.moveTo(i * 1.9, 46); g.quadraticCurveTo(i * 2.6, 64, i * 3.7, 82 + 10 * own(i + 9)); } });
    part(() => { g.beginPath(); g.ellipse(0, 26, 11.5, 11.5, 0, 0, TAU); }, () => g.ellipse(9, 30, 9, 13, 0.3, 0, TAU));
    lines(1.2, () => { for (const i of [-6, -2, 3]) { g.moveTo(i * 0.5, 15.5); g.quadraticCurveTo(i * 1.6, 26, i * 0.7, 37); } });
    part(() => { g.beginPath(); g.rect(-10.5, 36, 21, 7); }, () => g.rect(3, 36, 9, 7));
    part(() => { g.beginPath(); g.ellipse(0, 3, 11, 10, 0, 0, TAU); }, () => g.ellipse(6, 10, 11, 7, 0.4, 0, TAU));
    lines(1.4, () => { for (const i of [-4, 1, 6]) { g.moveTo(-10, i - 1); g.quadraticCurveTo(1, i + 5, 10, i - 3); } });
    g.restore();
  }

  // ---------- the names of places ----------
  // Towns (towns.js) and the water. They begin with their own names, if they have any
  // (Heartland's cities do), and one at a time are struck out and called something
  // else: the places in the play. Airbases, which people navigate by, keep theirs.
  // Each: [how deep it is when it changes, what to]; the largest city has two
  const PLACES = ['HASTUR', 'YHTILL', 'ALAR', 'DEMHE', 'ALDONES', 'THE SHORE', 'NAOTALBA', 'THE HYADES'];
  const changes = (i) => (i < 0 ? [[0.52, 'LAKE OF HALI']] : i ? (PLACES[i - 1] ? [[0.56 + 0.035 * i, PLACES[i - 1]]] : []) : [[0.5, 'THE CITY'], [0.84, 'CARCOSA']]), CHANGING = 0.02;
  // What the town is called at depth d (see look.called in wire.js); i: which, largest first, or -1 for the water
  function called(name, i, d) {
    let now = name;
    for (const [at, to] of changes(i)) {
      const f = (d - at) / CHANGING; if (f <= 0) break;
      if (f < 0.6 && now) return { name: now, there: 1 - seg(f, 0.4, 0.6), struck: seg(f, 0, 0.35) };
      now = to; if (f < 1) return { name: now, there: seg(f, 0.6, 1) };
    }
    return { name: now };
  }
  // How far each change has got, in tenths: the names are only drawn again when this is different
  const renamed = (d) => { let k = 0; for (let i = -1; i <= PLACES.length; i++) for (const [at] of changes(i)) k += Math.round(10 * seg(d, at, at + CHANGING)); return k; };

  // ---------- beyond the edge ----------
  // A city on the far side of the map, that wasn't there: towers, coming up over the edge of
  // the page, and a moon that's in front of them. It stands in the ground, so it's behind you
  // if you turn round
  // Each: { x, w: half its width, h: how high, far: whether it's in the row behind, l: its outline }
  const TOWERS = Array.from({ length: 74 }, (_, i) => {
    const far = i < 40, n = far ? 40 : 34, x = -0.98 + 1.96 * ((far ? i : i - 40) + 0.8 * own(i + 5)) / n, near = Math.exp(-(((x - 0.12) / 0.42) ** 2)), w = 0.004 + 0.011 * own(i + 31) ** 2;
    const h = (0.035 + (0.05 + 0.13 * near) * own(i + 64) ** 1.3) * (far ? 1.25 : 0.85), lean = (own(i + 90) - 0.5) * 0.012, up = 0.7 + 0.2 * own(i + 12), l = [[-1, 0], [-1, up * 0.8]];
    // a step or two in, and then a spire, or a broken top
    if (own(i + 150) < 0.6) l.push([-0.72, up * 0.82], [-0.66, up], [-0.16, up + 0.03], [0, 1.12], [0.16, up + 0.03], [0.66, up], [0.72, up * 0.82]); else l.push([-0.7, up * 0.8], [-0.7, up], [-0.2, up - 0.04], [0.1, up + 0.05], [0.7, up + 0.02], [0.7, up * 0.74]);
    l.push([1, up * 0.72], [1, 0]);
    return { far, l: l.map(([u, v]) => [x + w * u + lean * v, h * v]) };
  });
  function city(env, m, risen, down) {
    if (risen <= 0) return;
    const { ctx: g, P, look } = env, X = m[0] / 2, Y = m[1] / 2, lat = (Y + 13000) / DEG, at = (x, z) => P(x * X / DEG, lat, z * Y), up = ease(risen);
    const a = at(-1, 0), b = at(1, 0), mid = at(0.1, 0), high = at(0.1, 0.2 * up);
    if (!a[2] || !b[2] || !mid[2] || mid[1] - high[1] < 2 || Math.max(a[1], b[1]) < -20 || Math.min(a[1], b[1]) > innerHeight + 400) return;
    const rows = [new Path2D(), new Path2D()], rgb = [1, 3, 5].map((i) => parseInt(look.ui.hi.slice(i, i + 2), 16)).join();
    for (const w of TOWERS) { const p = rows[w.far ? 0 : 1]; w.l.forEach(([x, z], i) => { const q = at(x, z * up); if (i) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); }); p.closePath(); }
    const row = (p, k) => { const f = g.createLinearGradient(mid[0], mid[1], high[0], high[1]); f.addColorStop(0, 'rgba(' + rgb + ', 0)'); f.addColorStop(0.55, 'rgba(' + rgb + ',' + k + ')'); g.fillStyle = f; g.fill(p); };   // (its feet are in the mist)
    row(rows[0], 0.14 + 0.1 * risen + 0.2 * down);
    const c = at(0.24, 0.03 + 0.1 * up), e = at(0.24, 0.063 + 0.1 * up), r = Math.hypot(c[0] - e[0], c[1] - e[1]), k = seg(risen, 0.35, 0.7);
    if (k > 0 && r > 1) { g.beginPath(); g.arc(c[0], c[1], r, 0, TAU); g.globalAlpha = 0.92 * k; g.fillStyle = look.ui.bg; g.fill(); g.globalAlpha = 0.3 * k; g.strokeStyle = look.ui.hi; g.lineWidth = 0.7; g.stroke(); g.globalAlpha = 1; }
    row(rows[1], 0.22 + 0.16 * risen + 0.25 * down);
  }
  // The guest: somebody standing outside the edge of the map, in the margin, never on it. Each
  // minute and a half somewhere else, and nearer. Only seen to be there if you look; in the
  // last pages at the far edge, over all of it
  const STAYS = 90;
  function guest(env, rec, m, d, down) {
    if (d < 0.5) return;
    const { ctx: g, P, t, look } = env, X = m[0] / 2, Y = m[1] / 2, n = Math.floor((t - rec.start) / STAYS), s = t - rec.start - n * STAYS;
    let a = 0.75 * Math.min(seg(s, 3, 9), 1 - seg(s, STAYS - 8, STAYS - 2)), x, y;
    if (down > 0) { x = -0.12 * X; y = Y + 3000; a = 0.9 * seg(down, 0.02, 0.15); } else {
      if (t > rec.end - lasts(rec) - 3) return;
      const f = own(n * 3 + 1) * 1.5 - 0.75, o = 14000 - 11000 * seg(d, 0.5, 0.95); [x, y] = [[f * X, Y + o], [-X - o, f * Y], [X + o, f * Y]][Math.floor(own(n + 400) * 3)];
    }
    const q = P(x / DEG, y / DEG, 0), e = P((x + 1000) / DEG, y / DEG, 0);
    if (a <= 0 || !q[2] || !e[2]) return;
    const h = Math.max(16, Math.min(260, Math.hypot(e[0] - q[0], e[1] - q[1]) / 1000 * X * 0.1)) * (1 + 0.9 * ease(down));
    if (q[0] < -h || q[0] > innerWidth + h || q[1] < 0 || q[1] > innerHeight + h) return;
    g.save(); g.translate(q[0], q[1]); g.scale(h, h); g.globalAlpha = a; g.fillStyle = look.ui.hi;
    // (too tall, and thin, the head bent to one side, no arms to be seen; what it wears is in rags to the ground)
    g.beginPath(); g.moveTo(-0.012, -1); g.bezierCurveTo(0.03, -1.01, 0.05, -0.95, 0.036, -0.885); g.bezierCurveTo(0.05, -0.86, 0.085, -0.85, 0.088, -0.76); g.bezierCurveTo(0.08, -0.5, 0.075, -0.3, 0.12, -0.02);
    for (let i = 1; i < 14; i++) g.lineTo(0.12 - 0.25 * i / 14, i & 1 ? -0.05 - 0.16 * own(i + 7) : 0.03 * own(i + 3));
    g.lineTo(-0.15, 0.015); g.bezierCurveTo(-0.085, -0.3, -0.075, -0.5, -0.07, -0.74); g.bezierCurveTo(-0.07, -0.83, -0.05, -0.86, -0.032, -0.875); g.bezierCurveTo(-0.052, -0.94, -0.042, -0.985, -0.012, -1); g.fill();
    if (h > 40) { g.strokeStyle = look.ui.bg; g.globalAlpha = a * 0.22; g.lineWidth = 0.9 / h; g.beginPath(); for (let i = 0; i < 5; i++) { const u = -0.05 + 0.026 * i; g.moveTo(u, -0.74 + 0.05 * own(i)); g.quadraticCurveTo(u * 0.8, -0.4, u * 1.7, -0.12 - 0.1 * own(i + 9)); } g.stroke(); g.globalAlpha = a; }
    // a mask, narrow and quite blank: it's looking this way
    g.translate(0.004, -0.932); g.rotate(0.16); g.fillStyle = '#f4eed9'; g.beginPath(); g.moveTo(-0.017, -0.03); g.quadraticCurveTo(0, -0.042, 0.017, -0.03); g.quadraticCurveTo(0.02, 0.008, 0, 0.036); g.quadraticCurveTo(-0.02, 0.008, -0.017, -0.03); g.fill();
    if (h > 60) { g.fillStyle = look.ui.hi; for (const u of [-0.0078, 0.0078]) { g.beginPath(); g.ellipse(u, -0.012, 0.0042, 0.0024, 0, 0, TAU); g.fill(); } }
    g.restore();
  }

  let blotter = null, blotKey = '';
  function under(env, rec) {
    const { ctx: g, P, E, raised, gh, t, look, big } = env, d = depth(rec, t), down = fall(rec, t), W = innerWidth, H = innerHeight, dark = look.ui.hi;
    const last = rec.isPlan ? seg(d, 0.9, 1) : down;   // (how much of the end of the sign is drawn)
    g.save(); g.lineCap = g.lineJoin = 'round';
    // the stain, coming through the paper from the other side
    const m = env.map.size || [80000, 80000], size = Math.min(m[0], m[1]) * 0.33, D = 111319.49;
    const put = (u, v) => { const lon = u * size / D, lat = -v * size / D; return P(lon, lat, raised ? gh(lon, lat) * E : 0); };
    // In the last pages it goes through, and is finished in the dark underneath (see shatter())
    const wet = 1 - down, dpr = g.getTransform().a || 1, a = put(0, 0), b = put(1, 0);
    if (wet > 0 && d > 0.12 && a[2] && b[2]) {   // on a sheet of its own first, or it'd be darker where it crosses itself
      const c = blotter = blotter || document.createElement('canvas'), key = [W, H, dpr, a, b, put(0, 1), d.toFixed(3), last.toFixed(2), raised, look.ui.bg].join();
      if (key !== blotKey) {
        blotKey = key; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); const v = c.getContext('2d'), l = ink(0.74 * seg(d, 0.12, 0.95) + 0.26 * seg(last, 0, 0.6), rec.isPlan ? seg(last, 0.6, 1) : 0); v.scale(dpr, dpr);
        pen(v, l, ([x, y]) => put(x, y), '#6e4200', '#000', 0, 0);
        v.globalCompositeOperation = 'destination-out'; pen(v, Object.assign([], { bare: l.bare }), ([x, y]) => put(x, y), '#000', '#000', Math.max(0.7, Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.006), 0.7);
      }
      g.globalAlpha = 0.36 * wet; g.drawImage(c, 0, 0, W, H); g.globalAlpha = 1;
    }
    // The writing and the cracks are a few thousand strokes: drawn on a page of their own, and
    // kept until the view or they themselves have changed (they're looked at every two seconds)
    const corner = [[-1, -1], [1, -1], [0, 1]].map(([u, v]) => P(u * m[0] / 2 / DEG, v * m[1] / 2 / DEG, 0).slice(0, 2).map((x) => x.toFixed(1)));
    const cracked = cracks(rec, m), fresh = cracked.filter((c) => t > c.t && t < c.t + 1.5).length;
    const key = [corner, W, H, dpr, raised, E, look.ui.bg, cracked.filter((c) => t > c.t).length, Math.floor(t * (fresh ? 10 : down > 0 ? 2 : 0.5))].join();
    if (key !== wornKey) { wornKey = key; wear(env, rec, m, d, down, last, dpr); }
    city(env, m, seg(d, 0.42, 0.95), down);
    g.drawImage(layer, 0, 0, W, H);
    if (!rec.isPlan) guest(env, rec, m, d, down);

    const Z = (p) => { if (!raised) return 0; if (p[2] === undefined) p[2] = gh(p[0], p[1]); return p[2] * E; };
    if (down > 0) shatter(env, rec, m, down, Z, gone(rec, t));
    // what each nuclear blast leaves: a dot. That's all it is, until the last pages
    (rec.blasts || []).forEach((b, i) => {
      if (t < b.t + b.took * 0.5) return;
      const z = raised ? gh(b.lon, b.lat) * E : 0, q = P(b.lon, b.lat, z), e = P(b.lon + 100 / DEG, b.lat, z);
      if (!q[2] || !e[2]) return;
      const px = b.reach * Math.hypot(e[0] - q[0], e[1] - q[1]) / 100, grown = down * down * (3 - 2 * down), lie = down ? 1 - (1 - Math.max(0.35, Math.cos(env.map.pitch || 0))) * ease(down * 4) : 1, r = 4 * big * ease((t - b.t - b.took * 0.5) / 3) + px * 0.09 * grown, N = 72, beat = Math.floor(t * 9);
      if (q[0] < -r * 3 || q[1] < -r * 3 || q[0] > W + r * 3 || q[1] > H + r * 3) return;
      g.fillStyle = dark; g.globalAlpha = 0.95; g.beginPath();
      for (let j = 0; j <= N; j++) { const a = (j % N) / N * TAU, s = i * 9 + 3, w = 1 + grown * (0.16 * Math.sin(a * 3 + s) + 0.1 * Math.sin(a * 7 + s * 2) + own(s * 5 + (j % N)) ** 7 * 1.9 + 0.06 * (own(beat + j % N) - 0.5)); g[j ? 'lineTo' : 'moveTo'](q[0] + Math.cos(a) * r * w, q[1] + Math.sin(a) * r * w * lie); }
      g.closePath(); g.fill(); g.globalAlpha = 1;
    });

    stars(g, env, rec, settled, before(lost(rec), t), d, new Map(links));   // those lost, on their way up
    if (env.pilot) constellation(env, rec, env.pilot);
    g.globalAlpha = 1; g.drawImage(border(W, H, g.getTransform().a || 1, Math.round(d * STEPS), dark), 0, 0, W, H);
    if (down > 0) {   // the border goes black, and the dark comes in from it
      g.globalAlpha = ease(down); g.drawImage(page, 0, 0, W, H);
      const s = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * (0.75 - 0.2 * down), W / 2, H / 2, Math.hypot(W, H) * 0.56);
      s.addColorStop(0, 'rgba(26, 18, 8, 0)'); s.addColorStop(1, 'rgba(26, 18, 8, ' + 0.75 * down * down + ')'); g.globalAlpha = 1; g.fillStyle = s; g.fillRect(0, 0, W, H);
    }
    g.restore();
  }

  // ---------- the strings ----------
  // players: { x, y, k, person } each aircraft, where it is on the screen, and whether somebody
  // flew it. All go up to the same hand; the rest are only seen to be on it in the last pages.
  // A player shot down is let go: the string runs up out of sight
  function strings(env, rec, players) {
    const { ctx: g, t, look, big } = env, d = seg(depth(rec, t), 0.18, 0.75), down = fall(rec, t);
    if (d <= 0) return;
    const W = innerWidth, H = innerHeight, hand = [W * 0.5, -H * 1.1], rgb = [1, 3, 5].map((i) => parseInt(look.ui.hi.slice(i, i + 2), 16)).join();
    g.save(); g.lineWidth = 0.9;
    const pull = (x, y, a, end = 0, whip = 0) => {   // from just over it, up; end: how much of it is gone from the bottom
      if (y < 0 || x < -200 || x > W + 200) return;
      const f = (y + 20) / (y - hand[1]), tx = x + (hand[0] - x) * f, sway = Math.sin(t * 0.7 + x * 0.01) * 5, y0 = y + (-20 - y) * end, x0 = x + (tx - x) * end;
      const s = g.createLinearGradient(0, y0, 0, -20); s.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); s.addColorStop(1, 'rgba(' + rgb + ',' + a * 0.35 + ')');
      g.strokeStyle = s; g.beginPath(); g.moveTo(x0, y0);
      if (whip) g.bezierCurveTo(x0 + whip, y0 - 26, x0 - whip, y0 - 60, x0 + (tx - x0) * 0.2, y0 + (-20 - y0) * 0.35); else g.quadraticCurveTo((x0 + tx) / 2 + sway, (y0 - 20) / 2, tx, -20);
      if (whip) g.lineTo(tx, -20);
      g.stroke();
    };
    for (const p of players) if (p.person) for (const x of [-5, 5]) pull(p.x + x * p.k * big, p.y - 3 * big, 0.12 + 0.3 * d + 0.3 * down);
    if (down > 0) {   // the rest, all in one
      g.beginPath();
      for (const p of players) if (!p.person && p.y > 0 && p.x > -50 && p.x < W + 50) for (const x of [-5, 5]) { const x0 = p.x + x * p.k * big, y0 = p.y - 3 * big; g.moveTo(x0, y0); g.lineTo(x0 + (hand[0] - x0) * (y0 + 20) / (y0 - hand[1]), -20); }
      g.strokeStyle = 'rgba(' + rgb + ',' + 0.3 * ease(down * 2) + ')'; g.stroke();
    }
    const l = lost(rec);
    for (let i = before(l, t) - 1; i >= 0 && t - l[i].t < 1.8; i--) {
      const s = l[i]; if (!s.o.pilot) continue;
      const q = env.P(s.lon, s.lat, env.unitZ(s.o, s)), f = (t - s.t) / 1.8;
      if (q[2]) for (const x of [-5, 5]) pull(q[0] + x * big, q[1], 0.6, f * f, (1 - f) * 16 * Math.sin(t * 14 + x));
    }
    g.restore();
  }

  // ---------- the stage directions ----------
  const EXITS = ['Exit NAME.', 'Exit NAME, unmasked.', 'NAME is taken up into the flies.', 'Exit NAME. The place is kept laid.', 'NAME leaves the play.', 'Exit NAME, to applause from an empty box.'];
  const ASIDES = ['The orchestra tunes to a note that nobody gave.', 'A door is heard. The set has no door.', 'There is one more mask on the table than there are guests.', 'Somebody has corrected the script. It is your handwriting.',
    'The painted moon is now in front of the towers.', 'The prompter has stopped following the text.', 'Enter the Author, who denies it.', 'The map is accurate. It is the coast that has moved.',
    'The audience is asked, again, not to hum.', 'You had not thought of this ending until now.', 'The yellow was not in the original design.', 'The curtain is counted. There are two.'];
  const LAST = ['The last page sticks.', 'It is turned for you.', 'All masks are now removed. One guest is not wearing one.', 'You have been reading aloud.'];   // in order, over the last pages
  const EVERY = 75, LASTS = 7;   // seconds between asides (when there is one), and how long it's up, as watched
  // who was lost, each once, as they went
  const cast = (rec) => rec._cast || (rec._cast = [...new Set(lost(rec).filter((s) => s.o.pilot).map((s) => String(s.o.pilot.name).trim()))].filter(Boolean));
  // The second night: a recording watched to its end before (on this browser) isn't quite the
  // same again. The bill has changed, and it's known who won't be back. The first night lasts
  // until it's wound back, or opened again; it's the closing bill that has to have been watched
  const NIGHTS = 'aar.carcosa.nights';
  const seen = () => { try { const l = JSON.parse(localStorage.getItem(NIGHTS)); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  function night(rec, t) {
    if (!rec || rec.isPlan) return false;
    const w = rec._watch || (rec._watch = { at: t, sat: 0, again: !!rec.key && seen().includes(rec.key) }), dt = t - w.at, last = rec.end - lasts(rec) / 3, enough = 0.6 * (rec.end - last);
    w.at = t;
    if (w.again) { if (t >= rec.end) w.up = false; return true; }   // (at its end: the bill goes up again for the next)
    if (w.sat >= enough) return (w.again = t < last);
    if (t > last && dt > 0 && dt < 2 && (w.sat += dt) >= enough && rec.key) try { localStorage.setItem(NIGHTS, JSON.stringify(seen().filter((k) => k !== rec.key).concat(rec.key).slice(-50))); } catch (e) { /* (not kept, then) */ }
    return false;
  }
  // Beside a pilot's name on the second night, shortly before they're shot down: whether
  // they'll fly again in this recording. True, like all that's said of a unit
  function aside(rec, o, t, speed) {
    if (!o.pilot || !rec._watch || !rec._watch.again) return '';
    const s = lost(rec).find((x) => x.o === o);
    return s && t < s.t && s.t - t < 20 * Math.max(1, Math.min(8, speed)) ? (o.pilot.lives[o.life] ? '(will be recast)' : '(does not return)') : '';
  }
  // It opens in the dark with the bill up, the whole cast on it: true when it's at its
  // start on a second night, once for each time it's opened or has got to its end. reopens(): is it time; held(): the bill
  function reopens(rec, t) {
    if (!night(rec, t) || rec._watch.up || t - rec.start > 1.5) return false;
    return (rec._watch.up = true);
  }
  const held = (rec) => ({ title: rec.title || '', top: 'HELD OVER', by: 'A Play in Two Acts, as performed before', cast: cast(rec), foot: 'THE COMPANY HAS NOT BEEN TOLD', end: 'Patrons who know the ending are asked not to warn them.' });
  let said = '', saidAt = 0, lineY = 0;
  function words(env, rec, speed) {
    const { ctx: g, t, look, big } = env, d = depth(rec, t), l = lost(rec), fast = Math.max(1, Math.min(8, speed)), last = fall(rec, t), again = night(rec, t);
    let text = '', a = 0;
    if (last >= 1) { bill(g, innerWidth, innerHeight, Math.min(1 - seg(left(rec, t), 0.91, 1), seg(left(rec, t), 0.12, 0.2)), { font: look.ui.head, title: rec.title || '', top: again ? 'HELD OVER' : '', by: again ? 'A Play in Two Acts, as performed before' : 'A Play in Two Acts, as performed', cast: cast(rec), foot: again ? 'THANK YOU FOR COMING BACK' : 'THANK YOU FOR COMING', end: again ? 'Your seat has been kept. It was never empty.' : 'Patrons are asked to remain seated. There is no floor.' }); return; }
    const gone = [];
    if (!last) for (let i = before(l, t) - 1; i >= 0 && t - l[i].t < 5 * fast && gone.length < 3; i--) if (l[i].o.pilot) gone.push(l[i]);
    if (gone.length) {
      const f = (t - gone[0].t) / (5 * fast), who = gone.map((s) => String(s.o.pilot.name).trim()).filter((n, i, all) => all.indexOf(n) === i).reverse();
      text = who.length > 1 ? 'Exeunt ' + who.slice(0, -1).join(', ') + ' and ' + who[who.length - 1] + '.' : EXITS[Math.floor(own(gone[0].t % 1000) * EXITS.length * Math.max(0.2, d + 0.2)) % EXITS.length].replace('NAME', () => who[0]);
      a = 0.95 * Math.min(seg(f, 0, 0.08), 1 - seg(f, 0.8, 1), rec.isPlan ? 1 : seg(rec.end - lasts(rec) - t, 0, 0.6));   // (the last pages have lines of their own)
    } else if (last > 0) {
      const f = last * LAST.length, i = Math.min(LAST.length - 1, Math.floor(f)); text = LAST[i]; a = 0.95 * Math.min(seg(f - i, 0, 0.15), 1 - seg(f - i, 0.85, 1));
    } else if (again && (t - rec.start) / fast < LASTS) {
      const s = (t - rec.start) / fast; text = 'You know how this ends.'; a = 0.7 * Math.min(seg(s, 0.5, 2), 1 - seg(s, LASTS - 1.5, LASTS));
    } else if (d > 0.3) {
      const every = EVERY * fast, n = Math.floor((t - rec.start) / every), s = (t - rec.start - n * every) / fast;
      if (own(n + 17) < 0.35 + 0.5 * d && s < LASTS) { text = ASIDES[Math.floor(own(n * 3 + 5) * ASIDES.length)]; a = 0.7 * Math.min(seg(s, 0, 1.5), 1 - seg(s, LASTS - 1.5, LASTS)); }
    }
    if (!text && told && !last) ({ text, a } = told);
    told = null;   // (once: there may be no storm by the next)
    if (!text || a <= 0) return;
    g.save(); g.font = 'italic 600 ' + 18 * big + 'px ' + look.ui.font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 5;
    g.globalAlpha = a; g.strokeStyle = look.ui.bg; g.fillStyle = look.ui.hi;
    // over the list of kills and a plan's caption, if they come out as far as this; and not down again as the list goes
    const x = innerWidth / 2, wide = g.measureText('[ ' + text + ' ]').width / 2;
    if (text !== said || Math.abs(t - saidAt) > 2 * fast) lineY = innerHeight - 150;
    for (const id of ['feed', 'plcaption']) { const el = document.getElementById(id), box = el && el.childElementCount && el.getBoundingClientRect(); if (box && box.height && box.right > x - wide - 8) lineY = Math.min(lineY, box.top - 20 * big); }
    said = text; saidAt = t; const y = lineY; g.strokeText('[ ' + text + ' ]', x, y); g.fillText('[ ' + text + ' ]', x, y); g.restore();
  }

  // ---------- the thunder ----------
  // In a storm, as a theatre does it. First a bolt cut out of card, let down on two strings, and
  // taken up. Then one of the strings has gone. Then there are no strings, and it isn't card.
  // Late on they're a part of the sign, a different one each time, never the whole of it, and
  // there's no direction for that. A plan, which has no later, keeps its strings.
  // Which strike it is, and how many seconds in: by the recording's time, so winding back
  // takes it back, but no oftener the faster it's played
  const CUE = 8, HANGS = 2.6, SPOKEN = 4.2;
  function cue(rec, t, weather, clock, speed) {
    if (!(weather > 0.75) || !(clock >= 0)) return null;   // (clock: -1 for no motion)
    const fast = Math.max(1, speed || 1), at = rec.isPlan ? clock : Math.max(0, t - rec.start) / fast, k = Math.floor(at / CUE), s = at - k * CUE - own(k + 71) * (CUE - SPOKEN - 0.3);
    return s >= 0 && s < SPOKEN ? { k, s } : null;
  }
  const PROP = [[0.08, -0.5], [0.33, -0.5], [0.13, -0.1], [0.31, -0.1], [-0.21, 0.5], [-0.03, 0.05], [-0.23, 0.05]];
  const PARTS = [[4, 34], [30, 62], [56, 92], [88, 128], [122, 179]];   // of the sign's line
  let hung = null, told = null;   // the cloud it's in, for as long as it is; what's to be said of it (words())
  function thunder(env, rec, clouds, weather, clock, speed, units) {
    const { ctx: g, t, look, big } = env, c = cue(rec, t, weather, clock, speed);
    told = null; if (!c) { hung = null; return; }
    const { k, s } = c, d = rec.isPlan ? 0 : depth(rec, t), part = seg(d, 0.72, 0.92), strings = d < 0.28 ? 2 : d < 0.42 ? 1 : 0;
    if (own(k + 33) < 0.5 && !part) told = { text: strings === 2 ? 'Thunder, off.' : strings ? 'Thunder, off. A string has gone.' : 'Thunder. Nobody is at the sheet.', a: 0.8 * Math.min(seg(s, 0.2, 0.7), 1 - seg(s, SPOKEN - 0.6, SPOKEN)) };
    const size = (q) => Math.max(46 * big, Math.min(120 * big, q.r * 0.5));
    let q = hung && hung.k === k && clouds.find((v) => v.i === hung.i);
    if (!q) {   // one there's room under, and with nobody there: it's scenery, not something that hit them
      const near = units(), cost = (v) => { const h = size(v), y = v.y + h * 0.75; return (v.x < innerWidth * 0.1 || v.x > innerWidth * 0.76 || v.y < innerHeight * 0.24 || y > innerHeight * 0.76 ? 4 : 0) + (near.some((u) => Math.hypot(u[0] - v.x, u[1] - y) < h * 0.9 + 20) ? 2 : 0) + (v.a < 0.5 ? 1 : 0) + own(v.i * 7 + k * 13); };
      q = clouds.map((v) => [cost(v), v]).sort((a, b) => a[0] - b[0])[0][1]; hung = { k, i: q.i };
    }
    if (s >= HANGS) return;
    const h = size(q), x = q.x, top = q.y;   // (it comes out from the middle of the cloud)
    g.save(); g.lineJoin = 'miter'; g.lineCap = 'butt'; g.strokeStyle = g.fillStyle = look.ui.hi;
    if (strings) {
      const down = s < 0.5 ? ease(s / 0.5) + 0.07 * Math.sin(Math.PI * s / 0.5) : 1 - seg(s, HANGS - 0.45, HANGS) ** 2, give = Math.max(0, s - 0.4);
      const sway = (strings === 1 ? 0.42 : 0) + 0.09 * Math.sin(give * 7 + k) * Math.exp(-give * 1.5), y = top - h * 0.62 + down * h * 1.4, at = (px, py) => [x + (px * Math.cos(sway) - py * Math.sin(sway)) * h, y + (px * Math.sin(sway) + py * Math.cos(sway)) * h];
      g.globalAlpha = q.a; g.beginPath(); g.rect(x - h, top, h * 2, h * 3); g.clip();
      g.lineWidth = 0.9 * big; g.beginPath(); for (const px of strings === 2 ? [0.1, 0.31] : [0.1]) { const [a, b] = at(px, -0.49); g.moveTo(x + px * h, top); g.lineTo(a, b); } g.stroke();
      if (strings === 1) { const [a, b] = at(0.31, -0.49); g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a + 0.1 * h, b + 0.02 * h, a + 0.09 * h, b + 0.17 * h); g.stroke(); }   // (the end of the other)
      const card = () => { g.beginPath(); PROP.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(...p))); g.closePath(); };
      card(); g.fillStyle = look.ui.bg; g.fill(); g.save(); g.clip();   // (shaded down one side, as an engraver would)
      g.beginPath(); for (let i = 0; i < 26; i++) { const py = -0.52 + i * 0.042, edge = py < -0.1 ? 0.33 - (py + 0.5) * 0.5 : 0.31 - (py + 0.1) * 0.87; g.moveTo(...at(edge + 0.02, py)); g.lineTo(...at(edge - 0.1, py + 0.03)); } g.lineWidth = 0.9 * big; g.stroke(); g.restore();
      card(); g.lineWidth = 1.8 * big; g.stroke();
    } else {
      // black, there all at once, and then not
      const n = 40, [from, to] = PARTS[k % PARTS.length], l = SIGN.line.slice(from, to), xs = l.map((p) => p[0]), ys = l.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), wide = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0), mx = (Math.max(...xs) + x0) / 2, my = (Math.max(...ys) + y0) / 2;
      const kinks = Array.from({ length: 7 }, (_, i) => [(i % 6 ? (own(k * 11 + i) - 0.5) * 0.3 + (i % 2 ? 0.09 : -0.09) : 0), i / 6 - 0.5]), line = [], turn = ys[0] > ys[ys.length - 1] ? -1 : 1;   // (each end of it goes to the nearer end of the stroke)
      for (let i = 0; i <= n; i++) {
        const f = i / n, j = Math.min(5, Math.floor(f * 6)), m = f * 6 - j, z = [0, 1].map((e) => (kinks[j][e] + (kinks[j + 1][e] - kinks[j][e]) * m) * (e ? turn : 1)), u = f * (l.length - 1), a = Math.min(l.length - 2, Math.floor(u)), b = [0, 1].map((e) => (l[a][e] + (l[a + 1][e] - l[a][e]) * (u - a) - (e ? my : mx)) / wide);
        line.push([0, 1].map((e) => z[e] + (b[e] - z[e]) * part));
      }
      const left = [], right = [], y = top + h * 0.78;
      line.forEach((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(n, i + 1)], way = Math.atan2(b[1] - a[1], b[0] - a[0]), f = i / n, w = 0.036 * (0.35 + 0.65 * Math.abs(Math.sin(way + 0.62))) * Math.min(1, 0.35 + f * 6) * Math.min(1, (1 - f) * 2.5 + 0.03); left.push([p[0] - Math.sin(way) * w, p[1] + Math.cos(way) * w]); right.push([p[0] + Math.sin(way) * w, p[1] - Math.cos(way) * w]); });
      g.globalAlpha = q.a * (1 - seg(s, 1.5, HANGS)); g.beginPath(); left.concat(right.reverse()).forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](x + p[0] * h, y + p[1] * h)); g.closePath(); g.fill();
    }
    g.restore();
  }

  // ---------- the bill ----------
  // The playbill: what it opens with, and what's put up again at the end.
  // o: { font, title, top (in place of FOR ONE NIGHT ONLY), by, foot, end, sign (how much of the sign is drawn on it: 0 to 1), or cast: names }
  let sheet = null;
  function bill(g, w, h, a, o) {
    if (a <= 0) return;
    if (a < 1) {   // fading: drawn whole first, or its shadow would show through it
      const k = g.getTransform().a || 1; if (!sheet) sheet = document.createElement('canvas');
      sheet.width = Math.round(w * k); sheet.height = Math.round(h * k); const c = sheet.getContext('2d'); c.scale(k, k); bill(c, w, h, 1, o);
      g.save(); g.globalAlpha = a; g.drawImage(sheet, 0, 0, w, h); g.restore(); return;
    }
    const bw = Math.min(620, w * 0.8), bh = Math.min(430, h * 0.72), x = w / 2, y = h / 2, top = y - bh / 2, k = bh / 430, dark = '#1a1208', f = (px, s = '600') => s + ' ' + px * k + 'px ' + o.font;
    g.save(); g.globalAlpha = 1; g.fillStyle = 'rgba(26, 18, 8, .5)'; g.fillRect(x - bw / 2 + 9, top + 9, bw, bh); g.fillStyle = '#f1ebd6'; g.fillRect(x - bw / 2, top, bw, bh);   // (a hard shadow: it's card on card)
    g.strokeStyle = dark; g.lineWidth = 2.5; g.strokeRect(x - bw / 2 + 12, top + 12, bw - 24, bh - 24); g.lineWidth = 0.8; g.strokeRect(x - bw / 2 + 18, top + 18, bw - 36, bh - 36);
    const say = (s, dy, font, sp = 0) => { g.font = font; if ('letterSpacing' in g) g.letterSpacing = sp + 'px'; g.fillStyle = dark; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, top + dy * k); if ('letterSpacing' in g) g.letterSpacing = '0px'; };
    say(o.top || 'FOR ONE NIGHT ONLY', 58, f(15), 6);
    let px = 40; g.font = f(px, '700'); while (px > 16 && g.measureText(o.title).width > bw - 90) g.font = f(--px, '700');
    say(o.title, 116, f(px, '700')); say(o.by, 160, f(18, 'italic 400'));
    const r = 46 * k, go = o.sign || 0;
    if (go > 0) pen(g, ink(go, go >= 1 ? 1 : 0), ([u, v]) => [x + u * r, top + 248 * k + v * r], '#a87200', '#f1ebd6', 0.7 * k);
    if (o.cast && o.cast.length) {   // as many as there's room for
      say('The Players, in order of their disappearance', 200, f(14, 'italic 400'));
      const lines = ['']; let n = 0; g.font = f(15);
      for (; n < o.cast.length; n++) { const i = lines.length - 1, more = (lines[i] ? lines[i] + '  \u00b7  ' : '') + o.cast[n]; if (g.measureText(more).width < bw - 100 || !lines[i]) lines[i] = more; else if (lines.length < 3) lines.push(o.cast[n]); else break; }
      if (n < o.cast.length) lines.push('and ' + (o.cast.length - n) + (o.cast.length - n > 1 ? ' others' : ' other'));
      lines.forEach((l, i) => say(l, 230 + 25 * i, f(15)));
    }
    say(o.foot, 340, f(14), 4); say(o.end, 376, f(15, 'italic 400'));
    g.restore();
  }

  // its acts' numbers, however many there are
  const roman = (n) => [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((v, [k, l]) => { while (n >= k) { v += l; n -= k; } return v; }, '');
  window.Carcosa = { SIGN, roman, depth, fall, gone, bill, drapes, cord, shards, dress, under, strings, words, cue, thunder, night, aside, reopens, held, closing };
})();

// ---------- the look ----------
Looks.add('carcosa', {
  after: 'colour', name: 'CARCOSA', era: 'A PLAY IN TWO ACTS // 1895', wait: 'THE HOUSE IS NOT YET SEATED', pitch: 46, bearing: 0, ink: true,
  hit: 'mask', mark: 'cartouche', sky: 'waves',
  blast: { how: 'suns', hot: '#e2a200', core: '#1a1208', edge: '#1a1208', word: '#7a4400' },
  // After The King in Yellow: a playbill of the 1890s, ink on ivory. The paper, the panels
  // and the line over the title change as the recording plays (play: see dress(), which
  // sets ui.bg, ui.panel, fx.vignette and kicker; these are how it begins). Every ink here
  // has to read on the yellow it ends up as, not only on the ivory
  play: true, kicker: 'FOR ONE NIGHT ONLY',
  selected: '#00707c',   // the unit you've picked: its icon, trail and label
  ribbon: 6,   // trails as ribbons across the wings, this many px from the track to a tip
  ui: { bg: '#f1ebd6', ui: '#3b2c12', hi: '#1a1208', dim: '#6b5628', panel: 'rgba(250, 246, 231, .92)', font: '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif', head: '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif' },
  side: { blue: '#1f3f9e', red: '#a80f1c', green: '#0e5a34', orange: '#8f3f00', violet: '#5a2390', neutral: '#3d3526' },
  ai: { blue: '#40569f', red: '#a03a36', green: '#2f6b48', orange: '#8c4e1c', violet: '#6b4798', neutral: '#5f5540' },
  fx: { scan: 0, grain: 0.16, vignette: 0.3 }, glow: 0, air: 'mantle', heli: 'moth', ship: 'masque', label: '700 13px "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
  edge: true, grid: ['#5c4410', 0.14], groundDim: 0.8, frame: '#8a6400', road: '#5c4410', roadEdge: 0.4,
  // the sea: engraved cloud waves, rolling in
  hex: { size: 700, colour: '#7a5a10', alpha: 0.42, sea: true, waves: true },
  terrain: {
    land: [[0, '#f3edd8'], [0.3, '#e2d3a2'], [0.65, '#a3854a'], [1, '#3a2a10']], sea: ['#b8a266', '#d3c08a'],
    coast: '#1a1208', glow: null, texture: 'paper', amount: 0.05, contour: '#8a6a24',
  },
}, {
  air: {
    // CARCOSA's: a cloak from above, its hem in tatters, and a pale mask at its head (face: its outline)
    mantle: { fill: [[0, -10], [2.6, -4.5], [8, 5.5], [5.3, 4.6], [4.4, 8], [2.2, 4.8], [0, 9], [-2.2, 4.8], [-4.4, 8], [-5.3, 4.6], [-8, 5.5], [-2.6, -4.5]], face: [[0, -5.6], [1.5, -3.6], [1.2, -1], [0, 0.6], [-1.2, -1], [-1.5, -3.6]] },
  },
  heli: ({ flip }) => {
    // a moth from the same wardrobe: wide wings in tatters, and the mask
    const wing = [[0, -4.5], [4, -6.6], [9.6, -7], [8.4, -4.4], [8.8, -2], [5, -0.6], [5.8, 2.4], [4.2, 2.6], [4, 5.4], [2, 3.4], [0, 4]];
    return { moth: [{ fill: wing }, { fill: flip(wing) }, { fill: [[0, -9.5], [1.7, -4], [1.2, 4], [0, 10], [-1.2, 4], [-1.7, -4]] }, { fill: [[0, -6], [1.3, -4], [1, -1.6], [0, -0.4], [-1, -1.6], [-1.3, -4]], pale: true }] };
  },
  ship: ({ strip, fill, cut, along, between }) => ({
    // CARCOSA: a barge from a paper theatre, waisted at the bow and in tatters at the stern,
    // with lamps lit down it, the more the longer it is; a carrier's are down its strip
    masque: {
      body: (a, b, deck) => (deck
        ? [[-b * 0.3, -a], [b * 0.5, -a], [b, -a * 0.6], [b, a], [b * 0.55, a * 0.84], [b * 0.25, a], [-b * 0.1, a * 0.84], [-b * 0.45, a], [-b, a * 0.55], [-b, -a * 0.2], [-b * 0.45, -a * 0.6]]
        : [[0, -a], [b * 0.42, -a * 0.5], [b, -a * 0.12], [b * 0.8, a * 0.5], [b, a], [b * 0.4, a * 0.74], [0, a], [-b * 0.4, a * 0.74], [-b, a], [-b * 0.8, a * 0.5], [-b, -a * 0.12], [-b * 0.42, -a * 0.5]]),
      draw(c, a, b, deck, body, { pale }) {
        const n = deck ? along(a, 7, 3) : a < 7 ? 1 : along(a, 8), s = deck ? strip(a, b) : [[0, a * 0.42], [0, -a * 0.3]], r = Math.min(1.7, b * 0.42);
        fill(c, body);
        cut(c, pale, 1, Array.from({ length: n }, (_, i) => { const [x, y] = between(s, n > 1 ? i / (n - 1) : 0.4); return [[x, y - r * 1.5], [x + r, y], [x, y + r * 1.5], [x - r, y]]; }));
      },
    },
  }),
  vehicle: ({ fill, cut, arms }) => ({
    // CARCOSA: cut out of black card for a toy theatre: torn along the back, one lamp lit
    masque(c, P, kind, { pale }) {
      arms(c, P, 1.7); fill(c, ...P.body);
      const back = Math.max(...P.body.flat().map((p) => p[1])) + 0.2, [x, y, r] = P.eye || [0, 0, 2];
      cut(c, pale, 1, [...[-2.5, 2.5].map((u) => [[u - 1.5, back], [u, back - 2.8], [u + 1.5, back]]), [[x, y - r * 1.4], [x + r, y - 0.4], [x, y + r * 0.7], [x - r, y - 0.4]]]);
    },
  }),
  hit: {
    // a pallid mask let down over it on two strings
    mask(p, go, f, seed, likely) {
      const y = -42 - 46 * (1 - go), solid = new Path2D();
      for (const q of [p, solid]) { q.moveTo(-13, y - 13); q.quadraticCurveTo(0, y - 20, 13, y - 13); q.bezierCurveTo(16, y + 4, 8, y + 17, 0, y + 20); q.bezierCurveTo(-8, y + 17, -16, y + 4, -13, y - 13); q.closePath(); }
      if (!likely) { for (const x of [-5.6, 5.6]) solid.ellipse(x, y - 3, 3.7, 2.1, x > 0 ? -0.25 : 0.25, 0, Math.PI * 2, true); solid.closePath(); solid.moveTo(2.6, y + 10); solid.ellipse(0, y + 10, 2.6, 1, 0, 0, Math.PI * 2, true); }
      for (const x of [-11, 11]) { p.moveTo(x, y - 15); p.lineTo(x * 0.8, y - 50); }
      return { width: 1.6, solid, word: '', at: [0, y + 1], from: 'center', size: 20, on: true };
    },
  },
  blast: ({ TAU, own, clamp, ease, rgba, trace, shell, fireball }) => {
    // A black sun, as an engraver would have it from a photograph of an eclipse: a disc not quite
    // round, a corona of hairs that streams out further on two sides, and a rim that burns
    // through on one. It wavers, slowly
    function eclipse(S, x, y, r, a, side) {
      const g = S.g, lean = 0.5 * side + own(S.seed, 60 + side) * 0.8, hair = [new Path2D(), new Path2D()], disc = new Path2D(), n = 360;
      const pale = g.createRadialGradient(x, y, r * 0.9, x, y, r * 2.6); pale.addColorStop(0, rgba(S.paper, 0.9 * a)); pale.addColorStop(0.3, rgba(S.paper, 0.45 * a)); pale.addColorStop(1, rgba(S.paper, 0));
      g.fillStyle = pale; g.beginPath(); g.arc(x, y, r * 2.6, 0, TAU); g.fill();
      for (let i = 0; i < n; i++) {   // (long and combed on the two sides, hardly there at the poles)
        const b = (i + own(S.seed + side, i)) / n * TAU, away = Math.cos(b - lean), arm = Math.abs(away) ** 3, far = 0.1 + 1.75 * arm * (0.25 + 0.75 * own(S.seed + side, Math.floor(i / 9) + 700));
        const long = r * far * (0.45 + 0.75 * own(S.seed + side, i + 300)) * (1 + 0.1 * Math.sin(S.age * 0.5 + i * 0.13)), out = Math.sign(away), at = (q, c) => [x + Math.cos(q) * c, y + Math.sin(q) * c];
        const from = at(b, r * 0.99), mid = at(b, r + long * 0.45), comb = 0.45 * arm, end = at(b, r + long), ex = end[0] + (x + Math.cos(lean) * out * (r + long) - end[0]) * comb, ey = end[1] + (y + Math.sin(lean) * out * (r + long) - end[1]) * comb;
        const p = hair[i % 4 ? 0 : 1]; p.moveTo(...from); p.quadraticCurveTo(...mid, ex, ey);
      }
      S.stroke(hair[0], S.core, 0.3 * a, 0.5); S.stroke(hair[1], S.hot, 0.6 * a, 0.7);
      disc.arc(x, y, r, 0, TAU);
      g.fillStyle = rgba(S.core, a); g.fill(disc);
      for (let i = 0; i < 26; i++) { const f = i / 26, b = lean + 2.2 + (f - 0.5) * 2.1, w = Math.sin(f * Math.PI) ** 2, arc = new Path2D(); arc.arc(x, y, r * 0.985, b, b + 0.09); S.stroke(arc, S.paper, 0.85 * w * a, 0.4 + 1.5 * w * (0.6 + 0.4 * own(S.seed, i))); }
    }
    return {
      // CARCOSA: the ground engraved with a sun's flames, straight and curling by turns, and the
      // sign drawn in it as the wave goes out; over it the mantle, and then two suns, both black.
      // (There was one bomb. The rim is where the wave is, and the tatters hang inside it)
      suns(S) {
        const rim = S.ring(S.R), flames = new Path2D(), N = 28, spin = own(S.seed, 1) * TAU, polar = (a, r) => S.at(Math.cos(a) * r, Math.sin(a) * r);
        S.fill(rim, S.hot, 0.3 * S.left);
        for (let i = 0; i < N; i++) {
          const l = [], a0 = spin + i / N * TAU, wide = TAU / N * 0.3;
          for (const side of [-1, 1]) for (let k = 0; k <= 8; k++) { const f = side < 0 ? k / 8 : 1 - k / 8; l.push(polar(a0 + side * wide * (1 - f) + (i & 1 ? 0.075 * Math.sin(f * 7) * f : 0), S.R * (0.36 + (i & 1 ? 0.5 : 0.58) * f))); }
          if (l.every((p) => p[2])) flames.addPath(trace(l));
        }
        S.fill(flames, S.core, 0.24 * S.left);
        const hem = S.ring(S.R, (a) => 1 - 0.07 * own(S.seed, Math.round(((a / TAU) % 1) * 96)));
        S.stroke(hem, S.edge, 0.6 * S.left, 1.2); S.stroke(rim, S.edge, 0.95 * S.left, S.moving ? 3 : 2);
        const sign = window.Carcosa && Carcosa.SIGN, k = S.R * 0.56, go = ease(S.age / (S.b.took * 1.3));
        if (sign) {
          const l = sign.ink(go, go > 0.97 ? 1 : 0), all = new Path2D(), at = (q) => q.map(([x, y]) => S.abs(x * k, -y * k, S.zg)), w = S.R * S.pxm;
          const each = l.map((q) => { const v = at(q); return v.every((p) => p[2]) ? trace(v) : null; }).filter(Boolean); for (const p of each) all.addPath(p);
          S.g.lineJoin = S.g.lineCap = 'round'; S.stroke(all, S.paper, 0.8 * S.left, Math.max(2.5, Math.min(7, w * 0.022))); for (const p of each) S.fill(p, S.core, 0.94 * S.left);
          const bare = new Path2D(); for (const q of l.bare) { const v = at(q); if (v.every((p) => p[2])) bare.addPath(S.line(v)); }
          S.stroke(bare, S.paper, 0.5 * S.left, Math.max(0.5, w * 0.004));
        }
        shell(S, 'mantle');
        fireball(S);
        const up = ease(S.age / 4), a = clamp(S.going * 1.6);   // the suns: up out of the fire, and down again behind it
        if (a > 0) for (const [side, big] of [[-1, 1], [1, 0.68]]) {
          const top = S.abs(side * S.reach * 0.2 * up, 0, S.zb + Math.max(S.wave * 1.12, S.reach * 0.3) * up * (0.55 + 0.45 * S.going) * (side < 0 ? 1 : 0.86)), r = Math.max(7 * S.big, Math.min(30 * S.big, S.reach * S.pxm * 0.085)) * big;
          if (!top[2]) continue;
          eclipse(S, top[0], top[1], r, a, side);
        }
      },
    };
  },
  dome: ({ TAU, own, trace, ball }) => ({
    // the King's mantle let down over it, in folds, torn along the hem; it's drawn up as it goes
    mantle(S) {
      const on = ball(S), N = 18, dark = new Path2D(), light = new Path2D(), folds = new Path2D(), hem = new Path2D();
      const low = (i, k) => Math.min(0.97, 0.02 + 0.85 * (1 - S.going) ** 1.5 + (k & 1 ? 0.17 : 0.02) * (0.4 + own(S.seed, (i * 4 + k) % (N * 4))) + 0.018 * Math.sin(S.age * 1.6 + i * 1.9));
      for (let i = 0; i < N; i++) {
        const az = (f) => (i + f) / N * TAU, l = [], foot = [];
        for (let k = 0; k <= 8; k++) l.push(on(az(0), 1 - (1 - low(i, 0)) * k / 8));
        const edge = l[l.length - 1];
        for (let k = 0; k <= 4; k++) { const p = on(az(k / 4), k === 4 ? low(i + 1, 0) : low(i, k)); foot.push(p); if (k) l.push(p); }
        for (let k = 7; k >= 0; k--) l.push(on(az(1), 1 - (1 - low(i + 1, 0)) * k / 8));
        if (l.some((p) => !p[2]) || !edge[2]) continue;
        (i & 1 ? dark : light).addPath(trace(l)); folds.addPath(S.line(l.slice(0, 9))); hem.addPath(S.line(foot));
      }
      S.fill(light, S.hot, 0.3 * S.going); S.fill(dark, S.core, 0.17 * S.going);
      S.stroke(folds, S.edge, 0.42 * S.going, 0.9); S.stroke(hem, S.edge, 0.85 * S.going, 1.5);
    },
  }),
  mark: ({ poly }) => ({
    // CARCOSA: a black star's points about it, and a cartouche off the bill
    cartouche: {
      chip: 'polygon(20% 0, 80% 0, 100% 22%, 100% 78%, 80% 100%, 20% 100%, 0 78%, 0 22%)',
      corners(c, S) {
        const a = c.globalAlpha, star = (k) => { c.beginPath(); for (let i = 0; i < 5; i++) { const t = -Math.PI / 2 + i * Math.PI * 0.4, o = 0.16; c.moveTo(S.x + Math.cos(t) * S.d * 1.5, S.y + Math.sin(t) * S.d * 1.5); c.lineTo(S.x + Math.cos(t - o) * S.d * k, S.y + Math.sin(t - o) * S.d * k); c.lineTo(S.x + Math.cos(t + o) * S.d * k, S.y + Math.sin(t + o) * S.d * k); c.closePath(); } };
        c.lineJoin = 'round'; c.strokeStyle = S.bg; c.lineWidth = 3 * S.big; c.globalAlpha = a * 0.8; star(0.95); c.stroke(); c.beginPath(); c.arc(S.x, S.y, S.d * 0.95, 0, Math.PI * 2); c.stroke();
        c.globalAlpha = a; c.strokeStyle = S.col; c.lineWidth = 1.2 * S.big; c.stroke(); c.fillStyle = S.col; star(0.95); c.fill();
      },
      plate(c, S) {
        const { x, y, w, h, nw, big } = S, card = (a, b, m) => { const k = 5 * big, l = a + m, r = b - m, t = y + m, u = y + h - m; c.beginPath(); c.moveTo(l + k, t); c.lineTo(r - k, t); c.arc(r, t, k, Math.PI, Math.PI / 2, true); c.lineTo(r, u - k); c.arc(r, u, k, -Math.PI / 2, Math.PI, true); c.lineTo(l + k, u); c.arc(l, u, k, 0, -Math.PI / 2, true); c.lineTo(l, t + k); c.arc(l, t, k, Math.PI / 2, 0, true); c.closePath(); };
        c.fillStyle = S.bg; card(x, x + w, -big); c.fill(); c.lineWidth = 1.4 * big; c.stroke();
        c.fillStyle = S.col; card(x, x + nw, big); c.fill();
      },
    },
  }),
  sky: {
    // CARCOSA: cloud that breaks as waves do
    waves(c, S) {
      c.strokeStyle = S.rgba(S.ui.ui, 0.46); c.lineWidth = 1.2; c.lineCap = 'round';
      for (const [x, y, r] of S.puffs) for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i <= 26; i++) { const q = i / 26, a = Math.PI * (1.05 + q * (1.5 + k * 0.1)), m = r * (0.86 - k * 0.2) * (1 - q * 0.45); c.lineTo(x + Math.cos(a) * m, y + Math.sin(a) * m * 0.8); } c.stroke(); }
    },
  },
  phase: ({ out, seg, rgba, W, words }) => ({
    // CARCOSA: it has acts
    carcosa(g, t, P) {
      const { y, h, s, k, a, ui } = P, w = Math.min(W() * 0.92, 760 * s), x = (W() - w) / 2;
      g.fillStyle = rgba(ui.bg, 0.96 * a * k); g.fillRect(x, y - h / 2, w, h); g.strokeStyle = rgba(ui.hi, 0.9 * a * k);
      for (const [d, l] of [[5, 3], [11, 1]]) { g.lineWidth = l * s; g.strokeRect(x + d * s, y - h / 2 + d * s, w - 2 * d * s, h - 2 * d * s); }
      words(g, P, W() / 2, { space: 3, small: ui.ui, room: w - 80 * s, a: out(seg(t, 0.2, 0.9)), say: (n) => 'ACT ' + Carcosa.roman(n) });
    },
  }),
  ending: ({ seg, out, rgba, W, H, line, facts, factRows, ENDED }) => ({
    // CARCOSA: the curtain comes down, and the bill is posted on it
    carcosa(g, t, P) {
      const w = W(), h = H(), { s, ui } = P, F = ui.head, ink = '#1a1208', n = P.phases.length;
      g.globalAlpha = P.a; g.fillStyle = rgba(ink, 0.75 * P.a * seg(t, 0.2, 1.4)); g.fillRect(0, 0, w, h);
      if (P.a < 1) { g.translate(0, -(1 - P.a) * h); g.globalAlpha = 1; }   // (and goes up again)
      const pose = (inner) => { const e = seg(t, inner ? 0.35 : 0, inner ? 1.7 : 1.35), on = 1 - (1 - e) ** 3, sway = 0.012 * Math.sin(t * 5) * Math.exp(-t * 0.9); return { tie: 1 - out(seg(t, inner ? 0.75 : 0.55, inner ? 1.85 : 1.6)), rock: t < 5.5 ? sway : 0, out: (1 - on) * w * 0.62 }; };
      Carcosa.drapes(g, w, h, pose);
      const k = out(seg(t, 1.6, 2.2)); if (k <= 0) return '#f1ebd6';
      const bw = Math.min(w * 0.88, 640 * s), more = factRows(P, 2), low = more ? more * 25 + 14 : 0, bh = (270 + n * 32 + low) * s, x = w / 2; g.translate(x, h * 0.46 - 50 * s * (1 - k)); g.rotate(-0.008 - 0.03 * (1 - k)); g.globalAlpha = k;
      g.fillStyle = 'rgba(26, 18, 8, .45)'; g.fillRect(-bw / 2 + 7, -bh / 2 + 9, bw, bh); g.fillStyle = '#f1ebd6'; g.fillRect(-bw / 2, -bh / 2, bw, bh); g.strokeStyle = ink; for (const [d, l] of [[9, 3], [16, 1]]) { g.lineWidth = l * s; g.strokeRect(-bw / 2 + d * s, -bh / 2 + d * s, bw - 2 * d * s, bh - 2 * d * s); }
      const put = (v, y, px, wt, from, col = ink, space = 1) => line(g, v, 0, -bh / 2 + y * s, { px: px * s, w: wt, face: F, col, align: 'center', a: k * seg(t, from, from + 0.4), space: space * s, room: bw - 70 * s });
      put('NOTHING FURTHER WILL BE SAID OF', 50, 14, 400, 1.9, ui.ui, 3); put(P.title, 78, 22, 700, 2, ink, 2); put(ENDED, 130, 50, 700, 2.1, ink, 3);
      P.phases.forEach((p, i) => put('ACT ' + P.nos[i].replace(/\d+/g, Carcosa.roman) + '   ' + p, 184 + i * 32, 18, 400, 2.4 + i * 0.12, ui.ui, 2)); facts(g, P, -bw / 2 + 40 * s, -bh / 2 + (204 + n * 32) * s, { w: bw - 80 * s, cols: 2, high: 25 * s, px: 14 * s, flat: true, w0: 400, w1: 700, face: F, key: ui.ui, col: ink, a: (i) => k * seg(t, 3 + i * 0.08, 3.3 + i * 0.08) }); put('You have been told all of it before.', 270 + n * 32 + low - 46, 17, 'italic 400', 3.6, '#8a1c14', 0);
      return '#f1ebd6';
    },
  }),
  opening: ({ O, seg, out, inOut, hash, rgba, W, H, full, units }) => {
  const curtain = (g, t) => {   // down until 2.2 seconds, drawn open by 4.2, and gone by 5.55
    // the cords come on from the wings, go taut, and draw the cloth open at the cut, the inner
    // pieces and then the outer. A moment like that, and it's all pulled off. Stiff card: a jerk as it gives, and a wobble after
    const dark = '#1a1208', w = W(), h = H(), size = Math.max(0.8, Math.min(1.7, h / 850)), on = inOut(seg(t, 2.2, 2.95)), taut = seg(t, 2.95, 3.15);
    const pose = (inner, way) => { const from = (inner ? 3.1 : 3.2) + (way > 0 ? 0 : 0.05), e = seg(t, from, from + 0.95), go = seg(t, from + 1.2, from + 2.3), give = Math.max(0, t - from); return { tie: inOut(e), rock: give > 0 ? 0.022 * Math.sin(give * 13) * Math.exp(-give * 2.6) : 0, out: w * 0.62 * go * go * (3 - 2 * go) }; };
    g.fillStyle = rgba(dark, 1 - out(seg(t, 3.15, 4.6))); g.fillRect(0, 0, w, h);   // (the map's lit as it's uncovered)
    for (const q of Carcosa.drapes(g, w, h, pose)) {
      const wing = q.way > 0 ? -60 : w + 60, sway = 0.25 * Math.sin((t - 3.1) * 7) * Math.exp(-Math.max(0, t - 3.1) * 1.2) * seg(t, 3.1, 3.3) - 0.3 * Math.sin(on * Math.PI);
      if (on > 0) Carcosa.cord(g, wing + (q.x - wing) * on, q.y, q.way, size, sway * q.way, q.edge, taut);
    }
  };
  // a plan's only being rehearsed: the performance is the flying of it
  const rehearsal = (I, n) => ({ top: 'DRESS REHEARSAL', title: I.title, by: 'A Play in ' + I.steps + (I.steps === 1 ? ' Scene' : ' Scenes') + ', laid at ' + I.map, foot: 'FULL COMPANY OF ' + n + ', MASKED', end: 'No audience is admitted. Ignore anyone in the seats.' });
  const all = (b) => [b.top, b.title, b.by, b.cast && b.cast.length ? 'The Players, in order of their disappearance ' + b.cast.join(' ') : '', b.foot, b.end].join(' ');
  const scenes = {
    // a playbill on a red curtain, which parts; the company let down on strings
    carcosa: {
      time: 8.4, units: [5.8, 7.2], order: (u) => u.x, first: '#1a1208', hint: '#a8925a',
      read: { since: 1.5, from: 2.82, to: 2.85, till: 3.55, text: (I, s) => all(rehearsal(I, s.units.length)) },   // (the sign's drawn, the cords not on yet: it holds on the bill)
      span: [0.7, 0.9],
      unit(g, u, q, age, col) {   // let down on a string, which is drawn up again once it's there
        const down = out(seg(age, -0.7, 0)), y = -20 + (q[1] + 14) * down, gone = seg(age, 0.1, 0.9);
        g.strokeStyle = O.app.look().ui.hi; g.lineWidth = 0.9; g.globalAlpha = 0.6 * (1 - gone);   // (not O.S: units also come in later, with no opening on)
        g.beginPath(); for (const x of [-4, 4]) { g.moveTo(q[0] + x, -30); g.lineTo(q[0] + x, (y - 4) * (1 - gone * gone)); } g.stroke();
        if (age < 0) { g.globalAlpha = 0.9; g.fillStyle = col; g.beginPath(); g.moveTo(q[0], y - 8); g.lineTo(q[0] + 5, y); g.lineTo(q[0], y + 8); g.lineTo(q[0] - 5, y); g.closePath(); g.fill(); }
        g.globalAlpha = 1;
      },
      ground(g) { full(g, 1); },
      over(g, t) {
        const w = W(), h = H(), I = O.S.info, F = O.S.look.ui.head;
        units(g, this, O.S.units, t);
        if (t < 6.25) {
          curtain(g, t - 0.65);   // (once the sign's been drawn)
          // the lights come up, in three goes (the three knocks a play in Paris starts with)
          const dark = '#1a1208', lit = (seg(t, 0.25, 0.7) + seg(t, 0.85, 1.3) + seg(t, 1.45, 1.9)) / 3;
          if (lit < 1) { g.fillStyle = rgba(dark, 1 - lit); g.fillRect(0, 0, w, h); }
        }
        // the bill, pinned to it
        const a = seg(t, 1.1, 1.7) * (1 - seg(t, 3.55, 3.9));
        if (a > 0) Carcosa.bill(g, w, h, a, Object.assign({ font: F, sign: inOut(seg(t, 1.5, 2.8)) }, rehearsal(I, O.S.units.length)));
      },
    } };
    // a replay's second night: it begins in the dark the last one ended in, with only the bill;
    // then the lights come up, with everyone already in their places
    scenes['carcosa.again'] = Object.assign({}, scenes.carcosa, {
      time: 6.6, units: [0, 0], hint: '#a8925a',
      read: { since: 0.8, from: 2.4, to: 5, text: (I) => all(I.bill) },
      over(g, t) {
        const w = W(), h = H(), b = O.S.info.bill, a = seg(t, 0.2, 0.9) * (1 - seg(t, 5, 5.6));
        g.fillStyle = rgba('#1a1208', 1 - inOut(seg(t, 5.1, 6.5))); g.fillRect(0, 0, w, h);
        if (a > 0) Carcosa.bill(g, w, h, a, Object.assign({ font: O.S.look.ui.head }, b, b.cast.length ? {} : { sign: inOut(seg(t, 0.9, 2.4)) }));
      },
    });
    // the first time it's found (sign.js): what was on the screen yellows, the curtain comes
    // down over it (going up, backwards), and there's another look behind it when it goes up
    scenes['carcosa.enter'] = Object.assign({}, scenes.carcosa, {
      time: 11.8, units: [0, 0], first: null, live: true,
      read: { since: 5, from: 7, to: 8.3, till: 9.1, text: () => 'FOR ONE NIGHT ONLY Carcosa A Play in Two Acts YOU HAVE BEEN EXPECTED It is kept with the other looks now. Mind which you wear.' },
      over(g, t) {
        const w = W(), h = H(), I = O.S.info, down = 5.55 - 1.6 * Math.max(0, t - 1.6), up = t - 6.2;
        if (t < 3.7) { g.fillStyle = rgba('#e0b93a', 0.55 * inOut(seg(t, 0, 2.2))); g.fillRect(0, 0, w, h); if (t > 1.6) curtain(g, Math.max(2.2, down)); return; }
        if (t > 4) I.change();   // (behind it)
        curtain(g, Math.max(2.2, up));
        const a = seg(t, 4.5, 5.1) * (1 - seg(t, 9.1, 9.45));
        if (a > 0) Carcosa.bill(g, w, h, a, { font: Looks.LOOKS.carcosa.ui.head, title: 'Carcosa', by: 'A Play in Two Acts', sign: inOut(seg(t, 5.1, 7)), foot: 'YOU HAVE BEEN EXPECTED', end: 'It is kept with the other looks now. Mind which you wear.' });
      },
    });
    return scenes;
  },
});
