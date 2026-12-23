/* How plans are kept, opened and shared (plan.js, store.js), with a stand-in for the page,
 * the server and the map. Run: node --test tests/plans.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..');

// an element that takes whatever is done to it
function element() {
  const kept = { value: '', textContent: '', innerHTML: '', hidden: true, children: [], dataset: {}, tagName: 'DIV', style: { setProperty() {}, removeProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, options: [], isConnected: true,
    querySelectorAll: () => [], contains: () => false, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
  return new Proxy(kept, { get: (t, k) => (k in t ? t[k] : k === 'querySelector' || k === 'closest' ? () => element() : () => element()), set: (t, k, v) => { t[k] = v; return true; } });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// a browser (its storage) and a server (its files), either of which can be carried over to the next page
function page({ kept = new Map(), files = new Map(), room = Infinity, others = [] } = {}) {
  const said = [], els = new Map(), on = {};
  const w = { console, setTimeout, clearTimeout, performance, URL, TextEncoder, TextDecoder, Blob, Map, Set, encodeURIComponent, decodeURIComponent,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, confirm: () => true, prompt: () => null, getSelection: () => '', innerWidth: 1000, innerHeight: 800,
    location: { pathname: '/' }, history: { replaceState() {} } };
  w.window = w;
  w.addEventListener = (n, f) => { (on[n] = on[n] || []).push(f); };
  w.document = { getElementById: (id) => { if (!els.has(id)) els.set(id, element()); return els.get(id); }, createElement: element, body: element(), activeElement: null, querySelector: () => element(), addEventListener() {} };
  w.localStorage = {
    getItem: (k) => (kept.has(k) ? kept.get(k) : null), removeItem: (k) => { kept.delete(k); tell(k, null); }, key: (i) => [...kept.keys()][i], get length() { return kept.size; },
    setItem: (k, v) => { if (v.length > w.room) throw new Error('QuotaExceededError'); kept.set(k, String(v)); tell(k, String(v)); },
  };
  w.room = room;
  const tell = (key, newValue) => { for (const o of others) if (o !== w) for (const f of o.heard()) f({ key, newValue }); };   // (as a browser does: the other tabs)
  w.heard = () => on.storage || [];
  others.push(w);
  w.up = true;
  w.fetch = async (url, o = {}) => {
    if (!w.up) throw new Error('no server');
    const u = new URL(url, 'http://x/'), q = (k) => u.searchParams.get(k), ok = (status, v) => ({ ok: status === 200, status, json: async () => v });
    if (u.pathname === '/api/plans') return ok(200, { plans: [...files].map(([file, t]) => { const p = JSON.parse(t); return { file, id: p.id, title: p.title, map: p.map, n: p.tokens.length, modified: p.modified }; }), demos: [] });
    if (u.pathname === '/api/plan') { const p = JSON.parse(o.body), was = files.get(q('file')); if (was && JSON.parse(was).id !== p.id) return ok(409, {}); files.set(q('file'), o.body); if (q('was')) files.delete(q('was')); return ok(200, {}); }
    if (u.pathname === '/api/plan/delete') { files.delete(q('file')); return ok(200, {}); }
    const f = files.get(decodeURIComponent(u.pathname.slice(7)));
    return f ? ok(200, JSON.parse(f)) : ok(404, {});
  };
  w.Game = { ready: () => true, maps: () => ({ terrain1: { key: 'Terrain1', name: 'HEARTLAND' } }), names: () => ({ jet: { name: 'Jet', kind: 'aircraft' } }), missions: () => ({}), statsOf: () => null };
  let lines = [];
  vm.createContext(w);
  for (const f of ['store.js', 'acmi.js', 'plan.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
  const state = { t: 0, rec: null, group: [], selected: null }, store = Object.assign({}, w.Store);
  w.Opening = { on: () => false, start() {}, stop() {} };
  w.Tools = { active: () => false, tool: () => null, lines: () => lines, picked: () => [], stop() {}, stepChanged() {}, letGo() {}, saveLines: () => store.set(state.rec.linesKey, lines) };
  const openRec = async (rec) => { state.rec = rec; lines = store.get(rec.linesKey, []); };
  const app = new Proxy({ state, store, openRec, map: element(), say: (m) => said.push(m), groundAt: () => 0, seek: (t) => { state.t = t; }, squadUnits: () => [], squadOf: () => null, sizeClass: () => 1, loading: () => false, bases: () => [], select() {} },
    { get: (t, k) => (k in t ? t[k] : () => null) });
  w.Plan.init(app);
  return Object.assign(w, { said, files, kept, store, element: (id) => w.document.getElementById(id), others,
    open: (p) => w.Plan.importFile({ name: 'x.plan.json', text: async () => JSON.stringify(p) }),
    recorded: () => state.rec.objects, draw: (L) => { lines.push(L); w.Tools.saveLines(); }, lines: () => lines,
    fire: (n) => { for (const f of on[n] || []) f({}); } });
}
const plan = (o = {}) => Object.assign({ id: 'p1', title: 'Strike', map: 'terrain1', created: '2026-12-22T00:00:00Z', steps: [{ id: 's1', title: '' }, { id: 's2', title: '' }],
  tokens: [{ id: 'a', type: 'jet', side: 'Violet', label: 'VIPER 1', lon: 0, lat: 0, agl: 1000, hdg: 0 }] }, o);
const onFile = (w, name) => JSON.parse(w.files.get(name + '.plan.json'));

test('another version of a plan you have opens beside it', async () => {
  const w = page(); await wait(5);
  await w.open(plan()); await wait(5);
  await w.open(plan({ tokens: [] })); w.Plan.leave(true); await wait(20);
  assert.strictEqual(onFile(w, 'Strike').tokens.length, 1);
  assert.strictEqual(onFile(w, 'Strike copy').tokens.length, 0);
  await w.open(onFile(w, 'Strike')); w.Plan.leave(true); await wait(20);   // the same one again: no third
  assert.strictEqual(w.files.size, 2);
});

test('an edit just before leaving reaches the file', async () => {
  const w = page(); await wait(5);
  await w.open(plan()); await wait(5);
  w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);
  assert.deepStrictEqual(onFile(w, 'Strike').steps[0].show, { radar: true });
});

test('and so does one just before the page closes', async () => {
  const w = page(); await wait(5);
  await w.open(plan()); await wait(5);
  w.Plan.setFlag('radar', true); w.fire('pagehide'); await wait(20);
  assert.deepStrictEqual(onFile(w, 'Strike').steps[0].show, { radar: true });
});

test('two tabs with one plan keep both their edits', async () => {
  const kept = new Map(), files = new Map(), others = [];
  const a = page({ kept, files, others }), b = page({ kept, files, others }); await wait(5);
  await a.open(plan()); await wait(5); await b.open(plan()); await wait(900);
  a.Plan.setFlag('radar', true); await wait(900);
  b.Plan.setFlag('routes', true); await wait(1300);
  assert.deepStrictEqual(onFile(a, 'Strike').steps[0].show, { radar: true, routes: true });
  assert.strictEqual(a.Plan.steps().flag('routes'), true);
});

test('drawings outlast full storage, on screen and in the file', async () => {
  const w = page(); await wait(5);
  await w.open(plan()); await wait(5);
  let told = 0; w.Store.full = () => { told++; }; w.room = 10;
  w.draw({ pts: [[0, 0], [1, 1]] });
  assert.strictEqual(w.store.get('lines.plan:p1', []).length, 1);
  w.Plan.leave(true); await wait(20);
  assert.strictEqual(onFile(w, 'Strike').lines.length, 1);
  assert.ok(told > 0);
});

test('plans whose files are gone are offered back, not dropped or written back unasked', async () => {
  const one = page(); await wait(5);
  await one.open(plan()); one.Plan.leave(true); await wait(20);
  const w = page({ kept: one.kept }); await wait(5);   // the same browser, a new copy's empty plans/
  w.Plan.open(); await wait(30);
  const box = w.element('pp-yours');
  assert.match(box.innerHTML, /NOT IN plans\/.*Strike/s);
  assert.strictEqual(w.files.size, 0);
  w.element('planpick').onclick({ target: { closest: () => ({ dataset: { back: '*' } }) }, stopPropagation() {} }); await wait(30);
  assert.ok(w.files.has('Strike.plan.json'));
  assert.doesNotMatch(box.innerHTML, /NOT IN plans\//);
});

test('titles in any alphabet name their files', async () => {
  const w = page(); await wait(5);
  await w.open(plan({ title: 'Операция Буря' })); w.Plan.leave(true); await wait(20);
  assert.ok(w.files.has('Операция Буря.plan.json'));
});

test('a file that failed to save is written once it can be', async () => {
  const w = page(); await wait(5);
  await w.open(plan()); w.up = false; w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);
  assert.ok(w.said.some((m) => /COULDN'T SAVE/.test(m)));
  w.up = true; w.Plan.open(); await wait(30);
  assert.deepStrictEqual(onFile(w, 'Strike').steps[0].show, { radar: true });
});

test("a mission's modded aircraft stay aircraft, and units keep the names it gave them", async () => {
  const w = page(); await wait(5);
  const u = (type, UniqueName) => ({ type, UniqueName, faction: 'Boscali', globalPosition: { x: 0, y: 3000, z: 0 } });
  const start = [['aircraft', 'X9_Mod', 'Joust 1'], ['aircraft', 'jet', 'jet_1_2'], ['aircraft', 'X9_Mod', 'X9_Mod (3)'], ['vehicles', 'Tank_Mod', 'Supply Convoy_8']]
    .map(([cat, type, n]) => ({ cat, name: u(type, n).UniqueName, type, faction: 'Boscali', at: [0, 0], alt: 3000, hdg: 0 }));
  w.Game.addMission = (name) => ({ name, map: 'terrain1', start, objectives: [], factions: [] });
  await w.Plan.importFile({ name: 'Duel.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  const kinds = () => w.recorded().map((o) => o.kind);
  assert.deepStrictEqual([...kinds()], ['air', 'air', 'air', 'ground']);
  w.Plan.leave(true); await wait(20);
  const p = onFile(w, 'Duel');
  assert.deepStrictEqual(p.tokens.map((t) => t.label), ['Joust 1', '', '', 'Supply Convoy 8']);
  const v = page(); await wait(5);
  await v.open(p); await wait(5);   // (on another computer: what they are goes with the file)
  assert.deepStrictEqual([...v.recorded().map((o) => o.kind)], ['air', 'air', 'air', 'ground']);
});

// a small mission, as the editor saves it: a radar to destroy, whose loss brings the enemy's
// tanks on; a timer that would end it; and a helicopter only the enemy's success brings
function scripted() {
  const u = (type, UniqueName, faction, x) => ({ type, UniqueName, faction, globalPosition: { x, y: 100, z: 0 } });
  const o = (Type, UniqueName, Faction, Outcomes, more) => Object.assign({ Type, UniqueName, DisplayName: UniqueName, Faction, Hidden: false, Outcomes }, more);
  return { JsonVersion: 6, missionSettings: {}, factions: [{ factionName: 'Boscali', preventJoin: false }, { factionName: 'Primeva', preventJoin: true }],
    aircraft: [u('jet', 'Ours', 'Boscali', 0), u('jet', 'Late', 'Primeva', 9000)], vehicles: [u('Radar', 'Radar 1', 'Primeva', 5000), u('Tank', 'Tank 1', 'Primeva', 7000)], ships: [],
    objectives: [o('None', 'Mission Start', '', ['go']), o('DestroyUnits', 'Destroy Radar', 'Boscali', ['next'], { completeOrder: 'CompleteAll', targetUnits: ['Radar 1'] }),
      o('WaitSeconds', 'Too late', 'Boscali', ['end'], { seconds: 200 }), o('WaitSeconds', 'Tanks', 'Primeva', ['tanks', 'stop them'], { seconds: 30 }),
      o('DestroyUnits', 'Stop Tanks', 'Boscali', ['end'], { targetUnits: ['Tank 1'] }), o('DestroyUnits', 'Kill Ours', 'Primeva', ['late'], { targetUnits: ['Ours'] })],
    outcomes: [{ Type: 'StartObjective', UniqueName: 'go', objectivesToStart: ['Destroy Radar', 'Too late', 'Kill Ours'] }, { Type: 'StartObjective', UniqueName: 'next', objectivesToStart: ['Tanks'] },
      { Type: 'SpawnUnit', UniqueName: 'tanks', UnitsToSpawn: ['Tank 1'] }, { Type: 'StartObjective', UniqueName: 'stop them', objectivesToStart: ['Stop Tanks'] },
      { Type: 'SpawnUnit', UniqueName: 'late', UnitsToSpawn: ['Late'] }, { Type: 'EndGame', UniqueName: 'end' }] };
}
const readMission = (M) => {
  const g = { console, TextDecoder, TextEncoder, Map, Set, setTimeout };
  g.window = g; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8'), g);
  return JSON.parse(JSON.stringify(g.Game.addMission('Radar Raid', M)));
};

test("a mission's phases follow its side's aims, and leave what only the enemy brings to the end", () => {
  const m = readMission(scripted());
  assert.equal(m.side, 'Boscali');
  assert.deepStrictEqual(m.phases.map((p) => [p.title, p.on, p.off]), [['Destroy Radar', [], []], ['Stop Tanks', ['Tank 1'], ['Radar 1']], ['May also arrive', ['Late'], []]]);
  assert.ok(m.phases[1].aims.includes('Stop Tanks') && !m.phases[1].aims.includes('Destroy Radar'));
  // one both sides can fly has no one order; and one that goes round in circles still ends
  const both = scripted(); both.factions[1].preventJoin = false;
  assert.deepStrictEqual(readMission(both).phases, []);
  const loop = scripted(); loop.outcomes[1].objectivesToStart.push('Destroy Radar', 'Tanks', 'nothing by this name');
  assert.equal(readMission(loop).phases.length, 3);
});

test("a mission's phases become a plan's steps, with units there from when they arrive", async () => {
  const m = readMission(scripted()), w = page(); await wait(5);
  w.Game.addMission = () => m;
  await w.Plan.importFile({ name: 'Radar Raid.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  w.Plan.leave(true); await wait(20);
  const p = onFile(w, 'Radar Raid');
  assert.deepStrictEqual(p.steps.map((s) => s.title), ['Destroy Radar', 'Stop Tanks', 'May also arrive']);
  assert.equal(p.side, 'Boscali');
  const [ours, late, radar, tank] = p.tokens;
  assert.deepStrictEqual([ours.from, late.from, radar.until, tank.from], [undefined, p.steps[2].id, p.steps[0].id, p.steps[1].id]);
});

test('the demos a website lists are the ones in plans/demos', () => {
  const named = /const DEMOS = \[(.+)\];/.exec(fs.readFileSync(path.join(ROOT, 'plan.js'), 'utf8'))[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
  assert.deepStrictEqual(named.sort(), fs.readdirSync(path.join(ROOT, 'plans', 'demos')).filter((f) => f.endsWith('.plan.json')).sort());
});

test("a copy for one side has nothing in it of what's kept from them", async () => {
  const w = page(); await wait(5);
  const at = { type: 'jet', lon: 0, lat: 0, agl: 0, hdg: 0 }, mark = (n) => ({ lon: n, lat: n, agl: 0, hdg: 0 });
  w.Game.missions = () => ({ raid: { objectives: [{ id: 'Ours aim', faction: 'Boscali' }, { id: 'THEIR AIM', faction: 'Primeva' }, { id: 'Any aim', faction: '' }] } });
  await w.open(plan({ mission: 'Raid', side: 'Primeva', later: 'SECRET FIELD', steps: [{ id: 's1', title: 'Start', aims: ['Ours aim', 'THEIR AIM', 'Any aim'], notes: 'SECRET NOTE' }, { id: 's2', title: '' }, { id: 's3', title: '' }],
    tokens: [Object.assign({ id: 'a', side: 'Orange', label: 'AMBUSH', see: 'Primeva' }, at), Object.assign({ id: 'b', side: 'Violet', label: 'VIPER 1', see: 'Boscali' }, at), Object.assign({ id: 'c', side: 'Grey', label: 'MUSING', see: 'none' }, at),
      Object.assign({ id: 'd', side: 'Orange', label: 'SAM', until: 's2', keys: { s2: mark(1), s3: mark(77.7), gone: mark(88.8) }, bend: { s2: [0.5, 0.1], s3: [0.123, 0] } }, at)],
    lines: [{ pts: [[0, 0], [1, 1]], name: 'TRAP', kind: 'zone', see: 'Primeva' }, { pts: [[0, 0], [1, 1]], name: 'FRONT', kind: 'zone' }] })); await wait(5);
  const bdf = w.Plan.copyFor('Boscali'), text = JSON.stringify(bdf);
  for (const no of ['AMBUSH', 'MUSING', 'TRAP', 'THEIR AIM', 'SECRET', '77.7', '88.8', '0.123', '"see"']) assert.ok(!text.includes(no), no + ' is in it');
  assert.equal(bdf.side, 'Boscali');
  assert.deepStrictEqual([...bdf.tokens.map((t) => t.id + ' ' + t.label)], ['t1 VIPER 1', 't2 SAM']);
  assert.deepStrictEqual([...bdf.steps[0].aims], ['Ours aim', 'Any aim']);
  assert.equal(bdf.tokens[1].keys.s2.lon, 1);
  assert.deepStrictEqual([...w.Plan.copyFor('Primeva').tokens.map((t) => t.label)], ['AMBUSH', 'SAM']);
  // and it opens again, as a plan of its own beside the whole one
  const v = page(); await wait(5);
  await v.open(bdf); v.Plan.leave(true); await wait(20);
  assert.equal(onFile(v, 'Strike').tokens.length, 2);
  w.Plan.leave(true); await wait(20);
  assert.equal(onFile(w, 'Strike').tokens.length, 4);   // (yours still has it all)
});

require('./replays.test.js');   // (the release's checks run this file: these go with it)
