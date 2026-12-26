/* Nuclear blasts: found in a recording, and drawn over the ground they reach, each look
 * its own way (its blast: in looks.js).
 *
 * The recording has every explosion's Radius as it spreads, five times a second. A nuclear
 * one starts at 50 m times the cube root of its yield in kilotons (57 m for the 1.5 kt
 * bomb, 136 m for 20 kt, 315 m for 250 kt; the biggest ordinary one at about 11 m), so
 * the yield is worked out from that. Its shock wave then goes out at the speed of sound to
 * some 26 times as far. One shot down leaves no such explosion, so it isn't drawn.
 *
 * window.Blasts = { find(rec), caught(rec, v, s, late), yieldName(kt), waveAt(b, t), draw(env, opt), flashes(env, opt), labels(env, opt) }
 */
(function () {
  'use strict';

  const DEG = 111319.49, TAU = Math.PI * 2;
  const NUCLEAR = 30;      // metres across at the first instant: more than this is nuclear
  const SPREAD = 25.7, SOUND = 343;   // how far a wave goes, in first radii, and how fast (m/s): for one the recording ends during
  const STAYS = 60;        // seconds the ground it reached stays marked, fading

  function yieldName(kt) {
    if (kt >= 950) return +(kt / 1000).toPrecision(2) + ' MT';
    return +kt.toPrecision(2) + ' KT';
  }

  // rec.blasts: { o, t, lon, lat, alt, kt, r0, reach, took, until, weapon } in order; o.blast says it's one
  function find(rec) {
    rec.blasts = [];
    for (const o of rec.objects) {
      const s = o.kind === 'explosion' && o.series.Radius;
      if (!s || !(s.v[0] >= NUCLEAR)) continue;
      if (s.t[0] > o.t0 + 0.1 || o.t0 <= rec.start) continue;   // (already spreading when the recording began: no telling its size)
      const r0 = s.v[0], n = s.v.length - 1, cut = s.t[n] > rec.end - 0.5 || !n;
      const reach = cut ? Math.max(s.v[n], r0 * SPREAD) : s.v[n], took = cut ? (reach - r0) / SOUND : s.t[n] - o.t0;
      const b = { o, t: o.t0, lon: o.slon[0], lat: o.slat[0], alt: o.salt[0], kt: (r0 / 50) ** 3, r0, reach, took, until: o.t0 + took + STAYS };
      o.blast = b;
      b.weapon = weaponOf(rec, b);
      rec.blasts.push(b);
    }
    rec.blasts.sort((a, b) => a.t - b.t);
    return rec.blasts;
  }
  const away = (b, lon, lat, alt) => Math.hypot((lon - b.lon) * DEG, (lat - b.lat) * DEG, alt - b.alt);
  // The bomb or missile it was: the one last seen by the burst as it went off (or up to two
  // seconds after, as a bomb can stay in the recording), a nuclear one by its name if there is
  // one. Over 66 blasts, that's always there, within 510 m
  const ITS_NAME = /nuclear|nuke|\dkt|genie/i;
  function weaponOf(rec, b) {
    let best = null, bd = Infinity;
    for (const o of rec.objects) {
      if ((o.kind !== 'missile' && o.kind !== 'bomb') || o.t1 < b.t - 0.7 || o.t1 > b.t + 2.6) continue;
      const n = o.st.length - 1, d = away(b, o.slon[n], o.slat[n], o.salt[n]);
      if (d > 800) continue;
      const score = d + (ITS_NAME.test(o.name) ? 0 : 1000);
      if (score < bd) { bd = score; best = o; }
    }
    return best;
  }
  // The blast whose wave got to v (at s when it was destroyed) just as it went, if one did.
  // What a blast destroys goes as the wave reaches it: over five recordings, nine in ten
  // of all that was lost within a wave's reach went within a quarter of a second of it
  const JUST = 0.6;   // seconds: positions and radii come a few times a second
  // (late: how long after it still counts)
  function caught(rec, v, s, late = JUST) {
    let best = null, least = Infinity;
    for (const b of rec.blasts || []) {
      if (!b.weapon || v.destroyedAt < b.t - JUST || v.destroyedAt > b.t + b.took + late) continue;
      const d = away(b, s.lon, s.lat, s.alt || 0);
      if (d > b.reach) continue;
      const off = v.destroyedAt - b.t - Math.max(0, d - b.r0) * b.took / Math.max(1, b.reach - b.r0);
      if (off >= -JUST && off <= late && Math.abs(off) < least) { least = Math.abs(off); best = b; }
    }
    return best;
  }
  // How far the wave has got at t, in metres from the burst
  function radiusAt(o, t) {
    const s = o.series.Radius;
    if (!s) return 0;
    let i = 0; while (i < s.t.length && s.t[i] <= t) i++;
    if (!i) return +s.v[0] || 0;
    if (i === s.t.length) return +s.v[i - 1] || 0;
    const f = (t - s.t[i - 1]) / ((s.t[i] - s.t[i - 1]) || 1);
    return s.v[i - 1] + (s.v[i] - s.v[i - 1]) * f;
  }
  const waveAt = (b, t) => Math.min(b.reach, radiusAt(b.o, t));

  const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => 1 - (1 - clamp(x)) ** 3;
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + clamp(a) + ')'; };
  // the same each time it's asked, 0 to 1: a blast looks the same on every replay
  const own = (seed, n) => { const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };

  // One blast as it is at t, with what its look draws with. Distances are in metres
  function scene(env, b, relief, thin = 1) {   // thin: how much of its shading to lay on
    const { P, E, raised, gh, t, ctx: g, big } = env, age = t - b.t;
    const under = relief ? gh(b.lon, b.lat) : 0, high = relief ? Math.max(0, b.alt - under) : 0;   // burst this far over the ground
    const zg = raised ? under * E : 0, zb = raised ? Math.max(b.alt, under) * E : high * E;
    const at = (dx, dy, z) => {   // dx east, dy north; z: up from the ground there, or (abs) from the sea
      const lon = b.lon + dx / DEG, lat = b.lat + dy / DEG;
      return P(lon, lat, (raised ? gh(lon, lat) * E : 0) + (z || 0));
    };
    const abs = (dx, dy, z) => P(b.lon + dx / DEG, b.lat + dy / DEG, z);
    const c = abs(0, 0, zb), c0 = abs(0, 0, zg), e = abs(100, 0, zg), n = abs(0, 100, zg);
    if (!c[2] || !c0[2]) return null;
    const pxm = Math.max(Math.hypot(e[0] - c0[0], e[1] - c0[1]), Math.hypot(n[0] - c0[0], n[1] - c0[1])) / 100;
    const far = b.reach * pxm * 1.6 + 60;
    if (c0[0] < -far || c0[0] > innerWidth + far || c0[1] < -far || c0[1] > innerHeight + far) return null;
    // on the ground, where the wave (a ball about the burst) cuts it
    const cut = (r) => (r > high ? Math.sqrt(r * r - high * high) : 0);
    const trace = (pts, close) => {
      const p = new Path2D(); let on = false;
      for (const q of pts) { if (!q[2]) { if (!close) on = false; continue; } if (on) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); on = true; }
      if (close && on) p.closePath();
      return p;
    };
    const ring = (r, wob) => { const l = []; for (let i = 0; i < 96; i++) { const a = i / 96 * TAU, k = r * (wob ? wob(a) : 1); l.push(at(Math.cos(a) * k, Math.sin(a) * k)); } return trace(l, true); };
    const level = (r, z) => { const l = []; for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; l.push(abs(Math.cos(a) * r, Math.sin(a) * r, z)); } return trace(l, true); };
    const line = (pts) => trace(pts, false);
    const wave = waveAt(b, t), R = cut(wave), reach = Math.max(1, cut(b.reach)), left = clamp(1 - (age - b.took) / STAYS);
    return {
      g, b, age, at, abs, ring, level, line, wave, R, reach, high, zg, zb, c, c0, pxm, big,
      moving: age < b.took, going: clamp(1 - (age - b.took) / 6),   // going: 1 while the wave's out, then to 0 in six seconds
      left: left ** 1.4, seed: b.t % 1000, hot: env.look.blast.hot, core: env.look.blast.core, edge: env.look.blast.edge, paper: env.look.ui.bg,
      stroke(p, col, a, w) { if (a <= 0) return; g.strokeStyle = rgba(col, a); g.lineWidth = w * big; g.stroke(p); },
      fill(p, col, a) { if (a <= 0) return; g.fillStyle = rgba(col, a * thin); g.fill(p); },
    };
  }

  // The fireball, where it burst: as big as its yield makes it, and never too small to see
  function fireball(S, k = 1) {
    const life = Math.max(5, S.b.took * 1.1), f = S.age / life;
    if (f >= 1) return;
    const r = Math.max(7 * S.big, S.b.r0 * (1 + 1.6 * ease(f * 3)) * S.pxm) * k, a = (1 - f) ** 0.8, [x, y] = S.c;
    const gr = S.g.createRadialGradient(x, y, 0, x, y, r * 1.7);
    gr.addColorStop(0, rgba(S.core, a)); gr.addColorStop(0.42, rgba(S.core, a * 0.9)); gr.addColorStop(0.58, rgba(S.hot, a * 0.8)); gr.addColorStop(1, rgba(S.hot, 0));
    S.g.fillStyle = gr; S.g.beginPath(); S.g.arc(x, y, r * 1.7, 0, TAU); S.g.fill();
  }
  const NICE = [100, 250, 500, 1000, 2000, 5000, 10000, 20000];
  const step = (reach, n) => NICE.find((x) => reach / x <= n) || 50000;

  // In the tilted looks the wave stands over the ground too, as the ball it is, while it's out
  // and for the six seconds after. Where it is: az round it, up from 0 at the ground to 1 on top
  function ball(S) {
    const lift = S.zb - S.zg, low = S.wave > lift ? Math.asin(Math.max(-1, -lift / S.wave)) : -Math.PI / 2;
    return (az, up) => { const u = low + (Math.PI / 2 - low) * up, r = S.wave * Math.cos(u); return S.abs(Math.cos(az) * r, Math.sin(az) * r, S.zb + S.wave * Math.sin(u)); };
  }
  const SHELL = {
    // a honeycomb force field, some panels brighter than others; it goes a panel at a time
    honeycomb(S) {
      const on = ball(S), N = 7, w = Math.sqrt(3), faint = new Path2D(), lit = new Path2D();
      for (let q = -N - 4; q <= N + 4; q++) for (let r = -N - 1; r <= N + 1; r++) {
        const x = (q + (r & 1) / 2) * w, y = r * 1.5, d = Math.hypot(x, y) / (N * 1.5), k = own(S.seed, q * 31 + r * 7);
        if (d > 0.98 || k > S.going * 1.05) continue;
        const pts = [];
        for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, px = x + Math.cos(a) * 0.9, py = y + Math.sin(a) * 0.9; pts.push(on(Math.atan2(py, px), 1 - Math.min(1, Math.hypot(px, py) / (N * 1.5)))); }
        if (pts.some((p) => !p[2])) continue;
        (Math.sin(S.age * 3 + k * 40) > 0.75 || S.going < 1 && k > S.going * 0.8 ? lit : faint).addPath(S.line([...pts, pts[0]]));
      }
      const a = 0.4 + 0.6 * S.going;
      S.fill(faint, S.edge, 0.05 * a); S.stroke(faint, S.edge, 0.34 * a, 1);
      S.fill(lit, S.edge, 0.24 * a); S.stroke(lit, S.core, 0.7 * a, 1.1);
    },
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
  };
  const trace = (l) => { const p = new Path2D(); l.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); return p; };
  const shell = (S, how) => { if (S.going > 0 && S.wave > 0) SHELL[how](S); };

  const LOOK = {
    // TACTICAL: the table's hexagon lattice lights up as the wave crosses it, under a beam
    // and a honeycomb dome
    hex(S) {
      const s = S.reach / 13, w = Math.sqrt(3) * s, front = new Path2D(), lit = new Path2D();
      for (let q = -14; q <= 14; q++) for (let r = -10; r <= 10; r++) {
        const x = (q + (r & 1) / 2) * w, y = r * 1.5 * s, d = Math.hypot(x, y);
        if (d > S.R) continue;
        const pts = [];
        for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; pts.push(S.at(x + Math.cos(a) * s * 0.88, y + Math.sin(a) * s * 0.88)); }
        if (pts.some((p) => !p[2])) continue;
        (S.moving && S.R - d < s * 3 ? front : lit).addPath(S.line([...pts, pts[0]]));
      }
      S.fill(lit, S.edge, 0.1 * S.left); S.stroke(lit, S.edge, 0.42 * S.left, 1);
      S.fill(front, S.hot, 0.38); S.stroke(front, S.core, 0.85, 1.2);
      S.stroke(S.ring(S.R), S.hot, S.moving ? 0.95 : 0.7 * S.left, 2);
      shell(S, 'honeycomb');
      if (S.going > 0) {   // the beam
        const [x, y] = S.c0, top = y - 230 * S.big * ease(S.age / 1.2), gr = S.g.createLinearGradient(0, y, 0, top);
        gr.addColorStop(0, rgba(S.core, 0.75 * S.going)); gr.addColorStop(1, rgba(S.hot, 0));
        S.g.fillStyle = gr; S.g.beginPath(); S.g.moveTo(x - 3 * S.big, y); S.g.lineTo(x + 3 * S.big, y); S.g.lineTo(x + 10 * S.big, top); S.g.lineTo(x - 10 * S.big, top); S.g.closePath(); S.g.fill();
      }
      fireball(S);
    },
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
    // FLAT: ranged like a gunsight: a ring at each round distance as the wave passes it,
    // and a scale of ticks round the edge
    ranged(S) {
      const rim = S.ring(S.R), by = step(S.reach, 5);
      S.fill(rim, S.hot, 0.12 * S.left);
      for (let r = by; r < S.R - by * 0.15; r += by) { S.stroke(S.ring(r), S.edge, 0.5 * S.left, 1); }
      const ticks = new Path2D(), k = S.R / S.reach;
      for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, o = S.R + S.reach * (i % 6 ? 0.03 : 0.075) * k; ticks.addPath(S.line([S.at(Math.cos(a) * S.R, Math.sin(a) * S.R), S.at(Math.cos(a) * o, Math.sin(a) * o)])); }
      S.stroke(ticks, S.edge, 0.85 * S.left, 1.2); S.stroke(rim, S.moving ? S.core : S.hot, 0.95 * S.left, 2.2);
      cross(S, 0.12, S.edge, 0.8 * S.left);
      fireball(S);
    },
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
  };
  // a cross at ground zero, its arms this share of the wave long; x: on the slant
  function cross(S, k, col, a, x) {
    const r = Math.max(8 / S.pxm * S.big, S.R * k), q = x ? r * 0.7 : 0, l = new Path2D();
    for (const [u, v] of x ? [[q, q], [q, -q]] : [[r, 0], [0, r]]) l.addPath(S.line([S.at(-u, -v), S.at(u, v)]));
    S.stroke(l, col, a, x ? 3 : 1.2);
  }
  // slanting lines across a circle, n of them, go of the way drawn
  function hatch(S, r, n, go) {
    const l = new Path2D(), c = Math.SQRT1_2;
    for (let i = 0; i < n * go; i++) {
      const off = ((i + 0.5) / n * 2 - 1) * r, half = Math.sqrt(r * r - off * off), pts = [];
      for (let k = 0; k <= 8; k++) { const u = (k / 4 - 1) * half; pts.push(S.at((u + off) * c, (u - off) * c)); }
      l.addPath(S.line(pts));
    }
    return l;
  }

  const now = (rec, t) => (rec.blasts || []).filter((b) => t >= b.t && t < b.until);
  // The ground each reaches: under the units
  function draw(env, opt) {
    const up = now(opt.rec, env.t);
    for (const b of up) {
      // a salvo's overlap: each is shaded lighter, so together they don't hide what's under them
      const n = up.filter((x) => Math.hypot(x.lon - b.lon, x.lat - b.lat) * DEG < b.reach).length, S = scene(env, b, opt.relief, n ** -0.8);
      if (!S) continue;
      env.ctx.save(); (LOOK[env.look.blast.how] || LOOK.ranged)(S); env.ctx.restore();
    }
  }
  // The flash, over them: only about the burst, not the whole screen, as a salvo would strobe.
  // It's a second long, or longer at speed, to be seen
  function flashes(env, opt) {
    const long = 0.9 * Math.max(1, Math.min(8, opt.speed));
    for (const b of now(opt.rec, env.t)) {
      const f = (env.t - b.t) / long;
      if (f >= 1) continue;
      const S = scene(env, b, opt.relief);
      if (!S) continue;
      const r = Math.min(Math.max(innerWidth, innerHeight) * 0.45, Math.max(46 * S.big * Math.min(2.2, b.kt ** 0.16), S.reach * 0.55 * S.pxm)), a = (1 - f) ** 2, [x, y] = S.c, white = env.look.ink ? S.hot : '#ffffff';
      const gr = S.g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rgba(white, a)); gr.addColorStop(0.25, rgba(white, a * 0.75)); gr.addColorStop(1, rgba(white, 0));
      S.g.save(); S.g.fillStyle = gr; S.g.beginPath(); S.g.arc(x, y, r, 0, TAU); S.g.fill(); S.g.restore();
    }
  }
  // What each was, over its ground zero: the yield, and how far the wave has got. The
  // latest wins where they'd print over each other
  function labels(env, opt) {
    const g = env.ctx, taken = [], size = 19 * env.big, small = 12 * env.big;
    for (const b of now(opt.rec, env.t).reverse()) {
      const S = scene(env, b, opt.relief), a = S && clamp((b.t + b.took + 20 - env.t) / 5);
      if (!S || !a) continue;
      const x = S.c0[0], y = S.c0[1] + Math.max(22, Math.min(60, S.b.r0 * 2.6 * S.pxm)) * env.big;
      if (taken.some((q) => Math.abs(q[0] - x) < 90 * env.big && Math.abs(q[1] - y) < 36 * env.big)) continue;
      taken.push([x, y]);
      g.save(); g.globalAlpha = a; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = env.look.ui.bg;
      const type = (w, px) => env.look.label.replace(/^\d+ [\d.]+px/, w + ' ' + px + 'px');
      for (const [text, dy, font, col] of [[yieldName(b.kt), 0, type(700, size), env.look.blast.word || S.hot], [opt.distance(S.wave), size * 0.95, type(600, small), env.look.ui.hi]]) { g.font = font; g.strokeText(text, x, y + dy); g.fillStyle = col; g.fillText(text, x, y + dy); }
      g.restore();
    }
  }

  window.Blasts = { find, caught, yieldName, radiusAt, waveAt, draw, flashes, labels };
})();
