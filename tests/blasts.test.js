/* Which explosions are nuclear, and how big (blasts.js), on made-up recordings.
 * Run: node --test tests/blasts.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const w = { console, TextDecoder }; w.window = w; vm.createContext(w);
vm.runInContext(src('js/acmi.js'), w); vm.runInContext(src('js/looks.js'), w); vm.runInContext(src('js/blasts.js'), w);

// An explosion at 10 s whose radius starts at r0 and grows at 343 m/s to reach, as the game writes it
function rec(r0, reach, end = 100, from = 10) {
  const l = ['FileType=text/acmi/tacview', 'FileVersion=2.2', '0,ReferenceTime=2026-12-25T00:00:00Z', '#0', 'a1,T=1|1|1000,Type=Air+FixedWing'];
  for (let i = 0; ; i++) {
    const t = from + i * 0.2, r = r0 + i * 0.2 * 343;
    if (t > end || r > reach) break;
    l.push('#' + t.toFixed(2), i ? 'e1,Radius=' + r.toFixed(1) : 'e1,T=0|0|500,Type=Misc+Explosion,Color=Orange,Radius=' + r.toFixed(1));
  }
  l.push('#' + end, 'a1,T=1|1|1001');
  const out = w.ACMI.parse(l.join('\n') + '\n'); w.Blasts.find(out); return out;
}

test('the yield is worked out from the first radius', () => {
  for (const [r0, reach, name] of [[57.2, 1480, '1.5 KT'], [135.6, 3480, '20 KT'], [314.8, 8140, '250 KT'], [500, 12900, '1 MT']]) {
    const b = rec(r0, reach).blasts;
    assert.strictEqual(b.length, 1); assert.strictEqual(w.Blasts.yieldName(b[0].kt), name);
    assert.ok(b[0].reach <= reach && b[0].reach > reach - 70);
  }
});

test('a plan\'s strike has done spreading by its step, goes where its unit does, and is as big as a recorded one', () => {
  const unit = { slon: [0.1], slat: [0.2], salt: [300] };
  for (const [kt, reach] of [[1.5, 1480], [20, 3480], [250, 8140]]) {
    const r = { objects: [], start: 0, end: 61, planned: [{ at: 60, kt, high: 500, unit }] }, b = w.Blasts.find(r)[0];
    assert.ok(Math.abs(b.reach / reach - 1) < 0.02); assert.ok(b.t > 0 && b.t < 60); assert.strictEqual(w.Blasts.waveAt(b, 60), b.reach);
    assert.ok(b.until > 60 && b.until <= 120); assert.strictEqual(b.alt, 800);
    unit.slon[0] = 0.15; assert.strictEqual(b.lon, 0.15);
  }
});

test('an ordinary explosion is not one', () => { assert.strictEqual(rec(10.8, 220).blasts.length, 0); });

test('the wave is where the recording has it, and stops at its reach', () => {
  const b = rec(135.6, 3480).blasts[0];
  assert.ok(Math.abs(w.Blasts.waveAt(b, 15.1) - (135.6 + 5.1 * 343)) < 1);
  assert.strictEqual(w.Blasts.waveAt(b, 90), b.reach);
});

test('one the recording ends during still has its full reach; one already spreading as it starts is left out', () => {
  const b = rec(135.6, 3480, 13).blasts[0];
  assert.ok(Math.abs(b.reach - 3485) < 5);
  const early = 'FileType=text/acmi/tacview\nFileVersion=2.2\n#0\ne1,T=0|0|500,Type=Misc+Explosion,Radius=900\n#0.2\ne1,Radius=968\n#50\n-e1\n';
  const r = w.ACMI.parse(early); w.Blasts.find(r); assert.strictEqual(r.blasts.length, 0);
});
