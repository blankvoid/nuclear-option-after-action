/* The ground as a raised wireframe, from the heights of the game's own terrain
 * (game.js reads them from the meshes the game draws it with), with the roads,
 * runways and airbases on it. No pictures from the game: shapes, heights and names.
 *
 * Everything is placed in 3D with the map's own camera, so the units, the wireframe
 * and the roads share one projection, and an aircraft over a hill stands over it.
 *
 * Ways to show the ground's shape (app.js picks):
 *   wire     a raised mesh of the heights
 *   contour  raised contour lines, every 10 to 500 m by what's in view, each fifth heavier
 *   picture  faint contours over the map picture (draped over the heights when MapLibre can)
 * and in every one the game's own map grid, lettered and numbered as the game does it.
 * The lines are the graphics card's (lines.js); the writing and the marks, a canvas's over them.
 *
 * window.Wire = { projector(map), across(lon), down(lat), heightAt(R, m, lon, lat), under(map, R, m, x, y, E), draw(ctx, map, R, m, look, opt) }
 */
(function () {
  'use strict';

  let big = 1;   // how much bigger the writing is: a briefing on a big window (see sizeUp in app.js)
  const DEG = 111319.49;   // metres to a degree in Nuclear Option, both ways

  // A place as shares of the world's width, the slow part of putting it on the screen: what
  // never moves keeps these
  const across = (lon) => (lon + 180) / 360;
  const down = (lat) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;
  // (lon, lat, metres up) to screen pixels. MapLibre keeps a 3D matrix for this; if a
  // future version hides it, heights are approximated from the zoom and tilt instead.
  function projector(map) {
    const tr = map.transform, M = tr && tr._pixelMatrix3D, ws = tr && tr.worldSize;
    if (M && ws) {
      // (at: the same for a place worked out before, by across and down)
      const at = (u, v, z) => {
        const x = u * ws, y = v * ws, w = M[3] * x + M[7] * y + M[11] * z + M[15];
        return [(M[0] * x + M[4] * y + M[8] * z + M[12]) / w, (M[1] * x + M[5] * y + M[9] * z + M[13]) / w, w > 0];
      };
      return Object.assign((lon, lat, z) => at(across(lon), down(lat), z), { at });
    }
    const lift = Math.sin(map.getPitch() * Math.PI / 180);
    const P = (lon, lat, z) => {
      const p = map.project([lon, lat]);
      const ppm = (512 * Math.pow(2, map.getZoom())) / (40075016.686 * Math.cos(lat * Math.PI / 180));
      return [p.x, p.y - z * ppm * lift, true];
    };
    return Object.assign(P, { at: (u, v, z) => P(u * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180 / Math.PI, z) });
  }

  // The ground's height at a point, between the grid's points
  function heightAt(R, m, lon, lat) {
    if (!R) return 0;
    const c = (lon * DEG + m.size[0] / 2) / m.size[0] * R.w - 0.5, r = (m.size[1] / 2 - lat * DEG) / m.size[1] * R.h - 0.5;
    const c0 = Math.max(0, Math.min(R.w - 2, Math.floor(c))), r0 = Math.max(0, Math.min(R.h - 2, Math.floor(r)));
    const fc = Math.max(0, Math.min(1, c - c0)), fr = Math.max(0, Math.min(1, r - r0)), H = R.heights, i = r0 * R.w + c0;
    const a = H[i] + (H[i + 1] - H[i]) * fc, b = H[i + R.w] + (H[i + R.w + 1] - H[i + R.w]) * fc;
    return a + (b - a) * fr;
  }

  // The ground under a point of the screen, heights drawn E times as tall: [x, y, metres up]
  // (x and y as shares of the world's width), or null for the sky. Every point seen there is
  // on one line in space, straight in height; it's followed down until it's under the ground
  function under(map, R, m, px, py, E) {
    const T = map.transform, M = T && T._pixelMatrix3D, ws = T && T.worldSize;
    if (!M || !ws) return null;
    const a = M[0] - px * M[3], b = M[4] - px * M[7], c = M[1] - py * M[3], d = M[5] - py * M[7], det = a * d - b * c;
    const at = (z) => {
      const e = px * (M[11] * z + M[15]) - M[8] * z - M[12], f = py * (M[11] * z + M[15]) - M[9] * z - M[13];
      const x = (e * d - b * f) / det, y = (a * f - c * e) / det;
      return [x, y, z, M[3] * x + M[7] * y + M[11] * z + M[15]];
    };
    const end = at(0);
    if (!det || !(end[3] > 0)) return null;   // over the horizon
    let top = at(Math.max(1, R.hi) * E);
    if (top[3] <= 0) { const f = end[3] / (end[3] - top[3]) * 0.999; top = at(top[2] * f); }   // (from the camera itself, when it's lower than the highest ground)
    const lonAt = (x) => x / ws * 360 - 180, latAt = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / ws))) * 180 / Math.PI;
    const p = (f) => { const z = top[2] * (1 - f), x = top[0] + (end[0] - top[0]) * f, y = top[1] + (end[1] - top[1]) * f; return [x, y, z, z - Math.max(0, heightAt(R, m, lonAt(x), latAt(y))) * E]; };
    const cell = ws * m.size[0] / R.w / DEG / 360, n = Math.max(1, Math.min(600, Math.ceil(Math.hypot(end[0] - top[0], end[1] - top[1]) / cell)));
    let lo = 0, hi = 1;
    for (let i = 1; i <= n; i++) if (p(i / n)[3] <= 0) { lo = (i - 1) / n; hi = i / n; break; }
    for (let i = 0; i < 12; i++) { const f = (lo + hi) / 2; if (p(f)[3] <= 0) hi = f; else lo = f; }
    const q = p(hi);
    return [q[0] / ws, q[1] / ws, q[2]];
  }

  // The grid's heights eased a little, for contours: bins of mesh vertices are noisy
  const smoothed = new WeakMap();
  function smooth(R) {
    if (smoothed.has(R)) return smoothed.get(R);
    const { w, h, heights: H } = R, A = new Float32Array(w * h), B = new Float32Array(w * h);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const i = r * w + c;
      A[i] = (H[i] * 2 + H[c > 0 ? i - 1 : i] + H[c < w - 1 ? i + 1 : i]) / 4;
    }
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const i = r * w + c;
      B[i] = (A[i] * 2 + A[r > 0 ? i - w : i] + A[r < h - 1 ? i + w : i]) / 4;
    }
    smoothed.set(R, B);
    return B;
  }

  // The grid points in view (and a margin), every step-th, at most about `most` across
  function inView(map, R, m, most, D, reach) {
    const b = map.getBounds();
    const toC = (lon) => (lon * DEG + m.size[0] / 2) / m.size[0] * R.w - 0.5;   // (each grid point the middle of its cell: see heightAt)
    const toR = (lat) => (m.size[1] / 2 - lat * DEG) / m.size[1] * R.h - 0.5;
    const pad = 0.15 * Math.max(b.getEast() - b.getWest(), b.getNorth() - b.getSouth());
    let c0 = Math.max(0, Math.floor(toC(b.getWest() - pad))), c1 = Math.min(R.w - 1, Math.ceil(toC(b.getEast() + pad)));
    let r0 = Math.max(0, Math.floor(toR(b.getNorth() + pad))), r1 = Math.min(R.h - 1, Math.ceil(toR(b.getSouth() - pad)));
    let step = 1;
    if (D) {
      // the zoom's own detail, out to `reach` nears from the middle (tilted, the rest
      // is far off toward the horizon); twice as coarse only if that's still too many
      const lim = reach * D.near;
      c0 = Math.max(c0, Math.floor(D.cc - lim)); c1 = Math.min(c1, Math.ceil(D.cc + lim));
      r0 = Math.max(r0, Math.floor(D.cr - lim)); r1 = Math.min(r1, Math.ceil(D.cr + lim));
      step = D.step;
      while (((c1 - c0) / step) * ((r1 - r0) / step) > most * most * 2.5) step *= 2;
    } else while (Math.max(c1 - c0, r1 - r0) / step > most) step *= 2;
    if (c1 <= c0 || r1 <= r0) return null;
    const cs = [], rs = [];
    for (let c = c0 - (c0 % step); c <= c1; c += step) cs.push(c);
    for (let r = r0 - (r0 % step); r <= r1; r += step) rs.push(r);
    return { cs, rs, step, c0, c1, r0, r1 };
  }
  // A grid point is the middle of its cell (the heights are the mean of the ground in
  // each of w × h cells), as heightAt reads them and as the map picture lies
  const lonOf = (R, m, c) => ((c + 0.5) / R.w * m.size[0] - m.size[0] / 2) / DEG;
  const latOf = (R, m, r) => (m.size[1] / 2 - (r + 0.5) / R.h * m.size[1]) / DEG;

  // A contour interval that gives about 20 lines over most of the land in view: its
  // heights from the 2nd to the 98th in a hundred, so a lone peak doesn't thin them all
  const STEPS = [10, 20, 25, 50, 100, 200, 250, 500];
  let lastI = 0;
  function interval(land) {
    if (!land.length) return 0;
    land.sort((a, b) => a - b);
    const lo = land[Math.floor(land.length * 0.02)], hi = land[Math.floor(land.length * 0.98)];
    const range = Math.max(1, hi - Math.max(0, lo));
    // the one in use stays while it gives a sensible number of lines (8 to 26), so a
    // small pan across the edge between two intervals doesn't make them flick
    if (lastI && range / lastI >= 8 && range / lastI <= 26) return lastI;
    return (lastI = STEPS.find((s) => range / s <= 20) || 500);
  }

  // How much detail the ground gets, from the zoom alone (not the tilt or the turn): the
  // step between the grid points used, the middle of the screen in grid points, and
  // `near`, half the diagonal of the screen as it would be looking straight down.
  function detail(map, R, m, most) {
    const W = innerWidth, H = innerHeight;
    const ws = (map.transform && map.transform.worldSize) || 512 * Math.pow(2, map.getZoom());
    const mpp = DEG * 360 / ws, cell = m.size[0] / R.w;   // metres to a pixel, to a grid point
    const near = 0.5 * Math.hypot(W, H) * mpp / cell;
    let step = 1;
    while ((2 * near) / step > most) step *= 2;
    const c = map.getCenter();
    return { step, near, cc: (c.lng * DEG + m.size[0] / 2) / cell - 0.5, cr: (m.size[1] / 2 - c.lat * DEG) / (m.size[1] / R.h) - 0.5 };
  }

  // Marching squares over what's in view. Each level's lines sit at that height when
  // raised. Returns the interval used, or 0 when there's no land in view.
  // Contour lines are the same whichever way you look at them: they're traced once, in
  // blocks of the height grid, and kept (as grid positions and heights). The graphics card
  // has them from then on (lines.js), so moving the camera only sends the camera. A block
  // is BLOCK points of the given step across.
  const BLOCK = 32, traced = new WeakMap();
  function block(R, S, step, I, coast, bi, bj, m) {
    let cache = traced.get(R);
    if (!cache) { cache = new Map(); traced.set(R, cache); }
    const key = step + '|' + I + '|' + (coast ? 1 : 0) + '|' + bi + '|' + bj;
    let out = cache.get(key);
    if (out) return out;
    const big = I * 5, seg = [];   // c1, r1, c2, r2, level, kind (0 thin, 1 heavy, 2 shore)
    const c0 = bi * BLOCK * step, r0 = bj * BLOCK * step;
    const at = (c, r) => S[Math.min(R.h - 1, r) * R.w + Math.min(R.w - 1, c)];
    for (let j = 0; j < BLOCK; j++) {
      const ra = r0 + j * step, rb = ra + step;
      if (ra >= R.h - 1) break;
      for (let i = 0; i < BLOCK; i++) {
        const ca = c0 + i * step, cb = ca + step;
        if (ca >= R.w - 1) break;
        const a = at(ca, ra), b = at(cb, ra), c = at(cb, rb), d = at(ca, rb);
        const mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d);
        const lo = coast ? 0 : I;
        if (mx <= lo) continue;
        for (let L = Math.max(lo, Math.ceil(mn / I) * I); L < mx; L += I) {
          const pts = [];
          const edge = (za, zb, xa, ya, xb, yb) => { const t = (L - za) / (zb - za); pts.push(xa + (xb - xa) * t, ya + (yb - ya) * t); };
          if ((a >= L) !== (b >= L)) edge(a, b, ca, ra, cb, ra);
          if ((b >= L) !== (c >= L)) edge(b, c, cb, ra, cb, rb);
          if ((c >= L) !== (d >= L)) edge(c, d, cb, rb, ca, rb);
          if ((d >= L) !== (a >= L)) edge(d, a, ca, rb, ca, ra);
          const kind = L === 0 ? 2 : L % big === 0 ? 1 : 0;
          for (let q = 0; q + 3 < pts.length; q += 4) seg.push(pts[q], pts[q + 1], pts[q + 2], pts[q + 3], L, kind);
        }
      }
    }
    out = new Float64Array(seg);
    if (cache.size > 3000) cache.clear();   // a few hundred MB never: start again past this
    cache.set(key, out);
    return out;
  }

  // Where things are for lines.js: U and V, shares of the world's width from the map's middle
  const U = (lon) => lon / 360, V = (lat) => mercV(lat) - 0.5;
  // What's made for the graphics card, kept with the ground it's of
  const sets = new WeakMap();
  function keep(of, key, make) {
    let cache = sets.get(of);
    if (!cache) { cache = new Map(); sets.set(of, cache); }
    let s = cache.get(key);
    if (!s) { if (cache.size > 6000) cache.clear(); cache.set(key, s = make()); }
    return s;
  }
  const kept = (of, key) => { const c = sets.get(of); return !!c && c.has(key); };

  // A block's contours; and the pieces of its heavy ones, to write heights along
  const contourKey = (step, I, bi, bj) => 'c|' + step + '|' + I + '|' + bi + '|' + bj;
  function contourSet(R, S, step, I, bi, bj, m) {
    return keep(R, contourKey(step, I, bi, bj), () => {
      const seg = block(R, S, step, I, false, bi, bj, m), n = seg.length / 6, out = new Float32Array(n * 8), heavy = [];
      for (let q = 0, o = 0; q < seg.length; q += 6, o += 8) {
        out[o] = U(lonOf(R, m, seg[q])); out[o + 1] = V(latOf(R, m, seg[q + 1])); out[o + 3] = U(lonOf(R, m, seg[q + 2])); out[o + 4] = V(latOf(R, m, seg[q + 3]));
        out[o + 2] = out[o + 5] = seg[q + 4]; out[o + 6] = seg[q + 5];
        if (seg[q + 5] === 1) heavy.push(seg[q], seg[q + 1], seg[q + 2], seg[q + 3], seg[q + 4]);
      }
      traced.get(R).delete(step + '|' + I + '|0|' + bi + '|' + bj);   // (kept here now)
      const s = Lines.set(out); s.heavy = heavy;
      return s;
    });
  }
  // A block of the wireframe: its lines (kinds 0 to 3, brighter the higher they run; none
  // over the sea), then, after the split, the coast, where the ground crosses sea level
  // (Where an islet's own shore is known, in R.works, it's drawn instead of what the heights make of it)
  function shores(R) {
    return (R.works || []).filter((w) => !w[0]).map((w) => {
      const b = [Infinity, Infinity, -Infinity, -Infinity], by = 400;
      for (let i = 1; i < w.length; i += 2) { b[0] = Math.min(b[0], w[i]); b[1] = Math.min(b[1], w[i + 1]); b[2] = Math.max(b[2], w[i]); b[3] = Math.max(b[3], w[i + 1]); }
      return [U((b[0] - by) / DEG), V((b[3] + by) / DEG), U((b[2] + by) / DEG), V((b[1] - by) / DEG)];
    });
  }
  const MESH = 32, meshKey = (step, bi, bj) => 'm|' + step + '|' + bi + '|' + bj;
  function meshSet(R, step, bi, bj, m) {
    return keep(R, meshKey(step, bi, bj), () => {
      const mesh = [], coast = [], H = R.heights, span = Math.max(1, R.hi), n = MESH + 1, c0 = bi * MESH * step, r0 = bj * MESH * step;
      const u = [], v = [];
      for (let i = 0; i < n; i++) { u.push(U(lonOf(R, m, c0 + i * step))); v.push(V(latOf(R, m, r0 + i * step))); }
      const own = shores(R);
      const has = (i, j) => c0 + i * step < R.w && r0 + j * step < R.h, h = (i, j) => H[(r0 + j * step) * R.w + c0 + i * step];
      const seg = (i, j, i2, j2) => {
        if (!has(i2, j2)) return;
        const a = h(i, j), b = h(i2, j2);
        if (a <= 0 && b <= 0) return;
        mesh.push(u[i], v[j], Math.max(0, a), u[i2], v[j2], Math.max(0, b), Math.min(3, Math.floor(Math.max(0, (a + b) / 2) / span * 4 * 1.3)), 0);
      };
      const edge = (i, j, i2, j2, pts) => {
        const a = h(i, j), b = h(i2, j2);
        if ((a > 0) === (b > 0)) return;
        const t = a / (a - b);
        pts.push(u[i] + (u[i2] - u[i]) * t, v[j] + (v[j2] - v[j]) * t, Math.max(0, a) + (Math.max(0, b) - Math.max(0, a)) * t);
      };
      for (let j = 0; j < MESH; j++) for (let i = 0; i < MESH; i++) {
        if (!has(i, j)) continue;
        seg(i, j, i + 1, j); seg(i, j, i, j + 1);
        if (!has(i + 1, j + 1)) continue;
        if (own.some((b) => u[i] > b[0] && u[i + 1] < b[2] && v[j] > b[1] && v[j + 1] < b[3])) continue;
        const p = [];
        edge(i, j, i + 1, j, p); edge(i + 1, j, i + 1, j + 1, p); edge(i + 1, j + 1, i, j + 1, p); edge(i, j + 1, i, j, p);
        for (let q = 0; q + 5 < p.length; q += 6) coast.push(p[q], p[q + 1], p[q + 2], p[q + 3], p[q + 4], p[q + 5], 0, 0);
      }
      const split = mesh.length / 8;
      for (let q = 0; q < coast.length; q++) mesh.push(coast[q]);
      return Lines.set(mesh, split);
    });
  }

  // What stands in the sea but isn't in the heights (R.works: game.js): its outline, as a coast
  // is drawn; and for the wireframe, the lines of its mesh across it, as far apart as the ground's
  function worksSet(R) {
    return keep(R, 'works', () => {
      const out = [];
      for (const w of R.works) for (let i = 1; i < w.length; i += 2) {
        const j = i + 2 < w.length ? i + 2 : 1;
        out.push(U(w[i] / DEG), V(w[i + 1] / DEG), w[0], U(w[j] / DEG), V(w[j + 1] / DEG), w[0], 0, 0);
      }
      return Lines.set(out);
    });
  }
  // The biggest things built (R.built: game.js), in a few lines that stand up when the map's
  // tilted: a dome's rings, then after the split its ribs, and the bridges' skylines and towers
  const RINGS_UP = 3, RIBS = 10, ROUND = 48;
  function builtSet(R) {
    return keep(R, 'built', () => {
      const rings = [], ribs = [], to = (l, a, b) => l.push(U(a[0] / DEG), V(a[2] / DEG), a[1], U(b[0] / DEG), V(b[2] / DEG), b[1], 0, 0);
      for (const [x, z, r, foot, top] of R.built.domes) {   // (each a piece of a ball, cut off flat)
        const h = top - foot, ball = (r * r + h * h) / 2 / h, full = Math.asin(Math.min(1, r / ball));
        const at = (up, round) => { const t = full * (1 - up), out = ball * Math.sin(t), a = round * 2 * Math.PI; return [x + Math.sin(a) * out, top - ball * (1 - Math.cos(t)), z + Math.cos(a) * out]; };
        for (let k = 0; k < RINGS_UP; k++) for (let i = 0; i < ROUND; i++) to(rings, at(k / RINGS_UP, i / ROUND), at(k / RINGS_UP, (i + 1) / ROUND));
        for (let i = 0; i < RIBS; i++) for (let k = 0; k < 8; k++) to(ribs, at(k / 8, i / RIBS), at((k + 1) / 8, i / RIBS));
      }
      for (const l of R.built.lines) for (let i = 0; i + 5 < l.length; i += 3) to(ribs, l.slice(i, i + 3), l.slice(i + 3, i + 6));
      const split = rings.length / 8;
      return Lines.set(rings.concat(ribs), split);
    });
  }
  function worksMesh(R, step, m) {
    return keep(R, 'works|' + step, () => {
      const out = [], span = Math.max(1, R.hi), size = [m.size[0] / R.w * step, m.size[1] / R.h * step], from = [-m.size[0] / 2 + size[0] / step / 2, m.size[1] / 2 - size[1] / step / 2];   // (the ground's own lines, carried on)
      for (const w of R.works) for (const k of [0, 1]) {   // lines of one x, then of one z: in and out of the outline by turns
        let lo = Infinity, hi = -Infinity;
        for (let i = 1 + k; i < w.length; i += 2) { lo = Math.min(lo, w[i]); hi = Math.max(hi, w[i]); }
        for (let q = Math.ceil((lo - from[k]) / size[k]); from[k] + q * size[k] <= hi; q++) {
          const at = from[k] + q * size[k], cut = [];
          for (let i = 1; i < w.length; i += 2) {
            const j = i + 2 < w.length ? i + 2 : 1, a = w[i + k], b = w[j + k];
            if ((a > at) !== (b > at)) cut.push(w[i + 1 - k] + (w[j + 1 - k] - w[i + 1 - k]) * (at - a) / (b - a));
          }
          cut.sort((a, b) => a - b);
          for (let c = 0; c + 1 < cut.length; c += 2) {
            const [x, z, x2, z2] = k ? [cut[c], at, cut[c + 1], at] : [at, cut[c], at, cut[c + 1]];
            out.push(U(x / DEG), V(z / DEG), w[0], U(x2 / DEG), V(z2 / DEG), w[0], Math.min(3, Math.floor(w[0] / span * 4 * 1.3)), 0);
          }
        }
      }
      return Lines.set(out);
    });
  }

  // New detail (a zoom in past a step, a jump elsewhere) takes a while to make: it's done
  // a few milliseconds a frame, and the detail there was stays up until it's all there.
  // `want`: { blocks: [[key, make]], ... }; `was`: what was drawn last. Returns what to draw
  const MOMENT = 5;
  let began = 0;   // when this frame's started: all its parts share the moment
  let more = false;   // there's some still to make: draw again soon
  function making(R, want, was, whole) {
    let short = false;
    for (const [key, make] of want.blocks()) {
      if (kept(R, key)) continue;
      if (!whole && performance.now() - began > MOMENT) { short = true; break; }
      make();
    }
    if (!short) return want;
    more = true;
    return was && was.R === R && was.sig !== want.sig ? was : want;
  }

  // In a tilted look the ground right by the camera is few lines, far apart, and it goes flat:
  // the nearer they are the brighter and wider they're drawn, up to CLOSE_IN metres to a
  // pixel, from CLOSE_OUT (further off than that, as on a zoomed-out map, they're as they
  // were). Returns what lines.js wants, or null when nothing on the screen is that near
  const CLOSE_IN = 8, CLOSE_OUT = 28;
  function closeUp(map, look, css) {
    const T = map.transform, D = T && T.cameraToCenterDistance;
    if (look.flat || !D) return null;
    const mpp = DEG * 360 / T.worldSize, a = map.getPitch() * Math.PI / 180;
    const nearest = Math.cos(a) / (Math.cos(a) + Math.sin(a) * innerHeight / 2 / D);   // the bottom of the screen's distance, to the middle's
    if (mpp * nearest * 0.8 > CLOSE_OUT) return null;   // (0.8: hills stand nearer)
    return [D * CLOSE_IN / mpp, D * CLOSE_OUT / mpp, 0.9, Math.max(0.3, 1.35 * css - 1)];
  }

  // Close to the middle of the screen at the zoom's own detail; further out (only seen
  // when tilted) half of it, then a quarter, and none past RINGS' last.
  const RINGS = [1.5, 3, 6];   // in `near`s
  let lastC = null;
  function contours(ctx, map, R, m, P, look, raised, E, faint, whole, close) {
    const D = detail(map, R, m, 240), S = smooth(R), { near, cc, cr } = D;
    // the interval, from the land within `near` of the middle: the same however you turn
    const land = [], k = Math.max(1, Math.round(near / 30));
    for (let r = Math.max(0, Math.floor(cr - near)); r <= Math.min(R.h - 1, cr + near); r += k)
      for (let c = Math.max(0, Math.floor(cc - near)); c <= Math.min(R.w - 1, cc + near); c += k) { const v = S[r * R.w + c]; if (v > 0) land.push(v); }
    const I0 = interval(land);
    if (!I0) return 0;
    // what's on screen, as a box of grid points
    const b = map.getBounds();
    const toC = (lon) => (lon * DEG + m.size[0] / 2) / m.size[0] * R.w - 0.5;   // (each grid point the middle of its cell: see heightAt)
    const toR = (lat) => (m.size[1] / 2 - lat * DEG) / m.size[1] * R.h - 0.5;
    // the blocks in view for a step and an interval, ring by ring
    // (half: with the lines halfway between, in the nearest ring, for the ground close by)
    const plan = (step, I, half) => {
      const rings = RINGS.map((far, L) => {
        const st = step << L, span = BLOCK * st, rOut = far * near, out = [];
        const c0 = Math.max(0, toC(b.getWest()), cc - rOut), c1 = Math.min(R.w - 1, toC(b.getEast()), cc + rOut);
        const r0 = Math.max(0, toR(b.getNorth()), cr - rOut), r1 = Math.min(R.h - 1, toR(b.getSouth()), cr + rOut);
        if (c1 > c0 && r1 > r0) for (let bj = Math.floor(r0 / span); bj <= Math.floor(r1 / span); bj++) for (let bi = Math.floor(c0 / span); bi <= Math.floor(c1 / span); bi++) out.push([st, bi, bj]);
        return out;
      });
      const make = (list, I) => list.map(([st, bi, bj]) => [contourKey(st, I, bi, bj), () => contourSet(R, S, st, I, bi, bj, m)]);
      return { R, sig: step + '|' + I + '|' + half, step, I, half, rings, blocks: () => make(rings.flat(), I).concat(half ? make(rings[0], I / 2) : []) };
    };
    const want = plan(D.step, I0, !!close && raised), use = making(R, want, lastC && plan(lastC.step, lastC.I, lastC.half), whole && 1);
    lastC = use === want ? { step: want.step, I: want.I, half: want.half } : lastC;
    const { I, rings } = use;
    const tool = !!look.flat, gd = groundDim(look);
    // The thin ones one pixel of the screen; every fifth brighter. In the 2D looks the
    // contours are for reading, not dressing: stronger, and every fifth wider
    const kinds = tool ? [[(faint ? 0.45 : 0.55) * gd, 1], [faint ? 0.9 : 1, 2]] : [[(faint ? 0.28 : 0.42) * gd, 1], [(faint ? 0.6 : 0.9) * gd, 1]];
    const cell = m.size[0] / R.w / DEG / 360, cu = U(lonOf(R, m, cc)), cv = V(latOf(R, m, cr)), sq = (x) => x * x * cell * cell;
    rings.forEach((list, L) => {   // (each piece in exactly one ring, by where its middle is)
      const ring = [cu, cv, L ? sq(RINGS[L - 1] * near) : -1, sq(RINGS[L] * near)];
      for (const [st, bi, bj] of list) if (kept(R, contourKey(st, I, bi, bj))) Lines.draw(0, contourSet(R, S, st, I, bi, bj, m), { kinds, ring, close });
      if (use.half && close && !L) for (const [st, bi, bj] of list) if (kept(R, contourKey(st, I / 2, bi, bj))) Lines.draw(0, contourSet(R, S, st, I / 2, bi, bj, m), { kinds: [[kinds[0][0] * 0.75, 1], [kinds[0][0] * 0.75, 1]], ring, close, extra: true });
    });
    // In the 2D looks every fifth is labelled with its height. One label to a patch of
    // ground about 220 px across, the patches fixed to the ground (a power of two of grid
    // points), so the labels hold still as the map moves
    if (!tool) return I;
    const W = innerWidth, H = innerHeight, labels = new Map();
    const gpp = 2 * near / Math.hypot(W, H), patch = Math.pow(2, Math.round(Math.log2(Math.max(1, 220 * big * gpp))));
    for (const [st, bi, bj] of rings[0]) {
      if (!kept(R, contourKey(st, I, bi, bj))) continue;
      const seg = contourSet(R, S, st, I, bi, bj, m).heavy;
      for (let q = 0; q < seg.length; q += 5) {
        const key = Math.floor(seg[q] / patch) * 65536 + Math.floor(seg[q + 1] / patch);
        if (labels.has(key)) continue;
        const z = raised ? seg[q + 4] * E : 0, p = P(lonOf(R, m, seg[q]), latOf(R, m, seg[q + 1]), z);
        if (!p[2] || p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H) continue;
        const p2 = P(lonOf(R, m, seg[q + 2]), latOf(R, m, seg[q + 3]), z);
        if (p2[2] && Math.hypot(p2[0] - p[0], p2[1] - p[1]) > 4) labels.set(key, [(p[0] + p2[0]) / 2, (p[1] + p2[1]) / 2, Math.atan2(p2[1] - p[1], p2[0] - p[0]), seg[q + 4]]);
      }
    }
    if (labels.size) {   // the height along the line, upright, on a patch of the background
      ctx.save();
      ctx.font = '600 ' + 10 * big + 'px ' + look.ui.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 3.5; ctx.strokeStyle = look.ui.bg; ctx.fillStyle = rgba(look.ui.hi, 0.9);
      const T0 = ctx.getTransform();
      for (const [x, y, a0, h] of labels.values()) {
        if (x < 30 || y < 30 || x > W - 30 || y > H - 30) continue;
        let a = a0; if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
        ctx.setTransform(T0);
        ctx.translate(x, y); ctx.rotate(a);
        ctx.strokeText(String(h), 0, 0); ctx.fillText(String(h), 0, 0);
      }
      ctx.restore();
    }
    return I;
  }
  // The wireframe and the coast (which every way of showing the ground has)
  let lastM = null;
  function ground(map, R, m, look, mesh, whole, css, close) {
    const V0 = inView(map, R, m, 130, detail(map, R, m, 130), 4);
    if (!V0) return;
    const plan = (step) => {
      const span = MESH * step, list = [];
      for (let bj = Math.floor(V0.r0 / span); bj <= Math.floor(V0.r1 / span); bj++) for (let bi = Math.floor(V0.c0 / span); bi <= Math.floor(V0.c1 / span); bi++) list.push([bi, bj]);
      return { R, sig: step, step, list, blocks: () => list.map(([bi, bj]) => [meshKey(step, bi, bj), () => meshSet(R, step, bi, bj, m)]) };
    };
    const want = plan(V0.step), use = making(R, want, lastM && plan(lastM), whole);
    if (use === want) lastM = want.step;
    const dim = 1.25 * groundDim(look), lines = [0, 1, 2, 3].map((q) => [(0.10 + q * 0.09) * dim, 1]);
    // the coast's glow: wide faint lines under it
    const glow = look.glow ? [[0.10, 7 * css], [0.26, 3.5 * css], [0.86, 1.4 * css]] : [[0.85, 1.4 * css]];
    for (const [bi, bj] of use.list) {
      if (!kept(R, meshKey(use.step, bi, bj))) continue;
      const s = meshSet(R, use.step, bi, bj, m);
      if (mesh) Lines.draw(0, s, { kinds: lines, part: 0, close });
      for (const k of glow) Lines.draw(1, s, { kinds: [k], part: 1 });
    }
    if (R.built && (R.built.domes.length || R.built.lines.length)) {   // (from straight above, the ribs would only be clutter)
      const s = builtSet(R); Lines.draw(1, s, { kinds: [[0.3, 1.2 * css]], part: 0 });
      if (!look.flat) Lines.draw(1, s, { kinds: [[0.45, 1.2 * css]], part: 1 });
    }
    if (!R.works || !R.works.length) return;
    if (mesh) Lines.draw(0, worksMesh(R, use.step, m), { kinds: lines, close });
    for (const k of glow) Lines.draw(1, worksSet(R), { kinds: [k] });
  }

  // Summits, as a map marks them: each grid point the highest within PEAK_R points
  // (about 800 m) that stands at least PEAK_DROP m above the lowest ground within
  // DROP_R points (about 2 km). Found once a map: [column, row, height, drop], the
  // most prominent first, so where they crowd the lesser ones give way.
  const PEAK_R = 10, DROP_R = 25, PEAK_DROP = 60, peaksOf = new WeakMap();
  // What of the map's writing was on it last time. What's there stays until it's clearly short
  // of room, and what isn't needs all of it, so one at the edge of having room doesn't flicker
  // as the camera moves
  const GIVE = 0.92, written = { m: null, on: new Map() };
  // Which of them there's room for, the first in the list first: [[it, where], ...]. at(it): where;
  // fits(it, p, was): if there's room apart from the others; take(it, p): it's got its place. How
  // many has leeway too: as the map slides, one coming in at its edge would put out another in
  // the middle
  const MOST = 40, KEPT = 50;
  function pick(list, at, had, gap, fits, take) {
    const out = [];
    for (const s of list) {
      if (out.length >= KEPT) break;
      const was = had.has(s); if (!was && out.length >= MOST) continue;
      const p = at(s), room = was ? gap * GIVE : gap;
      if (out.some(([, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) < room) || !fits(s, p, was)) continue;
      take(s, p); out.push([s, p]);
    }
    return out;
  }
  function summits(R) {
    if (peaksOf.has(R)) return peaksOf.get(R);
    const S = smooth(R), w = R.w, h = R.h, n = w * h;
    // the most (or least) in a square about each point, a row then a column at a time,
    // each line in blocks of the window's width (van Herk's way: three looks a point,
    // however wide the window)
    const line = (src, dst, o, st, len, r, most) => {
      const k = 2 * r + 1, g = new Float32Array(len), hh = new Float32Array(len), best = most ? (x, y) => (x > y ? x : y) : (x, y) => (x < y ? x : y);
      for (let i = 0; i < len; i++) g[i] = i % k ? best(g[i - 1], src[o + i * st]) : src[o + i * st];
      for (let i = len - 1; i >= 0; i--) hh[i] = (i % k === k - 1 || i === len - 1) ? src[o + i * st] : best(hh[i + 1], src[o + i * st]);
      for (let i = 0; i < len; i++) dst[o + i * st] = best(hh[Math.max(0, i - r)], g[Math.min(len - 1, i + r)]);
    };
    const filter = (src, r, most) => {
      const A = new Float32Array(n), B = new Float32Array(n);
      for (let y = 0; y < h; y++) line(src, A, y * w, 1, w, r, most);
      for (let x = 0; x < w; x++) line(A, B, x, w, h, r, most);
      return B;
    };
    const top = filter(S, PEAK_R, true), low = filter(S, DROP_R, false), out = [];
    for (let i = 0; i < n; i++) {
      const v = S[i];
      if (v <= 30 || v < top[i] || v - low[i] < PEAK_DROP) continue;
      const c = i % w, r = (i / w) | 0;
      if (out.some((q) => Math.abs(q[0] - c) <= PEAK_R && Math.abs(q[1] - r) <= PEAK_R)) continue;   // one to a flat top
      out.push([c, r, Math.round(R.heights[i]), v - low[i]]);
    }
    out.sort((a, b) => b[3] - a[3]);
    peaksOf.set(R, out);
    return out;
  }

  // A small mark for each kind of target, in the look's own colours
  function glyph(ctx, kind, x, y) {
    ctx.beginPath();
    switch (kind) {
      case 'factory':   // a factory roof
        ctx.moveTo(x - 5, y + 4); ctx.lineTo(x - 5, y - 1); ctx.lineTo(x - 1.5, y - 4); ctx.lineTo(x - 1.5, y - 1);
        ctx.lineTo(x + 2, y - 4); ctx.lineTo(x + 2, y - 1); ctx.lineTo(x + 5, y - 1); ctx.lineTo(x + 5, y + 4); ctx.closePath(); break;
      case 'radar':     // a dish
        ctx.arc(x, y + 1, 5, Math.PI * 1.1, Math.PI * 1.9); ctx.moveTo(x, y + 1); ctx.lineTo(x, y - 4); ctx.moveTo(x - 3, y + 5); ctx.lineTo(x + 3, y + 5); break;
      case 'depot':     // a box, crossed
        ctx.rect(x - 4.5, y - 3.5, 9, 7); ctx.moveTo(x - 4.5, y - 3.5); ctx.lineTo(x + 4.5, y + 3.5); break;
      case 'munitions': // a triangle
        ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath(); break;
      case 'fuel':      // a tank
        ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.moveTo(x - 4.5, y); ctx.lineTo(x + 4.5, y); break;
      case 'dam':       // a wall across a river
        ctx.moveTo(x - 6, y - 2); ctx.lineTo(x + 6, y - 2); ctx.moveTo(x - 6, y + 2); ctx.lineTo(x + 6, y + 2);
        ctx.moveTo(x - 3, y + 2); ctx.lineTo(x - 4, y + 5); ctx.moveTo(x + 3, y + 2); ctx.lineTo(x + 4, y + 5); break;
      default:          // a diamond
        ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath();
    }
    ctx.stroke();
  }

  // ---------- the game's map grid ----------
  // 10 km squares counted from 80 km west and north of the map's centre: rows lettered
  // A, B, C... going south, columns numbered 0, 1, 2... going east. Each splits into
  // 1 km squares: sub-rows a to j, sub-columns 0 to 9. "Da75": row D, sub-row a,
  // column 7, sub-column 5. (Checked against the game's own map of Inverno.)
  const GRID = { from: 80000, size: 10000, sub: 10 };
  const ROWS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', SUBS = 'abcdefghij';
  function gridRef(x, z) {
    const gx = (x + GRID.from) / GRID.size, gz = (GRID.from - z) / GRID.size;
    if (gx < 0 || gz < 0 || gz >= ROWS.length) return '';
    const c = Math.floor(gx), r = Math.floor(gz);
    return ROWS[r] + SUBS[Math.floor((gz - r) * GRID.sub)] + c + Math.floor((gx - c) * GRID.sub);
  }

  // One big square's lines: its small squares' (if wanted), then, after the split, its own
  // top and left (and the map's far edges, if they fall on a line), at the ground's height
  const gridKey = (i, j, bits, subs) => 'g|' + i + '|' + j + '|' + bits + '|' + (subs ? 1 : 0);
  function gridSet(of, R, m, i, j, bits, subs) {
    return keep(of, gridKey(i, j, bits, subs), () => {
      const hx = m.size[0] / 2, hz = m.size[1] / 2, n = 1 << bits, x0 = i * GRID.size - GRID.from, z0 = GRID.from - j * GRID.size;
      const major = [], minor = [], at = (x, z) => [U(x / DEG), V(z / DEG), R ? Math.max(0, heightAt(R, m, x / DEG, z / DEG)) : 0];
      const run = (out, fixed, from, to, down) => {
        from = Math.max(down ? -hz : -hx, from); to = Math.min(down ? hz : hx, to);
        const d = GRID.size / n;
        let p = null;
        for (let t = from; from < to; t = Math.min(to, (Math.floor(t / d + 1e-6) + 1) * d)) {
          const q = down ? at(fixed, t) : at(t, fixed);
          if (p) out.push(p[0], p[1], p[2], q[0], q[1], q[2], 0, 0);
          p = q;
          if (t >= to) break;
        }
      };
      for (let k = 0; k < GRID.sub; k++) {
        if (k && !subs) break;
        const x = x0 + k * GRID.size / GRID.sub, z = z0 - k * GRID.size / GRID.sub, out = k ? minor : major;
        if (Math.abs(x) <= hx) run(out, x, z0 - GRID.size, z0, true);
        if (Math.abs(z) <= hz) run(out, z, x0, x0 + GRID.size, false);
      }
      const split = minor.length / 8;
      for (const v of major) minor.push(v);
      return Lines.set(minor, split);
    });
  }

  const gridState = { subs: false, subLabels: false, swap: false, strides: new Map() };
  function grid(ctx, map, R, m, P, look, raised, E, strong, W, Hh, labels = true, whole = false) {
    // (what's drawn is a little past the view's edge)
    const b = map.getBounds(), pad = 0.2 * Math.max(b.getEast() - b.getWest(), b.getNorth() - b.getSouth());
    // no further than the contours go (six screens' half-diagonals, looking straight down)
    const wsG = (map.transform && map.transform.worldSize) || 512 * Math.pow(2, map.getZoom());
    const reach = 6 * 0.5 * Math.hypot(W || innerWidth, Hh || innerHeight) * DEG * 360 / wsG, mc = map.getCenter();
    const x0 = Math.max(-m.size[0] / 2, (b.getWest() - pad) * DEG, mc.lng * DEG - reach), x1 = Math.min(m.size[0] / 2, (b.getEast() + pad) * DEG, mc.lng * DEG + reach);
    const z0 = Math.max(-m.size[1] / 2, (b.getSouth() - pad) * DEG, mc.lat * DEG - reach), z1 = Math.min(m.size[1] / 2, (b.getNorth() + pad) * DEG, mc.lat * DEG + reach);
    if (x1 <= x0 || z1 <= z0) return;
    // How big a 1 km square is at this zoom (looking straight down) decides whether the
    // small squares show: by the zoom alone, so turning or tilting never changes it
    const subPx = 1000 / DEG / 360 * wsG;
    // Each comes in a little closer than it goes, so a zoom right on the edge can't make
    // the small squares (or their labels) flick on and off
    gridState.subs = gridState.subs ? subPx >= 8 * big : subPx >= 10 * big;
    gridState.subLabels = gridState.subLabels ? subPx >= 32 * big : subPx >= 36 * big;
    const subs = gridState.subs, subLabels = gridState.subLabels;
    // Its lines are made a big square at a time, following the ground: a point every so
    // often, by the zoom (the screen's width looking straight down), not the view
    const every = Math.max(R ? m.size[0] / R.w : 100, (W || innerWidth) * DEG * 360 / wsG / 140);
    let bits = 0; while (bits < 7 && GRID.size / (2 << bits) >= every * 0.75) bits++;
    // the small squares only near the middle (a third of the way out), thinning away:
    // further off they'd be a blur of lines toward the horizon
    const near = reach / 3, mx = mc.lng * DEG, mz = mc.lat * DEG, cu = U(mc.lng), cv = V(mc.lat);
    const ring = [cu, cv, -1, Math.pow(near / DEG / 360, 2)], of = R || m;
    const late = (key) => { if (whole || kept(of, key) || performance.now() - began < MOMENT) return false; more = true; return true; };   // (not this frame: see making())
    for (let i = Math.floor((x0 + GRID.from) / GRID.size); i <= Math.floor((x1 + GRID.from) / GRID.size); i++) for (let j = Math.floor((GRID.from - z1) / GRID.size); j <= Math.floor((GRID.from - z0) / GRID.size); j++) {
      const ax = i * GRID.size - GRID.from, az = GRID.from - (j + 1) * GRID.size;
      const close = Math.abs(ax + GRID.size / 2 - mx) < near + GRID.size && Math.abs(az + GRID.size / 2 - mz) < near + GRID.size;
      // (its lines as finely as there's time for: failing that, as they were)
      let fine = bits;
      if (late(gridKey(i, j, bits, subs && close))) { fine = [bits - 1, bits + 1, bits - 2, bits + 2].find((b) => kept(of, gridKey(i, j, b, subs && close))); if (fine === undefined) continue; }
      const s = gridSet(of, R, m, i, j, fine, subs && close);
      if (s.split) Lines.draw(2, s, { kinds: [[strong ? 0.16 : 0.12, 1]], part: 0, ring, fade: true });
      Lines.draw(2, s, { kinds: [[strong ? 0.5 : 0.38, 2]], part: 1 });
      if (look.hex && close && look.hex.size / DEG / 360 * wsG >= 9) {
        let H = look.hex;
        if (late(hexKey(i, j, H))) H = H.waves && Array.from({ length: TURNS + 1 }, (_, n) => ({ ...H, turned: n / TURNS })).find((h) => kept(of, hexKey(i, j, h)));   // (as they were, till there's time)
        if (H) Lines.draw(3, hexSet(of, R, m, i, j, H), { kinds: [[H.alpha || 0.12, 1]], ring, fade: true });
      }
    }

    if (!labels) return;
    // Labels along the top and left of the screen, in the middle of each square, as the
    // game does: big squares' when far out, the small ones' when close in.
    // Each sits where its square's centre line crosses that edge, worked out exactly on
    // the flat (so it slides smoothly as the map turns, not hopping over hills or from one
    // sample to the next). Whichever set of lines runs more up and down the screen is
    // labelled along the top, the other down the left; past about 45° of turn they swap,
    // a little late either way so it can't flicker. Where they crowd, every 2nd, 4th...
    // shows, chosen by the square's own number, so the same ones stay as the view moves.
    const top = 92 * big, left = 14, lab = subLabels ? GRID.size / GRID.sub : GRID.size;
    const sb = Math.abs(Math.sin(map.getBearing() * Math.PI / 180));
    gridState.swap = gridState.swap ? sb > 0.62 : sb > 0.78;
    const flatAt = (x, z) => P(x / DEG, z / DEG, 0);
    // Where the line x (or z) = fixed crosses that screen edge; or, where the line stops
    // short of it (the map's own edge in view), its far end there
    // (the same stretch of screen as a crossing may use, so one hands over to the other)
    const inside = (x, y, onTop) => (onTop ? x > left + 20 : x > left) && x < W - 20 && (onTop ? y > top : y > top + 16) && y < Hh - 70;
    // (over a fixed reach about the middle, not what's in view, which a turn would change)
    const lx0 = Math.max(-m.size[0] / 2, mc.lng * DEG - reach), lx1 = Math.min(m.size[0] / 2, mc.lng * DEG + reach);
    const lz0 = Math.max(-m.size[1] / 2, mc.lat * DEG - reach), lz1 = Math.min(m.size[1] / 2, mc.lat * DEG + reach);
    const cross = (fixed, vertical, onTop) => {
      const a0 = vertical ? lz0 : lx0, a1 = vertical ? lz1 : lx1, step = (a1 - a0) / 48;
      const u = (p) => (onTop ? p[1] - top : p[0] - left);
      let prev = null, end = null;
      for (let i = 0; i <= 48; i++) {
        const t = a0 + step * i, p = vertical ? flatAt(fixed, t) : flatAt(t, fixed);
        if (!p[2]) { prev = null; continue; }
        if (prev && (u(prev) <= 0) !== (u(p) <= 0)) {   // it reaches the edge: there, or nowhere
          const f = u(prev) / (u(prev) - u(p)), q = [prev[0] + (p[0] - prev[0]) * f, prev[1] + (p[1] - prev[1]) * f];
          return (onTop ? q[0] > left + 20 && q[0] < W - 20 : q[1] > top + 16 && q[1] < Hh - 70) ? (onTop ? [q[0], top] : [left, q[1]]) : null;
        }
        if ((i === 0 || i === 48) && (!end || u(p) < u(end))) end = p;   // its end nearer that edge
        prev = p;
      }
      // (that end, or none: never the far one, which would leap across the screen)
      return end && u(end) > 0 && inside(end[0], end[1], onTop) ? end : null;
    };
    const colText = (k) => { const x = (k + 0.5) * lab, big = Math.floor(x / GRID.size); return subLabels ? '' + big + Math.floor((x % GRID.size) / lab) : '' + big; };
    const rowText = (k) => {
      const d = (k + 0.5) * lab, r = Math.floor(d / GRID.size);
      if (r < 0 || r >= ROWS.length) return null;
      return subLabels ? ROWS[r] + SUBS[Math.floor((d % GRID.size) / lab)] : ROWS[r];
    };
    const family = (cols, onTop) => {
      const L = [];
      // (only the lines in view: one out of it can't reach the screen's edge)
      if (cols) for (let k = Math.floor((x0 + GRID.from) / lab); k * lab - GRID.from <= x1; k++) {
        const x = (k + 0.5) * lab - GRID.from; if (x < x0 || x > x1) continue;
        const at = cross(x, true, onTop); if (at) L.push({ k, at, txt: colText(k) });
      }
      else for (let k = Math.floor((GRID.from - z1) / lab); GRID.from - k * lab >= z0; k++) {
        const z = GRID.from - (k + 0.5) * lab, txt = rowText(k); if (!txt || z < z0 || z > z1) continue;
        const at = cross(z, false, onTop); if (at) L.push({ k, at, txt });
      }
      L.sort((a, b) => a.k - b.k);
      for (let i = 0; i < L.length; i++) {
        const nb = L[i + 1] || L[i - 1], a = L[i].at;
        const dx = nb ? Math.abs(nb.at[0] - a[0]) : 1e3, dy = nb ? Math.abs(nb.at[1] - a[1]) : 1e3;
        const w = ctx.measureText(L[i].txt).width + 10;
        // how many squares on the next one is, before they'd no longer touch
        const stride = (f) => { let st = 1; while (st < 64 && dx * st < w * f && dy * st < 15 * f) st *= 2; return st; };
        // and a little give, as with the squares, so one on the edge of room doesn't flicker
        // (one just come into view goes by its neighbours, so they thin alike)
        const fam = cols ? 'c' : 'r', key = fam + L[i].k, mem = gridState.strides;
        const was = mem.get(key) || mem.get(fam + (L[i].k - 1)) || mem.get(fam + (L[i].k + 1)), hi = stride(1), lo = stride(0.8);
        const st = was && was >= lo && was <= hi ? was : hi;
        seen.set(key, st);
        if (L[i].k % st !== 0) continue;
        if (onTop) { ctx.textAlign = 'center'; ctx.fillText(L[i].txt, a[0], a[1] + 4); }
        else { ctx.textAlign = 'left'; ctx.fillText(L[i].txt, a[0] + 2, a[1] + 4); }
      }
    };
    ctx.font = look.label.replace(/([\d.]+)px/, (m, n) => n * big + 'px'); ctx.fillStyle = rgba(look.ui.hi, 0.8);
    const seen = new Map();
    family(!gridState.swap, true);    // columns along the top (rows, when turned side on)
    family(gridState.swap, false);    // rows down the left (columns, when turned side on)
    gridState.strides = seen;
  }

  // A faint lattice of hexagons laid over the ground near the middle of the view (the
  // look's hex: { size: m, centre to corner; colour; alpha }), only once they're big
  // enough on screen to read as cells. Three sides a cell: with its neighbours', every
  // side once. With hex.sea, only over the water: each side in short pieces, those over
  // land left out, so the lattice stops at the shore. A big square of the grid at a time.
  const hexKey = (i, j, H) => 'h|' + i + '|' + j + '|' + H.size + '|' + (H.sea ? 1 : 0) + (H.waves ? 'w' + turned(H) : '');
  const TURNS = 4, turned = (H) => Math.floor((H.turned || 0) * TURNS);   // (hex.turned, 0 to 1: how many of the waves curl the other way, in a few steps)
  function hexSet(of, R, m, i, j, H) {
    return keep(of, hexKey(i, j, H), () => {
      const s = H.size, w = Math.sqrt(3) * s, h = 1.5 * s, out = [], corner = [], sea = H.sea && R;
      const x0 = i * GRID.size - GRID.from, z1 = GRID.from - j * GRID.size, z0 = z1 - GRID.size, x1 = x0 + GRID.size;
      const high = (x, z) => (R ? heightAt(R, m, x / DEG, z / DEG) : 0);
      const add = (ax, az, bx, bz) => out.push(U(ax / DEG), V(az / DEG), Math.max(0, high(ax, az)), U(bx / DEG), V(bz / DEG), Math.max(0, high(bx, bz)), 0, 0);
      if (H.waves) {   // or cloud waves, as an engraver has them: rows of crests, each a half over the last, and curling
        const crest = []; for (let k = 0; k <= 14; k++) { const a = Math.PI * (1 - k / 14); crest.push([Math.cos(a) * s, Math.sin(a) * s * 0.62]); }
        for (let k = 1; k <= 14; k++) { const a = -k / 14 * Math.PI * 1.7, q = s * 0.36 * (1 - k / 20); crest.push([s * 0.64 + Math.cos(a) * q, Math.sin(a) * q]); }
        const step = s * 0.8, over = turned(H) / TURNS;
        for (let r = Math.ceil(z0 / step); r * step < z1; r++) for (let q = Math.ceil((x0 - (r & 1) * s) / (2 * s)); q * 2 * s + (r & 1) * s < x1; q++) {
          const cx = q * 2 * s + (r & 1) * s, cz = r * step;
          if (Math.abs(cx) > m.size[0] / 2 || Math.abs(cz) > m.size[1] / 2 || (R && high(cx, cz) > 0)) continue;
          const lot = Math.sin(q * 127.1 + r * 311.7) * 43758.5453, way = lot - Math.floor(lot) < over ? -1 : 1;
          for (let k = 0; k + 1 < crest.length; k++) { const ax = crest[k][0] * way, az = crest[k][1], bx = crest[k + 1][0] * way, bz = crest[k + 1][1]; if (!R || high(cx + (ax + bx) / 2, cz + (az + bz) / 2) <= 0) add(cx + ax, cz + az, cx + bx, cz + bz); }
        }
        return Lines.set(out);
      }
      for (let k = 0; k < 4; k++) { const a = (60 * k - 30) * Math.PI / 180; corner.push([s * Math.cos(a), s * Math.sin(a)]); }
      for (let r = Math.ceil(z0 / h); r * h < z1; r++) {
        const off = (r & 1) ? w / 2 : 0, cz = r * h;
        for (let q = Math.ceil((x0 - off) / w); q * w + off < x1; q++) {   // (those whose middle's in the square)
          const cx = q * w + off;
          if (Math.abs(cx) > m.size[0] / 2 + w || Math.abs(cz) > m.size[1] / 2 + h) continue;
          for (let e = 0; e < 3; e++) {
            const [ax, az] = corner[e], [bx, bz] = corner[e + 1], N = sea ? 6 : 1;
            for (let k = 0; k < N; k++) {
              const f0 = k / N, f1 = (k + 1) / N, fm = (f0 + f1) / 2;
              if (sea && high(cx + ax + (bx - ax) * fm, cz + az + (bz - az) * fm) > 0) continue;
              add(cx + ax + (bx - ax) * f0, cz + az + (bz - az) * f0, cx + ax + (bx - ax) * f1, cz + az + (bz - az) * f1);
            }
          }
        }
      }
      return Lines.set(out);
    });
  }

  // The map's edge as a glowing frame at sea level, as if the map were a slab on a table
  // (the look's frame: its colour)
  function frame(m, css) {
    const s = keep(m, 'frame', () => {
      const x = m.size[0] / 2, z = m.size[1] / 2, N = 24, out = [];
      // in short steps, so a side running behind the camera is cut where it goes, not dropped
      const side = (ax, az, bx, bz) => { for (let i = 0; i < N; i++) { const f = i / N, g = (i + 1) / N; out.push(U((ax + (bx - ax) * f) / DEG), V((az + (bz - az) * f) / DEG), 0, U((ax + (bx - ax) * g) / DEG), V((az + (bz - az) * g) / DEG), 0, 0, 0); } };
      side(-x, -z, x, -z); side(x, -z, x, z); side(x, z, -x, z); side(-x, z, -x, -z);
      return Lines.set(out);
    });
    for (const k of [[0.08, 9 * css], [0.26, 4 * css], [0.92, 1.3 * css]]) Lines.draw(4, s, { kinds: [k] });
  }

  // Roads and sea lanes, the whole map's: { roads, lanes }
  function ways(R) {
    return keep(R, 'ways', () => {
      const of = (list) => {
        const out = [];
        for (const { pts } of list) {
          let along = 0;
          for (let j = 0; j + 5 < pts.length; j += 3) {
            const a = U(pts[j] / DEG), b = V(pts[j + 2] / DEG), c = U(pts[j + 3] / DEG), d = V(pts[j + 5] / DEG);
            out.push(a, b, Math.max(0, pts[j + 1]), c, d, Math.max(0, pts[j + 4]), 0, along);
            along += Math.hypot(c - a, d - b);
          }
        }
        return Lines.set(out);
      };
      return { roads: of(R.roads), lanes: of(R.lanes) };
    });
  }

  function rgba(hex, a) {
    if (hex[0] !== '#') return hex;
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // opt: { mode: 'wire' | 'contour' | 'picture', exag, font }
  // Web Mercator, as a share of the world's width: what MapLibre's matrix takes
  const mercU = (lon) => (lon + 180) / 360;
  const mercV = (lat) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;

  // one pixel of the screen, whatever the canvas is scaled by
  // In the tilted looks the ground's lines are turned down, so the units are clearly the
  // brightest thing on the table (the flat looks are maps first, and keep theirs)
  function groundDim(look) { return look.groundDim || (look.flat ? 1 : 0.62); }
  function hairline(ctx) { const t = ctx.getTransform(); return 1 / (Math.hypot(t.a, t.b) || 1); }
  function draw(ctx, map, R, m, look, opt) {
    big = opt.big || 1;
    const flat = opt.mode === 'picture' && !opt.draped, mesh = opt.mode === 'wire';
    opt = Object.assign({ raised: !flat, roads: true, bases: true }, opt);
    let used = 0;
    more = false; began = performance.now();
    const P = projector(map), E = opt.exag, W = innerWidth, Hh = innerHeight;
    const ui = look.wire || look.ui.ui, hi = look.ui.hi, coast = look.terrain.coast || look.ui.hi;
    const tr = map.transform, css = ctx.getTransform().a || 1;   // (pixels of the screen to one of the page's)
    Lines.begin(ctx.canvas.width, ctx.canvas.height, css, tr && tr._pixelMatrix3D, tr && tr.worldSize, opt.raised ? E : 0);
    const on = (p) => p[2] && p[0] > -200 && p[1] > -200 && p[0] < W + 200 && p[1] < Hh + 200;

    const close = opt.raised ? closeUp(map, look, css) : null;
    const T = timing, t0 = performance.now();
    if (R && opt.mode !== 'wire') used = contours(ctx, map, R, m, P, look, opt.raised, E, opt.mode === 'picture', opt.whole, close);
    const t1 = performance.now();
    if (opt.raised && R) ground(map, R, m, look, mesh, opt.whole, css, close);

    const t2 = performance.now();
    grid(ctx, map, R, m, P, look, opt.raised, E, mesh, W, Hh, opt.gridLabels !== false, opt.whole);
    if (look.frame) frame(m, css);
    const t3 = performance.now();

    const z = (h) => (opt.raised ? Math.max(0, h) * E : 0);
    // Sea lanes, faint and dashed (by lengths of the ground, so the dashes hold still); then
    // the roads at their own heights. Roads stand apart from the contours: wider, brighter,
    // on a dark edge of the screen's own colour
    if (opt.roads && R) {
      const w = ways(R), dash = 9 / ((tr && tr.worldSize) || 1);
      Lines.draw(5, w.lanes, { kinds: [[0.22, css]], dash: [Math.pow(2, Math.round(Math.log2(dash))), 0.4] });
      Lines.draw(6, w.roads, { kinds: [[look.roadEdge === undefined ? 0.75 : look.roadEdge, 4.2 * css]] });
      Lines.draw(7, w.roads, { kinds: [[0.8 * groundDim(look), 2]] });
    }
    Lines.finish([mesh ? ui : look.terrain.contour || look.ui.ui, coast, look.ui.ui, (look.hex && look.hex.colour) || look.ui.ui, look.frame || ui, ui, look.ui.bg, look.road || hi]);
    if (opt.onto) ctx.drawImage(Lines.canvas, 0, 0, W, Hh);   // (a picture of its own, not the screen)

    // Labels never print over each other: the airbases' go down first, then the targets',
    // and a target of the same name close by shares its neighbour's
    ctx.font = opt.font;
    const taken = [];
    if (written.m !== m) { written.m = m; written.on = new Map(); }
    const had = written.on, now = new Map();
    const free = (x, y, w, there) => { const v = there ? w - 8 * big : w, h = there ? 11 : 13; return !taken.some((r) => x - v / 2 < r[2] && r[0] < x + v / 2 && Math.abs(r[1] - y) < h * big); };
    // the first place down from y with room for a name (its key: where it was), or null
    const place = (key, x, y, w, tries, step) => { for (let k = 0; k < tries; k++) if (free(x, y + k * step, w, had.get(key) === k)) { now.set(key, k); return y + k * step; } return null; };
    const take = (x, y, w) => taken.push([x - w / 2, y, x + w / 2]);
    const baseAt = (m.bases || []).map((b) => {
      const lon = b.x / DEG, lat = b.z / DEG, p = P(lon, lat, z(heightAt(R, m, lon, lat)));
      const text = b.name.toUpperCase();
      if (on(p)) take(p[0], p[1] - 9, ctx.measureText(text).width + 6);
      return { p, text };
    });

    // Towns, by name, where they have one: the airbases' names come first, as people find their
    // way by those. A look can call them something else (called: Carcosa does)
    if (R && window.Towns) {
      const { towns, water } = Towns.of(R, m), a = P(0, 0, 0), b = P(1000 / DEG, 0, 0), px = a[2] && b[2] ? Math.hypot(a[0] - b[0], a[1] - b[1]) / big : 0, size = parseFloat((/([\d.]+)px/.exec(opt.font) || [0, 11 * big])[1]);
      ctx.save(); ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      const put = (o, i) => {
        const wet = i < 0, c = look.called ? look.called(o.name || '', i) : { name: o.name }, text = (c.name || '').toUpperCase();
        const key = 'town' + i;
        if (!text || !wet && px < (o.size === 'city' ? 1.5 : o.size === 'town' ? 4 : 8) * (had.has(key) ? GIVE : 1)) return;
        const p = P(o.x / DEG, o.z / DEG, z(heightAt(R, m, o.x / DEG, o.z / DEG))); if (!on(p)) return;
        const k = wet ? 1.35 : o.size === 'city' ? 1.2 : 1;
        ctx.font = opt.font.replace(/^(italic )?/, 'italic ').replace(/[\d.]+px/, size * k + 'px'); if ('letterSpacing' in ctx) ctx.letterSpacing = (wet ? 4 : 2) * big + 'px';
        const w = ctx.measureText(text).width, y = place(key, p[0], p[1] + 4 * big, w + 6, 5, 8 * big);
        if (y === null) return;
        take(p[0], y, w + 6);
        const there = c.there === undefined ? 1 : c.there;
        ctx.globalAlpha = 0.7 * there; ctx.strokeStyle = look.ui.bg; ctx.lineWidth = 3 * big; ctx.strokeText(text, p[0], y);
        ctx.globalAlpha = 0.85 * there; ctx.fillStyle = ui; ctx.fillText(text, p[0], y);
        if (c.struck) { const x = p[0] - w / 2 - 4, h = y - size * k * 0.32; ctx.strokeStyle = hi; ctx.lineWidth = 1.6 * big; ctx.beginPath(); ctx.moveTo(x, h + 2); ctx.quadraticCurveTo(x + w * 0.4 * c.struck, h - 4, x + (w + 8) * c.struck, h); ctx.stroke(); }   // (and crossed out this far)
      };
      towns.forEach(put); if (water) put(water, -1);
      ctx.restore();
    }

    // Targets: a mark for each, named when close enough to read
    if (m.targets && m.targets.length) {
      const zoom = map.getZoom() - Math.log2(big), named = zoom >= (had.get('named') ? 11.25 : 11.3);
      if (named) now.set('named', 1);
      ctx.textAlign = 'center'; ctx.lineWidth = 1.3;
      const said = [];
      for (const [i, t] of m.targets.entries()) {
        const lon = t.x / DEG, lat = t.z / DEG, p = P(lon, lat, z(R ? heightAt(R, m, lon, lat) : t.y));
        if (!on(p)) continue;
        ctx.strokeStyle = rgba(ui, 0.85);
        glyph(ctx, t.kind, p[0], p[1]);
        if (!(named || ((t.kind === 'dam' || t.kind === 'other') && zoom >= (had.has('target' + i) ? 9.45 : 9.5)))) continue;
        if (said.some((q) => q.name === t.name && Math.hypot(q.x - p[0], q.y - p[1]) < 90)) continue;
        const text = t.name.toUpperCase(), w = ctx.measureText(text).width + 6;
        const y = place('target' + i, p[0], p[1] + 15 * big, w, 4, 13 * big);
        if (y === null) continue;
        take(p[0], y, w); said.push({ name: t.name, x: p[0], y: p[1] });
        ctx.fillStyle = rgba(ui, 0.75);
        ctx.fillText(text, p[0], y);
      }
      ctx.textAlign = 'left';
    }

    // Runways, bold; and each airbase by name
    if (opt.bases && m.runways) {
      ctx.strokeStyle = rgba(hi, 0.9); ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (const r of m.runways) {
        const a = P(r[0] / DEG, r[2] / DEG, z(r[1])), c = P(r[3] / DEG, r[5] / DEG, z(r[4]));
        if (!on(a) && !on(c)) continue;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.textAlign = 'center';
      for (const { p, text } of baseAt) {
        if (!on(p)) continue;
        ctx.fillStyle = rgba(hi, 0.9);
        ctx.fillRect(p[0] - 3, p[1] - 3, 6, 6);
        ctx.fillStyle = rgba(hi, 0.85);
        ctx.fillText(text, p[0], p[1] - 9);
      }
      ctx.textAlign = 'left';
    }
    // Summits: a small triangle and the height in metres. In the 2D looks, where the
    // contours are for reading, as many as there's room for; tilted, fewer and fainter
    if (R) {
      const gap = (look.flat ? 70 : 120) * big, a = look.flat ? 0.95 : 0.7, placed = [];
      ctx.save();
      ctx.font = '600 ' + 10 * big + 'px ' + look.ui.font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      const at = (s) => P(lonOf(R, m, s[0]), latOf(R, m, s[1]), z(s[2])), wide = (s) => ctx.measureText(String(s[2])).width + 4;
      const fits = (s, p, was) => { const e = was ? 12 * big : 0; return on(p) && p[0] >= -e && p[1] >= -e && p[0] <= W + e && p[1] <= Hh + e && free(p[0] + 7 * big + wide(s) / 2, p[1] + 1, wide(s), was); };
      for (const [s, p] of pick(summits(R), at, had, gap, fits, (s, p) => take(p[0] + 7 * big + wide(s) / 2, p[1] + 1, wide(s)))) {
        const text = String(s[2]);
        now.set(s, 1);
        ctx.beginPath(); ctx.moveTo(p[0], p[1] - 5 * big); ctx.lineTo(p[0] + 4.5 * big, p[1] + 3 * big); ctx.lineTo(p[0] - 4.5 * big, p[1] + 3 * big); ctx.closePath();
        ctx.lineWidth = 2.5; ctx.strokeStyle = look.ui.bg; ctx.stroke();
        ctx.fillStyle = rgba(hi, a); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeText(text, p[0] + 7 * big, p[1] + 1);
        ctx.fillStyle = rgba(hi, a * 0.9); ctx.fillText(text, p[0] + 7 * big, p[1] + 1);
      }
      ctx.restore();
    }
    if (!opt.onto) written.on = now;   // (a picture isn't the screen)
    const t4 = performance.now();
    T.contours = t1 - t0; T.mesh = t2 - t1; T.grid = t3 - t2; T.rest = t4 - t3;
    return { interval: used, more };
  }
  // The ground's lines as whole lines, for an opening to draw in (opening.js): each contour
  // from one end to the other, not the short pieces it's traced in; or, for the wireframe,
  // its rows and columns. For the camera as it is now. A line is { p: [u, v, height, ...]
  // (u and v as in block()), n: points, len: grid points long, level, kind (0 thin, 1 heavy,
  // 2 shore, 3 wireframe), c, r: its middle, as a share of what's in view }
  function lines(map, R, m, mode) {
    if (!R) return [];
    const D = detail(map, R, m, 240), S = smooth(R), { step, near, cc, cr } = D, out = [];
    const toC = (lon) => (lon * DEG + m.size[0] / 2) / m.size[0] * R.w - 0.5, toR = (lat) => (m.size[1] / 2 - lat * DEG) / m.size[1] * R.h - 0.5;
    const add = (pts, level, kind) => {   // pts: c, r, height, ...
      const n = pts.length / 3, p = new Float64Array(pts.length);
      let len = 0, sc = 0, sr = 0;
      for (let i = 0; i < n; i++) {
        const c = pts[i * 3], r = pts[i * 3 + 1];
        p[i * 3] = mercU(lonOf(R, m, c)); p[i * 3 + 1] = mercV(latOf(R, m, r)); p[i * 3 + 2] = pts[i * 3 + 2];
        if (i) len += Math.hypot(c - pts[i * 3 - 3], r - pts[i * 3 - 2]);
        sc += c; sr += r;
      }
      out.push({ p, n, len, level, kind, c: (sc / n - cc) / near, r: (sr / n - cr) / near });
    };
    const mesh = mode === 'wire', land = [], k = Math.max(1, Math.round(near / 30));
    if (mesh) {
      const V = inView(map, R, m, 130, detail(map, R, m, 130), 4);
      if (V) {
        const run = (n, at) => {
          let pts = [];
          const end = () => { if (pts.length > 3) add(pts, 0, 3); pts = []; };
          for (let i = 0; i < n; i++) {
            const [c, r] = at(i), h = R.heights[r * R.w + c];
            if (h > 0) pts.push(c, r, h); else end();
            if (pts.length > 72) { end(); pts.push(c, r, h); }   // (in lengths, so a row across the map doesn't start as one)
          }
          end();
        };
        for (const r of V.rs) run(V.cs.length, (i) => [V.cs[i], r]);
        for (const c of V.cs) run(V.rs.length, (i) => [c, V.rs[i]]);
      }
    } else {
      for (let r = Math.max(0, Math.floor(cr - near)); r <= Math.min(R.h - 1, cr + near); r += k)
        for (let c = Math.max(0, Math.floor(cc - near)); c <= Math.min(R.w - 1, cc + near); c += k) { const v = S[r * R.w + c]; if (v > 0) land.push(v); }
    }
    const I = mesh ? 100000 : interval(land) || 100000;   // (the wireframe: only the shore)
    const b = map.getBounds(), padC = 0.15 * (toC(b.getEast()) - toC(b.getWest())), padR = 0.15 * (toR(b.getSouth()) - toR(b.getNorth()));
    for (let L = 0; L < RINGS.length; L++) {
      const st = step << L, span = BLOCK * st, rIn = L ? RINGS[L - 1] * near : 0, rOut = RINGS[L] * near;
      const c0 = Math.max(0, toC(b.getWest()) - padC, cc - rOut), c1 = Math.min(R.w - 1, toC(b.getEast()) + padC, cc + rOut);
      const r0 = Math.max(0, toR(b.getNorth()) - padR, cr - rOut), r1 = Math.min(R.h - 1, toR(b.getSouth()) + padR, cr + rOut);
      if (c1 <= c0 || r1 <= r0) continue;
      const byLevel = new Map();
      for (let bj = Math.floor(r0 / span); bj <= Math.floor(r1 / span); bj++) for (let bi = Math.floor(c0 / span); bi <= Math.floor(c1 / span); bi++) {
        const seg = block(R, S, st, I, true, bi, bj, m);
        for (let q = 0; q < seg.length; q += 6) {
          const d = Math.hypot((seg[q] + seg[q + 2]) / 2 - cc, (seg[q + 1] + seg[q + 3]) / 2 - cr);
          if (d < rIn || d >= rOut) continue;
          let l = byLevel.get(seg[q + 4]);
          if (!l) byLevel.set(seg[q + 4], l = { kind: seg[q + 5], s: [] });
          l.s.push(seg[q], seg[q + 1], seg[q + 2], seg[q + 3]);
        }
      }
      // join the pieces that share an end
      const key = (c, r) => Math.round(c * 64) * 1048576 + Math.round(r * 64);
      for (const [level, { kind, s }] of byLevel) {
        const n = s.length / 4, ends = new Map(), used = new Uint8Array(n);
        for (let i = 0; i < n; i++) for (const e of [0, 2]) { const kk = key(s[i * 4 + e], s[i * 4 + e + 1]), l = ends.get(kk); if (l) l.push(i); else ends.set(kk, [i]); }
        const next = (c, r) => { const l = ends.get(key(c, r)); if (l) for (const i of l) if (!used[i]) return i; return -1; };
        const walk = (i, c, r) => {   // on from (c, r), an end of piece i
          const pts = [];
          for (;;) {
            used[i] = 1;
            const near0 = key(s[i * 4], s[i * 4 + 1]) === key(c, r);
            c = s[i * 4 + (near0 ? 2 : 0)]; r = s[i * 4 + (near0 ? 3 : 1)];
            pts.push([c, r]);
            i = next(c, r);
            if (i < 0) return pts;
          }
        };
        for (let i = 0; i < n; i++) {
          if (used[i]) continue;
          const c = s[i * 4], r = s[i * 4 + 1], on = walk(i, c, r), j = next(c, r), back = j < 0 ? [] : walk(j, c, r);
          const pts = [];
          for (const [x, y] of back.reverse()) pts.push(x, y, level);
          pts.push(c, r, level);
          for (const [x, y] of on) pts.push(x, y, level);
          add(pts, level, kind);
        }
      }
    }
    return out;
  }
  // Puts a share k (0 to 1) of a line on a path, for the camera now: heights no higher than
  // cap, times E. Returns where the pen is
  function pen(map) {
    const T = map.transform, M = T && T._pixelMatrix3D, ws = T && T.worldSize, P = M && ws ? null : projector(map);
    const at = (u, v, z) => {
      if (P) { const q = P(u * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180 / Math.PI, z); return q[2] ? q : null; }
      const x = u * ws, y = v * ws, w = M[3] * x + M[7] * y + M[11] * z + M[15];
      return w > 0 ? [(M[0] * x + M[4] * y + M[8] * z + M[12]) / w, (M[1] * x + M[5] * y + M[9] * z + M[13]) / w] : null;
    };
    return (path, l, k, E, cap = Infinity) => {
      const p = l.p, end = Math.min(1, k) * (l.n - 1), last = Math.floor(end);
      let on = false, tip = null;
      const to = (q) => { if (!q) { on = false; return; } if (on) path.lineTo(q[0], q[1]); else path.moveTo(q[0], q[1]); on = true; tip = q; };
      for (let i = 0; i <= last; i++) to(at(p[i * 3], p[i * 3 + 1], Math.min(cap, p[i * 3 + 2]) * E));
      if (last < l.n - 1 && end > last) {
        const f = end - last, i = last * 3;
        to(at(p[i] + (p[i + 3] - p[i]) * f, p[i + 1] + (p[i + 4] - p[i + 1]) * f, Math.min(cap, p[i + 2] + (p[i + 5] - p[i + 2]) * f) * E));
      }
      return tip;
    };
  }
  const timing = {};   // how long each part of the last draw took, in ms

  window.Wire = { projector, across, down, smooth, heightAt, under, draw, pick, gridRef, lines, pen, rgba, groundDim, hairline, DEG, timing };
})();
