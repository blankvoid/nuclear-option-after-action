/* Finding things in the lists of recordings and plans (lists.js). */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'lists.js'), 'utf8'))(w);
const { match, days, since } = w.Lists;
const at = '28 December Dec 2026 Monday 28/12/2026 22:53';

test('words are found in any order, in the name and the date together', () => {
  for (const q of ['cold front', 'front cold', 'cold front 28 dec', 'dec 28 cold', 'COLD, dec', 'fro 22:5', 'monday front', '']) assert.ok(match(q, 'Cold Front', at), q);
  for (const q of ['cold back', 'cold 27 dec', 'ember', 'cold jan']) assert.ok(!match(q, 'Cold Front', at), q);
});
test('a number is a whole one: a day, or one in a name, not part of another', () => {
  assert.ok(match('5', '05. Furball', at)); assert.ok(match('40', 'FACE40', at)); assert.ok(match('2 dec', 'Domination', '2 December Dec 2026'));
  for (const q of ['2', '8', '53', '22', '20']) assert.ok(!match(q, 'Domination', at), q);
  assert.ok(match('2026', 'Domination', at)); assert.ok(!match('a(b', 'Domination', at));
});
test('days ago go by the calendar, and are found by name', () => {
  const now = new Date(), y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59);
  assert.equal(since(now), 0); assert.equal(since(y), 1);
  assert.ok(match('yesterday 23:59', 'Domination', days(y))); assert.ok(!match('today', 'Domination', days(y))); assert.equal(days(new Date(NaN)), '');
});
