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
  assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, 'maps')).sort(), [...maps.map((m) => m + '.json'), 'index.json', 'works.json'].sort());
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

test("what stands in the sea off Inverno, and Ignus's small islets, come with the ground as outlines; a map without any, or no list, is still a map", async () => {
  const { Game } = page(['js/game.js']), { maps } = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps/index.json'), 'utf8')); await Game.init();
  const at = async (G, k) => G.relief(G.mapFor('NuclearOption.' + k)), R = await at(Game, 'terrain_inland1');
  assert.strictEqual(R.works.length, 1); assert.strictEqual((await at(Game, 'terrain1')).works.length, 0);
  const atoll = (await at(Game, 'terrain_naval')).works.find((w) => { const xs = w.filter((v, i) => i % 2 === 1); return Math.min(...xs) < -59700 && Math.max(...xs) > -59700; });
  assert.ok(atoll && atoll[0] === 0 && atoll.length > 20);   // (the resupply point's islet, too small for the heights: its own shore, at the sea's height)
  const [h, ...p] = R.works[0]; assert.ok(h > 5 && h < 100); assert.strictEqual(p.length % 2, 0);
  const inside = (x, z) => { let n = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; if ((p[i + 1] > z) !== (p[j + 1] > z) && x < p[i] + (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1])) n++; } return n % 2 === 1; };
  for (const [x, z] of [[-23524, 63800], [-21695, 63692], [-19899, 63335], [-18165, 62746], [-16522, 61936], [-14999, 60919], [-13622, 59711]]) {
    assert.ok(inside(x, z), x + ' ' + z);   // (all seven platforms)
    assert.ok(R.heights[Math.floor((0.5 - z / 163840) * R.h) * R.w + Math.floor((x / 163840 + 0.5) * R.w)] <= 0);   // (the heights haven't got them: if they do one day, they'd be drawn twice)
  }
  assert.strictEqual(R.built.domes.length, 6);   // (the seventh, the most western, is still being built)
  for (const [x, z, r, foot, top] of R.built.domes) { assert.ok(inside(x, z)); assert.ok(r > 400 && r < 600 && foot >= 0 && top > foot + 200); }
  for (const k of maps) for (const l of (await at(Game, k)).built.lines) {   // bridges' skylines, and their towers from the sea up
    assert.ok(l.length >= 6 && l.length % 3 === 0 && l.every(Number.isFinite), k);
    if (l.length === 6) assert.ok(l[1] === 0 && l[4] > 100 && l[0] === l[3] && l[2] === l[5], k);
  }
  assert.ok(!inside(-20800, 64200) && !inside(-26000, 63700));
  const w = page(['js/game.js']), was = w.fetch; w.fetch = async (u) => (/works/.test(u) ? { ok: false, status: 404 } : was(u)); await w.Game.init();
  const S = await at(w.Game, 'terrain_inland1'); assert.strictEqual(S.works.length + S.built.domes.length + S.built.lines.length, 0); assert.strictEqual(S.w, R.w);
});

test('with no game files, every map is built in: ground, bases and names, but no pictures', async () => {
  const { Game } = page(['js/game.js']), { maps } = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps/index.json'), 'utf8'));
  assert.strictEqual(await Game.init(), true); assert.strictEqual(Game.small(), true); assert.strictEqual(Game.hasSource(), false);
  assert.deepStrictEqual(Object.keys(Game.maps()).sort(), [...maps].sort());
  const R = await Promise.all(maps.map((k) => Game.relief(Game.mapFor('NuclearOption.' + k))));
  assert.ok(R.every((r) => r.simple && r.heights.length === r.w * r.h));
  assert.strictEqual(await Game.layers(Game.mapFor(maps[0])), null); assert.strictEqual(Game.mapFor('NuclearOption.Modded'), null);
});
