/* The ground as a raised wireframe, from the heights of the game's own terrain
 * (game.js reads them from the meshes the game draws it with), with the roads,
 * runways and airbases on it. No pictures from the game: shapes, heights and names.
 *
 * Everything is placed in 3D with the map's own camera, so the units, the wireframe
 * and the roads share one projection, and an aircraft over a hill stands over it.
 *
 * Three ways to show the ground's shape (app.js picks):
 *   wire     a raised mesh of the heights
 *   contour  raised contour lines, every 10 to 500 m by what's in view, each fifth heavier
 *   picture  the same contours, flat and faint, over the map picture
 *   grid     those flat, faint contours on their own, over the grid
 *
 * window.Wire = { projector(map), heightAt(R, m, lon, lat), draw(ctx, map, R, m, look, opt) }
 */
(function () {
  'use strict';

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
  function inView(map, R, m, most) {
    const b = map.getBounds();
    const toC = (lon) => (lon * DEG + m.size[0] / 2) / m.size[0] * (R.w - 1);
    const toR = (lat) => (m.size[1] / 2 - lat * DEG) / m.size[1] * (R.h - 1);
    const pad = 0.15 * Math.max(b.getEast() - b.getWest(), b.getNorth() - b.getSouth());
    const c0 = Math.max(0, Math.floor(toC(b.getWest() - pad))), c1 = Math.min(R.w - 1, Math.ceil(toC(b.getEast() + pad)));
    const r0 = Math.max(0, Math.floor(toR(b.getNorth() + pad))), r1 = Math.min(R.h - 1, Math.ceil(toR(b.getSouth() - pad)));
    if (c1 <= c0 || r1 <= r0) return null;
    let step = 1;
    while (Math.max(c1 - c0, r1 - r0) / step > most) step *= 2;
    const cs = [], rs = [];
    for (let c = c0 - (c0 % step); c <= c1; c += step) cs.push(c);
    for (let r = r0 - (r0 % step); r <= r1; r += step) rs.push(r);
    return { cs, rs, step };
  }
  const lonOf = (R, m, c) => (c / (R.w - 1) * m.size[0] - m.size[0] / 2) / DEG;
  const latOf = (R, m, r) => (m.size[1] / 2 - r / (R.h - 1) * m.size[1]) / DEG;

  // A contour interval that gives about 20 lines over most of the land in view: its
  // heights from the 2nd to the 98th in a hundred, so a lone peak doesn't thin them all
  const STEPS = [10, 20, 25, 50, 100, 200, 250, 500];
  function interval(land) {
    if (!land.length) return 0;
    land.sort((a, b) => a - b);
    const lo = land[Math.floor(land.length * 0.02)], hi = land[Math.floor(land.length * 0.98)];
    const range = Math.max(1, hi - Math.max(0, lo));
    return STEPS.find((s) => range / s <= 20) || 500;
  }

  // Marching squares over what's in view. Each level's lines sit at that height when
  // raised. Returns the interval used, or 0 when there's no land in view.
  function contours(ctx, map, R, m, P, look, raised, E, faint, coast) {
    const V = inView(map, R, m, 320);
    if (!V) return 0;
    const S = smooth(R), { cs, rs } = V, nc = cs.length, nr = rs.length;
    const Z = new Float32Array(nc * nr);
    const land = [];
    for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
      const v = S[rs[j] * R.w + cs[i]];
      Z[j * nc + i] = v;
      if (v > 0 && ((i | j) & 3) === 0) land.push(v);
    }
    const I = interval(land), big = I * 5;
    if (!I) return 0;
    const thin = new Path2D(), heavy = new Path2D(), shore = new Path2D();
    const pt = (ci, rj, level) => P(lonOf(R, m, ci), latOf(R, m, rj), raised ? level * E : 0);
    const edge = (za, zb, ca, ra, cb, rb, level) => {
      const t = (level - za) / (zb - za);
      return pt(ca + (cb - ca) * t, ra + (rb - ra) * t, level);
    };
    for (let j = 0; j + 1 < nr; j++) {
      for (let i = 0; i + 1 < nc; i++) {
        const k = j * nc + i;
        const a = Z[k], b = Z[k + 1], c = Z[k + nc + 1], d = Z[k + nc];
        const mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d);
        if (mx <= (coast ? 0 : I) || mn > mx) continue;
        const ca = cs[i], cb = cs[i + 1], ra = rs[j], rb = rs[j + 1];
        for (let L = Math.max(coast ? 0 : I, Math.ceil(mn / I) * I); L < mx; L += I) {
          // corners above the level: a (top left), b (top right), c (bottom right), d (bottom left)
          const pts = [];
          if ((a >= L) !== (b >= L)) pts.push(edge(a, b, ca, ra, cb, ra, L));
          if ((b >= L) !== (c >= L)) pts.push(edge(b, c, cb, ra, cb, rb, L));
          if ((c >= L) !== (d >= L)) pts.push(edge(c, d, cb, rb, ca, rb, L));
          if ((d >= L) !== (a >= L)) pts.push(edge(d, a, ca, rb, ca, ra, L));
          if (pts.length < 2) continue;
          const path = L === 0 ? shore : L % big === 0 ? heavy : thin;
          for (let q = 0; q + 1 < pts.length; q += 2) {
            if (!pts[q][2] || !pts[q + 1][2]) continue;
            path.moveTo(pts[q][0], pts[q][1]); path.lineTo(pts[q + 1][0], pts[q + 1][1]);
          }
        }
      }
    }
    const col = look.terrain.contour || look.ui.ui;
    ctx.lineWidth = 0.8; ctx.strokeStyle = rgba(col, faint ? 0.22 : 0.34); ctx.stroke(thin);
    ctx.lineWidth = 1.3; ctx.strokeStyle = rgba(col, faint ? 0.42 : 0.62); ctx.stroke(heavy);
    if (coast) { ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(look.terrain.coast || col, 0.75); ctx.stroke(shore); }
    return I;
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

  function rgba(hex, a) {
    if (hex[0] !== '#') return hex;
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // opt: { mode: 'wire' | 'contour' | 'picture', exag, font }
  function draw(ctx, map, R, m, look, opt) {
    const flat = opt.mode === 'picture' || opt.mode === 'grid';
    opt = Object.assign({ raised: !flat, roads: !flat, bases: true }, opt);
    let used = 0;
    const P = projector(map), E = opt.exag, W = ctx.canvas.clientWidth || innerWidth, Hh = ctx.canvas.clientHeight || innerHeight;
    const ui = look.wire || look.ui.ui, hi = look.ui.hi, coast = look.terrain.coast || look.ui.hi;
    const on = (p) => p[2] && p[0] > -200 && p[1] > -200 && p[0] < W + 200 && p[1] < Hh + 200;

    if (R && opt.mode !== 'wire') used = contours(ctx, map, R, m, P, look, opt.raised, E, flat, opt.mode === 'grid');
    if (opt.raised && R) {
      // What's in view, about 130 grid lines across
      const V = inView(map, R, m, 130);
      if (V) {
        const { cs, rs } = V, nc = cs.length, nr = rs.length;
        const X = new Float32Array(nc * nr), Y = new Float32Array(nc * nr), Z = new Float32Array(nc * nr), ok = new Uint8Array(nc * nr);
        const span = Math.max(1, R.hi);
        for (let j = 0; j < nr; j++) {
          const lat = latOf(R, m, rs[j]);
          for (let i = 0; i < nc; i++) {
            const h = R.heights[rs[j] * R.w + cs[i]], k = j * nc + i;
            const p = P(lonOf(R, m, cs[i]), lat, Math.max(0, h) * E);
            X[k] = p[0]; Y[k] = p[1]; Z[k] = h; ok[k] = p[2] ? 1 : 0;
          }
        }
        // Land lines, brighter the higher they run; nothing over the sea but its coast
        const BANDS = 4, paths = [];
        for (let q = 0; q < BANDS && opt.mode === 'wire'; q++) paths.push(new Path2D());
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
        ctx.lineWidth = 1;
        for (let q = 0; q < paths.length; q++) { ctx.strokeStyle = rgba(ui, 0.10 + q * 0.09); ctx.stroke(paths[q]); }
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
        ctx.strokeStyle = rgba(coast, 0.85); ctx.lineWidth = 1.4;
        if (look.glow) { ctx.shadowColor = rgba(coast, 0.8); ctx.shadowBlur = 6; }
        ctx.stroke(cp);
        ctx.shadowBlur = 0;
      }
    }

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
      const line = (path, pts) => {
        let first = true;
        for (let j = 0; j < pts.length; j += 3) {
          const p = P(pts[j] / DEG, pts[j + 2] / DEG, z(pts[j + 1]));
          if (!p[2]) { first = true; continue; }
          if (first) path.moveTo(p[0], p[1]); else path.lineTo(p[0], p[1]);
          first = false;
        }
      };
      const lanes = new Path2D();
      for (const r of R.lanes) if (near(r.pts)) line(lanes, r.pts);
      ctx.setLineDash([3, 6]); ctx.strokeStyle = rgba(ui, 0.22); ctx.lineWidth = 1; ctx.stroke(lanes); ctx.setLineDash([]);
      const roads = new Path2D();
      for (const r of R.roads) if (near(r.pts)) line(roads, r.pts);
      ctx.strokeStyle = rgba(look.road || ui, 0.55); ctx.lineWidth = 1.2; ctx.stroke(roads);
    }

    // Labels never print over each other: the airbases' go down first, then the targets',
    // and a target of the same name close by shares its neighbour's
    ctx.font = opt.font;
    const taken = [];
    const free = (x, y, w) => !taken.some((r) => x - w / 2 < r[2] && r[0] < x + w / 2 && Math.abs(r[1] - y) < 13);
    const take = (x, y, w) => taken.push([x - w / 2, y, x + w / 2]);
    const baseAt = (m.bases || []).map((b) => {
      const lon = b.x / DEG, lat = b.z / DEG, p = P(lon, lat, z(heightAt(R, m, lon, lat)));
      const text = b.name.toUpperCase();
      if (on(p)) take(p[0], p[1] - 9, ctx.measureText(text).width + 6);
      return { p, text };
    });

    // Targets: a mark for each, named when close enough to read
    if (m.targets && m.targets.length) {
      const zoom = map.getZoom(), named = zoom >= 11.3;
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
        let y = p[1] + 15;
        for (let tries = 0; tries < 3 && !free(p[0], y, w); tries++) y += 13;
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
    return { interval: used };
  }

  window.Wire = { projector, heightAt, draw, DEG };
})();
