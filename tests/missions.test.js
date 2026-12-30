/* The folders of custom missions you choose (missions.js), with a stand-in for the browser's
 * folder handles and its database. Run: node --test tests/missions.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

const M = (who) => JSON.stringify({ JsonVersion: 6, who });
const file = (name, text, when = 1) => { const f = { kind: 'file', name, text, when, getFile: async () => ({ name, size: f.text.length, lastModified: f.when, text: async () => f.text }) }; return f; };
const folder = (name, inside, perm = { is: 'granted' }) => { const d = { kind: 'directory', name, values: async function* () { if (perm.gone) throw new Error('gone'); yield* inside; }, queryPermission: async () => perm.is, requestPermission: async () => (perm.is = perm.next || perm.is), isSameEntry: async (o) => o === d }; return d; };
const picked = (p, text) => ({ name: p.split('/').pop(), webkitRelativePath: p, size: text.length, lastModified: 1, text: async () => text });   // (as an <input webkitdirectory> gives them)
function page(pick, { kept = {}, full = false } = {}) {
  const asked = (f) => { const q = {}; setTimeout(() => f(q), 0); return q; };
  const store = { get: (k) => ({ result: kept[k] }), put: (v, k) => { if (!full) kept[k] = v; return {}; }, delete: (k) => { delete kept[k]; return {}; } };
  const w = { HOSTED: true, showDirectoryPicker: pick, setTimeout,
    indexedDB: { open: () => asked((o) => { o.result = { close() {}, transaction: (n, mode) => Object.assign(asked((tx) => (full && mode === 'readwrite' ? tx.onerror() : tx.oncomplete())), { objectStore: () => store }) }; o.onsuccess(); }) } };
  w.window = w; vm.createContext(w);
  for (const f of ['js/replays.js', 'js/missions.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), w);
  return Object.assign(w.Missions, { kept });
}
const names = (l) => l.map((f) => f.name + ': ' + f.missions.map((m) => m.name).join(', '));

test('missions in a folder, and in those inside it, are listed by name, and nothing else is', async () => {
  const R = page(async () => folder('My Missions', [file('Raid 10.json', M('a')), file('Raid 2.json', M('b')), file('settings.json', '{}'), file('notes.txt', M('c')), folder('Strike', [file('mission.json', M('d'))]), folder('.git', [file('x.json', M('e'))])]));
  assert.strictEqual(await R.choose(), true);
  const l = await R.list();
  assert.deepStrictEqual([...names(l)], ['My Missions: Raid 2, Raid 10, Strike']);
  assert.strictEqual((await R.read(l[0].missions[2].id)).who, 'd');
  assert.strictEqual((await R.find('raid 2')).who, 'b'); assert.strictEqual(await R.find('nope'), null);
});

test('a mission saved again is read as it is now', async () => {
  const f = file('Raid.json', M('old')), R = page(async () => folder('Mine', [f]));
  await R.choose(); const [d] = await R.list();
  f.text = M('new'); f.when = 2;
  assert.strictEqual((await R.read(d.missions[0].id)).who, 'new');
});

test('several folders are remembered, each once, and forgotten one at a time', async () => {
  const a = folder('A', [file('1.json', M('a'))]), b = folder('B', [file('1.json', M('b'))]), next = [a, b, a];
  const one = page(async () => next.shift());
  for (let i = 0; i < 3; i++) await one.choose();
  const R = page(async () => {}, { kept: one.kept }), l = await R.list();
  assert.deepStrictEqual([...names(l)], ['A: 1', 'B: 1']);
  assert.strictEqual((await R.read(l[1].missions[0].id)).who, 'b');   // (of the same name: still its own)
  await R.forget(l[0].id); assert.deepStrictEqual([...names(await R.list())], ['B: 1']);
});

test('one the browser asks about again waits for that, and one that has gone says so', async () => {
  const perm = { is: 'prompt', next: 'granted' }, R = page(async () => folder('A', [file('1.json', M('a'))], perm));
  await R.choose(); let [f] = await R.list();
  assert.ok(f.ask); assert.strictEqual(f.missions.length, 0);
  assert.strictEqual(await R.allow(f.id), true); [f] = await R.list(); assert.strictEqual(f.missions.length, 1);
  perm.gone = true; [f] = await R.list(); assert.ok(f.gone);
});

test('the Workshop, read once, is kept as a copy, and chosen again takes its place', async () => {
  const one = page(undefined); assert.strictEqual(one.live, false);   // (Firefox: no picker, but this works)
  const at = '2168680/319/';
  assert.deepStrictEqual({ ...await one.take([picked(at + 'Border Raid.json', M('a')), picked(at + 'meta.json', '{}'), picked(at + 'x.bundle', M('b'))]) }, { name: 'Workshop', n: 1, kept: true });
  const R = page(undefined, { kept: one.kept }), [f] = await R.list();
  assert.deepStrictEqual([...names([f])], ['Workshop: Border Raid']); assert.strictEqual((await R.read(f.missions[0].id)).who, 'a');
  await R.take([picked(at + 'Border Raid.json', M('a')), picked('2168680/320/Duel.json', M('c'))]);
  assert.deepStrictEqual([...names(await R.list())], ['Workshop: Border Raid, Duel']);
  assert.strictEqual((await R.take([picked('Pictures/a.json', '{}')])).n, 0); assert.strictEqual((await R.list()).length, 1);
});

test('calling the picker off changes nothing, and what the browser won\'t keep is there for the visit', async () => {
  const off = page(async () => { throw Object.assign(new Error(), { name: 'AbortError' }); });
  assert.strictEqual(await off.choose(), false); assert.strictEqual((await off.list()).length, 0);
  const R = page(undefined, { full: true });
  assert.strictEqual((await R.take([picked('Mine/a.json', M('a'))])).kept, false);
  assert.deepStrictEqual([...names(await R.list())], ['Mine: a']);
});
