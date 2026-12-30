/* Who a kill goes to (inferShooters in app.js), on made-up recordings.
 * Run: node --test tests/kills.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const w = { console, TextDecoder }; w.window = w; vm.createContext(w);
for (const f of ['js/acmi.js', 'js/looks.js', 'js/blasts.js']) vm.runInContext(src(f), w);
const app = src('js/app.js'), cut = (from, to) => { const i = app.indexOf(from), j = app.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return app.slice(i, j); };
vm.runInContext("const Wire = { DEG: 111319.49 }, WEAPON = new Set(['missile', 'bomb', 'shell', 'decoy']);" + cut('  function lastState(o) {', '\n  }\n') + '\n}\n' +
  cut('  // Who fired each weapon', '  // The emblem of the side the replay') + '\nwindow.infer = inferShooters;', w);

const M = 1 / 111319.49, T = { boat: 'Sea+Watercraft+Warship', jet: 'Air+FixedWing', missile: 'Weapon+Missile', shell: 'Misc+Projectile+Shell' };
// Each thing: { id, type, side, from, to, at: (t) => [x, y, alt] in metres, agl }; a line every half second
function kill(things, victim, end = 200, more = []) {
  const rows = [...more];
  for (const o of things) {
    for (let t = o.from; t < o.to; t += 0.5) {
      const [x, y, z] = o.at(t);
      rows.push([t, o.id + ',T=' + x * M + '|' + y * M + '|' + z + (t === o.from ? ',Type=' + T[o.type] + ',Name=' + o.id + (o.side ? ',Color=' + o.side : '') + (o.target ? ',LockedTarget=' + o.target : '') : '') + (o.agl ? ',AGL=' + o.agl(t) : '')]);
    }
    if (o.to < end) rows.push([o.to, '-' + o.id]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  const rec = w.ACMI.parse('FileType=text/acmi/tacview\nFileVersion=2.2\n0,ReferenceTime=2026-12-24T00:00:00Z\n' + rows.map(([t, l]) => '#' + t + '\n' + l).join('\n') + '\n#' + end + '\n');
  w.Blasts.find(rec); w.infer(rec);
  return rec.kills.find((k) => k.victim.id === victim);
}
const jet = (id, side, y, to = 200, agl) => ({ id, type: 'jet', side, from: 0, to, at: (t) => [t * 200, y, 3000], agl });
// Fired from beside the jet at y, reaching (or passing) the line y = 0 at t, off by miss metres
const shot = (id, type, side, y, t, miss, on = 0) => ({ id, type, side, from: t - 1.2, to: t + on, at: (s) => [s * 200, miss + (y - miss) * (t - s) / 1.2, 3000] });

test('a jet that goes down a minute after a hit is credited to whoever hit it', () => {
  const k = kill([jet('a1', 'Blue', 0, 100), jet('b1', 'Red', 900), jet('b2', 'Red', -1400), shot('c1', 'missile', 'Red', 900, 30.3, 5)], 'a1');
  assert.strictEqual(k.shooter.id, 'b1'); assert.ok(Math.abs(k.t - k.hitAt - 69.7) < 0.1); assert.strictEqual(k.likely, false);
});

test('the last to hit it gets it, and a miss does not count', () => {
  const k = kill([jet('a1', 'Blue', 0, 100), jet('b1', 'Red', 900), jet('b2', 'Red', -900), jet('b3', 'Red', 1900),
    shot('c1', 'missile', 'Red', 900, 30.3, 5), shot('c2', 'missile', 'Red', -900, 50.3, 5), shot('c3', 'missile', 'Red', 1900, 70.3, 400)], 'a1');
  assert.strictEqual(k.shooter.id, 'b2');
});

test('a hit too long ago, before landing, or by its own side is not held against anyone', () => {
  const b = jet('b1', 'Red', 900);
  assert.strictEqual(kill([jet('a1', 'Blue', 0, 190), b, shot('c1', 'missile', 'Red', 900, 30.3, 5)], 'a1').shooter, null);
  assert.strictEqual(kill([jet('a1', 'Blue', 0, 100), jet('b1', 'Blue', 900), shot('c1', 'missile', 'Blue', 900, 30.3, 5)], 'a1').shooter, null);
  const parked = { id: 'a1', type: 'jet', side: 'Blue', from: 0, to: 100, at: (t) => [t < 40 ? t * 200 : t < 60 ? 8000 : 8000 + (t - 60) * 200, 0, 3000], agl: (t) => t > 40 && t < 60 ? 1 : 500 };
  assert.strictEqual(kill([parked, b, shot('c1', 'missile', 'Red', 900, 30.3, 5)], 'a1').shooter, null);
});

test('gunfire passing close by is only a likely, and only just before', () => {
  const at = (t) => kill([jet('a1', 'Blue', 0, 100), jet('b1', 'Red', 900), shot('c1', 'shell', '', 900, t, 8, 2)], 'a1');
  assert.strictEqual(at(90.3).shooter.id, 'b1'); assert.strictEqual(at(90.3).likely, true);
  assert.strictEqual(at(50.3).shooter, null);
});

test('the nearer of two missiles is told by where they were heading, not their last recorded place', () => {
  const k = kill([jet('a1', 'Blue', 0, 100), jet('b1', 'Red', 900), jet('b2', 'Red', -900), shot('c1', 'missile', 'Red', 900, 99.65, 3), shot('c2', 'missile', 'Red', -900, 99.65, -90)], 'a1');
  assert.strictEqual(k.shooter.id, 'b1');
});

test('the hit a kill is put down to is timed, for its mark on the map', () => {
  const k = kill([jet('a1', 'Blue', 0, 100), jet('b1', 'Red', 900), shot('c1', 'missile', 'Red', 900, 98.3, 5)], 'a1');
  assert.strictEqual(k.shooter.id, 'b1'); assert.ok(Math.abs(k.hitAt - 98.3) < 0.1); assert.strictEqual(k.likely, false);
});

test('a kill outright is timed too, even if the missile was last recorded short of the jet', () => {
  const go = (miss) => kill([jet('a1', 'Blue', 0, 100), jet('b1', 'Red', 900), Object.assign(shot('c1', 'missile', 'Red', 900, 100, miss), { target: 'a1' })], 'a1');
  for (const miss of [5, 250]) { const k = go(miss); assert.strictEqual(k.shooter.id, 'b1'); assert.ok(Math.abs(k.t - k.hitAt) < 0.1, 'off by ' + miss); }
});

test('a list of locks is what was last written, with nothing left over from a longer one', () => {
  const rec = w.ACMI.parse('FileType=text/acmi/tacview\nFileVersion=2.2\n#0\na1,T=0|0|100,Type=Air+FixedWing,Name=a\n' +
    '#1\na1,LockedTarget=b1\na1,LockedTarget1=b2\na1,LockedTarget2=b3\na1,LockedTargetMode=1.00\n#5\na1,LockedTarget=b2,LockedTarget1=b3\n#7\na1,LockedTarget=b2,LockedTarget1=b2\n#9\na1,LockedTargetMode=0.00\n#12\na1,T=0|0|100\n');
  const at = (t) => [...w.ACMI.locksAt(rec.byId.get('a1'), t)].join();
  assert.strictEqual(at(0.5), ''); assert.strictEqual(at(2), 'b1,b2,b3');
  assert.strictEqual(at(6), 'b2,b3');   // b1 dropped, the rest moved up, and the old third isn't still there
  assert.strictEqual(at(8), 'b2'); assert.strictEqual(at(10), '');
});

// A 20 kt bomb of b1's going off at 50 s, 0, 0, with its wave out to 3,470 m at 343 m/s
const bomb = { id: 'nuclearBomb1', type: 'missile', side: 'Red', from: 40, to: 50, at: (t) => [0, (50 - t) * 200, 500 + (50 - t) * 200] };
const dropper = { id: 'b1', type: 'jet', side: 'Red', from: 0, to: 200, at: (t) => [0, (50 - t) * 200, 2500] };
const wave = []; for (let i = 0; i < 49; i++) wave.push([50 + i * 0.2, 'e1,' + (i ? '' : 'T=0|0|500,Type=Misc+Explosion,Color=Orange,') + 'Radius=' + (135.6 + i * 0.2 * 343).toFixed(1)]);
const still = (d, to) => ({ id: 'a1', type: 'jet', side: 'Blue', from: 0, to, at: () => [d, 0, 500], agl: () => 500 });
const arrives = (d) => 50 + (d - 135.6) / 343;

test("what goes as a blast's wave reaches it is the bomber's, however far out", () => {
  for (const d of [600, 2000, 3200]) {
    const k = kill([dropper, bomb, still(d, arrives(d))], 'a1', 200, wave);
    assert.strictEqual(k.weapon.id, 'nuclearBomb1'); assert.strictEqual(k.shooter.id, 'b1');
  }
});

test('one lost before or after the wave passes, or beyond it, is not', () => {
  for (const [d, t] of [[2000, arrives(2000) - 3], [2000, arrives(2000) + 3], [3700, arrives(3700)]]) assert.strictEqual(kill([dropper, bomb, still(d, t)], 'a1', 200, wave).weapon, null);
});

test('a square hit at the same moment keeps the kill; gunfire a way off does not', () => {
  const t = arrives(2000), b2 = { id: 'b2', type: 'jet', side: 'Red', from: 0, to: 200, at: () => [2000, 900, 500] };
  const by = (type, miss) => kill([dropper, bomb, still(2000, t), b2, { id: 'c1', type, side: 'Red', from: t - 1.2, to: t, at: (s) => [2000, miss + (900 - miss) * (t - s) / 1.2, 500] }], 'a1', 200, wave).shooter.id;
  assert.strictEqual(by('missile', 5), 'b2'); assert.strictEqual(by('shell', 150), 'b1');
});

test('a boat that goes a second after the wave is still the bomber\'s, a jet is not', () => {
  const late = (type) => kill([dropper, bomb, { ...still(2000, arrives(2000) + 1.3), type }], 'a1', 200, wave).weapon;
  assert.strictEqual(late('boat').id, 'nuclearBomb1'); assert.strictEqual(late('jet'), null);
});

test('what changes hands has the side it was on at the time', () => {
  const rec = w.ACMI.parse('FileType=text/acmi/tacview\nFileVersion=2.2\n#0\n' +
    'b1,T=0|0|0,Type=Ground+Static+Building,Name=Helipad,Color=Grey\nb2,T=1|0|0,Type=Ground+Static+Building,Name=Helipad,Color=Orange,Coalition=PALA\n' +
    '#50\nb1,Color=Violet\n#80\nb1,Color=Orange\nb2,Color=Orange\n#100\n');
  const [a, b] = rec.objects, at = (t) => w.ACMI.sideAt(a, t);
  assert.deepStrictEqual([0, 49, 50, 79, 80, 100].map(at), ['neutral', 'neutral', 'violet', 'violet', a.side, a.side]);
  assert.strictEqual(b.turns, null); assert.strictEqual(w.ACMI.sideAt(b, 10), b.side);   // (said again, but not changed)
});

test('outside a plan, what the map shows goes by its own settings', () => {   // (it was off in every replay: no objectives, rings or radar)
  const t = src('js/tools.js'), i = t.indexOf('  function at(k, d) {'), line = t.slice(i, t.indexOf('\n', i));
  const at = (step) => vm.runInNewContext('const stepNow = () => step;' + line + '; at', { step });
  assert.strictEqual(at(null)('radar', true), true); assert.strictEqual(at(null)('radar', false), false);
  assert.strictEqual(at({ flag: () => undefined })('radar', true), true); assert.strictEqual(at({ flag: () => false })('radar', true), false);
});
