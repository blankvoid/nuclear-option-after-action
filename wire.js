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
 *
 * window.Wire = { projector(map), heightAt(R, m, lon, lat), draw(ctx, map, R, m, look, opt) }
 */
(function () {
  'use strict';

  let big = 1;   // how much bigger the writing is: a briefing on a big window (see sizeUp in app.js)
  const DEG = 111319.49;   // metres to a degree in Nuclear Option, both ways

  // (lon, lat, metres up) to screen pixels. MapLibre keeps a 3D matrix for this; if a
  // future version hides it, heights are approximated from the zoom and tilt instead.
  function projector(map) {
    const tr = map.transform, M = tr && tr._pixelMatrix3D, ws = tr && tr.worldSize;
    if (M && ws) {
      return (lon, lat, z) => {
        const x = (lon + 180) / 360 * ws;
        const y = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360 * ws;
        const w = M[3] * x + M[7] * y + M[11] * z + M[15];
        return [(M[0] * x + M[4] * y + M[8] * z + M[12]) / w, (M[1] * x + M[5] * y + M[9] * z + M[13]) / w, w > 0];
      };
    }
    const lift = Math.sin(map.getPitch() * Math.PI / 180);
    return (lon, lat, z) => {
      const p = map.project([lon, lat]);
      const ppm = (512 * Math.pow(2, map.getZoom())) / (40075016.686 * Math.cos(lat * Math.PI / 180));
      return [p.x, p.y - z * ppm * lift, true];
    };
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
    return { cs, rs, step };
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
    const W = map.getCanvas().clientWidth || innerWidth, H = map.getCanvas().clientHeight || innerHeight;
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
  // blocks of the height grid, and kept (as grid positions and heights), so moving the
  // camera only has to project them. A block is BLOCK points of the given step across.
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
    // c1, r1, c2, r2, level, kind as above, then each end where the map's projection puts
    // it (as a share of the world's width): the ground doesn't move, so that's worked out
    // once here, and each frame only has the camera's matrix to apply
    const kx = m.size[0] / R.w / DEG, ox = lonOf(R, m, 0), ky = -m.size[1] / R.h / DEG, oy = latOf(R, m, 0);
    out = new Float64Array(seg.length / 6 * 10);
    for (let q = 0, o = 0; q < seg.length; q += 6, o += 10) {
      for (let k = 0; k < 6; k++) out[o + k] = seg[q + k];
      out[o + 6] = mercU(ox + seg[q] * kx); out[o + 7] = mercV(oy + seg[q + 1] * ky);
      out[o + 8] = mercU(ox + seg[q + 2] * kx); out[o + 9] = mercV(oy + seg[q + 3] * ky);
    }
    if (cache.size > 3000) cache.clear();   // a few hundred MB never: start again past this
    cache.set(key, out);
    return out;
  }

  // Close to the middle of the screen at the zoom's own detail; further out (only seen
  // when tilted) half of it, then a quarter, and none past RINGS' last.
  const RINGS = [1.5, 3, 6];   // in `near`s
  function contours(ctx, map, R, m, P, look, raised, E, faint, coast) {
    const D = detail(map, R, m, 240), S = smooth(R);
    const { step, near, cc, cr } = D;
    // the interval, from the land within `near` of the middle: the same however you turn
    const land = [], k = Math.max(1, Math.round(near / 30));
    for (let r = Math.max(0, Math.floor(cr - near)); r <= Math.min(R.h - 1, cr + near); r += k)
      for (let c = Math.max(0, Math.floor(cc - near)); c <= Math.min(R.w - 1, cc + near); c += k) { const v = S[r * R.w + c]; if (v > 0) land.push(v); }
    const I = interval(land);
    if (!I) return 0;
    // what's on screen, as a box of grid points
    const b = map.getBounds();
    const toC = (lon) => (lon * DEG + m.size[0] / 2) / m.size[0] * R.w - 0.5;   // (each grid point the middle of its cell: see heightAt)
    const toR = (lat) => (m.size[1] / 2 - lat * DEG) / m.size[1] * R.h - 0.5;
    const W = ctx.canvas.clientWidth || innerWidth, H = ctx.canvas.clientHeight || innerHeight;
    const off = (a, b2) => (a[0] < 0 && b2[0] < 0) || (a[1] < 0 && b2[1] < 0) || (a[0] > W && b2[0] > W) || (a[1] > H && b2[1] > H);
    const thin = new Path2D(), heavy = new Path2D(), shore = new Path2D(), paths = [thin, heavy, shore];
    // In the 2D looks the contours are for reading, not dressing: stronger, the index
    // lines (every fifth) thicker and labelled with their height. One label to a patch of
    // ground about 220 px across, the patches fixed to the ground (a power of two of grid
    // points), so the labels hold still as the map moves
    const tool = !!look.flat, labels = tool ? new Map() : null;
    const gpp = 2 * near / Math.hypot(W, H), patch = Math.pow(2, Math.round(Math.log2(Math.max(1, 220 * big * gpp))));
    const T = map.transform, M = T && T._pixelMatrix3D && T.worldSize ? T._pixelMatrix3D : null, ws = T && T.worldSize;
    const kx = m.size[0] / R.w / DEG, ox = lonOf(R, m, 0), ky = -m.size[1] / R.h / DEG, oy = latOf(R, m, 0);
    for (let L = 0; L < RINGS.length; L++) {
      const st = step << L, span = BLOCK * st;
      const rIn = L ? RINGS[L - 1] * near : 0, rOut = RINGS[L] * near, rIn2 = rIn * rIn, rOut2 = rOut * rOut;
      const c0 = Math.max(0, Math.max(toC(b.getWest()), cc - rOut)), c1 = Math.min(R.w - 1, Math.min(toC(b.getEast()), cc + rOut));
      const r0 = Math.max(0, Math.max(toR(b.getNorth()), cr - rOut)), r1 = Math.min(R.h - 1, Math.min(toR(b.getSouth()), cr + rOut));
      if (c1 <= c0 || r1 <= r0) continue;
      for (let bj = Math.floor(r0 / span); bj <= Math.floor(r1 / span); bj++) for (let bi = Math.floor(c0 / span); bi <= Math.floor(c1 / span); bi++) {
        const seg = block(R, S, st, I, coast, bi, bj, m);
        for (let q = 0; q < seg.length; q += 10) {
          // each piece in exactly one ring, by where its middle is
          const mx = (seg[q] + seg[q + 2]) / 2 - cc, my = (seg[q + 1] + seg[q + 3]) / 2 - cr, d2 = mx * mx + my * my;
          if (d2 < rIn2 || d2 >= rOut2) continue;
          const z = raised ? seg[q + 4] * E : 0;
          let x1, y1, x2, y2;
          if (M) {   // the projection, written out: no new arrays, no logarithms
            const a = seg[q + 6] * ws, b2 = seg[q + 7] * ws, c = seg[q + 8] * ws, d = seg[q + 9] * ws;
            const w1 = M[3] * a + M[7] * b2 + M[11] * z + M[15], w2 = M[3] * c + M[7] * d + M[11] * z + M[15];
            if (w1 <= 0 || w2 <= 0) continue;
            x1 = (M[0] * a + M[4] * b2 + M[8] * z + M[12]) / w1; y1 = (M[1] * a + M[5] * b2 + M[9] * z + M[13]) / w1;
            x2 = (M[0] * c + M[4] * d + M[8] * z + M[12]) / w2; y2 = (M[1] * c + M[5] * d + M[9] * z + M[13]) / w2;
          } else {
            const p1 = P(ox + seg[q] * kx, oy + seg[q + 1] * ky, z);
            if (!p1[2]) continue;
            const p2 = P(ox + seg[q + 2] * kx, oy + seg[q + 3] * ky, z);
            if (!p2[2]) continue;
            x1 = p1[0]; y1 = p1[1]; x2 = p2[0]; y2 = p2[1];
          }
          if ((x1 < 0 && x2 < 0) || (y1 < 0 && y2 < 0) || (x1 > W && x2 > W) || (y1 > H && y2 > H)) continue;
          const path = paths[seg[q + 5]];
          path.moveTo(x1, y1); path.lineTo(x2, y2);
          if (labels && seg[q + 5] === 1 && !L) {
            const key = Math.floor(seg[q] / patch) + ',' + Math.floor(seg[q + 1] / patch);
            if (!labels.has(key) && Math.hypot(x2 - x1, y2 - y1) > 4) labels.set(key, [(x1 + x2) / 2, (y1 + y2) / 2, Math.atan2(y2 - y1, x2 - x1), seg[q + 4]]);
          }
        }
      }
    }
    const col = look.terrain.contour || look.ui.ui, gd = groundDim(look);
    // The thin ones a hairline, one pixel of the screen exactly: the canvas draws those
    // several times faster than anything wider (and there are tens of thousands)
    ctx.lineWidth = hairline(ctx); ctx.strokeStyle = rgba(col, (tool ? (faint ? 0.45 : 0.55) : faint ? 0.28 : 0.42) * gd); ctx.stroke(thin);
    if (tool) band(ctx, heavy, col, faint ? 0.9 : 1);   // the index lines: wider here (as three hairlines: see band())
    else { ctx.lineWidth = hairline(ctx); ctx.strokeStyle = rgba(col, (faint ? 0.6 : 0.9) * gd); ctx.stroke(heavy); }   // every fifth: brighter, not wider (same reason)
    if (labels && labels.size) {   // the height along the line, upright, on a patch of the background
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
    if (coast) { ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(look.terrain.coast || col, 0.75); ctx.stroke(shore); }
    return I;
  }

  // Summits, as a map marks them: each grid point the highest within PEAK_R points
  // (about 800 m) that stands at least PEAK_DROP m above the lowest ground within
  // DROP_R points (about 2 km). Found once a map: [column, row, height, drop], the
  // most prominent first, so where they crowd the lesser ones give way.
  const PEAK_R = 10, DROP_R = 25, PEAK_DROP = 60, peaksOf = new WeakMap();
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

  const gridState = { subs: false, subLabels: false, swap: false, strides: new Map() };
  function grid(ctx, map, R, m, P, look, raised, E, strong, W, Hh, labels = true) {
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
    const unit = subs ? GRID.size / GRID.sub : GRID.size;
    // samples along the lines: by the zoom (the screen's width looking straight down), not the view
    const ws = (map.transform && map.transform.worldSize) || 512 * Math.pow(2, map.getZoom());
    const flatSpan = (W || innerWidth) * DEG * 360 / ws, every = Math.max(R ? m.size[0] / R.w : 100, flatSpan / 70);
    const at = (x, z) => P(x / DEG, z / DEG, raised && R ? Math.max(0, heightAt(R, m, x / DEG, z / DEG)) * E : 0);
    const major = new Path2D(), minor = new Path2D();
    const run = (path, fixed, along0, along1, vertical) => {
      let first = true;
      for (let t = along0; ; t = Math.min(along1, t + every)) {
        const p = vertical ? at(fixed, t) : at(t, fixed);
        if (!p[2]) first = true;
        else { if (first) path.moveTo(p[0], p[1]); else path.lineTo(p[0], p[1]); first = false; }
        if (t >= along1) break;
      }
    };
    const k0 = Math.ceil((x0 + GRID.from) / unit), k1 = Math.floor((x1 + GRID.from) / unit);
    // the small squares only near the middle (a third of the way out): further off they'd
    // be a blur of lines toward the horizon, and the most costly part of the ground
    const near = reach / 3, mx = mc.lng * DEG, mz = mc.lat * DEG;
    const nx0 = Math.max(x0, mx - near), nx1 = Math.min(x1, mx + near), nz0 = Math.max(z0, mz - near), nz1 = Math.min(z1, mz + near);
    for (let k = k0; k <= k1; k++) {
      const x = k * unit - GRID.from, isMajor = Math.abs(x + GRID.from) % GRID.size < 1;
      if (isMajor) run(major, x, z0, z1, true);
      else if (x >= nx0 && x <= nx1) run(minor, x, nz0, nz1, true);
    }
    const j0 = Math.ceil((GRID.from - z1) / unit), j1 = Math.floor((GRID.from - z0) / unit);
    for (let j = j0; j <= j1; j++) {
      const z = GRID.from - j * unit, isMajor = Math.abs(GRID.from - z) % GRID.size < 1;
      if (isMajor) run(major, z, x0, x1, false);
      else if (z >= nz0 && z <= nz1) run(minor, z, nx0, nx1, false);
    }
    const col = look.ui.ui;
    ctx.lineWidth = hairline(ctx); ctx.strokeStyle = rgba(col, strong ? 0.16 : 0.12); ctx.stroke(minor);   // (a hairline: see contours())
    band(ctx, major, col, strong ? 0.5 : 0.38);
    if (look.hex) hexes(ctx, look, at, wsG, nx0, nx1, nz0, nz1, look.hex.sea && R ? (x, z) => heightAt(R, m, x / DEG, z / DEG) > 0 : null);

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
  // side once. With hex.sea, only over the water: each side in short pieces, those
  // over land (onLand) left out, so the lattice stops at the shore.
  function hexes(ctx, look, at, ws, x0, x1, z0, z1, onLand) {
    const H = look.hex, s = H.size, px = s / DEG / 360 * ws;
    if (px < 9) return;
    const w = Math.sqrt(3) * s, h = 1.5 * s, path = new Path2D();
    const r0 = Math.floor(z0 / h) - 1, r1 = Math.ceil(z1 / h) + 1;
    const corner = [];
    for (let i = 0; i < 4; i++) { const a = (60 * i - 30) * Math.PI / 180; corner.push([s * Math.cos(a), s * Math.sin(a)]); }
    for (let r = r0; r <= r1; r++) {
      const off = (r & 1) ? w / 2 : 0, cz = r * h;
      for (let q = Math.floor((x0 - off) / w) - 1; q <= Math.ceil((x1 - off) / w) + 1; q++) {
        const cx = q * w + off;
        if (onLand) {
          for (let e = 0; e < 3; e++) {
            const [ax, az] = corner[e], [bx, bz] = corner[e + 1], N = 6;
            for (let i = 0; i < N; i++) {
              const f0 = i / N, f1 = (i + 1) / N, fm = (f0 + f1) / 2;
              if (onLand(cx + ax + (bx - ax) * fm, cz + az + (bz - az) * fm)) continue;
              const p = at(cx + ax + (bx - ax) * f0, cz + az + (bz - az) * f0), r = at(cx + ax + (bx - ax) * f1, cz + az + (bz - az) * f1);
              if (!p[2] || !r[2]) continue;
              path.moveTo(p[0], p[1]); path.lineTo(r[0], r[1]);
            }
          }
          continue;
        }
        let first = true;
        for (const [dx, dz] of corner) {
          const p = at(cx + dx, cz + dz);
          if (!p[2]) { first = true; continue; }
          if (first) path.moveTo(p[0], p[1]); else path.lineTo(p[0], p[1]);
          first = false;
        }
      }
    }
    ctx.lineWidth = hairline(ctx); ctx.strokeStyle = rgba(H.colour || look.ui.ui, H.alpha || 0.12); ctx.stroke(path);
  }

  // The map's edge as a glowing frame at sea level, as if the map were a slab on a table
  // (the look's frame: its colour)
  function frame(ctx, m, P, col) {
    const hx = m.size[0] / 2, hz = m.size[1] / 2, N = 24, path = new Path2D();
    // in short steps, so a side running behind the camera is cut where it goes, not dropped
    const side = (ax, az, bx, bz) => {
      let first = true;
      for (let i = 0; i <= N; i++) {
        const x = ax + (bx - ax) * i / N, z = az + (bz - az) * i / N, p = P(x / DEG, z / DEG, 0);
        if (!p[2]) { first = true; continue; }
        if (first) path.moveTo(p[0], p[1]); else path.lineTo(p[0], p[1]);
        first = false;
      }
    };
    side(-hx, -hz, hx, -hz); side(hx, -hz, hx, hz); side(hx, hz, -hx, hz); side(-hx, hz, -hx, -hz);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rgba(col, 0.08); ctx.lineWidth = 9; ctx.stroke(path);
    ctx.strokeStyle = rgba(col, 0.2); ctx.lineWidth = 4; ctx.stroke(path);
    ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 1.3; ctx.stroke(path);
    ctx.lineJoin = 'miter';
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
  // A line two or three pixels wide drawn as three hairlines a pixel apart: the canvas
  // draws them in well under half the time of one wide stroke. Each is fainter, so
  // where they overlap (most of the line) it comes to the colour asked for.
  function band(ctx, path, col, a) {
    const h = hairline(ctx);
    ctx.lineWidth = h; ctx.strokeStyle = rgba(col, 1 - Math.sqrt(1 - Math.min(0.99, a)));
    ctx.stroke(path);
    ctx.translate(h, 0); ctx.stroke(path);
    ctx.translate(-h, h); ctx.stroke(path);
    ctx.translate(0, -h);
  }

  function draw(ctx, map, R, m, look, opt) {
    big = opt.big || 1;
    const flat = opt.mode === 'picture' && !opt.draped, mesh = opt.mode === 'wire';
    opt = Object.assign({ raised: !flat, roads: true, bases: true }, opt);
    let used = 0;
    const P = projector(map), E = opt.exag, W = ctx.canvas.clientWidth || innerWidth, Hh = ctx.canvas.clientHeight || innerHeight;
    const ui = look.wire || look.ui.ui, hi = look.ui.hi, coast = look.terrain.coast || look.ui.hi;
    const on = (p) => p[2] && p[0] > -200 && p[1] > -200 && p[0] < W + 200 && p[1] < Hh + 200;

    const T = timing, t0 = performance.now();
    if (R && opt.mode !== 'wire') used = contours(ctx, map, R, m, P, look, opt.raised, E, opt.mode === 'picture', false);
    const t1 = performance.now();
    if (opt.raised && R) {
      // What's in view, about 130 grid lines across
      const V = inView(map, R, m, 130, detail(map, R, m, 130), 4);
      if (V) {
        const { cs, rs } = V, nc = cs.length, nr = rs.length;
        const X = new Float32Array(nc * nr), Y = new Float32Array(nc * nr), Z = new Float32Array(nc * nr), ok = new Uint8Array(nc * nr);
        const span = Math.max(1, R.hi);
        const T = map.transform, M = T && T._pixelMatrix3D && T.worldSize ? T._pixelMatrix3D : null, ws = T && T.worldSize;
        const us = M ? cs.map((c) => mercU(lonOf(R, m, c)) * ws) : null;   // once a column and a row, not a point
        for (let j = 0; j < nr; j++) {
          const lat = latOf(R, m, rs[j]), v = M ? mercV(lat) * ws : 0;
          for (let i = 0; i < nc; i++) {
            const h = R.heights[rs[j] * R.w + cs[i]], k = j * nc + i, z = Math.max(0, h) * E;
            Z[k] = h;
            if (M) {
              const u = us[i], w = M[3] * u + M[7] * v + M[11] * z + M[15];
              X[k] = (M[0] * u + M[4] * v + M[8] * z + M[12]) / w; Y[k] = (M[1] * u + M[5] * v + M[9] * z + M[13]) / w; ok[k] = w > 0 ? 1 : 0;
            } else {
              const p = P(lonOf(R, m, cs[i]), lat, z);
              X[k] = p[0]; Y[k] = p[1]; ok[k] = p[2] ? 1 : 0;
            }
          }
        }
        // Land lines, brighter the higher they run; nothing over the sea but its coast
        const BANDS = 4, paths = [];
        for (let q = 0; q < BANDS && mesh; q++) paths.push(new Path2D());
        const seg = (a, c) => {
          if (!paths.length || !ok[a] || !ok[c] || (Z[a] <= 0 && Z[c] <= 0)) return;
          const band = Math.min(BANDS - 1, Math.floor(Math.max(0, (Z[a] + Z[c]) / 2) / span * BANDS * 1.3));
          paths[band].moveTo(X[a], Y[a]); paths[band].lineTo(X[c], Y[c]);
        };
        for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
          const k = j * nc + i;
          if (i + 1 < nc) seg(k, k + 1);
          if (j + 1 < nr) seg(k, k + nc);
        }
        ctx.lineWidth = hairline(ctx);   // see contours(): far quicker to draw
        const dim = 1.25 * groundDim(look);   // a hairline wants a little more
        for (let q = 0; q < paths.length; q++) { ctx.strokeStyle = rgba(ui, Math.min(1, (0.10 + q * 0.09) * dim)); ctx.stroke(paths[q]); }
        // The coast: where the ground crosses sea level, between grid points
        const cp = new Path2D();
        const cross = (a, c) => { const t = Z[a] / (Z[a] - Z[c]); return [X[a] + (X[c] - X[a]) * t, Y[a] + (Y[c] - Y[a]) * t]; };
        for (let j = 0; j + 1 < nr; j++) for (let i = 0; i + 1 < nc; i++) {
          const a = j * nc + i, b2 = a + 1, c = a + nc + 1, d = a + nc;
          if (!ok[a] || !ok[b2] || !ok[c] || !ok[d]) continue;
          const pts = [];
          for (const [u, v] of [[a, b2], [b2, c], [c, d], [d, a]]) if ((Z[u] > 0) !== (Z[v] > 0)) pts.push(cross(u, v));
          if (pts.length >= 2) { cp.moveTo(pts[0][0], pts[0][1]); cp.lineTo(pts[1][0], pts[1][1]); }
          if (pts.length === 4) { cp.moveTo(pts[2][0], pts[2][1]); cp.lineTo(pts[3][0], pts[3][1]); }
        }
        // its glow as wide faint strokes under it (a canvas shadow blur on a line this
        // long costs more than everything else on the ground put together)
        if (look.glow) {
          ctx.strokeStyle = rgba(coast, 0.10); ctx.lineWidth = 7; ctx.stroke(cp);
          ctx.strokeStyle = rgba(coast, 0.18); ctx.lineWidth = 3.5; ctx.stroke(cp);
        }
        ctx.strokeStyle = rgba(coast, 0.85); ctx.lineWidth = 1.4;
        ctx.stroke(cp);
      }
    }

    const t2 = performance.now();
    grid(ctx, map, R, m, P, look, opt.raised, E, mesh, W, Hh, opt.gridLabels !== false);
    if (look.frame) frame(ctx, m, P, look.frame);
    const t3 = performance.now();

    const z = (h) => (opt.raised ? Math.max(0, h) * E : 0);
    // Sea lanes, faint and dashed; then the roads at their own heights
    if (opt.roads && R) {
      const view = map.getBounds(), pad = 0.1;
      const near = (pts) => {
        for (let j = 0; j < pts.length; j += 3) {
          const lon = pts[j] / DEG, lat = pts[j + 2] / DEG;
          if (lon > view.getWest() - pad && lon < view.getEast() + pad && lat > view.getSouth() - pad && lat < view.getNorth() + pad) return true;
        }
        return false;
      };
      // A road's points are metres apart, so from any height most of them fall on the
      // same few pixels as the last; those are left out (a wide line's every corner costs)
      const line = (path, pts) => {
        let first = true, lx = 0, ly = 0, held = null;
        for (let j = 0; j < pts.length; j += 3) {
          const p = P(pts[j] / DEG, pts[j + 2] / DEG, z(pts[j + 1]));
          if (!p[2]) { if (held) path.lineTo(held[0], held[1]); held = null; first = true; continue; }
          if (first) { path.moveTo(p[0], p[1]); lx = p[0]; ly = p[1]; first = false; continue; }
          if ((p[0] - lx) * (p[0] - lx) + (p[1] - ly) * (p[1] - ly) < 9) { held = p; continue; }
          path.lineTo(p[0], p[1]); lx = p[0]; ly = p[1]; held = null;
        }
        if (held) path.lineTo(held[0], held[1]);   // always to its very end
      };
      const lanes = new Path2D();
      for (const r of R.lanes) if (near(r.pts)) line(lanes, r.pts);
      ctx.setLineDash([3, 6]); ctx.strokeStyle = rgba(ui, 0.22); ctx.lineWidth = 1; ctx.stroke(lanes); ctx.setLineDash([]);
      const roads = new Path2D();
      for (const r of R.roads) if (near(r.pts)) line(roads, r.pts);
      // Roads stand apart from the contours: wider, brighter, on a dark edge of the screen's own colour
      ctx.lineCap = 'butt'; ctx.lineJoin = 'bevel';
      ctx.strokeStyle = rgba(look.ui.bg, look.roadEdge === undefined ? 0.75 : look.roadEdge); ctx.lineWidth = 4.2; ctx.stroke(roads);
      band(ctx, roads, look.road || hi, 0.8 * groundDim(look));
      ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    }

    // Labels never print over each other: the airbases' go down first, then the targets',
    // and a target of the same name close by shares its neighbour's
    ctx.font = opt.font;
    const taken = [];
    const free = (x, y, w) => !taken.some((r) => x - w / 2 < r[2] && r[0] < x + w / 2 && Math.abs(r[1] - y) < 13 * big);
    const take = (x, y, w) => taken.push([x - w / 2, y, x + w / 2]);
    const baseAt = (m.bases || []).map((b) => {
      const lon = b.x / DEG, lat = b.z / DEG, p = P(lon, lat, z(heightAt(R, m, lon, lat)));
      const text = b.name.toUpperCase();
      if (on(p)) take(p[0], p[1] - 9, ctx.measureText(text).width + 6);
      return { p, text };
    });

    // Targets: a mark for each, named when close enough to read
    if (m.targets && m.targets.length) {
      const zoom = map.getZoom() - Math.log2(big), named = zoom >= 11.3;
      ctx.textAlign = 'center'; ctx.lineWidth = 1.3;
      const said = [];
      for (const t of m.targets) {
        const lon = t.x / DEG, lat = t.z / DEG, p = P(lon, lat, z(R ? heightAt(R, m, lon, lat) : t.y));
        if (!on(p)) continue;
        ctx.strokeStyle = rgba(ui, 0.85);
        glyph(ctx, t.kind, p[0], p[1]);
        if (!(named || ((t.kind === 'dam' || t.kind === 'other') && zoom >= 9.5))) continue;
        if (said.some((q) => q.name === t.name && Math.hypot(q.x - p[0], q.y - p[1]) < 90)) continue;
        const text = t.name.toUpperCase(), w = ctx.measureText(text).width + 6;
        let y = p[1] + 15 * big;
        for (let tries = 0; tries < 3 && !free(p[0], y, w); tries++) y += 13 * big;
        if (!free(p[0], y, w)) continue;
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
      for (const [c, r, hgt] of summits(R)) {
        if (placed.length >= 40) break;
        const p = P(lonOf(R, m, c), latOf(R, m, r), z(hgt));
        if (!on(p) || p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > Hh) continue;
        if (placed.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)) continue;
        const text = String(hgt), tw = ctx.measureText(text).width + 4;
        if (!free(p[0] + 7 * big + tw / 2, p[1] + 1, tw)) continue;
        take(p[0] + 7 * big + tw / 2, p[1] + 1, tw); placed.push(p);
        ctx.beginPath(); ctx.moveTo(p[0], p[1] - 5 * big); ctx.lineTo(p[0] + 4.5 * big, p[1] + 3 * big); ctx.lineTo(p[0] - 4.5 * big, p[1] + 3 * big); ctx.closePath();
        ctx.lineWidth = 2.5; ctx.strokeStyle = look.ui.bg; ctx.stroke();
        ctx.fillStyle = rgba(hi, a); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeText(text, p[0] + 7 * big, p[1] + 1);
        ctx.fillStyle = rgba(hi, a * 0.9); ctx.fillText(text, p[0] + 7 * big, p[1] + 1);
      }
      ctx.restore();
    }
    const t4 = performance.now();
    T.contours = t1 - t0; T.mesh = t2 - t1; T.grid = t3 - t2; T.rest = t4 - t3;
    return { interval: used };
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
        for (let q = 0; q < seg.length; q += 10) {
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

  window.Wire = { projector, heightAt, draw, gridRef, lines, pen, rgba, groundDim, hairline, DEG, timing };
})();
