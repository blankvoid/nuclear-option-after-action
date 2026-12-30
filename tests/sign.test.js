// CARCOSA, hidden until it's found (sign.js). Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// the page, as far as the looks: kept is what the browser has; gives what was written into it
function page(kept = {}, { hash = '', embed = false } = {}) {
  const w = vm.createContext({ console, URLSearchParams, setTimeout, clearTimeout, setInterval() {}, addEventListener() {}, location: { hash } });
  const wrote = [], css = [];
  w.window = w; w.EMBED = embed;
  w.Store = { get: (k, d) => (k in kept ? kept[k] : d), set(k, v) { kept[k] = v; }, del(k) { delete kept[k]; } };
  w.document = { write: (s) => wrote.push(s), createElement: () => ({}), head: { appendChild: (e) => css.push(e.href || e.src) } };
  vm.runInContext(read('js/looks.js'), w);
  for (const f of read('index.html').match(/looks\/\w+\.js|js\/sign\.js/g)) vm.runInContext(read(f), w);
  return { w, wrote, css };
}

test('the page neither lists CARCOSA nor fetches it, until it is found', () => {
  assert.ok(!/looks\/carcosa/.test(read('index.html')));
  const { w, wrote, css } = page();
  assert.ok(!w.Looks.ORDER.includes('carcosa')); assert.equal(w.Sign.found(), false);
  assert.deepEqual([wrote.length, css.length], [0, 0]);
});

test('found, or already worn, it is loaded in its place with its mark', () => {
  for (const kept of [{ sign: true }, { look: 'carcosa' }]) {
    const { w, wrote, css } = page(kept);
    assert.equal(w.Sign.found(), true); assert.match(wrote.join(), /looks\/carcosa\.js/); assert.deepEqual(css, ['looks/carcosa.css']);
  }
});

test('a briefing sent in it is shown in it, and that finds nothing', () => {
  assert.match(page({}, { embed: true, hash: '#show=abc&look=carcosa' }).wrote.join(), /carcosa/);
  const other = page({}, { embed: true, hash: '#show=abc&look=slab' });
  assert.equal(other.wrote.length, 0);
  assert.equal(page({}, { embed: true, hash: '#show=abc&look=carcosa' }).w.Sign.found(), false);
});

test('a look added late goes in its place, and into the drawings already handed out', () => {
  const { w } = page(), pens = { box: () => [], disc: () => [], flip: (p) => p, wobble: (p) => p }, air = w.Looks.drawings('air', pens), heli = w.Looks.drawings('heli', pens), scenes = w.Looks.drawings('opening', { clamp() {}, seg() {} }), before = Object.keys(air).length;
  vm.runInContext(read('looks/carcosa.js'), w);
  const o = w.Looks.ORDER; assert.equal(o[o.indexOf('colour') + 1], 'carcosa');
  assert.ok(Object.keys(air).length > before && air[w.Looks.LOOKS.carcosa.air] && heli[w.Looks.LOOKS.carcosa.heli]);
  for (const k of ['carcosa', 'carcosa.again', 'carcosa.enter']) assert.ok(scenes[k], k);
});

test('every look marks CARCOSA in the list in its own way', () => {
  const css = read('looks/carcosa.css'), { w } = page();
  for (const k of [...w.Looks.ORDER, 'carcosa']) assert.ok(css.includes('body[data-look=' + k + ']'), k);
});
