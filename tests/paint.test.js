/* Painting the map a strip at a time (js/looks.js): all of it done, the page let in between, and called off when it's told.
 * Run: node --test tests/paint.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function world(tick) {   // each strip put on the canvas takes `tick` ms, by its clock
  let now = 0; const strips = [];
  const w = { MessageChannel, Uint8Array, performance: { now: () => now }, ImageData: class { constructor(a, b) { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); } },
    document: { createElement: () => { const c = { getContext: () => ({ putImageData: (img, x, y) => { now += tick; strips.push(y); for (let j = 0; j < img.height && y + j < c.height; j++) c.px.set(img.data.subarray(j * c.width * 4, (j + 1) * c.width * 4), (y + j) * c.width * 4); } }) }; Object.defineProperty(c, 'px', { value: new Uint8ClampedArray(40 * 100 * 4) }); return c; } } };
  w.window = w; vm.createContext(w); vm.runInContext(read('js/looks.js'), w);
  return { Looks: w.Looks, strips };
}
const W = 40, H = 100, map = () => ({ w: W, h: H, pic: Uint8Array.from({ length: W * H }, (_, i) => (i * 7) % 256), mask: new Uint8Array(W * H).fill(255), depth: new Uint8Array(W * H), _edge: new Uint8Array(W * H), _glow: new Uint8Array(W * H) });
const plain = { terrain: { land: [[0, '#000000'], [1, '#ffffff']], sea: ['#000000', '#000000'] } };

test('the whole map is painted, its last short strip too, and how far it is only goes up', async () => {
  const { Looks, strips } = world(20), told = [], L = map(), c = await Looks.paint(L, plain, () => true, (f) => told.push(f));
  assert.deepStrictEqual(strips, [0, 32, 64, 96]);
  for (let i = 0; i < W * H; i++) { assert(Math.abs(c.px[i * 4] - L.pic[i]) <= 1, 'dot ' + i); assert.strictEqual(c.px[i * 4 + 3], 255); }
  assert(told.length >= 2 && told.every((f, i) => f > (told[i - 1] || 0) && f <= 1));
});

test('the page has its turn between strips, and one no longer wanted stops there', async () => {
  const { Looks, strips } = world(20); let on = true, turns = 0;
  const done = Looks.paint(map(), plain, () => { turns++; return on; }); on = false;
  assert.strictEqual(await done, null); assert.deepStrictEqual(strips, [0]); assert.strictEqual(turns, 1);
});

test('no script has two functions of the same name side by side: the later would quietly take the place of the first', () => {
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'js'))) {
    const names = [...read('js/' + f).matchAll(/^  (?:async )?function\*? +(\w+)/gm)].map((m) => m[1]);
    assert.deepStrictEqual(names.filter((n, i) => names.indexOf(n) !== i), [], f);
  }
});
