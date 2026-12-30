/* Towns are found where the roads are thick, and the largest water and its middle.
 * Run: node --test tests/towns.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const w = {}; w.window = w; vm.createContext(w);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/towns.js'), 'utf8'), w);
const { Towns } = w;

// streets every 200 m over a square, wide m each way about x, z
const streets = (x, z, wide) => { const out = []; for (let i = -wide; i <= wide; i += 200) out.push({ pts: [x + i, 0, z - wide, x + i, 0, z + wide] }, { pts: [x - wide, 0, z + i, x + wide, 0, z + i] }); return out; };
const land = (wet) => { const n = 256, heights = new Float32Array(n * n); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) heights[r * n + c] = wet((c + 0.5) / n, (r + 0.5) / n) ? -5 : 50; return { w: n, h: n, heights }; };
const size = [80000, 80000];

test('towns are where the roads are thick, largest first, and one road through the country is none', () => {
  const R = Object.assign(land(() => false), { roads: [...streets(20000, -10000, 1000), ...streets(8700, 8300, 2000), { pts: [-40000, 0, 0, 40000, 0, 0] }] });
  const { towns, water } = Towns.of(R, { key: 'Terrain1', size });
  assert.equal(towns.length, 2); assert.equal(water, null);
  assert.equal(towns[0].name, 'Port Maris'); assert.equal(towns[0].size, 'city'); assert.equal(towns[1].name, '');
  assert.ok(Math.hypot(towns[1].x - 20000, towns[1].z + 10000) < 500, 'where it is'); assert.ok(towns[0].km > towns[1].km);
  assert.equal(Towns.of(Object.assign({}, R), { key: 'elsewhere', size }).towns[0].name, '', 'a name is for its own map');
});

test('the water is the largest there is, named at its middle, north up', () => {
  const R = Object.assign(land((x, y) => (x > 0.6 && x < 0.9 && y > 0.1 && y < 0.4) || (x < 0.1 && y > 0.9)), { roads: [] }), { towns, water } = Towns.of(R, { key: 'x', size });
  assert.equal(towns.length, 0); assert.ok(Math.abs(water.x - 20000) < 1500 && Math.abs(water.z - 20000) < 1500, JSON.stringify(water)); assert.ok(Math.abs(water.km2 - 576) < 40);
  assert.equal(Towns.of(null, null).towns.length, 0);
});
