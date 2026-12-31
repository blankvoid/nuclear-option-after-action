/* What a side could see (sight.js), a rule at a time, on small recordings made up for it, and that
 * nothing on the screen gives away what it couldn't. Run: node --test tests/sight.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const w = { console, TextDecoder, performance }; w.window = w; vm.createContext(w);
for (const f of ['js/acmi.js', 'js/sight-table.js', 'js/sight.js']) vm.runInContext(read(f), w);
const DEG = 111319.49, HEAD = 'FileType=text/acmi/tacview\nFileVersion=2.2\n0,ReferenceTime=2026-01-01T00:00:00Z\n';
const TYPE = { air: 'Air+FixedWing', ground: 'Ground+Vehicle', building: 'Ground+Static+Building', missile: 'Weapon+Missile' };
// units: { id, name, kind, side, at: [[t, x, y, alt, hdg], ...] in metres, more: { t: 'Prop=..' } }
function rec(units, end = 60) {
  const by = new Map(), put = (t, s) => { if (!by.has(t)) by.set(t, []); by.get(t).push(s); };
  for (const u of units) u.at.forEach(([t, x, y, alt = 0, hdg = 0], i) => put(t, u.id + ',T=' + [x / DEG, y / DEG, alt, 0, 0, hdg].join('|') + (i ? '' : ',Name=' + u.name + ',Type=' + TYPE[u.kind] + ',Color=' + u.side) + (u.more && u.more[t] ? ',' + u.more[t] : '')));
  put(end, '');
  const r = w.ACMI.parse(HEAD + [...by].sort((a, b) => a[0] - b[0]).map(([t, l]) => '#' + t + '\n' + l.filter(Boolean).join('\n')).join('\n') + '\n');
  r.end = Math.max(r.end, end); for (const o of r.objects) if (o.removedAt === null) o.t1 = r.end;
  return r;
}
const side = (r, id) => r.byId.get(id).side;
const sight = (r, ground) => { const S = w.Sight.make(r, side(r, 'a1'), ground || null); while (S.left() > 0) S.work(r.start, 50); return S; };
const still = (x, y, alt = 0, hdg = 0) => [[0, x, y, alt, hdg]];
const sees = (a, b, ground, t = 10) => { const r = rec([a, b]); return sight(r, ground).of(r.byId.get(b.id), t) === null; };
const jet = (o) => Object.assign({ id: 'a1', name: 'Multirole1', kind: 'air', side: 'Blue', at: still(0, 0, 5000, 90) }, o), foe = (o) => Object.assign({ id: 'b1', name: 'COIN', kind: 'air', side: 'Red', at: still(30000, 0, 5000) }, o);

test('radar finds aircraft in its cone, sooner the bigger they are on it, and never what is on the ground', () => {
  assert.ok(sees(jet(), foe()));
  assert.ok(!sees(jet({ at: still(0, 0, 5000, 270) }), foe()), 'behind it');
  assert.ok(!sees(jet(), foe({ name: 'SmallFighter1' })), 'a stealthy one at 30 km');
  assert.ok(sees(jet(), foe({ name: 'SmallFighter1', at: still(12000, 0, 5000) })), 'and at 12');
  assert.ok(!sees(jet(), foe({ name: 'MBT', kind: 'ground', at: still(20000, 0) })), 'a tank at 20 km');
  assert.ok(!sees(jet({ more: { 0: 'RadarMode=0' } }), foe()), 'with its radar off');
});
test('eyes find what is near enough to be seen, all round', () => {
  assert.ok(sees(jet({ name: 'COIN', at: still(0, 0, 500) }), foe({ name: 'MBT', kind: 'ground', at: still(-5000, 0) })));
  assert.ok(!sees(jet({ name: 'COIN', at: still(0, 0, 500) }), foe({ name: 'MBT', kind: 'ground', at: still(-14000, 0) })));
});
test('a hill in the way hides it, from radar and eyes', () => {
  const n = 256, ground = (h) => ({ w: n, h: n, size: [81920, 81920], heights: Float32Array.from({ length: n * n }, (_, i) => (Math.abs(i % n - 144) < 4 ? h : 0)) });   // a ridge along x = 5 km
  const low = jet({ at: still(0, 0, 300, 90) }), far = foe({ at: still(12000, 0, 300) });
  assert.ok(sees(low, far, ground(0))); assert.ok(!sees(low, far, ground(1500)));
  assert.ok(sees(jet({ at: still(0, 0, 5000, 90) }), foe({ at: still(12000, 0, 5000) }), ground(1500)), 'over the top of it');
});
test('one lost is known for four seconds more, then only where it was; a building stays known', () => {
  const r = rec([jet({ name: 'COIN', at: [[0, 0, 0, 500], [20, 0, 0, 500], [22, 0, 60000, 500], [60, 0, 60000, 500]] }),
    foe({ name: 'MBT', kind: 'ground', at: [[0, 3000, 0], [60, 3000, 600]] }), { id: 'b2', name: 'factory_large', kind: 'building', side: 'Red', at: still(2000, 0) }]);
  const S = sight(r), tank = r.byId.get('b1');
  assert.equal(S.of(tank, 10), null);
  const q = S.of(tank, 50); assert.ok(q && q.at >= 20 && q.at <= 27, JSON.stringify(q));
  assert.equal(S.of(tank, q.at - 0.1), null, 'the same moment, gone back to');
  assert.equal(S.of(r.byId.get('b2'), 50), null);
});
test('a missile after one of yours is noticed near it, and a lock is proof enough', () => {
  const shot = { id: 'b2', name: 'AShM1', kind: 'missile', side: 'Red', at: still(-4000, 0, 5000), more: { 0: 'LockedTarget=a1' } };
  assert.ok(sees(jet(), shot)); assert.ok(!sees(jet(), Object.assign({}, shot, { more: null })));
  assert.ok(sees(jet({ more: { 0: 'LockedTarget=b1,LockedTargetMode=1' } }), foe({ name: 'MBT', kind: 'ground', at: still(40000, 0) }), null, 1));
});
test('worked out from the middle, or as a live one grows, it comes to the same', () => {
  const units = [jet({ at: [[0, 0, 0, 3000, 90], [60, 40000, 0, 3000, 90]] }), foe({ name: 'SmallFighter1', at: [[0, 45000, 0, 3000], [60, 10000, 9000, 3000]] })], r = rec(units), o = r.byId.get('b1');
  const say = (S) => { const l = []; for (let t = 0; t <= 60; t += 0.5) l.push(S.of(o, t)); return JSON.stringify(l); }, want = say(sight(r));
  assert.ok(/null,null/.test(want) && /"at":null/.test(want));
  const M = w.Sight.make(r, side(r, 'a1'), null); M.work(31, 0); assert.ok(M.ready(31) && !M.ready(5)); while (M.left() > 0) M.work(31, 1); assert.equal(say(M), want);
  r.end = 20; r.live = true; const G = w.Sight.make(r, side(r, 'a1'), null); while (G.left() > 0) G.work(20, 5);
  r.end = 60; G.grow(); while (G.left() > 0) G.work(60, 5); assert.equal(say(G), want);
});
test('what one unit finds, and what finds it', () => {
  const r = rec([jet({ at: still(0, 0, 4000, 90) }), foe({ name: 'MBT', kind: 'ground', at: still(4000, 0) })]), S = sight(r), f = S.from(r.byId.get('a1'), 5, r.objects);
  assert.deepEqual(Array.from(f.sees, (x) => [x.o.id, x.how]), [['b1', 1]]);   // by eye: radar doesn't find what's on the ground
  assert.deepEqual(Array.from(f.by, (x) => x.o.id), []);   // (its eyes reach 5 km, and that's 5.7)
});
test('every unit the maps know that moves or sees is in the table', () => {
  for (const [k, u] of Object.entries(JSON.parse(read('maps/index.json')).units)) if (u[1] !== 'building') assert.ok(w.Sight.row(k), k);
});
test('kills are only listed through the check for what your side saw', () => {
  const app = read('js/app.js'), bare = app.split('\n').filter((l) => /rec\.kills\.(filter|find|forEach|map|slice)|of rec\.kills\b/.test(l) && !/sawKill|killsOf/.test(l)).map((l) => l.trim().slice(0, 60));
  const tally = app.slice(app.indexOf('  function result(rec) {'), app.indexOf('return { title:', app.indexOf('  function result(rec) {')));
  assert.ok(/if \(sawLost\(o\)\)/.test(tally) && /known\(o, /.test(tally), 'the ending counts only what your side would know');
  // where a weapon's own hit is looked up, and what's worked out from all of them (your own score, for the list of recordings, among them)
  assert.ok(bare.length <= 6, bare.join('\n'));
});
test('a radar\'s cover stops at a hill, and at the horizon', () => {
  // flat, with a ridge 1000 m high 9 to 11 km east; 300 m to a point
  const n = 400, g = { w: n, h: n, size: [n * 300, n * 300], heights: new Float32Array(n * n) };
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const x = (c + 0.5) * 300 - n * 150; if (x > 9000 && x < 11000) g.heights[r * n + c] = 1000; }
  const E = Math.PI / 2, one = (z, a, km, gr = g) => w.Sight.sweep(gr, 0, 0, z, [a], 160, 300, 100)[Math.floor(km * 1000 / 300)];
  assert.deepEqual([one(300, E, 5), one(300, E, 9.5), one(300, E, 15), one(300, E, 40)], [1, 1, 0, 0], 'behind the ridge');
  assert.equal(one(300, -E, 15), 1, 'nothing in the way to the west');
  assert.equal(one(6000, E, 40), 1, 'from high up, over it');
  assert.equal(one(6000, E, 12), 0, 'but not close in behind it');
  assert.deepEqual([one(5, -E, 40), one(5, -E, 45)], [1, 0], 'over the horizon');
  assert.equal(one(5, -E, 45, null), 1, 'with no ground known, all of it');
});
test('a game being played opens with only what your side saw, and leaves the setting for replays alone', () => {
  const app = read('js/app.js');
  assert.match(app, /if \(rec\.live\) rec\.sight = true;/);
  assert.match(app, /if \(rec && rec\.sight !== undefined\) rec\.sight = !rec\.sight; else \{/);
  assert.equal((app.match(/state\.sight\b/g) || []).length, 5, 'everything else asks sightOn');
});
test('with no graphics card the page says so, and the radar shading does without', () => {
  assert.match(read('js/app.js'), /catch \(e\) \{ noMap\(\); throw e; \}/);
  const tools = read('js/tools.js');
  assert.match(tools, /if \(!gl\) return card;/); assert.match(tools, /if \(!g\) \{   \/\/ \(slower, but the same\)/);
});
