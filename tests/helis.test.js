/* The game's recorder calls helicopters fixed wing: they're told by name, and nothing else is.
 * Run: node --test tests/helis.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const w = { console, TextDecoder }; w.window = w; vm.createContext(w);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/acmi.js'), 'utf8'), w);
const kinds = (names) => Array.from(w.ACMI.parse('FileType=text/acmi/tacview\nFileVersion=2.2\n#0\n' + names.map((n, i) => 'a' + i + ',T=1|1|1000,Type=Air+FixedWing,Name=' + n).join('\n') + '\n#5\na0,T=1|1|1000\n').objects, (o) => o.kind);

test('helicopters recorded as fixed wing are helicopters', () => {
  assert.deepEqual(kinds(['AttackHelo1', 'UtilityHelo1', 'QuadVTOL1', 'UH-60M', 'Mi-24']), Array(5).fill('heli'));
});
test('jets are still jets', () => {
  const jets = ['Fighter1', 'SmallFighter1', 'FastBomber1', 'Multirole1', 'CAS1', 'COIN', 'CI-22', 'EW1', 'CargoJet1', 'Darkreach', 'SFB', 'FS-12', 'trainer', 'VTOLTrainer1', 'UCAV1'];
  assert.deepEqual(kinds(jets), jets.map(() => 'air'));
});
