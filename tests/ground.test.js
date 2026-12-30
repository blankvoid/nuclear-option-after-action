const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const w = { console }; w.window = w; vm.createContext(w);
const looks = ['js/looks.js', ...read('index.html').replace('js/sign.js', 'looks/carcosa.js').match(/looks\/\w+\.js/g)];   // (in the page's order)
for (const f of [...looks, 'js/ships.js', 'js/ground.js']) vm.runInContext(read(f), w);
const { Ground, Looks } = w, units = JSON.parse(read('maps/index.json')).units;

test('every vehicle in the game is one of the four kinds', () => {
  const plain = Object.entries(units).filter(([, u]) => u[1] === 'vehicle').filter(([k, u]) => Ground.kindOf(k, u[0]) === 'plain').map(([k]) => k);
  assert.deepStrictEqual(plain, []);
});

test('vehicles go in the kind they belong to', () => {
  const is = (kind, ...keys) => keys.forEach((k) => assert.strictEqual(Ground.kindOf(k, units[k] && units[k][0]), kind, k));
  is('armour', 'MBT', 'MBT1', '6x6_1_AT', 'AFV8_IFV', 'Linebreaker_APC', 'LCV45', 'LightTruck1_AT', 'UGV1_grenade', 'Truck2-MRAP', 'L7');
  is('defence', '6x6_1_AA', 'AFV8_SAM', 'LightTruck1_AA', 'SPAAG2', 'SAMTrailer1', 'RadarSAM1', 'HLT-R', 'Truck2-R', 'HLT-FC', 'Truck2-LADS', 'LaserTrailer1', 'CRAMTrailer1', 'UGV1_SAM', 'RadarContainer1', 'Truck2-RSAM');
  is('artillery', 'HLT-MART', 'Truck2-MLRS', 'HLT-TBM', 'Truck2-TBM-N');
  is('support', 'HLT-T', 'HLT-FT', 'HLT-M', 'HLT-L', 'HLT-E', 'Truck2-L', 'Truck2-M', 'Truck2-FT', 'UGVDozer1');
  is('armour', 'Tank_Mod', 'Heavy_tank_2', 'AT_Mod'); is('defence', 'AA_Mod');   // (a mod's)
  is('support', 'Fuel_Tanker');
  assert.strictEqual(Ground.kindOf('Something New', null), 'plain');
});

test('each look draws all of them, and leaves the canvas as it found it', () => {
  for (const l of Object.values(Looks.LOOKS)) {
    assert(Ground.STYLES[l.ship], l.name);
    for (const kind of ['armour', 'defence', 'artillery', 'support', 'plain']) for (const edge of [0, 3]) {
      let marks = 0, deep = 0;
      const c = new Proxy({ globalAlpha: 1, strokeStyle: '#ffffff', fillStyle: '#ffffff' }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fill' || k === 'stroke') marks++; if (k === 'save') deep++; if (k === 'restore') deep--; assert(a.every((v) => typeof v !== 'number' || Number.isFinite(v)), k); }) });
      Ground.draw(c, l.ship, kind, { edge, hot: '#fff', pale: '#000', turn: 1 });
      assert(marks > 0); assert.strictEqual(deep, 0);
    }
  }
});

test('hangars and factories have plans, the bigger ones bigger, and other buildings none', () => {
  const wide = (n) => { const p = Ground.plan(n); return p && Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])); };
  assert(wide('hangar_large1') > wide('hangar_med') && wide('hangar_med') > wide('shelter1'));
  assert(wide('factory_large') > wide('factory_tall')); assert(wide('FactoryLarge (3)')); assert(wide('refinery_main'));
  for (const n of ['residential_1d', 'pylon1 (28)', 'industrial_1a', 'ammunitionBunker', undefined]) assert.strictEqual(Ground.plan(n), null);
});
