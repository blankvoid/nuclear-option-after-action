/* Every look is whole: each thing it names is there to be drawn (docs/LOOKS.md says what they
 * are). And CARCOSA, whose paper changes, can be read all the way through.
 * Run: node --test tests/looks.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const w = { console }; w.window = w; vm.createContext(w);
const looks = ['js/looks.js', ...read('index.html').replace('js/sign.js', 'looks/carcosa.js').match(/looks\/\w+\.js/g)];   // (in the page's order)
for (const f of ['js/acmi.js', ...looks, 'js/ships.js', 'js/ground.js']) vm.runInContext(read(f), w);
const { Looks, Ships, Ground, Carcosa } = w, all = Object.entries(Looks.LOOKS);

test('every look has a file, and the page loads it', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'looks')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  assert.deepStrictEqual([...Looks.ORDER].sort(), files.sort()); assert.deepStrictEqual([...Looks.ORDER].sort(), all.map(([k]) => k).sort());
  assert.deepStrictEqual([...Looks.ORDER], looks.slice(1).map((f) => f.slice(6, -3)));   // (each file adds the look it's named after)
});

test('a look given twice, or with a drawing of no known kind, is refused', () => {
  assert.throws(() => Looks.add('slab', {}), /Two looks/); assert.throws(() => Looks.add('new', {}, { ships: {} }), /no such kind/);
  delete Looks.LOOKS.new; Looks.ORDER.splice(Looks.ORDER.indexOf('new'), 1);
});

// the pens app.js hands the aircraft's drawings
const PENS = vm.runInNewContext('(' + read('js/app.js').match(/const PENS = (\{[\s\S]*?\n  \});/)[1] + ')');

test('every look has a helicopter of its own, which shows which way it is heading', () => {
  const helis = Looks.drawings('heli', PENS), airs = Looks.drawings('air', PENS), used = all.map(([, l]) => l.heli);
  assert.strictEqual(new Set(used).size, all.length);
  const sound = (k, parts) => { for (const p of parts) { const pts = p.fill || p.line; assert(pts && pts.length > 1 && pts.flat().every((v) => Number.isFinite(v) && Math.abs(v) <= 12), k); assert(p.fill || p.width > 0, k + ': a line has a width'); } };
  for (const [k, l] of all) {
    assert(helis[l.heli], k + ': heli ' + l.heli); sound(k, helis[l.heli]);
    const key = (flip) => helis[l.heli].flatMap((p) => p.fill || p.line).map(([x, y]) => Math.abs(x).toFixed(1) + ',' + (flip * y + 0).toFixed(1)).sort().join(' ');
    assert.notStrictEqual(key(1), key(-1), k + ': the same from front and back');
    if (airs[l.air].parts) { assert(airs[l.air].fill, k + ': its outline too'); sound(k, airs[l.air].parts); }
  }
});

test('every look has all its parts', () => {
  const [shapes, hits, blasts, scenes, marks, skies] = ['air', 'hit', 'blast', 'opening', 'mark', 'sky'].map((kind) => Object.keys(Looks.drawings(kind, PENS)));
  for (const [k, l] of all) {
    assert(shapes.includes(l.air), k + ': air ' + l.air); assert(hits.includes(l.hit), k + ': hit ' + l.hit);
    assert(blasts.includes(l.blast.how), k + ': blast ' + l.blast.how); assert(scenes.includes(k), k + ': an opening');
    assert(Ships.STYLES[l.ship] && Ground.STYLES[l.ship], k + ': ship ' + l.ship);
    assert(marks.includes(l.mark), k + ': mark ' + l.mark); assert(skies.includes(l.sky), k + ': sky ' + l.sky);
    for (const s of ['blue', 'red', 'green', 'orange', 'violet', 'neutral']) assert.match(l.side[s], /^#[0-9a-f]{6}$/, k + ' ' + s);
    for (const s of ['bg', 'ui', 'hi', 'dim']) assert.match(l.ui[s], /^#[0-9a-f]{6}$/, k + ' ' + s);
    assert.match(l.label, /^\d+ [\d.]+px /, k + ': its label starts with a weight and a size');
  }
});

const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('CARCOSA can be read on the paper it begins on, the paper it ends on, and all between', () => {
  const l = Looks.get('carcosa'), papers = new Set();
  for (let i = 0; i <= 48; i++) {
    Carcosa.dress(l, i / 48); papers.add(l.ui.bg);
    for (const [k, c] of [...Object.entries(l.side), ['selected', l.selected], ['ui', l.ui.ui], ['hi', l.ui.hi], ['dim', l.ui.dim]]) assert(contrast(c, l.ui.bg) >= 3.5, k + ' on ' + l.ui.bg + ': ' + contrast(c, l.ui.bg).toFixed(2));
    for (const [k, c] of Object.entries(l.ai)) assert(contrast(c, l.ui.bg) >= 3, 'ai ' + k + ' on ' + l.ui.bg + ': ' + contrast(c, l.ui.bg).toFixed(2));
  }
  assert(papers.size > 20); assert.strictEqual(Carcosa.dress(l, 1), false);
});

test('it only goes deeper as the recording plays, comes back when wound back, and ends all the way in', () => {
  const o = (t) => ({ kind: 'air', st: [0], slon: [0], slat: [0], salt: [0], shdg: [0], sroll: [0], spitch: [0], t0: 0, t1: t, destroyedAt: t, series: {}, props: {} });
  const rec = { start: 0, end: 100, kills: [30, 60, 90].map((t) => ({ t, victim: o(t), shooter: null })) }, at = (t) => Carcosa.depth(rec, t);
  let was = -1; for (let t = 0; t <= 95; t += 5) { assert(at(t) > was); was = at(t); }
  assert.strictEqual(at(0), 0); assert(Math.abs(at(100) - 1) < 1e-9); assert(at(60) - at(59.9) > 0.1); assert.strictEqual(at(20), at(20));
  assert.strictEqual(Carcosa.fall(rec, 80), 0); assert(Carcosa.fall(rec, 95) > 0.5); assert(Carcosa.fall(rec, 98) > 0.99);
  assert.strictEqual(Carcosa.fall(rec, 100), 1); assert.strictEqual(Carcosa.gone(rec, 95.8), 0); assert.strictEqual(Carcosa.gone(rec, 99.5), 1, 'nothing left for the last of it');
  for (const f of ['fall', 'gone']) assert.strictEqual(Carcosa[f]({ start: 0, end: 100, isPlan: true }, 100), 0, 'not in a plan'); assert.strictEqual(Carcosa.fall({ start: 0, end: 100, isPlan: true }, 100), 0);
  for (const [long, last] of [[80, 10], [240, 30], [9000, 30]]) { const r = { start: 0, end: long }; assert.strictEqual(Carcosa.fall(r, long - last - 0.1), 0); assert(Carcosa.fall(r, long - last + 0.1) > 0); }
  const quiet = { start: 0, end: 10, kills: [] }; assert.strictEqual(Carcosa.depth(quiet, 5), 0.5); assert.strictEqual(Carcosa.depth(null, 5), 0);
});

test('the shards Carcosa breaks the map into are the whole map, once, and sharp', () => {
  const size = [80000, 60000], DEG = 111319.49, blast = (x, y) => ({ lon: x / DEG, lat: y / DEG, reach: 3000, t: 10, took: 5 });
  for (const blasts of [[], [blast(9000, -4000)], [blast(-20000, 9000), blast(15000, 12000), blast(2000, -18000), blast(30000, -20000)], [blast(500000, 0)]]) {
    const all = Carcosa.shards({ start: 0, end: 600, kills: [], blasts, objects: [] }, size);
    const areas = all.map((c) => Math.abs(c.p.reduce((a, v, i) => { const w = c.p[(i + 1) % c.p.length]; return a + v[0] * w[1] - w[0] * v[1]; }, 0)) / 2 * DEG * DEG);
    assert.ok(all.length >= 150 && all.length < 400, all.length + ' pieces');
    assert.ok(Math.abs(areas.reduce((a, b) => a + b, 0) / (size[0] * size[1]) - 1) < 0.001, 'they cover the map');
    const inside = (c, x, y) => { let a = 0, b = 0; c.p.forEach((v, i) => { const w = c.p[(i + 1) % c.p.length]; if ((w[0] - v[0]) * (y - v[1]) - (w[1] - v[1]) * (x - v[0]) > 0) a++; else b++; }); return !a || !b; };
    for (let i = 1; i < 2000; i++) {
      const x = (((i * 0.754877) % 1) - 0.5) * size[0] / DEG, y = (((i * 0.569840) % 1) - 0.5) * size[1] / DEG;
      assert.equal(all.filter((c) => inside(c, x, y)).length, 1, 'one piece at each place');
    }
    const pointed = all.filter((c) => c.p.some((v, i) => { const n = c.p.length, a = c.p[(i + n - 1) % n], b = c.p[(i + 1) % n], u = Math.atan2(a[1] - v[1], a[0] - v[0]), w = Math.atan2(b[1] - v[1], b[0] - v[0]); let k = Math.abs(u - w); if (k > Math.PI) k = 2 * Math.PI - k; return k < Math.PI / 3; })).length;
    assert.ok(pointed > all.length / 2, pointed + ' of ' + all.length + ' have a sharp point');
  }
});

// Units that come in later in a plan do it as the opening has it, but with no opening on: a look
// that asked for something of the opening's then stopped the whole page
test('every look can bring a unit in with no opening on', () => {
  const nothing = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 1 : nothing), set: () => true, apply: () => nothing, construct: () => nothing });
  const seg = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))), was = w.Wire; w.Wire = { rgba: () => '#000', DEG: 111319 };
  for (const [k, l] of all) {
    const O = { S: null, app: { look: () => l, P: () => () => [50, 50, true], E: () => 1, big: () => 1, state: { ground: 'picture' }, units: () => [] } };
    const some = () => 0, tools = { O, TAU: Math.PI * 2, clamp: (x) => Math.max(0, Math.min(1, x)), seg, out: (x) => x, inOut: (x) => x, over_: (x) => x, hash: () => 0.5, rgba: () => '#000', W: () => 1000, H: () => 800, mono: () => '', head: () => '' };
    for (const n of ['veil', 'full', 'lines', 'ring', 'text', 'emblem', 'units', 'corners', 'tiles', 'frame']) tools[n] = some;
    const sc = Looks.drawings('opening', tools)[k], u = { i: 1, rnd: 0.3, at: 5, x: 0.5, y: 0.5, far: 0.5, turn: 0.2, high: 900, sx: 50, sy: 50, z: 900, base: 0, o: {} };
    for (let age = -sc.span[0]; age <= sc.span[1]; age += 0.05) assert.doesNotThrow(() => sc.unit(nothing, u, [50, 50, true], age, '#ff0000', [50, 90], [u]), k + ' at ' + age.toFixed(2));
  }
  w.Wire = was;
});

test('CARCOSA has its own thunder: by the recording, never fast enough to strobe, and a plan keeps its strings', () => {
  const rec = { start: 100, end: 1100, kills: [] }, plan = Object.assign({ isPlan: true }, rec), { cue } = Carcosa, was = [w.innerWidth, w.innerHeight]; w.innerWidth = 800; w.innerHeight = 600;
  assert.strictEqual(cue(rec, 300, 0.75, 1, 1), null, 'no storm'); assert.strictEqual(cue(rec, 300, 1, -1, 1), null, 'less motion');
  for (const speed of [0.25, 1, 8, 64]) {
    let on = false; const starts = [];
    for (let s = 0; s < 400; s += 0.05) { const c = cue(rec, 100 + s * speed, 1, 1, speed); if (c && !on) starts.push(s); on = !!c; }
    assert(starts.length > 3, speed); for (let i = 1; i < starts.length; i++) assert(starts[i] - starts[i - 1] > 4, speed + ': ' + (starts[i] - starts[i - 1]));
  }
  const strung = (r, t) => {   // how many clips: only the card on its strings has them
    let clips = 0; const num = (...a) => { for (const x of a) if (typeof x === 'number') assert(isFinite(x)); }, g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'clip' ? () => { clips++; } : num), set: (o, k, v) => { o[k] = v; return true; } });
    let clock = 0; while (!(r.isPlan ? cue(r, t, 1, clock, 1) : cue(r, t, 1, 1, 1))) { clock += 0.1; if (!r.isPlan) t += 0.1; }
    if (r.isPlan) clock += 0.6; else t += 0.6;
    Carcosa.thunder({ ctx: g, t, look: Looks.get('carcosa'), big: 1 }, r, [{ i: 0, x: 400, y: 200, r: 150, lie: 0.7, a: 1 }], 1, clock, 1, () => []); return clips;
  };
  assert(strung(rec, 110) > 0); assert(strung(rec, 420) > 0, 'one string'); assert.strictEqual(strung(rec, 700), 0); assert.strictEqual(strung(rec, 1040), 0); assert(strung(plan, 1000) > 0);
  [w.innerWidth, w.innerHeight] = was;
});

test('the second night comes after the end has been watched, not skipped to, and only says who is really gone', () => {
  const kept = {}; w.localStorage = { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = v; } };
  const pilot = { name: 'A', lives: [] }, fly = (life, t0, t1) => { const o = { kind: 'air', pilot, life, st: [t0], slon: [0], slat: [0], salt: [0], shdg: [0], sroll: [0], spitch: [0], t0, t1, destroyedAt: t1, series: {}, props: {} }; pilot.lives.push(o); return o; };
  const a = fly(1, 0, 100), b = fly(2, 120, 300), open = () => ({ key: 'x', start: 0, end: 400, kills: [{ t: 100, victim: a }, { t: 300, victim: b }] });
  const watch = (rec, from, to) => { for (let t = from; t <= to; t += 0.5) Carcosa.night(rec, t); };
  let rec = open(); watch(rec, 0, 50); Carcosa.night(rec, 400); assert.strictEqual(Carcosa.night(rec, 10), false, 'skipped to the end'); assert.strictEqual(Carcosa.aside(rec, b, 290, 1), '');
  watch(rec, 392, 400); assert.strictEqual(Carcosa.night(rec, 400), false, 'the end itself is still the first night');
  assert.strictEqual(Carcosa.night(rec, 0), true, 'wound back'); rec = open(); assert.strictEqual(Carcosa.night(rec, 0), true, 'opened again');
  assert.strictEqual(Carcosa.aside(rec, a, 95, 1), '(will be recast)', 'they flew again'); assert.strictEqual(Carcosa.aside(rec, b, 270, 1), ''); assert.strictEqual(Carcosa.aside(rec, b, 290, 1), '(does not return)'); assert.strictEqual(Carcosa.aside(rec, b, 301, 1), '');
  rec = open(); assert.strictEqual(Carcosa.reopens(rec, 200), false, 'not in the middle'); assert.strictEqual(Carcosa.reopens(rec, 0), true); assert.strictEqual(Carcosa.reopens(rec, 0), false, 'once');
  Carcosa.night(rec, 400); assert.strictEqual(Carcosa.reopens(rec, 0), true, 'played again from its end');
  assert.strictEqual(Carcosa.held(rec).cast.join(), 'A'); assert.ok(Carcosa.closing(rec, 395)); assert.ok(!Carcosa.closing(rec, 380));
  assert.strictEqual(Carcosa.night(Object.assign(open(), { isPlan: true }), 0), false); delete w.localStorage;
});

test('every look has a closing, but CARCOSA, and none of them trips over a quiet recording', () => {
  // a canvas that takes anything, and refuses a number that isn't one
  const said = []; const grad = { addColorStop(p, c) { assert.ok(p >= 0 && p <= 1 && !/NaN|undefined/.test(c), c); } };
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : /Gradient/.test(k) ? () => grad : (...a) => { for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), String(k)); return { width: 10 }; }), set(o, k, v) { assert.ok(!(typeof v === 'number' && !Number.isFinite(v)) && !/NaN|undefined/.test(String(v)), String(k) + ' ' + v); o[k] = v; return true; } });
  const clamp = (x) => Math.max(0, Math.min(1, x)), O = { S: null, app: { colour: () => '#ffffff' } }, LOST = [['air', 'AIRCRAFT'], ['sea', 'SHIPS'], ['land', 'GROUND']];
  const pens = { O, TAU: Math.PI * 2, clamp, seg: (t, a, b) => clamp((t - a) / (b - a)), out: (x) => 1 - (1 - x) ** 3, inOut: (x) => x, over_: (x) => x, hash: () => 0.5, rgba: (c, a) => { assert.ok(c && Number.isFinite(a)); return 'rgba(0,0,0,' + a + ')'; }, W: () => 900, H: () => 600,
    text(c, s, x, y, o) { assert.ok(!/NaN|undefined/.test(s + x + y + o.font + o.col), s); assert.ok(o.a === undefined || Number.isFinite(o.a), s); if (o.a !== 0) said.push(s); }, emblem() {}, corners() {}, mono: (p) => p + 'px m', head: (p) => p + 'px h', size: () => 1, LOST,
    table: (R) => R.sides.map((s) => s.name + ' ' + s.all), losses: (s) => String(s.all) };
  const ends = Looks.drawings('closing', pens), side = (name, s, n) => ({ side: s, name, badge: null, col: '#ffffff', lost: { air: n, sea: 0, land: n }, all: 2 * n, left: 3 });
  for (const [k, l] of all) {
    if (k === 'carcosa') { assert.ok(!ends[k]); continue; }
    assert.ok(ends[k], k + ': a closing'); assert.ok(ends[k].still < ends[k].time, k);
    for (const sides of [[side('BDF', 'violet', 0)], [side('PALA', 'orange', 400), side('BDF', 'violet', 3)], [side('A', 'blue', 1), side('B', 'red', 0), side('C', 'neutral', 2)]]) {
      const o = { side: 'blue', kind: 'air' }; O.S = { look: l, units: [{ o, sx: 5, sy: 5, rnd: 0.5 }], info: { result: { title: 'A QUIET DAY', map: '', long: '1:00', sides, alive: new Set([o]) } } }; said.length = 0;
      for (let t = 0; t <= ends[k].time; t += 0.1) ends[k].over(g, t);
      for (const s of sides) assert.ok(said.some((x) => x.includes(s.name)), k + ' names ' + s.name);
      const [full, go] = ends[k].wait, at = (t) => { said.length = 0; ends[k].over(g, t); return said.join('|'); };   // it waits with everything there, and goes on from the same picture
      assert.ok(full < go && go < ends[k].time, k); for (const s of sides) assert.ok(at(full).includes(s.name), k + ' waits with ' + s.name); assert.strictEqual(at(full), at(go), k);
      assert.ok(!said.some((x) => /VICTORY|DEFEAT|WINNER|\bWON\b/i.test(x)), k + ': nobody is said to have won');
    }
  }
});

test('every look has an end of a briefing of its own, that says so, with every phase, whatever the plan', () => {
  const said = [], fine = (o, k, v) => assert.ok(!(typeof v === 'number' && !Number.isFinite(v)) && !/NaN|undefined/.test(String(v)), k + ' ' + v), grad = { addColorStop(p, c) { assert.ok(p >= 0 && p <= 1 && !/NaN|undefined/.test(c), c); } };
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : /Gradient/.test(k) ? () => grad : (...a) => { for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), String(k)); return { width: 10 }; }), set(o, k, v) { fine(o, k, v); o[k] = v; return true; } });
  const clamp = (x) => Math.max(0, Math.min(1, x)), say = (c, s, x, y, o) => { fine(o, s, x + y); if (o.a > 0) said.push(s); return 10; };
  let ground = null; const pens = { O: { app: { relief: () => ground, terrain: () => null } }, TAU: Math.PI * 2, clamp, seg: (t, a, b) => clamp((t - a) / (b - a)), out: (x) => 1 - (1 - x) ** 3, inOut: (x) => x, over_: (x) => x, hash: () => 0.5, rgba: (c, a) => { assert.ok(c && Number.isFinite(a)); return 'rgba(0,0,0,' + a + ')'; }, W: () => 900, H: () => 600,
    text: say, line: say, label: say, facts: (c, P, x, y, o) => { fine(o, 'facts', x + y + o.w + o.high + o.px); P.facts.forEach(([k, v], i) => { if (o.a(i) > 0) said.push(k, v); }); return 1; }, factRows: (P, n) => Math.ceil(P.facts.length / n), emblem() {}, corners() {}, mono: (p) => p + 'px m', head: (p) => p + 'px h', ENDED: 'END OF BRIEFING' };
  const had = [w.Path2D, w.Carcosa]; w.document = { createElement: () => ({ getContext: () => g }) }; w.Path2D = class { moveTo() {} lineTo() {} closePath() {} }; w.Carcosa = Object.assign({}, had[1], { drapes() { return []; } });
  const FACTS = [['TARGETS', '2 AIR'], ['CLOUD', 'CLEAR'], ['WIND', 'CALM']], WHOLE = { units: [{ o: {}, at: [0, 0], ways: [[[0, 0], [0.1, 0.1]]], cat: 'aircraft', dead: true, name: 'VIPER' }], lines: [{ pts: [[0, 0], [0.1, 0], [0.1, 0.1]], kind: 'zone', name: 'Zone', col: '' }, { pts: [[0, 0], [0.1, 0]], kind: 'axis', name: '', col: '#fff' }] };
  pens.O.app.colour = () => '#fff'; const wire = w.Wire; w.Wire = { DEG: 111320 };
  try {
    const ends = Looks.drawings('ending', pens);
    for (const [k, l] of all) {
      assert.ok(ends[k], k + ': an ending');
      for (const phases of [[], ['ONLY'], ['HILLS'], ['A1', 'B2', 'C3', 'D4', 'E5', 'F6', 'G7']]) for (const a of [1, 0.4]) {
        ground = phases[0] === 'HILLS' ? { w: 3, h: 3, heights: [0, 0, 0, 0, 900, 0, 0, 40, 0] } : null;
        for (let t = 0; t <= 6; t += 0.1) { said.length = 0; ends[k](g, t, { title: 'NIGHT RAID', map: '', steps: 3, phases, facts: FACTS, whole: WHOLE, nos: phases.map((_, i) => (i === 5 ? '6\u201315' : String(i + 1))), by: '', s: 1, a, ui: l.ui, look: l }); }
        const it = said.join('|'); for (const x of ['END OF BRIEFING', 'NIGHT RAID', ...FACTS.flat(), ...phases]) assert.ok(it.includes(x), k + ' says ' + x);
      }
    }
  } finally { [w.Path2D, w.Carcosa] = had; delete w.document; w.Wire = wire; }
});

test("each look has its own objectives and its own clouds, and there's more cloud the worse the weather", () => {
  for (const f of ['mark', 'sky']) assert.strictEqual(new Set(all.map(([, l]) => l[f])).size, all.length, f);
  const v = { Looks, Wire: {}, console }; v.window = v; vm.createContext(v); vm.runInContext(read('js/sky.js'), v);
  const at = (x) => { const c = v.Sky.clouds(x); return [c.n, c.dark]; };
  assert.deepStrictEqual(at(0), [0, 0]); assert.deepStrictEqual(at(undefined), [0, 0]); assert.deepStrictEqual(at(0.5)[1], 0);
  for (let x = 0.1; x <= 1; x += 0.1) assert(at(x)[0] > at(x - 0.1)[0]);
  assert.strictEqual(at(1)[0], at(1)[1]); assert.deepStrictEqual(at(3), at(1));
  // called what the game's editor calls it
  assert.deepStrictEqual([0, 0.19, 0.26, 0.4, 0.54, 0.6, 0.66, 0.8, 1, undefined].map((x) => v.Sky.level(x)), ['Clear', 'Clear', 'Scattered cloud', 'Moderate cloud', 'Moderate cloud', 'Overcast', 'Overcast', 'Thunderstorm', 'Thunderstorm', 'Clear']);
});

test('lightning comes only in a storm, one strike at a time, often enough to notice and never a strobe', () => {
  const v = { Looks, Wire: {}, console }; v.window = v; vm.createContext(v); vm.runInContext(read('js/sky.js'), v); const { flash } = v.Sky, starts = [];
  let was = null;
  for (let t = 0; t < 3000; t += 0.05) {
    assert.strictEqual(flash(0.75, t), null);
    const f = flash(1, t); if (f) { assert(f.bright >= 0 && f.bright <= 1); if (!was || was.k !== f.k) starts.push(t); } was = f;
  }
  const gaps = starts.slice(1).map((t, i) => t - starts[i]), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  assert(Math.min(...gaps) > 1.7 && Math.max(...gaps) < 7.3 && mean > 4 && mean < 5, [Math.min(...gaps), Math.max(...gaps), mean].join());
  assert.strictEqual(flash(1, -1), null); assert.strictEqual(flash(1, undefined), null);
});

test('the tilted looks have solid clouds, with a shadow and lightning, and the flat ones make up none', () => {
  const skies = Looks.drawings('sky', {}), v = { Looks, Wire: { DEG: 111319.49, rgba: (h, a) => h + a }, console, innerWidth: 800, innerHeight: 600 }; v.window = v;
  let made = 0, stamped = 0;
  const pen = (count) => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : (...a) => { if (k === 'drawImage' && count) stamped++; for (const x of a) if (typeof x === 'number') assert(isFinite(x), k); }), set: (t, k, x) => { t[k] = x; return true; } });
  v.document = { createElement: () => { made++; const c = pen(false); return { width: 0, height: 0, getContext: () => c }; } };
  vm.createContext(v); vm.runInContext(read('js/sky.js'), v);
  for (const [k, l] of all) {
    const s = skies[l.sky];
    if (l.flat) {
      assert.strictEqual(typeof s, 'function', k); stamped = 0;
      v.Sky.draw({ ctx: pen(true), P: (lon, lat) => [400 + lon * 300, 300 - lat * 300, true], look: l, E: 0, map: {} }, { weather: 1, cloud: 1500 }, { size: [81920, 81920], since: 0, pitch: 0, fade: 1 });
      assert.strictEqual(stamped, 0, k);
      if (s.flash) assert(/^#[0-9a-f]{6}$/i.test(s.flash(l.ui)), k);
      let lights = 0;
      const c = pen(false), light = (weather, clock) => { lights = 0; c.fillRect = (...a) => { for (const x of a) assert(isFinite(x)); lights++; }; v.Sky.draw({ ctx: c, look: l, map: {} }, { weather }, { since: 0, clock, fade: 1 }); return lights; };
      assert(light(1, 0.1) > 0, k + ' lights its edges in a storm'); for (const [w, t] of [[0.7, 0.1], [1, -1], [1, 1], [1, 5], [1, undefined]]) assert.strictEqual(light(w, t), 0, k + ' once, when told');
      continue;   // (it marks the ground instead: below)
    }
    if (typeof s === 'function') continue;   // (CARCOSA's paper: engraved on it)
    assert(s.solid || (s.slice && s.layers > 1), k); assert.strictEqual(typeof s.shadow, 'function', k); assert(/^#[0-9a-f]{6}$/i.test(s.flash(l.ui)), k);
    let turn = 0; const env = { ctx: pen(true), P: (lon, lat, z) => [400 + lon * 300, 300 - lat * 200 - z / 200, true], look: l, E: 2, raised: true, gh: () => 100, map: { getBearing: () => turn } };
    const go = (since, clock = -1) => v.Sky.draw(env, { weather: 1, cloud: 1500, wind: 5, windFrom: 90 }, { size: [81920, 81920], since, clock, pitch: 0.9, fade: 1 });
    stamped = 0; go(0); assert(stamped > 60, k + ' draws clouds and shadows');
    let hit = 0; while (!v.Sky.flash(1, hit)) hit += 0.1;
    const calm = stamped; stamped = 0; go(0, hit); assert.strictEqual(stamped, calm + 1, k + ' lights one cloud');
    const cut = v.Sky.THIN; assert(cut > 0.5 && cut < 1);   // (thinned behind units, not gone)
    made = 0; go(10); assert.strictEqual(made, 0, k + ' makes nothing new as it plays');
    for (turn = 40; turn < 60; turn += 5) { stamped = 0; go(10); assert(stamped > 60); }
    assert.strictEqual(made, 0, k + ' draws over what it has when turned');
  }
  assert.strictEqual(all.filter(([, l]) => typeof skies[l.sky] === 'object').length, 5);
});

test('a solid cloud is made big, medium and small, in every look that asks for it', () => {
  const skies = Looks.drawings('sky', {}), seen = [], v = { Looks: Object.assign({}, Looks, { drawings: () => ({ probe: { layers: 9, flash: () => '#ffffff', shadow() {}, slice(c, S) { seen.push(S.puffs.map((p) => [...p])); } } }) }), Wire: { DEG: 111319.49, rgba: (h, a) => h + a }, console, innerWidth: 800, innerHeight: 600 }; v.window = v;
  const pen = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, x) => { t[k] = x; return true; } });
  v.document = { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) }; vm.createContext(v); vm.runInContext(read('js/sky.js'), v);
  v.Sky.draw({ ctx: pen, P: (lon, lat, z) => [400 + lon * 300, 300 - lat * 200 - z / 200, true], look: { sky: 'probe', ui: { bg: '#000000', ui: '#ffffff' } }, E: 2, raised: true, gh: () => 100, map: { getBearing: () => 0 } }, { weather: 0.5, cloud: 1500 }, { size: [81920, 81920], since: 0, pitch: 0.9, fade: 1 });
  assert(seen.length >= 9 && seen.length % 9 === 0);
  const had = [0, 0, 0];   // (big clouds, medium and small: a smaller one's made only of the smaller lobes)
  for (let i = 0; i < seen.length; i += 9) {   // each cloud, by its nine cuts: the widest each of its sizes gets
    const cuts = seen.slice(i, i + 9).flat(), size = Math.min(...cuts.map((p) => p[3])); had[size]++;
    for (const [x, y, r] of cuts) assert(Math.hypot(x, y) + r < 110 * [1.07, 0.64, 0.38][size], 'it fits its picture');
    if (size) continue;
    const most = [0, 1, 2].map((n) => Math.max(...cuts.filter((p) => p[3] === n).map((p) => p[2])));
    assert(most[0] > most[1] * 1.25 && most[1] > most[2] * 1.7, most.join());
    for (const p of cuts) assert(p[4] >= -1 && p[4] <= 1);
    assert(seen[i + 8].length && seen[i + 8].every((p) => p[3] !== 1), 'the big one is the tallest');
  }
  assert(had.every((n) => n > 1), 'and there are clouds of all three sizes: ' + had);
  assert.deepStrictEqual(Object.keys(skies).filter((k) => skies[k].even), ['facets']);
});

test('the flat looks mark the ground as high as the cloud, traced right, each its own way', () => {
  const w = 40, h = 30, heights = new Float32Array(w * h), bump = (x, y, top, r) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) heights[j * w + i] = Math.max(heights[j * w + i], top * (1 - Math.hypot(i - x, j - y) / r)); };
  bump(10, 14, 1200, 9); bump(0, 29, 900, 8); bump(30, 10, 520, 8);   // (the second runs off the map's corner)
  const R = { w, h, heights }, m = { size: [40000, 30000] }, bdf = Looks.get('bdf'); let drew = [];
  const pen = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => { drew.push(k); for (const x of a) if (typeof x === 'number') assert(isFinite(x), k); if (k === 'getTransform') return { a: 1, b: 0 }; if (k === 'createPattern') return { setTransform: (m) => { for (const x of Object.values(m)) assert(isFinite(x)); } }; if (k === 'getImageData') return { data: new Uint8ClampedArray(a[2] * a[3] * 4).fill(255) }; }), set: (t, k, x) => { t[k] = x; return true; } });
  const v = { document: { createElement: () => ({ getContext: () => pen }) }, Looks, Wire: { DEG: 111319.49, smooth: (r) => r.heights, rgba: (c, a) => c + a }, Path2D: class { moveTo() {} lineTo() {} closePath() {} }, console, innerWidth: 800, innerHeight: 600 }; v.window = v;
  vm.createContext(v); vm.runInContext(read('js/sky.js'), v); const S = v.Sky;
  const rings = S.reach(R, m, 500);
  assert.strictEqual(rings.length, 2);   // (the third hill's tip over 500 m is a speck)
  assert.strictEqual(S.reach(R, m, 1500).length, 0); assert.strictEqual(S.reach(R, m, 500), rings);
  // each point of the grid is inside the rings if it's that high, and only then
  const inside = (x, y) => rings.reduce((n, g) => { for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > y) !== (g[j + 1] > y) && x < (g[j] - g[i]) * (y - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) n++; return n; }, 0) % 2 === 1;
  for (let j = 0; j < h; j++) for (let i = 0; i < 22; i++) assert.strictEqual(inside(i, j + 1e-6), heights[j * w + i] >= 500, i + ',' + j);
  const P = (lon, lat) => [400 + lon * 300, 300 - lat * 300, true], flat = all.map(([, l]) => l).filter((l) => l.flat), ways = new Set();
  const go = (l, cloud) => { drew = []; S.mark(pen, l, { cloud, weather: 0.5 }, { R, m, P }); return drew.join(); };
  assert.strictEqual(flat.length, 4);
  for (const l of flat) {
    ways.add(go(l, 500)); assert.strictEqual(go(l, 1500), ''); assert.strictEqual(go(l, undefined), '');
    assert(S.high(l, { weather: 0.5 })); assert.strictEqual(S.high(l, { weather: 0 }), null); assert.strictEqual(S.high(l, null), null);
    const { say } = S.STYLES[l.sky]; if (!say) continue;   // (in its own words: only what there is)
    const all_ = say({ much: '80%', cloud: '500 M', wind: '082° 5 M/S', name: 'OVERCAST' }), few = say({ much: '80%', cloud: '', wind: '', name: 'OVERCAST' });
    assert.strictEqual(all_.rows.filter(Boolean).length, 3); assert.strictEqual(few.rows.filter(Boolean).length, 1); assert(few.rows.join().includes('OVERCAST')); assert(all_.head.includes('80%') && all_.rows.join().includes('082°') && all_.ground.includes('500 M'));
  }
  assert(!ways.has('') && ways.size === 4, 'each its own way');
  assert.strictEqual(S.high(all.map(([, l]) => l).find((l) => !l.flat), { weather: 1 }), null);
});

test("a look's own things are in its own file: the shared ones don't ask which look it is", () => {
  const shared = ['js', 'css'].flatMap((d) => fs.readdirSync(path.join(__dirname, '..', d)).map((f) => d + '/' + f)).filter((f) => /\.(js|css)$/.test(f) && f !== 'js/sign.js');   // (sign.js is CARCOSA's way in)
  for (const f of shared) for (const [k] of all) {
    const text = read(f); assert(!text.includes('data-look=' + k), f + ' styles ' + k);
    if (k !== 'tactical') assert(!new RegExp("(look|LOOK)\\w*(\\.look)? ?[!=]==? ?'" + k + "'").test(text), f + ' asks for ' + k);   // (TACTICAL's the one you start with)
  }
});

test("every look has a title for a new phase, which says what's ended and fits a long name", () => {
  const said = [], clamp = (x) => Math.max(0, Math.min(1, x)), grad = { addColorStop(p, c) { assert.ok(p >= 0 && p <= 1 && !/NaN|undefined/.test(c), c); } };
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : /Gradient/.test(k) ? () => grad : (...a) => { for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), String(k)); return { width: 10 }; }), set(o, k, v) { assert.ok(!/NaN|undefined/.test(String(v)), String(k) + ' ' + v); o[k] = v; return true; } });
  class Path2D { constructor() { return new Proxy({}, { get: () => () => {} }); } }
  const src = read('js/opening.js'), i = src.indexOf('  function words(g, P, x'), j = src.indexOf('  const PHASES =', i);
  const text = (c, s, x, y, o) => { assert.ok(!/NaN|undefined/.test(s + x + y + o.font + o.col + o.a), s); said.push(s); };
  const words = vm.runInNewContext(src.slice(i, j) + '; words', { W: () => 1000, text });
  const pens = { TAU: Math.PI * 2, clamp, seg: (t, a, b) => clamp((t - a) / (b - a)), out: (x) => 1 - (1 - x) ** 3, inOut: (x) => x, over_: (x) => x, hash: () => 0.5, rgba: (c, a) => { assert.ok(c && Number.isFinite(a)); return 'rgba(0,0,0,' + a + ')'; }, W: () => 1000, H: () => 700, text, emblem() {}, corners() {}, mono: (p) => p + 'px m', head: (p) => p + 'px h', words };
  w.Path2D = Path2D;
  const all_ = Looks.drawings('phase', pens);
  for (const [k, l] of all) {
    assert.ok(all_[k], k + ': a title');
    for (const was of [null, { n: 1, name: 'INGRESS' }]) for (const s of [0.55, 1.4]) {
      for (let t = 0; t <= 2.4; t += 0.05) { said.length = 0; all_[k](g, t, { n: 2, of: 3, name: 'STRIKE', was, y: 300, h: 180 * s, s, k: clamp(t / 0.45), a: 1 - clamp((t - 1.9) / 0.4), ui: l.ui, look: l }); if (t > 1.3 && t < 1.9) assert.ok(said.includes('STRIKE') && said.some((x) => x.includes('INGRESS')) === !!was, k + ' at ' + t); }
    }
  }
});

test('an objective keeps its bracket and its plate where they are as the camera moves, till it is clearly otherwise', () => {
  const src = read('js/tools.js'), i = src.indexOf('  function crowd(seen, d, was) {'), j = src.indexOf('  function drawTargets(', i), { crowd, plated } = vm.runInNewContext(src.slice(i, j) + '; ({ crowd, plated })');
  const fresh = () => ({ under: new Map(), main: null, numbered: new Set(), plate: {} }), d = 13;
  const run = (was, spots) => { const m = crowd(spots.map(([k, x, y]) => ({ k, x, y })), d, was); return plated(m, d, 90, was).map((q) => q.k).join() + ' of ' + m.map((q) => q.k).join(''); };
  // two at the very edge of crowding, with a third: a pixel's rounding either way
  for (const first of [12.9, 13.1]) { const was = fresh(), seen = new Set(); for (let n = 0; n < 40; n++) seen.add(run(was, [['a', 0, 0], ['b', n ? 13 + (n % 2 ? 0.4 : -0.4) : first, 0], ['c', 6, 30]])); assert.ok(seen.size <= 2, [...seen].join(' | ')); }
  const was = fresh(); run(was, [['a', 0, 0], ['b', 5, 0]]);
  assert.strictEqual(run(was, [['a', 0, 0], ['b', 18, 0]]), 'a of a'); assert.strictEqual(run(was, [['a', 0, 0], ['b', 25, 0]]), 'a of ab');   // (apart in the end)
  const w2 = fresh(); assert.strictEqual(run(w2, [['a', 0, 0], ['b', 40, 0], ['c', 80, 0]]), 'b of abc'); assert.strictEqual(run(w2, [['b', 40, 0], ['c', 80, 0], ['e', 700, 0], ['f', 720, 0], ['g', 740, 0]])[0], 'e');   // (its middle's gone somewhere else)
});

test('an opening with words in it stays long enough for them to be read, and longer for a longer title', () => {
  const o = { addEventListener() {}, performance: { now: () => 0 }, Looks, Wire: {}, console }; o.window = o; vm.createContext(o); vm.runInContext(read('js/opening.js'), o);
  const scenes = Looks.drawings('opening', {}), I = { title: 'OPERATION DUST CURTAIN', map: 'HEARTLAND', steps: 6 }, B = { top: 'A', title: 'B', by: 'C', cast: ['D', 'E F'], foot: 'G', end: 'H' };
  for (const [k, sc] of Object.entries(scenes)) {
    const r = sc.read; if (!r) continue;
    assert(r.since <= r.from && r.from < r.to && r.to <= (r.till || r.to) && r.to < sc.time, k);
    const s = { scene: sc, info: Object.assign({ bill: B }, I), units: [1, 2] }, long = o.Opening.reading(s), up = r.from - r.since + long + (r.till || r.to) - r.to;
    const words = r.text(s.info, s).split(/\s+/).length; if (r.most) assert(long <= r.most, k); else assert(up >= Math.min(8, words / 5) - 0.01, k + ': ' + words + ' words in ' + up);
    let was = -0.01; for (let t = 0; t < sc.time + 12; t += 0.05) { const at = o.Opening.paced(r, long, t); assert(at > was && at - was < 0.0501, k + ': never back, nor in jumps'); was = at; }
    assert(sc.time + long - (r.to - r.from) < 15, k + ': nor for ever');
  }
  const c = scenes.carcosa, of = (title) => o.Opening.reading({ scene: c, info: { title, map: 'X', steps: 1 }, units: [] });
  assert(of('A LONG NAME FOR A RAID') > of('RAID')); for (const k of ['flat', 'bdf', 'pala']) assert.strictEqual(scenes[k].read, undefined, k);   // (nothing to read, or a loading screen that's to go quickly)
});

test("a plan is a rehearsal, and a recording the performance", () => {
  const l = Looks.get('carcosa'); Carcosa.dress(l, 0, 0, 0, true); const p = l.kicker; Carcosa.dress(l, 0, 0, 0, false); assert.notStrictEqual(p, l.kicker);
});

test("TACTICAL's mark on a hit lies flat on the table", () => {
  const cell = Looks.drawings('hit', { CORNERS: [], SIDEWAYS: [] }).cell, was = w.Path2D;
  w.Path2D = class { moveTo() {} lineTo() {} closePath() {} };
  const reach = (o) => {
    let x = 0, y = 0;
    for (const f of [0, 0.3, 0.7, 1]) { const add = (a, b) => { x = Math.max(x, Math.abs(a)); y = Math.max(y, Math.abs(b)); }; cell({ moveTo: add, lineTo: add }, 1, f, 0, false, o); }
    return [x, y];
  };
  try {
    const one = reach({ lie: 0.57 }); assert(one[1] < one[0] * 0.75, 'flat: ' + one);
  } finally { w.Path2D = was; }
});

test('every emblem is drawn, as plain paths on the same square (nothing else in the file is read)', () => {
  const keys = read('js/emblems.js').match(/KEYS = \[(.*?)\]/)[1].match(/\w+/g);
  assert(['boscali', 'primeva', 'kramenka'].every((k) => keys.includes(k)));
  for (const k of keys) {
    const svg = read('emblems/' + k + '.svg');
    assert.match(svg, /viewBox="0 0 120 120"/, k); assert.match(svg, /<path d="M/i, k); assert.doesNotMatch(svg, /transform|<(g|polygon|rect|circle|use)\b/, k);
  }
});
