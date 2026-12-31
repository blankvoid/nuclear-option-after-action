/* The quick ways of doing things give what the plain ways would: numbers read where they
 * stand in a recording, places worked out once and kept, and the cloud thinned only where
 * there is any. Run: node --test tests/speed.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const world = (files, more = {}) => { const w = Object.assign({ TextDecoder, setTimeout, console, innerWidth: 1000, innerHeight: 800 }, more); w.window = w; vm.createContext(w); for (const f of files) vm.runInContext(read(f), w); return w; };
const HEAD = 'FileType=text/acmi/tacview\nFileVersion=2.2\n0,ReferenceTime=2026-01-01T00:00:00Z,ReferenceLongitude=0,ReferenceLatitude=0\n';

test('numbers read out of a line are the ones + would give', () => {
  const { ACMI } = world(['js/acmi.js']);
  const odd = ['0', '-0', '-0.0', '1', '-1', '0.1', '-0.1', '.5', '-.5', '5.', '007.250', '3.0000001', '123456789012345', '0.12345678901234', '1234567.8901234',
    '12345678901234567890', '0.1234567890123456789', '1e3', '-2.5E-3', '+4', ' 7 ', '179.9999999', '0.3', '2.675'];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 4000; i++) odd.push(((rnd() - 0.5) * 10 ** Math.floor(rnd() * 7)).toFixed(Math.floor(rnd() * 10)));
  const rec = ACMI.parse(HEAD + odd.map((x, i) => '#' + (i + 1) + '\na1,T=' + x + '|1|2,Type=Air+FixedWing\n').join(''));
  const o = rec.objects[0]; assert.equal(o.slon.length, odd.length);
  odd.forEach((x, i) => assert.ok(Object.is(o.slon[i], 0 + +x), x + ' came out as ' + o.slon[i]));
});

test('every length of T, empty fields, and lines with something escaped', () => {
  const { ACMI } = world(['js/acmi.js']);
  const at = (...lines) => { const o = ACMI.parse(HEAD + lines.map((l, i) => '#' + i + '\n' + l + '\n').join('')).objects[0], n = o.st.length - 1; return { o, n, v: [o.slon[n], o.slat[n], o.salt[n], o.sroll[n], o.spitch[n], o.shdg[n]] }; };
  const same = (got, want) => assert.deepEqual(Array.from(got.v), want);
  same(at('a1,T=1|2|3|4|5|6|7|8|9'), [1, 2, 3, 4, 5, 9]);
  same(at('a1,T=1|2|3|4|5|6'), [1, 2, 3, 4, 5, 6]);
  same(at('a1,T=1|2|3|4|5|6|7|8|9', 'a1,T=||30||||||'), [1, 2, 30, 4, 5, 9]);
  same(at('a1,T=1|2|3|4|5|6|7|8|9', 'a1,T=1.5||'), [1.5, 2, 3, 4, 5, 9]);
  same(at('a1,T=1|2|3|4|5|6', 'a1,T='), [1, 2, 3, 4, 5, 6]);
  const said = at('a1,T=1|2|3|0|0|90,Name=One\\, Two,Type=Air+FixedWing'); same(said, [1, 2, 3, 0, 0, 90]); assert.equal(said.o.name, 'One, Two');
  const plain = at('a1,Name=a=b,,junk,T=1|2|3,Color=Blue,', 'a1,Color=Red,T=2|2|3'); assert.equal(plain.o.name, 'a=b'); assert.equal(plain.o.turns.length, 2);
});

test('a place kept as across and down goes where the place itself does', () => {
  const { Wire } = world(['js/wire.js']);
  const M = Array.from({ length: 16 }, (_, i) => (i % 5 === 0 ? 1.1 : 0.0003 * (i + 1))), P = Wire.projector({ transform: { _pixelMatrix3D: M, worldSize: 40000 } });
  for (const [lon, lat, z] of [[0, 0, 0], [0.31, -0.22, 900], [-0.4, 0.4, 12000]]) assert.deepEqual(Array.from(P.at(Wire.across(lon), Wire.down(lat), z)), Array.from(P(lon, lat, z)));
});

test('rings are laid out once, and again when the ground under them changes', () => {
  const src = read('js/tools.js'), cut = (a, b) => { const i = src.indexOf('\n  ' + a), j = src.indexOf('\n  ' + b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  let asked = 0, high = 100; const pts = [], pen = { getLineDash: () => [], beginPath() { pts.length = 0; }, moveTo: (x, y) => pts.push([x, y]), lineTo: (x, y) => pts.push([x, y]) };
  const w = world(['js/wire.js'], { DEG: 111319.49 });
  vm.runInContext(cut('function metres(', 'function bearingOf(') + cut('function pen(', 'function label(') + '\nwindow.ring = ring;', w);
  const P = Object.assign(() => {}, { at: (u, v, z) => [u * 1000, v * 1000 - z, true] }), env = (ground) => ({ ctx: pen, P, E: 2, raised: true, ground, gh: () => { asked++; return high; } }), A = {}, B = {};
  w.ring(env(A), 0.1, 0.1, 5000); const first = JSON.stringify(pts), n = asked; assert.ok(n > 90);
  w.ring(env(A), 0.1, 0.1, 5000); assert.equal(asked, n, 'kept'); assert.equal(JSON.stringify(pts), first);
  w.ring(env(A), 0.2, 0.1, 5000); assert.ok(asked > n, 'another place is another ring');
  high = 300; w.ring(env(B), 0.1, 0.1, 5000); assert.notEqual(JSON.stringify(pts), first, 'new ground');
  for (let i = 0; i < 900; i++) w.ring(env(B), i / 1000, 0, 200);   // (a ship under way never fills the memory)
  assert.ok(vm.runInContext('rings.size', w) <= 301);
});
