/* A plan on paper, or as a PDF: the briefing (what it comes to, then each step with a map of
 * its own, its notes and its objectives), and a card for each squadron. It opens on a page of
 * its own, black on white in a shade of the side's look, with what goes in to be ticked there.
 *
 * It's made only from what's in the plan, as presented: nothing that's kept from the side it's
 * for. The maps are drawn plain, for paper: heights in grey, and everything else as lines.
 *
 * window.PlanPrint = { open(kit), html(kit), crowd(units, kit), frame(points, w, h, least) }   (kit: plan.js's, what it knows of the plan)
 */
(function () {
  'use strict';
  const DEG = 111319.49, esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), f1 = (v) => v.toFixed(1);
  // A side's pages in a shade of its own look, dark enough to read on white paper:
  // Boscali's grey-green, PALA's orange. [the ink, a tint of it to go behind text]
  const PAPER = { Violet: ['#2c5e4c', '#e8f0ec'], Orange: ['#a84f08', '#fbefe0'] }, PLAIN = ['#222', '#eee'], ENEMY = '#c0282d';
  const WIDE = [720, 450], LOW = [720, 350], SMALL = [440, 280];   // a map across the page (LOW: with a long table under it), and one beside a step's notes: three steps to a page

  // The ground to show, for all these places to be on it: a margin round them, and never too close in
  function frame(at, w, h, least = 20000) {
    const ok = at.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of ok) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (!ok.length) x0 = x1 = y0 = y1 = 0;
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, deg: Math.max((x1 - x0) * 1.2 / w, (y1 - y0) * 1.24 / h, least / DEG / w), w, h };   // (deg: degrees to a pixel)
  }
  // units with no callsign, as how many of what: there can be hundreds
  function crowd(tks, K) {
    const n = { 'aircraft': 0, 'ground unit': 0, 'ship': 0 };
    for (const t of tks) { const c = K.typeOf(t.type).cat; n[c === 'aircraft' || c === 'heli' ? 'aircraft' : c === 'ship' ? 'ship' : 'ground unit']++; }
    return Object.entries(n).filter((e) => e[1]).map(([k, v]) => v + ' ' + k + (v === 1 || k === 'aircraft' ? '' : 's')).join(', ');
  }

  // ---------- a map ----------
  const grounds = new Map();   // (many steps look at the same ground)
  function relief(K, fr) {
    const key = [fr.cx, fr.cy, fr.deg, fr.w].join('|'); if (grounds.has(key)) return grounds.get(key);
    const S = 1.5, W = Math.round(fr.w * S), H = Math.round(fr.h * S), deg = fr.deg / S;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), im = g.createImageData(W, H), Z = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) Z[y * W + x] = K.app.groundAt(fr.cx + (x - W / 2) * deg, fr.cy + (H / 2 - y) * deg) || 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, h = Z[i], r = x < W - 1 ? Z[i + 1] : h, d = y < H - 1 ? Z[i + W] : h;
      const shore = (h > 0) !== (r > 0) || (h > 0) !== (d > 0), hill = Math.max(-1, Math.min(1, (h - d + h - r) / (deg * DEG) * 1.5));
      const v = shore ? 90 : h > 0 ? 246 - Math.round(16 * Math.max(0, -hill)) - Math.min(26, Math.round(h / 60)) : 222;
      im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = h > 0 || shore ? v : v + 8; im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const src = c.toDataURL('image/jpeg', 0.9); grounds.set(key, src); return src;
  }
  // One being drawn: what's under goes on first, then marks, then names, the ones that matter most
  // first. A name that would land on another, or off the map, is left out
  function chart(K, fr, label) {
    const { w, h, deg } = fr, X = (lon) => (lon - fr.cx) / deg + w / 2, Y = (lat) => h / 2 - (lat - fr.cy) / deg, xy = (p) => f1(X(p[0])) + ',' + f1(Y(p[1]));
    const on = (x, y, by = 0) => x > -by && x < w + by && y > -by && y < h + by;
    let under = '', marks = '', tags = ''; const names = [], app = K.app;
    const m = { X, Y, xy, deg, w, h, on, tags: [], add: (s) => { under += s; }, mark: (s) => { marks += s; }, tag: (s) => { tags += s; },
      put: (rank, x, y, str, cls, at = 0) => { if (str) names.push({ rank, x, y, str: String(str), cls, at, w: String(str).length * (cls === 'wl' ? 7.5 : cls === 'bl' ? 4.6 : 5.6) }); },   // (at: -1 it ends at x, 0 its middle's there, 1 it starts there)
      line: (pts, cls, more = '') => '<polyline class="' + cls + '" points="' + pts.map(xy).join(' ') + '"' + more + '/>' };
    m.done = () => {
      const taken = m.tags.map(([x, y]) => [x - 8, x + 8, y + 3]), said = new Set(); let s = '';
      for (const n of names.sort((a, b) => a.rank - b.rank)) {
        const x0 = n.x + (n.at === 1 ? 0 : n.at ? -n.w : -n.w / 2);
        if (n.rank && (x0 < 2 || x0 + n.w > w - 2 || n.y < 9 || n.y > h - 3 || taken.some((r) => x0 < r[1] && r[0] < x0 + n.w && Math.abs(r[2] - n.y) < 10))) continue;
        if (n.cls === 'dl') { const k = n.str.toLowerCase().replace(/\b0+(?=\d)/g, ''); if (said.has(k)) continue; said.add(k); }   // (a bearing, and the corridor drawn along it: "Site 01" and "Site 1")
        taken.push([x0, x0 + n.w, n.y]);
        s += '<text x="' + f1(n.x) + '" y="' + f1(n.y) + '" class="' + n.cls + '" text-anchor="' + (n.at === 1 ? 'start' : n.at ? 'end' : 'middle') + '">' + esc(n.str) + '</text>';
      }
      return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '"><image href="' + relief(K, fr) + '" width="' + w + '" height="' + h + '"/><rect class="tint" width="' + w + '" height="' + h + '"/>' + under + marks + s + tags + '</svg>';
    };
    // the game's grid, every 10 km, its squares named along the top and left
    for (const o of app.works()) { let d = ''; for (let i = 1; i < o.length; i += 2) d += (d ? 'L' : 'M') + xy([o[i] / DEG, o[i + 1] / DEG]); m.add('<path class="wk" d="' + d + 'Z"/>'); }
    const Q = 10000 / DEG, west = fr.cx - w / 2 * deg, north = fr.cy + h / 2 * deg, text = (x, y, s) => '<text x="' + f1(x) + '" y="' + f1(y) + '" class="gl">' + esc(s) + '</text>';
    for (let a = Math.ceil(west / Q); X(a * Q) < w; a++) { const x = X(a * Q); m.add('<path class="g" d="M' + f1(x) + ' 0V' + h + '"/>' + text(x + X(Q / 2) - X(0), 11, app.gridRef([(a + 0.5) * Q, 0]).replace(/^\D+/, '').slice(0, -1))); }
    for (let a = Math.floor(north / Q); Y(a * Q) < h; a--) { const y = Y(a * Q); m.add('<path class="g" d="M0 ' + f1(y) + 'H' + w + '"/>' + text(9, y + Y(0) - Y(Q / 2) + 4, app.gridRef([0, (a - 0.5) * Q]).slice(0, 1))); }
    for (const b of app.bases()) { const x = X(b.x / DEG), y = Y(b.z / DEG); if (!on(x, y)) continue; m.add('<path class="b" d="M' + f1(x - 3) + ' ' + f1(y) + 'h6m-3 -3v6"/>'); m.put(5, x, y + 13, b.name, 'bl'); }
    return m;
  }
  const inkOf = (K, side) => { const own = K.own, s = String(side || '').toLowerCase(), k = s === 'violet' ? 'Violet' : s === 'orange' ? 'Orange' : ''; return !k ? '#555' : own && k !== own ? ENEMY : PAPER[k][0]; };
  function drawing(K, m, L) {
    const c = ' style="--d:' + inkOf(K, L.color) + '"', { X, Y } = m;
    if (L.kind === 'zone' && L.shape === 'circle') m.add('<circle class="d z" cx="' + f1(X(L.pts[0][0])) + '" cy="' + f1(Y(L.pts[0][1])) + '" r="' + f1(Math.hypot(X(L.pts[1][0]) - X(L.pts[0][0]), Y(L.pts[1][1]) - Y(L.pts[0][1]))) + '"' + c + '/>');
    else if (L.kind === 'zone') m.add('<polygon class="d z" points="' + L.pts.map(m.xy).join(' ') + '"' + c + '/>');
    else { m.add(m.line(L.pts, 'd' + (L.kind === 'axis' ? ' a' : ''), c)); if (L.kind === 'axis') m.add(head(m, L.pts, 7, inkOf(K, L.color))); }
    if (!L.name) return;
    const n = L.shape === 'circle' ? 1 : L.pts.length;
    m.put(2, L.pts.slice(0, n).reduce((a, p) => a + X(p[0]), 0) / n, L.shape === 'circle' ? Y(L.pts[0][1]) : Math.max(20, Math.min(...L.pts.map((p) => Y(p[1]))) + (L.kind === 'zone' ? 11 : -4)), L.name, 'dl');
  }
  // an arrowhead at the end of a line
  function head(m, pts, r, col) {
    const b = pts[pts.length - 1], a = pts.slice(0, -1).reverse().find((p) => Math.hypot(m.X(p[0]) - m.X(b[0]), m.Y(p[1]) - m.Y(b[1])) > 4); if (!a) return '';
    const x = m.X(b[0]), y = m.Y(b[1]), t = Math.atan2(y - m.Y(a[1]), x - m.X(a[0])), at = (d, k) => f1(x + Math.cos(t + d) * k) + ' ' + f1(y + Math.sin(t + d) * k);
    return '<path style="fill:' + col + '" d="M' + at(0, r * 0.5) + 'L' + at(2.5, r) + 'L' + at(-2.5, r) + 'z"/>';
  }
  function strike(K, m, t) {
    const x = m.X(t.lon), y = m.Y(t.lat), kt = K.ktOf(t.type), r = K.reach(kt) / DEG / m.deg;
    m.add('<circle class="d" cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + f1(r) + '" style="--d:' + ENEMY + '"/>'); m.put(1, x, y + r + 11, kt + ' KT, STEP ' + (K.fromIdx(t) + 1), 'dl');
  }
  const diamond = (x, y, r = 4.5) => '<path class="e" d="M' + f1(x) + ' ' + f1(y - r) + 'l' + r + ' ' + r + 'l-' + r + ' ' + r + 'l-' + r + ' -' + r + 'z"/>';
  // an objective: its route, its bearings or its places, with its number as the list beside it has it
  function aim(K, m, o) {
    const ob = o.of, { X, Y } = m;
    const tag = (p) => {
      let x = X(p[0]); const y = Y(p[1]); if (!m.on(x, y)) return;
      while (m.tags.some((t) => Math.abs(t[0] - x) < 15 && Math.abs(t[1] - y) < 15)) x += 15;   // (several at one place: side by side)
      m.tags.push([x, y]); m.tag('<g class="n"><rect x="' + f1(x - 7) + '" y="' + f1(y - 7) + '" width="14" height="14"/><text x="' + f1(x) + '" y="' + f1(y + 3.8) + '">' + o.n + '</text></g>');
    };
    if (ob.way) { const pts = ob.way.pts.map((s) => [s.lon, s.lat]); if (pts.length > 1) m.add(m.line(pts, 'way') + head(m, pts, 8, 'var(--c)')); if (pts.length) tag(pts[0]); return; }
    if (ob.from) { for (const t of ob.from.to) { const b = [t.sp.lon, t.sp.lat]; m.add(m.line([[ob.from.lon, ob.from.lat], b], 'way thin')); m.put(1, X(b[0]), Y(b[1]) - 5, t.name + ': ' + t.brg, 'dl'); } tag([ob.from.lon, ob.from.lat]); return; }
    for (const s of ob.spots) { const r = (s.r || 0) / DEG / m.deg; if (r > 9) m.add('<circle class="aim" cx="' + f1(X(s.lon)) + '" cy="' + f1(Y(s.lat)) + '" r="' + f1(r) + '"/>'); }
    for (const s of ob.spots.slice(0, 12)) tag([s.lon, s.lat]);
  }
  const placesOf = (o) => { const ob = o.of; return ob.way ? ob.way.pts.map((s) => [s.lon, s.lat]) : ob.spots.map((s) => [s.lon, s.lat]).concat(ob.from ? [[ob.from.lon, ob.from.lat]] : []); };
  const reachOf = (L) => { if (L.shape !== 'circle') return L.pts; const [c, e] = L.pts, r = Math.hypot(e[0] - c[0], e[1] - c[1]); return [[c[0] - r, c[1] - r], [c[0] + r, c[1] + r]]; };

  // ---------- the briefing ----------
  function during(K, it, i) { return i >= K.fromIdx(it) && i <= K.untilIdx(it); }
  // who has a callsign: the squadrons, and units on their own. The rest are dots
  function called(K) {
    const inOne = new Set(K.squads.flatMap((q) => q.tks));
    return K.squads.concat(K.tokens.filter((t) => t.label && !inOne.has(t) && !K.ktOf(t.type)).map((t) => ({ name: t.label, side: t.side, tks: [t] })));
  }
  function stepMap(K, i, who) {
    const st = K.plan.steps[i], aims = K.aims(i), lines = K.lines.filter((L) => during(K, L, i)), fresh = lines.filter((L) => (L.from ? L.from === st.id : i === 0));
    const legs = who.map((q) => [q, K.path(q.tks).legs[i]]).filter((l) => l[1]), blasts = K.tokens.filter((t) => K.ktOf(t.type) && K.fromIdx(t) === i);
    const stands = who.map((q) => { const p = q.tks.filter((t) => during(K, t, i)).map((t) => K.poseAt(t, i)).filter(Boolean); return p.length && { q, n: p.length, lon: p.reduce((a, s) => a + s.lon, 0) / p.length, lat: p.reduce((a, s) => a + s.lat, 0) / p.length, hdg: p[0].hdg || 0 }; }).filter(Boolean);
    // what the step is about, if anything's marked as that; else all that's drawn and called; else everything
    let at = aims.flatMap(placesOf).concat(fresh.flatMap(reachOf), legs.flatMap((l) => l[1]), blasts.flatMap((t) => { const r = K.reach(K.ktOf(t.type)) / DEG; return [[t.lon - r, t.lat - r], [t.lon + r, t.lat + r]]; }));
    if (!at.length) at = lines.flatMap(reachOf).concat(stands.map((s) => [s.lon, s.lat]));
    if (!at.length) at = K.everywhere;
    const m = chart(K, frame(at, SMALL[0], SMALL[1], 40000), 'Step ' + (i + 1));
    for (const L of lines) drawing(K, m, L);
    for (const t of blasts) strike(K, m, t);
    const named = new Set(who.flatMap((q) => q.tks));
    for (const t of K.tokens) {
      if (named.has(t) || K.ktOf(t.type) || !during(K, t, i)) continue;
      const p = K.poseAt(t, i), x = p && m.X(p.lon), y = p && m.Y(p.lat); if (!p || !m.on(x, y)) continue;
      m.add(K.foe(t.side) ? diamond(x, y, 3) : '<circle class="u" cx="' + f1(x) + '" cy="' + f1(y) + '" r="1.6" style="fill:' + inkOf(K, t.side) + '"/>');
    }
    for (const o of aims) aim(K, m, o);
    for (const [q, pts] of legs) m.add(m.line(pts, 'leg', ' style="stroke:' + inkOf(K, q.side) + '"') + head(m, pts, 6, inkOf(K, q.side)));
    for (const s of stands) {
      const x = m.X(s.lon), y = m.Y(s.lat), c = inkOf(K, s.q.side); if (!m.on(x, y)) continue;
      m.mark(K.foe(s.q.side) ? diamond(x, y) : K.flies(s.q.tks[0].type) ? '<path class="p" style="fill:' + c + '" transform="translate(' + f1(x) + ' ' + f1(y) + ') rotate(' + Math.round(s.hdg) + ')" d="M0 -6L4.5 5L0 2.5L-4.5 5z"/>' : '<rect class="p" style="fill:' + c + '" x="' + f1(x - 3.5) + '" y="' + f1(y - 3.5) + '" width="7" height="7"/>');
      const left = x > m.w - 70; m.put(1, x + (left ? -8 : 8), y + 3, s.q.name + (s.n > 1 ? ' ×' + s.n : ''), 'ul', left ? -1 : 1);
    }
    return m.done();
  }
  const aimList = (l, most = 99) => (l.length ? '<ol class="aims">' + l.slice(0, most).map((o) => '<li><i>' + o.n + '</i><span><b>' + esc(o.name) + '</b>' + (o.count ? ' <small>' + esc(o.count.toLowerCase()) + '</small>' : '') + (o.ends && l.length < 4 ? '<br><small>' + esc(o.ends) + '</small>' : '') + '</span></li>').join('') + (l.length > most ? '<li><i></i><span><small>and ' + (l.length - most) + ' more</small></span></li>' : '') + '</ol>' : '');
  const top = (K, title, more = '') => '<header>' + (K.badge ? Emblems.html(K.badge) : '') + '<h1>' + esc(title) + '</h1>' + (K.badge ? '<b>' + esc(Emblems.short(K.badge)) + '</b>' : '') + '</header>' + more;

  function cover(K, who) {
    const steps = K.plan.steps, seen = new Map(); steps.forEach((s, i) => { for (const o of K.aims(i)) if (!seen.has(o.of)) seen.set(o.of, o); });
    const aims = [...seen.values()].sort((a, b) => a.n - b.n), m = chart(K, frame(K.everywhere, WIDE[0], WIDE[1]), K.plan.title);
    for (const L of K.lines) drawing(K, m, L);
    for (const t of K.tokens) if (K.ktOf(t.type)) strike(K, m, t);
    for (const o of aims) aim(K, m, o);
    for (const q of who) if (!K.foe(q.side)) for (const pts of K.path(q.tks).legs.filter(Boolean)) m.add(m.line(pts, 'o'));
    let rows = '', ph = -1;
    steps.forEach((s, i) => {
      const p = K.phaseAt(i);
      const opens = p && p.at !== ph; if (p) ph = p.at;
      rows += '<div class="st' + (opens ? ' ph' : '') + '"><b>' + (opens ? esc(p.name) : '') + '</b><i>' + (i + 1) + '</i><span>' + esc(s.title || (p ? p.name : 'Step ' + (i + 1))) + '</span></div>';
    });
    const facts = K.facts().map(([k, v]) => '<div><small>' + esc(k) + '</small>' + esc(v) + '</div>').join('');
    return '<section class="cover">' + top(K, K.plan.title, '<p>' + esc([K.map, K.plan.steps.length + (K.plan.steps.length === 1 ? ' step' : ' steps')].filter(Boolean).join(' · ')) + '</p>') + (facts ? '<div class="facts">' + facts + '</div>' : '') + m.done() +
      '<div class="two' + (ph < 0 ? ' plain' : '') + '"><div><h2>The plan</h2>' + rows + '</div>' + (aims.length ? '<div><h2>Objectives</h2>' + aimList(aims, 24) + '</div>' : '') + '</div></section>';
  }
  function steps(K, who) {
    let ph = -1, was = '';
    return '<section class="steps">' + K.plan.steps.map((s, i) => {
      const p = K.phaseAt(i), opens = p && p.at !== ph; if (p) ph = p.at;
      const now = K.sky(i), sky = now === was ? '' : now, l = K.aims(i); if (now) was = now;   // (said when it changes)
      return '<article>' + (opens ? '<h2>Phase ' + p.n + ' · ' + esc(p.name) + '</h2>' : '') + '<div class="step"><div class="map">' + stepMap(K, i, who) + '</div><div class="say"><h3><i>' + (i + 1) + '</i>' + esc(s.title || (p ? p.name : 'Step ' + (i + 1))) + '</h3>' + (sky ? '<p class="sky">' + esc(sky) + '</p>' : '') +
        (s.notes ? '<p class="notes">' + esc(s.notes) + '</p>' : '') + aimList(l, 8) + '</div></div></article>';
    }).join('') + '</section>';
  }

  // ---------- a squadron's card ----------
  // Its way on the map, its waypoints under their phases, and who else is flying
  function card(K, q, who) {
    const c = K.cardRows(q), pace = K.paceOf(q.tks), H = K.HEADS.map((h, i) => i).filter((i) => (i !== 5 || c.times.set) && (i !== 4 || c.rows.some((r) => r.agl))), app = K.app, kt = app.state.imperial;   // (no times without a speed, no heights on the ground)
    const lines = c.rows.length + new Set(c.rows.map((r) => (K.phaseAt(r.i) || {}).at)).size, m = chart(K, frame(K.everywhere, ...(lines > 13 ? LOW : WIDE)), q.name + ' on the map');
    for (const L of K.lines) drawing(K, m, L);
    const nukes = K.tokens.filter((t) => K.ktOf(t.type)).sort((a, b) => K.fromIdx(a) - K.fromIdx(b));
    for (const t of nukes) strike(K, m, t);
    let foes = 0;   // the other side where it starts, or first shows
    for (const t of K.tokens) if (!K.ktOf(t.type) && t.side !== q.side) { const p = K.poseAt(t, K.fromIdx(t)); if (p) { foes++; m.add(diamond(m.X(p.lon), m.Y(p.lat), 3.5)); } }
    for (const o of who) if (o !== q && o.side === q.side && o.tks.length > 1) { const w = K.path(o.tks), a = w.points[0]; for (const pts of w.legs.filter(Boolean)) m.add(m.line(pts, 'o')); if (a) m.put(1, m.X(a.at[0]) + 5, m.Y(a.at[1]) - 4, o.name, 'ol', 1); }
    const w = K.path(q.tks);
    for (const pts of w.legs.filter(Boolean)) m.add(m.line(pts, 'r'));
    for (const o of w.points) { const x = m.X(o.at[0]), y = m.Y(o.at[1]), left = x > m.w - 60; m.mark('<circle class="w" cx="' + f1(x) + '" cy="' + f1(y) + '" r="4.5"/>'); m.put(0, x + (left ? -8 : 8), y - 6, K.stepNumbers(o.steps), 'wl', left ? -1 : 1); }
    const own = !K.own && PAPER[q.side], tint = own ? ' style="--c:' + own[0] + ';--t:' + own[1] + '"' : '';   // (for ALL SIDES, each card in its own side's shade)
    let last = null;
    const rows = c.rows.map((r) => {
      const ph = K.phaseAt(r.i), at = ph && ph.at !== last ? '<tr class="ph"><td colspan="' + H.length + '">PHASE ' + ph.n + ' · ' + esc(ph.name.toUpperCase()) + '</td></tr>' : ''; if (ph) last = ph.at;
      const v = K.cells(r); return at + '<tr>' + H.map((i) => '<td>' + esc(v[i]) + '</td>').join('') + '</tr>';
    }).join('');
    const mine = who.filter((o) => o !== q && o.side === q.side), named = new Set(who.flatMap((o) => o.tks)), rest = crowd(K.tokens.filter((t) => t.side === q.side && !K.ktOf(t.type) && !named.has(t)), K);
    const with_ = mine.map((o) => '<b>' + esc(o.name) + '</b> ' + esc(o.tks.length > 1 ? K.typesOf(o.tks) : K.typeOf(o.tks[0].type).name)), many = with_.length > 24 ? with_.slice(0, 24).concat('and ' + (with_.length - 24) + ' more') : with_;
    return '<section class="card"' + tint + '>' + top(K, q.name, '<p>' + esc(K.plan.title) + ' · ' + esc(K.typesOf(q.tks)) + (pace.spd ? ' · ' + Math.round(pace.spd * (kt ? 1.94384 : 3.6)) + (kt ? ' KT' : ' KM/H') : '') + ' · ' + esc(c.total) + ' in all</p>') + m.done() +
      '<table><tr>' + H.map((i) => '<th>' + K.HEADS[i] + '</th>').join('') + '</tr>' + rows + '</table>' + (many.length ? '<p class="with">With you: ' + many.join(' · ') + '</p>' : '') + (rest ? '<p class="with">Also on your side: ' + rest + '</p>' : '') +
      (nukes.length ? '<p class="with"><b>Nuclear strike' + (nukes.length > 1 ? 's' : '') + '</b>: ' + esc(nukes.map((t) => K.ktOf(t.type) + ' KT at step ' + (K.fromIdx(t) + 1) + (app.gridRef([t.lon, t.lat]) ? ', ' + app.gridRef([t.lon, t.lat]) : '') + ', reaching ' + app.reachText(K.reach(K.ktOf(t.type)))).join(' · ')) + '</p>' : '') +
      (foes ? '<p class="with"><span class="foe">◆</span> Enemy and unknown units, where they start</p>' : '') + '</section>';
  }

  // ---------- the page ----------
  const CSS = '@page{size:A4;margin:12mm 12mm 14mm;@bottom-left{content:"TITLE";font:8pt system-ui,sans-serif;color:#777}@bottom-right{content:counter(page) " / " counter(pages);font:8pt system-ui,sans-serif;color:#777}}' +
    '*{box-sizing:border-box}body{--c:#222;--t:#eee;font:13px/1.45 system-ui,sans-serif;margin:24px auto;max-width:720px;padding:0 12px;color:#111;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    'section{margin-bottom:48px}header{display:flex;align-items:center;gap:10px;color:var(--c);border-bottom:3px solid var(--c);padding-bottom:6px;margin-bottom:6px}header b{margin-left:auto;letter-spacing:.12em}.emb{width:30px;height:30px;flex:none;fill:currentColor}h1{font-size:24px;line-height:1.2;margin:0;overflow-wrap:anywhere}' +
    'h2{font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:var(--c);margin:0 0 8px;border-bottom:1.5px solid var(--c);padding-bottom:3px}h3{font-size:13px;margin:10px 0 3px;color:var(--c)}p{margin:4px 0 10px}small{color:#555}' +
    'svg:not(.emb){display:block;width:100%;height:auto;border:1px solid var(--c)}.tint{fill:var(--c);opacity:.07}' +
    '.facts{display:grid;grid-template-columns:repeat(4,1fr);gap:6px 14px;margin:0 0 12px;padding:8px 10px;background:var(--t);font-weight:600;font-size:12px}.facts small{display:block;font-weight:400;font-size:10px;letter-spacing:.08em}' +
    '.two{display:flex;gap:28px;margin-top:16px}.two>div{flex:1;min-width:0}.two>div:first-child:not(:last-child){flex:1.5}.st{display:grid;grid-template-columns:108px 20px 1fr;gap:8px;padding:2px 0;font-size:12px;line-height:1.35;break-inside:avoid}.plain .st{grid-template-columns:20px 1fr}.plain .st b{display:none}.st.ph{border-top:1px solid #ddd}.st:first-of-type{border:0}.st b{color:var(--c);overflow-wrap:anywhere}.st i{text-align:right;font-style:normal;color:#777}' +
    'article{break-inside:avoid;margin-bottom:16px}.step{display:grid;grid-template-columns:62% 1fr;gap:16px}.say h3{display:flex;gap:8px;margin:0 0 6px;font-size:15px;line-height:1.25;color:#111}.say h3 i{flex:none;align-self:flex-start;min-width:22px;padding:1px 4px;text-align:center;font-style:normal;font-size:13px;color:#fff;background:var(--c)}.sky{margin:0 0 6px;font-size:11px;color:var(--c)}.notes{font-size:12.5px;line-height:1.4;white-space:pre-line;overflow-wrap:anywhere}' +
    '.aims{list-style:none;margin:0;padding:0;font-size:12px}.aims li{display:flex;gap:7px;margin:4px 0;line-height:1.3;break-inside:avoid}.aims i{flex:none;align-self:flex-start;min-width:18px;padding:1px 3px;text-align:center;font-style:normal;font-weight:700;font-size:10px;color:#fff;background:var(--c)}.aims li i:empty{background:none}.aims span{min-width:0;overflow-wrap:anywhere}.aims b{font-weight:600}' +
    'text{font:600 10px system-ui,sans-serif;fill:#111;stroke:#fff;stroke-width:3px;paint-order:stroke}.g{stroke:#999;stroke-width:.4;fill:none}.gl{font-size:9px;fill:#666;text-anchor:middle}.wk{fill:#f6f6f6;stroke:#5a5a5a;stroke-width:.8}.b{stroke:#555;fill:none}.bl{font-size:8px;font-weight:400;fill:#555}' +
    '.d{fill:none;stroke:var(--d);stroke-width:1.3;stroke-dasharray:5 3}.d.z{fill:var(--d);fill-opacity:.07}.d.a{stroke-width:3;stroke-dasharray:none}.dl{font-size:9px;fill:#444}.ul{font-size:10px}.u{opacity:.45}.p{stroke:#fff;stroke-width:1;paint-order:stroke}.e{fill:#c0282d;stroke:#fff;stroke-width:.8}.foe{color:#c0282d}' +
    '.leg{fill:none;stroke-width:1.6;stroke-dasharray:2 2.5}.way{fill:none;stroke:var(--c);stroke-width:2.6;stroke-linejoin:round}.way.thin{stroke-width:1.1}.aim{fill:none;stroke:var(--c);stroke-width:1.4}.n rect{fill:var(--c);stroke:#fff}.n text{font-size:10px;font-weight:700;fill:#fff;stroke:none;text-anchor:middle}' +
    '.o{fill:none;stroke:#888;stroke-width:1.4}.ol{font-size:9px;fill:#666}.r{fill:none;stroke:var(--c);stroke-width:2.8;stroke-linejoin:round}.w{fill:#fff;stroke:var(--c);stroke-width:2}.wl{font-size:12px;font-weight:700;fill:var(--c)}' +
    'table{border-collapse:collapse;width:100%;margin-top:10px}th,td{border:1px solid #999;padding:3px 7px;text-align:left}th{background:var(--c);border-color:var(--c);color:#fff;font-size:11px}.ph td{font-weight:700;font-size:11px;color:var(--c);background:var(--t)}tr{break-inside:avoid}.with{margin:7px 0 0;font-size:12px;color:#333}' +
    'nav{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin-bottom:20px;padding:10px 0;background:#fff;border-bottom:1px solid #ccc}nav button{padding:7px 16px;font:inherit;font-weight:600}nav label{display:flex;gap:5px;align-items:center}' +
    '.no-brief :is(.cover,.steps),.no-notes .notes,.no-cards .card{display:none}' +
    '@media print{body{margin:0;padding:0;max-width:none}nav{display:none}section{margin:0}.cover,.card{break-after:page}section:last-of-type,.no-cards .steps{break-after:auto}.steps{break-after:page}}';
  function html(K) {
    grounds.clear();
    const who = called(K), cards = K.squads.filter((q) => !K.foe(q.side)), notes = K.plan.steps.some((s) => s.notes), ink = PAPER[K.own] || PLAIN;
    const tick = (k, say) => '<label><input type="checkbox" checked onchange="document.body.classList.toggle(\'no-' + k + '\',!this.checked)">' + say + '</label>';
    const out = '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' + esc(K.plan.title) + '</title><style>' + CSS.replace('TITLE', () => String(K.plan.title).replace(/[^\p{L}\p{N} .,:·()-]/gu, '')) + '</style><body style="--c:' + ink[0] + ';--t:' + ink[1] + '"><nav><button onclick="print()">Print, or save as a PDF</button>' +
      (cards.length ? tick('brief', 'Briefing') : '') + (notes ? tick('notes', 'Notes') : '') + (cards.length ? tick('cards', 'Squadron cards') : '') + '</nav>' +
      cover(K, who) + steps(K, who) + cards.map((q) => card(Object.assign({}, K, { badge: K.badgeOf(q.side) }), q, who)).join('') + '</body></html>';
    grounds.clear(); return out;
  }
  function open(K) {
    const w = window.open('', '_blank');
    if (!w) { K.app.say('THE BROWSER BLOCKED THE PAGES: ALLOW POP-UPS HERE'); return; }
    w.document.write(html(K)); w.document.close();
  }
  window.PlanPrint = { open, html, crowd, frame };
})();
