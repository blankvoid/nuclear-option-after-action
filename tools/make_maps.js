/* Makes maps/: the small maps an embedded briefing is drawn on (embed.js), for people
 * without the game's files to hand. Not the game's own art: only the lie of the land, taken
 * down to a point every 320 m and steps of 20 m, the airbases' names and
 * places, and what the units are called, with their size and radar and visual ranges. Run again when a game update adds a map or a unit:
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

(async () => {
  const w = { console, setTimeout, clearTimeout, performance, TextDecoder, TextEncoder, URL, location: { protocol: 'file:', hostname: '' } }; w.window = w;
  vm.createContext(w);
  for (const f of ['js/unity.js', 'js/game.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
  await w.Game.setFolder(fs.readdirSync(from).filter((n) => fs.statSync(path.join(from, n)).isFile()).map(file));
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
    console.log(k, m.name, m.size, s.w + 'x' + s.h, 'highest', Math.round(R.hi), 'm;', out.bases.length, 'bases;', JSON.stringify(out).length, 'bytes');
  }
  fs.writeFileSync(path.join(TO, 'index.json'), JSON.stringify({ maps: list, units }) + '\n');
  console.log(Object.keys(units).length, 'units;', fs.statSync(path.join(TO, 'index.json')).size, 'bytes');
})().catch((e) => { console.error(e); process.exit(1); });
