/* The objectives list in the briefing panel (tools.js). Run: node --test tests/objectives.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'tools.js'), 'utf8');
const bySide = new Function(src.slice(src.indexOf('  function bySide('), src.indexOf('  const sideTitle =')) + '\nreturn bySide;')();
const list = [{ faction: 'Primeva', n: 1 }, { n: 2 }, { faction: 'Boscali', n: 3 }, { faction: 'Primeva', n: 4 }];
const got = (first, l = list) => bySide(l, first).map((g) => [g.faction, g.items.map((o) => o.n)]);

test('objectives are listed by side, each in its own order, and what is for both comes last', () => {
  assert.deepStrictEqual(got(null), [['Boscali', [3]], ['Primeva', [1, 4]], ['', [2]]]);
});
test('the side the briefing is for comes first', () => {
  assert.deepStrictEqual(got('Primeva').map((g) => g[0]), ['Primeva', 'Boscali', '']);
});
test('one side alone is one list, and none is none', () => {
  assert.equal(got('Boscali', [{ faction: 'Boscali', n: 1 }, { faction: 'Boscali', n: 2 }]).length, 1);
  assert.deepStrictEqual(got(null, []), []);
});

const numbered = new Function(src.slice(src.indexOf('  function numbered('), src.indexOf('  function numberOf(')) + '\nreturn numbered;')();
test("each side's numbers run from 1 in the order they come up, the hidden ones last", () => {
  const o = [{ id: 'a', faction: 'Primeva', up: 2 }, { id: 'b', faction: 'Boscali', up: -1 }, { id: 'c', faction: 'Primeva', up: 0 }, { id: 'd', faction: 'Primeva', up: 0, hidden: true }, { id: 'e', faction: 'Boscali', up: -1 }, { id: 'f', up: 1 }];
  const n = numbered(o, (x) => x.up);
  assert.deepStrictEqual(o.map((x) => x.id + n.get(x)), ['a2', 'b1', 'c1', 'd3', 'e2', 'f1']);
});

const pick = new Function(src.slice(src.indexOf('  function picking('), src.indexOf('  function light(')) + '\nreturn (had, id, more) => [...picking(new Set(had), id, more)];')();
test('a click picks an objective alone, and again lets it go; with Shift it is added or taken away', () => {
  assert.deepStrictEqual(pick([], 'a'), ['a']); assert.deepStrictEqual(pick(['a'], 'a'), []); assert.deepStrictEqual(pick(['a', 'b'], 'a'), ['a']); assert.deepStrictEqual(pick(['a'], 'b'), ['b']);
  assert.deepStrictEqual(pick(['a'], 'b', true), ['a', 'b']); assert.deepStrictEqual(pick(['a', 'b'], 'a', true), ['b']);
});
const offLine = new Function(src.slice(src.indexOf('  function offLine('), src.indexOf('  // ---------- the briefing panel (B)')) + '\nreturn offLine;')();
test('how far a click is from a route, its ends and any stretch out of sight included', () => {
  const s = [[0, 0, true], [100, 0, true], [100, 100, false], [200, 100, true]];
  assert.equal(offLine(s, 50, 7), 7); assert.equal(offLine(s, -3, 4), 5); assert.equal(offLine(s.slice(1), 100, 50), Infinity);
});

const sideways = new Function(src.slice(src.indexOf('  function sideways('), src.indexOf('  function drawWay(')) + '\nreturn sideways;')();
test('routes picked together are set apart across the way they run', () => {
  const [x, y] = sideways([[[0, 0], [0, 10]], [[0, 10], [0, 0]]]); assert.ok(Math.abs(x) > 0.7);
  const [u, v] = sideways([[[0, 0], [10, 0]]]); assert.ok(Math.abs(v) > 0.7);
});

const cut = src.slice(src.indexOf('  const signpost = '), src.indexOf("  // In a plan made of a mission's phases"));
const { signpost, bearings } = new Function(cut + '\nreturn { signpost, bearings };')();
test('a waypoint with no size is a signpost; one with a size, or on a route, is somewhere to reach', () => {
  const o = (r, more) => Object.assign({ type: 'ReachWaypoints', spots: [{ lon: 0, lat: 0, r }] }, more);
  assert.ok(signpost(o(0))); assert.ok(!signpost(o(500))); assert.ok(!signpost(o(0, { way: {} }))); assert.ok(!signpost(o(0, { type: 'DestroyUnits' }))); assert.ok(!signpost(o(0, { spots: [] })));
});
test('bearings are known by their names, if the base is there and they do lie that way from it', () => {
  const bases = [{ name: 'Southgate', lon: 5, lat: 5 }, { name: 'Northgate International Airport', lon: 1, lat: 1 }];
  const at = (brg, says = 'Site 01 | Northgate outbound ' + brg + '°') => ({ says, lon: 1 + Math.sin(brg * Math.PI / 180), lat: 1 + Math.cos(brg * Math.PI / 180) });
  const got = bearings({ spots: [at(231), at(4, 'Well 2: Northgate 4°'), at(359)] }, bases);
  assert.equal(got.name, bases[1].name); assert.deepStrictEqual(got.to.map((b) => b.name + ' ' + b.brg), ['Site 01 231°', 'Well 2 004°', 'Site 01 359°']);
  assert.equal(bearings({ spots: [at(231), at(100, 'Site 02 | Northgate outbound 140°')] }, bases), null);
  assert.equal(bearings({ spots: [at(231)] }, bases.slice(0, 1)), null); assert.equal(bearings({ spots: [at(90, 'Defend K92')] }, bases), null);
});

const stand = new Function(src.slice(src.indexOf('  function standOut('), src.indexOf('  function light(')) + '\nreturn standOut;')();
test("a step's own highlight stands out, till others are picked by hand; presenting, it's always the step's", () => {
  const list = [{ ids: ['a', 'a2'] }, { ids: ['b'] }, { n: '?' }], got = (...a) => stand(list, ...a).map((o) => o.ids[0]);
  assert.deepStrictEqual(got(['a2'], new Set(), false), ['a']); assert.deepStrictEqual(got(['a'], new Set(['b']), false), ['b']);
  assert.deepStrictEqual(got(['a'], new Set(['b']), true), ['a']); assert.deepStrictEqual(got([], new Set(['b']), true), []);
});

test("the camera is told where a step's highlighted objectives are, and nothing of the hidden ones or the other side's", () => {
  const list = [{ ids: ['a'], spots: [{ lon: 1, lat: 2, r: 111319.49 }] }, { ids: ['b'], hidden: true, spots: [{ lon: 9, lat: 9 }] }, { ids: ['c'], enemy: true, spots: [{ lon: 8, lat: 8 }] },
    { ids: ['d'], spots: [{ lon: 3, lat: 3, o: 'gone by now' }], from: { lon: 0, lat: 0 } }, { ids: ['e', 'f'], spots: [{ lon: 5, lat: 5, ids: ['e'] }, { lon: 6, lat: 6, ids: ['f'] }] }];
  const make = (hidden) => new Function('objectives', 'enemyOf', 'show', 'ACMI', 'DEG', src.slice(src.indexOf('  function placesOf('), src.indexOf('  function light(')) + '\nconst secret = (ob) => (ob.hidden || enemyOf(ob)) && !show.hidden;\nreturn placesOf;')(list, (o) => !!o.enemy, { hidden }, { stateAt: (o, t) => (t < 60 ? { lon: 4, lat: 4 } : null) }, 111319.49);
  const at = make(false);
  assert.deepStrictEqual(at(['a'], null, 0), [[[0, 2], [2, 2], [1, 1], [1, 3]]]);
  assert.deepStrictEqual(at(['b', 'c'], null, 0), []); assert.deepStrictEqual(make(true)(['b'], null, 0), [[[9, 9]]]);
  assert.deepStrictEqual(at(['d'], null, 0), [[[4, 4], [0, 0]]]); assert.deepStrictEqual(at(['d'], null, 60), [[[3, 3], [0, 0]]]);
  assert.deepStrictEqual(at(['e'], ['x'], 0), [[[5, 5]]]); assert.deepStrictEqual(at(['e'], null, 0), [[[5, 5], [6, 6]]]);
});
