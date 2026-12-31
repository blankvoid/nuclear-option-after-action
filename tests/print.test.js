/* A plan on paper (print.js).
 * Run: node --test tests/print.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const canvas = { getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }), toDataURL: () => 'data:,' };
const w = {}; new Function('window', 'document', 'Emblems', fs.readFileSync(path.join(__dirname, '..', 'js', 'print.js'), 'utf8'))(w, { createElement: () => canvas }, { html: () => '<svg class="emb"></svg>', short: () => 'BDF' });
const { frame, crowd, html } = w.PlanPrint;

function kit(more = {}) {
  const truck = (i) => ({ id: 't' + i, type: 'Truck', side: 'Violet', lon: 0.1, lat: 0.1 }), jets = [1, 2].map((n) => ({ type: 'Jet', label: 'ANVIL ' + n, side: 'Violet', lon: 0, lat: 0 })), tokens = jets.concat(Array.from({ length: 300 }, (_, i) => truck(i)));
  const steps = [{ id: 's1', title: 'Form <up>', notes: 'Stay "low"\n& quiet', phase: 'Ingress' }, { id: 's2', title: '' }], way = { points: [{ at: [0, 0], steps: [0] }], legs: [null, [[0, 0], [0.2, 0.2]]], stops: [] };
  return Object.assign({ app: { groundAt: () => 10, works: () => [], bases: () => [], gridRef: () => 'Aa1', state: {}, reachText: (m) => m + ' m', say() {} }, plan: { title: 'Two </style> <b>Rivers', steps }, own: 'Violet', tokens, lines: [{ kind: 'zone', shape: 'circle', pts: [[0, 0], [0.1, 0]], name: 'Ford', color: 'orange' }], everywhere: [[0, 0], [0.2, 0.2]], reach: () => 0,
    squads: [{ name: 'ANVIL', side: 'Violet', tks: jets }], ktOf: () => 0, typeOf: (k) => ({ name: k, cat: k === 'Jet' ? 'aircraft' : 'vehicle' }), typesOf: (l) => l.length + ' × Jet', flies: (k) => k === 'Jet', fromIdx: () => 0, untilIdx: () => Infinity, poseAt: (t) => ({ lon: t.lon, lat: t.lat, hdg: 0 }),
    phaseAt: () => ({ n: 1, name: 'Ingress', at: 0 }), cardRows: () => ({ rows: [{ i: 0 }], times: {}, total: '30 KM' }), paceOf: () => ({}), stepNumbers: () => '1', HEADS: ['WP', 'GRID', 'DISTANCE', 'HEADING', 'HEIGHT AGL', 'TIME', 'STEP'], cells: () => ['1', 'Aa1', '', '', '', '', 'Form <up>'], facts: () => [['OUR FORCE', '2 AIR']],
    aims: (i) => (i ? [] : [{ n: 3, name: 'REACH · OLD MILL', count: '', ends: '', of: { spots: [{ lon: 0.1, lat: 0 }] } }]), badge: 'bdf', badgeOf: () => 'bdf', path: () => way, foe: (s) => s === 'Orange', map: 'Inverno', sky: () => '16:45 local' }, more);
}

test('a map takes in every place it has to, with room round them, and never comes too close', () => {
  const f = frame([[0, 0], [1, 0.2]], 700, 400);
  assert.ok(f.deg * 700 > 1.1 && f.deg * 400 > 0.2); assert.deepStrictEqual([f.cx, f.cy], [0.5, 0.1]);
  assert.ok(Math.abs(frame([[3, 3]], 700, 400).deg * 700 * 111319.49 - 20000) < 1);
  for (const at of [[], [[NaN, 1]]]) assert.ok(Object.values(frame(at, 700, 400)).every(Number.isFinite));
});

test('units with no callsign are counted, not listed one by one', () => {
  const K = kit(); assert.strictEqual(crowd(K.tokens.slice(2), K), '300 ground units');
  assert.strictEqual(crowd([{ type: 'Jet' }, { type: 'Truck' }], K), '1 aircraft, 1 ground unit'); assert.strictEqual(crowd([], K), '');
  const card = html(K).split('<section class="card"')[1]; assert.ok(card.includes('Also on your side: 300 ground units')); assert.ok((card.match(/Truck/g) || []).length === 0);
});

test('it has every step with its notes and objectives, and a card per squadron', () => {
  const h = html(kit());
  assert.strictEqual((h.match(/<article>/g) || []).length, 2); assert.strictEqual((h.match(/<section class="card"/g) || []).length, 1);
  assert.ok(h.includes('Stay &#34;low&#34;\n&#38; quiet')); assert.ok(h.includes('REACH · OLD MILL'));
  assert.strictEqual((h.match(/class="sky"/g) || []).length, 1);   // (the weather's said when it changes)
  assert.ok(!/NaN|undefined|Infinity/.test(h));
});

test('nothing in a plan can break out of the page', () => {
  const h = html(kit()); assert.ok(!h.includes('<b>Rivers') && !h.includes('Form <up>')); assert.strictEqual((h.match(/<\/style>/g) || []).length, 1);
});

test('with no squadrons there are no cards to tick', () => {
  const h = html(kit({ squads: [] })); assert.ok(!h.includes('Squadron cards') && !h.includes('<section class="card"')); assert.ok(h.includes('>Notes<'));
});
