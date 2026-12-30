/* Makes sight-table.js: what each unit can see and how easily it's seen, for MY SIDE'S VIEW
 * (sight.js). Read from the game's own unit definitions and the radars and eyes on their
 * prefabs. Run again when a game update adds or changes a unit:
 *
 *   node tools/make_sight.js "C:/Program Files (x86)/Steam/steamapps/common/Nuclear Option/NuclearOption_Data"
 */
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), from = process.argv[2];
if (!from || !fs.existsSync(path.join(from, 'resources.assets'))) { console.error('Give it the game\'s NuclearOption_Data folder.'); process.exit(1); }

const w = { console, TextDecoder }; w.window = w; vm.createContext(w);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/unity.js'), 'utf8'), w);
const source = {
  size: async (n) => fs.statSync(path.join(from, n)).size,
  read: async (n, off, len) => {
    const u = new Uint8Array(len), fd = fs.openSync(path.join(from, n), 'r');
    try { fs.readSync(fd, u, 0, len, off); } finally { fs.closeSync(fd); }
    return u.buffer;
  },
};
const round = (x) => +x.toPrecision(5);

(async () => {
  const res = await w.Unity.open(source, 'resources.assets'), files = new Map();
  const scriptsOf = async (f) => { if (!files.has(f)) files.set(f, await (await w.Unity.open(source, f)).scripts()); return files.get(f); };
  const mine = await res.scripts(), names = new Map();   // "file|pathId" -> class
  const classOf = async (s) => {
    const k = s.file + '|' + s.pathId;
    if (!names.has(k)) names.set(k, (s.file ? await scriptsOf(res.externals[s.file - 1].split('/').pop()) : mine).get(s.pathId) || '');
    return names.get(k);
  };
  const reader = (b) => { const r = new w.Unity.Reader(b.data.slice().buffer); r.ref = () => { r.i32(); return Number(r.i64()); }; r.flag = () => { const x = r.bool(); r.align(); return x; }; return r; };
  const defs = [], eyes = [], locators = [], goOf = new Map();
  for (const b of await res.behaviours()) {
    goOf.set(Number(b.object.pathId), b.go);
    const c = await classOf(b.script);
    if (/^(Unit|Aircraft|Building|Missile|Ship|Vehicle)Definition$/.test(c)) {
      const r = reader(b), d = { asset: b.name, type: c };
      r.skip(9 * 4 + 8);   // what it is and what it's for; its place in a group
      d.key = r.str(); r.str(); r.str(); d.name = r.str().trim(); r.str(); r.str(); r.str();
      d.seen = r.f32(); r.f32(); d.size = r.f32(); r.ref(); r.ref(); r.ref(); r.flag(); r.flag();
      r.skip(5 * 4); const l = r.f32(), wide = r.f32(); d.high = r.f32(); d.r = Math.max(l, wide, d.high) / 2;
      r.skip(6 * 4); r.flag(); d.go = r.ref();
      defs.push(d);
    } else if (c === 'Radar' || c === 'TargetDetector') {
      const r = reader(b), e = { unit: r.ref() };
      r.ref(); r.ref(); e.every = r.f32(); r.f32(); e.far = r.f32(); e.zoom = r.f32(); e.max = r.f32();
      const n = r.i32(); if (n < 0 || n > 20) throw new Error('A ' + c + ' laid out some other way'); r.skip(n * 24); r.flag(); r.flag(); r.skip(r.i32() * 12);
      if (c === 'Radar') { r.f32(); e.cone = r.f32(); r.f32(); e.radar = [r.f32(), r.f32(), r.f32(), r.f32(), r.f32()]; }   // range, most and least signal, clutter, doppler
      if (r.p !== r.b.length) throw new Error('A ' + c + ' laid out some other way');
      eyes.push(e);
    } else if (c === 'RadarLocator') { const r = reader(b); locators.push({ unit: r.ref(), n: r.i32(), r }); }
  }
  const out = {};
  for (const d of defs) {
    const on = eyes.filter((e) => e.unit && goOf.get(e.unit) === d.go), look = [], loc = locators.find((x) => goOf.get(x.unit) === d.go);
    for (const e of on) {
      const row = [e.far && e.zoom ? [round(e.far), round(e.zoom), Math.min(99999, round(e.max))] : 0, e.radar && e.radar[0] ? e.radar.map(round).concat(round(e.cone)) : 0];
      if ((row[0] || row[1]) && !look.some((x) => JSON.stringify(x) === JSON.stringify(row))) look.push(row);
    }
    const u = [round(d.size), round(d.seen), round(d.high), round(d.r), look];
    if (loc) { loc.r.skip(loc.n * 12); u.push(loc.r.flag() ? 1 : 2); }   // 1: only finds radars on the ground and at sea
    for (const k of [d.key, d.asset]) if (k) out[k.toLowerCase()] = u;
  }
  const lines = Object.entries(out).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, u]) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(u));
  fs.writeFileSync(path.join(ROOT, 'js/sight-table.js'), '/* Made by tools/make_sight.js from the game\'s own files: not by hand.\n' +
    ' * unit: [radar size, how far off it can be seen (m), height, half its longest side,\n' +
    ' *        [[eyes [range, magnification, the fastest thing they can follow], radar [range, most signal, least, clutter, doppler, cone]], ...],\n' +
    ' *        and, if it can tell where a radar on it is: 1 one on the ground or at sea, 2 any] */\n' +
    'window.SIGHT_TABLE = {\n' + lines.join(',\n') + '\n};\n');
  console.log(defs.length, 'units,', eyes.length, 'sets of eyes and radars,', Object.values(out).filter((u) => u[4].length).length, 'rows that see');
})().catch((e) => { console.error(e); process.exit(1); });
