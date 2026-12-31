/* Makes maps/: the small maps an embedded briefing is drawn on (embed.js), for people
 * without the game's files to hand. Not the game's own art: only the lie of the land, taken
 * down to a point every 320 m and steps of 20 m, the airbases' names and
 * places, and what the units are called, with their size and radar and visual ranges. And
 * works.json: the outlines of what stands in the sea but isn't in the heights, for every map,
 * the game's own ground included. Run again when a game update adds a map or a unit:
 *
 *   node tools/make_maps.js "C:/Program Files (x86)/Steam/steamapps/common/Nuclear Option/NuclearOption_Data"
 */
'use strict';
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), TO = path.join(ROOT, 'maps'), from = process.argv[2];
const CELL = 320, STEP = 20;   // metres from point to point; metres to a step of height
if (!from || !fs.existsSync(path.join(from, 'globalgamemanagers.assets'))) { console.error('Give it the game\'s NuclearOption_Data folder.'); process.exit(1); }

// the game's files as the browser would hand them over
function file(name) {
  const full = path.join(from, name), st = fs.statSync(full);
  const part = (a, b) => ({ arrayBuffer: async () => {
    const n = Math.max(0, Math.min(b, st.size) - a), u = new Uint8Array(n), fd = fs.openSync(full, 'r');
    try { fs.readSync(fd, u, 0, n, a); } finally { fs.closeSync(fd); }
    return u.buffer;
  } });
  return { name, size: st.size, lastModified: st.mtimeMs, slice: (a, b = st.size) => part(a, b), arrayBuffer: part(0, st.size).arrayBuffer };
}

// The mean height round each point. Coasts are kept: a cell more sea than land stays sea
function smaller(R, m) {
  const w = Math.round(m.size[0] / CELL), h = Math.round(m.size[1] / CELL), out = new Int8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const c0 = Math.floor(c * R.w / w), c1 = Math.max(c0 + 1, Math.floor((c + 1) * R.w / w)), r0 = Math.floor(r * R.h / h), r1 = Math.max(r0 + 1, Math.floor((r + 1) * R.h / h));
    let land = 0, n = 0, all = 0;
    for (let y = r0; y < r1; y++) for (let x = c0; x < c1; x++) { const v = R.heights[y * R.w + x]; all++; if (v > 0) { land += v; n++; } }
    out[r * w + c] = n * 2 > all ? Math.max(1, Math.round(land / n / STEP)) : -1;
  }
  return { w, h, out };
}

// What the heights haven't got, by map and the names of its models: Inverno's round platforms
// off Borealis and the bridge that joins them; and
// two islets off Ignus the grid makes a sliver of or misses (one's the resupply point in the
// game's Breaking the Atoll). `shore`: it's natural, so its outline is at the sea's own height.
// `top`: nothing higher than that (metres) is looked at: a bridge's deck, not its pylons
const WORKS = { terrain_inland1: [{ of: /^terrain_inland1_(habitats_bases|habitatBridge)$/, top: 75 }], terrain_naval: [{ of: /^terrain_naval_island1[67]$/, top: Infinity, shore: true }] };
const FINE = 8, CLOSE = 5, LEAST = 5000;   // metres: a cell of the drawing they're traced from; how far a line may stray; (square) the smallest outline kept

// A model's points and triangles. (Unity's Mesh: its name, its parts (first byte, how many
// indices, shape, first vertex added, ...: 48 bytes each), and further on its indices, after
// their format (0: two bytes each, 1: four) and their length)
async function model(f, o) {
  const info = await f.meshInfo(o), raw = Buffer.from(await f.raw(o)), parts = [];
  if (!info.stream) return null;
  let p = (4 + raw.readInt32LE(0) + 3) & ~3;
  const n = raw.readInt32LE(p); p += 4;
  for (let i = 0; i < n; i++, p += 48) parts.push([raw.readUInt32LE(p), raw.readUInt32LE(p + 4), raw.readUInt32LE(p + 12)]);
  const all = parts.reduce((s, q) => s + q[1], 0);
  while (p + 8 < raw.length && !([0, 1].includes(raw.readInt32LE(p)) && raw.readInt32LE(p + 4) === all * (raw.readInt32LE(p) ? 4 : 2))) p += 4;
  if (p + 8 >= raw.length) throw new Error('No triangles found in ' + info.name);
  const wide = raw.readInt32LE(p) ? 4 : 2, at = p + 8, tri = [];
  for (const [first, count, base] of parts) for (let i = 0; i < count; i++) tri.push(base + (wide === 4 ? raw.readUInt32LE(at + first + i * 4) : raw.readUInt16LE(at + first + i * 2)));
  const v = new DataView(await f.source.read(info.stream.path, info.stream.offset, info.stream.size)), stride = info.stream.size / info.vcount, pts = [];
  for (let i = 0; i < info.vcount; i++) pts.push([0, 4, 8].map((k) => v.getFloat32(i * stride + k, true)));
  return { pts, tri };
}
// Their outlines from above, where they're over the sea: [height, x, z, x, z, ...], each closed
function outlines(tris) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const t of tris) for (const q of t) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
  x0 -= FINE * 2; z0 -= FINE * 2;
  const w = Math.ceil((x1 - x0) / FINE) + 3, h = Math.ceil((z1 - z0) / FINE) + 3, top = new Float32Array(w * h).fill(-1);
  for (const [a, b, c] of tris) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (!d) continue;
    const from = (k, o) => Math.ceil((Math.min(a[k], b[k], c[k]) - o) / FINE), to = (k, o) => Math.floor((Math.max(a[k], b[k], c[k]) - o) / FINE);
    for (let r = from(2, z0); r <= to(2, z0); r++) for (let q = from(0, x0); q <= to(0, x0); q++) {
      const x = x0 + q * FINE, z = z0 + r * FINE, u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      top[r * w + q] = Math.max(top[r * w + q], u * a[1] + v * b[1] + (1 - u - v) * c[1]);
    }
  }
  // round the edges of the cells that are above the sea, land always on the same hand
  const on = (q, r) => q >= 0 && r >= 0 && q < w && r < h && top[r * w + q] > 0, next = new Map();
  const add = (a, b, c, d) => { const k = a + ',' + b; if (!next.has(k)) next.set(k, []); next.get(k).push([c, d]); };
  for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) if (on(q, r)) {
    if (!on(q, r - 1)) add(q, r, q + 1, r); if (!on(q + 1, r)) add(q + 1, r, q + 1, r + 1);
    if (!on(q, r + 1)) add(q + 1, r + 1, q, r + 1); if (!on(q - 1, r)) add(q, r + 1, q, r);
  }
  const out = [];
  for (const k of [...next.keys()]) while (next.get(k).length) {
    const loop = []; let p = k.split(',').map(Number);
    for (let to; (to = next.get(p + '')) && to.length;) { loop.push(p); p = to.pop(); }
    const area = Math.abs(loop.reduce((s, a, i) => { const b = loop[(i + 1) % loop.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2 * FINE * FINE;
    if (area < LEAST) continue;
    const mid = loop.map((a, i) => { const b = loop[(i + 1) % loop.length]; return [x0 + ((a[0] + b[0]) / 2 - 0.5) * FINE, z0 + ((a[1] + b[1]) / 2 - 0.5) * FINE]; });   // (through the edges' middles: no stairs)
    const hs = loop.map(([q, r]) => Math.max(top[r * w + q], top[r * w + q - 1], top[(r - 1) * w + q], top[(r - 1) * w + q - 1])).sort((a, b) => a - b);
    const half = mid.length >> 1, line = simpler(mid.slice(0, half + 1)).slice(0, -1).concat(simpler(mid.slice(half).concat([mid[0]])).slice(0, -1));
    out.push([Math.round(hs[hs.length >> 1]), ...line.flat().map(Math.round)]);
  }
  return out;
}
// Fewer points, none further than CLOSE from the line there was (Douglas and Peucker's way)
function simpler(pts) {
  const a = pts[0], b = pts[pts.length - 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((pts[i][0] - a[0]) * dz - (pts[i][1] - a[1]) * dx) / len; if (d > far) { far = d; at = i; } }
  return far <= CLOSE ? [a, b] : simpler(pts.slice(0, at + 1)).slice(0, -1).concat(simpler(pts.slice(at)));
}
async function worksOf(w, src, m, list) {
  const f = await w.Unity.open(src, m.level), sc = await f.scene(), opened = new Map(), out = [];
  for (const { of, top, shore } of list) {
    const tris = [];
    for (const mf of sc.meshes) {
      const name = mf.file && mf.file <= f.externals.length ? f.externals[mf.file - 1] : '';
      if (!/^sharedassets\d+\.assets$/.test(name)) continue;
      if (!opened.has(name)) { const g = await w.Unity.open(src, name); opened.set(name, { g, names: await g.namesOf(g.objects.filter((o) => o.classId === 43)) }); }
      const { g, names } = opened.get(name);
      if (!of.test(names.get(mf.pathId) || '')) continue;
      const M = sc.world((sc.G.get(mf.go) || {}).t), q = await model(g, g.object(mf.pathId));
      if (!q) continue;
      const pts = q.pts.map(([x, y, z]) => [0, 4, 8].map((k) => M[k] * x + M[k + 1] * y + M[k + 2] * z + M[k + 3]));
      for (let i = 0; i + 2 < q.tri.length; i += 3) { const t = [pts[q.tri[i]], pts[q.tri[i + 1]], pts[q.tri[i + 2]]]; if (t.some((a) => a[1] > 0) && t.every((a) => a[1] <= top)) tris.push(t); }
    }
    if (!tris.length) throw new Error('Nothing named ' + of + ' on ' + m.name + ' any more');
    out.push(...outlines(tris).map((q) => (shore ? [0, ...q.slice(1)] : q)));
  }
  return out;
}

(async () => {
  const w = { console, setTimeout, clearTimeout, performance, TextDecoder, TextEncoder, URL, location: { protocol: 'file:', hostname: '' } }; w.window = w;
  vm.createContext(w);
  for (const f of ['js/unity.js', 'js/game.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
  const files = fs.readdirSync(from).filter((n) => fs.statSync(path.join(from, n)).isFile()).map(file), src = w.Unity.folderSource(files), works = {};
  await w.Game.setFolder(files);
  fs.mkdirSync(TO, { recursive: true });
  const units = {}, list = [];
  for (const [k, v] of Object.entries(w.Game.names())) if (['aircraft', 'vehicle', 'ship', 'building'].includes(v.kind)) { const s = w.Game.statsOf(v.name); units[k] = s ? [v.name, v.kind, Math.round(s.size), Math.round(s.radar), Math.round(s.visual)] : [v.name, v.kind]; }
  for (const [k, m] of Object.entries(w.Game.maps())) {
    if (/encyclopedia/i.test(m.name || '')) continue;
    const R = await w.Game.relief(m);
    if (!R) { console.warn('No ground for', m.name); continue; }
    if (R.hi > 127 * STEP) throw new Error(m.name + ' is ' + Math.round(R.hi) + ' m high: too high for a byte in steps of ' + STEP + ' m');
    const s = smaller(R, m), row = new Int8Array(s.out.length);
    for (let i = 0; i < row.length; i++) row[i] = s.out[i] - (i % s.w ? s.out[i - 1] : 0);   // (each as the change from the one before: it squeezes smaller)
    const out = { key: m.key, name: m.name, size: m.size, w: s.w, h: s.h, step: STEP, bases: (m.bases || []).map((b) => [b.name, Math.round(b.x), Math.round(b.z)]), heights: zlib.deflateRawSync(Buffer.from(row.buffer), { level: 9 }).toString('base64') };
    fs.writeFileSync(path.join(TO, k + '.json'), JSON.stringify(out) + '\n'); list.push(k);
    if (WORKS[k]) works[k] = await worksOf(w, src, m, WORKS[k]);
    console.log(k, m.name, m.size, s.w + 'x' + s.h, 'highest', Math.round(R.hi), 'm;', out.bases.length, 'bases;', JSON.stringify(out).length, 'bytes');
  }
  fs.writeFileSync(path.join(TO, 'works.json'), JSON.stringify(works) + '\n');
  for (const [k, v] of Object.entries(works)) console.log(k, 'stands in the sea:', v.map((q) => (q.length - 1) / 2 + ' points at ' + q[0] + ' m').join(', '));
  fs.writeFileSync(path.join(TO, 'index.json'), JSON.stringify({ maps: list, units }) + '\n');
  console.log(Object.keys(units).length, 'units;', fs.statSync(path.join(TO, 'index.json')).size, 'bytes');
})().catch((e) => { console.error(e); process.exit(1); });
