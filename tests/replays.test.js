/* The replay folder a website remembers (replays.js), with a stand-in for the browser's
 * folder handles. Run: node --test tests/replays.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

const file = (name, when) => ({ kind: 'file', name, getFile: async () => ({ name, size: 10, lastModified: when * 1000 }) });
const folder = (name, inside, perm = { is: 'granted' }) => ({ kind: 'directory', name, values: async function* () { yield* inside; }, queryPermission: async () => perm.is, requestPermission: async () => (perm.is = perm.next || perm.is) });
function page(pick, { hosted = true, kept = {} } = {}) {
  const asked = (f) => { const q = {}; setTimeout(() => f(q), 0); return q; };
  const store = { get: (k) => ({ result: kept[k] }), put: (v, k) => { kept[k] = v; return {}; }, delete: (k) => { delete kept[k]; return {}; } };
  const w = { HOSTED: hosted, showDirectoryPicker: pick, setTimeout,
    indexedDB: { open: () => asked((o) => { o.result = { close() {}, transaction: () => asked((tx) => tx.oncomplete()) }; const t = o.result.transaction; o.result.transaction = () => Object.assign(t(), { objectStore: () => store }); o.onsuccess(); }) } };
  w.window = w; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js/replays.js'), 'utf8'), w);
  return Object.assign(w.Replays, { kept });
}

test('recordings in the folder, and just inside it, are listed newest first', async () => {
  const deep = folder('Deeper', [file('no.acmi', 9)]);
  const R = page(async () => folder('Tacview', [file('old.zip.acmi', 1), file('notes.txt', 5), file('.hid.acmi', 5), folder('Recordings', [file('new.tmp.acmi', 3), deep])]));
  assert.strictEqual((await R.list()).name, '');
  assert.strictEqual(await R.choose(), true);
  const l = await R.list();
  assert.deepStrictEqual([...l.recordings.map((r) => r.folder + ' ' + r.name + ' ' + r.unfinished)], ['Tacview/Recordings new.tmp.acmi true', 'Tacview old.zip.acmi false']);
});

test('on a later visit it is still there, and asks first if the browser wants it to', async () => {
  const perm = { is: 'granted' }, one = page(async () => folder('Tacview', [file('a.acmi', 1)], perm));
  await one.choose(); perm.is = 'prompt';
  const two = page(null, { kept: one.kept }); assert.strictEqual(two.can, false);   // (Firefox: no picker, so nothing's offered)
  const R = page(async () => {}, { kept: one.kept });
  assert.ok((await R.list()).ask);
  assert.strictEqual(await R.allow(), false);
  perm.next = 'granted'; assert.strictEqual(await R.allow(), true);
  assert.strictEqual((await R.list()).recordings.length, 1);
  await R.forget(); assert.strictEqual(R.kept.replays, undefined); assert.strictEqual((await R.list()).name, '');
});

test('calling the picker off changes nothing, and a copy with its server has no need of it', async () => {
  const R = page(async () => { throw Object.assign(new Error(), { name: 'AbortError' }); });
  assert.strictEqual(await R.choose(), false);
  assert.strictEqual(page(async () => {}, { hosted: false }).can, false);
});
