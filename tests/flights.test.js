/* What the list knows of a recording without opening it, and the copies a browser that can't
 * keep a folder keeps (flights.js, replays.js). */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function page(more = {}) {
  const kept = {}, w = Object.assign({ Store: { get: (k, d) => (k in kept ? JSON.parse(kept[k]) : d), set: (k, v) => { kept[k] = JSON.stringify(v); return true; } } }, more);
  new Function('window', 'indexedDB', src('js/flights.js') + src('js/replays.js'))(w, w.indexedDB);
  return Object.assign(w, { kept });
}
const from = (buf) => { const b = new Blob([buf]); return { size: b.size, part: async (x, y) => b.slice(x, y) }; };
const TEXT = 'FileType=text/acmi/tacview\nFileVersion=2.2\n0,ReferenceTime=2026-12-28T07:01:19Z\n0,Author=Blank\\, Jr\n0,Title=Raid\n0,Theater=NuclearOption.Terrain1\n#100.5\nA1,T=1|1|1,Type=Air,Color=Violet\nED,T=1|1|1,Type=Air,Color=Orange\n#101\nA1,Pilot=Blank\nED,Pilot=Blank\\, Jr\n';
const flight = (end, fill = 0) => Buffer.from(TEXT + ('#' + 200 + '\nA1,T=2|2|2\n').repeat(fill) + '#' + end + '\nA1,T=3|3|3\n');

test('a recording is skimmed for its map, length and side: plain, long, cut short or zipped', async () => {
  const { Flights } = page(), want = { m: 'NuclearOption.Terrain1', s: 400 };
  assert.deepEqual(await Flights.skim(from(Buffer.from(TEXT.replace('Blank\\, Jr\n0', 'Blank\n0') + '#500.5\n'))), { ...want, c: 'violet' });
  assert.equal((await Flights.skim(from(flight(500.5, 300000)))).s, 400);
  const body = zlib.deflateRawSync(flight(500.5)), name = Buffer.from('a.txt.acmi'), lh = Buffer.alloc(30), cd = Buffer.alloc(46), end = Buffer.alloc(22);
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(name.length, 26);
  cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(body.length, 20); cd.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + body.length, 16);
  assert.equal((await Flights.skim(from(Buffer.concat([lh, name, body, cd, name, end])))).s, 400);
  assert.equal(await Flights.skim(from(Buffer.from('not a recording'))), null);
});
test('what is known is kept by name and size, and what opening it adds goes with it', () => {
  const w = page(), f = { name: 'a.acmi', size: 10 };
  w.Flights.note(f, { m: 'x', s: 5 }); w.Flights.note(f, { k: 3, l: 1 }); w.Flights.save();
  assert.deepEqual(w.Flights.info(f), { m: 'x', s: 5, k: 3, l: 1, z: 10 });
  assert.equal(w.Flights.info({ name: 'a.acmi', size: 11 }), null); assert.equal(w.Flights.info({ name: 'toString', size: 1 }), null);
  assert.ok(w.Flights.star(f)); assert.ok(w.Flights.stars().has('a.acmi')); assert.ok(!w.Flights.star(f));
});
