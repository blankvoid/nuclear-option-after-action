/* A briefing in somebody else's page (embed.js), and the small maps it's drawn on (maps/).
 * Run: node --test tests/embed.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..');

function page(files, hash = '', more = {}) {
  const kept = new Map([['aar.look', '"retro"'], ['aar.plan.mine', '{"id":"mine"}']]), touched = [];
  const w = Object.assign({ console, URLSearchParams, Blob, Response, DecompressionStream, Uint8Array, atob, TextDecoder, setTimeout, clearTimeout, location: { hash, protocol: 'http:', hostname: 'localhost', pathname: '/' }, addEventListener() {},
    document: { getElementById: () => null, body: { classList: { add() {} } } }, Looks: { LOOKS: { tactical: {}, bdf: {} } },
    localStorage: { getItem: (k) => { touched.push(k); return kept.has(k) ? kept.get(k) : null; }, setItem: (k, v) => { touched.push(k); kept.set(k, v); }, removeItem: (k) => { touched.push(k); kept.delete(k); }, key: (i) => [...kept.keys()][i], get length() { return kept.size; } },
    fetch: async (u) => { const f = path.join(ROOT, u); return { ok: fs.existsSync(f), status: 404, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) }; } }, more);
  w.window = w; vm.createContext(w);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), w, { filename: f });
  return Object.assign(w, { kept, touched });
}

test('an embedded briefing neither reads nor changes what the browser keeps', () => {
  const w = page(['js/store.js', 'js/embed.js'], '#show=2.abc&look=bdf');
  assert.strictEqual(w.EMBED, true); assert.strictEqual(w.HOSTED, true);   // (it asks no server for plans or files)
  assert.strictEqual(w.Store.get('look', ''), 'bdf');
  w.Store.set('plan.x', { a: 1 }); assert.strictEqual(w.Store.get('plan.x', 0).a, 1); assert.strictEqual(w.Store.get('plan.mine', null), null);
  w.Store.del('plan.mine'); assert.ok(!w.Store.names().includes('plan.mine'));
  assert.deepStrictEqual(w.touched, []); assert.strictEqual(w.kept.size, 2);
  const own = page(['js/store.js'], '#plan=2.abc'); assert.strictEqual(own.EMBED, false); assert.strictEqual(own.Store.get('look', ''), 'retro');
});

test('its look and ground come from the address, but never one it does not know, or the picture', () => {
  const of = (h) => { const w = page(['js/store.js', 'js/embed.js'], '#show=2.abc' + h); return [w.Store.get('look', ''), w.Store.get('ground', '')]; };
  assert.deepStrictEqual(of('&look=bdf&ground=wire'), ['bdf', 'wire']);
  assert.deepStrictEqual(of('&look=<b>&ground=picture'), ['tactical', 'contour']);
  assert.deepStrictEqual(of(''), ['tactical', 'contour']);
});

test('the embed code holds the plan, and a title cannot break out of it', () => {
  const { Embed } = page(['js/store.js', 'js/embed.js']), link = 'https://map.skyeaterstudio.com/#plan=2.abc';
  const c = Embed.code(link, '"><script>alert(1)</script>', 'bdf', 'picture');
  assert.ok(!c.includes('<script')); assert.strictEqual(c.match(/</g).length, 2);
  assert.ok(c.startsWith('<iframe src="https://map.skyeaterstudio.com/#show=2.abc&#38;look=bdf"'));
  assert.strictEqual(Embed.address(link, 'tactical', 'wire'), 'https://map.skyeaterstudio.com/#show=2.abc&ground=wire');
});

test('a click picks a unit\'s squadron, or on the empty map is the next step', () => {
  const did = [], w = page(['js/store.js', 'js/embed.js'], '#show=2.abc');
  w.Opening = { up: false, titled() { return this.up; } };
  w.Plan = { over: false, ended() { return this.over; }, onward: () => did.push('on'), at: () => 0 };
  w.Embed.wear({ tapSquad: (u) => { did.push('squad ' + u); return true; }, map: { cooperativeGestures: { isEnabled: () => true, isBypassed: (e) => !!e.metaKey } } });
  w.Embed.tap({}, 'ANVIL 1'); w.Embed.tap({}, null); assert.deepStrictEqual(did, ['squad ANVIL 1', 'on']);
  w.Opening.up = true; w.Embed.tap({}, 'ANVIL 1'); assert.strictEqual(did.pop(), 'on'); w.Opening.up = false;   // (under a phase's title, it can't be seen)
  w.Plan.over = true; w.Embed.tap({}, 'ANVIL 1'); w.Embed.tap({}, null); assert.strictEqual(did.length, 2);   // (over: there's nothing under the end card to click)
  assert.deepStrictEqual([{}, { ctrlKey: true }, { metaKey: true }].map(w.Embed.passes), [true, false, false]);   // (a wheel is the page's, but with Ctrl or a Mac's Cmd)
});

test('playing by itself, a step with notes is held long enough to read them', () => {
  const { stay } = page(['js/store.js', 'js/embed.js'], '#show=2.abc').Embed, s = { title: 'Ingress', notes: 'n'.repeat(200) };
  assert.strictEqual(stay({}, true), 2500); assert.strictEqual(stay(s, false), 2500 + 45 * 7); assert.strictEqual(stay(s, true), 2500 + 45 * 207);
});

test('every small map opens, with its ground and bases and nothing else of the game\'s', async () => {
  const { maps } = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps/index.json'), 'utf8'));
  assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, 'maps')).sort(), [...maps.map((m) => m + '.json'), 'index.json'].sort());
  for (const k of maps) {
    assert.deepStrictEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', k + '.json'), 'utf8'))), ['key', 'name', 'size', 'w', 'h', 'step', 'bases', 'heights']);
    const { Game } = page(['js/game.js']);
    assert.strictEqual(await Game.simple(k.toUpperCase()), true, k);
    const m = Game.mapFor('NuclearOption.' + k), R = await Game.relief(m);
    assert.ok(R.w / R.h === m.size[0] / m.size[1] && R.heights.length === R.w * R.h && R.heights.every(Number.isFinite), k);
    assert.ok(R.hi > 500 && R.hi < 4000 && R.lo < 0, k + ' ' + R.lo + ' ' + R.hi); assert.ok(m.bases.length > 0);
    assert.strictEqual(await Game.layers(m), null); assert.strictEqual(Game.names().Multirole1.name, 'KR-67 Ifrit'); assert.ok(Game.statsOf('KR-67 Ifrit').radar > 10000);   // (for the range rings)
  }
  assert.strictEqual(await page(['js/game.js']).Game.simple('terrain_modded'), false);
});

test('with no game files, every map is built in: ground, bases and names, but no pictures', async () => {
  const { Game } = page(['js/game.js']), { maps } = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps/index.json'), 'utf8'));
  assert.strictEqual(await Game.init(), true); assert.strictEqual(Game.small(), true); assert.strictEqual(Game.hasSource(), false);
  assert.deepStrictEqual(Object.keys(Game.maps()).sort(), [...maps].sort());
  const R = await Promise.all(maps.map((k) => Game.relief(Game.mapFor('NuclearOption.' + k))));
  assert.ok(R.every((r) => r.simple && r.heights.length === r.w * r.h));
  assert.strictEqual(await Game.layers(Game.mapFor(maps[0])), null); assert.strictEqual(Game.mapFor('NuclearOption.Modded'), null);
});
