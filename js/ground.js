/* Vehicles: what broad kind each is, and its shape from above, each look its own way (its
 * ship: says which, so they go with its ships). They're named on the map, so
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
  // (and with its underscores as spaces, so a word in it is seen to be one: a mod's "Tank_Mod")
  function kindOf(...names) { const said = names.filter(Boolean).join(' '), n = said + ' ' + said.replace(/_/g, ' '), k = KINDS.find(([, re]) => re.test(n)); return k ? k[0] : 'plain'; }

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

  // Each look's own, by the same names as its ships. Each: (canvas, parts, kind, { hot, pale })
  const STYLES = Looks.drawings('vehicle', { trace, fill, line, cut, box, disc, inset, arms, backed });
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
