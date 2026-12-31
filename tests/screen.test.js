/* What a visitor does to the page itself: keys, lists, the marks on the timeline, questions,
 * and the bar in a narrow window. The pieces are taken out of app.js and run on stand-ins;
 * how it all looks is for a browser.
 * Run: node --test tests/screen.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'), APP = read('js/app.js'), CSS = read('css/app.css');

// a piece of app.js, from where it starts to the line that ends it at the same indent
function piece(start, end) {
  const i = APP.indexOf('\n  ' + start); assert.ok(i >= 0, 'app.js has ' + start);
  const j = APP.indexOf('\n  ' + end, i + 1); assert.ok(j > i);
  return APP.slice(i, j + 3 + end.length);
}
const page = (els, more = {}) => vm.createContext(Object.assign({ $: (id) => els[id] || null }, more));

test('files that are not recordings are refused, and one with nothing in it', async () => {
  const w = { TextDecoder, setTimeout, Blob, Response, DecompressionStream, console }; w.window = w; vm.createContext(w); vm.runInContext(read('js/acmi.js'), w);
  const load = (x) => w.ACMI.load(typeof x === 'string' ? new TextEncoder().encode(x) : x);
  const HEAD = 'FileType=text/acmi/tacview\nFileVersion=2.2\n0,ReferenceTime=2026-01-01T00:00:00Z\n';
  const photo = Uint8Array.from({ length: 40000 }, (_, i) => (i * 7919 + i * i) % 256); photo.set([0xff, 0xd8, 0xff, 0xe0]);
  for (const junk of [photo, 'Dear diary,\nnothing=happened today\n', 'a,b,c\n1,2,3\n', '<html><body>T=1|2|3</body></html>']) await assert.rejects(load(junk), /not look like a Tacview recording/);
  await assert.rejects(load(HEAD), /nothing in this recording/);
  await assert.rejects(load(HEAD + '#1\n'), /nothing in this recording/);
  const unit = '#0\na1,T=1|2|300,Name=Jet,Type=Air+FixedWing\n#5\na1,T=1.1|2|300\n';
  assert.equal((await load(HEAD + unit)).objects.length, 1);
  assert.equal((await load(unit)).objects.length, 1, 'one that has lost its header still opens');
  assert.equal(w.ACMI.parse(HEAD + '#0\n').objects.length, 0, 'a plan with nothing on it yet is not a file');
  const stream = (s) => w.ACMI.loadStream(new Response(s)); await assert.rejects(stream(photo), /not look like/); assert.equal((await stream(HEAD + unit)).objects.length, 1);
  assert.ok((await w.ACMI.load(new Uint8Array(fs.readFileSync(path.join(ROOT, 'samples', 'demo-glass-anvil.zip.acmi'))))).objects.length > 5);
});

test('with the timeline clicked, Home frames the fight and nothing moves the time', () => {
  let press, did = [];
  const known = { addEventListener: (n, f) => { press = f; }, withKey: () => false, window: {}, state: {}, $: () => ({ hidden: true }), Tools: { key: () => false }, Plan: { key: () => false, presenting: () => false }, frame: () => did.push('frame'), goLive() {}, markView() {}, seek: () => did.push('seek') };
  vm.runInContext(piece("addEventListener('keydown', (e) => {", '});'), vm.createContext(known));
  const key = (k, target) => { did = []; let stopped = false; press({ key: k, target, preventDefault() { stopped = true; } }); return [stopped, did.join()]; };
  const scrub = { tagName: 'INPUT', type: 'range', id: 'scrub' };
  assert.deepEqual(key('Home', scrub), [true, 'frame']);
  for (const k of ['End', 'ArrowUp', 'ArrowDown']) assert.deepEqual(key(k, scrub), [true, ''], k);
  assert.deepEqual(key('Home', { tagName: 'BODY' }), [true, 'frame']);
  assert.deepEqual(key('Home', { tagName: 'INPUT', type: 'text' }), [false, ''], 'typing is left alone');
});

test('the lists and panels open one at a time', () => {
  const els = {}; for (const x of ['picker', 'planpick', 'help', 'debrief']) els[x] = { hidden: false };
  const c = page(els, { closeMenus() {} }); vm.runInContext(piece('function onlyOpen(id) {', '}'), c);
  for (const x of Object.keys(els)) {
    for (const e of Object.values(els)) e.hidden = false;
    c.onlyOpen(x);
    assert.deepEqual(Object.keys(els).filter((k) => !els[k].hidden), [x]);
  }
  for (const [what, id] of [['async function showPicker(quiet) {', 'picker'], ['function toggleHelp() {', 'help'], ['function toggleDebrief() {', 'debrief']]) assert.ok(piece(what, '}').includes("onlyOpen('" + id + "')"), what);
  assert.match(read('js/plan.js'), /function open\(\) \{\s+app\.onlyOpen\('planpick'\)/);
});

test('the mark nearest the pointer says what it is, and lets the pointer through', () => {
  const mark = (left, title, ...cls) => ({ title, style: { left: left + '%' }, classList: { contains: (x) => cls.includes(x) } });
  const tip = { hidden: true, textContent: '', offsetWidth: 100, style: {} };
  const ticks = { clientWidth: 1000, children: [mark(10, '00:10  Jet'), mark(10.4, '00:11  Tank'), mark(50, '01:00  Jet hit', 'hit'), mark(60, '01:10  Ship hit', 'hit', 'pick'), mark(0, '00:00  First')], getBoundingClientRect: () => ({ left: 20 }) };
  const c = page({ ticktip: tip, ticks }, { innerWidth: 1040 }); vm.runInContext(piece('function tipFor(x) {', '}'), c);
  const at = (x) => { c.tipFor(x); return tip.hidden ? null : tip.textContent; };
  assert.equal(at(101), '00:10  Jet'); assert.equal(at(103), '00:11  Tank');
  assert.equal(at(300), null); assert.equal(at(500), null, 'a hit that is not shown'); assert.equal(at(600), '01:10  Ship hit');
  assert.equal(at(1), '00:00  First'); assert.equal(tip.style.left, '34px', 'all of it on the screen');
  assert.equal(at(null), null);
  assert.match(CSS, /#ticks \{[^}]*pointer-events: none/);
});

test('questions are asked on the page, not in the browser\'s own boxes', async () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'js')).filter((x) => x.endsWith('.js')).map((x) => 'js/' + x)) assert.doesNotMatch(read(f), /(^|[^.\w'])(prompt|confirm|alert)\(['"`\w]/m, f);
  let up = null;
  const make = (tag) => { const on = {}; return { tag, kids: [], append(...k) { this.kids.push(...k); }, setAttribute() {}, addEventListener(n, f) { on[n] = f; }, fire(n, e) { on[n](Object.assign({ stopPropagation() {}, preventDefault() {} }, e)); }, click() { this.onclick(); }, focus() {}, select() {}, showModal() { up = this; }, close() { up = null; }, remove() {} }; };
  const w = { document: { createElement: make, body: { append() {} } } }; w.window = w; vm.createContext(w); vm.runInContext(read('js/ask.js'), w);
  const field = () => up.kids.find((k) => k.tag === 'input'), buttons = () => up.kids.at(-1).kids;
  let p = w.Ask.text('A note?', 'was'); assert.equal(field().value, 'was');
  field().value = 'splash one'; up.fire('keydown', { key: 'Enter', target: field() }); assert.equal(await p, 'splash one'); assert.equal(up, null);
  p = w.Ask.text('A note?', ''); up.fire('keydown', { key: 'Enter', target: field() }); assert.equal(await p, '', 'left empty is not called off');
  p = w.Ask.text('A note?', ''); up.fire('keydown', { key: 'Escape', target: field() }); assert.equal(await p, null);
  p = w.Ask.yes('Delete it?', 'DELETE'); assert.deepEqual(buttons().map((b) => b.textContent), ['CANCEL', 'DELETE']); buttons()[1].click(); assert.equal(await p, true);
  p = w.Ask.yes('Delete it?'); up.fire('cancel'); assert.equal(await p, false);
  const first = w.Ask.text('One?'), second = w.Ask.yes('Two?'); assert.equal(await first, null, 'another question calls off the first'); buttons()[1].click(); assert.equal(await second, true);
});

test('the timeline keeps its room in a narrow window, and what stands on the bar rises with it', () => {
  const at = (w) => { const i = CSS.indexOf('@media (max-width: ' + w + 'px) {\n  b'); assert.ok(i >= 0, w); return CSS.slice(i, CSS.indexOf('\n}', i)); };
  assert.match(at(1180), /--low: 34px/); assert.match(at(1180), /#track \{[^}]*flex: 1 0 100%/); assert.match(at(1180), /#bar \{ flex-wrap: wrap/);
  assert.match(at(720), /--low: 70px/);
  for (const id of ['ckey', 'gridref', 'feed', 'squads', 'toolhint', 'noground', 'plcaption', 'plcard']) assert.match(CSS, new RegExp('\\n#' + id + ' \\{[^}]*bottom: calc\\(\\d+px \\+ var\\(--low\\)\\)'), id);
  assert.match(CSS, /\n#bar \{[^}]*height: calc\(64px \+ var\(--low\)\)/);
  assert.match(read('index.html'), /name="viewport" content="[^"]*minimum-scale=1/, 'or a phone zooms out to fit whatever hangs over the edge');
});

test('peaks at the edge of having room, or of how many there may be, stay as they are while the map slides', () => {
  const w = { console, innerWidth: 1000, innerHeight: 800, Lines: {}, Looks: { drawings: () => ({}) } }; w.window = w;
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js/wire.js'), 'utf8'), w);
  // from one frame to the next: how many went, on the screen at both
  const slide = (list, at, inside, frames) => {
    let had = new Map(), blinks = 0;
    for (let f = 0; f < frames; f++) {
      const now = new Map(w.Wire.pick(list, (s) => at(s, f), had, 70, (s, p) => inside(p), () => {}));
      if (f) for (const s of list) if (inside(at(s, f)) && inside(at(s, f - 1)) && had.has(s) && !now.has(s)) blinks++;
      had = now;
    }
    return { blinks, n: had.size };
  };
  // two 70 apart, trembling by two either way
  assert.deepEqual(slide([['a', 0], ['b', 70]], (s, f) => [s[1] * (1 + 0.03 * (f % 2 ? -1 : 1)), 0], () => true, 40), { blinks: 0, n: 2 });
  // a field with 40 or so in view: tall ones come in at one edge and go out at the other
  const field = []; for (let r = 0; r < 12; r++) for (let c = 0; c < 6; c++) field.push([c * 100 + 50, r * 100, (r * 7 + c * 5) % 72]);
  field.sort((a, b) => a[2] - b[2]);
  const got = slide(field, (s, f) => [s[0], s[1] - 200 + 60 * Math.sin(f / 9)], (p) => p[1] >= 0 && p[1] <= 690, 200);
  assert.equal(got.blinks, 0); assert.ok(got.n <= 50);
});

test("phases' names on the timeline never run over one another, however many there are", () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js/app.js'), 'utf8'), from = src.indexOf('  function fitPhases()'), code = src.slice(from, src.indexOf("window.addEventListener('resize', fitPhases)", from));
  const lay = (names, wide) => {   // (a letter 7 px wide; named to the left from three quarters along)
    const all = names.map((name, i) => {
      const x = i / names.length * wide, end = i / names.length > 0.75, b = { dataset: { n: String(i + 1), name: i + 1 + ' · ' + name }, textContent: '' };
      b.parentNode = { classList: { contains: () => end }, getBoundingClientRect: () => ({ left: x, right: x + 2 }) };
      b.getBoundingClientRect = () => { const w = b.textContent.length * 7; return end ? { left: x - 5 - w, right: x - 5 } : { left: x + 5, right: x + 5 + w }; };
      return b;
    });
    new Function('$', code + ' fitPhases();')(() => ({ querySelectorAll: () => all }));
    return all;
  };
  for (const [n, wide] of [[4, 900], [9, 900], [16, 900], [16, 640], [24, 700]]) {
    const all = lay(Array.from({ length: n }, (_, i) => (i % 2 ? 'EXPLOIT' : 'SUPPRESS THE AIR DEFENCES')), wide), at = all.map((b) => b.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    at.slice(1).forEach((r, i) => assert.ok(r.left >= at[i].right, n + ' phases over ' + wide + ' px: ' + all.map((b) => b.textContent).join(' | ')));
  }
  assert.equal(lay(['IN', 'STRIKE', 'OUT'], 900).map((b) => b.textContent).join(), '1 · IN,2 · STRIKE,3 · OUT');
});

test('the end of a briefing with more phases than there is room for says how many, and still the last', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'js/opening.js'), 'utf8'), from = src.indexOf('  function ending(info)'), code = src.slice(from, src.indexOf('  const ended =', from));
  const of = (n) => new Function('info', 'let T; const cv = {}, matchMedia = () => ({}), performance = { now: () => 0 };' + code + ' ending(info); return T.P;')({ title: 'x', phases: Array.from({ length: n }, (_, i) => 'p' + (i + 1)) });
  assert.deepEqual(of(7).nos, ['1', '2', '3', '4', '5', '6', '7']); assert.deepEqual(of(0).phases, []);
  assert.deepEqual(of(8).phases.slice(4), ['P5', '2 MORE', 'P8']); assert.deepEqual(of(8).nos.slice(4), ['5', '6\u20137', '8']);
  assert.deepEqual(of(16).phases.slice(4), ['P5', '10 MORE', 'P16']); assert.deepEqual(of(16).nos.slice(4), ['5', '6\u201315', '16']);
});
