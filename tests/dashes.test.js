/* Dashed lines that run far off the screen (pen, in js/tools.js): only what's by the screen is drawn, and it looks the same.
 * Run: node --test tests/dashes.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'tools.js'), 'utf8'), W = 1200, H = 800;
const pen = vm.runInNewContext('(' + src.match(/function pen\(ctx\) \{[\s\S]*?\n  \}/)[0] + ')', { innerWidth: W, innerHeight: H, Math, Number });

function draw(pts, dash) {   // -> the pieces put on the canvas
  const subs = [], to = pen({ getLineDash: () => dash, moveTo: (x, y) => subs.push([[x, y]]), lineTo: (x, y) => subs[subs.length - 1].push([x, y]) });
  pts.forEach((p, i) => (p === null ? 0 : i && pts[i - 1] ? to.line(...p) : to.move(...p)));
  return subs;
}
const long = (subs) => subs.reduce((n, s) => n + s.reduce((m, p, i) => m + (i ? Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0), 0);
// how far through its dash the line is at a place on the screen that's on it (null: it isn't there)
function phase(subs, x, y, T) {
  for (const s of subs) { let n = 0; for (let i = 1; i < s.length; i++) { const [ax, ay] = s[i - 1], dx = s[i][0] - ax, dy = s[i][1] - ay, l = Math.hypot(dx, dy) || 1, k = ((x - ax) * dx + (y - ay) * dy) / l / l;
    if (k >= -1e-6 && k <= 1 + 1e-6 && Math.hypot(ax + dx * k - x, ay + dy * k - y) < 1e-3) return (n + k * l) % T; n += l; } }
  return null;
}
const cut = (pts) => { const subs = []; pts.forEach((p, i) => { if (!p) return; if (i && pts[i - 1]) subs[subs.length - 1].push(p); else subs.push([p]); }); return subs; };

test('what is on the screen is dashed just where it was, and next to nothing is drawn off it', () => {
  const dash = [9, 6], lines = [
    [[-300000, 100], [500000, 700]], [[600, 400], [250000, -90000]], [[-5000, -5000], [300, 300], [900, 350], [40000, 90000], [100, 700]],
    [[100, 100], [1100, 700]], [[-9000, 400], [9000, 400]], [[600, -7000], [600, 7000]], [[10, 10], null, [20, 700], [90000, 700]], [[-40, -20], [-30, 900], [500, 500]]];
  for (const pts of lines) {
    const was = cut(pts), now = draw(pts, dash); let seen = 0;
    for (const s of was) for (let i = 1; i < s.length; i++) for (let k = 0; k <= 20000; k += 7) {
      const x = s[i - 1][0] + (s[i][0] - s[i - 1][0]) * k / 20000, y = s[i - 1][1] + (s[i][1] - s[i - 1][1]) * k / 20000;
      if (x < 0 || y < 0 || x > W || y > H) continue;
      seen++; const a = phase([s], x, y, 15), b = phase(now, x, y, 15);
      assert(b !== null, 'missing at ' + x + ',' + y); const d = Math.abs(a - b); assert(Math.min(d, 15 - d) < 0.01, 'moved at ' + x + ',' + y + ': ' + a + ' ' + b);
    }
    assert(seen > 0); assert(long(now) < 5 * (W + H), 'too much drawn: ' + long(now));
  }
});

test('one that never comes near the screen is not drawn, nor one gone to infinity; a plain line is left as it is', () => {
  assert.strictEqual(draw([[-9000, -9000], [-9000, 9000]], [4, 4]).length, 0);
  assert.doesNotThrow(() => draw([[10, 10], [Infinity, 5], [20, 20], [30, 30]], [4, 4]));
  assert.deepStrictEqual(draw([[-9000, 5], [9000, 5]], []), [[[-9000, 5], [9000, 5]]]);
});

test('what the other files ask of the tools is there to be had', () => {
  const list = src.slice(src.lastIndexOf('window.Tools = {')), js = path.join(__dirname, '..', 'js');
  const has = (n) => new RegExp('[{,]\\s*(?:get |set |async )?' + n + '\\s*[,:(}]').test(list) || new RegExp('Tools\\.' + n + ' = ').test(src);
  for (const f of fs.readdirSync(js)) for (const [, n] of fs.readFileSync(path.join(js, f), 'utf8').matchAll(/(?<![\w.])Tools\.(\w+)/g)) assert.ok(has(n), f + ': Tools.' + n);
});
