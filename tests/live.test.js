/* A recording followed as it's written comes to the same as one opened when it's done, and what's
 * picked stays the same thing throughout. Run: node --test tests/live.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), zlib = require('node:zlib');
const ROOT = path.join(__dirname, '..'), src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const app = src('js/app.js'), cut = (from, to) => { const i = app.indexOf(from), j = app.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return app.slice(i, j); };

const w = { console, TextDecoder, setTimeout, Response, Blob, DecompressionStream, performance }; w.window = w; vm.createContext(w);
for (const f of ['js/acmi.js', 'js/looks.js', 'js/blasts.js']) vm.runInContext(src(f), w);
vm.runInContext("const Wire = { DEG: 111319.49 }, WEAPON = new Set(['missile', 'bomb', 'shell', 'decoy']), squadOf = () => '', state = {}, store = {};" + cut('  function lastState(o) {', '\n  }\n') + '\n}\n' +
  cut('  function indexTime(rec) {', '  // opts.plan: a plan') + cut('  // Who fired each weapon', '  // The emblem of the side the replay') + cut('  function extend(rec,', '  // Who shot whom, the pilots') +
  '\nwindow.app = { indexTime, workOut, extend, pilots: (r) => r.pilots };', w);

const text = (() => {   // the demo, out of its zip
  const b = fs.readFileSync(path.join(ROOT, 'samples', 'demo-glass-anvil.zip.acmi')), n = b.readUInt16LE(26), x = b.readUInt16LE(28);
  let i = b.length - 22; while (b.readUInt32LE(i) !== 0x06054b50) i--;
  return zlib.inflateRawSync(b.subarray(30 + n + x, 30 + n + x + b.readUInt32LE(b.readUInt32LE(i + 16) + 20)));
})();
const whole = async () => { const r = await w.ACMI.load(new Uint8Array(text)); w.app.indexTime(r); w.app.workOut(r); return r; };
const started = async (n) => { const r = await w.ACMI.loadStream(new Response(text.subarray(0, n)), null, true); r.live = true; w.app.indexTime(r); w.app.workOut(r); return r; };
const say = (r) => ({
  end: r.end, start: r.start, bounds: r.bounds,
  objects: r.objects.map((o) => [o.id, o.name, o.kind, o.side, o.disp, o.t0, o.t1, o.removedAt, o.destroyedAt, o.life, o.shooter && o.shooter.id, o.target && o.target.id, Array.from(o.st), Array.from(o.slon), Array.from(o.salt, Math.fround), Array.from(o.shdg, Math.fround)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
  kills: r.kills.map((k) => [k.t, k.victim.id, k.weapon && k.weapon.id, k.shooter && k.shooter.id, k.hitAt, k.likely]),
  pilots: [...r.pilots].map(([n, p]) => [n, p.lives.map((o) => o.id)]), blasts: r.blasts.map((b) => [b.t, b.kt, b.reach]),
});

test('grown a piece at a time, however it is cut, it ends up the same', async () => {
  const want = JSON.stringify(say(await whole()));
  for (const size of [997, 40000]) {
    const at = 60000, r = await started(at);
    for (let i = at, n = 0; i < text.length; i += size, n++) {
      w.app.extend(r, r.grow(text.subarray(i, i + size)));
      if (n % 7 === 0) { r.settle(); w.app.workOut(r); }
    }
    assert.equal(r.got, text.length);
    r.settle(true); r.live = false; w.app.workOut(r);
    assert.equal(JSON.stringify(say(r)), want, 'in pieces of ' + size);
  }
});

test('the kills live, with the settled ones kept, are the ones it ends with', async () => {
  const full = await whole(), r = await started(60000), kills = (x) => JSON.stringify(say(x).kills);
  for (let i = 60000; i < text.length; i += 20000) { w.app.extend(r, r.grow(text.subarray(i, i + 20000))); r.settle(); w.app.workOut(r); }
  assert.ok(r.sure.kills.size > 0 && r.sure.fired.size > 0); assert.ok(full.kills.length > 3);
  assert.equal(kills(r), kills(full));
});

test('at any moment, everything there is to be found where the map looks for it', async () => {
  const r = await started(60000);
  for (let i = 60000; i < text.length; i += 9000) {
    w.app.extend(r, r.grow(text.subarray(i, i + 9000)));
    for (const t of [r.start, (r.start + r.end) / 2, r.end - 1.5, r.end]) {
      const found = new Set(r.liveAt(t));
      for (const o of r.objects) if (o.kind !== 'marker' && w.ACMI.stateAt(o, t)) assert.ok(found.has(o), o.id + ' at ' + t);
      assert.equal(found.size, r.liveAt(t).length, 'and once each');
    }
    for (const o of r.objects) { assert.ok(o.disp); assert.equal(o.t1, o.removedAt === null ? r.end : o.removedAt); }
  }
});

test('units and pilots are the same ones after the kills are gone over again', async () => {
  const r = await started(60000), objects = r.objects.slice(), pilots = new Map(r.pilots);
  w.app.extend(r, r.grow(text.subarray(60000))); r.settle(); w.app.workOut(r);
  objects.forEach((o) => assert.ok(r.byId.get(o.id) === o && r.objects.includes(o)));
  for (const [n, p] of pilots) assert.ok(r.pilots.get(n) === p);
  assert.ok(r.objects.every((o) => !o.pilot || r.pilots.get(o.pilot.name) === o.pilot));
});

test('live runs evenly, stops when the game does, and catches up', () => {
  const l = vm.createContext({}), s = vm.runInContext("const LAG = 1.5, state = { t: 98.5 }; let pace = 1;" + cut('  function liveStep(rec, dt) {', '  function markLive()') + '; ({ step: liveStep, state, pace: () => pace })', l);
  const rec = { end: 100 }; let real = 100, low = 9, high = 0;
  for (let i = 0; i < 3600; i++) { real += 1 / 60; if (i % 18 === 0) rec.end = Math.floor(real * 2) / 2; s.step(rec, 1 / 60); if (i > 600) { low = Math.min(low, s.pace()); high = Math.max(high, s.pace()); } assert.ok(s.state.t <= rec.end); }
  assert.ok(low > 0.93 && high < 1.07, low + ' to ' + high); assert.ok(real - s.state.t < 2.5, 'behind by ' + (real - s.state.t));
  for (let i = 0; i < 1200; i++) s.step(rec, 1 / 60);   // paused
  const held = s.state.t; for (let i = 0; i < 60; i++) s.step(rec, 1 / 60); assert.ok(s.state.t - held < 0.01 && s.state.t <= rec.end);
  rec.end += 60; s.step(rec, 1 / 60); assert.equal(s.state.t, rec.end - 1.5);
});
