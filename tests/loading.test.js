/* The box that says something's loading (js/loading.js), on a clock of its own.
 * Run: node --test tests/loading.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function page(more = {}) {
  let now = 0, n = 0; const due = new Map(), els = {}, heard = {};
  const classes = () => { const s = new Set(); return { add: (c) => s.add(c), remove: (c) => s.delete(c), toggle: (c, v) => (v ? s.add(c) : s.delete(c)), has: (c) => s.has(c) }; };
  const el = (id) => (els[id] = els[id] || { hidden: id === 'loading', textContent: '', style: {}, classList: classes() });
  const w = Object.assign({ performance: { now: () => now }, document: { getElementById: el, body: { classList: classes() } }, addEventListener: (e, f) => { heard[e] = f; },
    setTimeout: (f, ms) => { due.set(++n, [now + ms, f]); return n; }, clearTimeout: (i) => due.delete(i), requestAnimationFrame: (f) => { due.set(++n, [now + 16, f]); } }, more);
  w.window = w; vm.createContext(w); vm.runInContext(read('js/loading.js'), w);
  const pass = (ms) => { const end = now + ms; for (;;) { const next = [...due].filter(([, d]) => d[0] <= end).sort((a, b) => a[1][0] - b[1][0])[0]; if (!next) break; due.delete(next[0]); now = Math.max(now, next[1][0]); next[1][1](); } now = end; };
  return { L: w.Loading, el, pass, up: () => !el('loading').hidden && !el('loading').classList.has('off'), jump: (ms) => { now += ms; }, heard };
}

test('what is over in a moment never shows it; what is not, does, and long enough to read', () => {
  const p = page(); p.L.step('rec', 'READING'); p.pass(200); p.L.done('rec'); p.pass(1000); assert.ok(!p.up());
  p.L.step('rec', 'READING'); p.pass(240); assert.ok(!p.up()); p.pass(20); assert.ok(p.up());
  p.L.done('rec'); p.pass(300); assert.ok(p.up()); p.pass(1000); assert.ok(!p.up() && p.el('loading').hidden);
});

test('it stays up from one thing to the next, until all of them are done', () => {
  const p = page(); p.L.step('rec', 'READING'); p.L.step('ground', 'GROUND'); p.pass(300);
  p.L.done('rec'); p.pass(2000); assert.ok(p.up());
  p.L.done('ground'); p.pass(100); p.L.step('ground', 'DRAWING'); p.pass(2000); assert.ok(p.up());   // (more, before it had gone)
  p.L.done('ground'); p.pass(100); p.L.step('rec', 'AGAIN'); assert.ok(p.up()); p.pass(2000); assert.ok(p.up());   // (or as it was going)
  p.L.done('rec'); p.L.done('rec'); p.L.done('never'); p.pass(2000); assert.ok(!p.up());
});

test('the page held still past the wait shows it at the next word, and it is on the screen before the next hold', async () => {
  const p = page(); p.L.step('rec', 'READING'); p.jump(400); p.L.step('rec', 'READING', 'X', 0.4); assert.ok(p.up());
  assert.strictEqual(p.el('ld-share').textContent, '40%'); assert.strictEqual(p.el('ld-fill').style.transform, 'scaleX(0.4)'); assert.ok(p.el('loading').classList.has('known'));
  p.L.step('rec', 'WORKING OUT'); assert.strictEqual(p.el('ld-share').textContent, ''); assert.ok(!p.el('loading').classList.has('known'));
  const q = page(); let ready = false; q.L.step('ground', 'DRAWING'); q.L.painted(true).then(() => { ready = true; }); assert.ok(q.up());
  await null; assert.ok(!ready); q.pass(60); await null; await null; assert.ok(ready);
});

test('an error takes it away, and an embedded briefing never has it', () => {
  const p = page(); p.L.step('rec', 'READING'); p.pass(900); p.heard.error(); p.pass(1000); assert.ok(!p.up());
  const e = page({ EMBED: true }); e.L.step('ground', 'GROUND'); e.L.painted(true); e.pass(2000); assert.ok(!e.up());
});

test('every look has words of its own for it', () => {
  const files = fs.readdirSync(path.join(ROOT, 'looks')).filter((f) => f.endsWith('.js')), said = files.map((f) => (/ wait: '([^']+)'/.exec(read('looks/' + f)) || [])[1]);
  assert.ok(files.length >= 9 && said.every(Boolean)); assert.strictEqual(new Set(said).size, said.length);
});
