/* Planning: the map before anyone flies. Pick a mission (its units where they start,
 * its objectives, airbases and routes) or a blank map, then place, move and edit
 * tokens: a side, a type from the game's own list, a heading and a height. The plan
 * is drawn like a recording with nothing moving, so every look, the card, the roster
 * and all the tools work on it as they do on a replay.
 *
 * Plans are kept in the browser, and saved to a .plan.json file to share: whoever
 * opens it sees the same plan on the map from their own copy of the game.
 *
 * window.Plan = { init(app), open(), active(), click(e, unit), key(e), sync(), reliefReady(), importFile(file) }
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const DEG = 111319.5;   // the game's metres per degree (its world is flat)
  // the game's factions, as its recordings colour them
  const FACTION = { Boscali: 'Violet', Primeva: 'Orange' };
  const SIDES = [['Violet', 'VIOLET', 'violet'], ['Orange', 'ORANGE', 'orange'], ['Grey', 'UNKNOWN', 'neutral']];
  const ACMI_TYPE = { aircraft: 'Air+FixedWing', heli: 'Air+Rotorcraft', vehicle: 'Ground+Vehicle', ship: 'Sea+Watercraft' };

  let app = null, plan = null, placing = false, drag = null, dragged = false, saveTimer = 0, lastSel;
  // what a new token gets; with a token picked, the panel edits that one instead
  const next = { side: 'Violet', type: '', agl: 1500, hdg: 0 };

  // ---------- the game's units, for the type list ----------
  let typeList = null;
  function types() {
    if (typeList) return typeList;
    const n = Game.names(), seen = new Map();
    for (const [k, v] of Object.entries(n)) {
      if (!['aircraft', 'vehicle', 'ship'].includes(v.kind) || seen.has(v.name)) continue;
      const heli = v.kind === 'aircraft' && /helo|heli/i.test(k);
      seen.set(v.name, { key: k, name: v.name, cat: heli ? 'heli' : v.kind });
    }
    typeList = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
    if (!next.type) { const f = typeList.find((t) => t.cat === 'aircraft'); next.type = f ? f.key : ''; }
    return typeList;
  }
  function typeOf(key) {
    const n = Game.names()[key];
    if (!n) return { key, name: key, cat: 'vehicle' };
    return { key, name: n.name, cat: n.kind === 'aircraft' ? (/helo|heli/i.test(key) ? 'heli' : 'aircraft') : n.kind };
  }
  const flies = (key) => { const c = typeOf(key).cat; return c === 'aircraft' || c === 'heli'; };

  // ---------- keeping plans ----------
  function index() { const v = app.store.get('plans', []); return Array.isArray(v) ? v : []; }
  function linesKey(p) { return 'lines.' + titleFor(p) + '@' + p.created; }   // where the tools keep its drawings
  function save(now) {
    if (!plan) return;
    clearTimeout(saveTimer);
    const go = () => {
      plan.modified = new Date().toISOString();
      app.store.set('plan.' + plan.id, plan);
      const list = index().filter((x) => x.id !== plan.id);
      list.unshift({ id: plan.id, title: plan.title, map: plan.map, mission: plan.mission || '', modified: plan.modified, n: plan.tokens.length });
      app.store.set('plans', list.slice(0, 200));
      mark();
    };
    if (now) go(); else saveTimer = setTimeout(go, 400);
  }
  function remove(id) {
    try { localStorage.removeItem('aar.plan.' + id); } catch (e) { /* nothing kept */ }
    app.store.set('plans', index().filter((x) => x.id !== id));
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ---------- making one ----------
  function mapKey(name) {
    const maps = Game.maps ? Game.maps() : {};
    const k = String(name || 'Terrain1').toLowerCase();
    if (maps[k]) return k;
    return Object.keys(maps).find((x) => x.includes(k)) || Object.keys(maps).find((x) => x === 'terrain1') || Object.keys(maps)[0] || 'terrain1';
  }
  function fromMission(m) {
    const tokens = (m.start || []).filter((u) => u.at && Game.names()[u.type]).map((u, i) => ({
      id: 't' + (i + 1), type: u.type, side: FACTION[u.faction] || 'Grey', label: '',
      lon: u.at[0] / DEG, lat: u.at[1] / DEG, msl: u.cat === 'aircraft' ? u.alt : null, agl: 0, hdg: u.hdg || 0,
    }));
    return { v: 1, id: newId(), title: m.name, map: mapKey(m.map), mission: m.name, tokens, created: new Date().toISOString() };
  }
  function blank(key) {
    const m = Game.maps()[key];
    return { v: 1, id: newId(), title: 'PLAN · ' + ((m && m.name) || key).toUpperCase(), map: key, mission: '', tokens: [], created: new Date().toISOString() };
  }
  // A mission's own title, so the briefing finds its objectives; else the plan's
  function titleFor(p) { return p.mission || p.title; }

  // The plan as a recording: one moment, everything where the plan puts it
  function toRecording(p) {
    const esc = (s) => String(s).replace(/,/g, '\\,');
    const theater = (Game.maps()[p.map] && Game.maps()[p.map].key) || p.map;
    const out = ['FileType=text/acmi/tacview', 'FileVersion=2.2', '0,ReferenceTime=' + p.created, '0,Title=' + esc(titleFor(p)), '0,Theater=NuclearOption.' + theater, '#0'];
    p.tokens.forEach((tk, i) => {
      const ty = typeOf(tk.type), up = flies(tk.type);
      // heights are kept above the ground; the map's ground under it makes the altitude
      if (tk.msl != null) { const g = app.groundAt(tk.lon, tk.lat); if (g !== null) { tk.agl = Math.max(0, Math.round(tk.msl - g)); delete tk.msl; } }
      const g = app.groundAt(tk.lon, tk.lat), agl = up ? (tk.msl != null ? tk.msl - (g || 0) : tk.agl || 0) : 0;
      const alt = (g || 0) + agl;
      out.push((i + 1).toString(16) + ',T=' + tk.lon.toFixed(7) + '|' + tk.lat.toFixed(7) + '|' + alt.toFixed(1) + '|0|0|' + (tk.hdg || 0) +
        ',Type=' + ACMI_TYPE[ty.cat] + ',Name=' + esc(tk.type) + ',Color=' + tk.side + (tk.label ? ',CallSign=' + esc(tk.label) : '') + ',AGL=' + agl.toFixed(1));
    });
    out.push('#1');
    const rec = ACMI.parse(out.join('\n'));
    rec.objects.forEach((o) => { const tk = p.tokens[parseInt(o.id, 16) - 1]; if (tk) o.planTok = tk; });
    return rec;
  }

  // ---------- open, rebuild, leave ----------
  async function openPlan(p) {
    plan = p; placing = false; lastSel = undefined;
    if (Array.isArray(p.lines)) { app.store.set(linesKey(p), p.lines); delete p.lines; }   // (an imported plan's drawings)
    save(true);
    document.body.classList.add('planning');
    $('planpick').hidden = true;
    await app.openRec(toRecording(p), 'plan:' + p.id, { plan: true });
    panel();
  }
  function rebuild() {
    if (!plan) return;
    const sel = app.state.selected && app.state.selected.planTok;
    app.openRec(toRecording(plan), 'plan:' + plan.id, { plan: true, keep: true, select: sel });
    save();
  }
  // quietly: a recording is being opened instead, so nothing else to show
  function leave(quietly) {
    if (!plan) return;
    save(true);
    plan = null; placing = false;
    document.body.classList.remove('planning');
    $('planpanel').hidden = true;
    if (quietly !== true) app.closePlan();
  }
  function reliefReady() { if (plan && plan.tokens.some((t) => t.msl != null || flies(t.type))) rebuild(); }

  // ---------- the panel ----------
  function panel() {
    const el = $('planpanel');
    el.hidden = false;
    const opts = types();
    const groups = [['aircraft', 'AIRCRAFT'], ['heli', 'HELICOPTERS'], ['vehicle', 'VEHICLES'], ['ship', 'SHIPS']];
    el.innerHTML =
      '<div class="row"><input id="pl-title" maxlength="60" title="The plan\'s name"><span id="pl-saved"></span>' +
      '<button id="pl-export" title="Save the plan to a file, to keep or share">EXPORT</button><button id="pl-exit" title="Back to the recordings">EXIT</button></div>' +
      '<div class="row"><button id="pl-place" title="Click the map to place a unit (Esc stops)">+ PLACE</button>' +
      '<span class="sides">' + SIDES.map(([v, t, c]) => '<button data-side="' + v + '" title="' + t + '" style="--c: var(--' + c + ')"><i></i></button>').join('') + '</span>' +
      '<select id="pl-type" title="The unit\'s type">' + groups.map(([c, t]) => '<optgroup label="' + t + '">' +
        opts.filter((o) => o.cat === c).map((o) => '<option value="' + o.key + '">' + o.name + '</option>').join('') + '</optgroup>').join('') + '</select>' +
      '<label title="Height above the ground">HGT <input id="pl-agl" type="number" min="0" max="20000" step="100"> M</label>' +
      '<label title="Heading">HDG <input id="pl-hdg" type="number" min="0" max="359" step="5">°</label>' +
      '<button id="pl-ccw" title="Turn left 15°">⟲</button><button id="pl-cw" title="Turn right 15°">⟳</button>' +
      '<input id="pl-label" maxlength="24" placeholder="CALLSIGN" title="A name to show on it">' +
      '<button id="pl-del" title="Remove the picked unit (Delete)">DELETE</button></div>' +
      '<div class="hint" id="pl-hint"></div>';
    $('pl-title').value = plan.title;
    $('pl-title').oninput = () => { plan.title = $('pl-title').value; save(); };
    $('pl-export').onclick = exportPlan;
    $('pl-exit').onclick = () => leave();
    $('pl-place').onclick = () => { placing = !placing; mark(); };
    el.querySelector('.sides').onclick = (e) => { const b = e.target.closest('button'); if (b) edit({ side: b.dataset.side }); };
    $('pl-type').onchange = () => edit({ type: $('pl-type').value });
    $('pl-agl').onchange = () => edit({ agl: Math.max(0, +$('pl-agl').value || 0) });
    $('pl-hdg').onchange = () => edit({ hdg: ((Math.round(+$('pl-hdg').value || 0) % 360) + 360) % 360 });
    $('pl-ccw').onclick = () => turn(-15);
    $('pl-cw').onclick = () => turn(15);
    $('pl-label').onchange = () => edit({ label: $('pl-label').value.trim() });
    $('pl-del').onclick = del;
    for (const i of el.querySelectorAll('input, select')) i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') i.blur(); });
    lastSel = undefined; sync(); mark();
  }
  function picked() { const o = app.state.selected; return o && o.planTok && plan && plan.tokens.includes(o.planTok) ? o.planTok : null; }
  // A change from the panel: to the picked unit, or to what the next one gets
  function edit(ch) {
    const tk = picked();
    if (ch.type && !flies(ch.type)) ch.agl = 0;
    if (!tk) { Object.assign(next, ch); if (ch.type && flies(ch.type) && !next.agl) next.agl = 1500; sync(true); return; }
    if (ch.agl !== undefined) delete tk.msl;
    Object.assign(tk, ch);
    if (ch.type && flies(ch.type) && !tk.agl) tk.agl = 1500;
    rebuild(); sync(true);
  }
  function turn(by) { const tk = picked(); const h = ((tk ? tk.hdg : next.hdg) + by + 360) % 360; edit({ hdg: h }); }
  function del() {
    const tk = picked(); if (!tk) return;
    plan.tokens.splice(plan.tokens.indexOf(tk), 1);
    app.select(null); rebuild(); sync(true);
  }
  // The panel shows the picked unit, or what the next one gets
  function sync(force) {
    if (!plan || $('planpanel').hidden) return;
    const tk = picked();
    if (!force && tk === lastSel) return;
    lastSel = tk;
    const v = tk || next, el = $('planpanel');
    for (const b of el.querySelectorAll('.sides button')) b.classList.toggle('on', b.dataset.side === v.side);
    $('pl-type').value = v.type;
    $('pl-agl').value = tk && tk.msl != null ? Math.round(tk.msl) : Math.round(v.agl || 0);
    $('pl-agl').disabled = !flies(v.type);
    $('pl-hdg').value = Math.round(v.hdg || 0);
    $('pl-label').value = (tk && tk.label) || '';
    $('pl-label').disabled = $('pl-del').disabled = !tk;
    el.classList.toggle('editing', !!tk);
    mark();
  }
  function mark() {
    if (!plan || !$('pl-place')) return;
    $('pl-place').classList.toggle('on', placing);
    const tk = picked();
    $('pl-hint').textContent = placing ? 'CLICK THE MAP TO PLACE ' + (typeOf(next.type).name || 'A UNIT').toUpperCase() + ' · ESC TO STOP' :
      tk ? 'EDITING ' + (typeOf(tk.type).name).toUpperCase() + (tk.label ? ' · ' + tk.label.toUpperCase() : '') + ' · DRAG IT TO MOVE · DELETE REMOVES IT · ESC LETS GO' :
      'PICK A UNIT TO EDIT IT, DRAG ONE TO MOVE IT, OR + PLACE · THE TOOLS ON THE LEFT DRAW ON THE PLAN';
    $('pl-saved').textContent = plan.modified ? 'SAVED ' + new Date(plan.modified).toLocaleTimeString().slice(0, 5) : '';
  }

  // ---------- the mouse ----------
  function ll(e) {
    const r = app.map.getCanvas().getBoundingClientRect();
    const p = app.unproject(e.clientX - r.left, e.clientY - r.top);
    return p ? [p.lng, p.lat] : null;
  }
  function click(e, unit) {
    if (!plan) return false;
    if (dragged) { dragged = false; return true; }
    if (placing && !unit) {
      const at = ll(e); if (!at) return true;
      const tk = { id: 't' + newId(), type: next.type, side: next.side, label: '', lon: at[0], lat: at[1], agl: flies(next.type) ? next.agl : 0, hdg: next.hdg };
      plan.tokens.push(tk);
      rebuild();
      const o = app.state.rec.objects.find((x) => x.planTok === tk);
      if (o) app.select(o, false);
      sync(true);
      return true;
    }
    if (unit) { app.select(unit, false); sync(); return true; }
    return false;
  }
  function listen() {
    const c = app.map.getCanvasContainer();
    c.addEventListener('mousedown', (e) => {
      // a token drags whether or not PLACE is on, and with the select tool; the drawing
      // tools keep their own drags
      if (!plan || e.button !== 0 || e.shiftKey || (Tools.active() && Tools.tool() !== 'select')) return;
      const o = app.unitAt(e);
      if (!o || !o.planTok) return;
      // the gap on screen between the unit and its spot on the ground (it's drawn at its
      // height), kept as it's dragged so it stays under the pointer
      const r = app.map.getCanvas().getBoundingClientRect(), g = app.P()(o.slon[0], o.slat[0], app.groundZ(o.slon[0], o.slat[0]));
      drag = { o, moved: false, dx: e.clientX - r.left - g[0], dy: e.clientY - r.top - g[1] };
      e.preventDefault(); e.stopPropagation();
    }, true);
    addEventListener('mousemove', (e) => {
      if (!drag) return;
      const r = app.map.getCanvas().getBoundingClientRect(), p = app.unproject(e.clientX - r.left - drag.dx, e.clientY - r.top - drag.dy);
      if (!p) return;
      const at = [p.lng, p.lat];
      const o = drag.o, g = app.groundAt(at[0], at[1]), agl = +(o.planTok.agl || 0);
      o.slon[0] = at[0]; o.slat[0] = at[1];
      if (g !== null) o.salt[0] = g + (flies(o.planTok.type) ? agl : 0);
      drag.moved = true;
    });
    addEventListener('mouseup', () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      dragged = true;
      d.o.planTok.lon = d.o.slon[0]; d.o.planTok.lat = d.o.slat[0];
      app.select(d.o, false);
      rebuild();
    });
  }
  // the pointer over a token: it can be dragged (or is being)
  function cursor(unit) {
    if (!plan) return null;
    if (drag) return 'grabbing';
    if (unit && unit.planTok && (!Tools.active() || Tools.tool() === 'select')) return 'grab';
    return placing ? 'crosshair' : null;
  }
  function key(e) {
    if (!plan) return false;
    if (e.key === 'Escape' && placing) { placing = false; mark(); return true; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && picked()) { del(); e.preventDefault(); return true; }
    return false;
  }

  // ---------- the picker: missions, blank maps, your plans ----------
  function open() {
    if (plan) { leave(); return; }
    app.closeMenus();
    const el = $('planpick');
    if (!Game.ready()) { el.hidden = false; el.querySelector('.inner').innerHTML = '<h2>PLAN</h2><p class="hint">Planning needs the game\'s files: OPEN, then CHOOSE GAME FOLDER… first.</p><div class="row"><button class="btn" id="pp-close">CLOSE</button></div>'; $('pp-close').onclick = () => { el.hidden = true; }; return; }
    const maps = Object.fromEntries(Object.entries(Game.maps()).filter(([, m]) => !/encyclopedia/i.test(m.name || '')));   // (not the game's unit viewer)
    const missions = Object.values(Game.missions()).filter((m) => !m.custom);
    const mapName = (k) => (maps[k] && maps[k].name) || k;
    const byMap = new Map();
    for (const m of missions) { const k = mapKey(m.map); if (!byMap.has(k)) byMap.set(k, []); byMap.get(k).push(m); }
    const saved = index();
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    el.querySelector('.inner').innerHTML =
      '<h2>PLAN</h2><p class="hint">Start from one of the game\'s missions (its units where they start, its objectives and airbases), or a blank map. Plans are kept in this browser; EXPORT saves one to a file to share.</p>' +
      (saved.length ? '<h2 class="sub">YOUR PLANS</h2><ul class="plist">' + saved.map((p) => '<li data-plan="' + esc(p.id) + '"><span>' + esc(p.title) + '</span><small>' + esc(mapName(p.map)) + ' · ' + p.n + ' UNITS · ' + new Date(p.modified).toLocaleString() + '</small><button class="del" data-del="' + esc(p.id) + '" title="Delete this plan">×</button></li>').join('') + '</ul>' : '') +
      '<h2 class="sub">A BLANK MAP</h2><div class="row">' + Object.keys(maps).map((k) => '<button class="btn" data-blank="' + esc(k) + '">' + esc(mapName(k)).toUpperCase() + '</button>').join('') + '</div>' +
      '<h2 class="sub">A MISSION</h2>' + [...byMap].map(([k, list]) => '<div class="mgroup"><b>' + esc(mapName(k)).toUpperCase() + '</b>' +
        list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((m) => '<button data-mission="' + esc(m.name) + '">' + esc(m.name) + '</button>').join('') + '</div>').join('') +
      '<h2 class="sub">CUSTOM MISSIONS</h2><div class="mgroup" id="pp-custom"><b>LOOKING…</b></div>' +
      '<div class="row"><label class="btn" title="A plan file, or a mission file from the game\'s mission editor">OPEN A PLAN OR MISSION FILE…<input id="pp-file" type="file" accept=".json" hidden></label><button class="btn" id="pp-close">CLOSE</button></div>';
    el.hidden = false;
    el.onclick = (e) => {
      const b = e.target.closest('[data-del],[data-plan],[data-blank],[data-mission],[data-custom]');
      if (!b) return;
      if (b.dataset.del) { e.stopPropagation(); remove(b.dataset.del); open(); return; }
      if (b.dataset.plan) { const p = app.store.get('plan.' + b.dataset.plan, null); if (p) openPlan(p); return; }
      if (b.dataset.blank) { next.agl = 1500; openPlan(blank(b.dataset.blank)); return; }
      if (b.dataset.mission) { const m = Game.missions()[b.dataset.mission.toLowerCase()]; if (m) openPlan(fromMission(m)); }
      if (b.dataset.custom) openCustom(b.dataset.custom, b.textContent);
    };
    customList();
    $('pp-close').onclick = () => { el.hidden = true; };
    $('pp-file').onchange = (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; };
  }

  // ---------- custom missions: the mission editor's and the Workshop's ----------
  // The server finds them (server.py: the game's save folder and its Workshop downloads);
  // without it, or for one kept elsewhere, OPEN A PLAN OR MISSION FILE… takes one by hand
  async function customList() {
    const el = $('pp-custom');
    let list = [];
    try { const r = await fetch('api/missions'); if (r.ok) list = (await r.json()).missions || []; } catch (e) { /* no server */ }
    if (!el || !el.isConnected) return;
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    el.innerHTML = list.length
      ? ['mine', 'workshop'].map((k) => { const l = list.filter((m) => m.kind === k); return l.length ? '<b>' + (k === 'mine' ? 'YOURS' : 'FROM THE WORKSHOP') + '</b>' + l.map((m) => '<button data-custom="' + m.id + '">' + esc(m.name) + '</button>').join('') : ''; }).join('')
      : '<b>NONE FOUND: MISSIONS YOU MAKE IN THE GAME\'S EDITOR, OR GET FROM THE WORKSHOP, SHOW HERE. OR OPEN ONE\'S FILE BELOW.</b>';
  }
  async function openCustom(id, name) {
    try {
      const r = await fetch('api/mission?id=' + encodeURIComponent(id));
      if (!r.ok) throw new Error(r.status);
      fromMissionJSON(await r.json(), name);
    } catch (e) { app.say('COULD NOT READ THAT MISSION'); }
  }
  // A mission editor file: a plan from its units, and its objectives for the briefing
  function fromMissionJSON(M, name) {
    const m = Game.addMission(name, M);
    if (!m) { app.say('NOT A MISSION FILE: ' + name); return false; }
    if (plan) leave(true);
    openPlan(fromMission(m));
    return true;
  }

  // ---------- sharing: a file ----------
  function exportPlan() {
    if (!plan) return;
    save(true);
    const out = Object.assign({ app: 'After Action plan' }, plan, { lines: app.store.get(linesKey(plan), []) });
    const blob = new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (plan.title || 'plan').replace(/[^\w\- .]+/g, '_').slice(0, 60) + '.plan.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    app.say('PLAN SAVED TO ' + a.download.toUpperCase());
  }
  async function importFile(f) {
    let p;
    try { p = JSON.parse(await f.text()); } catch (e) { app.say('NOT A PLAN FILE: ' + f.name); return; }
    if (p && p.JsonVersion !== undefined) {   // a mission from the game's editor, not a plan
      if (!Game.ready()) { app.say('MISSIONS NEED THE GAME\'S FILES: OPEN, THEN CHOOSE GAME FOLDER…'); return; }
      fromMissionJSON(p, f.name.replace(/\.json$/i, '')); return;
    }
    if (!p || !Array.isArray(p.tokens) || !p.map) { app.say('NOT A PLAN FILE: ' + f.name); return; }
    if (!Game.ready()) { app.say('PLANS NEED THE GAME\'S FILES: OPEN, THEN CHOOSE GAME FOLDER…'); return; }
    p.id = String(p.id || newId()); p.created = p.created || new Date().toISOString(); p.title = String(p.title || f.name);
    p.tokens = p.tokens.filter((t) => t && isFinite(t.lon) && isFinite(t.lat) && t.type);
    delete p.app;
    if (plan) leave();
    await openPlan(p);
    app.say('PLAN OPENED: ' + p.title.toUpperCase());
  }

  function init(a) {
    app = a;
    const pick = document.createElement('div'); pick.id = 'planpick'; pick.hidden = true; pick.innerHTML = '<div class="panel inner"></div>';
    document.body.appendChild(pick);
    const pan = document.createElement('div'); pan.id = 'planpanel'; pan.className = 'panel'; pan.hidden = true;
    document.body.appendChild(pan);
    listen();
  }
  window.Plan = { init, open, active: () => !!plan, click, cursor, key, sync, reliefReady, importFile, leave };
})();
