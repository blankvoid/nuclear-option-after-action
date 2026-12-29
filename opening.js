/* How a briefing opens: PRESENT brings the map up in a way of its own for
 * each look, which is in that look's file (its opening:, in looks/).
 *
 * Nothing in them flashes quickly over much of the screen: at most about twice a second.
 *
 * Any key or click goes straight to the briefing. With reduced motion asked for, it's a
 * short fade. All of it is drawn on canvases (the ground's, and one over the units), so a
 * plan's video has it too.
 *
 * Each scene is { time, units: [from, to], order(u) -> 0..1, span, unit(...), turn, ground(g, t), over(g, t) },
 * t in seconds. ground() draws the map: what isn't there yet is a veil over the map picture.
 * And if it needs them: lines: true, for the ground's lines (one with a turn has them anyway); swept: true,
 * its units come up when order() says, not evenly; reveal(path, x0, y0, x1, y1, k), how a new drawing in
 * a plan comes in: what shows of its box, k of the way through.
 *
 * And how a replay closes, each look's own too (its closing:): see below.
 *
 * read: { since, from, to, till, text(info, scene) }, if it has words to read. They're up from since to till, and
 * between from and to, when little else is going on, its time runs slower: as slow as it takes to read them, or (most) this many seconds, where it's to keep moving.
 *
 * live: true, for one that's only over the map: the map's drawn as ever, not by ground().
 *
 * wait: [a, b], a closing's: at a it's all there to read, and it stays so till a click or a key;
 * then it goes on from b, which has the same picture, to its end. (A video doesn't wait.)
 *
 * window.Opening = { init(app), start(info), stop(), on(), live(), waiting(), step(now), ground(g), over(), hides(o), marks(), canvas(),
 *                    arrivals(plan, live, t, now, drawings), arrive(g), reveal(g, drawing, pts), arriving(),
 *                    title(info, then), titled(), hurry(), untitle(), drawTitle(), ending(info), ended() }
 */
(function () {
  'use strict';
  let eat = false, app = null, S = null, T = null, cv = null, g2 = null;
  const TAU = Math.PI * 2;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));   // how far t is from a to b
  const out = (x) => 1 - Math.pow(1 - x, 3), inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const over_ = (x) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);   // past the end a little, and back
  const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };   // the same 0..1 for the same n
  const rgba = (c, a) => Wire.rgba(c, clamp(a));

  // ---------- what the scenes draw with ----------
  // (the end of a briefing in somebody else's page stops at its bar of buttons: embed.js)
  const foot = () => (window.EMBED && window.Embed ? Embed.foot() : 0);
  const W = () => innerWidth, H = () => innerHeight - (T && T.end && !S ? foot() : 0);
  // the map picture hidden, by this much, all over or outside a path
  function veil(g, a, but) {
    if (a <= 0) return;
    g.fillStyle = rgba(S.look.ui.bg, a);
    if (!but) { g.fillRect(0, 0, W(), H()); return; }
    const p = new Path2D(); p.rect(0, 0, W(), H()); p.addPath(but);
    g.fill(p, 'evenodd');
  }
  // the finished ground, all of it or inside a path (only once the camera's where it'll stay)
  function full(g, a, inside) {
    if (a <= 0 || !S.full) return;
    g.save(); if (inside) g.clip(inside);
    g.globalAlpha = a; g.drawImage(S.full, 0, 0, W(), H()); g.restore();
  }
  // The ground's lines, each drawn as far as upTo(line) says (0 to 1), its heights times
  // rise and no higher than cap. hot: a colour for those being drawn now; tips: a light at each pen
  function lines(g, a, upTo, { rise = 1, cap = Infinity, hot = null, tips = 0, wide = 0 } = {}) {
    if (a <= 0) return;
    const put = Wire.pen(app.map), E = app.E() * rise, paths = [0, 1, 2, 3].map(() => new Path2D()), now = new Path2D(), pens = [], L = S.look, h = Wire.hairline(g);
    for (const l of S.lines) {
      const k = upTo(l);
      if (k <= 0) continue;
      const busy = k < 1, q = put(hot && busy ? now : paths[l.kind], l, k, E, cap);
      if (busy && tips && q && l.kind !== 0 && pens.length < 400) pens.push(q);
    }
    const dim = Wire.groundDim(L), col = L.terrain.contour || L.ui.ui, ui = L.wire || L.ui.ui, faint = app.state.ground === 'picture';
    g.save(); g.globalAlpha = a; g.lineJoin = 'round';
    const line = (p, c, b, w) => { g.strokeStyle = rgba(c, b); g.lineWidth = w; g.stroke(p); };
    line(paths[0], col, (L.flat ? (faint ? 0.45 : 0.55) : faint ? 0.28 : 0.42) * dim, h);
    line(paths[1], col, L.flat ? 0.9 : (faint ? 0.6 : 0.9) * dim, L.flat ? 1.5 : h);
    line(paths[3], ui, 0.24 * dim, h);
    if (L.glow) line(paths[2], L.terrain.coast || L.ui.hi, 0.14, 5);
    line(paths[2], L.terrain.coast || L.ui.hi, 0.85, 1.4);
    if (hot) { if (wide) line(now, hot, 0.16, wide); line(now, hot, 0.9, h); }
    if (tips) { g.fillStyle = rgba(L.ui.hi, 0.9); for (const q of pens) g.fillRect(q[0] - tips / 2, q[1] - tips / 2, tips, tips); }
    g.restore();
  }
  const at = (x, z, up = 0) => app.P()(x / Wire.DEG, z / Wire.DEG, up);   // metres on the map to the screen
  // a circle lying on the ground
  function ring(x, z, r, N = 72) {
    const p = new Path2D(), P = app.P();
    let on = false;
    for (let i = 0; i <= N; i++) { const q = P((x + r * Math.cos(i / N * TAU)) / Wire.DEG, (z + r * Math.sin(i / N * TAU)) / Wire.DEG, 0); if (!q[2]) { on = false; continue; } if (on) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); on = true; }
    return p;
  }
  function text(g, s, x, y, { font, col, a = 1, align = 'left', space = 0, glow = 0 }) {
    if (a <= 0) return 0;
    g.save(); g.font = font; g.fillStyle = col; g.globalAlpha = a; g.textAlign = align; g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = space + 'px';
    if (glow) { g.shadowColor = col; g.shadowBlur = glow; }
    g.fillText(s, x, y);
    const w = g.measureText(s).width; g.restore(); return w;
  }
  // a side's or a maker's mark, h px high about (x, y); k: its outline drawn that far, then filled
  const MARKED = {};
  function emblem(g, key, x, y, h, col, k = 1, a = 1) {
    const m = Emblems.mark(key);
    if (!m || a <= 0) return;
    const [vx, vy, vw, vh] = m.viewBox.split(/[\s,]+/).map(Number), s = h / vh;
    g.save(); g.translate(x - vw * s / 2, y - h / 2); g.scale(s, s); g.translate(-vx, -vy); g.globalAlpha = a;
    const ps = MARKED[key] || (MARKED[key] = m.paths.map((d) => new Path2D(d)));
    if (k < 1) { const len = 4 * (vw + vh); g.strokeStyle = col; g.lineWidth = 1.2 / s; g.setLineDash([len * clamp(k * 1.4), len]); for (const p of ps) g.stroke(p); g.setLineDash([]); }
    g.fillStyle = col; g.globalAlpha = a * seg(k, 0.6, 1); for (const p of ps) g.fill(p);
    g.restore();
  }
  // units being brought in, each the scene's own way: unit(g, u, where, age, colour, its foot, all),
  // from span[0] seconds before it shows to span[1] after
  function units(g, sc, list, t) {
    const P = app.P(), [before, after] = sc.span, m = app.big();   // (m: as much bigger as the units are)
    for (const u of list) {
      const age = t - u.at;
      if (age < -before || age > after) continue;
      const q = P(u.lon, u.lat, u.z), b = P(u.lon, u.lat, u.base);
      if (!q[2] || q[0] < -80 || q[1] < -80 || q[0] > W() + 80 || q[1] > H() + 80) continue;
      g.save(); g.translate(q[0], q[1]); g.scale(m, m); g.translate(-q[0], -q[1]);
      sc.unit(g, u, q, age, app.colour(u.o), [q[0] + (b[0] - q[0]) / m, q[1] + (b[1] - q[1]) / m], list);
      g.restore();
    }
  }
  function corners(g, x, y, r, col, a, w = 1.4) {
    g.strokeStyle = col; g.globalAlpha = clamp(a); g.lineWidth = w; g.beginPath();
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const l = r * 0.45; g.moveTo(x + i * r, y + j * (r - l)); g.lineTo(x + i * r, y + j * r); g.lineTo(x + i * (r - l), y + j * r); }
    g.stroke(); g.globalAlpha = 1;
  }
  // squares over the screen, each [x, y, w, h, i]: made once
  function tiles(size) {
    if (S.tiles) return S.tiles;
    const nx = Math.ceil(W() / size), ny = Math.ceil(H() / size), l = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) l.push([i * size, j * size, size, size, j * nx + i, (i + 0.5) / nx, (j + 0.5) / ny]);
    return (S.tiles = l);
  }
  const mono = (px) => '400 ' + px + 'px "Share Tech Mono", monospace', head = (px, w = 600) => w + ' ' + px + 'px Rajdhani, sans-serif';

  // the map's own edge, drawn by two pens as far as k, in the look's frame colour
  function frame(g, k, a) {
    if (k <= 0 || a <= 0) return;
    const [x, z] = [S.map.size[0] / 2, S.map.size[1] / 2], P = app.P(), c = [[-x, -z], [x, -z], [x, z], [-x, z], [-x, -z]], p = new Path2D();
    for (const way of [0, 2]) {   // two pens, from opposite corners
      let on = false;
      for (let i = 0; i <= 96 * k; i++) { const f = i / 48, s = Math.min(1, Math.floor(f)), e = f - s, A = c[(way + s) % 4], B = c[(way + s) % 4 + 1], q = P((A[0] + (B[0] - A[0]) * e) / Wire.DEG, (A[1] + (B[1] - A[1]) * e) / Wire.DEG, 0); if (!q[2]) { on = false; continue; } if (on) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); on = true; }
    }
    const col = S.look.frame;
    for (const [b, w] of [[0.08, 9], [0.2, 4], [0.9, 1.3]]) { g.strokeStyle = rgba(col, b * a); g.lineWidth = w; g.stroke(p); }
  }

  // Each look's own. O: what's on now (O.S) and the map (O.app), as they change
  const O = { get S() { return S; }, get app() { return app; } };
  const SCENES = Looks.drawings('opening', { O, TAU, clamp, seg, out, inOut, over_, hash, rgba, W, H, veil, full, lines, ring, text, emblem, units, corners, tiles, mono, head, frame });
  // ---------- how a replay closes ----------
  // Each look's own (its closing:, by the look's key): { time, still, over(g, t) }, over the map as it was left.
  // still: when a video ends, before the map comes back. O.S.info.result has what they say (see
  // result() in app.js): what each side lost. None of them says who won: the recording doesn't
  const size = () => Math.max(0.55, Math.min(1.5, W() / 1300, H() / 720));
  const LOST = [['air', 'AIRCRAFT'], ['sea', 'SHIPS'], ['land', 'GROUND']];
  // the losses as typed lines: the sides across the top, then a line for each kind
  const table = (R, first = 12, each = 9) => [['LOSSES', (s) => s.name.slice(0, each - 2)], ...LOST.map(([k, n]) => [n, (s) => String(s.lost[k])]), ['ALL', (s) => String(s.all)]].map(([n, f]) => n.padEnd(first) + R.sides.map((s) => f(s).padStart(each)).join(''));
  const losses = (s) => LOST.filter(([k]) => s.lost[k]).map(([k, n]) => s.lost[k] + ' ' + (k === 'air' ? n : k === 'sea' ? (s.lost[k] === 1 ? 'SHIP' : n) : 'GROUND')).join(' \u00b7 ') || 'NOTHING LOST';
  const ENDS = Looks.drawings('closing', { O, TAU, clamp, seg, out, inOut, over_, hash, rgba, W, H, text, emblem, corners, mono, head, size, LOST, table, losses });
  // less motion asked for, or a look without one
  ENDS.plain = {
    time: 5.6, still: 4.8, wait: [1, 4.9],
    over(g, t) {
      const L = O.S.look, R = O.S.info.result, a = seg(t, 0, 0.8) * (1 - seg(t, 4.9, 5.6)), s = size(), x = W() / 2, y = H() * 0.34;
      g.fillStyle = rgba(L.ui.bg, 0.92 * a); g.fillRect(0, 0, W(), H());
      text(g, R.title, x, y, { font: '600 ' + 30 * s + 'px ' + L.ui.head, col: L.ui.hi, align: 'center', a });
      R.sides.forEach((d, i) => { text(g, d.name, x, y + (62 + i * 62) * s, { font: '600 ' + 20 * s + 'px ' + L.ui.head, col: d.col, align: 'center', a }); text(g, losses(d), x, y + (86 + i * 62) * s, { font: '400 ' + 16 * s + 'px ' + L.ui.font, col: L.ui.ui, align: 'center', a }); });
    },
  };
  for (const e of Object.values(ENDS)) Object.assign(e, { live: true, units: [0, 0], order: () => 0, span: [0, 0], unit() {}, ground() {} });

  // less motion asked for
  SCENES.plain = { span: [0, 0], unit() {}, time: 0.9, units: [0, 0], order: () => 0, ground(g, t) { veil(g, 1 - seg(t, 0.1, 0.8)); full(g, seg(t, 0.1, 0.8)); }, over() {} };


  // ---------- a phase's title ----------
  // Presenting, a step that opens a phase has its title first, over the map, and says which
  // one has ended: a phase only ends as the next begins, so that's where to say so. Then the
  // units go. Each look's own (its phase:, by the look's key): (g, t, P), t in seconds, with
  // P: { n, of, name, was: { n, name } or null, y: its middle, h, s: its size, k: how far it's
  // come (0 to 1), a: how strongly it's there (it fades as the units go), ui, look }
  const TITLE = { come: 0.45, stay: 1.9, go: 0.4 };
  // what it says, in three lines about x. o: { align, room (px), end, small, big (colours), head, font, space, glow, a, as(s, line): the words as they come }
  function words(g, P, x, o = {}) {
    const { s, ui } = P, a = P.a * (o.a === undefined ? 1 : o.a), as = o.as || ((v) => v), align = o.align || 'center', dy = P.was ? 0 : -14 * s, space = (o.space || 0) * s, say = o.say || ((n) => 'PHASE ' + n);
    const line = (v, i, y, px, w, font, col, sp) => { v = as(v, i); if (v) text(g, v, x, P.y + y * s + dy, { font: w + ' ' + px + 'px ' + font, col, align, a, space: sp, glow: o.glow || 0 }); };
    if (P.was) line('END OF ' + say(P.was.n) + ' \u00b7 ' + P.was.name, 0, -55, 19 * s, 400, o.font || ui.font, o.end || ui.ui, 2 * s);
    line(say(P.n) + (o.say ? '' : ' OF ' + P.of), 1, -25, 19 * s, 600, o.head || ui.head, o.small || P.look.selected, 5 * s);
    let px = 54 * s;
    const room = o.room || W() * 0.84;
    g.save(); g.font = '700 ' + px + 'px ' + (o.head || ui.head); if ('letterSpacing' in g) g.letterSpacing = space + 'px';
    const wide = g.measureText(P.name).width; g.restore();
    const fit = wide > room ? room / wide : 1; px *= fit;
    line(P.name, 2, 24, px, 700, o.head || ui.head, o.big || ui.hi, space * fit);
    return Math.min(wide, room);
  }
  const PHASES = Looks.drawings('phase', { TAU, clamp, seg, out, inOut, over_, hash, rgba, W, H, text, emblem, corners, mono, head, words });
  // for less motion, or a look without one
  PHASES.plain = (g, t, P) => { g.fillStyle = rgba(P.ui.bg, 0.86 * P.a * P.k); g.fillRect(0, P.y - P.h / 2, W(), P.h); words(g, P, W() / 2, { a: P.k }); };
  // info: { n, of, name, was }; then(): once it's been read
  function title(info, then) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, up = (v) => String(v).toUpperCase();
    T = { P: Object.assign({}, info, { name: up(info.name), was: info.was && { n: info.was.n, name: up(info.was.name) } }), how: calm ? 'plain' : '', t0: performance.now(), then, left: 0 };
    cv.hidden = false;
  }
  // ---------- the end of a briefing ----------
  // Going on from the last step says it's over, and stays till it's gone back from or ended.
  // Each look's own (its ending:, by the look's key): (g, t, P), t in seconds, all there by
  // SETTLED, with P: { title, map, steps, phases: their names, more: how many didn't fit, by: the
  // faction it's for, or '', s: its size, a: how strongly it's there, ui, look }. It returns the
  // colour for the line under it, if that isn't the look's own
  const SETTLED = 6, ENDED = 'END OF BRIEFING';
  // a line made smaller until it fits: o as for text(), and { px, w: weight, face, room }
  function line(g, v, x, y, o) {
    const font = (px) => (o.w || 600) + ' ' + px + 'px ' + o.face; let px = o.px;
    g.save(); g.font = font(px); if ('letterSpacing' in g) g.letterSpacing = (o.space || 0) + 'px'; const wide = g.measureText(v).width; g.restore();
    if (wide > o.room) px *= o.room / wide;
    return text(g, v, x, y, Object.assign({}, o, { font: font(px), space: (o.space || 0) * px / o.px }));
  }
  // one under a mark, on up to three lines, broken between words, before it's made smaller
  function label(g, v, x, y, o) {
    g.save(); g.font = (o.w || 600) + ' ' + o.px + 'px ' + o.face; if ('letterSpacing' in g) g.letterSpacing = (o.space || 0) + 'px';
    const rows = ['']; for (const word of v.split(' ')) { const n = rows.length - 1, to = rows[n] ? rows[n] + ' ' + word : word; if (rows[n] && n < 2 && g.measureText(to).width > o.room) rows.push(word); else rows[n] = to; }
    g.restore(); rows.forEach((r, i) => line(g, r, x, y + i * o.px * 1.15, o));
  }
  // What the plan came to (P.facts), set out in columns from (x, y): a small word and what it's worth, over one another
  // or (o.flat) side by side. o: w, cols, high (a row), px, key and col, face, head, a: of each; how many rows it took
  const factRows = (P, cols) => Math.ceil(((P.facts || []).length) / cols);
  function facts(g, P, x, y, o) {
    const l = P.facts || [], wide = o.w / o.cols, px = o.px, f = o.flat, at = f ? 'left' : o.align || 'center', n = l.length;
    l.forEach(([k, v], i) => {
      const r = Math.floor(i / o.cols), c = i % o.cols, short = f ? 0 : (o.cols - Math.min(o.cols, n - r * o.cols)) * wide / 2 * (at === 'center' ? 1 : 0), u = x + short + c * wide + (at === 'center' ? wide / 2 : at === 'right' ? wide : 0), z = y + r * o.high, a = o.a(i); if (a <= 0) return;
      const small = { px: f ? px : px * 0.66, w: o.w0 || 600, face: o.face, col: o.key, a, align: at, space: px * (f ? 0.05 : 0.14), room: f ? wide * 0.28 : wide * 0.88 };
      line(g, o.say ? o.say(k) : k, u, z, small); line(g, o.say ? o.say(v) : v, f ? u + wide * 0.3 : u, f ? z : z + px * 1.02, { px, w: o.w1 || 700, face: o.head || o.face, col: o.col, a, align: at, space: px * 0.06, room: f ? wide * 0.67 : wide * 0.88 });
    });
    return factRows(P, o.cols);
  }
  const ENDINGS = Looks.drawings('ending', { O, TAU, clamp, seg, out, inOut, over_, hash, rgba, W, H, text, line, label, facts, factRows, emblem, corners, mono, head, ENDED });
  ENDINGS.plain = (g, t, P) => {
    const a = P.a * seg(t, 0, 0.5), { s, ui } = P, x = W() / 2, y = H() * 0.45;
    g.fillStyle = rgba(ui.bg, 0.94 * a); g.fillRect(0, 0, W(), H());
    line(g, ENDED, x, y, { px: 60 * s, w: 700, face: ui.head, col: ui.hi, align: 'center', a, space: 6 * s, room: W() * 0.86 });
    line(g, P.title, x, y + 52 * s, { px: 22 * s, face: ui.head, col: ui.ui, align: 'center', a, space: 3 * s, room: W() * 0.8 });
    facts(g, P, W() * 0.1, y + 110 * s, { w: W() * 0.8, cols: 3, high: 62 * s, px: 21 * s, key: ui.ui, col: ui.hi, face: ui.head, a: () => a });
  };
  function ending(info) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, up = (v) => String(v || '').toUpperCase(), all = (info.phases || []).map(up), n = all.length, list = all.map((p, i) => [String(i + 1), p]);
    if (n > 7) list.splice(5, n - 6, ['6\u2013' + (n - 1), n - 6 + ' MORE']);   // (more than there's room for: the first five, how many more, and the last)
    T = { P: Object.assign({}, info, { title: up(info.title) || 'BRIEFING', map: up(info.map), phases: list.map((x) => x[1]), nos: list.map((x) => x[0]) }), end: true, how: calm ? 'plain' : '', t0: performance.now(), left: 0 };
    cv.hidden = false;
  }
  const ended = () => !!T && !!T.end && !T.left;
  function untitle(slowly) {
    if (T && T.end && slowly) { T.left = T.left || performance.now(); return; }   // (an ending fades, the map coming back under it)
    if (!T) return; T = null; if (!S) { cv.hidden = true; cv.width = cv.height = 1; app.redraw(); }
  }
  // read, or hurried on: it goes, and what it was for begins
  function hurry() { if (!T || T.end || T.left) return false; T.left = performance.now(); T.then(); return true; }
  function stepTitle(now) {
    if (!T || S) return;
    if (!T.end && !T.left && now - T.t0 >= TITLE.stay * 1000) hurry();
    if (T && T.left && now - T.left >= TITLE.go * 1000) untitle();
  }
  function drawTitle() {
    if (!T || S) return;
    const d = app.dpr(), w = Math.round(W() * d), h = Math.round(innerHeight * d), now = performance.now(), t = Math.max(0, (now - T.t0) / 1000), look = app.look(), s = size();
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    g2.setTransform(d, 0, 0, d, 0, 0); g2.clearRect(0, 0, W(), innerHeight);
    Object.assign(T.P, { y: H() * 0.42, h: 182 * s, s, k: out(seg(t, 0, TITLE.come)), a: T.left ? 1 - seg((now - T.left) / 1000, 0, TITLE.go) : 1, ui: look.ui, look });
    if (T.P.a <= 0) return;
    if (T.end) {
      g2.save(); const hint = (ENDINGS[T.how || app.state.look] || ENDINGS.plain)(g2, t, T.P); g2.restore();
      if (T.P.hint) text(g2, T.P.hint, W() / 2, H() - 18, { font: '400 11px ' + look.ui.font, col: hint || look.ui.ui, align: 'center', space: 2, a: 0.75 * T.P.a * seg(t, 1.5, 2.2) });
      return;
    }
    g2.save(); (PHASES[T.how || app.state.look] || PHASES.plain)(g2, t, T.P); g2.restore();
  }

  // ---------- running one ----------
  // info: { title, steps }, and for a replay's { cover: over the panels too, scene: which, done(whether it ran to its end) }; with a result, it's how a replay closes. The camera must be on its way to where the briefing starts: the
  // opening waits, dark, till it's there, works out what to draw, and begins
  function start(info) {
    untitle(); stop();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    S = { scene: info.result ? ENDS[calm ? 'plain' : app.state.look] || ENDS.plain : SCENES[calm ? 'plain' : info.scene || app.state.look] || SCENES.plain, look: app.look(), info: Object.assign({}, info), wait: 0, ready: false, t: 0, t0: 0, units: [], lines: [], byUnit: new Map(), marks: {}, done: info.done };
    S.info.title = String(info.title || 'BRIEFING').toUpperCase();
    document.body.classList.add('opening'); document.body.classList.toggle('covered', !!info.cover); cv.hidden = false;
  }
  function ready(now) {
    const { map } = app, R = app.relief(), m = app.terrain(), c = map.getCenter(), D = Wire.DEG, sc = S.scene;
    S.map = m || { size: [80000, 80000] }; S.info.map = String((m && m.name) || 'BLANK MAP').toUpperCase();
    S.cx = c.lng * D; S.cz = c.lat * D;
    S.view = 0.5 * Math.min(W(), H() * 1.5) * D * 360 / (512 * Math.pow(2, map.getZoom()));   // about half of what's across the screen, in metres
    if (sc !== SCENES.plain) S.lines = sc.turn || sc.lines ? Wire.lines(map, R, m, app.state.ground) : [];
    let top = 1;
    S.lines.forEach((l, i) => { l.rnd = hash(i); l.far = clamp(Math.hypot(l.c, l.r) / 1.2); l.across = clamp((l.c + 1) / 2); if (l.far < 1) for (let q = 2; q < l.p.length; q += 3) if (l.p[q] > top) top = l.p[q]; });
    S.top = top;
    S.full = document.createElement('canvas'); S.full.width = Math.round(W() * app.dpr()); S.full.height = Math.round(H() * app.dpr());
    if (!sc.live) app.drawGround(S.full.getContext('2d'));
    // the units, in the order this look brings them up
    const P = app.P(), [a, b] = sc.units;
    const us = app.units().map((u, i) => {
      const q = P(u.lon, u.lat, u.z), dx = q[0] - W() / 2, dy = q[1] - H() / 2;
      return Object.assign(u, { i, sx: q[0], sy: q[1], rnd: hash(i + 400), x: clamp(q[0] / W()), y: clamp(q[1] / H()), far: clamp(Math.hypot(dx, dy) / Math.hypot(W(), H()) * 2), turn: ((Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU) / TAU, high: u.z });
    });
    if (!sc.swept && us.length > 1) {   // (swept: right under the sweep; the rest evenly, one after another)
      us.sort((p, q) => sc.order(p) - sc.order(q)); us.forEach((u, i) => { u.at = a + (b - a) * i / (us.length - 1); });
    } else for (const u of us) u.at = a + (b - a) * clamp(sc.order(u));
    S.units = us; S.byUnit = new Map(us.map((u) => [u.o, u]));
    S.home = { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), padding: { left: 0, right: 0, top: 0, bottom: 0 } };
    S.long = reading(S); S.ready = true; S.t0 = now;
  }
  // a closing that's all there, and stays till it's sent away
  const waiting = () => !!S && !!S.waiting;
  // a click or a key: one that's waiting goes out its own way, anything else is over at once
  function dismiss() {
    if (!waiting()) { stop(); return; }
    S.waiting = false; S.gone = true; S.t0 = S.last = performance.now(); S.t0 -= S.scene.wait[1] * 1000;
  }
  // How long an opening's from-to is to last, in seconds, for its words to be read (a longer title: longer)
  const PACE = 4.5, MOST = 8;   // words a second, and the most it waits for any
  function reading(s) {
    const r = s.scene.read; if (!r) return 0;
    const need = Math.min(MOST, 0.6 + String(r.text(s.info, s)).split(/\s+/).filter((v) => /[\p{L}\p{N}]/u.test(v)).length / PACE);
    return Math.max(r.to - r.from, Math.min(r.most || MOST, need - (r.from - r.since) - ((r.till || r.to) - r.to)));
  }
  const paced = (r, long, t) => (!r || t <= r.from ? t : t < r.from + long ? r.from + (t - r.from) * (r.to - r.from) / long : t - long + r.to - r.from);
  // before each frame is drawn: on to its time, and the camera with it
  function step(now) {
    stepTitle(now);
    if (!S) return;
    if (!S.ready) { if (++S.wait > 3 && !app.state.gliding || S.wait > 60) ready(now); return; }
    if (S.scene.live && S.last) S.t0 += Math.max(0, now - S.last - 100);   // (a look painted behind it takes a moment: nothing's missed)
    S.last = now;
    S.t = S.held !== undefined ? S.held : paced(S.scene.read, S.long, Math.max(0, (now - S.t0) / 1000));
    if (S.scene.wait && !S.info.film && !S.gone && S.held === undefined && S.t >= S.scene.wait[0]) { S.waiting = true; S.t = S.scene.wait[0]; return; }
    if (S.t >= (S.info.film && S.scene.still || S.scene.time)) { stop(true); return; }
    const T = S.scene.turn;
    if (!T || S.settled) return;
    const k = 1 - inOut(seg(S.t, 0, T.until)), h = S.home;
    S.settled = k <= 0;
    const pad = T.left ? { left: T.left * W() * (1 - inOut(seg(S.t, ...T.slide))), right: 0, top: 0, bottom: 0 } : h.padding;   // (the map's middle off to the right, for now)
    app.map.jumpTo({ padding: pad, center: h.center, zoom: h.zoom + (T.z || 0) * k, bearing: h.bearing + (T.b || 0) * k, pitch: Math.max(0, h.pitch + (T.p || 0) * k) });
  }
  // (hurried on by a key, or done)
  function stop(over) {   // over: it ran to its end
    if (!S) return;
    const s = S; S = null;
    if (s.home && s.scene.turn && !s.settled) app.map.jumpTo(s.home);
    document.body.classList.remove('opening', 'covered');
    cv.hidden = true; cv.width = cv.height = 1;
    app.redraw();
    if (s.done) s.done(over === true);
  }
  function ground(g) { if (!S.ready) { veil(g, 1); return; } g.save(); S.scene.ground(g, S.t); g.restore(); }
  function over() {
    if (!S) return;
    const d = app.dpr(), w = Math.round(W() * d), h = Math.round(H() * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    g2.setTransform(d, 0, 0, d, 0, 0); g2.clearRect(0, 0, W(), H());
    if (!S.ready) { if (S.scene.first) { g2.fillStyle = S.scene.first; g2.fillRect(0, 0, W(), H()); } return; }
    g2.save(); S.scene.over(g2, S.t); g2.restore();
    if (S.info.film || S.gone) return;
    const say = (s, a) => text(g2, s, W() / 2, H() - foot() - (S.scene.wait ? 76 : 26), {   // (clear of the bar's buttons, dim under a closing)
      font: '400 11px ' + S.look.ui.font, col: S.scene.hint || S.look.ui.ui, align: 'center', space: 2, a }), full = S.scene.wait && S.scene.wait[0];
    if (full) say('CLICK TO CLOSE', 0.8 * seg(S.t, full - 0.5, full)); else say('ANY KEY SKIPS THIS', 0.6 * seg(S.t, 0.8, 1.2) * (1 - seg(S.t, 3, 3.5)));
  }
  const live = () => !!S && !!S.scene.live;   // it's only over the map, which goes on being drawn as ever
  function hides(o) { if (live()) return false; if (!S) return waits(o); if (!S.ready) return true; const u = S.byUnit.get(o); return u ? S.t < u.at : S.t < S.scene.units[1]; }
  // how strongly the routes, arrows and drawings show: they come up last, together
  function marks() { return !S || live() ? 1 : S.ready ? seg(S.t, Math.max(S.scene.units[1] - 0.3, 0), S.scene.time - 0.1) : 0; }

  // ---------- units that come later ----------
  // In a plan, a unit that wasn't there a moment ago (its step reached, or just placed)
  // comes in the look's own way, as its opening has it. seen: each token there, and when it
  // shows, in seconds. Presenting, it waits for its entrance; planning, it's there at once,
  // to be picked up. Stepping back brings them without a fuss.
  // Presenting, a step's new drawings are drawn in too, all together, and its units after
  const SHAPES = 0.7;   // seconds a drawing takes; the units needn't wait for the end of it
  let A = null;
  function arrivals(id, live, t, now, shapes) {
    if (!id) { A = null; return; }
    const s = now / 1000, quiet = !A || A.id !== id || !!S || t < A.t - 0.01 || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const seen = new Map(), drawn = new Map(), sc = SCENES[app.state.look] || SCENES.plain, shown = window.Plan.presenting();
    let n = 0, from = s;
    for (const L of shapes) {
      const at = A && !S ? A.drawn.get(L) : undefined;
      drawn.set(L, at !== undefined ? at : quiet || !shown ? -1e9 : s);
      from = Math.max(from, drawn.get(L) + 0.65 * SHAPES);
    }
    for (const o of live) {
      if (!o.planTok || t < o.t0 || t > o.t1) continue;
      const k = o.planTok.id, at = A && A.seen.get(k);
      seen.set(k, at !== undefined && !S ? at : quiet ? -1e9 : shown ? from + sc.span[0] + Math.min(0.6, 0.07 * n++) : s);
    }
    A = { id, t, seen, drawn, s, sc, on: false };
    for (const at of drawn.values()) if (s < at + SHAPES + 0.05) A.on = true;
    for (const at of seen.values()) if (s < at + sc.span[1] + 0.05) A.on = true;
  }
  // A new drawing, as much of it as has been drawn: the rest is clipped away. pts: it on the
  // screen, from its start. True when it did (the caller restores g)
  function reveal(g, L, pts) {
    const at = A && A.on && !S ? A.drawn.get(L) : undefined, k = at === undefined ? 1 : (A.s - at) / SHAPES;
    if (k >= 1) return false;
    const q = pts(), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), pad = 60, path = new Path2D(), e = inOut(clamp(k));
    const x0 = Math.max(-pad, Math.min(...xs) - pad), x1 = Math.min(W() + pad, Math.max(...xs) + pad), y0 = Math.max(-pad, Math.min(...ys) - pad), y1 = Math.min(H() + pad, Math.max(...ys) + pad);
    if (A.sc.reveal) A.sc.reveal(path, x0, y0, x1, y1, e);
    else path.arc(q[0][0], q[0][1], e * Math.max(...q.map((p) => Math.hypot(p[0] - q[0][0], p[1] - q[0][1]))) + pad * e, 0, TAU);   // from where it starts, as a hand would
    g.save(); g.clip(path);
    return true;
  }
  const waits = (o) => !!(A && A.on && o.planTok && A.seen.get(o.planTok.id) > A.s);
  function arrive(g) {
    if (!A || !A.on || S) return;
    const P = app.P(), us = app.units().filter((u) => u.o.planTok && A.seen.get(u.o.planTok.id) > A.s - A.sc.span[1] - 0.1);
    const nth = [...A.seen.keys()];   // (each the same number all the way through)
    us.forEach((u) => { const i = nth.indexOf(u.o.planTok.id), q = P(u.lon, u.lat, u.z); Object.assign(u, { i, at: A.seen.get(u.o.planTok.id) + i * 1e-6, sx: q[0], sy: q[1], rnd: hash(i + 400) }); });
    g.save(); units(g, A.sc, us, A.s); g.restore();
  }

  function init(a) {
    app = a; cv = document.getElementById('opening'); g2 = cv.getContext('2d');
    addEventListener('pointerdown', (e) => { eat = !!S && !!S.info.cover; if (S) { dismiss(); e.preventDefault(); e.stopPropagation(); } }, true);
    // over a replay: the press that ends it does nothing else, and any key does (a plan has its own: plan.js)
    for (const n of ['mousedown', 'mouseup', 'click']) addEventListener(n, (e) => { if (!eat) return; if (n === 'click') eat = false; e.preventDefault(); e.stopImmediatePropagation(); }, true);
    addEventListener('keydown', (e) => { if (!S || !S.info.cover || /^(F\d+|Shift|Control|Alt|AltGraph|Meta|CapsLock)$/.test(e.key)) return; dismiss(); e.preventDefault(); e.stopImmediatePropagation(); }, true);
    addEventListener('wheel', (e) => { if (!waiting() && !(window.EMBED && Embed.passes(e))) stop(); }, { capture: true, passive: true });
    addEventListener('resize', () => { if (!waiting()) stop(); });
  }
  window.Opening = { init, reading, paced, start, stop, on: () => !!S, live, waiting, arrivals, arrive, reveal, arriving: () => !!(A && A.on), step, ground, over, hides, marks, canvas: () => (S || T ? cv : null), title, titled: () => !!T && !(ended() && performance.now() - T.t0 > (SETTLED + 0.5) * 1000), ending, ended, hurry, untitle, drawTitle,
    hold: (t) => { if (S && S.ready) S.held = t; return !!(S && S.ready); } };   // (from the console: stopped at a moment in it)
})();
