/* The weather over the map, from the mission's file (a recording has none): cloud, the more
 * the worse it is, drifting with the wind, and lightning in a storm (the game has no dark). Drawn under the
 * units, each look's own way (its sky, in its file). How much there is and which way it goes
 * are the mission's; where each cloud is isn't known, nor how tall, so that's only scenery.
 *
 * On a tilted look a cloud can be solid: it stands at the mission's height, over its shadow,
 * and lit from inside by lightning. It's made once for the way the map's turned, then
 * stamped, so only turning the map costs more. The amount sets how many big ones there are,
 * and each brings the smaller ones round it.
 *
 * A flat look is a chart, and doesn't make up where the clouds are: it marks the ground as
 * high as they are (mark), which is so, and the map's key has the rest. Lightning lights its edges.
 *
 * It goes by the recording's time, so pausing, winding back and videos all work. Lightning goes by clock, in real seconds.
 *
 * window.Sky = { draw(env, sky, { size, since, clock, pitch, fade, units, big }), clouds(weather),
 *   level(weather), flash(weather, seconds), high(look, sky), reach(R, m, level), mark(ctx, look, sky, { R, m, P, big }),
 *   fill(ctx, look, path, { at, w, h, px }), STYLES }
 */
(function () {
  'use strict';
  const MOST = 30, R = 100, KINDS = 4;   // clouds at the worst; a stamp's half width, and how many different ones
  const STYLES = Looks.drawings('sky');
  const TALL = 0.62, HALF = 120, FINE = 2;   // a solid cloud: how tall for its width; its picture's half width, and pixels to each unit of it
  function dice(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // How many clouds, and how many of them are dark, for how bad the weather is (0 to 1): some
  // of them once it's overcast, and all of them in a storm
  function clouds(w) {
    w = Math.max(0, Math.min(1, w || 0));
    const n = Math.round(MOST * w);
    return { n, dark: Math.round(n * Math.max(0, Math.min(1, (w - 0.6) / 0.2))) };
  }
  // What the game's mission editor calls it: a fifth of its slider each
  const LEVELS = ['Clear', 'Scattered cloud', 'Moderate cloud', 'Overcast', 'Thunderstorm'];
  const level = (w) => LEVELS[Math.max(0, Math.min(4, Math.floor((w || 0) * 5 + 1e-6)))];
  // Lightning, how bright it is (0 to 1) at a time in seconds, and which strike it is. The game
  // has it all the while there's a storm, 2 to 19 seconds apart; that's easily missed on a map,
  // so it's oftener here. It starts at 0.6 or 0.75 there, by which clouds you've set it to have;
  // here where either has it. (No more than two flares to a strike, so it can't strobe)
  const APART = 4.5;
  function flash(w, t) {
    if (!(w > 0.75) || !(t >= 0)) return null;
    const k = Math.floor(t / APART), rnd = dice(k * 7919 + 13); rnd();
    const s = t - k * APART - rnd() * (APART - 1.8);
    return s >= 0 && s < 1 ? { k, bright: (1 - s) ** 1.4 * (s > 0.12 && s < 0.22 ? 0.45 : 1) } : null;
  }
  // A flat look's: one strike, s seconds after it's called for (app.js), how bright. The whole
  // edge of the screen flashing over and over would look like an alarm
  const strike = (w, s) => (w > 0.75 && s >= 0 && s < 1 ? (1 - s) ** 1.4 : 0);
  // The weather, if there's cloud and it's for a flat look to mark; else null. The mission's figure is above the sea, as the
  // map's heights are, and the game's cloud is thicker than any hill standing in it is tall
  function high(look, sky) { return look.flat && sky && clouds(sky.weather).n ? sky : null; }
  // The outline of the ground at least that high: rings of [column, row, ...] of the height
  // grid (off its edge counts as low, so they all close). Traced once for a map and a height
  const traced = new WeakMap(), LEAST = 8;   // (a ring of fewer points is a speck)
  function reach(R, m, level) {
    let had = traced.get(R);
    if (!had) traced.set(R, had = new Map());
    if (had.has(level)) return had.get(level);
    const S = Wire.smooth(R), { w, h } = R, W = w + 2, next = new Map(), spot = new Map(), rings = [];
    const at = (c, r) => (c < 0 || r < 0 || c >= w || r >= h ? -1 : S[r * w + c]);
    // (a crossing is known by the grid point it's after, and whether it's along or down)
    const cross = (c, r, down, a, b) => {
      const id = ((r + 1) * W + c + 1) * 2 + down;
      if (!spot.has(id)) { const f = (level - a) / (b - a); spot.set(id, down ? [c, r + f] : [c + f, r]); }
      return id;
    };
    const join = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { const l = next.get(x); if (l) l.push(y); else next.set(x, [y]); } };
    for (let r = -1; r < h; r++) for (let c = -1; c < w; c++) {
      const a = at(c, r), b = at(c + 1, r), d = at(c, r + 1), e = at(c + 1, r + 1), A = a >= level, B = b >= level, D = d >= level, E = e >= level;
      if (A === B && B === D && D === E) continue;
      const p = [];
      if (A !== B) p.push(cross(c, r, 0, a, b));
      if (B !== E) p.push(cross(c + 1, r, 1, b, e));
      if (D !== E) p.push(cross(c, r + 1, 0, d, e));
      if (A !== D) p.push(cross(c, r, 1, a, d));
      join(p[0], p[1]); if (p.length > 2) join(p[2], p[3]);
    }
    for (const start of next.keys()) {
      const ring = []; let id = start;
      while (id !== undefined) { ring.push(...spot.get(id)); const l = next.get(id); next.delete(id); id = l.find((x) => next.has(x)); }
      if (ring.length >= LEAST * 2) rings.push(ring);
    }
    had.set(level, rings);
    return rings;
  }
  // Marked on a flat look's map, in the look's own way
  function mark(ctx, look, sky, o) {
    const { R, m, P } = o, rings = sky.cloud > 0 ? reach(R, m, sky.cloud) : [];
    if (!rings.length) return;
    const on = (c, r) => P(((c + 0.5) / R.w - 0.5) * m.size[0] / Wire.DEG, (0.5 - (r + 0.5) / R.h) * m.size[1] / Wire.DEG, 0);
    const p = on(0, 0), x = on(R.w, 0), y = on(0, R.h), path = new Path2D();
    const ax = (x[0] - p[0]) / R.w, ay = (x[1] - p[1]) / R.w, bx = (y[0] - p[0]) / R.h, by = (y[1] - p[1]) / R.h;
    for (const g of rings) {
      for (let i = 0; i < g.length; i += 2) path[i ? 'lineTo' : 'moveTo'](p[0] + g[i] * ax + g[i + 1] * bx, p[1] + g[i] * ay + g[i + 1] * by);
      path.closePath();
    }
    fill(ctx, look, path, { at: P(0, 0, 0), w: innerWidth, h: innerHeight, px: o.big || 1 });
  }
  // The look's own way of it, over a path: the ground, or a sample for the key. S.at is where
  // the map's middle is, for a pattern to stay put on the ground; S.tile makes one, w by h. (S.sample: it's the key's)
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  function fill(ctx, look, path, S) {
    const px = S.px || 1, at = S.at || [0, 0];
    STYLES[look.sky](ctx, Object.assign({ path, px, ui: look.ui, rgba: Wire.rgba, canvas, tile(w, h, draw) {
      const k = Math.max(1, Math.hypot(ctx.getTransform().a, ctx.getTransform().b)) * px, cv = canvas(Math.round(w * k), Math.round(h * k));
      const g = cv.getContext('2d'); g.scale(cv.width / w, cv.height / h); draw(g);
      const p = ctx.createPattern(cv, 'repeat'); p.setTransform({ a: w * px / cv.width, b: 0, c: 0, d: h * px / cv.height, e: at[0], f: at[1] }); return p;
    } }, S, { px, at: [at[0], at[1]] }));
  }
  // Where they are: scattered evenly, the same each time
  const FIELD = Array.from({ length: MOST }, (_, i) => ({ u: (i * 0.754877 + 0.21) % 1, v: (i * 0.56984 + 0.4) % 1, r: 5200 + ((i * 7919) % 100) * 46, kind: i % KINDS }));

  // Round a solid look's big ones, medium and small ones of their own: each big one has a few
  // or none, off to one side of it, so they gather and leave gaps. (off, on: how far from it
  // and which way, for its size; lone medium ones, far from any, are only further off)
  const SMALLER = FIELD.flatMap((f, i) => {
    const rnd = dice(i * 389 + 53), way = rnd() * Math.PI * 2, l = [], add = (size, off, spread) => { const a = way + (rnd() - 0.5) * spread; l.push({ of: i, size, kind: (size === 1 ? 4 : 6) + Math.floor(rnd() * 2), x: Math.cos(a) * off * 1.15, y: Math.sin(a) * off * 0.85 }); };
    for (let k = [1, 2, 0, 1, 1, 2][i % 6]; k--;) add(1, (k ? 2.6 : 1.45) + rnd() * 0.5, 1.6);
    for (let k = [2, 4, 1, 3, 0][i % 5]; k--;) add(2, 1.15 + rnd() * 1.5, 2.4);
    return l;
  });
  const SPAN = [1, 0.64, 0.38], sizeOf = (kind) => (kind < 4 ? 0 : kind < 6 ? 1 : 2);   // how wide each size's picture is, for a big one's

  // Each kind is drawn once for a look, and stamped
  let stamps = null, key = '', views = null, turned = '';
  function puffsOf(kind) {
    const rnd = dice(kind * 977 + 31), puffs = [[0, 0, 44]];
    for (let i = 0; i < 6; i++) { const a = (i + rnd() * 0.7) / 6 * Math.PI * 2, d = 30 + rnd() * 20; puffs.push([Math.cos(a) * d * 1.25, Math.sin(a) * d * 0.8, 24 + rnd() * 16]); }
    return { puffs, rnd };
  }
  // A solid one's, big, medium and small, so there's somewhere for the eye to go: one mass off
  // the middle with a crown on it, lobes much smaller running off to one side, and little ones
  // tucked in where those meet. Each is [x, y, r, z, size]: z how far up its middle is, and
  // size 0 for the big, 1 the medium, 2 the small. (A look whose drawing gives it
  // shape enough, as flat planes do, can have them alike: even)
  function massOf(kind) {
    const rnd = dice(kind * 613 + 97), way = (kind % 2) * Math.PI + (rnd() - 0.5) * 1.3, co = Math.cos(way), si = Math.sin(way), out = [], between = (a, b) => a + (b - a) * rnd();
    // (along: the way it trails, roughly east or west, so it lies across the map as you first see it)
    const put = (size, along, side, r, z = 0) => out.push([along * co - side * si, along * si + side * co, r, z, size]);
    const lean = rnd() < 0.5 ? 1 : -1;
    put(0, -32, 0, between(48, 53));
    put(0, -30 + between(-8, 8), lean * between(2, 10), between(29, 33), between(27, 33));   // the crown
    put(1, between(20, 26), lean * between(10, 16), between(33, 37), 4);
    put(1, between(54, 60), lean * between(-4, 4), between(22, 26));
    put(1, between(-14, -4), -lean * between(38, 44), between(24, 28));
    for (const [a, s, r, z] of [[0, 30, 14, 26], [-70, 30, 15, 10], [44, 34, 13, 6], [40, -20, 15, 6], [80, 8, 11, 0], [22, -36, 12, 2], [-58, -40, 12, 4], [2, -2, 13, 34]]) put(2, a + between(-4, 4), lean * (s + between(-4, 4)), r * between(0.8, 1.15), z);
    return { puffs: out, rnd };
  }
  // A smaller cloud isn't a big one shrunk, which would shrink its hexes or facets too: it's
  // made of the smaller lobes alone, drawn as they are on a big one
  function bitOf(kind) {
    const rnd = dice(kind * 421 + 11), way = (kind % 2) * Math.PI + (rnd() - 0.5), co = Math.cos(way), si = Math.sin(way), lean = rnd() < 0.5 ? 1 : -1;
    const l = sizeOf(kind) === 1 ? [[-18, 0, 32, 0, 1], [16, 8, 23, 0, 1], [38, 2, 14, 0, 2], [-4, -24, 13, 0, 2], [-44, 12, 11, 0, 2]] : [[-9, 0, 17, 0, 2], [10, 4, 12, 0, 2], [23, 0, 7, 0, 2]];
    return { rnd, puffs: l.map(([a, s, r, z, size]) => { const x = a + (rnd() - 0.5) * 5, y = lean * (s + (rnd() - 0.5) * 5); return [x * co - y * si, x * si + y * co, r * (0.9 + rnd() * 0.2), z, size]; }) };
  }
  const shapeOf = (style, kind) => (sizeOf(kind) ? bitOf(kind) : style.even ? puffsOf(kind) : massOf(kind));
  function sheet(w, h, k) {   // a canvas with 0, 0 in its middle, k pixels to a unit
    const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);
    return [cv, c];
  }
  // One for the way the map's turned: as it turns, the last way's are wiped and used again
  const spare = [];
  function viewSheet(half, k) {
    const w = Math.round(half * 2 * k), i = spare.findIndex((cv) => cv.width === w); if (i < 0) return sheet(half * 2, half * 2, k);
    const cv = spare.splice(i, 1)[0], c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, w); c.setTransform(k, 0, 0, k, w / 2, w / 2);
    return [cv, c];
  }
  // what a look draws one with: S
  function pens(look, puffs, rnd, dark, cv, more) {
    // how far into the cloud a place is: 0 or less outside, 1 at the thickest
    const deep = (x, y) => puffs.reduce((m, [a, b, r]) => Math.max(m, 1 - Math.hypot(x - a, y - b) / r), -1);
    return Object.assign({ puffs, deep, dark, rnd, ui: look.ui, rgba: Wire.rgba,
      // the line round all of it, k its size, filled inside
      round(g, k, fill, line, w) {
        const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const q = o.getContext('2d'); q.setTransform(g.getTransform());
        const disc = (d) => { q.beginPath(); for (const [x, y, r] of puffs) if (r * k + d > 0) { q.moveTo(x * k + r * k + d, y * k); q.arc(x * k, y * k, r * k + d, 0, Math.PI * 2); } q.fill(); };
        q.fillStyle = line; disc(0); q.globalCompositeOperation = 'source-in'; q.fillRect(-200, -200, 400, 400);
        q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#000'; disc(-w); q.globalCompositeOperation = 'destination-over'; q.fillStyle = fill; disc(-w);
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(o, 0, 0); g.restore();
      },
    }, more);
  }
  function make(look, kind, dark) {
    const [cv, c] = sheet(R * 2.6, R * 2.6, 2), { puffs, rnd } = puffsOf(kind);
    STYLES[look.sky](c, pens(look, puffs, rnd, dark, cv));
    return cv;
  }

  // A solid cloud: domes on a flat base, cut across into slices (a look's slice draws each, h
  // from 0 at the base to 1), or whatever its solid draws in the round
  const cut = (puffs, h) => puffs.map(([x, y, r, z = 0, size]) => [x, y, r * Math.sqrt(Math.max(0, 1 - ((h - z) / r) ** 2)), size, (h - z) / r]).filter((p) => p[2] > 1);
  function slices(look, style, kind, dark) {
    const id = kind + (dark ? 'r' : ''); let l = stamps.get(id);
    if (l) return l;
    const { puffs } = shapeOf(style, kind), wide = R * 2.2 * SPAN[sizeOf(kind)], top = Math.max(...puffs.map((p) => p[2] + (p[3] || 0))) * 0.96;
    l = [];
    for (let i = 0; i < style.layers; i++) {
      const k = i / (style.layers - 1), at = cut(puffs, k * top), [cv, c] = sheet(wide, wide, 1.6);
      style.slice(c, pens(look, at, dice(kind * 131 + i * 17 + 5), dark, cv, { h: k }));
      l.push({ cv, wide, up: k * top * TALL });
    }
    stamps.set(id, l); return l;
  }
  function solid(look, style, kind, dark, b, pitch) {
    const id = kind + (dark ? 'r' : ''); let cv = views.get(id), c;
    if (cv) return cv;
    const half = HALF * SPAN[sizeOf(kind)]; [cv, c] = viewSheet(half, FINE);
    const co = Math.cos(b), si = Math.sin(b), lie = Math.cos(pitch), up = Math.sin(pitch);
    if (style.solid) {
      const { puffs, rnd } = shapeOf(style, kind);
      // (at: a place in the cloud, on the picture; back: how far off it is)
      style.solid(c, pens(look, puffs, rnd, dark, cv, { tall: TALL, at: (x, y, h) => [x * co + y * si, (y * co - x * si) * lie - h * TALL * up], back: (x, y) => x * si - y * co }));
    } else for (const s of slices(look, style, kind, dark)) {
      c.save(); c.transform(co, -si * lie, si, co * lie, 0, -s.up * up); c.drawImage(s.cv, -s.wide / 2, -s.wide / 2, s.wide, s.wide); c.restore();
    }
    views.set(id, cv); return cv;
  }
  function shadow(look, style, kind, b, pitch) {
    const id = 's' + kind, wide = R * 2.2 * SPAN[sizeOf(kind)], half = HALF * SPAN[sizeOf(kind)]; let cv = views.get(id), c, flat = stamps.get(id);
    if (cv) return cv;
    if (!flat) { const { puffs, rnd } = shapeOf(style, kind); let g; [flat, g] = sheet(wide, wide, 1); style.shadow(g, pens(look, puffs, rnd, false, flat)); stamps.set(id, flat); }
    [cv, c] = viewSheet(half, 1);
    c.transform(Math.cos(b), -Math.sin(b) * Math.cos(pitch), Math.sin(b), Math.cos(b) * Math.cos(pitch), 0, 0); c.drawImage(flat, -wide / 2, -wide / 2, wide, wide);
    views.set(id, cv); return cv;
  }
  // Lightning in one: the cloud's own picture in the look's colour for it (style.flash), so
  // it's its hexes or its dots that light up, brightest at one place inside
  let glow = null;
  function lit(look, style, img, k) {
    const w = img.width, c = glow.getContext('2d'), x = w * (0.38 + (k * 0.37) % 0.24), y = w * 0.5;
    if (glow.width !== w) glow.width = glow.height = w;
    c.globalCompositeOperation = 'copy'; c.drawImage(img, 0, 0);
    const g = c.createRadialGradient(x, y, 0, x, y, w * 0.46), col = style.flash(look.ui); g.addColorStop(0, Wire.rgba(col, 1)); g.addColorStop(0.5, Wire.rgba(col, 0.75)); g.addColorStop(1, Wire.rgba(col, 0));
    c.globalCompositeOperation = 'source-in'; c.fillStyle = g; c.fillRect(0, 0, w, w);
    c.globalCompositeOperation = 'source-over'; for (let more = style.glow || 0; more > 1; more--) c.drawImage(glow, 0, 0);   // (over 1: thin cloud, lit harder than it's drawn)
    return glow;
  }
  // and the bolt, forked, across the inside of it. (Not down to the ground: that'd say where it
  // hit, which nobody knows, and beside a unit it'd look like an attack)
  // The look's own way (style.bolt), or none if that's false; else as a real one looks
  function bolt(ctx, style, col, x, y, r, k, big) {
    if (style.bolt === false) return;
    const rnd = dice(k * 31 + 7), n = 7, way = rnd() < 0.5 ? -1 : 1, at = [];
    for (let i = 0; i <= n; i++) at.push([x + way * r * (i / n - 0.5) * 0.9, y + r * ((i / n - 0.5) * 0.16 + (rnd() - 0.5) * 0.17)]);
    const runs = [at, ...[[2, -1], [4, 1]].map(([i, up]) => { const [a, b] = at[i]; return [[a, b], [a + way * r * 0.1, b + up * r * 0.1], [a + way * r * 0.23, b + up * r * 0.14]]; })];
    ctx.save(); ctx.lineJoin = 'miter';
    if (style.bolt) style.bolt(ctx, { runs, r, way, col, rnd, px: big, rgba: Wire.rgba });
    else {
      ctx.beginPath(); for (const run of runs) run.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...p));
      ctx.strokeStyle = Wire.rgba(col, 0.25); ctx.lineWidth = 7 * big; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8 * big; ctx.stroke();   // (white-hot, whatever colour it lights the cloud)
    }
    ctx.restore();
  }
  // On a flat look, which makes up no clouds, a strike lights the edges of the whole map, as
  // it's nowhere in particular: its own way (storm) or in its colour for it. Only just in from
  // the edge, clear of what you're reading
  function sheetLight(ctx, look, bright, big) {
    const w = innerWidth, h = innerHeight, style = STYLES[look.sky], col = style.flash ? style.flash(look.ui) : look.ui.hi;
    ctx.save();
    if (style.storm) style.storm(ctx, { w, h, bright, px: big, ui: look.ui, rgba: Wire.rgba });
    else {
      const d = Math.min(w, h) * 0.045;
      for (const [x0, y0, x1, y1, ...at] of [[0, 0, 0, d, 0, 0, w, d], [0, h, 0, h - d, 0, h - d, w, d], [0, 0, d, 0, 0, 0, d, h], [w, 0, w - d, 0, w - d, 0, d, h]]) {
        const g = ctx.createLinearGradient(x0, y0, x1, y1); for (const [k, a] of [[0, 0.5], [0.4, 0.17], [1, 0]]) g.addColorStop(k, Wire.rgba(col, a * bright));
        ctx.fillStyle = g; ctx.fillRect(...at);
      }
    }
    ctx.restore();
  }

  // Units come first: cloud's thinned behind each, and behind the name to its right, softly
  // enough that it's the unit you notice. (o.units: where they are on the screen, [x, y, named])
  const THIN = 0.75;
  let layer = null, hole = null;
  // boxes: [left, top, right, bottom] of each cloud, so those with none by them are left alone
  function over(ctx, o, paint, boxes) {
    const near = (x0, y0, x1, y1) => !boxes || boxes.some((b) => x0 < b[2] + 2 && x1 > b[0] - 2 && y0 < b[3] + 2 && y1 > b[1] - 2);
    const at = o.units ? o.units() : [];
    if (!at.length) { paint(ctx); return; }
    if (!layer) layer = document.createElement('canvas');
    if (layer.width !== ctx.canvas.width || layer.height !== ctx.canvas.height) { layer.width = ctx.canvas.width; layer.height = ctx.canvas.height; }
    const c = layer.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, layer.width, layer.height); c.setTransform(ctx.getTransform());
    if (!hole) { hole = document.createElement('canvas'); hole.width = hole.height = 64; const h = hole.getContext('2d'), g = h.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#000'); g.addColorStop(0.6, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)'); h.fillStyle = g; h.fillRect(0, 0, 64, 64); }
    paint(c);
    c.save(); c.globalCompositeOperation = 'destination-out'; c.globalAlpha = THIN; const b = o.big || 1;
    for (const [x, y, named] of at) {
      if (near(x - 24 * b, y - 24 * b, x + 24 * b, y + 24 * b)) c.drawImage(hole, x - 24 * b, y - 24 * b, 48 * b, 48 * b);
      if (named && near(x - 22 * b, y - 34 * b, x + 218 * b, y + 34 * b)) c.drawImage(hole, x - 22 * b, y - 34 * b, 240 * b, 68 * b);
    }
    c.restore();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(layer, 0, 0); ctx.restore();
  }

  function drawSolid(env, sky, o, style, n, dark, place) {
    const { ctx, P, look, E } = env, z = (sky.cloud || 0) * E, deg = env.map.getBearing(), b = deg * Math.PI / 180, view = Math.round(deg * 2) + '/' + Math.round(o.pitch * 115);
    if (view !== turned || !views) { turned = view; if (views) spare.push(...views.values()); views = new Map(); }
    const all = [];
    const spots = FIELD.slice(0, n).map(place), SOME = SMALLER.filter((s) => s.of < n);
    for (let i = 0; i < n + SOME.length; i++) {
      const s = i < n ? null : SOME[i - n], at = s ? s.of : i, f = s || FIELD[i], { u, v, wide } = spots[at], lon = spots[at].lon + (s ? s.x * wide : 0), lat = spots[at].lat + (s ? s.y * wide : 0), p = P(lon, lat, z);
      if (!p[2]) continue;
      const e = P(lon + Math.cos(b) * wide, lat - Math.sin(b) * wide, z), r = Math.hypot(e[0] - p[0], e[1] - p[1]);
      const low = env.raised ? env.gh(lon, lat) * E : 0, q = low < z ? P(lon, lat, low) : null;   // (a hill can stand higher than the cloud)
      const y1 = q && q[2] ? Math.max(p[1], q[1]) : p[1];
      if (!(r > 3) || p[0] < -r * 1.2 || p[0] > innerWidth + r * 1.2 || y1 < -r || p[1] > innerHeight + r) continue;
      const a = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 9) * Math.max(0, Math.min(1, (1300 - r) / 900)) * o.fade;
      if (a > 0.02) all.push({ f, p, q: q && q[2] ? q : null, r, a, dark: at < dark, big: !s, i });
    }
    all.sort((x, y) => x.p[1] - y.p[1]);   // the far ones first
    if (!all.length) return;
    if (sky.weather > 0.75 && !glow) glow = document.createElement('canvas');
    // (one of the big ones you can see, out from under the panels if there is one; the same one for the whole of a strike)
    const clear = (c) => (c.p[0] > innerWidth * 0.1 && c.p[0] < innerWidth * 0.76 && c.p[1] > innerHeight * 0.3 && c.p[1] < innerHeight * 0.85 ? 0 : MOST);
    const f = flash(sky.weather, o.clock), hit = f && all.filter((c) => c.big).sort((x, y) => (x.i * 7 + f.k * 11) % MOST + clear(x) - (y.i * 7 + f.k * 11) % MOST - clear(y))[0];
    const half = (r, f) => r * HALF / R * SPAN[f.size || 0];
    const put = (ctx, cv, x, y, r, f) => { const w = half(r, f); ctx.drawImage(cv, x - w, y - w, w * 2, w * 2); };
    ctx.save();
    for (const c of all) if (c.q) { ctx.globalAlpha = c.a; put(ctx, shadow(look, style, c.f.kind, b, o.pitch), c.q[0], c.q[1], c.r, c.f); }
    ctx.restore();
    over(ctx, o, (ctx) => { ctx.save(); for (const c of all) {
      ctx.globalAlpha = c.a * (style.alpha || 1); put(ctx, solid(look, style, c.f.kind, c.dark, b, o.pitch), c.p[0], c.p[1], c.r, c.f);
      if (c === hit) { ctx.globalAlpha = c.a * f.bright * Math.min(1, style.glow || 0.7); put(ctx, lit(look, style, solid(look, style, c.f.kind, c.dark, b, o.pitch), f.k), c.p[0], c.p[1], c.r, c.f); ctx.globalAlpha = c.a * Math.min(1, f.bright * 1.2); bolt(ctx, style, style.flash(look.ui), c.p[0], c.p[1], c.r, f.k, o.big || 1); }
    } ctx.restore(); }, hit ? null : all.map((c) => { const w = half(c.r, c.f); return [c.p[0] - w, c.p[1] - w, c.p[0] + w, c.p[1] + w]; }));   // (lightning goes outside its cloud)
  }

  function draw(env, sky, o) {
    const { n, dark } = clouds(sky.weather), size = o.size;
    if (env.look.flat) { const s = strike(sky.weather, o.clock); if (s) sheetLight(env.ctx, env.look, s, o.big || 1); return; }
    if (!n || !size || o.fade <= 0) return;
    const { ctx, P, look, E } = env, k = look.sky + look.ui.bg + look.ui.ui;
    if (k !== key) { key = k; stamps = new Map(); views = null; spare.length = 0; }
    const DEG = Wire.DEG, W = size[0] * 1.3, H = size[1] * 1.3, a = ((sky.windFrom || 0) + 180) * Math.PI / 180, far = (sky.wind || 0) * o.since;
    const dx = Math.sin(a) * far / W, dy = Math.cos(a) * far / H, z = (sky.cloud || 0) * E, lie = Math.max(0.35, Math.cos(o.pitch)), wrap = (v) => v - Math.floor(v);
    const grow = Math.max(1, Math.sqrt(size[0] * size[1]) / 81920) ** 0.85;   // (bigger on the bigger maps, or a storm there would be a few clouds)
    const place = (f) => { const u = wrap(f.u + dx), v = wrap(f.v + dy); return { u, v, wide: f.r * grow / DEG, lon: (u - 0.5) * W / DEG, lat: (v - 0.5) * H / DEG }; };
    const style = STYLES[look.sky];
    if (style && typeof style === 'object') { drawSolid(env, sky, o, style, n, dark, place); return; }
    const all = [], seen = [];
    for (let i = 0; i < n; i++) {
      const f = FIELD[i], { u, v, lon, lat, wide } = place(f), p = P(lon, lat, z);
      if (!p[2]) continue;
      const e = P(lon + wide, lat, z), s = P(lon, lat + wide, z), r = Math.max(Math.hypot(e[0] - p[0], e[1] - p[1]), Math.hypot(s[0] - p[0], s[1] - p[1])) * 1.55;
      if (!(r > 3) || p[0] < -r || p[1] < -r || p[0] > innerWidth + r || p[1] > innerHeight + r) continue;
      // (it comes and goes at the edges of the map, and thins as you go in close, under it)
      const edge = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 9), close = Math.max(0, Math.min(1, (2400 - r) / 1600));
      const alpha = edge * close * o.fade;
      if (alpha < 0.02) continue;
      const id = f.kind + (i < dark ? 'r' : ''); let st = stamps.get(id);
      if (!st) stamps.set(id, st = make(look, f.kind, i < dark));
      if (o.strike) seen.push({ i, x: p[0], y: p[1], r, lie, a: alpha });
      all.push([alpha, st, p[0] - r, p[1] - r * lie, r * 2, r * 2 * lie]);
    }
    if (all.length) over(ctx, o, (c) => { c.save(); for (const [alpha, ...at] of all) { c.globalAlpha = alpha; c.drawImage(...at); } c.restore(); }, all.map(([, , x, y, w, h]) => [x, y, x + w, y + h]));
    if (seen.length) o.strike(seen, sky.weather);   // (a look that sees to its own lightning)
  }

  window.Sky = { draw, clouds, level, flash, strike, high, reach, mark, fill, STYLES, THIN };
})();
