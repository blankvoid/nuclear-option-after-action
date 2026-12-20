/* The mission a recording is of, drawn over the map, with its briefing in a panel; and
 * the tools for looking at a fight: a ruler, a tape between two units, drawn lines
 * that bend into curves, range rings and radar ranges.
 *
 * The app hands over what it draws with each frame (Tools.draw), and asks first about
 * clicks, drags and keys (Tools.click, Tools.key, and its own listeners here), so a
 * tool in use takes the mouse and the map doesn't pan under it.
 *
 * window.Tools = { init(app), setRecording(rec, map, mission), draw(env, under), click(x, y, near), key(e), active() }
 */
(function () {
  'use strict';

  const DEG = 111319.49;
  // Which side each of the game's factions flies for, in a recording's colours
  // (checked against both test recordings: every mission unit started where it says)
  const FACTION_SIDE = { Boscali: 'violet', Primeva: 'orange' };
  const PLUMBING = new Set(['None', 'WaitSeconds', 'CompleteOtherObjective', 'DialogueBox']);

  let app = null;          // { map, state, store, colorOf(side), fmt*, select, gh, heightE, shownName, ... }
  let rec = null, mission = null, tmap = null;
  let objectives = [];     // shown ones, deduplicated, with their spots placed: { name, type, faction, spots: [{ lon, lat, r, o }] }
  let routes = [], bases = [];
  const $ = (id) => document.getElementById(id);

  // ---------- setting up ----------
  function init(a) {
    app = a;
    Object.assign(show, app.store.get('missionShow', {}));
    opts.rings = !!app.store.get('tool.rings', false); opts.radar = !!app.store.get('tool.radar', false);
    const rail = document.createElement('div');
    rail.id = 'toolrail'; rail.className = 'panel';
    document.body.appendChild(rail);
    const brief = document.createElement('div');
    brief.id = 'brief'; brief.className = 'panel'; brief.hidden = true;
    document.body.appendChild(brief);
    const hint = document.createElement('div');
    hint.id = 'toolhint';
    document.body.appendChild(hint);
    buildMenu();
    rail.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; app.closeMenus(); pick(b.dataset.v); b.blur(); };
    listen();
  }
  // the icon pane down the left: [what it is, its name, its key, its icon (20×20, drawn in the look's colour)], '-' a gap between groups
  const TOOLS = [
    ['ruler', 'Ruler', 'S', '<path d="M2.5 14.5 14.5 2.5l3 3-12 12z"/><path d="M5.5 11.5l1.6 1.6M8 9l2.2 2.2M10.5 6.5l1.6 1.6M13 4l2.2 2.2"/>'],
    ['tape', 'Tape: from the selected unit to another', 'A', '<circle cx="4" cy="16" r="2.2"/><circle cx="16" cy="4" r="2.2"/><path d="M5.8 14.2 14.2 5.8" stroke-dasharray="2.2 2"/>'],
    ['pen', 'Lines and curves', 'P', '<path d="M3 16C6 4 13 17 17 4"/><circle cx="3" cy="16" r="1.6" fill="currentColor"/><circle cx="17" cy="4" r="1.6" fill="currentColor"/><circle cx="10" cy="10.3" r="1.6"/>'],
    '-',
    ['rings', 'Range rings about the selected unit', 'I', '<circle cx="10" cy="10" r="2.2"/><circle cx="10" cy="10" r="5"/><circle cx="10" cy="10" r="8"/>'],
    ['radar', 'Radar and visual ranges', 'E', '<path d="M10 10 16.5 4.5"/><path d="M2 10a8 8 0 0 1 16 0" /><path d="M5.5 10a4.5 4.5 0 0 1 9 0"/><circle cx="10" cy="10" r="1.3" fill="currentColor"/><path d="M3 15h14"/>'],
    '-',
    ['brief', 'Mission briefing and objectives', 'B', '<path d="M4.5 2.5h8l3 3v12h-11z"/><path d="M7 8h6M7 11h6M7 14h4"/>'],
    '-',
    ['clear', 'Clear the ruler, tape and lines', 'X', '<path d="M3.5 5.5h13M8 5.5V3.5h4v2M5 5.5l1 11.5h8l1-11.5"/><path d="M8.5 8.5v6M11.5 8.5v6"/>'],
  ];
  function buildMenu() {
    $('toolrail').innerHTML = TOOLS.map((x) => x === '-' ? '<hr>' :
      '<button data-v="' + x[0] + '" title="' + x[1] + ' (' + x[2] + ')"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' + x[3] + '</svg><kbd>' + x[2] + '</kbd></button>').join('');
    mark();
  }
  function mark() {
    for (const b of $('toolrail').querySelectorAll('button')) {
      const v = b.dataset.v;
      b.classList.toggle('on', v === tool || (v === 'rings' && opts.rings) || (v === 'radar' && opts.radar) || (v === 'brief' && !$('brief').hidden));
      if (v === 'brief') b.disabled = !mission;
    }
    if (app.map.doubleClickZoom) app.map.doubleClickZoom[tool === 'pen' ? 'disable' : 'enable']();   // a double-click ends a line there
    hint();
  }

  // ---------- the recording's mission ----------
  function setRecording(r, m, mis) {
    rec = r; tmap = m; mission = mis;
    ruler = null; tape = null; drawing = null; edit = null;
    lines = load();
    objectives = []; routes = []; bases = [];
    if (mission) place();
    renderBrief();
    if (!mission) $('brief').hidden = true;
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
    const mapTarget = (key) => (tmap && tmap.targets || []).find((t) => t.key === key);
    const baseNamed = (n) => {
      const b = mission.bases.find((x) => x.id === n || x.name === n);
      if (b && b.at) return { x: b.at[0], z: b.at[1], r: b.r, name: b.name };
      const mb = tmap && (tmap.bases || []).find((x) => x.name === n);
      return mb ? { x: mb.x, z: mb.z, r: 1000, name: mb.name } : null;
    };
    const seen = new Map();
    for (const ob of mission.objectives) {
      if (PLUMBING.has(ob.type)) continue;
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
      const key = [ob.name.toLowerCase(), ob.faction, ob.type].join('|');
      let into = seen.get(key);
      if (!into) { into = { name: tidy(ob.name), type: ob.type, faction: ob.faction, hidden: true, score: ob.score, spots: [], at: new Set() }; seen.set(key, into); objectives.push(into); }
      into.hidden = into.hidden && ob.hidden;
      for (const sp of spots) {
        const k = Math.round(sp.lon * 1e5) + ':' + Math.round(sp.lat * 1e5);
        if (!into.at.has(k)) { into.at.add(k); into.spots.push(sp); }
      }
    }
    // shown ones first, then yours (the recording's author's side) before theirs
    const mine = rec.player ? Object.keys(FACTION_SIDE).find((f) => FACTION_SIDE[f] === rec.player.side) : null;
    const rank = (o) => (o.hidden ? 4 : 0) + (o.faction === mine ? 0 : o.faction ? 2 : 1);
    objectives.sort((a, b) => rank(a) - rank(b));
    bases = mission.bases.filter((b) => b.at && b.r > 0).map((b) => ({ lon: b.at[0] / DEG, lat: b.at[1] / DEG, r: b.r, faction: b.faction, name: b.name, capturable: b.capturable }));
    routes = mission.routes.map((r) => ({ faction: r.faction, type: r.type, kind: r.kind, pts: r.pts.map((p) => [p[0] / DEG, p[1] / DEG]) }));
  }
  function firstState(o) { return ACMI.stateAt(o, o.t0); }
  function tidy(n) { return String(n || '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim(); }
  const TYPE_SAY = {
    DestroyUnits: 'DESTROY', SpotUnit: 'SPOT', CaptureAirbase: 'CAPTURE', ReachUnits: 'REACH', ReachWaypoints: 'REACH',
    Position: 'REACH', FactionScore: 'SCORE', SuccessfulSortie: 'RETURN SAFELY', Objective: 'OBJECTIVE',
  };
  // "DESTROY · TBM LAUNCHERS", not "DESTROY · DESTROY TBM LAUNCHERS"
  function say(ob) {
    const verb = TYPE_SAY[ob.type] || ob.type.toUpperCase();
    let n = (ob.name || '').toUpperCase().replace(/^(DESTROY|CAPTURE|SPOT|REACH)\s+/, '');
    if (!n || /^(AIRBASE|FACTION ?SCORE)$/.test(n)) return verb;
    return verb + ' · ' + n;
  }
  function sideOfFaction(f) { return FACTION_SIDE[f] || 'neutral'; }
  // the colour the app draws that side in now (blue for yours, red for theirs)
  function factionColour(f) {
    const side = sideOfFaction(f), o = rec && rec.objects.find((x) => x.side === side && x.disp);
    return app.colorOf((o && o.disp) || side, true);   // the side's full colour: the mission's marks are few and should read
  }
  // How an objective stands at time t, from the recording, where it can be told
  function standing(ob, t) {
    const units = ob.spots.filter((s) => s.o);
    if ((ob.type === 'DestroyUnits') && units.length) {
      const gone = units.filter((s) => s.o.destroyedAt !== null && s.o.destroyedAt <= t).length;
      return gone + ' OF ' + units.length + ' DESTROYED';
    }
    if (ob.type === 'CaptureAirbase') return ob.spots.length + (ob.spots.length === 1 ? ' BASE' : ' BASES');
    if (ob.type === 'FactionScore' && ob.score) return 'TO ' + ob.score + ' POINTS';
    return '';
  }

  // ---------- the briefing panel (B) ----------
  const show = { objectives: true, bases: true, routes: false, hidden: false };
  function renderBrief() {
    const el = $('brief');
    if (!mission) { el.innerHTML = ''; return; }
    const e = mission.env || {}, bits = [];
    if (typeof e.time === 'number') bits.push(String(Math.floor(e.time)).padStart(2, '0') + ':' + String(Math.round((e.time % 1) * 60)).padStart(2, '0') + ' LOCAL');
    if (e.cloud) bits.push('CLOUD ' + app.fmtAlt(e.cloud).toUpperCase());
    if (e.wind) bits.push('WIND ' + String(Math.round(e.windFrom || 0)).padStart(3, '0') + '° ' + (app.state.imperial ? Math.round(e.wind * 1.94384) + ' KT' : Math.round(e.wind) + ' M/S'));
    else bits.push('NO WIND');
    const list = objectives.filter((o) => show.hidden || !o.hidden);
    el.innerHTML =
      '<h2>MISSION // ' + esc(mission.name.toUpperCase()) + '</h2>' +
      '<div class="cond">' + bits.join(' · ') + '</div>' +
      (mission.description ? '<p class="desc">' + esc(mission.description) + '</p>' : '') +
      '<h3>OBJECTIVES</h3><ol class="obj">' +
      (list.length ? list.map((o, i) => '<li data-i="' + objectives.indexOf(o) + '" title="Click to see it on the map"><i style="background:' + factionColour(o.faction) + '"></i><b>' +
        esc(say(o)) + '</b><span class="st" data-st="' + objectives.indexOf(o) + '"></span>' +
        '<small>' + esc((o.faction || 'BOTH').toUpperCase() + (o.hidden ? ' · HIDDEN' : '')) + '</small></li>').join('') : '<li class="none">NONE THAT SHOW ON THE MAP</li>') +
      '</ol>' +
      '<div class="show">' + [['objectives', 'OBJECTIVES'], ['bases', 'CAPTURE RINGS'], ['routes', 'UNIT ROUTES'], ['hidden', 'HIDDEN ONES']]
        .map(([k, t]) => '<label><input type="checkbox" data-k="' + k + '"' + (show[k] ? ' checked' : '') + '> ' + t + '</label>').join('') + '</div>' +
      (mission.messages.length ? '<details><summary>MESSAGES THE MISSION CAN SHOW (' + mission.messages.length + ')</summary><ul>' + mission.messages.slice(0, 80).map((m) => '<li>' + esc(m) + '</li>').join('') + '</ul></details>' : '') +
      '<p class="src">From the mission as your game ships it. Whether an objective was met isn’t in the recording; losses are counted from it.</p>';
    for (const li of el.querySelectorAll('ol.obj li[data-i]')) li.onclick = () => goTo(objectives[+li.dataset.i]);
    for (const c of el.querySelectorAll('.show input')) c.onchange = () => { show[c.dataset.k] = c.checked; app.store.set('missionShow', show); if (c.dataset.k === 'hidden') renderBrief(); };
    updateBrief(true);
  }
  function updateBrief(force) {
    if ($('brief').hidden && !force) return;
    for (const s of $('brief').querySelectorAll('.st')) {
      const ob = objectives[+s.dataset.st], v = ob ? standing(ob, app.state.t) : '';
      if (s.textContent !== v) s.textContent = v;
    }
  }
  function goTo(ob) {
    const pts = ob.spots.map((s) => (s.o && ACMI.stateAt(s.o, app.state.t)) || s).filter((p) => p && typeof p.lon === 'number');
    if (!pts.length) return;
    if (pts.length === 1) { app.map.easeTo({ center: [pts[0].lon, pts[0].lat], zoom: Math.max(app.map.getZoom(), 12), duration: 700 }); return; }
    const lo = [Math.min(...pts.map((p) => p.lon)), Math.min(...pts.map((p) => p.lat))], hi = [Math.max(...pts.map((p) => p.lon)), Math.max(...pts.map((p) => p.lat))];
    app.map.fitBounds([lo, hi], { padding: 140, duration: 700, maxZoom: 13, bearing: app.map.getBearing(), pitch: app.map.getPitch() });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function toggleBrief() {
    if (!mission) { app.say('NO MISSION FOUND FOR THIS RECORDING'); return; }
    $('brief').hidden = !$('brief').hidden;
    if (!$('brief').hidden) renderBrief();
    mark();
  }

  // ---------- tools ----------
  let tool = null;                 // 'ruler' | 'tape' | 'pen' | null
  const opts = { rings: false, radar: false };
  let ruler = null;                // { a: [lon, lat], b: [lon, lat] | null }
  let tape = null;                 // { a: object, b: object | null }
  let lines = [];                  // [{ pts: [[lon, lat], ...] }]
  let drawing = null;              // the line being drawn: { pts }
  let edit = null;                 // a node being dragged: { line, i, insert }
  let pointer = null;              // [lon, lat] under the mouse
  const RINGS_KM = [5, 10, 20, 40];

  function pick(v) {
    if (v === 'brief') return toggleBrief();
    if (v === 'clear') { if (lines.length || ruler || tape) { lines = []; drawing = null; ruler = null; tape = null; save(); app.say('DRAWINGS CLEARED'); } mark(); return; }
    if (v === 'rings' || v === 'radar') { opts[v] = !opts[v]; app.store.set('tool.' + v, opts[v]); mark(); return; }
    if (tool === v) { stop(); return; }
    stop(); tool = v;
    if (v === 'tape' && app.state.selected) tape = { a: app.state.selected, b: null };
    mark();
  }
  function stop() {
    if (drawing && drawing.pts.length > 1) { lines.push(drawing); save(); }
    drawing = null; tool = null; edit = null;
    if (ruler && !ruler.b) ruler = null;
    if (tape && !tape.b) tape = null;
    mark();
  }
  function active() { return !!tool; }
  function hint() {
    const h = $('toolhint');
    const say = {
      ruler: 'RULER · CLICK TWO POINTS · S OR ESC TO STOP',
      tape: tape && tape.a ? 'TAPE · CLICK A SECOND UNIT · A OR ESC TO STOP' : 'TAPE · CLICK A UNIT, THEN ANOTHER · A OR ESC TO STOP',
      pen: drawing ? 'LINES · CLICK TO ADD POINTS · DOUBLE-CLICK OR ENTER TO FINISH · BACKSPACE TAKES THE LAST' :
        'LINES · CLICK TO START ONE · DRAG A POINT TO MOVE IT, A MIDDLE TO BEND IT · DOUBLE-CLICK A POINT TO REMOVE IT · P OR ESC TO STOP',
    }[tool];
    h.textContent = say || '';
    h.hidden = !say;
  }
  function key(e) {
    const k = e.key;
    if (k === 'Escape' && tool) { stop(); return true; }
    if (k === 'Escape' && (ruler || tape)) { ruler = null; tape = null; return true; }
    if (tool === 'pen' && drawing && (k === 'Enter')) { stop(); tool = 'pen'; mark(); return true; }
    if (tool === 'pen' && drawing && k === 'Backspace') { drawing.pts.pop(); if (!drawing.pts.length) drawing = null; hint(); e.preventDefault(); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const m = { s: 'ruler', a: 'tape', p: 'pen', i: 'rings', e: 'radar', b: 'brief', x: 'clear' }[k.toLowerCase()];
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
      L.pts.forEach((p, i) => { const s = screenOf(p[0], p[1]); const d = Math.hypot(s[0] - x, s[1] - y); if (s[2] && d < bd) { bd = d; best = { line: L, i }; } });
      for (let i = 0; i + 1 < L.pts.length; i++) {   // the middles of its stretches, to bend them
        const m = mid(L, i), s = screenOf(m[0], m[1]), d = Math.hypot(s[0] - x, s[1] - y);
        if (s[2] && d < bd) { bd = d; best = { line: L, i: i + 1, insert: m }; }
      }
    }
    return best;
  }
  function listen() {
    const c = app.map.getCanvasContainer();
    c.addEventListener('mousedown', (e) => {
      if (tool !== 'pen' || e.button !== 0 || drawing) return;
      const r = app.map.getCanvas().getBoundingClientRect(), hit = nearNode(e.clientX - r.left, e.clientY - r.top);
      if (!hit) return;
      if (hit.insert) hit.line.pts.splice(hit.i, 0, hit.insert.slice());
      edit = { line: hit.line, i: hit.i, moved: false };
      e.preventDefault(); e.stopPropagation();
    }, true);
    addEventListener('mousemove', (e) => {
      if (!rec) return;
      pointer = ground(e);
      if (edit && pointer) { edit.line.pts[edit.i] = pointer; edit.moved = true; }
    });
    addEventListener('mouseup', () => { if (edit) { save(); edit.justDragged = edit.moved; lastEdit = edit; edit = null; } });
    c.addEventListener('dblclick', (e) => {
      if (tool !== 'pen') return;
      e.preventDefault(); e.stopPropagation();
      if (drawing) { stop(); tool = 'pen'; mark(); return; }
      const r = app.map.getCanvas().getBoundingClientRect(), hit = nearNode(e.clientX - r.left, e.clientY - r.top);
      if (hit && !hit.insert) {
        hit.line.pts.splice(hit.i, 1);
        if (hit.line.pts.length < 2) lines.splice(lines.indexOf(hit.line), 1);
        save();
      }
    }, true);
  }
  let lastEdit = null;
  // A click on the map: true when a tool took it
  function click(e, near) {
    if (!tool) return false;
    const at = ground(e);
    if (tool === 'ruler') {
      if (!at) return true;
      if (!ruler || ruler.b) ruler = { a: at, b: null };
      else ruler.b = at;
      return true;
    }
    if (tool === 'tape') {
      if (!near) return true;
      if (!tape || tape.b || !tape.a) tape = { a: near, b: null };
      else if (near !== tape.a) tape.b = near;
      hint();
      return true;
    }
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
  function storeKey() { return 'lines.' + (rec ? (rec.meta.Title || '') + '@' + (rec.meta.RecordingTime || rec.meta.ReferenceTime || '') : ''); }
  function save() { if (rec) app.store.set(storeKey(), lines.map((L) => ({ pts: L.pts.map((p) => [+p[0].toFixed(6), +p[1].toFixed(6)]) }))); }
  function load() { const v = app.store.get(storeKey(), []); return Array.isArray(v) ? v.filter((L) => L && Array.isArray(L.pts) && L.pts.length > 1) : []; }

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
    drawRanges(env);
    drawLines(env);
    drawRuler(env);
    drawTape(env);
    updateBrief(false);
  }
  const gz = (env, lon, lat) => (env.raised ? env.gh(lon, lat) * env.E : 0);
  // a path along the ground, following its rise and fall
  function groundPath(env, pts, step) {
    const { ctx, P } = env;
    let first = true;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const n = b ? Math.max(1, Math.ceil(metres(a, b) / (step || 400))) : 1;
      for (let s = 0; s < n; s++) {
        const lon = b ? a[0] + (b[0] - a[0]) * s / n : a[0], lat = b ? a[1] + (b[1] - a[1]) * s / n : a[1];
        const p = P(lon, lat, gz(env, lon, lat));
        if (!p[2]) { first = true; continue; }
        if (first) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        first = false;
      }
    }
  }
  function ringPts(lon, lat, r, n) {
    const out = [];
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; out.push([lon + Math.sin(a) * r / DEG, lat + Math.cos(a) * r / DEG]); }
    return out;
  }
  function ring(env, lon, lat, r) {
    env.ctx.beginPath();
    groundPath(env, ringPts(lon, lat, r, 96), Math.max(200, r / 20));
  }
  function label(env, text, x, y, col, align) {
    const { ctx } = env;
    ctx.font = env.look.label; ctx.textAlign = align || 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = env.look.ui.bg; ctx.globalAlpha = 0.85; ctx.strokeText(text, x, y);
    ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillText(text, x, y);
  }

  function drawMission(env) {
    if (!mission) return;
    const { ctx, P, t } = env;
    ctx.save();
    if (show.routes) {
      ctx.setLineDash([2, 5]); ctx.lineWidth = 1;
      for (const r of routes) {
        ctx.strokeStyle = factionColour(r.faction); ctx.globalAlpha = 0.45;
        ctx.beginPath(); groundPath(env, r.pts); ctx.stroke();
        for (const p of r.pts.slice(1)) { const s = P(p[0], p[1], gz(env, p[0], p[1])); if (s[2]) { ctx.beginPath(); ctx.arc(s[0], s[1], 2, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); } }
      }
      ctx.setLineDash([]);
    }
    if (show.bases) {
      ctx.setLineDash([8, 5]); ctx.lineWidth = 2;
      for (const b of bases) {
        ctx.strokeStyle = factionColour(b.faction); ctx.globalAlpha = b.capturable ? 0.75 : 0.4;
        ring(env, b.lon, b.lat, b.r); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (show.objectives) {
      const zoom = env.map.getZoom();
      for (const ob of objectives) {
        if (ob.hidden && !show.hidden) continue;
        const col = factionColour(ob.faction);
        let first = null;
        for (const s of ob.spots) {
          const st = s.o ? ACMI.stateAt(s.o, t) : null;
          const gone = s.o && s.o.destroyedAt !== null && s.o.destroyedAt <= t;
          const lon = st ? st.lon : s.lon, lat = st ? st.lat : s.lat;
          const z = st && env.flying(s.o) ? env.unitZ(s.o, st) : gz(env, lon, lat);
          const p = P(lon, lat, z);
          if (!p[2]) continue;
          if (s.r && !s.base) { ctx.strokeStyle = col; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.3; ctx.setLineDash([3, 4]); ring(env, lon, lat, s.r); ctx.stroke(); ctx.setLineDash([]); }
          // a diamond bracket about the target, faint once it's gone
          ctx.strokeStyle = col; ctx.globalAlpha = gone ? 0.3 : 0.95; ctx.lineWidth = 1.5;
          const d = s.base ? 11 : 9;
          ctx.beginPath(); ctx.moveTo(p[0], p[1] - d); ctx.lineTo(p[0] + d, p[1]); ctx.lineTo(p[0], p[1] + d); ctx.lineTo(p[0] - d, p[1]); ctx.closePath(); ctx.stroke();
          if (!first) first = p;
        }
        ctx.globalAlpha = 1;
        if (first && ob.spots.length <= 4 && zoom >= 9.5 && ob.name) {
          label(env, say(ob), first[0], first[1] - 15, col);
        }
      }
    }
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
          ctx.setLineDash([10, 4]); ctx.strokeStyle = ink; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.setLineDash([]);
          const p = env.P(s.lon, s.lat + km * 1000 / DEG, gz(env, s.lon, s.lat + km * 1000 / DEG));
          if (p[2]) label(env, app.state.imperial ? (km / 1.852).toFixed(1) + ' NM' : km + ' KM', p[0], p[1] - 4, ink);
        }
      }
    }
    if (opts.radar) {
      for (const o of rec.objects) {
        if (o.kind !== 'ground' && o.kind !== 'sea' && o !== sel) continue;
        if (o.destroyedAt !== null && o.destroyedAt <= t) continue;
        const st = statsFor(o);
        if (!st || (!st.radar && o !== sel)) continue;
        const s = ACMI.stateAt(o, t);
        if (!s) continue;
        const col = app.sideColor(o);
        ctx.strokeStyle = col; ctx.lineWidth = o === sel ? 1.4 : 1;
        if (st.radar) { ctx.globalAlpha = o === sel ? 0.7 : 0.35; ring(env, s.lon, s.lat, st.radar); ctx.stroke(); }
        if (o === sel && st.visual) { ctx.globalAlpha = 0.6; ctx.setLineDash([2, 4]); ring(env, s.lon, s.lat, st.visual); ctx.stroke(); ctx.setLineDash([]); }
        if (o === sel) {
          for (const [r, what] of [[st.radar, 'RADAR'], [st.visual, 'EYES']]) {
            if (!r) continue;
            const p = env.P(s.lon + r / DEG * Math.sin(0.6), s.lat + r / DEG * Math.cos(0.6), gz(env, s.lon, s.lat));
            if (p[2]) label(env, what + ' ' + fmtLen(r), p[0], p[1] - 4, col);
          }
        }
      }
    }
    ctx.restore();
  }
  function statsFor(o) {
    if (!('_stats' in o)) { const n = app.shownName(o); o._stats = (n && Game.statsOf && Game.statsOf(n)) || null; }
    return o._stats;
  }

  // the analyst's own marks, one amber on every look, so they never pass for a road or a grid line
  // (a burnt orange on a light look's paper, where amber washes out)
  const inkOf = (env) => { const h = env.look.ui.bg || '#000', v = parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16); return v > 384 ? '#c04a00' : '#ffb02e'; };
  const casingOf = (env) => (inkOf(env) === '#c04a00' ? 'rgba(255,250,235,0.7)' : 'rgba(0,0,0,0.55)');
  function drawLines(env) {
    const { ctx, P } = env, col = inkOf(env);
    ctx.save();
    const all = drawing ? lines.concat([{ pts: drawing.pts.concat(pointer && tool === 'pen' ? [pointer] : []), live: true }]) : lines;
    for (const L of all) {
      if (L.pts.length < 2) continue;
      const c = curve(L.pts);
      ctx.beginPath(); groundPath(env, c, 150);
      ctx.strokeStyle = casingOf(env); ctx.globalAlpha = 1; ctx.lineWidth = 4.5; ctx.stroke();   // a casing, against what's under it
      ctx.strokeStyle = col; ctx.globalAlpha = 0.95; ctx.lineWidth = 2.2; ctx.stroke();
      // its length, at its end, and each stretch's while it's being worked on
      const end = L.pts[L.pts.length - 1], pe = P(end[0], end[1], gz(env, end[0], end[1]));
      if (pe[2]) label(env, fmtLen(lengthOf(c)), pe[0] + 8, pe[1] - 8, col, 'left');
      if (tool === 'pen') {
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
    }
    ctx.restore();
  }
  function drawRuler(env) {
    if (!ruler) return;
    const b = ruler.b || (tool === 'ruler' ? pointer : null);
    if (!b) return;
    const { ctx, P } = env, a = ruler.a, col = inkOf(env);
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.setLineDash([8, 4]);
    ctx.beginPath(); groundPath(env, [a, b], 150); ctx.stroke(); ctx.setLineDash([]);
    const pa = P(a[0], a[1], gz(env, a[0], a[1])), pb = P(b[0], b[1], gz(env, b[0], b[1]));
    for (const p of [pa, pb]) if (p[2]) { ctx.beginPath(); ctx.arc(p[0], p[1], 3.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); }
    const m = metres(a, b), brg = bearingOf(a, b);
    const lines2 = [fmtLen(m) + ' · ' + fmtBrg(brg)];
    if (app.gridRef) lines2.push(app.gridRef(a) + ' → ' + app.gridRef(b));
    const sel = app.state.selected, s = sel && ACMI.stateAt(sel, env.t);
    if (s && s.spd > 30) lines2.push(fmtTime(m / s.spd) + ' AT ' + app.fmtSpd(s.spd).toUpperCase() + ' (SELECTED)');
    if (pb[2]) lines2.forEach((l, i) => label(env, l, pb[0] + 10, pb[1] + 4 + i * 15, col, 'left'));
    ctx.restore();
  }
  // Between two units, live: how far, which way, how fast they close, and the height
  // between them
  function drawTape(env) {
    if (!tape || !tape.a) return;
    const { ctx, t } = env, A = tape.a, B = tape.b;
    const sa = ACMI.stateAt(A, t);
    if (!sa) return;
    const pa = env.P(sa.lon, sa.lat, env.unitZ(A, sa));
    let sb = null, pb = null;
    if (B) { sb = ACMI.stateAt(B, t); if (sb) pb = env.P(sb.lon, sb.lat, env.unitZ(B, sb)); }
    else if (tool === 'tape' && pointer) pb = env.P(pointer[0], pointer[1], gz(env, pointer[0], pointer[1]));
    if (!pa[2] || !pb || !pb[2]) return;
    const col = app.colorOf('sel') || env.look.ui.hi;
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.setLineDash(B ? [] : [5, 4]);
    ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke(); ctx.setLineDash([]);
    if (sb) {
      const flat = Math.hypot((sb.lon - sa.lon) * DEG, (sb.lat - sa.lat) * DEG), dz = (sb.alt || 0) - (sa.alt || 0), d = Math.hypot(flat, dz);
      // closing speed: how fast the distance is shrinking, from a moment ago
      const dt = 1, a0 = ACMI.stateAt(A, t - dt), b0 = ACMI.stateAt(B, t - dt);
      let close = null;
      if (a0 && b0) { const d0 = Math.hypot((b0.lon - a0.lon) * DEG, (b0.lat - a0.lat) * DEG, (b0.alt || 0) - (a0.alt || 0)); close = (d0 - d) / dt; }
      const out = [fmtLen(d) + ' · ' + fmtBrg(bearingOf([sa.lon, sa.lat], [sb.lon, sb.lat]))];
      if (close !== null && Math.abs(close) > 1) out.push((close > 0 ? 'CLOSING ' : 'OPENING ') + app.fmtSpd(Math.abs(close)).toUpperCase());
      if (Math.abs(dz) > 15) out.push((dz > 0 ? 'ABOVE BY ' : 'BELOW BY ') + app.fmtAlt(Math.abs(dz)).toUpperCase());
      const mx = (pa[0] + pb[0]) / 2, my = (pa[1] + pb[1]) / 2;
      out.forEach((l, i) => label(env, l, mx + 10, my + 4 + i * 15, col, 'left'));
    }
    ctx.restore();
  }

  window.Tools = { init, setRecording, draw, click, key, active, toggleBrief, opts, show, lines: () => lines, objectives: () => objectives, mission: () => mission };
})();
