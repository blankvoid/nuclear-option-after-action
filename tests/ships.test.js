const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const w = { console }; w.window = w; vm.createContext(w);
const looks = ['js/looks.js', ...read('index.html').replace('js/sign.js', 'looks/carcosa.js').match(/looks\/\w+\.js/g)];   // (in the page's order)
for (const f of [...looks, 'js/ships.js']) vm.runInContext(read(f), w);
const { Ships, Looks } = w, units = JSON.parse(read('maps/index.json')).units;

test('every ship in the game has a size, by the name the game shows', () => {
  const ships = Object.values(units).filter((u) => u[1] === 'ship').map((u) => u[0]);
  assert.deepStrictEqual(ships.filter((n) => !Ships.HULLS[n]), []);
});

test('a longer ship is drawn longer, and a big one longer for its width than a small one', () => {
  const by = Object.keys(Ships.HULLS).sort((a, b) => Ships.HULLS[a][0] - Ships.HULLS[b][0]).map((n) => Ships.size(n));
  by.forEach((h, i) => { assert(h.l > h.w); if (i) assert(h.l >= by[i - 1].l); });
  const slim = (n) => Ships.size(n).l / Ships.size(n).w, big = Ships.size('Hyperion Class Carrier').l;
  assert(big > 2 * Ships.size('Shard Class Corvette').l && big < 40);   // (not so big it hides what's round it)
  assert(slim('Annex Class Carrier') > slim('Shard Class Corvette'));
});

test('a ship that is not in the list goes by the game\'s figure, or as a corvette', () => {
  const near = (a, b) => assert(Math.abs(a - b) < 0.2, a + ' ' + b);
  near(Ships.size('New Class Cruiser').l, Ships.size('Shard Class Corvette').l);
  near(Ships.size('New Class Cruiser', 162).l, Ships.size('Dynamo Class Destroyer').l);
  assert.strictEqual(Ships.size('New Class Carrier', 300).deck, true); assert.strictEqual(Ships.size(null).deck, false);
});

test('each look has a ship of its own, drawn within its size', () => {
  const hows = Object.values(Looks.LOOKS).map((l) => l.ship);
  assert.deepStrictEqual(hows.filter((h) => !Ships.STYLES[h]), []); assert.strictEqual(new Set(hows).size, hows.length);
  for (const how of hows) for (const n of Object.keys(Ships.HULLS)) {
    const h = Ships.size(n);
    for (const [x, y] of Ships.STYLES[how].body(h.l / 2, h.w / 2, h.deck)) assert(Math.abs(x) <= h.w / 2 + 1e-6 && Math.abs(y) <= h.l / 2 + 1e-6, how + ' ' + n);
  }
});
