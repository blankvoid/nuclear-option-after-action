/* Nuclear blasts: found in a recording, and drawn over the ground they reach, each look
 * its own way (its blast: see looks/).
 *
 * The recording has every explosion's Radius as it spreads, five times a second. A nuclear
 * one starts at 50 m times the cube root of its yield in kilotons (57 m for the 1.5 kt
 * bomb, 136 m for 20 kt, 315 m for 250 kt; the biggest ordinary one at about 11 m), so
 * the yield is worked out from that. Its shock wave then goes out at the speed of sound to
 * some 26 times as far. One shot down leaves no such explosion, so it isn't drawn.
 *
 * A plan has none recorded: it says where, how big and by when (rec.planned), and the same sums
 * give the rest.
 *
 * window.Blasts = { find(rec), size(kt), caught(rec, v, s, late), yieldName(kt), waveAt(b, t), draw(env, opt), flashes(env, opt), labels(env, opt) }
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

  // A yield's first radius, how far its wave goes, and how long that takes (metres, seconds)
  function size(kt) { const r0 = 50 * Math.cbrt(kt), reach = r0 * SPREAD; return { r0, reach, took: (reach - r0) / SOUND }; }
  // One in a plan, { at, kt, high, unit }: its wave has just gone all the way at at, its step's
  // time. It's wherever its unit is, so it goes along as that's dragged. Stepping on to it is
  // much faster than it would be, by pace
  const SETTLES = 3, SHOWN = 2.6;   // seconds: from the wave's end to the step, and what a presented one takes on screen
  function planned(p) {
    const { r0, reach, took } = size(p.kt), t = p.at - took - SETTLES, u = p.unit;
    return { o: { series: { Radius: { t: [t, t + took], v: [r0, reach] } } }, t, get lon() { return u.slon[0]; }, get lat() { return u.slat[0]; }, get alt() { return u.salt[0] + p.high; }, kt: p.kt, r0, reach, took, until: t + took + STAYS, weapon: null, at: p.at, unit: u, pace: (took + SETTLES) / SHOWN };
  }
  // rec.blasts: { o, t, lon, lat, alt, kt, r0, reach, took, until, weapon } in order; o.blast says it's one
  function find(rec) {
    rec.blasts = (rec.planned || []).map(planned);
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

  // In the tilted looks the wave stands over the ground too, as the ball it is, while it's out
  // and for the six seconds after. Where it is: az round it, up from 0 at the ground to 1 on top
  function ball(S) {
    const lift = S.zb - S.zg, low = S.wave > lift ? Math.asin(Math.max(-1, -lift / S.wave)) : -Math.PI / 2;
    return (az, up) => { const u = low + (Math.PI / 2 - low) * up, r = S.wave * Math.cos(u); return S.abs(Math.cos(az) * r, Math.sin(az) * r, S.zb + S.wave * Math.sin(u)); };
  }
  const trace = (l) => { const p = new Path2D(); l.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); return p; };
  const shell = (S, how) => { if (S.going > 0 && S.wave > 0) DOMES[how](S); };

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

  // Each look's own: how it draws one, and (in tilted looks) the wave standing over the ground
  const DOMES = Looks.drawings('dome', { TAU, own, clamp, ease, rgba, trace, ball });
  const LOOK = Looks.drawings('blast', { TAU, own, clamp, ease, rgba, radiusAt, trace, shell, fireball, cross, hatch });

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
    const long = 0.9 * Math.max(1, Math.min(8, opt.speed)), planned_ = (b) => 0.9 * Math.max(1, Math.min(8, b.pace));
    for (const b of now(opt.rec, env.t)) {
      const f = (env.t - b.t) / (b.pace ? planned_(b) : long);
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

  window.Blasts = { find, size, caught, yieldName, radiusAt, waveAt, draw, flashes, labels };
})();
