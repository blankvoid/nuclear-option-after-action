/* Vehicles: what broad kind each is, and its shape from above, each look its own way (its
 * ship: in looks.js says which, so they go with its ships). They're named on the map, so
 * there are only four kinds, told apart by what sticks out in front:
 *   armour     tanks, carriers, scouts: one gun
 *   defence    missiles, guns and radars against aircraft: two rails, spread
 *   artillery  rockets and ballistic missiles: three tubes, side by side
 *   support    trucks: a cab and a load, nothing in front
 * and plain, a box with a tick ahead of it, for one that's not known.
 *
 * And the ground plans of the few buildings drawn bigger than a dot.
 *
 * window.Ground = { kindOf(names), draw(ctx, how, kind, opt), upright(how), plan(name), KINDS, STYLES }
 */
(function () {
  'use strict';
  const { trace, fill, line, cut, box, disc, inset } = Ships.pen;

  // From what the recording calls it and what the game does; the first that fits
  const KINDS = [
    ['artillery', /MART\b|MLRS|TBM|artillery|ballistic|howitzer/i],
    ['defence', /SAM|SPAAG|CRAM|LADS|laser|\bHEL\b|RAM45|stratolance|boltstrike|air defen[cs]e|radar|fire control|\bAA\b|_AA\b/i],
    ['support', /^(Truck2|HLT)-(L|M|T|FT|E)\b|flatbed|tanker|munitions|tractor|\bCEV\b|dozer/i],
    ['armour', /MBT|IFV|APC|AFV|6x6|linebreaker|UGV|hexhound|LCV|LightTruck|MRAP|\btank\b|\bAT\b/i],
  ];
  function kindOf(...names) { const n = names.filter(Boolean).join(' '), k = KINDS.find(([, re]) => re.test(n)); return k ? k[0] : 'plain'; }

  // Nose up, about a middle of 0, 0, in px. body: solid shapes; arms: what sticks out, as
  // lines; eye: the turret, dish or load, [x, y, how big]
  const PARTS = {
    armour: { body: [[[-3, -4.5], [3, -4.5], [4.6, -2.5], [4.6, 7], [-4.6, 7], [-4.6, -2.5]]], arms: [[[0, 0.5], [0, -10]]], eye: [0, 1.4, 2.1] },
    defence: { body: [box(0, 3.4, 9.4, 7.2)], arms: [[[-1.8, 1], [-4.8, -8.5]], [[1.8, 1], [4.8, -8.5]]], eye: [0, 3.6, 1.9] },
    artillery: { body: [box(0, 3.6, 8.6, 7.4)], arms: [[[-2.9, 0], [-2.9, -7.5]], [[0, 0], [0, -9.5]], [[2.9, 0], [2.9, -7.5]]], eye: [0, 4, 1.7] },
    support: { body: [box(0, -5, 6.4, 4), box(0, 2.6, 8.4, 9)], arms: [], eye: [0, 2.6, 1.9] },
    plain: { body: [box(0, 0, 10, 10)], arms: [[[0, -5], [0, -10]]], eye: null },
  };
  const arms = (c, P, w) => { for (const l of P.arms) line(c, l, w); };
  const backed = (c, P, pale, a = 0.65) => cut(c, pale, a, P.body);   // the screen's colour behind an outline, so it doesn't read as a kink in a contour

  // RETRO's, a sprite each as an old game would have them, a block 1.7 px across
  const SPRITES = {
    armour: ['...#...', '...#...', '...#...', '.#####.', '#######', '##...##', '##...##', '#######', '#######', '##...##'],
    defence: ['#.....#', '##...##', '.#...#.', '.##.##.', '..###..', '#######', '##.#.##', '#######', '##...##'],
    artillery: ['...#...', '#..#..#', '#..#..#', '#..#..#', '#######', '#######', '#.#.#.#', '#######', '##...##'],
    support: ['.#####.', '.#...#.', '.#####.', '...#...', '#######', '#.....#', '#.###.#', '#.....#', '#######'],
    plain: ['...#...', '...#...', '#######', '#.....#', '#.....#', '#.....#', '#######'],
  };

  // By the same names as STYLES in ships.js. Each: (canvas, parts, kind, { hot, pale })
  const STYLES = {
    // TACTICAL: a hologram in slices
    slices(c, P, kind, { pale }) {
      arms(c, P, 1.7); fill(c, ...P.body);
      c.save(); c.beginPath(); for (const b of P.body) trace(c, b); c.clip();
      cut(c, pale, 0.78, [-3, 0.9, 4.4].map((y) => box(0, y, 12, 1.3)));
      c.restore();
    },
    // SLAB: open at the back, a hot core in it
    open(c, P, kind, { hot, pale }) {
      backed(c, P, pale); c.lineCap = c.lineJoin = 'round';
      P.body.forEach((b, i) => { const n = b.length, back = i === P.body.length - 1; line(c, back ? (n === 4 ? [b[3], b[0], b[1], b[2]] : [b[4], b[5], b[0], b[1], b[2], b[3]]) : b, 1.6, !back); });
      arms(c, P, 1.7);
      if (P.eye) { c.fillStyle = hot; fill(c, disc(...P.eye)); }
    },
    // FLAT: a wargame's counter, its turret or load cut out
    counter(c, P, kind, { pale }) { arms(c, P, 2); fill(c, ...P.body); if (P.eye) cut(c, pale, 1, [kind === 'support' ? box(P.eye[0], P.eye[1], 4, 4.6) : disc(...P.eye)]); },
    // RETRO: a sprite
    pegs(c, P, kind, { pale }) {
      const rows = SPRITES[kind], u = 1.7, x0 = -rows[0].length * u / 2, y0 = -rows.length * u / 2;
      cut(c, pale, 0.8, [box(0, 0, 7 * u, rows.length * u)]);
      c.beginPath(); rows.forEach((row, j) => { for (const m of row.matchAll(/#+/g)) c.rect(x0 + m.index * u, y0 + j * u, m[0].length * u, u); }); c.fill();
    },
    // FUSION: a heat signature: cool outside, its engine hot at the back
    heat(c, P, kind, { hot, pale }) {
      backed(c, P, pale); const a = c.globalAlpha;
      c.globalAlpha = a * 0.32; fill(c, ...P.body); c.globalAlpha = a;
      for (const b of P.body) line(c, b, 1.2, true); arms(c, P, 1.3);
      c.fillStyle = hot; fill(c, kind === 'support' ? box(0, -5, 3.4, 1.8) : box(0, 5, 5, 2));
    },
    // CASEFILE: sketched in ink, hatched down one side
    sketch(c, P, kind, { pale }) {
      backed(c, P, pale); c.lineCap = c.lineJoin = 'round';
      P.body.forEach((b, n) => {
        for (const [k, w] of [[0, 1.3], [2.2, 0.6]]) line(c, b.map(([x, y], i) => [x + 0.5 * Math.sin(i * 2.4 + k + n), y + 0.5 * Math.cos(i * 3.1 + k)]), w, true);
        c.save(); c.beginPath(); trace(c, b); c.clip(); for (let y = -8; y < 10; y += 2.3) line(c, [[0.4, y + 2], [5, y - 1.4]], 0.7); c.restore();
      });
      arms(c, P, 1.5);
    },
    // COLOUR: a painted model seen from above: a pale top, the turret or load on it
    wake(c, P, kind, { pale }) {
      arms(c, P, 2); fill(c, ...P.body);
      cut(c, pale, 0.72, P.body.map((b) => { const xs = b.map((p) => p[0]), ys = b.map((p) => p[1]), my = (Math.min(...ys) + Math.max(...ys)) / 2, h = Math.max(...ys) - my, w = Math.max(...xs); return inset(b.map(([x, y]) => [x, y - my]), h, w, 1.2).map(([x, y]) => [x, y + my]); }));
      if (P.eye) fill(c, kind === 'support' ? box(P.eye[0], P.eye[1], 4, 5) : disc(...P.eye));
    },
    // BDF: a staff officer's map symbols, as armies draw them: a frame with a sign in it.
    // They stay upright; a tick on the frame has its heading
    frames(c, P, kind, { pale, turn = 0 }) {
      const w = 8, h = 5.4, f = box(0, 0, w * 2, h * 2);
      cut(c, pale, 0.75, [f]); line(c, f, 1.4, true);
      c.lineCap = 'round'; c.beginPath(); c.lineWidth = 1.3;
      if (kind === 'armour') { c.moveTo(-2, -2.2); c.lineTo(2, -2.2); c.arc(2, 0, 2.2, -Math.PI / 2, Math.PI / 2); c.lineTo(-2, 2.2); c.arc(-2, 0, 2.2, Math.PI / 2, Math.PI * 1.5); }   // a track
      else if (kind === 'defence') { c.moveTo(-w, h); c.bezierCurveTo(-w * 0.6, -h * 0.75, w * 0.6, -h * 0.75, w, h); }   // a dome over it
      else if (kind === 'support') { c.moveTo(-w, h * 0.4); c.lineTo(w, h * 0.4); }   // supply
      c.stroke();
      if (kind === 'artillery') fill(c, disc(0, 0, 2.2));   // a cannonball
      const x = Math.sin(turn), y = -Math.cos(turn), k = Math.min(w / Math.max(1e-6, Math.abs(x)), h / Math.max(1e-6, Math.abs(y)));
      line(c, [[x * k, y * k], [x * (k + 3.4), y * (k + 3.4)]], 1.6);
    },
    // PALA: two facets, one in shade, and a lit edge
    facets(c, P, kind, { hot }) {
      const a = c.globalAlpha;
      arms(c, P, 1.8);
      for (const b of P.body) {
        const ys = b.map((p) => p[1]), x = Math.max(...b.map((p) => p[0])), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const wedge = [[0, y0 - 0.8], [x, y0 + 1.4], [x, y1 - 1], [x * 0.7, y1]], left = wedge.map(([u, v]) => [-u, v]);
        cut(c, '#000000', 0.5, [[...left, [0, y1]]]);
        fill(c, [...wedge, [0, y1]]); c.globalAlpha = a * 0.42; fill(c, [...left, [0, y1]]); c.globalAlpha = a;
        c.save(); c.strokeStyle = hot; line(c, [[0, y0 - 0.8], [0, y1 - 1]], 0.9); c.restore();
      }
    },
  };
  const upright = (how) => how === 'frames';

  // opt: edge, how much wider than it the dark edge round it is (when that's what's being
  // drawn, in the colour that's set); hot, for what's lit; pale, the screen's own colour;
  // turn, its heading on the screen, for a style that's kept upright
  function draw(c, how, kind, { edge = 0, hot = c.strokeStyle, pale = c.strokeStyle, turn = 0 } = {}) {
    const P = PARTS[kind] || PARTS.plain;
    if (edge && how !== 'frames') { c.lineJoin = 'round'; for (const b of P.body) line(c, b, 1 + edge, true); arms(c, P, 1.8 + edge); return; }
    if (edge) { line(c, box(0, 0, 16, 10.8), 1.4 + edge, true); return; }
    (STYLES[how] || STYLES.counter)(c, P, PARTS[kind] ? kind : 'plain', { hot, pale, turn });
  }

  // Buildings are all the same small dot, but for these, which are drawn as their ground
  // plans, front up, in px: a hangar open at its front, a factory a long hall with a wing.
  // By the recording's name for them; null for the rest
  const hangar = (w, h) => { const x = w / 2, y = h / 2; return [[-x, y], [-x, -y], [-x * 0.55, -y], [-x * 0.55, -y * 0.2], [x * 0.55, -y * 0.2], [x * 0.55, -y], [x, -y], [x, y]]; };
  const factory = (w, h) => { const x = w / 2, y = h / 2; return [[-x, -y], [x * 0.3, -y], [x * 0.3, -y * 0.1], [x, -y * 0.1], [x, y], [-x, y]]; };
  const PLANS = [
    [/^hangar_large/i, hangar(11, 10)], [/^hangar_(underground_)?med/i, hangar(9, 8)], [/^(shelter|revetment|hangar)/i, hangar(6.5, 6)],
    [/^factory_?large/i, factory(10, 14)], [/^factory/i, factory(8, 9)], [/^(refinery|enrichmentplant)/i, factory(12, 14)],
  ];
  function plan(name) { const p = PLANS.find(([re]) => re.test(name || '')); return p ? p[1] : null; }

  window.Ground = { kindOf, draw, upright, plan, KINDS, STYLES };
})();
