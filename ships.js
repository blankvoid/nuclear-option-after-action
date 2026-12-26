/* Ships: how big to draw each, and its shape from above, each look its own way (its
 * ship: in looks.js), to go with its aircraft.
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
  // An outline in steps, as an old screen has it: rows of blocks, each as wide as the shape there
  function stepped(a, b, deck) {
    const rows = Math.max(5, Math.round(a / 1.5)), h = 2 * a / rows, right = [], left = [];
    for (let i = 0; i < rows; i++) {
      const y = -a + i * h, w = deck ? (i ? 1 : 0.6) : Math.min(1, Math.ceil(3 * (i + 0.5) * h / bowOf(a, b)) / 3);
      right.push([b * w, y], [b * w, y + h]); left.unshift([-b * w, y + h], [-b * w, y]);
    }
    return right.concat(left);
  }

  const STYLES = {
    // TACTICAL, a hologram: the ship in slices of light, bow to stern, off the table
    slices: {
      body: outline,
      draw(c, a, b, deck, body, { pale }) {
        const n = along(a, 3.2, 4), h = 2 * a / n;
        fill(c, body);
        c.save(); c.beginPath(); trace(c, body); c.clip();
        cut(c, pale, 0.78, Array.from({ length: n - 1 }, (_, i) => box(0, -a + (i + 1) * h, b * 2, h * 0.42)));
        c.restore();
        if (deck) line(c, body, 0.9, true);
      },
    },
    // SLAB, with its open vee: a hull open at the stern round a hot core; a carrier has the
    // lights of its landing strip instead
    open: {
      body: (a, b, deck) => { const p = outline(a, b, deck); return deck ? [[-b * 0.6, a], [-b, a * 0.55], [-b, -a * 0.2], [-b * 0.45, -a * 0.6], [-b * 0.3, -a], [b * 0.5, -a], [b, -a * 0.6], [b, a]] : [p[3], p[4], p[0], p[1], p[2]]; },
      loose: true,
      draw(c, a, b, deck, body, { hot }) {
        c.lineCap = c.lineJoin = 'round';
        line(c, body, 1.8);
        c.fillStyle = hot;
        const s = strip(a, b), n = along(a, 7, 4);
        if (deck) for (let i = 0; i < n; i++) fill(c, disc(...between(s, i / (n - 1)), i ? 1 : 1.7));
        else fill(c, disc(0, a * 0.4, Math.min(2.1, b * 0.52)));
      },
    },
    // FLAT, a wargame's counter: solid, with its turrets cut out, the more the longer it is;
    // on a carrier, planes parked down the deck
    counter: {
      body: outline,
      draw(c, a, b, deck, body, { pale }) {
        const marks = [], n = deck ? along(a, 9, 2) : a < 7 ? 0 : along(a, 8);
        for (let i = 0; i < n; i++) {
          const y = -a * 0.35 + (n > 1 ? i / (n - 1) : 0.5) * a * 1.05;
          marks.push(deck ? [[0, y - 2.6], [2.6, y + 2.2], [0, y + 0.9], [-2.6, y + 2.2]] : disc(0, y, Math.min(1.5, b * 0.42)));
        }
        fill(c, body); cut(c, pale, 1, marks);
      },
    },
    // RETRO, the board game's pieces, in blocks: a peg hole for each hit it takes to sink one,
    // two for a boat to five for a carrier
    pegs: {
      body: stepped,
      draw(c, a, b, deck, body, { pale }) {
        const n = a < 7 ? 2 : a < 12 ? 3 : a < 16 ? 4 : 5, d = Math.min(2.4, b * 0.75), from = n > 2 ? -0.5 : -0.05;
        fill(c, body); cut(c, pale, 1, Array.from({ length: n }, (_, i) => box(0, a * (from + (0.75 - from) * i / (n - 1)), d, d)));
      },
    },
    // FUSION, what a heat camera makes of it: rings, one in another, to a hot middle, aft
    // where its engines are; its heading out in front
    heat: {
      body: (a, b) => [[0, -a * 0.7], [b * 0.8, -a * 0.35], [b, a * 0.45], [b * 0.55, a], [-b * 0.55, a], [-b, a * 0.45], [-b * 0.8, -a * 0.35]],
      draw(c, a, b, deck, body, { hot }) {
        const g = c.globalAlpha, ring = (f) => body.map(([x, y]) => [x * f, a * 0.35 + (y - a * 0.35) * f]);
        c.lineJoin = 'round';
        line(c, body, 1.2, true); line(c, [[0, -a], [0, -a * 0.7]], 1.5);
        c.globalAlpha = g * 0.4; fill(c, ring(0.68)); c.globalAlpha = g;
        if (a > 9) line(c, ring(0.66), 0.9, true);
        c.fillStyle = hot; fill(c, ring(deck ? 0.36 : 0.3));
      },
    },
    // CASEFILE, sketched in ink from a photograph: gone round twice, not quite the same way
    // each time, and hatched down one side; a carrier's strip is dashed in
    sketch: {
      body: outline,
      draw(c, a, b, deck, body) {
        const off = (k) => body.map(([x, y], i) => [x + 0.55 * Math.sin(i * 2.4 + k), y + 0.7 * Math.cos(i * 3.1 + k)]);
        c.lineJoin = c.lineCap = 'round';
        line(c, off(0), 1.3, true); line(c, off(2.2), 0.7, true);
        c.save(); c.beginPath(); trace(c, body); c.clip();
        for (let y = -a; y < a + b; y += 2.8) line(c, [[deck ? b * 0.45 : 0, y + b * 0.4], [b, y - b * 0.4]], 0.8);
        c.restore();
        if (deck) { c.setLineDash([3, 2.4]); line(c, strip(a, b), 1.1); c.setLineDash([]); }
      },
    },
    // COLOUR, seen from a plane: a pale deck with its bridge on it, or a carrier's painted
    // strip and island, and a wake behind it when it's under way
    wake: {
      body: outline,
      draw(c, a, b, deck, body, { pale, way }) {
        const own = c.fillStyle, g = c.globalAlpha;
        if (way > 0) {
          const long = (6 + a * 0.9) * way;
          c.save(); c.strokeStyle = pale; c.shadowBlur = 0; c.lineCap = 'round';
          for (const [f, k] of [[0.5, 0.85], [1, 0.4]]) { c.globalAlpha = g * k; for (const x of [-1, 1]) line(c, [[x * b * 0.6, a + 1.5], [x * (b * 0.6 + long * 0.3 * f), a + 1.5 + long * f]], 1.5); }
          c.restore();
        }
        fill(c, body);
        c.fillStyle = pale; c.globalAlpha = g * 0.75; fill(c, inset(body, a, b, 1.4)); c.globalAlpha = g; c.fillStyle = own;
        if (deck) { fill(c, band(strip(a, b), 1.5)); fill(c, box(b * 0.6, -a * 0.02, b * 0.34, a * 0.34)); } else { fill(c, box(0, a * 0.2, b * 0.9, a * 0.42)); if (a > 9) fill(c, disc(0, -a * 0.32, b * 0.3)); }
      },
    },
    // BDF, off the damage control board: an outline in compartments, the bow one filled in;
    // a carrier's have a passage down the middle
    frames: {
      body: outline,
      draw(c, a, b, deck, body) {
        const n = along(a, 6.5, 2), at = (i) => -a + 2 * a * i / n;
        line(c, body, 1.4, true);
        c.save(); c.beginPath(); trace(c, body); c.clip();
        fill(c, box(0, (at(0) + at(1)) / 2, b * 2, at(1) - at(0)));
        for (let i = 2; i < n; i++) line(c, [[-b, at(i)], [b, at(i)]], 0.9);
        if (deck) line(c, [[0, at(1)], [0, a]], 0.9);
        c.restore();
      },
    },
    // PALA, with its delta: armour in hard facets, one side in shade, and the ridge lit; a
    // carrier's ridge runs along its strip
    facets: {
      body: (a, b, deck) => (deck ? [[-b * 0.2, -a], [b * 0.5, -a], [b, -a * 0.45], [b, a], [-b * 0.55, a], [-b, a * 0.4], [-b, -a * 0.1]] : [[0, -a], [b, a * 0.45], [b * 0.65, a], [-b * 0.65, a], [-b, a * 0.45]]),
      draw(c, a, b, deck, body, { hot }) {
        const g = c.globalAlpha, [top, end] = deck ? [[-b * 0.2, -a], [b * 0.2, a]] : [[0, -a], [0, a]];
        const port = deck ? [top, end, body[4], body[5], body[6]] : [top, end, body[3], body[4]], star = deck ? [top, body[1], body[2], body[3], end] : [top, body[1], body[2], end];
        fill(c, star); c.globalAlpha = g * 0.4; fill(c, port); c.globalAlpha = g;
        line(c, body, 0.9, true);
        c.strokeStyle = hot; line(c, [top, between([top, end], 0.8)], 1.1);
      },
    },
  };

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
