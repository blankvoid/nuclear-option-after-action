/* The bar for how long a step is held (hold.js).
 * Run: node --test tests/hold.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), w = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'js/hold.js'), 'utf8'))(w);

test('every look has a bar of its own', () => {
  const looks = fs.readdirSync(path.join(ROOT, 'looks')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  assert.deepStrictEqual(Object.keys(w.Hold.STYLES).sort(), looks.sort());
});

test('each draws from empty to full, within its box, without a bad number', () => {
  for (const [name, draw] of Object.entries(w.Hold.STYLES)) for (const f of [0, 0.01, 0.5, 1]) {
    let calls = 0;
    const g = new Proxy({}, { get: (_, k) => (...a) => { calls++; for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), name + ' ' + String(k)); if (k === 'fillRect') assert.ok(a[0] >= 0 && a[0] + a[2] <= 240.01 && a[2] >= 0 && a[1] >= 0 && a[1] + a[3] <= 10, name + ' ' + f + ' ' + a); return { addColorStop() {} }; }, set: () => true });
    draw(g, 240, 10, f, { ui: '#111', hi: '#222', dim: '#333', sel: '#444', bg: '#555' }); assert.ok(calls, name);
  }
});
