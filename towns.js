/* Towns and water, found on a map: the game has no list of either.
 *
 * A town is where the roads are thick: they're added up in squares of 500 m, and squares side
 * by side with enough of them are one town, as big as its roads are long. (On Heartland that
 * finds Port Maris, Agrapol and Nexus Point, largest first, where the wiki has them.) Water
 * is ground at or under sea level; its name goes at the place furthest from any shore.
 * Found once for each map, in a few milliseconds.
 *
 * window.Towns = { of(R, m) } gives { towns: [{ x, z, km (of road), size: 'city' | 'town' | 'village', name }], water: { x, z, km2 } | null }
 * in metres from the map's middle (x east, z north). R: its heights and roads (Game.relief), m: the map
 */
(function () {
  'use strict';
  const CELL = 500, THICK = 2, NEAR = 4500, SMALLEST = 2;   // km of road in and round a square for it to be in a town; pieces this near (m) are one place; km of road
  // Those with a name, from the game's wiki, and about where they are; for the rest, ''
  const KNOWN = {
    terrain1: [['Port Maris', 8700, 8300], ['Agrapol', 900, -15300], ['Nexus Point', -9400, -6000]],
    terrain_naval: [['Feldspar', -4200, 2000]],
  };

  function towns(R, m) {
    const X = m.size[0] / 2, Y = m.size[1] / 2, W = Math.ceil(m.size[0] / CELL), H = Math.ceil(m.size[1] / CELL), km = new Float32Array(W * H), thick = new Float32Array(W * H);
    for (const { pts } of R.roads || []) {
      for (let j = 0; j + 5 < pts.length; j += 3) {
        const dx = pts[j + 3] - pts[j], dz = pts[j + 5] - pts[j + 2], long = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(long / 100));
        for (let k = 0; k < n; k++) {
          const f = (k + 0.5) / n, c = Math.floor((pts[j] + dx * f + X) / CELL), r = Math.floor((pts[j + 2] + dz * f + Y) / CELL);
          if (c >= 0 && r >= 0 && c < W && r < H) km[r * W + c] += long / n / 1000;
        }
      }
    }
    for (let r = 1; r < H - 1; r++) for (let c = 1; c < W - 1; c++) { let q = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) q += km[(r + i) * W + c + j]; thick[r * W + c] = q / 2.25; }
    const seen = new Uint8Array(W * H), all = [];
    for (let i = 0; i < W * H; i++) {
      if (seen[i] || thick[i] < THICK) continue;
      const todo = [i], t = { x: 0, z: 0, km: 0 }; let w = 0; seen[i] = 1;
      while (todo.length) {
        const k = todo.pop(), c = k % W, r = (k - c) / W;
        t.km += km[k]; t.x += (c + 0.5) * thick[k]; t.z += (r + 0.5) * thick[k]; w += thick[k];
        for (const q of [k - 1, k + 1, k - W, k + W]) if (q >= 0 && q < W * H && !seen[q] && thick[q] >= THICK) { seen[q] = 1; todo.push(q); }
      }
      t.x = t.x / w * CELL - X; t.z = t.z / w * CELL - Y; all.push(t);
    }
    all.sort((a, b) => b.km - a.km);
    const out = [];
    for (const t of all) { const by = out.find((o) => Math.hypot(o.x - t.x, o.z - t.z) < NEAR); if (by) by.km += t.km; else out.push(t); }
    const known = KNOWN[String(m.key || '').toLowerCase()] || [];
    return out.filter((t) => t.km >= SMALLEST).sort((a, b) => b.km - a.km).map((t) => {
      const k = known.find(([, x, z]) => Math.hypot(x - t.x, z - t.z) < 4000);
      return Object.assign(t, { size: t.km >= 12 ? 'city' : t.km >= 5 ? 'town' : 'village', name: k ? k[0] : '' });
    });
  }

  function water(R, m) {
    const step = Math.max(1, Math.round(Math.max(R.w, R.h) / 256)), W = Math.floor(R.w / step), H = Math.floor(R.h / step), wet = new Uint8Array(W * H), one = m.size[0] / W * m.size[1] / H / 1e6;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) wet[r * W + c] = R.heights[Math.min(R.h - 1, r * step + (step >> 1)) * R.w + Math.min(R.w - 1, c * step + (step >> 1))] <= 0 ? 1 : 0;
    let best = null;
    for (let i = 0; i < W * H; i++) {
      if (wet[i] !== 1) continue;
      const l = [i]; wet[i] = 2;
      for (let n = 0; n < l.length; n++) { const k = l[n], c = k % W; for (const q of [c ? k - 1 : -1, c < W - 1 ? k + 1 : -1, k - W, k + W]) if (q >= 0 && q < W * H && wet[q] === 1) { wet[q] = 2; l.push(q); } }
      if (!best || l.length > best.length) best = l;
    }
    if (!best || best.length < 20) return null;
    // how far each is from the shore (or the map's edge), there and back over the grid
    const far = new Float32Array(W * H); for (const k of best) far[k] = 1e6;
    const look = (k, c, r, i, j, d) => { const x = c + i, y = r + j; far[k] = Math.min(far[k], (x < 0 || y < 0 || x >= W || y >= H ? 0 : far[y * W + x]) + d); };
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const k = r * W + c; if (far[k]) { look(k, c, r, -1, 0, 1); look(k, c, r, 0, -1, 1); look(k, c, r, -1, -1, 1.4); look(k, c, r, 1, -1, 1.4); } }
    for (let r = H - 1; r >= 0; r--) for (let c = W - 1; c >= 0; c--) { const k = r * W + c; if (far[k]) { look(k, c, r, 1, 0, 1); look(k, c, r, 0, 1, 1); look(k, c, r, 1, 1, 1.4); look(k, c, r, -1, 1, 1.4); } }
    let at = best[0]; for (const k of best) if (far[k] > far[at]) at = k;
    const c = at % W, r = (at - c) / W;   // (the heights begin at the north-west corner)
    return { x: ((c + 0.5) / W - 0.5) * m.size[0], z: (0.5 - (r + 0.5) / H) * m.size[1], km2: Math.round(best.length * one) };
  }

  const kept = new WeakMap();
  function of(R, m) {
    if (!R || !m || !m.size) return { towns: [], water: null };
    if (!kept.has(R)) kept.set(R, { towns: towns(R, m), water: R.heights ? water(R, m) : null });
    return kept.get(R);
  }
  window.Towns = { of };
})();
