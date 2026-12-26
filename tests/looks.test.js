/* Every look is whole: each thing it names is there to be drawn (docs/LOOKS.md says what they
 * are).
 * Run: node --test tests/looks.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const w = { console }; w.window = w; vm.createContext(w);
const looks = ['looks.js', ...read('index.html').match(/looks\/\w+\.js/g)];   // (in the page's order)
for (const f of ['acmi.js', ...looks, 'ships.js', 'ground.js']) vm.runInContext(read(f), w);
const { Looks, Ships, Ground } = w, all = Object.entries(Looks.LOOKS);

test('every look has a file, and the page loads it', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'looks')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  assert.deepStrictEqual([...Looks.ORDER].sort(), files.sort()); assert.deepStrictEqual([...Looks.ORDER].sort(), all.map(([k]) => k).sort());
  assert.deepStrictEqual([...Looks.ORDER], looks.slice(1).map((f) => f.slice(6, -3)));   // (each file adds the look it's named after)
});

test('a look given twice, or with a drawing of no known kind, is refused', () => {
  assert.throws(() => Looks.add('slab', {}), /Two looks/); assert.throws(() => Looks.add('new', {}, { ships: {} }), /no such kind/);
  delete Looks.LOOKS.new; Looks.ORDER.splice(Looks.ORDER.indexOf('new'), 1);
});

test('every look has all its parts', () => {
  const [shapes, hits, blasts, scenes] = ['air', 'hit', 'blast', 'opening'].map((kind) => Object.keys(Looks.drawings(kind, {})));
  for (const [k, l] of all) {
    assert(shapes.includes(l.air), k + ': air ' + l.air); assert(hits.includes(l.hit), k + ': hit ' + l.hit);
    assert(blasts.includes(l.blast.how), k + ': blast ' + l.blast.how); assert(scenes.includes(k), k + ': an opening');
    assert(Ships.STYLES[l.ship] && Ground.STYLES[l.ship], k + ': ship ' + l.ship);
    for (const s of ['blue', 'red', 'green', 'orange', 'violet', 'neutral']) assert.match(l.side[s], /^#[0-9a-f]{6}$/, k + ' ' + s);
    for (const s of ['bg', 'ui', 'hi', 'dim']) assert.match(l.ui[s], /^#[0-9a-f]{6}$/, k + ' ' + s);
    assert.match(l.label, /^\d+ [\d.]+px /, k + ': its label starts with a weight and a size');
  }
});
