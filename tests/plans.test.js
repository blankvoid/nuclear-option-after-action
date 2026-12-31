/* How plans are kept, opened and shared (plan.js, store.js), with a stand-in for the page,
 * the server and the map. Run: node --test tests/plans.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const zlib = require('node:zlib');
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
function page({ kept = new Map(), files = new Map(), room = Infinity, others = [], hash = '' } = {}) {
  const said = [], els = new Map(), on = {};
  const w = { console, setTimeout, clearTimeout, performance, URL, CompressionStream, DecompressionStream, btoa, atob, Uint8Array, TextEncoder, TextDecoder, Blob, Map, Set, encodeURIComponent, decodeURIComponent,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, confirm: () => true, prompt: () => null, getSelection: () => '', innerWidth: 1000, innerHeight: 800,
    location: { pathname: '/', hash }, history: { replaceState() {} } };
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
  w.Game = { ready: () => true, small: () => false, maps: () => ({ terrain1: { key: 'Terrain1', name: 'HEARTLAND' } }), names: () => ({ jet: { name: 'Jet', kind: 'aircraft' } }), missions: () => ({}), statsOf: () => null };
  let lines = [];
  vm.createContext(w);
  for (const f of ['js/store.js', 'js/lists.js', 'js/replays.js', 'js/missions.js', 'js/acmi.js', 'js/links.js', 'js/hold.js', 'js/plan.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
  const state = { t: 0, rec: null, group: [], selected: null }, store = Object.assign({}, w.Store);
  w.Opening = { over: null, ending(i) { w.Opening.over = i; }, ended: () => !!w.Opening.over, on: () => false, start(i) { w.Opening.begun = i; }, stop() {}, up: null, titled: () => !!w.Opening.up, untitle() { w.Opening.up = null; w.Opening.over = null; }, title(info, then) { w.Opening.up = { info, then }; }, hurry() { const u = w.Opening.up; w.Opening.up = null; if (u) u.then(); return !!u; } };
  w.Tools = { active: () => false, tool: () => null, lines: () => lines, picked: () => [], stop() {}, stepChanged() {}, letGo() {}, saveLines: () => store.set(state.rec.linesKey, lines), listsAny: () => true, allPlaces: () => [], unlight: () => false, aimAt: () => false };
  const openRec = async (rec) => { state.rec = rec; lines = store.get(rec.linesKey, []); };
  const app = new Proxy({ state, store, openRec, map: Object.assign(element(), { getZoom: () => 9, getMinZoom: () => 5, project: (p) => ({ x: p[0], y: p[1] }), unproject: (p) => ({ lng: p[0], lat: p[1] }), cameraForBounds: () => null, getPitch: () => 0, getBearing: () => 0, getCenter: () => ({ lng: 0, lat: 0 }), getContainer: () => ({ clientWidth: 1000, clientHeight: 800, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }) }), keyboard: { enable() {}, disable() {} }, doubleClickZoom: { enable() {}, disable() {} } }), say: (m) => said.push(m), groundAt: () => 0, seek: (t) => { state.t = t; }, squadUnits: () => [], squadOf: () => null, sizeClass: () => 1, loading: () => false, bases: () => [], select() {} },
    { get: (t, k) => (k in t ? t[k] : () => null) });
  w.Plan.init(app);
  return Object.assign(w, { app, state, said, files, kept, store, element: (id) => w.document.getElementById(id), others,
    open: (p) => w.Plan.importFile({ name: 'x.plan.json', text: async () => JSON.stringify(p) }),
    recorded: () => state.rec.objects, title: () => state.rec.title, draw: (L) => { lines.push(L); w.Tools.saveLines(); }, lines: () => lines,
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
  w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);   // (changed, so it's kept)
  const p = onFile(w, 'Duel');
  assert.deepStrictEqual(p.tokens.map((t) => t.label), ['Joust 1', '', '', 'Supply Convoy 8']);
  const v = page(); await wait(5);
  await v.open(p); await wait(5);   // (on another computer: what they are goes with the file)
  assert.deepStrictEqual([...v.recorded().map((o) => o.kind)], ['air', 'air', 'air', 'ground']);
});

test("a mission's modded helicopters are helicopters, by their names", async () => {
  const w = page(); await wait(5);
  const types = ['UH-60_Mod', 'AH64D', 'Mod_Mi-24', 'Ka_52', 'AttackHelo_Mod', 'X9_Mod', 'MiG-29', 'Mirage2000', 'KR-99', 'F-16C'];
  const start = types.map((type) => ({ cat: 'aircraft', name: type, type, faction: 'Boscali', at: [0, 0], alt: 3000, hdg: 0 }));
  start.push({ cat: 'vehicles', name: 'Mi-1_Truck', type: 'Mi-1_Truck', faction: 'Boscali', at: [0, 0], alt: 0, hdg: 0 });
  w.Game.addMission = (name) => ({ name, map: 'terrain1', start, objectives: [], factions: [] });
  await w.Plan.importFile({ name: 'Lift.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  assert.deepStrictEqual([...w.recorded().map((o) => o.kind)], ['heli', 'heli', 'heli', 'heli', 'heli', 'air', 'air', 'air', 'air', 'air', 'ground']);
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
  g.window = g; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8'), g);
  return JSON.parse(JSON.stringify(g.Game.addMission('Radar Raid', M)));
};

test("a mission's phases follow its side's aims, and leave what only the enemy brings to the end", () => {
  const m = readMission(scripted());
  assert.equal(m.side, 'Boscali');
  assert.deepStrictEqual(m.phases.map((p) => [p.title, p.on, p.off, p.dead]), [['Destroy Radar', [], [], []], ['Stop Tanks', ['Tank 1'], ['Radar 1'], ['Radar 1']], ['May also arrive', ['Late'], [], []]]);
  // what the mission itself takes away is gone, not destroyed
  const M = scripted(); M.outcomes.find((x) => x.UniqueName === 'tanks').Type = 'RemoveUnit'; M.outcomes.find((x) => x.UniqueName === 'tanks').UnitsToRemove = ['Tank 1'];
  assert.ok(readMission(M).phases.every((p) => !p.dead.includes('Tank 1')));
  assert.ok(m.phases[1].aims.includes('Stop Tanks') && !m.phases[1].aims.includes('Destroy Radar'));
  // one both sides can fly has no one order; and one that goes round in circles still ends
  const both = scripted(); both.factions[1].preventJoin = false;
  assert.deepStrictEqual(readMission(both).phases, []);
  const loop = scripted(); loop.outcomes[1].objectivesToStart.push('Destroy Radar', 'Tanks', 'nothing by this name');
  assert.equal(readMission(loop).phases.length, 3);
});

test('bases change hands at the phase the mission hands them over, or its side takes them', async () => {
  const M = scripted(), over = (Value) => ({ IsOverride: true, Value }), leave = { IsOverride: false, Value: false };
  const b = (UniqueName, faction, more) => Object.assign({ UniqueName, DisplayName: UniqueName + ' Airbase', faction, Center: { x: 0, y: 0, z: 0 }, CaptureRange: 900, Capturable: true, Disabled: false }, more);
  M.airbases = [b('West', 'None'), b('East', 'Primeva', { Disabled: true }), b('Rig', 'Primeva'), b('Never', 'None')];
  M.outcomes.push({ Type: 'ModifyAirbase', UniqueName: 'give', airbase: 'West', faction: over('Boscali'), disabled: leave, capturable: leave }, { Type: 'ModifyAirbase', UniqueName: 'open', airbase: 'East', faction: over('Primeva'), disabled: over(false), capturable: over(false) },
    { Type: 'ModifyAirbase', UniqueName: 'unused', airbase: 'Never', faction: over('Primeva'), disabled: leave, capturable: leave }, { Type: 'StartObjective', UniqueName: 'rig', objectivesToStart: ['Take Rig'] });
  M.objectives[1].Outcomes.push('give', 'rig'); M.objectives[3].Outcomes.push('open');
  M.objectives.push({ Type: 'CaptureAirbase', UniqueName: 'Take Rig', DisplayName: 'Take Rig', Faction: 'Boscali', Hidden: false, Outcomes: [], targetAirbases: ['Rig'] });
  const m = readMission(M), last = m.phases[m.phases.length - 1].holds;
  assert.deepStrictEqual(m.phases[0].holds, {}); assert.deepStrictEqual(m.phases[1].holds.West, { faction: 'Boscali' });
  assert.deepStrictEqual(last, { West: { faction: 'Boscali' }, East: { off: false, capturable: false }, Rig: { faction: 'Boscali' } });
  assert.deepStrictEqual(m.bases.map((x) => !!x.off), [false, true, false, false]);
  // the plan's steps have it, a step added after has the last one's, and a link carries it
  const w = page(); await wait(5); w.Game.addMission = () => m;
  await w.Plan.importFile({ name: 'Radar Raid.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(w.Plan.steps().holds)), {});
  w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);   // (changed, so it's kept)
  const p = onFile(w, 'Radar Raid'), back = JSON.parse(JSON.stringify(await w.PlanLink.read(new URL(await w.PlanLink.pack(p)).hash)));
  assert.deepStrictEqual(p.steps.map((s) => s.holds), m.phases.map((x) => x.holds)); assert.deepStrictEqual(back.steps.map((s) => s.holds), p.steps.map((s) => s.holds));
});

test('units revealed, and the time and weather changed, come at the phase the mission does it', async () => {
  const M = scripted(), over = (Value) => ({ IsOverride: true, Value }), leave = { IsOverride: false, Value: 9 };
  const env = (UniqueName, more) => Object.assign({ Type: 'ModifyEnvironment', UniqueName, timeOfDay: leave, weather: leave, cloudAltitude: leave, windSpeed: leave, windHeading: leave }, more);
  M.environment = { timeOfDay: 6, weatherIntensity: 0.8, cloudAltitude: 1500, windSpeed: 5, windHeading: 90 };
  M.outcomes.push({ Type: 'RevealUnit', UniqueName: 'show', UnitsToReveal: ['Tank 1', 'Ours', 'nothing by this name'] }, env('dusk', { timeOfDay: over(18.5), weather: over(0) }), env('same', { windSpeed: over(5) }));
  M.objectives[2].Outcomes.push('same'); M.objectives[3].Outcomes.push('show', 'dusk');
  const m = readMission(M);
  assert.deepStrictEqual(m.phases.map((p) => p.title), ['Destroy Radar', 'Stop Tanks', 'May also arrive']);   // (no phases of their own)
  assert.deepStrictEqual(m.phases.map((p) => p.seen), [[], ['Tank 1'], []]);   // (not our own)
  const dusk = { time: 18.5, cloud: 1500, wind: 5, windFrom: 90, weather: 0 };
  assert.deepStrictEqual(m.phases.map((p) => p.sky), [null, dusk, dusk]);
  const w = page(); await wait(5); w.Game.addMission = () => m;
  await w.Plan.importFile({ name: 'Radar Raid.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);   // (changed, so it's kept)
  const p = onFile(w, 'Radar Raid'), back = JSON.parse(JSON.stringify(await w.PlanLink.read(new URL(await w.PlanLink.pack(p)).hash)));
  for (const q of [p, back]) { assert.deepStrictEqual(q.steps.map((s) => s.sky), [undefined, dusk, dusk]); assert.deepStrictEqual(q.tokens.map((t) => t.seen), [undefined, undefined, undefined, q.steps[1].id]); }
});

test('missions read before the newest parts were added still open as plans', async () => {
  const m = readMission(scripted()), w = page(); await wait(5);
  for (const p of m.phases) { delete p.seen; delete p.holds; delete p.sky; }
  w.Game.addMission = () => m;
  await w.Plan.importFile({ name: 'Radar Raid.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  assert.ok(w.Plan.active()); assert.deepStrictEqual(JSON.parse(JSON.stringify([w.Plan.steps().holds, w.Plan.steps().sky])), [{}, null]);
  w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);   // (changed, so it's kept)
  assert.equal(onFile(w, 'Radar Raid').steps.length, 3);
});

test("a mission that's only been opened isn't kept as a plan until something's changed", async () => {
  const m = readMission(scripted()), w = page(); await wait(5);
  w.Game.addMission = () => m; w.Game.missions = () => ({ 'radar raid': Object.assign(m, { name: 'Radar Raid' }) });
  const open = async () => { await w.Plan.importFile({ name: 'Radar Raid.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5); };
  const kept = () => [w.files.size, w.store.get('plans', []).length, [...w.kept.keys()].filter((k) => k.startsWith('aar.plan.')).length];
  await open(); w.Plan.toStep(1, false); w.Plan.reliefReady(); await wait(450);   // (looked through, and its heights worked out)
  w.Plan.leave(true); await wait(20); assert.deepStrictEqual(kept(), [0, 0, 0]);
  await w.Plan.goBack(); await wait(5); assert.ok(w.Plan.active());   // (from a recording, back to it: still there)
  await w.open(plan()); await wait(800); assert.deepStrictEqual([...w.files.keys()], ['Strike.plan.json']);   // (nor when another's opened)
  await open(); w.draw({ kind: 'line', pts: [[0, 0], [1, 1]] }); w.Plan.leave(true); await wait(20);   // a drawing is a change
  assert.equal(onFile(w, 'Radar Raid').lines.length, 1);
  await open(); w.Plan.setFlag('radar', true); await wait(1200);   // and it saves by itself from then on
  assert.deepStrictEqual(onFile(w, 'Radar Raid 2').steps.map((s) => !!s.show), [false, true, false]);
  // the page closed on one of the game's missions opens on it again, still not kept
  const v = page({ kept: new Map([['aar.lastPlan', JSON.stringify({ id: 'gone', step: 2, mission: 'Radar Raid' })]]) }); await wait(5);
  v.Game.missions = w.Game.missions; assert.equal(await v.Plan.resume(), true); await wait(5);
  assert.ok(v.Plan.active()); assert.equal(v.state.t > 0, true); v.fire('pagehide'); await wait(20); assert.equal(v.files.size, 0);
  assert.deepStrictEqual([v.store.get('lastPlan').mission, v.store.get('lastPlan').step], ['Radar Raid', 2]);
});

test("what's kept of a mission doesn't change without a new VERSION", () => {
  // Browsers keep the game's missions as they were read. If this fails, what mission() gives has
  // changed: bump VERSION in game.js so they're read again, then put both here
  const M = scripted(); M.airbases = [{ UniqueName: 'West', faction: '', Center: { x: 0, y: 0, z: 0 }, CaptureRange: 900, Disabled: true }];
  const m = readMission(M), keys = (o) => Object.keys(o).sort().join(' ');
  const version = +/const VERSION = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8'))[1];
  assert.deepStrictEqual([version, keys(m), keys(m.phases[0]), keys(m.phases[2]), keys(m.bases[0]), keys(m.objectives[1])], [
    14,
    'bases custom description env factions map messages mode name objectives phases routes side start',
    'aims dead holds off on seen sky title',
    'aims dead holds maybe off on seen sky title',
    'at capturable faction id name off r',
    'faction hidden id name spots type',
  ]);
});

test("a mission's phases become a plan's steps, with units there from when they arrive", async () => {
  const m = readMission(scripted()), w = page(); await wait(5);
  w.Game.addMission = () => m;
  await w.Plan.importFile({ name: 'Radar Raid.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
  w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);   // (changed, so it's kept)
  const p = onFile(w, 'Radar Raid');
  assert.deepStrictEqual(p.steps.map((s) => s.title), ['Destroy Radar', 'Stop Tanks', 'May also arrive']);
  assert.equal(p.side, 'Boscali');
  const [ours, late, radar, tank] = p.tokens;
  assert.deepStrictEqual([ours.from, late.from, radar.until, tank.from], [undefined, p.steps[2].id, p.steps[0].id, p.steps[1].id]);
});

test('a hidden waypoint is got to before anything hidden is destroyed', () => {
  const M = scripted(), o = (Type, UniqueName, out, more) => Object.assign({ Type, UniqueName, DisplayName: UniqueName, Faction: 'Boscali', Hidden: true, Outcomes: [out] }, more);
  M.objectives = [M.objectives[0], o('DestroyUnits', 'Startle', 'tanks', { targetUnits: ['Radar 1'] }), o('ReachWaypoints', 'Way', 'aim', { waypoints: [] }), o('DestroyUnits', 'Destroy Radar', 'end', { Hidden: false, targetUnits: ['Radar 1'] })];
  M.outcomes[0].objectivesToStart = ['Startle', 'Way'];
  M.outcomes.push({ Type: 'StartObjective', UniqueName: 'aim', objectivesToStart: ['Destroy Radar'] });
  assert.deepStrictEqual(readMission(M).phases.map((p) => p.title).slice(0, 2), ['Start', 'Destroy Radar']);
});

test("what a timer brings is left to the end where one of our aims calls it off", () => {
  const M = scripted();
  M.objectives.push({ Type: 'WaitSeconds', UniqueName: 'Briefing 9', DisplayName: 'Briefing 9', Faction: 'Primeva', seconds: 100, Outcomes: ['late'] });
  M.outcomes[0].objectivesToStart.push('Briefing 9');
  assert.deepStrictEqual(readMission(M).phases.map((p) => p.title), ['Destroy Radar', 'Arriving: Late', 'Stop Tanks']);   // (and a message's name isn't who arrives)
  M.objectives[1].Outcomes.push('in time');
  M.outcomes.push({ Type: 'StopOrCompleteObjective', UniqueName: 'in time', objectivesToStart: ['Briefing 9'] });
  const p = readMission(M).phases;
  assert.deepStrictEqual([p.map((x) => x.title), p[2].on], [['Destroy Radar', 'Stop Tanks', 'May also arrive'], ['Late']]);
});

test('the longer campaign missions open with their phases named, if all are there and in order', async () => {
  const open = async (name, ids) => {
    const w = page(), m = Object.assign(readMission(scripted()), { name }); await wait(5);
    m.phases = ids.map((id) => ({ title: id, aims: [id], on: [], off: [], holds: {}, seen: [], sky: null }));
    w.Game.addMission = () => m;
    await w.Plan.importFile({ name: name + '.json', text: async () => JSON.stringify({ JsonVersion: 6 }) }); await wait(5);
    w.Plan.setFlag('radar', true); w.Plan.leave(true); await wait(20);
    return onFile(w, name).steps.map((s) => s.phase || '');
  };
  assert.deepStrictEqual(await open('08. Infiltration', ['Waypoint', 'Waypoint_1', 'Destroy FARP', 'Return to Base']), ['Ingress', '', 'Strike', 'Egress']);
  assert.deepStrictEqual(await open('08. Infiltration', ['Waypoint', 'Return to Base', 'Destroy FARP']), ['', '', '']);
  assert.deepStrictEqual(await open('08. Infiltration', ['Waypoint', 'Destroy FARP']), ['', '']);
  assert.deepStrictEqual(await open('Radar Raid', ['Waypoint', 'Destroy FARP', 'Return to Base']), ['', '', '']);
});

test('the demos a website lists are the ones in plans/demos', () => {
  const named = /const DEMOS = \[(.+)\];/.exec(fs.readFileSync(path.join(ROOT, 'js/plan.js'), 'utf8'))[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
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

test('a plan goes into a link, and opens from it as it was', async () => {
  const w = page(), L = w.PlanLink, demo = JSON.parse(fs.readFileSync(path.join(ROOT, 'plans', 'demos', 'Operation Dust Curtain.plan.json'), 'utf8')); await wait(5);
  demo.tokens[0].pace = { spd: 200, at: 3600, wp: 's2' }; demo.tokens[1].see = 'Primeva'; demo.steps[1].view = { c: [0.123456789, 0.2], z: 9, p: 40, b: 0, w: 1000, h: 800 };
  const link = await L.pack(demo), p = JSON.parse(JSON.stringify(await L.read(new URL(link).hash)));
  assert.ok(/^https:\/\/map\.skyeaterstudio\.com\/#plan=2\.[\w-]+$/.test(link) && link.length < 1400, link.length + ' long');
  const flat = (v) => JSON.stringify(v, (k, x) => (x === null || x === '' ? undefined : typeof x === 'number' ? +x.toFixed(5) : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
  // (steps and units are numbered afresh in a link; heights and headings are whole numbers)
  const name = (q) => { const s = new Map(q.steps.map((x, i) => [x.id, 's' + (i + 1)])), by = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [s.get(k), v])), ends = (o) => { for (const k of ['from', 'until', 'wp']) if (o && o[k]) o[k] = s.get(o[k]); };
    q = JSON.parse(JSON.stringify(q)); for (const x of q.steps) x.id = s.get(x.id);
    q.tokens.forEach((x, i) => { x.id = 't' + (i + 1); ends(x); ends(x.pace); if (x.keys) x.keys = by(x.keys); if (x.bend) x.bend = by(x.bend); for (const k of [x, ...Object.values(x.keys || {})]) for (const a of ['agl', 'hdg']) if (k[a] !== undefined) k[a] = Math.round(k[a]); });
    q.lines.forEach(ends); return q; };
  const a = name(p), b = name(demo);
  for (const k of ['title', 'map', 'side', 'steps', 'lines', 'tokens']) assert.strictEqual(flat(a[k]), flat(b[k]), k);
  assert.strictEqual(await L.pack(p), link);   // (packed again, it's the same link: how two plans are told to be the same)
  // clicked: it opens, and clicked again it's the same plan, not a second
  w.location.hash = new URL(link).hash;
  assert.strictEqual(await w.Plan.fromLink(), true); await wait(20); await w.Plan.fromLink(); w.Plan.leave(true); await wait(20);
  assert.deepStrictEqual([...w.files.keys()], ['OPERATION DUST CURTAIN.plan.json']);
});

const old = (o) => '#plan=' + zlib.deflateRawSync(JSON.stringify(o)).toString('base64url');   // as links were on their first day
test('the first links made still open', async () => {
  const w = page(), p = await w.PlanLink.read(old(plan({ title: 'Early', id: 'early' })));
  assert.strictEqual(p.title + p.id + p.map, 'Earlyearlyterrain1');
  assert.strictEqual(await w.PlanLink.pack(p), await w.PlanLink.pack(plan({ title: 'Early', id: 'early' })));
});

test('your own link opens your own plan, not a copy of it', async () => {
  const w = page(); await wait(5);
  const p = plan({ title: 'Mine', id: 'mine1', steps: [{ id: 'sabc', title: 'One' }, { id: 'sdef', title: 'Two' }] });
  Object.assign(p.tokens[0], { id: 'tx9', lon: 0.123456789, keys: { sdef: { lon: 0.2, lat: 0.2, agl: 10.4, hdg: 3 } } });
  w.location.hash = old(p); await w.Plan.fromLink(); await wait(20); w.Plan.leave(true); await wait(20);
  const before = [...w.files.entries()].map(String);
  w.location.hash = new URL(await w.PlanLink.pack(p)).hash; await w.Plan.fromLink(); await wait(20);
  assert.strictEqual(w.Plan.active(), true); assert.strictEqual(w.files.size, 1);
  p.tokens[0].lat += 0.5; w.location.hash = new URL(await w.PlanLink.pack(p)).hash; await w.Plan.fromLink(); await wait(20); w.Plan.leave(true); await wait(20);
  assert.strictEqual(w.files.size, 2);   // (a different one is a copy, beside it)
  assert.strictEqual(before.length, 1);
});

test('a link takes in only what a plan can have', async () => {
  const w = page(), L = w.PlanLink; await wait(5);
  const bad = '<img src=x onerror=alert(1)>', enc = async (o) => new URL(await L.pack(o)).hash;
  const p = await L.read(old({ id: bad, title: 'T', map: 'terrain1', side: bad, extra: bad, steps: [{ id: bad }, { id: 's1', title: 'ok', show: { radar: bad, routes: true }, view: { c: [bad, 1] } }],
    tokens: [{ id: bad, type: 'jet', side: bad, cat: bad, lon: 1, lat: 1, agl: bad, keys: { [bad]: { lon: 2 }, s1: { lon: bad, lat: 3 } }, bend: { s1: [bad, 1] }, pace: { spd: bad, at: bad, wp: bad } }, { type: 'jet', lon: 'x', lat: 1 }, null],
    lines: [{ pts: [[0, 0], [bad, 1], [1, 1]], kind: bad, color: bad }, { pts: 5 }] }));
  assert.ok(!JSON.stringify(p).includes('<'));
  assert.deepStrictEqual(JSON.parse(JSON.stringify([p.id, p.side, p.tokens.length, p.tokens[0].side, p.tokens[0].keys, p.steps, p.lines])), [undefined, undefined, 1, 'Grey', { s1: { lat: 3 } }, [{ id: 's1', title: 'ok', show: { routes: true } }], [{ pts: [[0, 0], [1, 1]] }]].map((x) => (x === undefined ? null : x)));
  const good = await enc(plan());
  const z = (b) => zlib.deflateRawSync(b), b64 = (b) => '#plan=2.' + b.toString('base64url'), nums = z(Buffer.from([0, 0, 255, 255, 255, 255, 255, 255, 127])), of = (n, w) => b64(Buffer.concat([Buffer.from([n.length >> 16, n.length >> 8 & 255, n.length & 255]), n, w]));
  await assert.rejects(L.pack({ hello: 1 }));
  for (const h of ['#plan=', '#plan=2.', '#plan=!!', '#plan=3.' + good.slice(8), good.slice(0, -20), good.slice(0, 40), old({ hello: 1 }), old({ map: 'terrain1', tokens: [], title: 'x'.repeat(9 << 20) }),
    b64(Buffer.alloc(40, 7)), of(nums, z('a\nb\nterrain1\n')), of(z(Buffer.alloc(9 << 20)), z('')), of(z(''), z('x'))]) await assert.rejects(L.read(h), undefined, h.slice(0, 20));
});

test('a link opened before the game folder is chosen waits for the maps', async () => {
  const w = page({ hash: new URL(await page().PlanLink.pack(plan({ title: 'Later' }))).hash }); await wait(5);   // (there from the start, as when it's clicked)
  let ready = false; w.Game.ready = () => ready;
  assert.strictEqual(await w.Plan.fromLink(), true); assert.strictEqual(w.Plan.active(), false);
  ready = true; assert.strictEqual(w.Plan.gameReady(), true); await wait(20);
  assert.strictEqual(w.Plan.active(), true); w.Plan.leave(true); await wait(20);
  assert.ok(w.files.has('Later.plan.json'));
});

require('./replays.test.js'); require('./embed.test.js'); require('./kills.test.js');   // (the release's checks run this file: these go with it)

test('a nuclear strike is there at its own step only, with its yield and height, and a link and a side\'s copy keep it', async () => {
  const w = page(), nuke = { id: 'n', type: 'plan.nuke20', side: 'Orange', label: '', lon: 0.1, lat: 0.1, agl: 400, hdg: 0, from: 's2', keys: { s3: { lon: 5 } } };
  await w.open(plan({ steps: ['s1', 's2', 's3'].map((id) => ({ id, title: '' })), tokens: [{ id: 'a', type: 'jet', side: 'Violet', label: '', lon: 0, lat: 0, agl: 1000, hdg: 0 }, nuke] }));
  const o = w.recorded().find((x) => x.planTok.type === 'plan.nuke20'), rec = w.state.rec;
  assert.strictEqual(o.st[0], 60); assert.ok(o.t1 < 61); assert.strictEqual(o.kind, 'building');
  assert.strictEqual(JSON.stringify(rec.planned.map((p) => [p.at, p.kt, p.high, p.unit === o])), '[[60,20,400,true]]');
  const t = w.Plan.copyFor('Primeva').tokens.find((x) => x.type === 'plan.nuke20');
  assert.ok(t && t.from === 's2' && t.agl === 400 && !t.keys);
  const L = w.PlanLink, back = (await L.read(new URL(await L.pack(w.Plan.copyFor('Primeva'))).hash)).tokens.find((x) => x.type === 'plan.nuke20');
  assert.ok(back && back.from === 's2' && back.agl === 400 && Math.abs(back.lon - 0.1) < 1e-4);
});

test('presenting, a press while units are moving finishes that step, and the next goes on', async () => {
  const w = page(); await wait(5);
  let now = 0, due = [];
  w.performance = { now: () => now }; w.requestAnimationFrame = (f) => due.push(f); w.cancelAnimationFrame = (n) => { if (n) due[n - 1] = null; };
  const run = (ms) => { for (const end = now + ms; now < end;) { now += 20; const fs = due; due = []; for (const f of fs) if (f) f(now); } };
  const press = (o) => w.Plan.key(Object.assign({ key: 'ArrowRight', preventDefault() {} }, o)), at = () => w.state.t / 60 + 1;
  await w.open(plan({ steps: ['s1', 's2', 's3', 's4'].map((id) => ({ id, title: '' })) })); await wait(5);
  w.Plan.present();
  press(); run(700); assert.ok(at() > 1 && at() < 2);
  press({ repeat: true }); run(100); assert.ok(at() < 2 && w.Plan.moving());   // held down: nothing more
  press(); run(400); assert.strictEqual(at(), 2); assert.ok(!w.Plan.moving());   // on to its end, and no further
  press(); run(700); press(); run(60); press(); assert.strictEqual(at(), 3);   // pressed even as it hurries: there, and on
  run(3000); assert.strictEqual(at(), 4);
  press({ key: 'ArrowLeft' }); assert.strictEqual(at(), 3);
  press(); run(700); press({ key: 'ArrowLeft' }); assert.strictEqual(at(), 3); run(3000); assert.strictEqual(at(), 3);   // back out of one
});

test('going on from the last step says the briefing is over, and it stays till it is gone back from or ended', async () => {
  const w = page(); await wait(5);
  const press = (key = 'ArrowRight', o) => w.Plan.key(Object.assign({ key, preventDefault() {} }, o)), at = () => w.state.t / 60 + 1, over = () => w.Opening.over;
  await w.open(plan({ title: 'Raid', steps: [{ id: 's1', title: '', phase: 'In' }, { id: 's2', title: '', phase: 'Out' }] })); await wait(5);
  w.Plan.toStep(1, false); w.Plan.onward(); assert.equal(over(), null, 'not while planning');
  w.Plan.present(); w.Plan.toStep(1, false); assert.equal(over(), null);
  press(); assert.equal(over().title, 'Raid'); assert.deepEqual([...over().phases], ['In', 'Out']); assert.equal(at(), 2);
  press(); press(' '); press('ArrowRight', { shiftKey: true }); assert.ok(over() && w.Plan.presenting());   // (a click too many)
  press('ArrowLeft'); assert.equal(over(), null); assert.equal(at(), 2, 'back to the last step, not the one before');
  press(); press('Home'); assert.equal(over(), null); assert.equal(at(), 1);
  w.Plan.toStep(1, false); press(); press('Escape'); assert.equal(over(), null); assert.ok(!w.Plan.presenting());
});

test('PLAY goes through the steps by itself to the end, a press goes on early, and going back or P stops it', async (t) => {
  const w = page(); await wait(5); let shown = 0, hidden = 0; t.after(() => w.Plan.present(false));
  w.requestAnimationFrame = (f) => setTimeout(() => f(performance.now() + 20000), 5); w.cancelAnimationFrame = clearTimeout;   // (there at once)
  Object.assign(w.Hold, { stay: () => 150, show: (f) => { assert.ok(f >= 0 && f <= 1.5); shown++; }, hide: () => { hidden++; } });
  const press = (key) => w.Plan.key({ key, preventDefault() {} }), at = () => w.state.t / 60 + 1, till = async (f) => { for (let i = 0; i < 160 && !f(); i++) await wait(25); assert.ok(f()); };
  await w.open(plan({ steps: ['s1', 's2', 's3'].map((id) => ({ id, title: id })) })); await wait(5);
  w.Plan.present(); press('p'); await till(() => at() === 2 && !w.Plan.moving()); assert.ok(shown > 1 && hidden > 0);
  await till(() => w.Opening.over); await wait(80); assert.ok(w.Plan.presenting()); assert.equal(at(), 3);
  press('p'); assert.equal(w.Opening.over, null); assert.equal(at(), 1); press('ArrowRight'); press('ArrowRight'); await till(() => w.Opening.over);   // (again from the start; gone on early, it plays on)
  press('Home'); await wait(300); assert.equal(at(), 1); assert.ok(!w.Plan.moving(), 'gone back: the steps are yours');
  press('p'); press('p'); await wait(300); assert.equal(at(), 1); assert.ok(!w.Plan.moving());
  press('p'); press('Escape'); await wait(300); assert.equal(at(), 1); assert.ok(!w.Plan.presenting());
});

test('on from the end card there is a free look at the whole plan, and back from it is the last step', async () => {
  const w = page(); await wait(5);
  let now = 5000; w.performance = { now: () => now }; w.matchMedia = () => ({ matches: false });
  const press = (key = 'ArrowRight') => w.Plan.key({ key, preventDefault() {} }), up = () => [...w.recorded()].filter((o) => o.t0 <= w.state.t && w.state.t <= o.t1).map((o) => o.props.CallSign).sort(), saved = () => JSON.stringify(w.store.get('plan.' + w.Plan.id()).tokens);
  const tk = (id, more) => Object.assign({ id, type: 'jet', side: 'Violet', label: id, lon: 0, lat: 0, agl: 0, hdg: 0 }, more);
  await w.open(plan({ side: 'Boscali', steps: [{ id: 's1', title: '' }, { id: 's2', title: '' }], tokens: [tk('EARLY', { until: 's1' }), tk('LATE', { from: 's2' }), tk('SECRET', { see: 'Primeva' })] })); await wait(5);
  const was = saved();
  w.Plan.present(); w.Plan.toStep(1, false); press(); press(); assert.ok(w.Opening.over && !w.Plan.roaming(), 'a click too many');
  now += 2000; press(); assert.ok(w.Plan.roaming() && w.Plan.presenting()); assert.equal(w.Opening.over, null);
  assert.deepEqual(up(), ['EARLY', 'LATE']);   // (and not what's kept from this side)
  press(); assert.ok(w.Plan.roaming()); press('Delete'); press('ArrowLeft'); assert.ok(!w.Plan.roaming() && w.Plan.presenting()); assert.equal(w.Plan.at(), 1);
  press(); now += 2000; press(); press('Escape'); assert.ok(!w.Plan.roaming() && !w.Plan.presenting()); assert.equal(saved(), was);
});

test("a step's caption comes in once, not again on arriving", async () => {
  const w = page(); await wait(5);
  let now = 0, due = [], came = 0;
  w.performance = { now: () => now }; w.requestAnimationFrame = (f) => due.push(f); w.cancelAnimationFrame = (n) => { if (n) due[n - 1] = null; };
  const run = (ms) => { for (const end = now + ms; now < end;) { now += 20; const fs = due; due = []; for (const f of fs) if (f) f(now); w.Plan.tick && w.Plan.tick(); } };
  await w.open(plan({ steps: ['s1', 's2', 's3'].map((id) => ({ id, title: id })) })); await wait(5);
  const c = w.element('plcaption').classList, add = c.add; c.add = function (n) { if (n === 'in') came++; return add.apply(this, arguments); };
  w.Plan.present(); came = 0;
  for (const n of [1, 2]) { w.Plan.key({ key: 'ArrowRight', preventDefault() {} }); run(5000); assert.equal(came, n); }
});

test("a step that opens a phase has its title first, with the one it ends, and a press goes on from it", async () => {
  const w = page(); await wait(5);
  const press = (key = 'ArrowRight') => w.Plan.key({ key, preventDefault() {} }), step = () => w.state.t / 60 + 1;
  w.performance = { now: () => 0 }; w.requestAnimationFrame = () => 1;
  await w.open(plan({ steps: [{ id: 's1', title: '', phase: 'Ingress' }, { id: 's2', title: '' }, { id: 's3', title: '', phase: 'Strike' }] })); await wait(5);
  w.Plan.present();
  press(); assert.strictEqual(w.Opening.up, null); w.Plan.toStep(1, false);   // (the same phase: no title)
  press(); assert.deepStrictEqual(JSON.parse(JSON.stringify(w.Opening.up.info)), { n: 2, of: 2, name: 'Strike', was: { n: 1, name: 'Ingress', at: 0 } });
  assert.ok(w.Plan.moving()); assert.strictEqual(step(), 2); assert.strictEqual(w.Plan.at(), 2);
  press('ArrowLeft'); assert.strictEqual(w.Opening.up, null); assert.strictEqual(step(), 2); assert.ok(!w.Plan.moving());   // back out of it
  press(); press(); assert.strictEqual(w.Opening.up, null); assert.ok(w.Plan.moving()); assert.strictEqual(step(), 2);   // read: now the units go
  w.Plan.toStep(1, false); press(); press('Escape'); assert.strictEqual(w.Opening.up, null); assert.ok(!w.Plan.presenting() && !w.Plan.moving()); assert.strictEqual(step(), 2);
  w.Plan.toStep(2, true); assert.strictEqual(w.Opening.up, null);   // planning: none
});

test('what a plan comes to: its targets by kind, only what its side is shown, and the weather', async () => {
  const w = page(); await wait(5); w.Sky = w.Sky || { level: (v) => (v > 0.8 ? 'Thunderstorm' : 'Scattered cloud') }; const tk = (id, side, type, o) => Object.assign({ id, side, type, lon: 0, lat: 0, agl: 100, hdg: 0 }, o);
  await w.open(plan({ side: 'Boscali', steps: [{ id: 's1', sky: { time: 6, weather: 0.3, cloud: 1500, wind: 8, windFrom: 270 } }, { id: 's2', sky: { time: 7.5, weather: 0.9, cloud: 900, wind: 8, windFrom: 270 } }], tokens: [
    tk('a', 'Orange', 'unknown.air'), tk('b', 'Orange', 'unknown.ground', { until: 's1', dead: true }), tk('c', 'Orange', 'plan.building'), tk('d', 'Orange', 'unknown.sea', { see: 'Primeva' }),
    tk('e', 'Violet', 'unknown.air', { keys: { s2: { lon: 0.1, lat: 0 } } }), tk('f', 'Grey', 'unknown.sea')] })); await wait(5);
  const f = Object.fromEntries(w.Plan.facts());
  assert.equal(f.TARGETS, '1 AIR \u00b7 2 GROUND', "not the one that's kept from it"); assert.equal(f['OUR FORCE'], '1 AIR'); assert.equal(f['TO DESTROY'], '1 OF 3'); assert.equal(f.UNKNOWN, '1 SEA');
  assert.equal(f.CLOUD, '30% \u2192 90%'); assert.equal(f['LOCAL TIME'], '06:00 \u2192 07:30'); assert.equal(f.WIND, '270\u00b0 8 M/S'); assert.ok(w.Plan.facts().length <= 8);
  await w.open(plan({ side: '', tokens: [tk('a', 'Orange', 'unknown.sea'), tk('b', 'Violet', 'unknown.air')] })); await wait(5);
  const both = Object.fromEntries(w.Plan.facts()); assert.equal(both.BDF, '1 AIR'); assert.equal(both.PALA, '1 SEA'); assert.ok(!('CLOUD' in both), 'no forecast without a mission');
});

test("a plan already drawn can be briefed for a mission: its weather and aims come, the plan's own work stays", async () => {
  const w = page(); await wait(5); w.Sky = w.Sky || { level: () => 'Overcast' }; w.Tools.skyTurn = () => '';
  const M = { alpha: { name: 'Alpha', map: 'terrain1', env: { time: 6, weather: 0.65, wind: 0 }, objectives: [], start: [], factions: [] }, away: { name: 'Away', map: 'other', env: {}, objectives: [], start: [] } };
  w.Game.missions = () => M; w.Game.maps = () => ({ terrain1: { key: 'Terrain1', name: 'HEARTLAND' }, other: { key: 'Other', name: 'ELSEWHERE' } });
  await w.open(plan({ title: 'Mine', steps: [{ id: 's1', title: 'In', phase: 'One', aims: ['old'], sky: { time: 1 } }, { id: 's2', title: 'Out' }], tokens: [{ id: 'a', type: 'jet', side: 'Violet', lon: 0, lat: 0, agl: 100, hdg: 0, keys: { s2: { lon: 0.1, lat: 0 } } }] })); await wait(5);
  const now = () => { w.Plan.leave(true); }, was = JSON.stringify(w.Plan.copyFor('').tokens);
  assert.equal(w.Plan.useMission('away'), false, 'not one on another map'); assert.equal(w.Plan.copyFor('').mission, '');
  assert.equal(w.Plan.useMission('alpha'), true); await wait(5);
  let p = w.Plan.copyFor(''); assert.equal(p.mission, 'Alpha'); assert.equal(p.title, 'Mine'); assert.equal(w.title(), 'Mine', 'the heading is the plan\'s own'); assert.equal(JSON.stringify(p.tokens), was);
  assert.deepEqual([...p.steps].map((s) => [s.title, s.phase, s.aims, s.sky]), [['In', 'One', undefined, undefined], ['Out', undefined, undefined, undefined]], "another mission's aims and weather go");
  w.element('pl-undo').onclick(); await wait(5); assert.equal(w.Plan.copyFor('').mission, '', 'and it can be undone');
  w.element('pl-redo').onclick(); await wait(5); assert.equal(w.Plan.copyFor('').mission, 'Alpha');
  w.Plan.useMission(''); await wait(5); p = w.Plan.copyFor(''); assert.equal(p.mission, ''); assert.equal(JSON.stringify(p.tokens), was); now();
});

test("the first phase has its title too, once the opening's over, unless it's the only one", async () => {
  const w = page(); await wait(5); w.performance = { now: () => 0 }; w.requestAnimationFrame = () => 1;
  const press = (key = 'ArrowRight') => w.Plan.key({ key, preventDefault() {} }), at = () => w.state.t / 60 + 1, open = () => { w.Plan.present(); w.Opening.begun.done(); };
  await w.open(plan({ steps: [{ id: 's1', title: '', phase: 'Ingress' }, { id: 's2', title: '', phase: 'Strike' }] })); await wait(5);
  open(); assert.deepStrictEqual(JSON.parse(JSON.stringify(w.Opening.up.info)), { n: 1, of: 2, name: 'Ingress' });
  press(); assert.strictEqual(w.Opening.up, null); assert.ok(!w.Plan.moving()); assert.strictEqual(at(), 1, 'read: the first step, not the second');
  press(); assert.strictEqual(w.Opening.up.info.n, 2); press('Escape');
  w.Plan.toStep(0, false); open(); press('Escape'); assert.ok(!w.Plan.moving() && !w.Plan.presenting()); assert.strictEqual(w.Opening.up, null);
  open(); press('End'); assert.strictEqual(w.Opening.up, null); assert.strictEqual(at(), 2); press('Escape');
  await w.open(plan({ id: 'one', steps: [{ id: 's1', title: '', phase: 'All of it' }, { id: 's2', title: '' }] })); await wait(5);
  open(); assert.strictEqual(w.Opening.up, null);
});

test('the next unit placed is what was last chosen, and NEXT UNIT leaves the one before as it is', async () => {
  const w = page(); await wait(5);
  w.Game.names = () => ({ jet: { name: 'Jet', kind: 'aircraft' }, tank: { name: 'Tank', kind: 'vehicle' }, boat: { name: 'Boat', kind: 'ship' } });
  Object.assign(w.app, { unproject: () => ({ lng: 1, lat: 1 }), select: (o) => { w.state.selected = o; }, seek() {}, sizeClass: () => 1 });
  await w.open(plan({ tokens: [] })); await wait(5);
  const put = () => w.Plan.click({ clientX: 5, clientY: 5 }, null), choose = (type) => { w.element('pl-type').value = type; w.element('pl-type').onchange(); }, there = () => Array.from(w.recorded(), (o) => o.planTok.type);
  w.element('pl-place').onclick(); put(); choose('tank'); put();
  assert.deepStrictEqual(there(), ['tank', 'tank']);
  w.element('pl-fresh').onclick(); choose('boat'); put();
  assert.deepStrictEqual(there(), ['tank', 'tank', 'boat']);
  w.element('pl-place').onclick(); choose('jet'); w.app.select(null); w.element('pl-place').onclick(); put();   // (changed with placing off: still the last chosen)
  assert.deepStrictEqual(there(), ['tank', 'tank', 'jet', 'jet']);
});

test('an aircraft of no set type is an aircraft, and goes by its callsign alone', async () => {
  const w = page(); await wait(5);
  const tk = (id, type, label) => ({ id, type, side: 'Violet', label, lon: 0, lat: 0, agl: 1000, hdg: 0 });
  await w.open(plan({ tokens: [tk('a', 'plan.air', 'VIPER 1'), tk('b', 'plan.heli', 'DUSTOFF'), tk('c', 'plan.air', ''), tk('d', 'jet', 'BRAVO 1')] })); await wait(5);
  assert.deepStrictEqual(Array.from(w.recorded(), (o) => o.kind), ['air', 'heli', 'air', 'air']);
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8').replace(/\r\n/g, '\n'), cut = (from, to) => { const i = app.indexOf(from); assert.ok(i >= 0, from); return app.slice(i, app.indexOf(to, i) + to.length); };
  const label = vm.runInNewContext('const ARMS = {}, Game = { names: () => ({ jet: { name: "Jet" } }) };' + cut('  const NUKE = ', '\n') + cut('  const UNKNOWN_NAME', '\n  }\n') + cut('  function label(o) {', '\n  }\n') + 'label');
  assert.deepStrictEqual(Array.from(w.recorded(), label), ['VIPER 1', 'DUSTOFF', 'AIRCRAFT', 'Jet · BRAVO 1']);
});

test("choosing a side takes what's the other side's only off the map while planning, and leaves it in the plan", async () => {
  const w = page(); await wait(5);
  const at = { type: 'jet', lon: 0, lat: 0, agl: 1000, hdg: 0 }, T = (id, side, see) => Object.assign({ id, side, label: id.toUpperCase() }, at, see ? { see } : {});
  await w.open(plan({ tokens: [T('ours', 'Violet', 'Boscali'), T('theirs', 'Orange', 'Primeva'), T('known', 'Orange'), T('musing', 'Grey', 'none')], lines: [{ pts: [[0, 0], [1, 1]], name: 'TRAP', see: 'Primeva' }] })); await wait(5);
  const shown = () => w.recorded().map((o) => o.planTok).filter(Boolean).map((t) => t.id).sort().join(), pick = (v) => { const s = w.element('pl-for'); s.value = v; s.onchange(); };
  assert.equal(shown(), 'known,musing,ours,theirs');
  w.state.selected = w.recorded().find((o) => o.planTok && o.planTok.id === 'theirs');
  pick('Boscali'); assert.equal(shown(), 'known,musing,ours');
  assert.ok(w.Plan.hides({ see: 'Primeva' })); assert.ok(!w.Plan.hides({ see: 'Boscali' })); assert.ok(!w.Plan.hides({ see: 'none' }));
  assert.match(w.element('pl-hint').textContent, /1 UNIT AND 1 DRAWING HIDDEN \(PALA ONLY\)/);
  w.element('pl-see').value = ''; w.element('pl-see').onchange();   // (it was picked: hidden, a change mustn't reach it)
  pick('Primeva'); assert.equal(shown(), 'known,musing,theirs');
  pick(''); assert.equal(shown(), 'known,musing,ours,theirs');
  w.Plan.leave(true); await wait(20);
  assert.deepStrictEqual(onFile(w, 'Strike').tokens.map((t) => t.id + (t.see || '')), ['oursBoscali', 'theirsPrimeva', 'known', 'musingnone']);
});

test('the objectives a step highlights go in a link, and a copy for one side has only its own', async () => {
  const w = page(), L = w.PlanLink; await wait(5);
  w.Game.missions = () => ({ raid: { objectives: [{ id: 'Ours aim', faction: 'Boscali' }, { id: 'THEIR AIM', faction: 'Primeva' }, { id: 'Any aim', faction: '' }, { id: 'UNSEEN AIM', faction: 'Boscali', hidden: true }] } });
  const steps = [{ id: 's1', title: 'In', lit: ['Ours aim', 'THEIR AIM', 'UNSEEN AIM', 'NOT IN IT'] }, { id: 's2', title: 'Then', lit: ['THEIR AIM'] }, { id: 's3', title: 'Out', lit: ['Any aim'] }];
  await w.open(plan({ mission: 'Raid', side: 'Boscali', steps })); await wait(5);
  const lits = (p) => JSON.parse(JSON.stringify(p.steps.map((s) => s.lit || null)));
  assert.deepStrictEqual(lits(w.Plan.copyFor('Boscali')), [['Ours aim'], null, ['Any aim']]);
  assert.deepStrictEqual(lits(w.Plan.copyFor('Primeva')), [['THEIR AIM'], ['THEIR AIM'], ['Any aim']]);
  const p = plan({ steps }), back = await L.read(new URL(await L.pack(p)).hash);
  assert.deepStrictEqual(lits(back), steps.map((s) => s.lit));
  assert.deepStrictEqual(lits(L.clean(plan({ steps: [{ id: 's1', lit: 'x' }, { id: 's2', lit: [1, {}, ''] }, { id: 's3', lit: ['ok'] }] }))), [null, null, ['ok']]);
});

test('the free look after a briefing has every unit where it was last, through every step, and leaves the plan as it was', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js', 'plan.js'), 'utf8'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const plan = { steps: [{ id: 's1' }, { id: 's2' }, { id: 's3' }], tokens: [
    { id: 'a', lon: 0, lat: 0, agl: 5, until: 's2', dead: true, keys: { s2: { lon: 1, lat: 1 }, s3: { lon: 9, lat: 9 } }, bend: { s2: [0, 1] } },
    { id: 'b', lon: 2, lat: 2, from: 's3', until: 's3' }, { id: 'c', type: 'bomb', lon: 3, lat: 3, from: 's2' }] };
  const was = JSON.stringify(plan);
  const gathered = new Function('plan', 'ktOf', cut('  function fromIdx(', '\n') + '\n' + cut('  function untilIdx(', '\n') + '\n' + cut('  function poseAt(', '\n  // The way') + '\n' + cut('  function gathered(', '\n  function roam(') + '\nreturn gathered;')(plan, (t) => (t === 'bomb' ? 20 : 0));
  const [a, b, c] = JSON.parse(JSON.stringify(gathered(plan).tokens));
  assert.deepStrictEqual(a, { id: 'a', lon: 1, lat: 1, agl: 5, hdg: 0 }); assert.deepStrictEqual([b.lon, b.from, b.until], [2, undefined, undefined]);
  assert.strictEqual(c.from, 's2');   // (a strike still goes off when it did)
  assert.strictEqual(JSON.stringify(plan), was);
});

test('an objective belongs to the steps that highlight it, and to all of a phase it is attached to if none of that does', async () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js', 'plan.js'), 'utf8'), i = src.indexOf('  function stepsAbout('), about = new Function(src.slice(i, src.indexOf('\n  }\n', i) + 5) + 'return stepsAbout;')();
  const steps = [{ id: 's1', phase: 'In', ties: ['a', 'b'] }, { id: 's2' }, { id: 's3', phase: 'Work', ties: ['b'] }, { id: 's4', lit: ['b', 'c'] }, { id: 's5' }];
  assert.deepStrictEqual(['a', 'b', 'c', 'd'].map((id) => [...about([id, id + '2'], steps)].sort()), [[0, 1], [0, 1, 3], [3], []]);
  const w = page(), L = w.PlanLink; await wait(5); const ties = (p) => JSON.parse(JSON.stringify(p.steps.map((s) => s.ties || null)));
  assert.deepStrictEqual(ties(await L.read(new URL(await L.pack(plan({ steps }))).hash)), [['a', 'b'], null, ['b'], null, null]);
  assert.deepStrictEqual(ties(L.clean(plan({ steps: [{ id: 's1', ties: ['a'] }, { id: 's2', phase: 'In', ties: [2, 'b'] }] }))), [null, ['b']]);   // (no phase there, nothing to attach to)
  w.Game.missions = () => ({ raid: { objectives: [{ id: 'a', faction: 'Boscali' }, { id: 'b', faction: 'Primeva' }, { id: 'c', faction: 'Boscali', hidden: true }] } });
  await w.open(plan({ mission: 'Raid', side: 'Boscali', steps: [{ id: 's1', title: '', phase: 'In', ties: ['b'] }, { id: 's2', title: '' }] })); await wait(5);
  w.Plan.toStep(1, false); w.Plan.tie(['a', 'a2'], true); w.Plan.tie(['c'], true);   // (kept at the step that opens the phase)
  assert.deepStrictEqual([...w.Plan.steps().ties], ['b', 'a', 'c']);
  assert.deepStrictEqual(ties(w.Plan.copyFor('Boscali')), [['a'], null]); assert.deepStrictEqual(ties(w.Plan.copyFor('Primeva')), [['b'], null]);   // (nothing of the other side's, or hidden)
  w.Plan.tie(['a2', 'a'], false); assert.deepStrictEqual([...w.Plan.steps().ties], ['b', 'c']);
});

test("beside a step's notes are the objectives it highlights, or else those attached to its phase", async () => {
  const w = page(); await wait(5);
  const all = { a: 1, b: 2 }, many = Array.from({ length: 10 }, (_, i) => 'm' + i); many.forEach((id, i) => { all[id] = i + 3; });
  w.Tools.listed = (ids) => ids.filter((id) => all[id]).map((id) => ({ n: all[id], col: 'red', name: 'REACH <' + id + '>', count: '', ends: '' }));
  w.Tools.placesOf = () => [];
  const el = w.element('plnotes'), said = () => (el.hidden ? '' : el.innerHTML.replace(/<li>/g, '|').replace(/<[^>]*>/g, ''));
  await w.open(plan({ steps: [{ id: 's1', title: '', phase: 'In', ties: ['a', 'b'], notes: 'Go & look' }, { id: 's2', title: '', lit: ['b'] }, { id: 's3', title: '', lit: ['gone'] }, { id: 's4', title: '', phase: 'Out' }, { id: 's5', title: '', lit: many }] })); await wait(5);
  assert.ok(el.hidden); w.Plan.present();
  const at = (i) => { w.Plan.toStep(i, false); return said(); };
  let due = []; w.setTimeout = (f, ms) => due.push([f, ms]); w.clearTimeout = (n) => { if (n > 0) due[n - 1] = null; };
  const turn = () => { for (const d of due.splice(0)) if (d && d[1] === 2500) d[0](); }, click = (k) => el.onclick({ target: { closest: () => ({ dataset: { part: k }, blur() {} }) } });
  const first = 'NOTESGo &amp; lookOBJECTIVES · 2', then = 'NOTESOBJECTIVES · 2|1REACH &lt;a&gt;|2REACH &lt;b&gt;';
  const all2 = first + then.slice(then.indexOf('|'));
  at(1); due = []; assert.equal(at(0), all2); turn(); assert.equal(said(), all2, 'both stay, with room for them'); click('aims'); assert.equal(said(), first);
  Object.defineProperty(el, 'scrollHeight', { get: () => (/<p>.*<ol/s.test(el.innerHTML) ? 900 : 100) }); Object.defineProperty(el, 'clientHeight', { get: () => 400 });   // (too long, the two together)
  at(1); due = []; assert.equal(at(0), first); turn(); assert.equal(said(), then);   // (time to read the notes, and over it goes)
  at(1); due = []; assert.equal(at(0), first); click('aims'); assert.equal(said(), first + then.slice(then.indexOf('|'))); click('notes'); assert.equal(said(), then);
  click('aims'); turn(); assert.equal(said(), 'NOTESOBJECTIVES · 2', 'not once one is clicked');
  assert.equal(at(1), 'OBJECTIVE|2REACH &lt;b&gt;');
  assert.equal(at(2), 'OBJECTIVES|1REACH &lt;a&gt;|2REACH &lt;b&gt;'); assert.equal(at(3), '');
  assert.ok(at(4).endsWith('|9REACH &lt;m6&gt;|+ 3 MORE')); assert.equal(w.Plan.toRead(1), 'REACH <b>');
  w.Plan.noNotes(true); assert.equal(said(), ''); assert.equal(w.Plan.toRead(1), '');
});
