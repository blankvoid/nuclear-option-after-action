/* Making a briefing from a mission, and sharing it (plan.js, links.js, tools.js, app.js), with
 * plans.test.js's stand-in for the page. Run: node --test tests/briefing.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const src = read('tests/plans.test.js'), { page, plan, wait } = new Function('require', '__dirname', src.slice(0, src.indexOf("\ntest('")) + '\nreturn { page, plan, wait };')(require, __dirname);
const plain = (v) => JSON.parse(JSON.stringify(v));
const jet = (id, o = {}) => Object.assign({ id, type: 'jet', side: 'Violet', label: id.toUpperCase(), lon: 0, lat: 0, agl: 1000, hdg: 0 }, o);
const BRIEF = { id: 'raid', name: 'Raid', custom: true, side: 'Boscali', description: 'Take the airfield.\nThen hold it.', env: { time: 6, junk: 'x' }, start: [{ type: 'jet', at: [1, 2] }], messages: ['Later on'], routes: [[1]],
  objectives: [{ id: 'o1', name: 'Take it', type: 'CaptureAirbase', faction: 'Boscali', spots: [{ base: 'b1' }, { at: [1000.4, 2000], r: 500, unit: 'SECRET UNIT', type: 'SAM' }] }, { id: 'o2', name: 'THEIR AIM', faction: 'Primeva', spots: [] }, { id: 'o3', name: 'HIDDEN AIM', faction: 'Boscali', hidden: true, spots: [] }],
  bases: [{ id: 'b1', name: 'Feldspar', faction: 'Primeva', at: [1000, 2000], r: 900, capturable: true }] };

test('a step put between two keeps what was there up to the one before it', async () => {
  const w = page(); await wait(5);
  await w.open(plan({ tokens: [jet('a', { until: 's1' }), jet('b'), jet('c', { until: 's2' })], lines: [{ pts: [[0, 0], [1, 1]], kind: 'axis', until: 's1' }] })); await wait(5);
  w.element('pl-addstep').onclick();
  const p = w.Plan.copyFor('Boscali'), at = (id) => p.steps.findIndex((s) => s.id === id);
  assert.equal(p.steps.length, 3);
  assert.deepStrictEqual(plain(p.tokens.map((t) => (t.until ? at(t.until) : -1))), [1, -1, 2]);
  assert.equal(at(p.lines[0].until), 1);
});

test("a custom mission's briefing goes with the plan, and one side's copy has only what's theirs", async () => {
  const w = page(); await wait(5);
  w.Game.missions = () => ({ raid: BRIEF });
  await w.open(plan({ mission: 'Raid', side: 'Boscali' })); await wait(5);
  const ours = plain(w.Plan.copyFor('Boscali').brief), theirs = JSON.stringify(w.Plan.copyFor('Primeva').brief);
  assert.deepStrictEqual(ours.objectives.map((o) => o.name), ['Take it']);
  assert.equal(ours.description, BRIEF.description);
  assert.deepStrictEqual(ours.env, { time: 6 });
  for (const no of ['Take it', 'HIDDEN', 'Take the airfield']) assert.ok(!theirs.includes(no), no);
  for (const no of ['SECRET UNIT', 'Later on', 'THEIR AIM', 'HIDDEN']) assert.ok(!JSON.stringify(ours).includes(no), no);
  // through a link, and on a computer without the mission
  const link = await w.PlanLink.pack(w.Plan.copyFor('Boscali')), got = await w.PlanLink.read(new URL(link).hash);
  assert.deepStrictEqual(plain(got.brief), ours);
  const v = page(); await wait(5); await v.open(plain(got)); await wait(5);
  const b = v.Plan.brief();
  assert.equal(b.objectives[0].spots[0].base, 'b1'); assert.equal(b.bases[0].name, 'Feldspar'); assert.ok(Array.isArray(b.messages) && Array.isArray(b.routes));
  // the game's own missions come with the game
  w.Game.missions = () => ({ raid: Object.assign({}, BRIEF, { custom: false }) });
  assert.equal(w.Plan.copyFor('Boscali').brief, undefined);
});

test('a briefing from anyone has only what a briefing can', () => {
  const w = page(), b = w.PlanLink.brief;
  assert.equal(b('x'), undefined); assert.equal(b({ objectives: [null, 5, {}] }), undefined);
  const o = plain(b({ evil: 1, side: '__proto__', objectives: [{ id: 'a', spots: [{ at: ['x', 1] }, { at: [1, 1e99] }, { at: [1, 2], r: -4, evil: 1 }], evil: 1 }], bases: [{ id: 'q' }] }));
  assert.deepStrictEqual(o, { objectives: [{ id: 'a', name: '', type: '', faction: '', spots: [{ at: [1, 2] }] }], bases: [], env: {} });
});

test("a step's notes are kept, go in a link with their lines, and stay out of one side's copy", async () => {
  const w = page(), L = w.PlanLink; await wait(5);
  const p = plan({ steps: [{ id: 's1', title: 'Start', notes: 'Fuel first.\nThen go, "low".' }, { id: 's2', title: '' }] });
  assert.deepStrictEqual(plain((await L.read(new URL(await L.pack(p)).hash)).steps.map((s) => s.notes || '')), ['Fuel first.\nThen go, "low".', '']);
  assert.equal(L.clean(plan({ steps: [{ id: 's1', notes: 'x'.repeat(5000) }] })).steps[0].notes.length, 600);
  await w.open(p); await wait(5);
  assert.equal(w.Plan.copyFor('Boscali').steps[0].notes, undefined);
  // a plan with none of the new things makes the link it always did
  assert.ok((await L.pack(plan())).length < (await L.pack(p)).length);
});

test('choosing another drawing tool lets go of the drawing picked, so its colour stays', () => {
  const t = read('js/tools.js'), cut = (a, b) => { const i = t.indexOf('\n  ' + a), j = t.indexOf('\n  ' + b, i); assert.ok(i >= 0 && j > i, a); return t.slice(i, j); };
  const zone = { kind: 'zone', color: 'orange' }, saved = {};
  const w = vm.runInNewContext('let tool = null, axisColour = "ink", touched, many = []; const picked = () => many.length ? many : touched ? [touched] : [], setPicks = (l) => { many = l.length > 1 ? l : []; touched = l[0] || null; }, stop = () => { tool = null; }, save = () => {}, mark = () => {};' +
    cut('function recolour(', 'function rename(') + cut('function pick(v)', 'function stop()') + '\n({ recolour, pick, picks: setPicks, at: () => [tool, axisColour, touched] })', { app: { store: { set: (k, v) => { saved[k] = v; } } }, window: {}, Plan: { active: () => true }, $: () => ({}) });
  w.picks([zone]); w.recolour('violet');
  assert.equal(zone.color, 'violet'); assert.equal(w.at()[1], 'ink');   // (picked with no tool: only it changes)
  w.pick('axis'); assert.equal(w.at()[2], null);
  w.recolour('orange'); assert.equal(zone.color, 'violet'); assert.equal(w.at()[1], 'orange');
  w.picks([zone]); w.recolour('ink'); assert.ok(!('color' in zone));
});

test("a passing message doesn't move the unit list, nor does one while presenting squash it", () => {
  const a = read('js/app.js'), i = a.indexOf('  let rosterTop = 0;'), els = { status: { offsetTop: 16, offsetHeight: 80 }, bar: { offsetTop: 800, offsetHeight: 50 }, roster: { style: {} } };
  const fit = vm.runInNewContext(a.slice(i, a.indexOf("addEventListener('resize', fitRoster)", i)) + '\nfitRoster', { $: (id) => els[id], Math });
  fit(); const at = plain(els.roster.style);
  els.status.offsetHeight = 18; fit('SAVED'); assert.deepStrictEqual(plain(els.roster.style), at);
  els.bar = { offsetTop: 0, offsetHeight: 0 }; fit(); assert.deepStrictEqual(plain(els.roster.style), at);
  els.bar = { offsetTop: 800, offsetHeight: 50 }; fit(); assert.equal(els.roster.style.top, '64px');
});

test("COPY puts another beside what's picked, as it stands at the step, and leaves the first alone", async () => {
  const w = page(); await wait(5);
  await w.open(plan({ tokens: [jet('a', { label: 'VIPER 1', see: 'Boscali' })] })); await wait(5);
  w.state.selected = w.recorded()[0];
  w.element('pl-copy').onclick();
  const t = plain(w.Plan.copyFor('Boscali').tokens);
  assert.deepStrictEqual(t.map((x) => [x.label, x.agl, x.lon > 0]), [['VIPER 1', 1000, false], ['VIPER 2', 1000, true]]);
});

test('whatever a key does while the panels are hidden, a button does too', () => {
  const html = read('index.html'), css = read('css/app.css');
  assert.match(html, /id="barebtn"/); assert.ok(!/body\.bare #barebtn[^{]*\{ display: none/.test(css));
  for (const id of ['pn-back', 'pn-on', 'pn-notes', 'pn-full', 'pn-end']) assert.ok(read('js/plan.js').includes('id="' + id + '"'), id);
});

test("SEE VIEW is there for a step with a view of its own, and lets go of what's followed", async () => {
  const w = page(), view = { c: [0.1, 0.2], z: 9, p: 0, b: 0, w: 1000, h: 800 }; await wait(5);
  await w.open(plan({ steps: [{ id: 's1', title: '', view }, { id: 's2', title: '' }] })); await wait(5);
  assert.equal(w.element('pl-seeview').hidden, false);
  w.state.follow = true; w.element('pl-seeview').onclick(); assert.equal(w.state.follow, false);
  w.element('pl-noview').onclick(); assert.equal(w.element('pl-seeview').hidden, true);
});

test("a drawing done puts its tool away and stays picked; the unit followed over a replay stays too", () => {
  const t = read('js/tools.js'), cut = (a, b) => { const i = t.indexOf('\n  ' + a), j = t.indexOf('\n  ' + b, i); assert.ok(i >= 0 && j > i, a); return t.slice(i, j); };
  for (const planning of [true, false]) {
    let let_go = 0, saved = 0;
    const w = vm.runInNewContext('let tool = "axis", axisColour = "violet", drawing = {}, edit = null, nodePick = 3, picks = [], lines = []; const setPicks = (l) => { picks = l; nodePick = -1; }, stamp = (L) => L, save = () => saved(), mark = () => {};' +
      cut('function finish(L)', 'function stop()') + '\n({ finish, pen: (d) => { tool = "pen"; drawing = d; finishPen(); }, at: () => [tool, drawing, picks, lines.length] })', { app: { select: () => { let_go++; } }, Plan: { active: () => planning }, saved: () => { saved++; } });
    const L = { kind: 'axis', pts: [[0, 0], [1, 1]] };
    w.finish(L); assert.deepStrictEqual(plain(w.at()), [null, null, [L], 1]); assert.equal(saved, 1); assert.equal(let_go, planning ? 1 : 0);
    w.pen({ pts: [[0, 0], [1, 1]] }); assert.equal(w.at()[0], null); assert.equal(w.at()[2][0].color, 'violet');
    w.pen({ pts: [[0, 0]] }); assert.equal(w.at()[0], 'pen'); assert.equal(w.at()[3], 2);   // (one point isn't a line)
  }
});

test('a unit destroyed at its last step is a loss, one only gone is not, and links, files and copies keep which', async () => {
  const w = page(); await wait(5);
  const p = plan({ steps: [{ id: 's1', title: '' }, { id: 's2', title: '' }, { id: 's3', title: '' }], tokens: [jet('a', { until: 's1', dead: true }), jet('b', { until: 's1' }), jet('c', { until: 's1', dead: true, lon: 1 }), jet('d', { until: 's3', dead: true }), jet('e', { dead: true })] });
  await w.open(p); await wait(5);
  const of = (id) => w.state.rec.objects.find((o) => o.planTok.id === id);
  assert.ok(of('a').destroyedAt > 0 && of('a').destroyedAt < of('c').destroyedAt && of('c').destroyedAt < 5);   // (one after another)
  for (const id of ['b', 'd', 'e']) assert.equal(of(id).destroyedAt, null, id);   // (gone; still there at the end; never gone)
  assert.ok(of('b').t1 < 60);
  const got = await w.PlanLink.read(new URL(await w.PlanLink.pack(p)).hash);
  assert.deepStrictEqual(plain(got.tokens.map((t) => !!t.dead)), [true, false, true, true, false]);
  assert.deepStrictEqual(plain(w.Plan.copyFor('Boscali').tokens.slice(0, 2).map((t) => !!t.dead)), [true, false]);
  // a plan with none makes the link it always did
  const q = plan({ tokens: [jet('a', { until: 's1' })] }); assert.equal(await w.PlanLink.pack(q), await w.PlanLink.pack(Object.assign({}, q, { tokens: [Object.assign({}, q.tokens[0], { dead: false })] })));
  for (const f of fs.readdirSync(path.join(ROOT, 'plans/demos'))) for (const t of JSON.parse(read('plans/demos/' + f)).tokens) assert.ok(!t.dead || (t.until && t.side !== 'Grey'), f);
});

test('one a nuclear strike reaches at the next step goes as the wave gets there', async () => {
  const w = page(); await wait(5);
  const g = { console, performance, Looks: { drawings: () => ({}) } }; g.window = g; vm.runInNewContext(read('js/blasts.js'), g); w.Blasts = g.Blasts;
  await w.open(plan({ tokens: [jet('near', { until: 's1', dead: true, agl: 0, lon: 0.005 }), jet('far', { until: 's1', dead: true, agl: 0, lon: 3 }), jet('n', { type: 'plan.nuke20', from: 's2', until: 's2', agl: 0 })] })); await wait(5);
  const at = (id) => w.state.rec.objects.find((o) => o.planTok.id === id).destroyedAt, b = g.Blasts.find(w.state.rec)[0];
  assert.ok(b && at('near') >= b.t && at('near') <= b.t + b.took, 'near ' + at('near'));
  assert.ok(at('far') < 5, 'far ' + at('far'));
});

test('the ground is drawn again once the map has taken a new size', () => {
  assert.match(read('js/app.js'), /map\.on\('resize', \(\) => \{ groundSig = '';/);
});

test("a plan from a mission file keeps its objectives, for when the file can't be read again", async () => {
  const w = page(); await wait(5);
  const m = Object.assign({}, BRIEF, { map: 'terrain1', phases: null }); w.Game.missions = () => ({ raid: m }); w.Game.addMission = () => m;
  await w.Plan.importFile({ name: 'Raid.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  w.Game.missions = () => ({});   // (the page opened again)
  const b = w.Plan.brief();
  assert.ok(b, 'no objectives kept'); assert.ok(b.objectives.some((o) => o.name === 'Take it') && b.objectives.some((o) => o.name === 'THEIR AIM'));
  // and one side's copy still has only its own
  assert.ok(!JSON.stringify(w.Plan.copyFor('Boscali').brief).includes('THEIR AIM'));
});

test('a mission with hundreds of objectives keeps them all', () => {
  const w = page(), many = Array.from({ length: 620 }, (_, i) => ({ id: 'o' + i, name: 'Gate ' + i, type: 'ReachWaypoints', faction: 'Primeva', spots: [{ at: [i, 0], r: 500 }] }));
  assert.equal(w.PlanLink.brief({ objectives: many }).objectives.length, 620);
});
