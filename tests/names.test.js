/* A description where a unit's name should be (the game's pillbox and helipad) isn't shown as one.
 * Run: node --test tests/names.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const w = {}; w.window = w; vm.createContext(w);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/game.js'), 'utf8'), w);

test('units called by a description go by their code name, and keep their sizes', () => {
  const units = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'maps', 'index.json'), 'utf8')).units, names = {}, stats = {};
  for (const [k, [name, kind, size]] of Object.entries(units)) { names[k] = { name, kind }; stats[name] = { size }; }
  const long = names.pillbox.name, size = stats[long].size;
  const ix = w.Game.named({ names, stats, maps: { m: { targets: [{ name: long }] } } });
  assert.equal(ix.names.pillbox.name, 'Pillbox'); assert.equal(ix.names.helipad1.name, 'Helipad');
  assert.equal(ix.stats.Pillbox.size, size); assert.equal(ix.maps.m.targets[0].name, 'Pillbox');
  assert.equal(ix.names.shelter1.name, 'Hardened Aircraft Shelter', 'the rest as they were');
  for (const u of Object.values(ix.names)) assert.ok(u.name.length <= 40, u.name);
  assert.equal(w.Game.named(null), null);
});
