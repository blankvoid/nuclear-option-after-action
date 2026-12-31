/* Waypoints flown one after another are one route (game.js), and what a side's copy says of the
 * enemy's bases (plan.js). Run: node --test tests/routes.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const src = read('tests/plans.test.js'), from = src.indexOf('const readMission ='), to = src.indexOf('\ntest(', from);
const { page, plan, wait, readMission } = new Function('require', '__dirname', src.slice(0, src.indexOf("\ntest('")) + '\n' + src.slice(from, to) + '\nreturn { page, plan, wait, readMission };')(require, __dirname);

// a mission of objectives, each [id, what it starts, more]; what's between goes through an outcome of its own
const at = (n) => ({ Position: { x: n * 1000, y: 0, z: 0 }, Range: 100 });
function made(list, open) {
  const objectives = [{ Type: 'None', UniqueName: 'Mission Start', DisplayName: '', Hidden: true, Outcomes: ['go'] }], outcomes = [{ Type: 'StartObjective', UniqueName: 'go', objectivesToStart: [list[0][0]] }];
  list.forEach(([id, then, more], i) => {
    objectives.push(Object.assign({ Type: 'ReachWaypoints', UniqueName: id, DisplayName: id, Faction: 'Boscali', Hidden: false, Outcomes: ['o' + i], waypoints: [at(i)] }, more));
    outcomes.push({ Type: 'StartObjective', UniqueName: 'o' + i, objectivesToStart: [].concat(then || []) });
  });
  return { JsonVersion: 6, factions: [{ factionName: 'Boscali' }, { factionName: 'Primeva', preventJoin: !open }], objectives, outcomes };
}
const legs = (m) => m.objectives.filter((o) => o.way).map((o) => o.id + ' ' + o.way + ' ' + o.leg);
const wait1 = { Type: 'WaitSeconds', Hidden: true, seconds: 5, waypoints: undefined };

test('any waypoints that start one another are a route, through what is hidden between them', () => {
  assert.deepStrictEqual(legs(readMission(made([['A', 'B'], ['B']]))), ['A A 1', 'B A 2']);
  assert.deepStrictEqual(legs(readMission(made([['A', 't'], ['t', 'B', wait1], ['B', 'C'], ['C']]))), ['A A 1', 'B A 2', 'C A 3']);
  assert.deepStrictEqual(legs(readMission(made([['A']]))), []);
});

test("a route ends at another job, a parting of the ways, the enemy's or a new name", () => {
  assert.deepStrictEqual(legs(readMission(made([['A', 'B'], ['B', 'hit'], ['hit', 'home', { Type: 'DestroyUnits', waypoints: undefined }], ['home']]))), ['A A 1', 'B A 2']);
  assert.deepStrictEqual(legs(readMission(made([['A', ['B', 'C']], ['B'], ['C']]))), []);
  assert.deepStrictEqual(legs(readMission(made([['A', 'B'], ['B', null, { Faction: 'Primeva' }]]))), []);
  assert.deepStrictEqual(legs(readMission(made([['IN 1', 'IN 2'], ['IN 2', 'OUT 1'], ['OUT 1', 'OUT 2'], ['OUT 2']]))), ['IN 1 IN 1 1', 'IN 2 IN 1 2', 'OUT 1 OUT 1 1', 'OUT 2 OUT 1 2']);
  assert.deepStrictEqual(legs(readMission(made([['A', 'B'], ['B', 'A']]))), []);   // (round and round)
});

test('one objective with waypoints in order is a route too', () => {
  const m = readMission(made([['A', null, { completeOrder: 'InOrder', waypoints: [at(1), at(2), at(3)] }]]));
  assert.deepStrictEqual(legs(m), ['A A 1']);
});

test("a long route is one step of a plan; a short one's waypoints are a step each", () => {
  const run = (n) => readMission(made(Array.from({ length: n }, (_, i) => ['W ' + (i + 1), i + 1 < n ? 'W ' + (i + 2) : null]))).phases.length;
  assert.equal(run(4), 4); assert.equal(run(30), 1);
});

test("a side's copy leaves out the bases only the mission knows the enemy has", async () => {
  const w = page(); await wait(5);
  const base = (id, faction, x) => ({ id, name: id, faction, at: [x, 0], r: 500, capturable: false });
  w.Game.mapFor = () => ({ bases: [{ name: 'Airfield', x: 100, z: 0 }] });
  w.Game.missions = () => ({ raid: { id: 'raid', name: 'Raid', custom: true, side: '', description: '', env: { time: 6 }, objectives: [{ id: 'o', name: 'Take it', type: 'CaptureAirbase', faction: 'Boscali', spots: [{ base: 'Fort' }] }],
    bases: [base('Airfield', 'Primeva', 0), base('HIDEOUT', 'Primeva', 50000), base('Fort', 'Primeva', 80000), base('OURS', 'Boscali', 90000)] } });
  await w.open(plan({ mission: 'Raid', side: 'Boscali' })); await wait(5);
  const of = (who) => [...w.Plan.copyFor(who).brief.bases.map((b) => b.name)];
  assert.deepStrictEqual(of('Boscali'), ['Airfield', 'Fort', 'OURS']);
  assert.deepStrictEqual(of('Primeva'), ['Airfield', 'HIDEOUT', 'Fort']);
});
