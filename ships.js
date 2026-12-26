/* Ships: how big to draw each, and its shape from above, each look its own way (its
 * ship: see looks/), to go with its aircraft.
 *
 * window.Ships = { HULLS, STYLES, size(name, metres) -> { l, w, deck }, draw(ctx, how, hull, opt) }
 */
(function () {
  'use strict';

  // Each one's length and width in metres, as the wiki lists them (nuclearoption.wiki.gg,
  // Naval Assets, December 2026), and whether it's a carrier, with a flight deck
  const HULLS = {
    'Surf Class Patrol Boat': [30, 8], 'OTB-31 landing craft': [26.1, 13.9], 'Shard Class Corvette': [76.2, 10.5], 'Cursor Class LFD': [96, 36, true],
    'Argus Class Frigate': [112, 15], 'Dynamo Class Destroyer': [162, 22], 'Annex Class Carrier': [242, 40, true], 'Hyperion Class Carrier': [267, 64, true],
  };
  // How long and wide to draw one, in pixels. A carrier is ten times as long as a patrol
  // boat: to scale, one of them would be too big or too small to use, so the differences are
  // drawn in, the widths more than the lengths (a big ship looks long, not just large).
  // One that isn't in the list goes by the game's own figure for it, or else as a corvette
  function size(name, metres) {
    const long = metres || 76.2, [l, w, deck] = HULLS[name] || [long, long / 7, /carrier/i.test(name || '')];
    return { l: Math.max(13, 16 * (l / 76.2) ** 0.7), w: 7 * (w / 10.5) ** 0.33, deck: !!deck };
  }

  // Outlines, bow up, about a middle of 0, 0: a is half the length and b half the width.
  // A warship: a bow a little longer than it's wide, however long the rest is
  const bowOf = (a, b) => Math.min(a * 1.12, b * 2.6);
  const hullOf = (a, b) => { const y = bowOf(a, b) - a; return [[0, -a], [b, y], [b * 0.75, a], [-b * 0.75, a], [-b, y]]; };
  // A carrier: a blunt bow, and the deck out over the port side for landing at an angle
  const deckOf = (a, b) => [[-b * 0.3, -a], [b * 0.5, -a], [b, -a * 0.6], [b, a * 0.8], [b * 0.7, a], [-b * 0.6, a], [-b, a * 0.55], [-b, -a * 0.2], [-b * 0.45, -a * 0.6]];
  const outline = (a, b, deck) => (deck ? deckOf(a, b) : hullOf(a, b));
  // The landing strip, from the stern to the port bow: its two ends
  const strip = (a, b) => [[b * 0.2, a * 0.72], [-b * 0.42, -a * 0.42]];

  // One drawn: c the canvas, turned to its heading, in the ship's colour. Each has its
  // body (what the dark edge goes round) and what's drawn
  const trace = (c, pts, shut = true) => { pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (shut) c.closePath(); };
  const fill = (c, ...shapes) => { c.beginPath(); for (const s of shapes) trace(c, s); c.fill('evenodd'); };   // (a shape in a shape is a hole)
  // Shapes cut out of one that's drawn, in the screen's colour and after it: the ship's glow
  // would fill a real hole that small
  const cut = (c, dark, how, shapes) => { if (!shapes.length) return; c.save(); c.shadowBlur = 0; c.fillStyle = dark; c.globalAlpha *= how; c.beginPath(); for (const s of shapes) trace(c, s); c.fill(); c.restore(); };
  const line = (c, pts, width, shut = false) => { c.lineWidth = width; c.beginPath(); trace(c, pts, shut); c.stroke(); };
  const band = ([p, q], t) => { const dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, x = -dy / n * t / 2, y = dx / n * t / 2; return [[p[0] + x, p[1] + y], [q[0] + x, q[1] + y], [q[0] - x, q[1] - y], [p[0] - x, p[1] - y]]; };
  const box = (x, y, w, h) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
  // How many of something go along a ship, one to every so many px: turrets, frames, pegs
  const along = (a, every, least = 1) => Math.max(least, Math.round(2 * a / every));
  // The outline nearer the middle by so many px on each side
  const inset = (pts, a, b, by) => pts.map(([x, y]) => [x * Math.max(0, 1 - by / b), y * Math.max(0, 1 - by * 1.3 / a)]);
  const disc = (x, y, r) => Array.from({ length: 10 }, (_, i) => [x + r * Math.cos(i * Math.PI / 5), y + r * Math.sin(i * Math.PI / 5)]);
  const between = ([p, q], f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];

  // Each look's own, by name: { body(a, b, deck), draw(c, a, b, deck, body, { hot, pale, way }) }
  const STYLES = Looks.drawings('ship', { outline, strip, trace, fill, cut, line, band, box, along, inset, disc, between, bowOf });

  // hull: from size(). opt: edge, how much wider than the ship the dark edge round it is
  // (when that's what's being drawn, in the colour that's set); hot, for what's lit; pale,
  // the screen's own colour, for a deck, a wake and what's cut out; way, how much of a wake (0 to 1)
  function draw(c, how, hull, { edge = 0, hot = c.strokeStyle, pale = c.strokeStyle, way = 0 } = {}) {
    const s = STYLES[how] || STYLES.counter, a = hull.l / 2, b = hull.w / 2, body = s.body(a, b, hull.deck);
    if (edge) { c.lineJoin = 'round'; line(c, body, 1.5 + edge, !s.loose); if (!s.loose) fill(c, body); return; }
    s.draw(c, a, b, hull.deck, body, { hot, pale, way });
  }

  // (pen: for ground.js, which draws vehicles the same ways)
  window.Ships = { HULLS, STYLES, size, draw, pen: { trace, fill, line, cut, box, disc, inset, between } };
})();
