/* The mission a recording is of, drawn over the map, with its briefing in a panel; and
 * the tools for looking at a fight: a measure (between points or units, live), drawn
 * lines that bend into curves, axis arrows for a direction of approach, range rings and
 * radar ranges.
 *
 * The app hands over what it draws with each frame (Tools.draw), and asks first about
 * clicks, drags and keys (Tools.click, Tools.key, and its own listeners here), so a
 * tool in use takes the mouse and the map doesn't pan under it.
 *
 * window.Tools = { init(app), setRecording(rec, map, mission), draw(env, under), click(e, near), cursor(e, near), key(e), active() }
 */
(function () {
  'use strict';

  const DEG = 111319.49;
  // Which side each of the game's factions flies for, in a recording's colours
  // (checked against both test recordings: every mission unit started where it says)
  const FACTION_SIDE = { Boscali: 'violet', Primeva: 'orange' };
  // The side the briefing is for: a player's (their recording) or a plan's chosen side.
  // It shows that side's objectives; the enemy's, like the hidden ones, only when asked
  let briefFor = null;
  const enemyOf = (ob) => !!briefFor && !!ob.faction && ob.faction !== briefFor;
  const PLUMBING = new Set(['None', 'WaitSeconds', 'CompleteOtherObjective', 'DialogueBox']);

  let app = null;          // { map, state, store, colorOf(side), fmt*, select, gh, heightE, shownName, ... }
  let rec = null, mission = null, tmap = null;
  let goals = [];          // those that are nowhere on the map: { name, faction, score, ids }
  let objectives = [];     // shown ones, deduplicated, with their spots placed: { name, type, faction, spots: [{ lon, lat, r, o }] }
  let routes = [], bases = [];
  const $ = (id) => document.getElementById(id);

  // ---------- setting up ----------
  function init(a) {
    app = a;
    Object.assign(show, app.store.get('missionShow', {}));
    opts.rings = !!app.store.get('tool.rings', false); opts.radar = !!app.store.get('tool.radar', false);
    axisColour = app.store.get('tool.axisColour', 'ink');
    zoneShape = app.store.get('tool.zoneShape', 'box') === 'circle' ? 'circle' : 'box';
    const rail = document.createElement('div');
    rail.id = 'toolrail'; rail.className = 'panel';
    document.body.appendChild(rail);
    const brief = document.createElement('div');
    brief.id = 'brief'; brief.className = 'panel'; brief.hidden = true;
    document.body.appendChild(brief);
    const hint = document.createElement('div');
    hint.id = 'toolhint';
    document.body.appendChild(hint);
    for (const id of ['drawbar', 'railtip']) { const d = document.createElement('div'); d.id = id; d.className = 'panel'; d.hidden = true; document.body.appendChild(d); }
    buildMenu(); buildBar(); railTips(rail);
    rail.onclick = (e) => { const b = e.target.closest('button'); if (!b || !b.dataset.v) return;   // (the app's own buttons below them handle themselves)
    app.closeMenus(); pick(b.dataset.v); b.blur(); };
    listen();
  }
  // the icon pane down the left: [what it is, its name, its key, its icon (20×20, drawn in the look's colour)], '-' a gap between groups
  const TOOLS = [
    ['select', 'Select: drag a box round units to make a group', 'Z', '<path d="M2.5 2.5h10v6" stroke-dasharray="2 2"/><path d="M2.5 2.5v10h6" stroke-dasharray="2 2"/><path d="M10 10l7.5 3-3.2 1.2-1.2 3.3z" fill="currentColor"/>'],
    '-',
    ['measure', 'Measure: click two points or units', 'S', '<path d="M2.5 14.5 14.5 2.5l3 3-12 12z"/><path d="M5.5 11.5l1.6 1.6M8 9l2.2 2.2M10.5 6.5l1.6 1.6M13 4l2.2 2.2"/>'],
    ['pen', 'Line: a line or a curve, through the points you click', 'P', '<path d="M3 16C6 4 13 17 17 4"/><circle cx="3" cy="16" r="1.6" fill="currentColor"/><circle cx="17" cy="4" r="1.6" fill="currentColor"/><circle cx="10" cy="10.3" r="1.6"/>'],
    ['axis', 'Arrow: a big one, for a direction of approach', 'A', '<path d="M2.5 13.2 11 11.6V15l6.5-6.2L11 2.6v3.4L2.5 7.6z"/>'],
    ['zone', 'Zone: drag a box, or a circle, round an area', 'Y', '<path d="M3 4.5h14v11H3z" stroke-dasharray="3 2"/><path d="M3 9.5 8 4.5M3 14.5l10-10M7 15.5l10-10M12 15.5l5-5" stroke-width=".9" opacity=".7"/>'],
    '-',
    ['rings', 'Range rings: circles round the unit picked, at 5, 10, 20 and 40 km', 'I', '<circle cx="10" cy="10" r="2.2"/><circle cx="10" cy="10" r="5"/><circle cx="10" cy="10" r="8"/>'],
    ['radar', 'Radar and eyes: how far each side sees, and just what the unit picked can', 'E', '<path d="M10 10 16.5 4.5"/><path d="M2 10a8 8 0 0 1 16 0" /><path d="M5.5 10a4.5 4.5 0 0 1 9 0"/><circle cx="10" cy="10" r="1.3" fill="currentColor"/><path d="M3 15h14"/>'],
    '-',
    ['brief', 'Briefing: the mission\'s, and its objectives', 'B', '<path d="M4.5 2.5h8l3 3v12h-11z"/><path d="M7 8h6M7 11h6M7 14h4"/>'],
    '-',
    ['del', 'Delete: the drawing picked', 'Del', '<path d="M4 16 16 4"/><path d="M11 3.5h5.5V9"/><path d="M6 11l3 3"/><path d="M3 9.5l1.5-1.5M8.5 15l1.5-1.5"/>'],
    ['clear', 'Clear: everything drawn. Press twice', 'X', '<path d="M3.5 5.5h13M8 5.5V3.5h4v2M5 5.5l1 11.5h8l1-11.5"/><path d="M8.5 8.5v6M11.5 8.5v6"/>'],
  ];
  const swatchHTML = () => AXIS_COLOURS.map(([v, t]) => '<button data-c="' + v + '" title="' + t + '"><i></i></button>').join('');
  // What can be done to the drawing picked, right beside it: its colour, an arrow's width, its name
  let barHeld = false, barAt = '';   // barHeld: pressed (it stays put, so the slider isn't pulled from under the pointer); barAt: where it was put
  function buildBar() {
    const bar = $('drawbar');
    bar.innerHTML = '<span class="cols">' + swatchHTML() + '</span>' +
      '<label id="axwidth" title="How wide the arrow is: all of it, or at one of its points once you\'ve clicked that">WIDTH <input type="range" min="25" max="300" step="5"><b></b></label>' +
      '<button data-b="name" title="Give it a name, shown on the map">NAME</button><button data-b="del" title="Delete it (Del)">DELETE</button>';
    const wr = bar.querySelector('input');
    wr.oninput = () => {
      const L = picked()[0], v = +wr.value / 100;
      if (!L || L.kind !== 'axis') return;
      if (!L.w) L.w = L.pts.map(() => 1);
      if (nodePick >= 0) L.w[nodePick] = v;
      else { const by = v / Math.max(...L.w); L.w = L.w.map((x) => Math.max(0.25, Math.min(3, x * by))); }   // (all of it, in the shape it has)
      bar.querySelector('b').textContent = wr.value + '%';
    };
    wr.onchange = () => { const L = picked()[0]; if (L) { widths(L, 0, 0); save(); } };
    bar.addEventListener('pointerdown', () => { barHeld = true; });
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { barHeld = false; });
    bar.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      b.blur();
      if (b.dataset.c) recolour(b.dataset.c);
      else if (b.dataset.b === 'name') rename();
      else if (dropPicked()) app.say(Plan.active() ? 'DRAWING DELETED · UNDO BRINGS IT BACK' : 'DRAWING DELETED · CTRL+Z BRINGS IT BACK');
    };
  }
  function markBar() {
    const bar = $('drawbar'), l = Plan.presenting() ? [] : picked(), L = l[0];
    barAt = '';
    if (bar.hidden !== !L) bar.hidden = !L;
    if (!L) return;
    const c = l.every((x) => (x.color || 'ink') === (L.color || 'ink')) && (L.color || 'ink');
    for (const b of bar.querySelectorAll('button[data-c]')) b.classList.toggle('on', b.dataset.c === c);
    bar.querySelector('[data-b=name]').hidden = l.length > 1;
    const w = $('axwidth'); w.hidden = l.length > 1 || L.kind !== 'axis';
    if (!w.hidden && !barHeld) {
      const v = Math.round((!L.w ? 1 : nodePick >= 0 ? L.w[nodePick] || 1 : Math.max(...L.w)) * 100);
      w.querySelector('input').value = v; w.querySelector('b').textContent = v + '%';
    }
    swatches(lastEnv);
  }
  // Kept above the drawing as the map moves (below it, or inside it, where there's no room)
  function placeBar() {
    const bar = $('drawbar');
    if (!touched && bar.hidden) return;
    const l = Plan.presenting() ? [] : picked();
    if (bar.hidden !== !l.length) markBar();
    if (!l.length || barHeld) return;
    const q = l.flatMap(shapeOf).filter((p) => p[2]), W = innerWidth, xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), low = $('bar').getBoundingClientRect().top || innerHeight;
    if (edit || !q.length || x1 < 0 || x0 > W || y1 < 0 || y0 > low) { if (barAt !== 'off') { barAt = 'off'; bar.style.visibility = 'hidden'; } return; }   // (being dragged, or off the screen)
    const w = bar.offsetWidth, h = bar.offsetHeight, top = Plan.active() ? $('planpanel').getBoundingClientRect().bottom + 8 : 70, end = low - 62 - h;
    const x = Math.max(70, Math.min(W - w - 12, (Math.max(x0, 0) + Math.min(x1, W)) / 2 - w / 2));
    const y = y0 - h - 16 >= top ? Math.min(end, y0 - h - 16) : y1 + 16 <= end ? Math.max(top, y1 + 16) : top;
    const at = Math.round(x) + ',' + Math.round(y);
    if (at === barAt) return;
    barAt = at; bar.style.left = Math.round(x) + 'px'; bar.style.top = Math.round(y) + 'px'; bar.style.visibility = '';
  }
  function shapeOf(L) {   // a drawing's outline, or its line, on the screen
    const sh = L.kind === 'axis' && axisShape(L.pts, L.w), z = sh ? axisZ(L) : 0;
    return sh ? sh.pts.map((p) => app.P()(p[0], p[1], z)) : (L.kind === 'zone' ? outline(L) : curve(L.pts)).map((p) => screenOf(p[0], p[1]));
  }
  // The icons have no words: what each is, beside it, as soon as it's pointed at
  function railTips(rail) {
    const tip = $('railtip');
    let on = null;
    const off = () => { if (on) { on.title = on.dataset.tip; on = null; } tip.hidden = true; };
    rail.addEventListener('mouseover', (e) => {
      const b = e.target.closest('button');
      if (b === on) return;
      off();
      if (!b || !b.title || b.closest('#axispick')) return;
      on = b; b.dataset.tip = b.title; b.title = '';   // (or the browser's own would come up over it)
      const [what, how] = b.dataset.tip.split(/: (.*)/s), s = document.createElement('b'); s.textContent = what;
      tip.replaceChildren(s); if (how || b.disabled) tip.append(document.createElement('br'), b.disabled ? OFF[b.dataset.v] || how : how[0].toUpperCase() + how.slice(1));
      const r = b.getBoundingClientRect(), wide = tool === b.dataset.v && !$('axispick').hidden ? $('axispick').offsetWidth + 6 : 0;
      tip.hidden = false; tip.style.left = r.right + 12 + wide + 'px'; tip.style.top = Math.min(innerHeight - tip.offsetHeight - 8, r.top + r.height / 2 - tip.offsetHeight / 2) + 'px';
    });
    rail.addEventListener('mouseleave', off);
    rail.addEventListener('click', off);
  }
  const OFF = { brief: 'This one has no mission, so no briefing', del: 'Nothing\'s picked: click a drawing first (a zone by its edge)' };
  function buildMenu() {
    $('toolrail').innerHTML = TOOLS.map((x) => x === '-' ? '<hr>' :
      '<button data-v="' + x[0] + '" title="' + x[1] + ' (' + x[2] + ')"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' + x[3] + '</svg><kbd>' + x[2] + '</kbd></button>').join('') +
      '<div id="axispick" class="panel" hidden>' +
      '<span id="zshape"><button data-shape="box" title="Zones as boxes"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3.5 5h13v10h-13z"/></svg></button>' +
      '<button data-shape="circle" title="Zones as circles, dragged out from the middle"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="6.5"/></svg></button></span>' +
      swatchHTML() + '</div>';
    $('axispick').onclick = (e) => {
      e.stopPropagation();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.shape) { zoneShape = b.dataset.shape; app.store.set('tool.zoneShape', zoneShape); mark(); return; }
      recolour(b.dataset.c);
    };
    mark();
  }
  function mark() {
    // the colours for what's drawn next, beside the tool in use (what's picked has its own, beside it)
    const pick = $('axispick'), ab = $('toolrail').querySelector('button[data-v=' + (DRAWS.includes(tool) ? tool : 'axis') + ']');
    const any = picked().length;
    pick.hidden = !DRAWS.includes(tool);
    if (!pick.hidden) {
      pick.style.top = ab.offsetTop + 'px';
      for (const b of pick.querySelectorAll('button[data-c]')) { b.hidden = !!any; b.classList.toggle('on', b.dataset.c === axisColour); }
      $('zshape').hidden = tool !== 'zone';
      for (const b of pick.querySelectorAll('button[data-shape]')) b.classList.toggle('on', b.dataset.shape === zoneShape);
      swatches(lastEnv);
    }
    markBar();
    for (const b of $('toolrail').querySelectorAll('button[data-v]')) {
      const v = b.dataset.v;
      b.classList.toggle('on', v === tool || (v === 'rings' && opts.rings) || (v === 'radar' && at('radar', opts.radar)) || (v === 'brief' && !$('brief').hidden));
      if (v === 'brief') b.disabled = !mission;
      if (v === 'del') b.disabled = !((touched && lines.includes(touched)) || measure);
      if (v === 'clear') b.classList.toggle('armed', Date.now() - armed < 3500);
    }
    if (app.map.doubleClickZoom) app.map.doubleClickZoom[tool === 'pen' ? 'disable' : 'enable']();
    if (app.map.dragPan) app.map.dragPan[tool === 'select' || tool === 'zone' ? 'disable' : 'enable']();   // a left-drag draws the box (right-drag still turns)
    if (app.map.boxZoom) app.map.boxZoom[tool === 'select' ? 'disable' : 'enable']();   // and Shift is ours: it adds to the group   // a double-click ends a line there
    hint();
  }

  // ---------- the recording's mission ----------
  // (still: the same recording, gone over again as it's played: what's being drawn goes on)
  function setRecording(r, m, mis, still) {
    const was = rec && storeKey(), at = picks.map((L) => lines.indexOf(L)), one = lines.indexOf(touched), n = lines.length;
    rec = r; tmap = m; mission = mis;
    if (!still) { measure = null; drawing = null; edit = null; }
    lines = load();
    // a plan's edit opens it again: what's picked stays picked
    const same = was === storeKey() && n === lines.length;
    if (was !== storeKey()) { past = []; lit.clear(); }
    picks = same ? at.map((i) => lines[i]).filter(Boolean) : [];
    touched = same && lines[one] || null;
    objectives = []; goals = []; routes = []; bases = []; numbers = null;
    if (mission) place();
    renderBrief();
    // A plan's objectives are up from the start, unless you've put them away before (B): for a mission
    // with any to list for this side. One opened again as it's edited stays as it was
    if (!mission) { $('brief').hidden = true; listed = ''; }
    else if (listed !== storeKey()) { listed = storeKey(); $('brief').hidden = !!window.EMBED || !(briefOpen() && anyListed()); }
    mark();
  }
  // Each objective's targets put on the map: the recorded unit that started where the
  // mission puts it (so it can be followed and its loss counted), else the map's own
  // building of that name, else the mission's spot; bases by their name.
  function place() {
    const cells = new Map(), cell = (x, z) => Math.floor(x / 500) + ',' + Math.floor(z / 500);
    for (const o of rec.objects) {
      const s = o.st && o.st.length ? firstState(o) : null;
      if (!s) continue;
      const k = cell(s.lon * DEG, s.lat * DEG);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push([o, s.lon * DEG, s.lat * DEG]);
    }
    const objAt = (x, z, type) => {
      let best = null, bd = 120;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const [o, ox, oz] of cells.get((Math.floor(x / 500) + i) + ',' + (Math.floor(z / 500) + j)) || []) {
          const d = Math.hypot(ox - x, oz - z) + (type && o.name !== type ? 60 : 0);
          if (d < bd) { bd = d; best = o; }
        }
      }
      return best;
    };
    const mapTarget = (key) => (tmap && tmap.targets || []).find((t) => t.key === key) || (tmap && tmap.places || []).find((t) => t.key === key);
    const baseNamed = (n) => {
      const b = mission.bases.find((x) => x.id === n || x.name === n);
      if (b && b.at) return { x: b.at[0], z: b.at[1], r: b.r, name: b.name };
      const mb = tmap && (tmap.bases || []).find((x) => x.name === n);
      return mb ? { x: mb.x, z: mb.z, r: 1000, name: mb.name } : null;
    };
    const seen = new Map();
    // a route's waypoints in the order they're flown, where its first one is in the list
    const legs = new Map(); for (const o of mission.objectives) if (o.way) { if (!legs.has(o.way)) legs.set(o.way, []); legs.get(o.way).push(o); }
    const stemOf = (n) => { const m = /^(.*?)[\s_#-]*\d/.exec(n); return m ? tidy(m[1]) : ''; };
    // bearings: waypoints with no size can't be reached, they only point somewhere. A few alike but for their numbers are one entry
    const alike = (o) => (!o.way && o.type === 'ReachWaypoints' && stemOf(o.name) && o.spots.length === 1 && o.spots[0].at && !o.spots[0].r ? 'points|' + stemOf(o.name).toLowerCase() + '|' + o.faction + '|' + o.hidden : '');
    const many = new Map(); for (const o of mission.objectives) { const k = alike(o); if (k) many.set(k, (many.get(k) || 0) + 1); }
    const inTurn = mission.objectives.flatMap((o) => (!o.way ? [o] : legs.get(o.way)[0] === o ? legs.get(o.way).slice().sort((a, b) => a.leg - b.leg) : []));
    let head = null;   // the route's first waypoint
    goals = [];
    for (const ob of inTurn) {
      // what it all adds up to ("Six deliveries"), or a score to reach: nowhere on the map, but said in the briefing
      if ((ob.type === 'CompleteOtherObjective' || (ob.type === 'FactionScore' && !ob.spots.length)) && !ob.hidden && ob.name !== ob.type) goals.push({ name: tidy(ob.name), faction: ob.faction, score: ob.score, ids: [ob.id] });
      if (PLUMBING.has(ob.type) || (!ob.spots.length && ob.name === ob.type)) continue;   // (the latter's one the mission's editor left behind)
      const spots = [];
      for (const s of ob.spots) {
        if (s.base) { const b = baseNamed(s.base); if (b) spots.push({ lon: b.x / DEG, lat: b.z / DEG, r: b.r, base: b.name }); continue; }
        if (s.at) { const o = s.unit ? objAt(s.at[0], s.at[1], s.type) : null; spots.push({ lon: s.at[0] / DEG, lat: s.at[1] / DEG, r: s.r || 0, o }); continue; }
        if (s.unit && s.unit.startsWith('<MAP_UNIT>++')) {
          const t = mapTarget(s.unit.slice(12));
          if (t) spots.push({ lon: t.x / DEG, lat: t.z / DEG, r: s.r || 0, o: objAt(t.x, t.z, null), what: t.name });
        }
      }
      // One entry per aim: a mission repeats an objective over its phases with other
      // targets ("Destroy TBM launchers" eight times), so those are put together
      if (ob.way && (!head || head.way !== ob.way)) head = ob;
      const points = many.get(alike(ob)) > 3 ? alike(ob) : '', name = ob.way ? tidy(head.name) : points ? stemOf(ob.name) : tidy(ob.name);
      // (a route flown again later, "Wave 2", is the same one: it has the same name and way)
      const key = points || (ob.way ? 'way|' : '') + [(ob.way ? head : ob).name.toLowerCase(), ob.faction, ob.type].join('|');
      let into = seen.get(key);
      if (!into) { into = { name, type: ob.type, faction: ob.faction, hidden: true, score: ob.score, spots: [], ids: [], at: new Map() }; seen.set(key, into); objectives.push(into); }
      into.hidden = into.hidden && ob.hidden;
      into.ids.push(ob.id); if (ob.no) into.no = into.no || ob.no;
      if (ob.way) { into.way = into.way || { first: ob.way, pts: [], names: [] }; if (into.way.first === ob.way) for (const sp of spots) { const p = into.way.pts, l = p[p.length - 1]; if (!l || metres([l.lon, l.lat], [sp.lon, sp.lat]) > 60) { p.push(sp); into.way.names.push(tidy(ob.name)); } } }
      if (points) (into.points = into.points || []).push(tidy(ob.name));
      for (const sp of spots) {
        sp.ids = [ob.id]; sp.says = tidy(ob.name);
        const k = Math.round(sp.lon * 1e5) + ':' + Math.round(sp.lat * 1e5);
        if (!into.at.has(k)) { into.at.set(k, sp); into.spots.push(sp); } else into.at.get(k).ids.push(ob.id);
      }
    }
    // a long route goes by what its waypoints' names share; a short one, by its ends
    for (const o of objectives) if (o.way) { const n = o.way.names; o.name = o.way.pts.length > NAMED ? stemOf(n[0]) || n[0] : n.length > 1 && n[0] !== n[n.length - 1] ? n[0] + ' → ' + n[n.length - 1] : n[0]; }
    // shown ones first, then yours (the recording's author's side) before theirs
    const mine = rec.friendly ? Object.keys(FACTION_SIDE).find((f) => FACTION_SIDE[f] === rec.friendly) || null : null;
    briefFor = mine;
    const rank = (o) => (o.hidden ? 4 : 0) + (o.faction === mine ? 0 : o.faction ? 2 : 1);
    objectives.sort((a, b) => rank(a) - rank(b));
    bases = mission.bases.filter((b) => b.at && b.r > 0).map((b) => ({ lon: b.at[0] / DEG, lat: b.at[1] / DEG, r: b.r, id: b.id, faction: b.faction, name: b.name, capturable: b.capturable, off: !!b.off }));
    // (a base's ring is its owner's colour: whoever has what changes hands inside it)
    for (const b of bases) b.held = (rec.turned || []).find((o) => metres([o.slon[0], o.slat[0]], [b.lon, b.lat]) < b.r) || null;
    for (const o of objectives) if (signpost(o)) { o.sign = true; o.from = bearings(o, bases); }
    routes = mission.routes.map((r) => ({ faction: r.faction, type: r.type, kind: r.kind, pts: r.pts.map((p) => [p[0] / DEG, p[1] / DEG]) }));
  }
  // A waypoint with no size can't be reached: it's a signpost, put there to say where something is
  const signpost = (o) => o.type === 'ReachWaypoints' && !o.way && o.spots.length > 0 && o.spots.every((s) => !s.r && !s.base && !s.o);
  // Or which way: "Site 01 | Northgate outbound 231°" is somewhere on that line out of Northgate,
  // and the mark is only where the line runs to. That's so only if there's such a base, and the mark
  // does lie that way from it, for every one: { name, lon, lat, to: [{ name, brg, sp }] }, else null
  function bearings(o, bases) {
    let base = null; const to = [];
    for (const sp of o.spots) {
      const m = /^(.*\S)\s*[|:·,–-]\s*(\S.*?)\s+(?:(?:outbound|bearing|radial|heading)\s+)?(\d{1,3})\s*(?:°|deg)/i.exec(sp.says || '');
      if (!m) return null;
      const b = bases.find((x) => (x.name || '').toLowerCase().startsWith(m[2].toLowerCase()) && Math.abs((Math.atan2(sp.lon - x.lon, sp.lat - x.lat) * 180 / Math.PI - m[3] + 540) % 360 - 180) < 2);
      if (!b || (base && b !== base)) return null;
      base = b; to.push({ name: m[1], brg: String(+m[3] % 360).padStart(3, '0') + '°', sp });
    }
    return base && { name: base.name, lon: base.lon, lat: base.lat, to };
  }
  // In a plan made of a mission's phases, each step has the aims under way at it: whether
  // this one is, or it's yet to come, or behind ('' outside one)
  function whenOf(ob) {
    const s = stepNow(), a = !free() && s && s.aims;
    if (!a) return '';
    if (ob.ids.some((id) => a.includes(id))) return 'now';
    return s.later(ob.ids) ? 'later' : 'done';
  }
  const underWay = (sp) => { const s = stepNow(), a = !free() && s && s.aims; return !a || sp.ids.some((id) => a.includes(id) || (s.lit || []).includes(id)); };
  function firstState(o) { return ACMI.stateAt(o, o.t0); }
  function tidy(n) { return String(n || '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim(); }
  const TYPE_SAY = {
    DestroyUnits: 'DESTROY', SpotUnit: 'SPOT', CaptureAirbase: 'CAPTURE', ReachUnits: 'REACH', ReachWaypoints: 'REACH',
    Position: 'REACH', FactionScore: 'SCORE', SuccessfulSortie: 'RETURN SAFELY', Objective: 'OBJECTIVE', WaitSeconds: 'WAIT', None: 'START',
  };
  const OWN_VERB = /^(?:[^:]{3,14}:.*|(DEFEND|PROTECT|ESCORT|STOP|INTERCEPT|NEUTRALI[SZ]E|ELIMINATE|SECURE|LIBERATE|CLEAR|RETAKE|SEIZE|SINK|ASS?ASS?INATE|KILL|HOLD|ATTACK|SUPPORT|RESCUE|DAMAGE|FIND|LOCATE|REPEL|RTB|LAND)\b.*)$/;
  // "DESTROY · TBM LAUNCHERS", not "DESTROY · DESTROY TBM LAUNCHERS"
  function say(ob) {
    // (newer missions number their types, which say nothing to the reader)
    const verb = TYPE_SAY[ob.type] || (typeof ob.type === 'string' && ob.type ? ob.type.toUpperCase() : 'OBJECTIVE');
    const full = (ob.name || '').toUpperCase();
    // (one that says what to do in its own words: "Defend the base" may be done by destroying
    // its attackers, and "DESTROY · DEFEND THE BASE" says the opposite)
    if (ob.way) return 'ROUTE · ' + full;
    if (OWN_VERB.test(full)) return full;
    if (ob.from) return 'FIND · ' + full;
    if (ob.sign) return full || 'MARKER';   // (its own words: there's nothing to reach)
    let n = full.replace(/^(DESTROY|CAPTURE|SPOT|REACH)\s+/, '');
    if (!n || /^(AIRBASE|FACTION ?SCORE)$/.test(n)) return verb;
    return verb + ' · ' + n;
  }
  function sideOfFaction(f) { return FACTION_SIDE[f] || 'neutral'; }
  // how a side is shown: blue if it's the side the replay or briefing is for, red if it's
  // their enemy, else its own colour (as the units are, whether or not it has any yet)
  function dispOf(side) {
    const f = rec && rec.friendly;
    return !f || side === 'neutral' || side === 'green' ? side : side === f ? 'blue' : 'red';
  }
  // the colour the app draws that side in now (blue for yours, red for theirs)
  function factionColour(f) {
    return app.colorOf(dispOf(sideOfFaction(f)), true);   // the side's full colour: the mission's marks are few and should read
  }
  // its number, in the briefing and on the map: the same at every step. Each side's run from 1, in
  // the order they come up in the plan (else the mission's own order), the hidden ones after the rest
  let numbers = null;
  function numbered(list, first) {
    const at = new Map(list.map((o, i) => [o, i])), up = new Map(list.map((o) => { const n = first(o); return [o, n < 0 ? 1e6 : n]; })), last = new Map(), out = new Map();
    for (const o of list.slice().sort((a, b) => !!a.hidden - !!b.hidden || up.get(a) - up.get(b) || at.get(a) - at.get(b))) { const f = o.faction || '', n = (last.get(f) || 0) + 1; last.set(f, n); out.set(o, n); }
    return out;
  }
  function numberOf(ob) {
    if (!numbers) { const s = stepNow(); numbers = numbered(objectives, (o) => (s ? s.first(o.ids) : -1)); }
    return ob.no || numbers.get(ob) || 0;   // (no: as it was numbered where it came from, in an embed)
  }
  // How an objective stands at time t, from the recording, where it can be told
  function standing(ob, t) {
    const when = whenOf(ob);
    if (when === 'later' || when === 'done') return when.toUpperCase();
    if (ob.way) { const n = ob.way.pts.length, i = when ? ob.way.pts.findIndex(underWay) : -1; return i >= 0 ? 'WAYPOINT ' + (i + 1) + ' OF ' + n : n + ' WAYPOINTS'; }
    if (ob.from) return ob.from.to.length + (ob.from.to.length === 1 ? ' BEARING' : ' BEARINGS');
    const units = ob.spots.filter((s) => s.o && underWay(s));
    if (units.length && units.every((s) => s.o.planTok)) return units.length + (units.length === 1 ? ' UNIT' : ' UNITS');   // (a plan: nothing's been destroyed)
    if ((ob.type === 'DestroyUnits') && units.length) {
      const gone = units.filter((s) => s.o.destroyedAt !== null && s.o.destroyedAt <= t).length;
      return gone + ' OF ' + units.length + ' DESTROYED';
    }
    if (ob.type === 'CaptureAirbase') return ob.spots.length + (ob.spots.length === 1 ? ' BASE' : ' BASES');
    if (ob.type === 'FactionScore' && ob.score) return 'TO ' + ob.score + ' POINTS';
    return '';
  }

  // ---------- picking objectives ----------
  // Picked in the briefing or on the map, an objective stands out and the others fade back: with
  // routes over one another, it's the way to tell which is which. Shift (or Ctrl) picks more
  const lit = new Set();           // the picked ones' ids (they're made again as a plan's edited)
  const isLit = (ob) => !!ob.ids && ob.ids.some((id) => lit.has(id));
  // what a click on one makes of those picked: it alone, or none if it was; more: it as well, or not
  function picking(had, id, more) {
    if (more) { const s = new Set(had); if (!s.delete(id)) s.add(id); return s; }
    return new Set(had.size === 1 && had.has(id) ? [] : [id]);
  }
  // A plan's step can keep some as its highlight (st.lit, in plan.js): they stand out there whenever it's
  // presented, filmed or embedded, and while planning too, till others are picked by hand
  const stepLit = () => { const s = !free() && stepNow(); return (s && s.lit) || []; };
  // (after a briefing, looking round: all of them, whatever step it is, and those clicked stand out)
  const free = () => !!(window.Plan && Plan.roaming && Plan.roaming());
  const secret = (ob) => (ob.hidden || enemyOf(ob)) && !(show.hidden && !free());
  const showing = () => !free() && (!!window.EMBED || !!(window.Plan && Plan.presenting && Plan.presenting()));
  // some objectives by their ids, as the notes beside a briefing's map list them
  function rowsFor(ids) {
    const want = new Set(ids);
    return objectives.filter((o) => !secret(o) && o.ids.some((id) => want.has(id))).sort((a, b) => numberOf(a) - numberOf(b)).map((o) => ({ of: o, n: numberOf(o), col: factionColour(o.faction), name: say(o),
      count: o.way ? o.way.pts.length + ' WAYPOINTS' : o.from ? o.from.to.length + (o.from.to.length === 1 ? ' BEARING' : ' BEARINGS') : '', ends: ends(o).slice(3) }));
  }
  // which of some stand out: those picked, else the step's own
  function standOut(list, kept, picked, shown) {
    const ids = picked.size && !shown ? picked : new Set(kept);
    return list.filter((ob) => ob.ids && ob.ids.some((id) => ids.has(id)));
  }
  // where a step's highlighted ones are, for the camera to take in: each one's places, and what's round them, at that time
  function placesOf(ids, aims, t) {
    const want = new Set(ids);
    return objectives.filter((ob) => !secret(ob) && ob.ids.some((id) => want.has(id))).map((ob) => {
      const now = ob.spots.filter((s) => !aims || !s.ids || s.ids.some((id) => aims.includes(id) || want.has(id)));
      return now.flatMap((s) => {
        const p = (s.o && ACMI.stateAt(s.o, t)) || s, r = (s.r || 0) / DEG;
        return r ? [[p.lon - r, p.lat], [p.lon + r, p.lat], [p.lon, p.lat - r], [p.lon, p.lat + r]] : [[p.lon, p.lat]];
      }).concat(ob.from && now.length ? [[ob.from.lon, ob.from.lat]] : []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    }).filter((l) => l.length);
  }
  function light(ob, more) {
    if (ob && more && !lit.size) for (const o of standOut(objectives, stepLit(), lit, true)) lit.add(o.ids[0]);   // (added to the step's own)
    const s = ob ? picking(lit, ob.ids[0], more) : new Set();
    lit.clear(); for (const id of s) lit.add(id);
    markLit();
  }
  function markLit() { for (const li of $('brief').querySelectorAll('li[data-i]')) { const on = isLit(objectives[+li.dataset.i] || {}); li.classList.toggle('on', on); li.setAttribute('aria-pressed', on); } keepRow(); }
  // Under the list, in a plan: those picked kept as this step's highlight, or its highlight taken off
  function keepRow() {
    const el = $('brief').querySelector('.keep'), s = stepNow(); if (!el || !s) return;
    const kept = standOut(objectives, stepLit(), lit, true), hand = objectives.filter(isLit), n = s.cur + 1, same = hand.length === kept.length && hand.every((o) => kept.includes(o)), tied = objectives.filter((o) => o.ids.some((id) => s.ties.includes(id))), all = hand.every((o) => tied.includes(o));
    for (const li of $('brief').querySelectorAll('li[data-i]')) { const o = objectives[+li.dataset.i], on = !free() && tied.includes(o); li.classList.toggle('kept', kept.includes(o)); if (on) li.dataset.tied = 'ATTACHED TO PHASE ' + s.phase.n; else delete li.dataset.tied; }
    el.innerHTML = '<small>' + (hand.length && !same ? hand.length + ' PICKED' : kept.length ? 'STEP ' + n + ' HIGHLIGHTS ' + (kept.length === 1 ? 'ONE' : kept.length) : 'PICK OBJECTIVES TO HIGHLIGHT THEM AT STEP ' + n) + '</small>' +
      (hand.length && !same ? '<button class="btn" data-keep="1" title="They stand out at this step when the plan is presented, filmed, exported or embedded. With OBJECTIVES off, they are the only ones shown">HIGHLIGHT AT STEP ' + n + '</button>' : '') +
      (kept.length ? '<button class="btn" data-keep="" title="Nothing stands out at this step">NO HIGHLIGHT</button>' : '') +
      (hand.length && s.phase ? '<button class="btn" data-tie="' + (all ? '' : 1) + '" title="' + (all ? 'Its drawings no longer come up with ' + (hand.length > 1 ? 'these' : 'this one') : 'In the free look after the briefing, picking ' + (hand.length > 1 ? 'one of these' : 'this one') + ' brings up the phase\'s drawings: at the steps that highlight it, or all of the phase\'s if none does') + '">' + (all ? 'DETACH FROM' : 'ATTACH TO') + ' PHASE ' + s.phase.n + ': ' + esc(s.phase.name.toUpperCase()) + '</button>' : '');
    const tie = el.querySelector('[data-tie]');
    if (tie) tie.onclick = () => { const on = !!tie.dataset.tie; tie.blur(); for (const o of hand) Plan.tie(o.ids, on); markLit(); app.say((on ? 'ATTACHED TO PHASE ' : 'DETACHED FROM PHASE ') + s.phase.n); };
    for (const b of el.querySelectorAll('[data-keep]')) b.onclick = () => { const ids = b.dataset.keep ? hand.map((o) => o.ids[0]) : []; b.blur(); lit.clear(); Plan.setLit(ids); markLit(); app.say(ids.length ? 'HIGHLIGHTED AT STEP ' + n : 'NO HIGHLIGHT AT STEP ' + n); };
  }
  // What an embedded briefing needs for the highlights in it, and no more: every id of those objectives,
  // with its number, and the bases they're at or that their bearings are from
  function forHighlights(ids) {
    const want = new Set(ids), out = { ids: new Map(), bases: new Set() };
    for (const o of objectives) if (!o.hidden && o.ids.some((id) => want.has(id))) {
      for (const id of o.ids) out.ids.set(id, numberOf(o));
      for (const b of (mission && mission.bases) || []) if ((o.from && b.name === o.from.name) || o.spots.some((s) => s.base && s.base === b.name)) out.bases.add(b.id);
    }
    return out;
  }
  // On the map: its plate, or its route's line. Where several run together, each click takes the next
  let ways = [], placards = [];       // as they were last drawn: { ob, s: the line on the screen }, { ob, x, y, w, h }
  function aimAt(e, look) {
    if (!mission || (!ways.length && !placards.length)) return false;
    const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const tab = placards.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    const near = tab ? [tab.ob] : [...new Set(ways.map(({ ob, s }) => [ob, offLine(s, x, y)]).filter((q) => q[1] < 9).map((q) => q[0]))].sort((a, b) => numberOf(a) - numberOf(b));   // (not as drawn: the picked one's drawn last)
    if (!near.length) return false;
    if (look) return true;
    const more = e.shiftKey || e.ctrlKey || e.metaKey, at = more ? -1 : near.findIndex(isLit);
    const ob = more ? near.find((o) => !isLit(o)) || near[0] : near[(at + 1) % near.length];
    if (!more && at >= 0 && at === near.length - 1) light(null); else light(ob, more);   // (past the last of them: none)
    return true;
  }
  // how far a point is from a line on the screen, in px
  function offLine(s, x, y) {
    let best = Infinity;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i]; if (!a[2] || !b[2]) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(a[0] + dx * f - x, a[1] + dy * f - y));
    }
    return best;
  }

  // ---------- the briefing panel (B) ----------
  let listed = '';   // the recording or plan it was last opened, or left closed, for
  // (a replay's stays shut till it's asked for: the picked unit's card is there. So does a phone's, for want of room)
  const briefKey = () => (stepNow() ? 'briefOpen' : 'briefReplay');
  const briefOpen = () => app.store.get(briefKey(), !!stepNow() && !(innerWidth <= 720 || innerHeight <= 460));
  const anyListed = () => objectives.concat(goals).some((o) => show.hidden || (!o.hidden && !enemyOf(o)));
  const show = { objectives: true, bases: !window.EMBED, routes: false, hidden: false };
  // The time and weather in words. weather is how bad it is, as the mission's editor has it: in its words
  function skyBits(e) {
    const bits = [];
    if (typeof e.time === 'number') { const at = Math.round(e.time * 60) % 1440; bits.push(String(Math.floor(at / 60)).padStart(2, '0') + ':' + String(at % 60).padStart(2, '0') + ' LOCAL'); }
    if (e.weather >= 0.005) bits.push(Sky.level(e.weather).toUpperCase() + ' ' + Math.round(e.weather * 100) + '%');
    else if (typeof e.weather === 'number') bits.push('CLEAR WEATHER');
    if (e.cloud) bits.push('CLOUD ' + app.fmtAlt(e.cloud).toUpperCase());
    if (e.wind) bits.push('WIND ' + String(Math.round(e.windFrom || 0)).padStart(3, '0') + '° ' + (app.state.imperial ? Math.round(e.wind * 1.94384) + ' KT' : Math.round(e.wind) + ' M/S'));
    else bits.push('NO WIND');
    return bits;
  }
  // What of it is new at a plan's step, for the caption ('' if nothing is)
  function skyTurn() {
    const s = stepNow();
    if (!s || !s.sky) return '';
    const was = skyBits(s.skyWas || (mission && mission.env) || {});
    return skyBits(s.sky).filter((b) => !was.includes(b)).join(' · ');
  }
  // where a route goes, by the names of its ends, less what's the same in all of them
  function ends(o) {
    if (!o.way || o.way.pts.length <= NAMED) return '';
    const n = o.way.names, last = (s) => s.replace(/^.*?\d+(\s*\/\s*\d+)?[\s|:·.-]*/, '') || s;
    return n[0] === n[n.length - 1] ? '' : ' · ' + last(n[0]) + ' → ' + last(n[n.length - 1]);
  }
  // The objectives by whose they are: your side's first (else BDF's, PALA's), then what's for both
  function bySide(list, first) {
    const order = [first, 'Boscali', 'Primeva'].filter(Boolean), at = (f) => { const i = order.indexOf(f); return i >= 0 ? i : f ? 8 : 9; }, by = new Map();
    for (const o of list) { const f = o.faction || ''; if (!by.has(f)) by.set(f, []); by.get(f).push(o); }
    return [...by].sort((a, b) => at(a[0]) - at(b[0])).map(([faction, items]) => ({ faction, items }));
  }
  const sideTitle = (f) => (f === 'Boscali' ? 'BDF · BOSCALI' : f === 'Primeva' ? 'PALA · PRIMEVA' : f ? f.toUpperCase() : 'BOTH SIDES');
  function renderBrief() {
    const el = $('brief');
    if (!mission) { el.innerHTML = ''; return; }
    const st0 = stepNow(), bits = skyBits((st0 && st0.sky) || mission.env || {});
    // (in a mission's phases: this step's are bright, those to come and those behind it dimmed)
    const RANK = { '': 0, now: 0, later: 1, done: 2 };
    const ours = (o) => !secret(o), list = goals.filter(ours).concat(objectives.filter(ours).sort((a, b) => numberOf(a) - numberOf(b)));
    const row = (o) => (goals.includes(o) ?
      '<li class="goal" title="An overall goal, with no one place on the map"><i style="background:' + factionColour(o.faction) + '">★</i><b>' + esc(o.name.toUpperCase()) + '</b><span class="st">' + (o.score ? 'TO ' + o.score + ' POINTS' : '') + '</span>' + (o.hidden ? '<small>HIDDEN</small>' : '') + '</li>' :
      '<li' + (RANK[whenOf(o)] ? ' class="off"' : '') + ' data-i="' + objectives.indexOf(o) + '" role="button" title="Click to pick it out on the map, again to let it go. Shift-click picks more than one"><i style="background:' + factionColour(o.faction) + '">' + numberOf(o) + '</i><b>' + esc(say(o)) + '</b><span class="st" data-st="' + objectives.indexOf(o) + '"></span>' +
        [(o.hidden ? ' · HIDDEN' : '') + ends(o)].filter(Boolean).map((t) => '<small>' + esc(t.slice(3)) + '</small>').join('') + (o.from ? '<small>FROM ' + esc(o.from.name.toUpperCase()) + ', ANY DISTANCE<br>' + o.from.to.map((b) => esc(b.name.toUpperCase()) + ' · ' + b.brg).join('<br>') + '</small>' : o.points ? '<small>' + o.points.map((n) => esc(n.toUpperCase())).join('<br>') + '</small>' : '') + '</li>');
    const theirs = show.hidden || free() ? 0 : objectives.filter((o) => !o.hidden && enemyOf(o)).length;
    const mark = briefFor && Emblems.html(Emblems.ofSide(FACTION_SIDE[briefFor]));
    el.innerHTML =
      '<h2>' + (free() ? 'MISSION' : 'MISSION // ' + esc(mission.name.toUpperCase())) + '</h2>' +
      (briefFor ? '<div class="for">' + (mark || '') + '<span>' + esc(Emblems.name(Emblems.ofSide(FACTION_SIDE[briefFor])) || briefFor.toUpperCase()) + ' · YOUR BRIEFING</span></div>' : '') +
      (free() ? '' : '<div class="cond"' + (st0 && st0.sky ? ' title="As this step has them: the mission changes them as it goes"' : '') + '>' + bits.join(' · ') + '</div>') +
      bySide(list, briefFor).map(({ faction, items }, n, all) => '<h3' + (all.length > 1 ? ' class="side" style="color:' + factionColour(faction) + '"' : '') + '>' + (all.length > 1 ? esc(sideTitle(faction)) : 'OBJECTIVES') + '</h3><ol class="obj">' + items.map(row).join('') + '</ol>').join('') +
      (list.length ? '' : '<h3>OBJECTIVES</h3><ol class="obj"><li class="none">NONE THAT SHOW ON THE MAP</li></ol>') +
      (theirs ? '<p class="src">+ ' + theirs + ' OF THE ENEMY\'S, NOT IN YOUR BRIEFING: TICK ' + 'HIDDEN AND THE ENEMY\'S TO SEE THEM.</p>' : '') +
      (free() ? '' : (mission.description ? '<h3>THE BRIEFING</h3><p class="desc">' + esc(mission.description) + '</p>' : '') +
      (stepNow() && list.some((o) => !goals.includes(o)) ? '<div class="keep"></div>' : '') +
      '<div class="show">' + [['objectives', 'OBJECTIVES'], ['bases', 'CAPTURE RINGS'], ['routes', 'UNIT ROUTES'], ['hidden', briefFor ? 'HIDDEN AND THE ENEMY\'S' : 'HIDDEN ONES']]
        .map(([k, t]) => '<label><input type="checkbox" data-k="' + k + '"' + ((k === 'hidden' ? show[k] : at(k, show[k])) ? ' checked' : '') + '> ' + t + '</label>').join('') + '</div>' +
      (stepNow() ? '<p class="src">IN A PLAN, THESE ARE SET FROM THE STEP ON SCREEN ON.</p>' : '') +
      (mission.messages.length ? '<details><summary>MESSAGES THE MISSION CAN SHOW (' + mission.messages.length + ')</summary><ul>' + mission.messages.slice(0, 80).map((m) => '<li>' + esc(m) + '</li>').join('') + '</ul></details>' : '') +
      '<p class="src">' + (mission.custom ? 'From the mission\'s own file, as it is now.' : 'From the mission as your game ships it.') + ' Whether an objective was met isn’t in the recording; losses are counted from it.</p>');
    for (const li of el.querySelectorAll('ol.obj li[data-i]')) li.onclick = (e) => { const ob = objectives[+li.dataset.i], more = e.shiftKey || e.ctrlKey || e.metaKey; if (free()) app.select(null); light(ob, more); if (!more && isLit(ob)) goTo(ob); };
    markLit();
    for (const c of el.querySelectorAll('.show input')) c.onchange = () => { if (c.dataset.k !== 'hidden' && stepNow()) { Plan.setFlag(c.dataset.k, c.checked); return; } show[c.dataset.k] = c.checked; app.store.set('missionShow', show); if (c.dataset.k === 'hidden') renderBrief(); };
    updateBrief(true);
    const now = el.querySelector('li.off') && el.querySelector('ol.obj li[data-i]:not(.off)');   // (a long list: this step's in sight)
    if (now && !el.hidden) { const a = now.getBoundingClientRect(), b = el.getBoundingClientRect(); if (a.bottom > b.bottom || a.top < b.top) el.scrollTop += a.top - b.top - 60; }
  }
  function updateBrief(force) {
    if ($('brief').hidden && !force) return;
    for (const s of $('brief').querySelectorAll('.st')) {
      const ob = objectives[+s.dataset.st], v = ob ? standing(ob, app.state.t) : '';
      if (s.textContent !== v) s.textContent = v;
    }
  }
  function goTo(ob) {
    const here = ob.spots.filter((s) => underWay(s));
    const pts = (here.length ? here : ob.spots).map((s) => (s.o && ACMI.stateAt(s.o, app.state.t)) || s).filter((p) => p && typeof p.lon === 'number');
    if (!pts.length) return;
    if (ob.from) pts.push(ob.from);
    const s = stepNow();   // (and what it brings up with it)
    if (s && brought(s)) for (const L of lines) if (seen(L)) for (const p of L.kind === 'zone' ? outline(L) : L.pts) pts.push({ lon: p[0], lat: p[1] });
    if (free()) { Plan.frame(pts.map((p) => [[p.lon, p.lat]])); return; }   // (tilted or not, clear of the lists)
    if (pts.length === 1) { app.map.easeTo({ center: [pts[0].lon, pts[0].lat], zoom: Math.max(app.map.getZoom(), 12), duration: 700 }); return; }
    const lo = [Math.min(...pts.map((p) => p.lon)), Math.min(...pts.map((p) => p.lat))], hi = [Math.max(...pts.map((p) => p.lon)), Math.max(...pts.map((p) => p.lat))];
    app.map.fitBounds([lo, hi], { padding: 140, duration: 700, maxZoom: 13, bearing: app.map.getBearing(), pitch: app.map.getPitch() });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function toggleBrief() {
    if (!mission) { app.say(Plan.active() ? 'THIS PLAN HAS NO MISSION BRIEFING: IT\'S ON A BLANK MAP, OR ITS MISSION ISN\'T ON THIS COMPUTER' : 'NO MISSION FOUND FOR THIS RECORDING'); return; }
    $('brief').hidden = !$('brief').hidden;
    app.store.set(briefKey(), !$('brief').hidden);
    if (!$('brief').hidden) renderBrief();
    mark();
  }

  // ---------- tools ----------
  let tool = null;                 // 'select' | 'measure' | 'pen' | 'axis' | null
  let box = null, boxed = false;   // the select box being dragged: { x0, y0, x1, y1 } on the canvas; boxed: it just ended, so the click that follows isn't a pick
  const opts = { rings: false, radar: false };
  // a measure's ends are each a unit (and follow it) or a spot on the ground
  let measure = null;              // { a: { o } | { p: [lon, lat] }, b: the same | null }
  let hover = null;                // the unit under the pointer, if any
  // an arrow's colour: the tools' amber, or either side's; new arrows take the one picked,
  // and picking one recolours the arrow whose point was last clicked or dragged
  const AXIS_COLOURS = [['ink', 'Planning amber'], ['violet', 'BDF\'s colour'], ['orange', 'PALA\'s colour']];
  const DRAWS = ['pen', 'axis', 'zone'];
  let axisColour = 'ink', touched = null, armed = 0, nodePick = -1;   // touched: the line or arrow last picked (its point clicked or dragged), nodePick: which of its points; armed: when clear was first pressed
  let lines = [];                  // [{ pts: [[lon, lat], ...], kind: 'axis' for an arrow, 'zone' for an area (its corners; name: what it's called) }]
  let zoneDrag = null;             // a zone being dragged out: { x0, y0, x1, y1 } on the canvas (a circle: from its middle)
  let zoneShape = 'box';           // what the zone tool draws: 'box', or 'circle' ({ shape: 'circle', pts: [middle, a point on the rim] })
  // a zone's outline: its corners, or round a circle
  function outline(L) {
    if (L.shape !== 'circle') return L.pts;
    const [c, e] = L.pts;
    return ringPts(c[0], c[1], metres(c, e), 72).slice(0, -1);
  }
  let drawing = null;              // the line being drawn: { pts }
  let edit = null;                 // a node being dragged: { line, i, insert }
  let pointer = null;              // [lon, lat] under the mouse
  const RINGS_KM = [5, 10, 20, 40];

  // ---------- a plan's steps (plan.js) ----------
  // A line or arrow drawn at a step shows from it on (L.from), and up to its last step
  // (L.until) if it has one; radar ranges and the mission's marks are set step by step
  const stepNow = () => (window.Plan && Plan.active() ? Plan.steps() : null);
  function seen(L) {
    if (window.Plan && Plan.hides(L)) return false;   // (kept from the side it's presented to)
    const s = stepNow();
    if (!s) return true;
    const about = brought(s);
    return about ? [...about].some((i) => during(L, i, s.ids)) : during(L, s.cur, s.ids);
  }
  function during(L, i, ids) {
    const f = L.from ? Math.max(0, ids.indexOf(L.from)) : 0, u = L.until ? ids.indexOf(L.until) : -1;
    return i >= f && (u < 0 || i <= u);
  }
  // Looking round after the briefing, the last step's drawings are up, till an objective's picked:
  // then those of the steps it belongs to instead (stepsAbout in plan.js), if they have any
  let bring = { key: '', steps: null };
  function brought(s) {
    if (!free() || !lit.size) { bring.key = ''; return null; }
    const key = [...lit].join('\n'); if (key === bring.key) return bring.steps;
    const on = new Set(objectives.filter(isLit).flatMap((o) => [...s.about(o.ids)]));
    const any = lines.some((L) => !Plan.hides(L) && [...on].some((i) => during(L, i, s.ids)));
    bring = { key, steps: any ? on : null };
    return bring.steps;
  }
  function stamp(L) { const s = stepNow(); if (s && s.cur > 0) L.from = s.ids[s.cur]; return L; }
  // a setting, as the step on screen has it (outside a plan, or not set at any step: d)
  function at(k, d) { const s = stepNow(), v = s && s.flag(k); return v == null ? d : v; }
  let stepWas = '';
  function stepChanged() { numbers = null; const s = stepNow(), id = s ? s.ids[s.cur] : ''; if (id !== stepWas) { stepWas = id; if (s && s.lit && s.lit.length) lit.clear(); }   // (what's picked by hand gives way to a step's own highlight)
    if (!$('brief').hidden) renderBrief(); mark(); }

  // A colour chosen: what's picked takes it; and with a tool in use, so does what's drawn next
  function recolour(c) {
    const l = picked();
    if (l.length) { for (const L of l) { if (c === 'ink') delete L.color; else L.color = c; } save(); }
    if (tool || !l.length) { axisColour = c; app.store.set('tool.axisColour', c); }
    mark();
  }
  function rename(L = picked()[0]) {
    if (!L) return;
    const mine = lines, what = L.kind === 'axis' ? 'arrow' : L.kind === 'zone' ? 'zone' : 'line';
    Ask.text('Name this ' + what + ' (leave it empty for none)', L.name || '', { max: 40 }).then((v) => {
      if (window.Sign) Sign.heard(v);
      if (v === null || lines !== mine || !lines.includes(L)) return;   // (called off, or something else was opened meanwhile)
      if (v.trim()) L.name = v.trim().slice(0, 40); else delete L.name;
      touched = L; save(); mark();
    });
  }

  function pick(v) {
    if (v === 'brief') return toggleBrief();
    if (v === 'del') { delPicked(); return; }
    if (v === 'clear') {
      const kept = lines.filter((L) => window.Plan && Plan.hides(L));   // (the other side's, off the map just now: not what's meant)
      const n = lines.length - kept.length + (measure ? 1 : 0);
      if (!n) { app.say('NOTHING DRAWN TO CLEAR'); return; }
      // twice to clear: the first press only asks, for a few seconds
      if (Date.now() - armed > 3500) { armed = Date.now(); app.say('PRESS CLEAR (X) AGAIN TO REMOVE ALL ' + n + ' DRAWING' + (n === 1 ? '' : 'S')); mark(); setTimeout(mark, 3600); askClear(n); return; }
      armed = 0; $('railtip').hidden = true; $('railtip').classList.remove('ask'); lines = kept; drawing = null; measure = null; touched = null; save(); app.say('DRAWINGS CLEARED · CTRL+Z BRINGS THEM BACK'); mark(); return;
    }
    if (v === 'radar' && stepNow()) { Plan.setFlag('radar', !at('radar', opts.radar)); mark(); return; }   // in a plan, from this step on
    if (v === 'rings' && !opts.rings && !unitSig()) app.say('RANGE RINGS ON: PICK A UNIT TO SEE THEM');
    if (v === 'rings' || v === 'radar') { opts[v] = !opts[v]; app.store.set('tool.' + v, opts[v]); mark(); return; }
    if (tool === v) { stop(); return; }
    stop(); tool = v;
    // another kind of drawing's tool lets go of the one picked, or a colour chosen for the next would go to that
    if (touched && ['pen', 'axis', 'zone'].includes(v) && (touched.kind || 'pen') !== v) setPicks([]);
    mark();
  }
  // the second press it wants, said where the first one was
  function askClear(n) {
    const tip = $('railtip'), r = $('toolrail').querySelector('[data-v=clear]').getBoundingClientRect(), s = document.createElement('b');
    s.textContent = 'PRESS AGAIN TO CLEAR ' + (n === 1 ? 'THE DRAWING' : 'ALL ' + n + ' DRAWINGS');
    tip.replaceChildren(s); tip.classList.add('ask'); tip.hidden = false;
    tip.style.left = r.right + 12 + 'px'; tip.style.top = r.top + r.height / 2 - tip.offsetHeight / 2 + 'px';
    setTimeout(() => { if (Date.now() - armed >= 3500) { tip.hidden = true; tip.classList.remove('ask'); } }, 3600);
  }
  // A drawing done: its tool is put away, so the next click doesn't start another, and it's
  // left picked, with its colours and the rest beside it
  function finish(L) {
    drawing = null; tool = null; edit = null;
    lines.push(L); take(L); save(); mark();
  }
  function finishPen() {
    if (drawing && drawing.pts.length > 1) { if (axisColour !== 'ink') drawing.color = axisColour; finish(stamp(drawing)); } else { drawing = null; mark(); }
  }
  function take(L, i = -1) { if (Plan.active()) app.select(null); setPicks([L]); nodePick = i; mark(); }   // (over a replay, the unit you're following stays)
  function stop() {
    if (drawing && drawing.pts.length > 1) { lines.push(stamp(drawing)); save(); }
    drawing = null; tool = null; edit = null;
    if (measure && !measure.b) measure = null;
    mark();
  }
  // ---------- what's picked ----------
  // One drawing (touched), or several, boxed with Shift, alone or along with units (picks).
  // Those last as long as the units picked with them do: picking anything else lets go
  let picks = [], pickSig = '';
  function unitSig() {   // the units picked just now, as a string
    const s = app.state;
    return (s.selected ? [s.selected] : s.group || []).map((k) => { const o = k.lives ? k.lives[0] : k; return o.planTok ? o.planTok.id : o.id; }).sort().join('|');
  }
  function many() { return picks.includes(touched) ? picks.filter((L) => lines.includes(L) && seen(L)) : []; }
  function picked() {
    const m = many();
    if (m.length) return unitSig() === pickSig ? m : [];
    return touched && lines.includes(touched) && seen(touched) && !unitSig() ? [touched] : [];
  }
  function setPicks(list) { picks = list; touched = list[list.length - 1] || null; nodePick = -1; pickSig = unitSig(); mark(); }
  function dropPicked() { const l = picked(); if (l.length) { lines = lines.filter((L) => !l.includes(L)); picks = []; touched = null; save(); mark(); } return l.length; }
  const nameOf = (L) => (L.kind === 'axis' ? 'ARROW' : L.kind === 'zone' ? 'ZONE' : 'LINE') + (L.name ? ' · ' + L.name.toUpperCase() : '');
  // A click on a drawing picks it. Without the select tool a zone is picked by its edge
  // only: its inside is most of the map to someone zoomed in on it
  function pickAt(e, edges) {
    const r = app.map.getCanvas().getBoundingClientRect(), L = drawingAt(e.clientX - r.left, e.clientY - r.top, edges);
    if (!L) { if (touched) setPicks([]); return false; }
    app.select(null); setPicks([L]);
    app.say(nameOf(L) + ' PICKED · DELETE REMOVES IT · CLICK ELSEWHERE TO LET GO');
    return true;
  }
  function over(e) { const r = app.map.getCanvas().getBoundingClientRect(); return !!rec && !!drawingAt(e.clientX - r.left, e.clientY - r.top, true); }
  // The drawings a box on the screen takes: an arrow or a line it touches anywhere, a zone
  // only when all of it is inside (a box round units in a zone isn't meant for the zone)
  function drawingsIn(x0, y0, x1, y1) {
    const inBox = (p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
    const cuts = (a, b) => {   // does the stretch a to b pass through the box?
      let lo = 0, hi = 1;
      for (const [d, from, to] of [[b[0] - a[0], x0 - a[0], x1 - a[0]], [b[1] - a[1], y0 - a[1], y1 - a[1]]]) {
        if (!d) { if (from > 0 || to < 0) return false; continue; }
        const p = from / d, q = to / d;
        lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
      }
      return lo <= hi;
    };
    return lines.filter((L) => {
      if (!seen(L)) return false;
      if (L.kind === 'zone') return outline(L).map((p) => screenOf(p[0], p[1])).every((p) => p[2] && inBox(p));
      const sh = L.kind === 'axis' ? axisShape(L.pts, L.w) : null, z = sh ? axisZ(L) : 0;
      if (L.kind === 'axis' && !sh) return false;
      const q = sh ? sh.pts.map((p) => app.P()(p[0], p[1], z)) : curve(L.pts).map((p) => screenOf(p[0], p[1]));
      if (!q.every((p) => p[2])) return false;
      if (sh) q.push(q[0]);
      if (q.some((p, i) => i && cuts(q[i - 1], p))) return true;
      if (!sh) return false;
      let o = false; const x = (x0 + x1) / 2, y = (y0 + y1) / 2;   // or a box drawn wholly within a broad arrow
      for (let i = 1; i < q.length; i++) if ((q[i][1] > y) !== (q[i - 1][1] > y) && x < (q[i - 1][0] - q[i][0]) * (y - q[i][1]) / (q[i - 1][1] - q[i][1]) + q[i][0]) o = !o;
      return o;
    });
  }
  // Delete the picked line or arrow; with none picked, the measure
  function delPicked() {
    if (dropPicked()) { app.say(''); return true; }
    if (touched && lines.includes(touched)) { lines.splice(lines.indexOf(touched), 1); touched = null; save(); app.say(''); mark(); return true; }
    if (measure) { measure = null; mark(); return true; }
    app.say('PICK A LINE, ARROW OR ZONE FIRST: CLICK IT (A ZONE BY ITS EDGE)');
    return false;
  }
  function active() { return !!tool; }
  // the one drawing picked, while no drawing tool is out: it can be moved and reshaped as it is
  function lone() { const l = (!tool || tool === 'select') && !Plan.presenting() ? picked() : []; return l.length === 1 ? l[0] : null; }
  const handy = (L) => (DRAWS.includes(tool) ? (L.kind || 'pen') === tool : lone() === L);   // are its points out?
  // what a press here would take hold of, of the drawing picked: a point of it, or all of it
  function grip(e) {
    const L = lone(); if (!L) return null;
    const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = nearNode(x, y);
    return hit || (!app.unitAt(e) && drawingAt(x, y, true) === L ? { line: L, all: true } : null);
  }
  // What the pointer should look like over the map (null: the map's own grab hand)
  function cursor(e, near) {
    hover = near || null;
    if ((!tool || tool === 'select') && touched) { const g = grip(e); if (g) return 'move'; }
    if (!tool) return near ? 'pointer' : null;
    if (tool === 'measure' || tool === 'select') return near || (tool === 'select' && over(e)) ? 'pointer' : 'crosshair';
    const r = app.map.getCanvas().getBoundingClientRect();
    if (!drawing && nearNode(e.clientX - r.left, e.clientY - r.top)) return 'move';
    return 'crosshair';
  }
  function hint() {
    const h = $('toolhint');
    const say = {
      select: 'SELECT · DRAG A BOX ROUND UNITS TO MAKE A GROUP · SHIFT-DRAG ADDS, ARROWS AND OTHER DRAWINGS TOO · SHIFT-CLICK ADDS OR TAKES AWAY A UNIT · CLICK ONE TO PICK IT ALONE, OR AN ARROW, LINE OR ZONE (THEN DELETE REMOVES IT)',
      measure: measure && !measure.b ? 'MEASURE · NOW THE OTHER END: A POINT OR A UNIT' :
        'MEASURE · CLICK A POINT OR A UNIT, THEN ANOTHER · A UNIT\'S END MOVES WITH IT',
      axis: drawing ? 'ARROW · NOW CLICK WHERE IT POINTS TO' : 'ARROW · CLICK WHERE IT STARTS, THEN WHERE IT POINTS',
      zone: zoneShape === 'circle' ? 'ZONE · DRAG OUT FROM THE MIDDLE OF THE AREA' : 'ZONE · DRAG FROM ONE CORNER OF THE AREA TO THE OTHER',
      pen: drawing ? 'LINE · CLICK TO ADD POINTS · DOUBLE-CLICK TO FINISH' : 'LINE · CLICK WHERE IT STARTS',
    }[lone() ? '' : tool] || (lone() ? lone().shape === 'circle' ? 'DRAG ITS EDGE TO MOVE IT, THE POINT ON IT TO RESIZE IT' : (lone().kind === 'zone' ? 'DRAG ITS EDGE TO MOVE IT, A CORNER TO RESHAPE IT' : 'DRAG IT TO MOVE IT, A DOT TO RESHAPE IT, A RING TO BEND IT') + ' · DOUBLE-CLICK A ' + (lone().kind === 'zone' ? 'CORNER' : 'DOT') + ' TO REMOVE IT' : '');
    if (h.dataset.said !== (say || '')) {   // (the button stays as it is while it's being pressed)
      h.dataset.said = h.textContent = say || '';
      const b = document.createElement('button'); b.textContent = 'DONE'; b.title = 'Done with it (Esc)';
      b.onclick = () => { if (tool === 'pen' && drawing) finishPen(); else if (lone()) setPicks([]); else stop(); }; h.append(b);
    }
    h.hidden = !say;
  }
  function key(e) {
    const k = e.key;
    if (k === 'Escape' && !drawing && many().length && picked().length && unitSig()) { setPicks([]); if (Plan.active()) app.select(null); app.say(''); return true; }   // units and drawings picked together go together
    if (k === 'Escape' && tool === 'select' && touched && !app.state.selected) { touched = null; app.say(''); mark(); return true; }   // the drawing picked goes first, then the tool
    if (k === 'Escape' && tool) { stop(); return true; }
    if (k === 'Escape' && measure) { measure = null; return true; }
    if (k === 'Escape' && touched && !app.state.selected) { touched = null; mark(); return true; }   // then lets go of the picked drawing
    if (tool === 'pen' && drawing && (k === 'Enter')) { finishPen(); return true; }
    if (tool === 'pen' && drawing && k === 'Backspace') { drawing.pts.pop(); if (!drawing.pts.length) drawing = null; hint(); e.preventDefault(); return true; }
    if (tool === 'pen' && drawing && (e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { drawing.pts.pop(); if (!drawing.pts.length) drawing = null; hint(); e.preventDefault(); return true; }   // (undo, in a line being drawn: its last point)
    // Delete: the picked line or arrow, while drawing (else a planned unit, or nothing, comes first)
    if (k === 'Delete' && many().length && picked().length && !Plan.active()) { delPicked(); e.preventDefault(); return true; }   // (in a plan, the planner removes its units with them)
    if (k === 'Delete' && touched && lines.includes(touched) && (tool === 'pen' || tool === 'axis' || tool === 'zone' || !(app.state.selected || (app.state.group || []).some((o) => o.planTok)))) { delPicked(); e.preventDefault(); return true; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k.toLowerCase() === 'z' && rec && !Plan.active()) {   // on a recording, the last change to its drawings (a plan has its own undo)
      if (past.length) { app.store.set(storeKey(), past.pop()); lines = load(); picks = []; touched = null; app.say('UNDONE'); mark(); } else app.say('NOTHING TO UNDO');
      e.preventDefault(); return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const m = { z: 'select', s: 'measure', p: 'pen', a: 'axis', y: 'zone', i: 'rings', e: 'radar', b: 'brief', x: 'clear' }[k.toLowerCase()];
    if (m) { pick(m); return true; }
    return false;
  }

  // The mouse. A tool in use takes clicks and drags before the map does.
  function ground(e) {
    const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const ll = app.unproject(x, y);
    return ll ? [ll.lng, ll.lat] : null;
  }
  function screenOf(lon, lat) { return app.P()(lon, lat, app.groundZ(lon, lat)); }
  function nearNode(x, y) {
    let best = null, bd = 9;
    for (const L of lines) {
      if (!seen(L)) continue;
      if (!handy(L)) continue;
      L.pts.forEach((p, i) => { const s = nodeScreen(L, p); const d = Math.hypot(s[0] - x, s[1] - y); if (s[2] && d < bd) { bd = d; best = { line: L, i }; } });
      const z = L.kind === 'zone', n = L.shape === 'circle' ? 0 : z ? L.pts.length : L.pts.length - 1;
      for (let i = 0; i < n; i++) {   // the middles of its stretches, to bend them (a zone's, to add a corner)
        const m = z ? side(L, i) : mid(L, i), s = nodeScreen(L, m), d = Math.hypot(s[0] - x, s[1] - y);
        if (s[2] && d < bd) { bd = d; best = { line: L, i: i + 1, insert: m }; }
      }
    }
    return best;
  }
  // The drawing under a point on the screen, top first: an arrow's shape, near a line, or
  // a zone's inside or edge
  function drawingAt(x, y, edges) {   // edges: a zone by its edge only
    const inPoly = (q) => { let o = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) o = !o; return o; };
    const near = (q, closed) => {
      let best = Infinity;
      for (let i = 0; i + 1 < q.length + (closed ? 1 : 0); i++) {
        const a = q[i], b = q[(i + 1) % q.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
      }
      return best;
    };
    let zone = null;
    for (let k = lines.length - 1; k >= 0; k--) {
      const L = lines[k];
      if (!seen(L)) continue;
      if (L.kind === 'axis') {
        const sh = axisShape(L.pts, L.w), z = axisZ(L);
        if (!sh) continue;
        const q = sh.pts.map((p) => app.P()(p[0], p[1], z));
        if (q.every((p) => p[2]) && (inPoly(q) || near(q, true) < 9)) return L;
      } else if (L.kind === 'zone') {
        const tab = tabs.get(L);
        if (tab && x > tab[0] && x < tab[2] && y > tab[1] && y < tab[3]) return L;   // (by its name)
        const q = outline(L).map((p) => screenOf(p[0], p[1]));
        if (!zone && q.every((p) => p[2]) && ((!edges && inPoly(q)) || near(q, true) < 7)) zone = L;   // (under any arrow or line in it)
      } else {
        const q = curve(L.pts).map((p) => screenOf(p[0], p[1]));
        if (q.every((p) => p[2]) && near(q, false) < 9) return L;
      }
    }
    return zone;
  }
  // where a shape on the screen crosses the row y: [left, right], or null
  function spanAt(ss, y) {
    const xs = [];
    for (let i = 0; i < ss.length; i++) {
      const a = ss[i], b = ss[(i + 1) % ss.length];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
  }
  // the middle of a zone's side i (from corner i to the next, round to the first)
  function side(L, i) { const a = L.pts[i], b = L.pts[(i + 1) % L.pts.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  // the zone the spot is in, last drawn first
  function zoneAt(p) {
    for (let k = lines.length - 1; k >= 0; k--) {
      const L = lines[k];
      if (L.kind !== 'zone' || !seen(L)) continue;
      let inside = false;
      const o = outline(L);
      for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
        const a = o[i], b = o[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) return L;
    }
    return null;
  }
  function listen() {
    const c = app.map.getCanvasContainer();
    c.addEventListener('mousedown', (e) => {
      boxed = false;
      if (e.button === 0 && rec && !e.shiftKey && !drawing && (!tool || tool === 'select')) { const g = grip(e); if (g) { hold(g, e); return; } }
      // a zone: off its corners, a drag draws a new one
      if (tool === 'zone' && e.button === 0 && rec) {
        const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (!nearNode(x, y)) { zoneDrag = { x0: x, y0: y, x1: x, y1: y }; e.preventDefault(); e.stopPropagation(); return; }
      }
      if (tool === 'select' && e.button === 0 && rec) {
        if (!e.shiftKey) { const u = app.unitAt(e); if (u && u.planTok) return; }   // a plan's token: it's dragged instead (plan.js)
        if (window.Plan && Plan.grabs(e)) return;   // a unit's turning knob, or a route's ring: the planner's
        const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        box = { x0: x, y0: y, x1: x, y1: y };
        e.preventDefault();
        return;
      }
      // in a plan, Shift + drag boxes without the tool as well
      if (!tool && e.shiftKey && e.button === 0 && rec && Plan.active() && !Plan.presenting()) {
        const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        box = { x0: x, y0: y, x1: x, y1: y };
        e.preventDefault(); e.stopPropagation();   // (the map would zoom to it)
        return;
      }
      if ((tool !== 'pen' && tool !== 'axis' && tool !== 'zone') || e.button !== 0 || drawing) return;
      const r = app.map.getCanvas().getBoundingClientRect(), hit = nearNode(e.clientX - r.left, e.clientY - r.top);
      if (!hit) return;
      hold(hit, e);
    }, true);
    // a drag of a drawing's point, or of all of it
    function hold(hit, e) {
      const L = hit.line, z = L.kind === 'axis' ? axisZ(L) : null, r = app.map.getCanvas().getBoundingClientRect();   // an arrow holds its height while it's dragged
      if (hit.insert) { L.pts.splice(hit.i, 0, hit.insert.slice()); widths(L, hit.i, 0, true); }
      take(L, hit.all ? -1 : hit.i);
      edit = { line: L, i: hit.i, moved: false, added: !!hit.insert, z, x: e.clientX, y: e.clientY };
      if (hit.all) { edit.base = L.pts.map((p) => p.slice()); edit.from = z !== null ? atHeight(e.clientX - r.left, e.clientY - r.top, z) : ground(e); }
      e.preventDefault(); e.stopPropagation();
    }
    addEventListener('mousemove', (e) => {
      if (!rec) return;
      if (zoneDrag) { const r = app.map.getCanvas().getBoundingClientRect(); zoneDrag.x1 = e.clientX - r.left; zoneDrag.y1 = e.clientY - r.top; }
      if (box) {
        const r = app.map.getCanvas().getBoundingClientRect();
        box.x1 = e.clientX - r.left; box.y1 = e.clientY - r.top;
        showBox(r);
      }
      pointer = ground(e);
      if (edit && (edit.moved || Math.hypot(e.clientX - edit.x, e.clientY - edit.y) > 3)) {   // (a shaky click isn't a drag)
        const r = app.map.getCanvas().getBoundingClientRect();
        const to = edit.z !== null ? atHeight(e.clientX - r.left, e.clientY - r.top, edit.z) : pointer;
        if (to) {
          const L = edit.line, b = edit.from;
          if (edit.base) { if (b) { L.pts = edit.base.map((p) => [p[0] + to[0] - b[0], p[1] + to[1] - b[1]]); edit.moved = true; } return; }
          if (L.shape === 'circle' && edit.i === 0) { const c = L.pts[0]; L.pts[1] = [L.pts[1][0] + to[0] - c[0], L.pts[1][1] + to[1] - c[1]]; }
          L.pts[edit.i] = to; edit.moved = true;
        }
      }
    });
    addEventListener('mouseup', (e) => {
      if (!box) return;
      const b = box; box = null; showBox();
      if (Math.abs(b.x1 - b.x0) < 5 && Math.abs(b.y1 - b.y0) < 5) return;   // a click, not a box: left to click()
      boxed = true;
      const at = [Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.max(b.x0, b.x1), Math.max(b.y0, b.y1)];
      const had = e.shiftKey ? picked() : [];   // Shift adds, and takes drawings as well as units
      app.selectBox(...at, e.shiftKey);
      setPicks(e.shiftKey ? [...new Set(had.concat(drawingsIn(...at)))] : []);
      if (picks.length) {
        const s = app.state, n = s.selected ? 1 : (s.group || []).length, d = picks.length;
        app.say((n ? n + (n > 1 ? ' UNITS' : ' UNIT') + ' AND ' : '') + d + (d > 1 ? ' DRAWINGS' : ' DRAWING') + ' PICKED · DELETE REMOVES ' + (n && !Plan.active() ? 'THE DRAWINGS' : n + d > 1 ? 'THEM' : 'IT') + ' · CLICK ELSEWHERE TO LET GO');
      }
    });
    // the box as dragged, its corners on the ground: square to the screen, as it was drawn
    addEventListener('mouseup', () => {
      if (!zoneDrag) return;
      const b = zoneDrag; zoneDrag = null; boxed = true;   // the click that follows isn't a pick
      const circle = zoneShape === 'circle';
      if (circle ? Math.hypot(b.x1 - b.x0, b.y1 - b.y0) < 8 : Math.abs(b.x1 - b.x0) < 8 || Math.abs(b.y1 - b.y0) < 8) { boxed = false; return; }
      const pts = (circle ? [[b.x0, b.y0], [b.x1, b.y1]] : [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]).map(([x, y]) => app.unproject(x, y));
      if (pts.some((p) => !p)) return;
      const Z = stamp({ pts: pts.map((p) => [p.lng, p.lat]), kind: 'zone' });
      if (circle) Z.shape = 'circle';
      if (axisColour !== 'ink') Z.color = axisColour;
      finish(Z);
    });
    addEventListener('mouseup', () => {
      if (!edit) return;
      const ed = edit; edit = null;
      if (ed.moved || ed.added) save();
      if (DRAWS.includes(tool)) { ed.justDragged = ed.moved; lastEdit = ed; } else boxed = true;   // (the click that follows is part of it)
      mark();
    });
    c.addEventListener('dblclick', (e) => {
      if (!DRAWS.includes(tool) && !grip(e)) return;
      e.preventDefault(); e.stopPropagation();
      if (tool === 'zone' || (!tool || tool === 'select') && lone().kind === 'zone') {
        const r = app.map.getCanvas().getBoundingClientRect(), hit = nearNode(e.clientX - r.left, e.clientY - r.top);
        if (hit && !hit.insert && hit.line.shape !== 'circle') {   // a corner off; under three, the zone goes
          hit.line.pts.splice(hit.i, 1);
          if (hit.line.pts.length < 3) { lines.splice(lines.indexOf(hit.line), 1); if (touched === hit.line) touched = null; }
          save(); mark(); return;
        }
        const at = ground(e), Z = at && zoneAt(at);
        if (!Z) return;
        rename(Z);
        return;
      }
      if (drawing && tool === 'pen') { finishPen(); return; }
      if (drawing) return;
      const r = app.map.getCanvas().getBoundingClientRect(), hit = nearNode(e.clientX - r.left, e.clientY - r.top);
      if (hit && !hit.insert) {
        hit.line.pts.splice(hit.i, 1); widths(hit.line, hit.i, 1);
        if (nodePick >= hit.line.pts.length) nodePick = -1;
        if (hit.line.pts.length < 2) lines.splice(lines.indexOf(hit.line), 1);
        save(); mark();
      }
    }, true);
  }
  // the box, as a dashed rectangle over the map while it's dragged
  function showBox(r) {
    let el = $('selbox');
    if (!el) { el = document.createElement('div'); el.id = 'selbox'; document.body.appendChild(el); }
    el.hidden = !box;
    if (!box) return;
    el.style.left = r.left + Math.min(box.x0, box.x1) + 'px'; el.style.top = r.top + Math.min(box.y0, box.y1) + 'px';
    el.style.width = Math.abs(box.x1 - box.x0) + 'px'; el.style.height = Math.abs(box.y1 - box.y0) + 'px';
  }
  let lastEdit = null;
  // A click on the map: true when a tool took it
  function click(e, near) {
    if (boxed) { boxed = false; return true; }   // the end of a box, not a pick
    if (e.shiftKey && near && (tool === 'select' || (!tool && Plan.active() && !Plan.presenting()))) {
      const had = picked(); app.toggleGroup(near); setPicks(had);   // (drawings picked with them stay)
      return true;
    }
    if (!tool) return false;
    if (tool === 'select') {
      // a unit first; else a drawing under the click (to delete it, recolour it, or give
      // it a last step), else nothing. Shift picks units only: it never takes a drawing
      if (!near && !e.shiftKey && pickAt(e)) return true;
      if (touched) setPicks([]);
      return false;   // a plain click picks one unit, as without the tool
    }
    const at = ground(e);
    if (tool === 'measure') {
      const end = near ? { o: near } : at ? { p: at } : null;
      if (!end) return true;
      if (!measure || measure.b) measure = { a: end, b: null };
      else if (!(near && measure.a.o === near)) measure.b = end;
      hint();
      return true;
    }
    if (tool === 'axis') {
      if (lastEdit && lastEdit.justDragged) { lastEdit = null; return true; }
      lastEdit = null;
      if (!at) return true;
      const r = app.map.getCanvas().getBoundingClientRect();
      if (!drawing && nearNode(e.clientX - r.left, e.clientY - r.top)) return true;
      if (!drawing) { drawing = { pts: [at], kind: 'axis' }; touched = null; hint(); return true; }
      if (metres(drawing.pts[0], at) > 50) { drawing.pts.push(at); if (axisColour !== 'ink') drawing.color = axisColour; finish(stamp(drawing)); return true; }
      drawing = null; hint();
      return true;
    }
    if (tool === 'zone') { if (!lastEdit) pickAt(e); lastEdit = null; return true; }   // its drags draw; a click picks a zone, or lets go of it
    if (tool === 'pen') {
      if (lastEdit && lastEdit.justDragged) { lastEdit = null; return true; }
      lastEdit = null;
      if (!at) return true;
      const r = app.map.getCanvas().getBoundingClientRect();
      if (!drawing && nearNode(e.clientX - r.left, e.clientY - r.top)) return true;
      if (!drawing) drawing = { pts: [] };
      const last = drawing.pts[drawing.pts.length - 1];
      if (!last || Math.hypot(last[0] - at[0], last[1] - at[1]) > 1e-7) drawing.pts.push(at);
      hint();
      return true;
    }
    return false;
  }

  // Drawings are kept per recording, in the browser
  function storeKey() { return rec && rec.linesKey ? rec.linesKey : 'lines.' + (rec ? (rec.meta.Title || '') + '@' + (rec.meta.RecordingTime || rec.meta.ReferenceTime || '') : ''); }   // (a plan's: by its id)
  let past = [];   // a recording's drawings before each change, for Ctrl+Z
  function save() { if (rec && !Plan.active()) { past.push(app.store.get(storeKey(), [])); if (past.length > 50) past.shift(); } if (rec) app.store.set(storeKey(), lines.map((L) => Object.assign({ pts: L.pts.map((p) => [+p[0].toFixed(6), +p[1].toFixed(6)]) }, L.kind ? { kind: L.kind } : {}, L.shape ? { shape: L.shape } : {}, L.color && L.color !== 'ink' ? { color: L.color } : {}, L.from ? { from: L.from } : {}, L.until ? { until: L.until } : {}, L.name ? { name: L.name } : {}, L.see ? { see: L.see } : {}, L.w && L.w.length === L.pts.length ? { w: L.w.map((v) => +v.toFixed(2)) } : {}))); }
  function load() { const v = app.store.get(storeKey(), []); return Array.isArray(v) ? v.filter((L) => L && Array.isArray(L.pts) && L.pts.length > (L.kind === 'zone' && L.shape !== 'circle' ? 2 : 1)) : []; }

  // ---------- measuring ----------
  function metres(a, b) { return Math.hypot((b[0] - a[0]) * DEG, (b[1] - a[1]) * DEG); }   // the game's world is flat
  function bearingOf(a, b) { return (Math.atan2((b[0] - a[0]), (b[1] - a[1])) * 180 / Math.PI + 360) % 360; }
  function fmtLen(m) {
    if (app.state.imperial) { const nm = m / 1852; return nm < 10 ? nm.toFixed(2) + ' NM' : nm.toFixed(1) + ' NM'; }
    return m < 1000 ? Math.round(m) + ' M' : (m < 10000 ? (m / 1000).toFixed(2) : (m / 1000).toFixed(1)) + ' KM';
  }
  function fmtBrg(b) { return String(Math.round(b) % 360).padStart(3, '0') + '°'; }
  function fmtTime(s) { s = Math.round(s); return s < 60 ? s + ' S' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  // A line's curve: through all its points, smoothly (centripetal Catmull-Rom), as many
  // steps per stretch as it needs
  function curve(pts) {
    if (pts.length < 3) return pts.slice();
    const out = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      for (let s = 0; s < 16; s++) out.push(cr(p0, p1, p2, p3, s / 16));
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function cr(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
  }
  function mid(L, i) { const c = cr(L.pts[i - 1] || L.pts[i], L.pts[i], L.pts[i + 1], L.pts[i + 2] || L.pts[i + 1], 0.5); return c; }
  function lengthOf(pts) { let m = 0; for (let i = 1; i < pts.length; i++) m += metres(pts[i - 1], pts[i]); return m; }

  // ---------- drawing ----------
  // env: { ctx, P, raised, gh, E, t, look, W, H }
  function draw(env, under) {
    if (!rec) return;
    if (under) { drawMission(env); return; }
    drawPlates(env);
    drawRanges(env);
    drawZones(env);
    drawLines(env);
    drawAxes(env);
    drawPicked(env);
    placeBar();
    drawWing(env);
    drawMeasure(env);
    updateBrief(false);
  }
  const gz = (env, lon, lat) => (env.raised ? env.gh(lon, lat) * env.E : 0);
  // For a line that may be dashed: move and line, as the canvas has them. Close in and tilted, a line
  // that goes by the camera is hundreds of screens long, and the canvas works out every dash of it: a
  // fifth of a second a frame. So only what's by the screen goes in, each piece from where a dash
  // starts, so that they're where they'd have been. (The dashes are set first. For lines, not to fill)
  function pen(ctx) {
    const T = ctx.getLineDash().reduce((a, b) => a + b, 0);
    if (!T) return { move: (x, y) => ctx.moveTo(x, y), line: (x, y) => ctx.lineTo(x, y) };
    const m = T + 24, X = innerWidth + m, Y = innerHeight + m;
    let ax = 0, ay = 0, len = 0, on = false;   // (len: how much of the line there's been; on: the canvas's pen is at its end)
    const move = (x, y) => { ax = x; ay = y; len = 0; on = false; };
    return { move, line: (x, y) => {
      const dx = x - ax, dy = y - ay, l = Math.hypot(dx, dy);
      if (!l) return;
      if (!Number.isFinite(l)) { move(x, y); return; }
      let from = 0, to = 1;   // the part of it by the screen
      for (const [a, d, hi] of [[ax, dx, X], [ay, dy, Y]]) {
        if (!d) { if (a < -m || a > hi) to = -1; continue; }
        const p = (-m - a) / d, q = (hi - a) / d;
        from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q));
      }
      if (from < to) {
        if (!on || from > 0) { const k = (Math.floor((len + from * l) / T) * T - len) / l; ctx.moveTo(ax + dx * k, ay + dy * k); }
        ctx.lineTo(ax + dx * to, ay + dy * to);
      }
      on = from < to && to === 1; len += l; ax = x; ay = y;
    } };
  }
  // a path along the ground, following its rise and fall
  // cut: leave out what's off the screen (for a plain line only: a dash would start again
  // where it comes back, and a filled shape needs all its corners)
  function groundPath(env, pts, step, cut) { alongGround(env, laid(env, pts, step), cut); }
  // One of a mission's, the same frame after frame: how it lies is kept
  const lies = new Map();
  let liesOn;   // the ground they lie on
  function missionPath(env, pts) {
    if (liesOn !== env.ground || lies.size > 1500) { lies.clear(); liesOn = env.ground; }
    const key = (env.raised ? '' : 'flat,') + pts.join(';');
    let at = lies.get(key);
    if (!at) lies.set(key, at = laid(env, pts));
    alongGround(env, at);
  }
  // Its points, as [across, down, height] one after another (see Wire.across): the same
  // from one frame to the next, wherever it's seen from
  function laid(env, pts, step) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const n = b ? Math.max(1, Math.ceil(metres(a, b) / (step || 400))) : 1;
      for (let s = 0; s < n; s++) {
        const lon = b ? a[0] + (b[0] - a[0]) * s / n : a[0], lat = b ? a[1] + (b[1] - a[1]) * s / n : a[1];
        out.push(Wire.across(lon), Wire.down(lat), env.raised ? env.gh(lon, lat) : 0);
      }
    }
    return out;
  }
  function alongGround(env, at, cut) {
    const { ctx, P, E } = env, to = pen(ctx), W = innerWidth + 8, H = innerHeight + 8;
    let first = true, last = null;
    for (let i = 0; i < at.length; i += 3) {
      const p = P.at(at[i], at[i + 1], at[i + 2] * E);
      if (!p[2]) { first = true; last = null; continue; }
      if (cut && last && ((p[0] < -8 && last[0] < -8) || (p[1] < -8 && last[1] < -8) || (p[0] > W && last[0] > W) || (p[1] > H && last[1] > H))) { first = true; last = p; continue; }
      if (first && cut && last) { to.move(last[0], last[1]); to.line(p[0], p[1]); }   // (from the point before, so the line runs in from the edge)
      else if (first) to.move(p[0], p[1]); else to.line(p[0], p[1]);
      first = false; last = p;
    }
  }
  function ringPts(lon, lat, r, n) {
    const out = [];
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; out.push([lon + Math.sin(a) * r / DEG, lat + Math.cos(a) * r / DEG]); }
    return out;
  }
  const rings = new Map();
  let ringsOn;   // the ground they were laid on
  function ring(env, lon, lat, r, cut) { env.ctx.beginPath(); alongGround(env, ringAt(env, lon, lat, r), cut); }
  function ringAt(env, lon, lat, r) {
    // Most are round something that stays put (a base, a radar), so they're kept: laying
    // them out was over half of all that a frame of a big recording had to put on the screen
    if (ringsOn !== env.ground || rings.size > 300) { rings.clear(); ringsOn = env.ground; }
    const key = lon + ',' + lat + ',' + r + (env.raised ? '' : ',flat');
    let at = rings.get(key);
    if (!at) rings.set(key, at = laid(env, ringPts(lon, lat, r, 96), Math.max(200, r / 20)));
    return at;
  }
  function label(env, text, x, y, col, align) {
    const { ctx } = env;
    ctx.font = env.type || env.look.label; ctx.textAlign = align || 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = env.look.ui.bg; ctx.globalAlpha = 0.85; ctx.strokeText(text, x, y);
    ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillText(text, x, y);
  }

  // A shaft of light straight up from a target, fading as it rises (the look's beam: its
  // height in px), as a briefing table marks what's to be hit
  function beam(ctx, p, col, h) {
    const g = ctx.createLinearGradient(p[0], p[1], p[0], p[1] - h);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    const a = ctx.globalAlpha;
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.18; ctx.fillRect(p[0] - 4, p[1] - h, 8, h);       // the glow
    ctx.globalAlpha = 0.85; ctx.fillRect(p[0] - 0.75, p[1] - h, 1.5, h);  // the core
    ctx.globalAlpha = a;
  }
  function drawMission(env) {
    plates = [];   // (the last mission's too)
    if (!mission) return;
    const { ctx, P, t } = env;
    ctx.save();
    if (at('routes', show.routes)) {
      ctx.setLineDash([2, 5]); ctx.lineWidth = 1;
      for (const r of routes) {
        if (enemyOf(r) && !show.hidden) continue;   // the enemy's routes aren't in your briefing
        ctx.strokeStyle = factionColour(r.faction); ctx.globalAlpha = 0.45;
        ctx.beginPath(); missionPath(env, r.pts); ctx.stroke();
        for (const p of r.pts.slice(1)) { const s = P(p[0], p[1], gz(env, p[0], p[1])); if (s[2]) { ctx.beginPath(); ctx.arc(s[0], s[1], 2, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); } }
      }
      ctx.setLineDash([]);
    }
    if (at('bases', show.bases)) {
      ctx.setLineDash([8, 5]); ctx.lineWidth = 2;
      for (const base of bases) {
        const b = baseNow(base);
        if (b.off && !b.held) continue;
        ctx.strokeStyle = b.held ? app.colorOf(b.held.disp || b.held.side, true) : factionColour(b.faction); ctx.globalAlpha = b.capturable ? 0.75 : 0.4;
        ring(env, b.lon, b.lat, b.r); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    plates = [];
    if (at('bases', show.bases)) for (const b of bases) drawHandover(env, b);
    ways = [];
    // (with objectives off, a step's highlight still shows, on its own, or those being picked for it; and an embed has nothing else)
    const every = free() || (at('objectives', show.objectives) && !window.EMBED), kept = stepLit();
    if (every || kept.length || (lit.size && stepNow() && !showing())) {
      const up = objectives.filter((ob) => !secret(ob)), on = standOut(up, kept, lit, showing()).filter((ob) => ob.spots.some(underWay)).sort((a, b) => numberOf(a) - numberOf(b));
      // (the picked ones last, so they're on top. None of them at this step: nothing fades)
      if (every) for (const ob of up) if (!on.includes(ob)) drawTargets(env, ob, on.length ? { fade: FADE } : undefined);
      const flown = on.filter((o) => o.way), side = flown.length > 1 ? sideways(flown.map((o) => o.way.pts.map((q) => [q.lon, q.lat]))) : [0, 0], gap = LANE * env.big * 78271.5 / Math.pow(2, env.map.getZoom()) / DEG;
      on.forEach((ob) => { const i = flown.indexOf(ob), by = i < 0 ? 0 : (i - (flown.length - 1) / 2) * gap; drawTargets(env, ob, { lit: true, dash: DASHES[i % DASHES.length] || [], off: [side[0] * by, side[1] * by], many: flown.length > 1 }); });
    }
    if (at('objectives', show.objectives)) drawReveals(env);
    ctx.restore();
  }

  // A base as the plan's step has it: the mission may hand it over, open it or close it
  const baseNow = (b, k = 'holds') => { const s = stepNow(), h = s && s[k] && s[k][b.id]; return h ? Object.assign({}, b, h) : b; };
  // One that's just changed hands says so, at the step it does
  function drawHandover(env, base) {
    const b = baseNow(base), was = baseNow(base, 'held');
    if (b.off || (b.faction === was.faction && !was.off)) return;
    const side = FACTION_SIDE[b.faction], p = env.P(b.lon, b.lat, gz(env, b.lon, b.lat));
    if (!p[2] || p[0] < 0 || p[1] < 0 || p[0] > innerWidth || p[1] > innerHeight) return;
    plates.push({ n: '→', text: (b.name + (b.faction === was.faction ? ' · OPENS' : side ? ' · TO ' + (Emblems.short(Emblems.ofSide(side)) || b.faction) : ' · NOBODY\'S')).toUpperCase(), count: '', col: factionColour(b.faction), x: p[0], y: p[1] - 4 * env.big, met: false, others: [], was: wasOf(base).plate });
  }
  // whose a base is now: whoever has what changes hands in it, else whose the mission made it
  function ownerOf(s) { const b = bases.find((x) => x.name === s.base); return b ? (b.held ? b.held.side : sideOfFaction(b.faction)) : ''; }
  // An objective: a bracket round each target, under the units, and (over them, once they're
  // drawn) a plate with its number and what to do. Targets that crowd share one bracket, and
  // those far from the plate have the number by them
  let plates = [];
  // How a look draws them (its mark, in its file; FLAT's if it has none): corners(ctx, S) round
  // a target at S.x, S.y, S.d out from it; and plate(ctx, S), the box S.x, S.y, S.w by S.h, the
  // first S.nw of it the number's. num, words: the writing's colours ('col' the side's, 'hi'
  // the screen's; if left out, the screen's own on the number and the side's for the words).
  // hang: the plate flies from its line, like a flag, not over it. chip: the number's shape in
  // the briefing (a clip-path), chipLine: drawn in line there, not solid (chipRound: as a ring)
  const MARKS = Looks.drawings('mark', {
    // a line on a dark edge, so it reads over anything
    edge(c, S, path, w = 2.5) { const a = c.globalAlpha; c.beginPath(); path(); c.globalAlpha = a * 0.8; c.strokeStyle = S.bg; c.lineWidth = (w + 3) * S.big; c.stroke(); c.globalAlpha = a; c.strokeStyle = S.col; c.lineWidth = w * S.big; c.stroke(); },
    poly(c, pts) { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); },
    pill(c, x, y, w, h) { const r = Math.min(w, h) / 2; c.beginPath(); c.arc(x + r, y + h / 2, r, Math.PI / 2, -Math.PI / 2); c.arc(x + w - r, y + h / 2, r, -Math.PI / 2, Math.PI / 2); c.closePath(); },
    hash: (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); },
  });
  const markOf = (look) => MARKS[look.mark] || MARKS.diamond;
  // the time and weather now: a plan's step's, else as the mission begins ({ e, start: it's only known for the start })
  function skyNow() { const s = stepNow(), e = (s && s.sky) || (mission && mission.env); return e ? { e, start: !s } : null; }
  // Units the mission reveals to your side, at the step it does: marked as targets are, in the tools' colour
  function drawReveals(env) {
    const s = stepNow(), id = s && s.cur > 0 && s.ids[s.cur];
    if (!id) return;
    const spots = rec.objects.filter((o) => o.planTok && o.planTok.seen === id && (!rec.friendly || o.side !== rec.friendly)).map((o) => ({ o }));
    if (spots.length) drawTargets(env, { n: '!', text: 'REVEALED', col: inkOf(env), type: '', spots, key: REVEALS });
  }
  // Which targets share a bracket, which has the plate and which a number is worked out anew
  // each frame, and as the camera moves two at the very edge of crowding would go together
  // and apart, frame after frame, the plate jumping between them. So each keeps to what it
  // was till it's clearly otherwise. was: what's remembered of an objective, by what it's of
  const kept = new WeakMap(), REVEALS = {};
  const wasOf = (k) => { if (!kept.has(k)) kept.set(k, { under: new Map(), main: null, numbered: new Set(), plate: {} }); return kept.get(k); };
  // seen: [{ x, y, k (whose it is), gone }], those still there first -> the ones with a bracket
  function crowd(seen, d, was) {
    const marks = [], under = new Map();
    for (const q of seen) {
      const m = marks.find((m) => { const by = was.under.get(q.k) === m.k ? d * 1.5 : d; return Math.abs(m.x - q.x) < by && Math.abs(m.y - q.y) < by; });
      if (m) under.set(q.k, m.k); else marks.push(q);
    }
    was.under = under;
    return marks;
  }
  // of those: the one the plate goes by, nearest the middle, and then the others with numbers
  function plated(of, d, far, was) {
    const mx = of.reduce((n, m) => n + m.x, 0) / of.length, my = of.reduce((n, m) => n + m.y, 0) / of.length, off = (m) => Math.hypot(m.x - mx, m.y - my);
    let main = of.reduce((a, m) => (off(m) < off(a) ? m : a));
    const held = was.under.get(was.main) || was.main, last = of.find((m) => m.k === held);   // (or the one it's gone in with)
    if (last && off(last) < off(main) * 1.5 + d * 3) main = last;
    const by = [main];
    for (const m of of) if (by.every((o) => Math.hypot(o.x - m.x, o.y - m.y) > (was.numbered.has(m.k) ? far * 0.8 : far))) by.push(m);
    was.main = main.k; was.numbered = new Set(by.slice(1).map((m) => m.k));
    return by;
  }
  // A route: a line through its waypoints in turn, a dot at each and an arrowhead now and then, and a
  // bracket round either end. A short one has a plate at each waypoint, with its name (in a plan's
  // step, only at the one to fly to next); a long one, one at the start, its number at the end too
  const NAMED = 8;   // waypoints: the most that have their names
  const FADE = 0.2, DASHES = [[], [13, 8], [2, 8]];   // how much is left of those not picked; the picked routes' lines, to tell them apart
  const LANE = 8;   // px between routes picked together, side by side as on a map of the metro
  // which way to set them apart: one direction for all of them, across as much of their length as can be
  function sideways(lines) {
    let best = [1, 0], most = -1;
    for (let k = 0; k < 12; k++) {
      const ux = Math.cos(k * Math.PI / 12), uy = Math.sin(k * Math.PI / 12);
      let sum = 0;
      for (const l of lines) for (let i = 1; i < l.length; i++) sum += Math.min(Math.abs((l[i][0] - l[i - 1][0]) * uy - (l[i][1] - l[i - 1][1]) * ux), Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]) * 0.7);
      if (sum > most + 1e-9) { most = sum; best = [ux, uy]; }
    }
    return best;
  }
  function drawWay(env, ob, { fade = 1, lit: on = false, dash = [], off = [0, 0], many = false } = {}) {
    const { ctx, P, big } = env, col = factionColour(ob.faction), was = wasOf(ob), pts = ob.way.pts, d = 11 * big;
    const line = pts.map((q) => [q.lon + off[0], q.lat + off[1]]), s = line.map(([x, y]) => P(x, y, gz(env, x, y)));
    ctx.setLineDash([]); ctx.lineJoin = ctx.lineCap = 'round';
    ways.push({ ob, s });
    for (const [w, c, a] of on ? many ? [[7, env.look.ui.bg, 0.8], [3.4, col, 1]] : [[10, env.look.ui.bg, 0.8], [4.6, col, 1]] : [[5.5, env.look.ui.bg, 0.55], [2.2, col, 0.9]]) { ctx.setLineDash(on && c === col ? dash.map((n) => n * big) : []); ctx.beginPath(); missionPath(env, line); ctx.strokeStyle = c; ctx.lineWidth = w * big; ctx.globalAlpha = a * fade; ctx.stroke(); }
    ctx.setLineDash([]); ctx.fillStyle = col; ctx.globalAlpha = fade;
    let run = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!a[2] || !b[2]) { run = 0; continue; }
      if (i < s.length - 1 && l > 7 * big) { ctx.beginPath(); ctx.arc(b[0], b[1], 2.4 * big, 0, Math.PI * 2); ctx.fill(); }
      if ((run += l) < 90 * big || l < 12 * big) continue;
      run = 0;
      const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, h = (on ? many ? 8 : 10 : 6) * big;
      ctx.beginPath(); ctx.moveTo(x + ux * h, y + uy * h); ctx.lineTo(x - ux * h - uy * h * 0.9, y - uy * h + ux * h * 0.9); ctx.lineTo(x - ux * h + uy * h * 0.9, y - uy * h - ux * h * 0.9); ctx.closePath(); ctx.fill();
    }
    const inView = (p) => p[2] && p[0] > -d && p[1] > -d && p[0] < innerWidth + d && p[1] < innerHeight + d, A = s[0], B = s[s.length - 1];
    for (const p of [A, B]) if (inView(p)) markOf(env.look).corners(ctx, { x: p[0], y: p[1], d, col, big, bg: env.look.ui.bg, ui: env.look.ui, rgba: Wire.rgba, seed: numberOf(ob) + 2 });
    if (pts.length <= NAMED && ob.way.names.length === pts.length) {
      pts.forEach((q, i) => { if (inView(s[i])) plates.push({ ob, fade, lit: on, n: String(numberOf(ob)), text: underWay(q) ? ob.way.names[i].toUpperCase() : '', count: '', col, x: s[i][0], y: s[i][1] - d, met: !underWay(q), others: [], was: wasOf(q).plate }); });
      return;
    }
    // (either end off the screen: the plate goes by the one that isn't, or by the first waypoint in view)
    const at = inView(A) ? A : inView(B) ? B : s.find(inView);
    if (at) plates.push({ ob, fade, lit: on, n: String(numberOf(ob)), text: say(ob), count: '', col, x: at[0], y: at[1] - d, met: false, others: at === A && inView(B) ? [[B[0], B[1] - d]] : [], was: was.plate });
  }
  // Bearings to search along: a dashed line each, out from the base, with no mark at its end as
  // there's nothing there. The picked one's say which each is
  function drawBearings(env, ob, { fade = 1, lit: on = false } = {}) {
    const { ctx, P, big } = env, col = factionColour(ob.faction), F = ob.from, d = 11 * big, list = F.to.filter((b) => underWay(b.sp));
    const inView = (p) => p[2] && p[0] > d && p[1] > 3 * d && p[0] < innerWidth - d && p[1] < innerHeight - d;
    let at = null; const names = [];   // (at: where the plate goes, the one nearest the middle, clear of the panels)
    for (const { name, brg, sp } of list) {
      const line = Array.from({ length: 25 }, (_, i) => [F.lon + (sp.lon - F.lon) * i / 24, F.lat + (sp.lat - F.lat) * i / 24]), s = line.map(([x, y]) => P(x, y, gz(env, x, y)));
      ways.push({ ob, s });
      ctx.lineCap = 'butt';
      for (const [w, c, a] of on ? [[6, env.look.ui.bg, 0.7], [2.8, col, 1]] : [[3.6, env.look.ui.bg, 0.4], [1.4, col, 0.7]]) { ctx.setLineDash([9 * big, 6 * big]); ctx.beginPath(); missionPath(env, [[F.lon, F.lat], [sp.lon, sp.lat]]); ctx.strokeStyle = c; ctx.lineWidth = w * big; ctx.globalAlpha = a * fade; ctx.stroke(); }
      const end = s.slice(4).reverse().find(inView);   // (as far out along it as is on the screen)
      if (end) { if (!at || Math.abs(end[0] - innerWidth / 2) < Math.abs(at[0] - innerWidth / 2)) at = end; names.push([name.toUpperCase() + ' · ' + brg, end]); }
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (on) for (const [text, p] of names) label(env, text, Math.max(70, Math.min(innerWidth - 70, p[0])), p[1] + (p === at ? 14 : -6) * big, col);
    if (at) plates.push({ ob, fade, lit: on, n: String(numberOf(ob)), text: say(ob), count: list.length > 1 ? '×' + list.length : '', col, x: at[0], y: at[1], met: false, others: [], was: wasOf(ob).plate });
  }
  // Many targets close together are one place to go: an outline round them, in place of a
  // bracket each, till you're near enough to tell them apart. Solid round what's to be destroyed,
  // dotted round what's to be found, and with a rampart's teeth round your own to be kept safe
  const FLOCK = 5, REACH = 3000, ROUND = 700;   // how many, how far apart at most (m), and the room left round them (m)
  const KEEP = /\b(DEFEND|PROTECT|ESCORT|HOLD)\b/i;
  const flocks = new WeakMap();   // by objective: { sig, list: [{ of: the targets, pts: the outline }] }
  function areas(env, ob, seen, col, fade, on) {
    const there = seen.filter((q) => !q.gone);
    if (there.length < FLOCK) return;
    const { ctx, P, big } = env, sig = there.map((q) => Math.round(q.lon * DEG / 40) + ',' + Math.round(q.lat * DEG / 40)).join(';');
    let f = flocks.get(ob);
    if (!f || f.sig !== sig) {
      const left = new Set(there), list = [];
      while (left.size) {
        const [q] = left, of = [q]; left.delete(q);
        for (let i = 0; i < of.length; i++) for (const o of left) if (metres([of[i].lon, of[i].lat], [o.lon, o.lat]) < REACH) { left.delete(o); of.push(o); }
        if (of.length >= FLOCK) list.push({ of: new Set(of.map((o) => o.k)), pts: round(of) });
      }
      flocks.set(ob, f = { sig, list });
    }
    const keep = KEEP.test(ob.name) && ob.spots.every((s) => !s.o || s.o.side === sideOfFaction(ob.faction));
    for (const { of, pts } of f.list) {
      const s = pts.map(([lon, lat]) => P(lon, lat, gz(env, lon, lat)));
      if (s.some((p) => !p[2])) continue;
      const xs = s.map((p) => p[0]), ys = s.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      if (Math.max(w / innerWidth, h / innerHeight) > 0.4) continue;   // (near enough: a bracket each)
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([]);
      ctx.beginPath(); for (const p of s) ctx.lineTo(p[0], p[1]); ctx.closePath();
      ctx.globalAlpha = (on ? 0.2 : 0.08) * fade; ctx.fillStyle = col; ctx.fill();
      ctx.globalAlpha = 0.5 * fade; ctx.strokeStyle = env.look.ui.bg; ctx.lineWidth = (on ? 7 : 4.5) * big; ctx.stroke();
      if (ob.type === 'SpotUnit') ctx.setLineDash([1, 6 * big]);
      ctx.globalAlpha = 0.95 * fade; ctx.strokeStyle = col; ctx.lineWidth = (on ? 3.5 : 2) * big; ctx.stroke(); ctx.setLineDash([]);
      const cx = xs.reduce((a, b) => a + b, 0) / s.length, cy = ys.reduce((a, b) => a + b, 0) / s.length;
      if (keep) {
        ctx.beginPath();
        let run = 0;
        for (let i = 0; i < s.length; i++) {
          const a = s[i], b = s[(i + 1) % s.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          let nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
          if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
          for (; run < l; run += 11 * big) { const x = a[0] + (b[0] - a[0]) * run / l, y = a[1] + (b[1] - a[1]) * run / l; ctx.moveTo(x, y); ctx.lineTo(x + nx * 6 * big, y + ny * 6 * big); }
          run -= l;
        }
        ctx.stroke();
      }
      // one mark for the lot, at its top, for the plate to stand on
      const top = s.reduce((a, b) => (b[1] < a[1] ? b : a)), first = seen.find((q) => of.has(q.k));
      for (let i = seen.length - 1; i >= 0; i--) if (of.has(seen[i].k) && !seen[i].gone) seen.splice(i, 1);
      seen.push({ x: top[0], y: top[1] + 13 * big, p: top, gone: false, k: first.k, area: true, off: top[0] < 0 || top[1] < 0 || top[0] > innerWidth || top[1] > innerHeight });
    }
  }
  // the outline round some places, with room to spare: the hull of a circle about each
  function round(of) {
    const all = of.flatMap((q) => Array.from({ length: 16 }, (_, i) => [q.lon + Math.cos(i * Math.PI / 8) * ROUND / DEG, q.lat + Math.sin(i * Math.PI / 8) * ROUND / DEG])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (l) => { const h = []; for (const p of l) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(p); } return h.slice(0, -1); };
    return half(all).concat(half(all.slice().reverse()));
  }
  function drawTargets(env, ob, how = {}) {
    const { fade = 1, lit: on = false } = how;
    if (ob.way && ob.way.pts.length > 1) { if (ob.spots.some(underWay)) drawWay(env, ob, how); return; }
    if (ob.from) { drawBearings(env, ob, how); return; }
    const { ctx, P, t, big } = env, col = ob.col || factionColour(ob.faction), d = 13 * big, seen = [], was = wasOf(ob.key || ob);
    let units = 0, lost = 0;
    const replay = !(window.Plan && Plan.active()), mine = ob.type === 'CaptureAirbase' && replay ? sideOfFaction(ob.faction) : '';
    const spots = ob.spots.filter((s) => ob.n || underWay(s));   // (n: not an objective, see drawReveals)
    for (const s of spots) {
      const st = s.o ? ACMI.stateAt(s.o, t) : null;
      const gone = s.o ? s.o.destroyedAt !== null && s.o.destroyedAt <= t : !!mine && !!s.base && ownerOf(s) === mine;   // (lost, or a base that's taken)
      if (s.o || mine) { units++; if (gone) lost++; }
      const lon = st ? st.lon : s.lon, lat = st ? st.lat : s.lat;
      const p = P(lon, lat, st && env.flying(s.o) ? env.unitZ(s.o, st) : gz(env, lon, lat));
      if (!p[2]) { seen.push({ gone, k: s.o || s, lon, lat, off: true }); continue; }
      if (s.r && !s.base) { ctx.strokeStyle = col; ctx.globalAlpha = 0.85 * fade; ctx.lineWidth = (on ? 3.2 : 1.8) * big; ctx.setLineDash([6, 4]); ring(env, lon, lat, s.r); ctx.stroke(); ctx.setLineDash([]); }
      seen.push({ x: p[0], y: p[1], p, gone, k: s.o || s, lon, lat, off: p[0] < -d || p[1] < -d || p[0] > innerWidth + d || p[1] > innerHeight + d });
    }
    if (/^(DestroyUnits|SpotUnit)$/.test(ob.type) && !ob.n) areas(env, ob, seen, col, fade, on);
    for (let i = seen.length - 1; i >= 0; i--) if (seen[i].off) seen.splice(i, 1);   // (off the screen: only of use to an area's outline)
    seen.sort((a, b) => a.gone - b.gone);   // (those still there first)
    const marks = crowd(seen, d, was);
    for (const { x, y, p, gone, area } of marks) {
      ctx.lineJoin = 'miter'; ctx.lineCap = 'butt'; ctx.globalAlpha = (gone ? 0.4 : 1) * fade;
      if (!area) markOf(env.look).corners(ctx, { x, y, d, col, big: on ? big * 1.5 : big, bg: env.look.ui.bg, ui: env.look.ui, rgba: Wire.rgba, seed: numberOf(ob) + 2 });
      if (env.look.beam && !gone && fade === 1) beam(ctx, p, col, env.look.beam);
    }
    ctx.globalAlpha = 1;
    if (!marks.length) return;
    // the plate goes by the target nearest the middle of those left, the rest have numbers
    const left = marks.filter((m) => !m.gone), of = left.length ? left : marks;
    const by = plated(of, d, 90 * big, was), main = by[0];
    const counted = (ob.type === 'DestroyUnits' || mine) && units && replay;
    plates.push({ ob, fade, lit: on, n: ob.n || String(numberOf(ob)), text: ob.text || say(ob), count: counted ? lost + '/' + units : spots.length > 1 ? '×' + spots.length : '', col, x: main.x, y: main.y - d, met: !left.length, others: by.slice(1).map((m) => [m.x, m.y - d]), was: was.plate });
  }
  // Each is moved up clear of the ones before it, with a line down to its target; where
  // there's no room for the words, it's the number alone, as it is from far out. One goes
  // back down (or has its words again) only with room to spare, so it doesn't hop about
  function drawPlates(env) {
    placards = [];
    if (!plates.length) return;
    const { ctx, big } = env, high = 18 * big, pad = 6 * big, near = env.map.getZoom() >= 8.5, put = [], how = markOf(env.look), ui = env.look.ui, ink = (k, col) => (k === 'col' ? col : k === 'hi' ? ui.hi : ui.bg);
    ctx.save();
    ctx.font = env.type || env.look.label; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const clash = (x, y, w, by) => put.some((r) => x < r.x + r.w + by && r.x < x + w + by && Math.abs(r.y - y) < high + by);
    const plate = (q, x0, y0, words, tries, was = {}) => {
      const nw = Math.max(high, ctx.measureText(q.n).width + pad * 1.6), text = words ? q.text + (q.count ? '  ' + q.count : '') : '', w = nw + (text ? ctx.measureText(text).width + pad * 2 : 0);
      const x = Math.max(4, Math.min(innerWidth - w - 4, how.hang ? x0 : x0 - w / 2));   // (all of it on the screen)
      const at = (n) => y0 - high - 6 * big - n * (high + 4), up = was.words === words ? was.n : words && was.words === false ? tries + 1 : -1;   // (up: how far it was)
      let n = 0;
      while (n <= tries && clash(x, at(n), w, n < up ? 10 : n === up ? 0 : 3)) n++;
      if (n > tries) return false;
      const y = at(n);
      was.n = n; was.words = words;
      put.push({ x, y, w });
      if (q.ob && q.ob.ids) placards.push({ ob: q.ob, x, y, w, h: high });
      ctx.globalAlpha = (q.met ? 0.5 : 1) * (q.fade < 1 ? 0.4 : 1); ctx.lineJoin = 'miter'; ctx.lineCap = 'butt'; ctx.strokeStyle = q.col; ctx.lineWidth = 1.5 * big;
      ctx.beginPath(); ctx.moveTo(x0, y + high); ctx.lineTo(x0, y0); ctx.stroke();
      how.plate(ctx, { x, y, w, h: high, nw, col: q.col, big, bg: ui.bg, ui, rgba: Wire.rgba, seed: +q.n + 2 || 1 });
      ctx.fillStyle = ink(how.num, q.col); ctx.textAlign = 'center'; ctx.fillText(q.n, x + nw / 2, y + high / 2 + 1);
      if (text) { ctx.fillStyle = ink(how.words || 'col', q.col); ctx.textAlign = 'left'; ctx.fillText(text, x + nw + pad, y + high / 2 + 1); }
      return true;
    };
    if (plates.some((q) => q.lit)) plates.sort((a, b) => !!b.lit - !!a.lit);   // (the picked ones have first call on the room, and their words even from far out; those faded, their numbers only)
    for (const q of plates) if (!((near || q.lit) && !(q.fade < 1) && plate(q, q.x, q.y, true, 5, q.was))) plate(q, q.x, q.y, false, 3, q.was);
    for (const q of plates) for (const [x, y] of q.others) plate(q, x, y, false, 0);
    ctx.restore();
  }

  // Range rings about the selected unit, and radar (solid) and eyes (dotted) from the
  // game's own unit table: the selected unit's, and every radar on the ground or at sea
  function drawRanges(env) {
    const { ctx, t } = env, sel = app.state.selected;
    ctx.save();
    if (opts.rings && sel) {
      const s = ACMI.stateAt(sel, t);
      if (s) {
        const ink = inkOf(env), casing = casingOf(env);
        for (const km of RINGS_KM) {
          ring(env, s.lon, s.lat, km * 1000);
          ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.strokeStyle = casing; ctx.lineWidth = 3.2; ctx.stroke();
          ctx.setLineDash([10, 4]); ring(env, s.lon, s.lat, km * 1000); ctx.strokeStyle = ink; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.setLineDash([]);
          const p = env.P(s.lon, s.lat + km * 1000 / DEG, gz(env, s.lon, s.lat + km * 1000 / DEG));
          if (p[2]) label(env, app.state.imperial ? (km / 1.852).toFixed(1) + ' NM' : km + ' KM', p[0], p[1] - 4, ink);
        }
      }
    }
    if (at('radar', opts.radar)) {
      const focus = (sel ? [sel] : (app.state.group || []).map((k) => app.unitOf(k)).filter(Boolean)).filter((o) => { const s = statsFor(o); return s && (s.radar || s.visual) && !app.unseen(o, t); }).slice(0, 12);
      const far = new Map();   // colour -> rings
      for (const o of rec.liveAt ? rec.liveAt(t) : rec.objects) {
        if ((o.kind !== 'ground' && o.kind !== 'sea' && o.kind !== 'building') || focus.includes(o)) continue;
        if (o.destroyedAt !== null && o.destroyedAt <= t) continue;
        const st = statsFor(o);
        if (!st || !st.radar || app.unseen(o, t)) continue;
        const s = ACMI.stateAt(o, t);
        if (!s) continue;
        const col = app.sideColor(o);
        if (!far.has(col)) far.set(col, []);
        far.get(col).push(ringAt(env, s.lon, s.lat, st.radar));
      }
      // (a side's all in one go: each on its own, they were two thirds of the frame)
      for (const [col, list] of far) {
        ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = focus.length ? 0.2 : 0.35;   // (behind what's picked)
        ctx.beginPath(); for (const at of list) alongGround(env, at, true); ctx.stroke();
      }
      const lit = focus.filter((o) => statsFor(o).radar && !(o.destroyedAt !== null && o.destroyedAt <= t) && (o.planTok || app.radarOn(o, t))).map((o) => { const s = ACMI.stateAt(o, t); return s && coverOf(env, o, s, statsFor(o), focus.length === 1); }).filter(Boolean);
      if (lit.length) wash(env, lit, app.colorOf(sel ? 'sel' : 'squad'), lit.length > 1 ? 0.16 : 0.14);
      for (const o of focus) drawSight(env, o, focus.length === 1);
    }
    ctx.restore();
  }
  // Where a radar reaches, over the ground: a cone ahead of a jet and a circle round a ship, in
  // slices out from it, each cut where a hill or the horizon is in the way of something flying LOW
  // over the ground there (Sight.sweep). The slices keep to the same bearings as it turns, only
  // the first and last being cut short, so the shadows stay on the ground they're cast on.
  // Worked out again once it's moved or turned; kept till then, with the ground's height at
  // each corner. { az: the bearings between slices, D: distances, on: a byte for each piece,
  // at: [across, down, height] for each corner, edge: the same along its outline, and lit }
  const LOW = 100, PACE = 300;   // metres
  const covers = new Map();
  function coverOf(env, o, s, st, alone) {
    const x = s.lon * DEG, y = s.lat * DEG, up = env.gh(s.lon, s.lat), z = env.flying(o) ? Math.max(s.alt || 0, up + 2) : up + ((window.Sight && Sight.row(o.name) || [0, 0, 10])[2]) * 0.9;
    const part = st.cone > 0 && st.cone < 180, hdg = part ? s.hdg || 0 : 0, old = covers.get(o);
    if (old && old.ground === env.ground && old.raised === env.raised && old.alone === alone && old.r === st.radar && Math.abs(old.x - x) < 25 && Math.abs(old.y - y) < 25 && Math.abs(old.z - z) < 10 && Math.abs(old.hdg - hdg) < 0.1) return old;
    if (covers.size > 40) covers.clear();
    const wide = (alone ? (part ? 1 : 1.5) : 3), az = [], turn = Math.PI / 180;
    if (part) {
      const a = hdg - st.cone, b = hdg + st.cone;
      az.push(a); for (let q = Math.ceil(a / wide) * wide; q < b; q += wide) if (q > a + 0.01) az.push(q); az.push(b);
    } else for (let q = 0; q <= 360; q += wide) az.push(q);
    // pieces longer the further out they are: they're smaller on the screen there, and wider anyway
    const steps = Math.ceil(st.radar / PACE), D = [0], K = [];
    for (let k = 0; k < steps;) { const n = Math.min(steps - k, Math.max(1, Math.round(k * PACE * wide * turn / PACE * 0.7))); K.push([k, n]); k += n; D.push(Math.min(st.radar, k * PACE)); }
    const land = app.relief(), mids = az.slice(1).map((b, i) => (az[i] + b) / 2 * turn), seen = window.Sight ? Sight.sweep(land, x, y, z, mids, steps, PACE, LOW) : new Uint8Array(mids.length * steps).fill(1);
    const m = K.length, on = new Uint8Array(mids.length * m);
    for (let i = 0; i < mids.length; i++) for (let k = 0; k < m; k++) { let n = 0; for (let q = 0; q < K[k][1]; q++) n += seen[i * steps + K[k][0] + q]; on[i * m + k] = n * 2 >= K[k][1] ? 1 : 0; }
    const put = (out, i, a, d) => { const lon = (x + Math.sin(a) * d) / DEG, lat = (y + Math.cos(a) * d) / DEG; out[i] = Wire.across(lon); out[i + 1] = Wire.down(lat); out[i + 2] = env.raised ? env.gh(lon, lat) : 0; };
    const at = new Float64Array(az.length * (m + 1) * 3);
    for (let i = 0; i < az.length; i++) for (let k = 0; k <= m; k++) put(at, (i * (m + 1) + k) * 3, az[i] * turn, D[k]);
    // the outline, close enough along to follow the ground: up one side, round the far end, back down the other
    const edge = [], side = (i, a, back) => { const e = { at: new Float64Array((steps + 1) * 3), lit: new Uint8Array(steps) }; for (let k = 0; k <= steps; k++) put(e.at, k * 3, a * turn, Math.min(st.radar, k * PACE)); for (let k = 0; k < steps; k++) e.lit[k] = seen[i * steps + k]; edge.push(e); };
    if (part) { side(0, az[0]); side(mids.length - 1, az[az.length - 1]); }
    const span = (az[az.length - 1] - az[0]) * turn, n = Math.max(8, Math.ceil(span * st.radar / PACE)), far = { at: new Float64Array((n + 1) * 3), lit: new Uint8Array(n) };
    for (let q = 0, i = 0; q <= n; q++) { const a = az[0] * turn + span * q / n; put(far.at, q * 3, a, st.radar); while (i < mids.length - 1 && a >= az[i + 1] * turn) i++; if (q < n) far.lit[q] = seen[i * steps + steps - 1]; }
    edge.push(far);
    const c = { x, y, z, hdg, r: st.radar, alone, raised: env.raised, ground: env.ground, n: mids.length, m, on, at, edge };
    covers.set(o, c);
    return c;
  }
  // The lit pieces of them all, in one colour however they overlap. There are thousands, which the
  // 2D canvas takes 15 ms over, so the graphics card fills them in on a canvas of its own and that's
  // laid over. Those facing away from you, over the back of a hill, are left out: you'd be seeing
  // them through it
  let card = null, goes = 0;   // { cv, gl, col, size }, or false: no graphics card to be had
  function getCard() {
    if (card !== null && !(card && card.gl.isContextLost())) return card;
    card = false;
    if (++goes > 3) return card;   // (one that keeps being lost isn't worth asking for again)
    try {
      const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { antialias: true, depth: false, premultipliedAlpha: true });
      if (!gl) return card;
      const part = (kind, text) => { const h = gl.createShader(kind); gl.shaderSource(h, text); gl.compileShader(h); return h; }, prog = gl.createProgram();
      gl.attachShader(prog, part(gl.VERTEX_SHADER, 'attribute vec2 p; uniform vec2 size; void main() { gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0); }'));
      gl.attachShader(prog, part(gl.FRAGMENT_SHADER, 'precision mediump float; uniform vec3 col; void main() { gl_FragColor = vec4(col, 1.0); }'));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return card;
      gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      card = { cv, gl, col: gl.getUniformLocation(prog, 'col'), size: gl.getUniformLocation(prog, 'size') };
    } catch (e) { console.warn('Radar shading:', e); }
    return card;
  }
  let corners = new Float32Array(1 << 16);
  function wash(env, list, col, alpha) {
    const { ctx, P, E } = env, W = innerWidth, H = innerHeight;
    let n = 0;
    for (const c of list) {
      const row = c.m + 1, at = c.at, p = c.pts || (c.pts = new Float32Array(at.length));
      for (let i = 0; i < at.length; i += 3) { const q = P.at(at[i], at[i + 1], at[i + 2] * E); p[i] = q[0]; p[i + 1] = q[1]; p[i + 2] = q[2] ? 1 : 0; }
      if (n + c.n * c.m * 12 > corners.length) { const more = new Float32Array((n + c.n * c.m * 12) * 2); more.set(corners); corners = more; }
      for (let i = 0; i < c.n; i++) for (let k = 0; k < c.m; k++) {
        if (!c.on[i * c.m + k]) continue;
        const a = (i * row + k) * 3, b = a + 3, d = a + row * 3, e = d + 3;
        if (!(p[a + 2] && p[b + 2] && p[d + 2] && p[e + 2])) continue;
        const x0 = p[a], y0 = p[a + 1], x1 = p[b], y1 = p[b + 1], x2 = p[e], y2 = p[e + 1], x3 = p[d], y3 = p[d + 1];
        if ((x2 - x0) * (y3 - y1) - (y2 - y0) * (x3 - x1) <= 0) continue;
        if ((x0 < 0 && x1 < 0 && x2 < 0 && x3 < 0) || (y0 < 0 && y1 < 0 && y2 < 0 && y3 < 0) || (x0 > W && x1 > W && x2 > W && x3 > W) || (y0 > H && y1 > H && y2 > H && y3 > H)) continue;
        corners[n++] = x0; corners[n++] = y0; corners[n++] = x1; corners[n++] = y1; corners[n++] = x2; corners[n++] = y2;
        corners[n++] = x0; corners[n++] = y0; corners[n++] = x2; corners[n++] = y2; corners[n++] = x3; corners[n++] = y3;
      }
    }
    if (!n) return;
    const g = getCard();
    ctx.globalAlpha = alpha;
    if (!g) {   // (slower, but the same)
      ctx.beginPath();
      for (let i = 0; i < n; i += 12) { ctx.moveTo(corners[i], corners[i + 1]); ctx.lineTo(corners[i + 2], corners[i + 3]); ctx.lineTo(corners[i + 4], corners[i + 5]); ctx.lineTo(corners[i + 10], corners[i + 11]); ctx.closePath(); }
      ctx.fillStyle = col; ctx.fill(); return;
    }
    const { cv, gl } = g, dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(W * dpr), h = Math.round(H * dpr), rgb = withAlpha(col, 1).match(/[\d.]+/g) || [255, 255, 255];
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(g.size, W, H); gl.uniform3f(g.col, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    gl.bufferData(gl.ARRAY_BUFFER, corners.subarray(0, n), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, n / 2);
    ctx.drawImage(cv, 0, 0, W, H);
  }
  // Its outline: the parts that are lit (1), those that aren't (0), or all of it (2)
  function edges(env, c, which) {
    const { ctx, P, E } = env, W = innerWidth + 8, H = innerHeight + 8, to = pen(ctx);
    for (const e of c.edge) {
      let last = null, on = false;
      for (let k = 0; k <= e.lit.length; k++) {
        const p = P.at(e.at[k * 3], e.at[k * 3 + 1], e.at[k * 3 + 2] * E), q = p[2] ? [p[0], p[1]] : null;
        if (k && last && q && (which === 2 || e.lit[k - 1] === which) && !((q[0] < -8 && last[0] < -8) || (q[1] < -8 && last[1] < -8) || (q[0] > W && last[0] > W) || (q[1] > H && last[1] > H))) {
          if (!on) to.move(last[0], last[1]);
          to.line(q[0], q[1]); on = true;
        } else on = false;
        last = q;
      }
    }
  }
  // What a picked unit's radar and eyes cover, plain to see: its radar lightly shaded where it
  // reaches the ground, with the shadows of the hills in it; its eyes a dotted circle. One on
  // its own has lines to what it's finding, by the game's own sums (sight.js)
  const LINKS = 12;   // at most, the nearest: a tank column would be nothing but lines
  function drawSight(env, o, alone) {
    const { ctx, t } = env, st = statsFor(o), s = ACMI.stateAt(o, t);
    if (!s || (o.destroyedAt !== null && o.destroyedAt <= t)) return;
    const col = app.colorOf(o === app.state.selected ? 'sel' : 'squad'), casing = casingOf(env), on = !st.radar || o.planTok || app.radarOn(o, t);
    const line = (w, a) => { ctx.strokeStyle = casing; ctx.lineWidth = w + 2; ctx.globalAlpha = a * 0.7; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = a; ctx.stroke(); };
    const name = (r, a, text) => { const lon = s.lon + r / DEG * Math.sin(a), lat = s.lat + r / DEG * Math.cos(a), p = env.P(lon, lat, gz(env, lon, lat)); if (p[2]) label(env, text, p[0], p[1] - 5, col); };
    if (st.radar) {
      const part = st.cone > 0 && st.cone < 180, h = (s.hdg || 0) * Math.PI / 180;
      if (on) {
        const c = coverOf(env, o, s, st, alone);
        // its edge: plain where it reaches, a hint of it where a hill's in the way
        ctx.beginPath(); edges(env, c, 0); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = alone ? 0.3 : 0.2; ctx.stroke();
        ctx.beginPath(); edges(env, c, 1); line(1.6, alone ? 0.85 : 0.6);
      } else {
        const c = coverOf(env, o, s, st, alone);
        ctx.setLineDash([3, 7]); ctx.beginPath(); edges(env, c, 2); line(1.2, 0.5); ctx.setLineDash([]);
      }
      if (alone) name(part ? st.radar * 0.45 : st.radar, part ? h : 0.6, on ? 'RADAR ' + fmtLen(st.radar) : 'RADAR OFF');
    }
    if (st.visual) {
      ctx.setLineDash([2, 5]); ring(env, s.lon, s.lat, st.visual); line(1.6, alone ? 0.85 : 0.5); ctx.setLineDash([]);
      if (alone) name(st.visual, st.radar ? 2.4 : 0.6, 'EYES ' + fmtLen(st.visual));
    }
    if (!alone || rec.isPlan) return;
    const a = env.P(s.lon, s.lat, env.unitZ(o, s));
    if (!a[2]) return;
    let n = 0;
    for (const { o: x, how } of app.finds(o, t).sees) {
      if (x.kind === 'building') continue;
      const q = ACMI.stateAt(x, t), b = q && env.P(q.lon, q.lat, env.unitZ(x, q));
      if (!b || !b[2]) continue;
      if (++n > LINKS) break;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]), f = d > 40 ? 14 / d : 0;   // (short of both units, so neither's under it)
      ctx.setLineDash(how === 1 ? [2, 5] : []); ctx.beginPath(); const to = pen(ctx); to.move(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); to.line(b[0] - (b[0] - a[0]) * f, b[1] - (b[1] - a[1]) * f);
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.5; ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // { radar, visual: metres; cone: degrees either side of its nose }: as the game has them
  // now (sight-table.js), or else by the game's older table of units
  function statsFor(o) {
    if (!('_stats' in o)) {
      const u = window.Sight && Sight.row(o.name), n = app.shownName(o), g = (n && Game.statsOf && Game.statsOf(n)) || null;
      o._stats = g && { radar: g.radar, visual: g.visual, cone: 360 };
      if (u) { o._stats = { radar: 0, visual: 0, cone: 360 }; for (const [eye, r] of u[4]) { if (eye) o._stats.visual = Math.max(o._stats.visual, eye[0]); if (r) { o._stats.radar = r[0]; o._stats.cone = r[5]; } } }
    }
    return o._stats;
  }

  // the analyst's own marks, one amber on every look, so they never pass for a road or a grid line
  // (a burnt orange on a light look's paper, where amber washes out)
  const inkOf = (env) => { const h = env.look.ui.bg || '#000', v = parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16); return v > 384 ? '#c04a00' : '#ffb02e'; };
  // a named colour for an arrow, as this look draws it
  function colourFor(env, c) {
    if (c === 'violet' || c === 'orange') return app.colorOf(dispOf(c), true);   // as the map draws that side
    return env ? inkOf(env) : '#ffb02e';
  }
  // a colour with an alpha, from #rgb, #rrggbb or rgb()
  function withAlpha(col, a) {
    let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(col || ''), r, g, b;
    if (m) { let h = m[1]; if (h.length === 3) h = h.replace(/./g, '$&$&'); r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); }
    else if ((m = /rgba?\(([^)]+)\)/.exec(col || ''))) [r, g, b] = m[1].split(',').map((v) => parseFloat(v));
    else return col;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  const casingOf = (env) => (inkOf(env) === '#c04a00' ? 'rgba(255,250,235,0.7)' : 'rgba(0,0,0,0.55)');
  // the picked line, arrow or zone: a soft glow along it in the colour a picked unit is
  // drawn in, and its points marked, so Delete's target is plain without looking like a
  // line of its own
  function drawPicked(env) {
    if (many().length && unitSig() !== pickSig) { setPicks([]); return; }   // other units picked since: let go
    if (!touched || !lines.includes(touched)) return;
    const { ctx, P } = env, sel = app.colorOf('sel', true);
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const L of many().length ? many() : [touched]) {
      ctx.beginPath(); groundPath(env, L.kind === 'zone' ? outline(L).concat([outline(L)[0]]) : curve(L.pts), 150);
      ctx.strokeStyle = sel; ctx.globalAlpha = 0.28; ctx.lineWidth = 9; ctx.stroke();
      if (L.kind !== 'zone') continue;
      ctx.globalAlpha = 1; ctx.fillStyle = sel;
      for (const p of L.pts) { const s = P(p[0], p[1], gz(env, p[0], p[1])); if (s[2]) ctx.fillRect(s[0] - 3.5, s[1] - 3.5, 7, 7); }
    }
    ctx.restore();
  }
  // Zones: an area washed in its colour, edged, and named at its top, as a briefing marks
  // airspace or a target area. While the tool's in use, its corners and the middles of its sides
  const tabs = new WeakMap();   // where each zone's name is on the screen
  function drawZones(env) {
    const { ctx, P } = env, shown = lines.filter((L) => L.kind === 'zone' && seen(L));
    const circle = zoneShape === 'circle', zd = zoneDrag;
    const live = zd && Math.hypot(zd.x1 - zd.x0, zd.y1 - zd.y0) > 2 ? (circle ? [[zd.x0, zd.y0], [zd.x1, zd.y1]] : [[zd.x0, zd.y0], [zd.x1, zd.y0], [zd.x1, zd.y1], [zd.x0, zd.y1]]).map(([x, y]) => app.unproject(x, y)) : null;
    if (live && live.every(Boolean)) shown.push(Object.assign({ pts: live.map((p) => [p.lng, p.lat]), kind: 'zone', color: axisColour, live: true }, circle ? { shape: 'circle' } : {}));
    if (!shown.length) return;
    ctx.save();
    for (const L of shown) {
      const ol = outline(L), col = colourFor(env, L.color), ring = ol.concat([ol[0]]);
      const part = Opening.reveal(ctx, L, () => ol.map((p) => P(p[0], p[1], gz(env, p[0], p[1]))));   // (a briefing's new ones, as they're drawn in)
      ctx.beginPath(); groundPath(env, ring, 300); ctx.closePath();
      ctx.fillStyle = withAlpha(col, 0.18); ctx.globalAlpha = 1; ctx.fill();
      ctx.strokeStyle = casingOf(env); ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = col; ctx.globalAlpha = 0.95; ctx.lineWidth = 2.2; ctx.setLineDash(L.live ? [6, 4] : []); ctx.stroke(); ctx.setLineDash([]);
      // its name: inside, centred just under its top, where the zone is wide enough there
      // on screen; else just above it, so a small zone isn't covered by its own name
      const ss = ol.map((p) => P(p[0], p[1], gz(env, p[0], p[1])));
      tabs.delete(L);
      if (L.name && ss.every((q) => q[2])) {
        const text = L.name.toUpperCase();
        ctx.font = env.type || env.look.label;
        const w = ctx.measureText(text).width, top = Math.min(...ss.map((q) => q[1])), bottom = Math.max(...ss.map((q) => q[1]));
        // a tab in the zone's colour, hung from its top edge, so the name reads over the map's own
        const H = 17 * (env.big || 1), tab = (x, y0) => {
          tabs.set(L, [x - w / 2 - 6, y0, x + w / 2 + 6, y0 + H]);
          ctx.globalAlpha = 0.9; ctx.fillStyle = col; ctx.fillRect(x - w / 2 - 6, y0, w + 12, H);
          ctx.globalAlpha = 1; ctx.fillStyle = (env.look.ui && env.look.ui.bg) || '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(text, x, y0 + H / 2 + 1); ctx.textBaseline = 'alphabetic';
        };
        const span = spanAt(ss, top + H + 1);
        if (span && span[1] - span[0] >= w + 24 && bottom - top >= 2 * H) tab((span[0] + span[1]) / 2, top + 1);
        else {
          const hi = ss.filter((q) => q[1] - top < 2), x = hi.reduce((a, q) => a + q[0], 0) / hi.length;
          tab(x, top - H);
        }
      }
      if (!L.live && handy(L)) {
        L.pts.forEach((p, i) => {
          const s = P(p[0], p[1], gz(env, p[0], p[1]));
          if (s[2]) { ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath(); ctx.rect(s[0] - 3.5, s[1] - 3.5, 7, 7); ctx.fill(); }
          if (L.shape === 'circle') return;   // a circle: its middle (moves it) and a point on its rim (sizes it)
          const m = side(L, i), sm = P(m[0], m[1], gz(env, m[0], m[1]));
          if (sm[2]) { ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sm[0], sm[1], 3.5, 0, Math.PI * 2); ctx.stroke(); }
        });
      }
      if (part) ctx.restore();
    }
    ctx.restore();
  }
  function drawLines(env) {
    const { ctx, P } = env;
    ctx.save();
    const shown = lines.filter(seen);
    const all = drawing && tool === 'pen' ? shown.concat([{ pts: drawing.pts.concat(pointer ? [pointer] : []), live: true }]) : shown;
    for (const L of all) {
      if (L.pts.length < 2 || L.kind) continue;
      const col = colourFor(env, L.live ? axisColour : L.color), c = curve(L.pts), part = Opening.reveal(ctx, L, () => c.map((p) => P(p[0], p[1], gz(env, p[0], p[1]))));
      ctx.beginPath(); groundPath(env, c, 150);
      ctx.strokeStyle = casingOf(env); ctx.globalAlpha = 1; ctx.lineWidth = 4.5; ctx.stroke();   // a casing, against what's under it
      ctx.strokeStyle = col; ctx.globalAlpha = 0.95; ctx.lineWidth = 2.2; ctx.stroke();
      // its length, at its end, and each stretch's while it's being worked on
      const end = L.pts[L.pts.length - 1], pe = P(end[0], end[1], gz(env, end[0], end[1]));
      if (pe[2]) label(env, fmtLen(lengthOf(c)), pe[0] + 8, pe[1] - 8, col, 'left');
      if (L.live || handy(L)) {
        L.pts.forEach((p, i) => {
          const s = P(p[0], p[1], gz(env, p[0], p[1]));
          if (!s[2]) return;
          ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s[0], s[1], 4, 0, Math.PI * 2); ctx.fill();
          if (i + 1 < L.pts.length && !L.live) {
            const m = mid(L, i), sm = P(m[0], m[1], gz(env, m[0], m[1]));
            if (sm[2]) { ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sm[0], sm[1], 3.5, 0, Math.PI * 2); ctx.stroke(); }
          }
        });
      }
      if (part) ctx.restore();
    }
    ctx.restore();
  }
  // An end of a measure where it is now: a unit where it flies (or stood), a spot on the ground
  function endAt(env, e) {
    if (e.o) {
      const st = app.knownAt(e.o, env.t);
      if (!st) return null;
      return { ll: [st.lon, st.lat], alt: st.alt || 0, st, s: env.P(st.lon, st.lat, env.unitZ(e.o, st)), o: e.o };
    }
    const g = env.gh ? env.gh(e.p[0], e.p[1]) : 0;
    return { ll: e.p, alt: Math.max(0, g || 0), s: env.P(e.p[0], e.p[1], gz(env, e.p[0], e.p[1])) };
  }
  // Between any two ends, live: how far, which way; between units also how fast they
  // close and the height between them; from a unit, how long it takes at its speed
  function drawMeasure(env) {
    if (!measure) return;
    const B = measure.b || (tool === 'measure' ? (hover && hover !== measure.a.o ? { o: hover } : pointer ? { p: pointer } : null) : null);
    if (!B) return;
    drawSpan(env, endAt(env, measure.a), endAt(env, B), inkOf(env), measure.b ? [9, 4] : [4, 4], null);
  }
  // You to your wingman, whichever aircraft each of you is in: the same readout, in
  // the squadron's colour, for as long as you're both up
  function drawWing(env) {
    const w = app.wingPair && app.wingPair(env.t);
    if (!w) return;
    drawSpan(env, endAt(env, { o: w[0] }), endAt(env, { o: w[1] }), app.colorOf('squad', true), [12, 3, 2, 3], 'WINGMAN');
  }
  function drawSpan(env, A, E, col, dash, title) {
    if (!A || !E || !A.s[2] || !E.s[2]) return;
    const { ctx } = env, units = !!(A.o || E.o);
    ctx.save();
    const path = () => { ctx.beginPath(); if (units) { const to = pen(ctx); to.move(A.s[0], A.s[1]); to.line(E.s[0], E.s[1]); } else groundPath(env, [A.ll, E.ll], 150); };
    ctx.setLineDash([]); path(); ctx.strokeStyle = casingOf(env); ctx.lineWidth = 4; ctx.stroke();
    ctx.setLineDash(dash); path(); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke(); ctx.setLineDash([]);
    for (const p of [A, E]) { ctx.beginPath(); ctx.arc(p.s[0], p.s[1], p.o ? 6 : 3.5, 0, Math.PI * 2); if (p.o) { ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); } }
    const flat = metres(A.ll, E.ll), dz = E.alt - A.alt;
    const d = A.o && E.o ? Math.hypot(flat, dz) : flat;
    const out = [(title ? title + ' · ' : '') + fmtLen(d) + ' · ' + fmtBrg(bearingOf(A.ll, E.ll))];
    if (app.gridRef && !(A.o && E.o)) out.push(app.gridRef(A.ll) + ' → ' + app.gridRef(E.ll));
    if (A.o && E.o) {
      const a0 = ACMI.stateAt(A.o, env.t - 1), b0 = ACMI.stateAt(E.o, env.t - 1);
      if (a0 && b0) {
        const close = Math.hypot((b0.lon - a0.lon) * DEG, (b0.lat - a0.lat) * DEG, (b0.alt || 0) - (a0.alt || 0)) - d;
        if (Math.abs(close) > 1) out.push((close > 0 ? 'CLOSING ' : 'OPENING ') + app.fmtSpd(Math.abs(close)).toUpperCase());
      }
      if (Math.abs(dz) > 15) out.push(String((E.o.pilot && E.o.pilot.name) || app.shownName(E.o) || 'IT').toUpperCase() + ' ' + app.fmtAlt(Math.abs(dz)).toUpperCase() + (dz > 0 ? ' HIGHER' : ' LOWER'));
    } else {
      // how long to get there: at the speed of the unit at one end, or else the selected one's
      const mover = A.o ? A.st : E.o ? E.st : (app.state.selected && ACMI.stateAt(app.state.selected, env.t));
      if (mover && mover.spd > 30) out.push(fmtTime(d / mover.spd) + ' AT ' + app.fmtSpd(mover.spd).toUpperCase() + (A.o || E.o ? '' : ' (SELECTED)'));
    }
    const mx = (A.s[0] + E.s[0]) / 2, my = (A.s[1] + E.s[1]) / 2;
    out.forEach((l, i) => label(env, l, mx + 10, my + 4 + i * 15, col, 'left'));
    ctx.restore();
  }

  // ---------- axis arrows ----------
  // An arrow's width factors, kept in step with its points as one is put in (the
  // middle of its neighbours') or taken out; all 1 again, none kept
  function widths(L, i, del, add) {
    if (!L.w) return;
    if (del) L.w.splice(i, del);
    if (add) L.w.splice(i, 0, ((L.w[i - 1] || 1) + (L.w[i] || 1)) / 2);
    if (L.w.length !== L.pts.length || L.w.every((v) => v === 1)) delete L.w;
  }
  // A broad arrow for a direction of approach, as on a planning map. It runs along the
  // same smooth curve as a drawn line (bend it the same way), widening from its tail to
  // the head, which points along the curve's last stretch. It floats flat above the
  // highest ground under it (on the ground itself in the flat looks), with its outline
  // laid faintly on the ground below.
  // Its width is by its length; each of its points can make it wider or narrower there
  // (ws: a factor for each, 1 when not given), blending from one point to the next, the
  // head as wide as its tip's.
  function axisShape(pts, ws) {
    const c = curve(pts), m = c.map((p) => [p[0] * DEG, p[1] * DEG]);
    const cum = [0];
    for (let i = 1; i < m.length; i++) cum.push(cum[i - 1] + Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]));
    const L = cum[cum.length - 1];
    if (L < 1) return null;
    const k = ws && ws.length === pts.length ? ws : null;
    const at = pts.map((_, i) => cum[pts.length < 3 ? i : i * 16]);   // each point's way along the curve (see curve())
    const scale = (d) => {
      if (!k) return 1;
      let i = 0;
      while (i + 2 < at.length && d > at[i + 1]) i++;
      const f = Math.max(0, Math.min(1, (d - at[i]) / ((at[i + 1] - at[i]) || 1)));
      return k[i] + (k[i + 1] - k[i]) * f;
    };
    const kt = k ? k[k.length - 1] : 1;
    const w = Math.min(Math.max(L * 0.085, 150), 4000), hl = Math.min(L * 0.38, w * 3.4 * kt), hw = w * 2.3 * kt, tw = w * 0.65;
    const neckAt = L - hl, tip = m[m.length - 1];
    // the curve up to the neck, and the point there
    const spine = [];
    for (let i = 0; i < m.length; i++) {
      if (cum[i] < neckAt) { spine.push([m[i], cum[i]]); continue; }
      const f = (neckAt - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      spine.push([[m[i - 1][0] + (m[i][0] - m[i - 1][0]) * f, m[i - 1][1] + (m[i][1] - m[i - 1][1]) * f], neckAt]);
      break;
    }
    const neck = spine[spine.length - 1][0];
    let hx = tip[0] - neck[0], hy = tip[1] - neck[1]; const hn = Math.hypot(hx, hy) || 1; hx /= hn; hy /= hn;
    const left = [], right = [];
    spine.forEach(([p, d], i) => {
      // the shaft's sideways direction: across the curve, turning to the head's at the neck
      let tx, ty;
      if (i === spine.length - 1) { tx = hx; ty = hy; }
      else { const q = spine[i + 1][0], o = spine[Math.max(0, i - 1)][0]; tx = q[0] - o[0]; ty = q[1] - o[1]; const n = Math.hypot(tx, ty) || 1; tx /= n; ty /= n; }
      const half = (tw + (w - tw) * (d / (neckAt || 1))) * scale(d);
      left.push([p[0] - ty * half, p[1] + tx * half]); right.push([p[0] + ty * half, p[1] - tx * half]);
    });
    const out = left.concat([[neck[0] - hy * hw, neck[1] + hx * hw], tip, [neck[0] + hy * hw, neck[1] - hx * hw]], right.reverse());
    return { pts: out.map((p) => [p[0] / DEG, p[1] / DEG]), tipAt: left.length + 1, back: [neck[0] - hx, neck[1] - hy].map((v) => v / DEG), neck: [neck[0] / DEG, neck[1] / DEG] };
  }
  function axisHeight(env, shape) {
    if (!env.raised || !shape) return 0;
    let top = 0;
    const p = shape.pts;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], n = Math.min(6, 1 + Math.ceil(metres(a, b) / 1500));
      for (let s = 0; s < n; s++) top = Math.max(top, env.gh(a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n) || 0);
    }
    return (top + 600) * env.E;
  }
  let lastEnv = null;
  function axisZ(L) {
    if (edit && edit.line === L && edit.z !== null) return edit.z;
    return lastEnv ? axisHeight(lastEnv, axisShape(L.pts, L.w)) : 0;
  }
  // where a point of a line or arrow is on the screen (an arrow's at the height it floats)
  function nodeScreen(L, p) { return L.kind === 'axis' ? app.P()(p[0], p[1], axisZ(L)) : screenOf(p[0], p[1]); }
  // the spot at height z (map metres, as drawn) under a point on the screen
  function atHeight(x, y, z) {
    const g = app.unproject(x, y);
    if (!g) return null;
    let lon = g.lng, lat = g.lat;
    const P = app.P(), h = 1e-4;
    for (let k = 0; k < 6; k++) {
      const p = P(lon, lat, z), dx = x - p[0], dy = y - p[1];
      if (Math.hypot(dx, dy) < 0.3) break;
      const px = P(lon + h, lat, z), py = P(lon, lat + h, z);
      const a = (px[0] - p[0]) / h, b = (py[0] - p[0]) / h, c = (px[1] - p[1]) / h, d = (py[1] - p[1]) / h, det = a * d - b * c;
      if (!det) break;
      lon += (d * dx - b * dy) / det; lat += (a * dy - c * dx) / det;
    }
    return [lon, lat];
  }
  // the picker's swatches in this look's colours (kept up as the look changes)
  const SIDE = { violet: 'BDF', orange: 'PALA' };
  function swatches(env) {
    const at = [$('axispick'), $('drawbar')].filter((x) => x && !x.hidden);
    if (!at.length) return;
    const named = { blue: 'Friendly (yours)', red: 'Hostile (theirs)' };
    for (const b of at.flatMap((x) => [...x.querySelectorAll('button[data-c]')])) {
      if (b.dataset.c !== 'ink') { const d = dispOf(b.dataset.c); b.title = named[d] ? named[d] + ': ' + SIDE[b.dataset.c] : SIDE[b.dataset.c] + '\'s colour'; }
      const c = colourFor(env, b.dataset.c); if (b.firstChild.dataset.c !== c) { b.firstChild.style.background = c; b.firstChild.dataset.c = c; } }
  }
  function drawAxes(env) {
    lastEnv = env;
    swatches(env);
    const list = lines.filter((L) => L.kind === 'axis' && seen(L));
    if (drawing && tool === 'axis' && pointer && metres(drawing.pts[0], pointer) > 50) list.push({ pts: [drawing.pts[0], pointer], kind: 'axis', live: true });
    if (!list.length && !(drawing && tool === 'axis')) return;
    const { ctx, P } = env, casing = casingOf(env);
    ctx.save();
    for (const L of list) {
      const col = colourFor(env, L.live ? axisColour : L.color);
      const shape = axisShape(L.pts, L.w);
      if (!shape) continue;
      const z = edit && edit.line === L && edit.z !== null ? edit.z : axisHeight(env, shape);
      const pts = shape.pts.map((p) => P(p[0], p[1], z));
      if (pts.some((p) => !p[2])) continue;
      const part = Opening.reveal(ctx, L, () => [P(L.pts[0][0], L.pts[0][1], z)].concat(pts));
      if (z > 0) {   // its shadow on the ground, and a drop line from the tip
        ctx.setLineDash([3, 4]); ctx.beginPath(); groundPath(env, shape.pts.concat([shape.pts[0]]), 300);
        ctx.strokeStyle = col; ctx.globalAlpha = 0.25; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
        const tipG = L.pts[L.pts.length - 1], h = P(tipG[0], tipG[1], gz(env, tipG[0], tipG[1])), t = pts[shape.tipAt];
        if (h[2]) { ctx.beginPath(); ctx.moveTo(t[0], t[1]); ctx.lineTo(h[0], h[1]); ctx.stroke(); }
      }
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
      const tail = P(L.pts[0][0], L.pts[0][1], z), tip = pts[shape.tipAt];
      const g = ctx.createLinearGradient(tail[0], tail[1], tip[0], tip[1]);
      g.addColorStop(0, withAlpha(col, 0.06)); g.addColorStop(1, withAlpha(col, L.live ? 0.3 : 0.45));
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fill();
      ctx.lineJoin = 'round'; ctx.strokeStyle = casing; ctx.lineWidth = 4.5; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.globalAlpha = L.live ? 0.7 : 1; ctx.stroke();
      // which way it comes in: the head's bearing, by the tail
      label(env, (L.name ? L.name.toUpperCase() + ' · ' : '') + 'AXIS ' + fmtBrg(bearingOf(shape.neck, L.pts[L.pts.length - 1])), tail[0], tail[1] + 18, col);
      if (!L.live && handy(L)) {   // its points, and the middles to bend it by
        L.pts.forEach((p, i) => {
          const s = P(p[0], p[1], z);
          ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s[0], s[1], 4.5, 0, Math.PI * 2); ctx.fill();
          if (L === touched) { const on = nodePick === i; ctx.strokeStyle = col; ctx.lineWidth = on ? 2.4 : 1.4; ctx.beginPath(); ctx.arc(s[0], s[1], on ? 10 : 8, 0, Math.PI * 2); ctx.stroke(); }
          if (i + 1 < L.pts.length) { const m = mid(L, i), sm = P(m[0], m[1], z); ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(sm[0], sm[1], 4, 0, Math.PI * 2); ctx.stroke(); }
        });
      }
      if (part) ctx.restore();
    }
    if (drawing && tool === 'axis') { const s = P(drawing.pts[0][0], drawing.pts[0][1], gz(env, drawing.pts[0][0], drawing.pts[0][1])); if (s[2]) { ctx.globalAlpha = 1; ctx.fillStyle = colourFor(env, axisColour); ctx.beginPath(); ctx.arc(s[0], s[1], 4.5, 0, Math.PI * 2); ctx.fill(); } }
    ctx.restore();
  }

  window.Tools = { listed: rowsFor, allPlaces: () => placesOf(objectives.flatMap((o) => o.ids), null, app.state.t), listsAny: () => !!mission && objectives.concat(goals).some((o) => !secret(o)), pen, forHighlights, placesOf, init, setRecording, draw, click, cursor, key, active, aimAt, unlight: () => { const had = lit.size > 0; if (had) light(null); return had; }, stop: () => { stop(); touched = null; if (lit.size) light(null); mark(); }, tool: () => tool, seen, fmtLen, fmtBrg, toggleBrief, opts, show, lines: () => lines,
    recolour, rename: () => rename(), nameOf, colour: (c) => (lastEnv ? colourFor(lastEnv, c) : ''), picked, pickAt, over, dropPicked, letGo: () => { if (touched) setPicks([]); }, saveLines: () => save(), stepChanged, skyTurn, skyNow, skyFirst: () => (mission && mission.env) || null, skyBits, markOf, objectives: () => objectives, mission: () => mission };
})();
