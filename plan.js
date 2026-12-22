/* Planning: the map before anyone flies. Pick a mission (its units where they start,
 * its objectives, airbases and routes) or a blank map, then place, move and edit
 * tokens: a side, a type from the game's own list, a heading and a height. The plan
 * is drawn like a recording with nothing moving, so every look, the card, the roster
 * and all the tools work on it as they do on a replay.
 *
 * A plan runs in steps, like a briefing: each token has where it stands at each step
 * (moved in a later step, it keeps that from then on), and the plan is a recording
 * with a frame a minute, one per step, so playing it moves the tokens from step to
 * step. A token placed at a step is there from that step on.
 *
 * Plans are saved as you go: as files in the project's plans/ folder when the server's
 * running, and in the browser too (all there is without it). EXPORT saves one to a
 * .plan.json to share: whoever opens it sees the same plan from their own copy of the game.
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
  const ACMI_TYPE = { aircraft: 'Air+FixedWing', heli: 'Air+Rotorcraft', vehicle: 'Ground+Vehicle', ship: 'Sea+Watercraft', building: 'Ground+Static+Building' };

  let app = null, plan = null, placing = false, drag = null, dragged = false, saveTimer = 0, lastSel;
  // what a new token gets; with a token picked, the panel edits that one instead
  const next = { side: 'Violet', type: '', agl: 1500, hdg: 0 };

  // ---------- the game's units, for the type list ----------
  // and, for a plan only, an unknown contact: something there, not yet known what
  const UNKNOWN = {
    'unknown.air': { key: 'unknown.air', name: 'Unknown aircraft', cat: 'aircraft', group: 'unknown' },
    'unknown.ground': { key: 'unknown.ground', name: 'Unknown vehicle', cat: 'vehicle', group: 'unknown' },
    'unknown.sea': { key: 'unknown.sea', name: 'Unknown ship', cat: 'ship', group: 'unknown' },
    'plan.building': { key: 'plan.building', name: 'Building', cat: 'building', group: 'building' },   // any building, game files or not
  };
  let typeList = null;
  // what spawns from a helipad: the helicopters, and the Tarantula (the game calls it a VTOL)
  const HELIPAD = /helo|heli|^quadvtol/i;
  function types() {
    if (typeList) return typeList;
    const n = Game.names(), seen = new Map();
    for (const [k, v] of Object.entries(n)) {
      if (!['aircraft', 'vehicle', 'ship', 'building'].includes(v.kind) || seen.has(v.name)) continue;
      if (v.name.length > 40 || /\. /.test(v.name)) continue;   // a description where a name should be (the game's pillbox)
      const heli = v.kind === 'aircraft' && HELIPAD.test(k);
      seen.set(v.name, { key: k, name: v.name, cat: heli ? 'heli' : v.kind });
    }
    typeList = [...Object.values(UNKNOWN), ...[...seen.values()].sort((a, b) => a.name.localeCompare(b.name))];
    if (!next.type) { const f = typeList.find((t) => t.cat === 'aircraft' && !t.group); next.type = f ? f.key : ''; }
    return typeList;
  }
  function typeOf(key) {
    if (UNKNOWN[key]) return UNKNOWN[key];
    const n = Game.names()[key];
    if (!n) return { key, name: key, cat: 'vehicle' };
    return { key, name: n.name, cat: n.kind === 'aircraft' ? (HELIPAD.test(key) ? 'heli' : 'aircraft') : n.kind };
  }
  const flies = (key) => { const c = typeOf(key).cat; return c === 'aircraft' || c === 'heli'; };

  // ---------- keeping plans ----------
  function index() { const v = app.store.get('plans', []); return Array.isArray(v) ? v : []; }
  // the plans that have had a file in plans/: one whose file has gone since was deleted or
  // moved there (by this browser or not), and isn't written back
  const hadFile = () => new Set(app.store.get('plans.hadfile', []));
  function markHadFile(ids) { const h = hadFile(); let more = false; for (const id of ids) if (!h.has(id)) { h.add(id); more = true; } if (more) app.store.set('plans.hadfile', [...h]); }
  // where the tools keep a plan's drawings: by its id, so a new title keeps them. (They
  // were kept by its title, which lost them on renaming: moved over on opening.)
  function linesKey(p) { return 'lines.plan:' + p.id; }
  function oldLines(p) {
    const was = 'lines.' + titleFor(p) + '@' + p.created, v = app.store.get(was, null);
    if (Array.isArray(v) && !app.store.get(linesKey(p), null)) { app.store.set(linesKey(p), v); try { localStorage.removeItem('aar.' + was); } catch (e) { /* nothing kept */ } }
  }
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
      toDisk();
    };
    if (now) go(); else saveTimer = setTimeout(go, 400);
  }
  function remove(id) {
    try { localStorage.removeItem('aar.plan.' + id); } catch (e) { /* nothing kept */ }
    app.store.set('plans', index().filter((x) => x.id !== id));
    const f = disk && disk.files[id];
    if (f) { delete disk.files[id]; post('api/plan/delete?file=' + encodeURIComponent(f), {}); }
  }

  // ---------- plans as files: plans/ ----------
  // With the server, each plan is a file in the project's plans/ folder, written a moment
  // after each change (its drawings with it), so it outlasts the browser: cleared site
  // data, another browser, another port. The browser keeps a copy as well, which is all
  // there is without the server. Deleted ones go to plans/deleted/. The demos, in
  // plans/demos/, are never written: opening one starts a plan of your own from it
  let disk = null;   // { files: { id: file name }, list, demos }, once the server has said
  let diskTimer = 0, diskWarned = false;
  const fileText = (p) => JSON.stringify(Object.assign({ app: 'After Action plan' }, p, { lines: app.store.get(linesKey(p), []) }));
  async function post(url, body) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    } catch (e) { return { status: 0, body: {} }; }
  }
  async function readDisk() {
    try {
      const r = await fetch('api/plans', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const v = await r.json();
      disk = { list: v.plans || [], demos: v.demos || [], files: {} };
      for (const p of disk.list) if (p.id) disk.files[p.id] = p.file;
      markHadFile(disk.list.map((p) => p.id).filter(Boolean));
    } catch (e) { disk = null; }
    return disk;
  }
  // a name for a plan's file, from its title, not one another plan has
  // its file: named after its title, and renamed with it
  function fileFor(p) {
    const base = (String(p.title || 'plan').replace(/[^\w\- .,'()&]+/g, '_').replace(/^[ .]+/, '').slice(0, 60).trim() || 'plan');
    const had = disk.files[p.id];
    if (had && new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( \\d+)?\\.plan\\.json$', 'i').test(had)) return had;   // (still its title's)
    const taken = new Set(Object.entries(disk.files).filter(([k]) => k !== p.id).map(([, f]) => f.toLowerCase()));
    for (let n = 1; ; n++) { const f = base + (n > 1 ? ' ' + n : '') + '.plan.json'; if (!taken.has(f.toLowerCase())) return f; }
  }
  async function writeDisk(p) {
    if (!disk) return false;
    for (let tries = 0; tries < 5; tries++) {
      const f = fileFor(p), was = disk.files[p.id];
      const r = await post('api/plan?file=' + encodeURIComponent(f) + (was && was !== f ? '&was=' + encodeURIComponent(was) : ''), fileText(p));
      if (r.status === 200) { disk.files[p.id] = f; markHadFile([p.id]); return true; }
      if (r.status === 409) { disk.files['?' + f] = f; continue; }   // (a plan of that name the list didn't have: another name)
      break;
    }
    if (!diskWarned) { diskWarned = true; app.say('COULDN\'T SAVE TO plans/: KEPT IN THIS BROWSER FOR NOW'); }
    return false;
  }
  function toDisk() {
    if (!disk || !plan) return;
    clearTimeout(diskTimer);
    const p = plan;
    diskTimer = setTimeout(() => { if (plan === p) writeDisk(p); }, 700);
  }
  // plans kept only in this browser (from before plans/, or made without the server): to files
  async function moveToDisk() {
    if (!disk) return;
    const had = hadFile(), gone = new Set(index().filter((x) => had.has(x.id) && !disk.files[x.id]).map((x) => x.id));
    if (gone.size) app.store.set('plans', index().filter((x) => !gone.has(x.id)));   // its file's gone: off this browser's list too (its copy is kept)
    for (const x of index()) {
      if (disk.files[x.id] || had.has(x.id)) continue;
      const p = app.store.get('plan.' + x.id, null);
      if (p && Array.isArray(p.tokens) && p.map) { oldLines(p); await writeDisk(p); }
    }
  }
  // one of your plans: the file, or the browser's copy if that's later (saved while the server was away)
  async function openSaved(id) {
    const mine = app.store.get('plan.' + id, null), f = disk && disk.files[id];
    if (f) {
      try {
        const r = await fetch('plans/' + encodeURIComponent(f), { cache: 'no-store' });
        const p = r.ok ? await r.json() : null;
        if (p && (!mine || String(p.modified || '') >= String(mine.modified || ''))) { await importPlan(p, f, true); return; }
      } catch (e) { /* the browser's copy, then */ }
    }
    if (mine) openPlan(mine);
  }
  async function openDemo(name) {
    let p;
    try { const r = await fetch('plans/demos/' + encodeURIComponent(name), { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); p = await r.json(); }
    catch (e) { app.say('COULDN\'T READ plans/demos/' + name); return; }
    p.id = newId(); p.created = new Date().toISOString(); delete p.modified;   // a plan of your own, the demo left as it is
    await importPlan(p, name);
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ---------- steps ----------
  // plan.steps: [{ id, title }]. A token's lon, lat, agl and hdg are where it stands at
  // its first step (tk.from, else the first); tk.keys[step id] where it's been moved to
  // at a later one, kept until the next move.
  const STEP = 60;   // seconds of the recording between steps: step 3 is at 2:00
  const TURN = 6;   // seconds of a step's minute a moving unit takes to turn onto its path, and off it
  const POSE = ['lon', 'lat', 'agl', 'hdg'];
  function normalise(p) {   // a plan from before steps is one step
    if (!Array.isArray(p.steps) || !p.steps.length) p.steps = [{ id: 's1', title: '' }];
    p.v = 2;
    return p;
  }
  const stepAt = (t) => Math.max(0, Math.min(plan.steps.length - 1, Math.round(t / STEP)));
  const cur = () => stepAt(app.state.t);
  function fromIdx(tk) { const i = tk.from ? plan.steps.findIndex((x) => x.id === tk.from) : 0; return i < 0 ? 0 : i; }
  // A step can open a phase (st.phase: its name); the phase runs to the next step that opens
  // one. The phase a step is in: { n: its number, name, at: the step that opens it }, or null
  function phaseAt(i, p = plan) {
    let n = 0, ph = null;
    for (let j = 0; j <= i && j < p.steps.length; j++) if (p.steps[j].phase) { n++; ph = { n, name: p.steps[j].phase, at: j }; }
    return ph;
  }
  // The caption on the map, as a briefing has it: the phase, then what happens at the step
  function caption(fresh) {
    const el = $('plcaption');
    if (!el) return;
    const i = cur(), st = plan && plan.steps[i], ph = plan && phaseAt(i);
    const show = !!plan && plan.steps.length > 1 && !!(ph || (st && st.title));
    el.hidden = !show;
    if (!show) return;
    el.innerHTML = (ph ? '<small>PHASE ' + ph.n + '</small><b>' + esc(ph.name.toUpperCase()) + '</b>' : '') +
      '<span>' + esc('STEP ' + (i + 1) + (st.title ? ' · ' + st.title.toUpperCase() : '')) + '</span>';
    if (fresh) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
  }
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // its last step (tk.until): gone after it
  function untilIdx(tk) { const i = tk.until ? plan.steps.findIndex((x) => x.id === tk.until) : -1; return i < 0 ? Infinity : i; }
  // What shows at a step: radar ranges, objectives, capture rings, routes (tools.js asks).
  // Set at a step, it holds until a later step sets it again; else the tools' own setting
  function flag(k, i = cur()) {
    for (let j = i; j >= 0; j--) { const v = plan.steps[j].show && plan.steps[j].show[k]; if (v !== undefined) return v; }
    return undefined;
  }
  function setFlag(k, v) {
    const st = plan.steps[cur()];
    st.show = Object.assign({}, st.show, { [k]: v });
    save();
  }
  // a unit's, or with none picked a drawn line's, last step: here, or not
  function lastTarget() { const tk = picked(); if (tk) return { it: tk, unit: true }; const L = Tools.touched(); return L ? { it: L, unit: false } : null; }
  function toggleLast() {
    const x = lastTarget(); if (!x) return;
    const id = plan.steps[cur()].id;
    if (x.it.until === id) delete x.it.until; else x.it.until = id;
    if (x.unit) rebuild(); else Tools.saveLines();
    sync(true);
  }
  // where a token stands at step i (null before its first)
  function poseAt(tk, i) {
    const f = fromIdx(tk);
    if (i < f) return null;
    const out = { lon: tk.lon, lat: tk.lat, agl: tk.agl || 0, hdg: tk.hdg || 0 };
    for (let j = f + 1; j <= i; j++) { const k = tk.keys && tk.keys[plan.steps[j].id]; if (k) Object.assign(out, k); }
    return out;
  }
  // The way a unit goes into step i from where it stood at the step before: straight, or
  // bent (tk.bend[step id] = [along, across]: where its handle is, as fractions of the
  // move, across to the left). It passes through the handle; null when it doesn't move
  function routeOf(tk, i) {
    if (!plan || i <= fromIdx(tk) || i > untilIdx(tk)) return null;
    const A = poseAt(tk, i - 1), B = poseAt(tk, i);
    if (!A || !B) return null;
    const dx = B.lon - A.lon, dy = B.lat - A.lat;
    if (Math.hypot(dx, dy) * DEG < 200) return null;
    const b = tk.bend && tk.bend[plan.steps[i].id], u = b ? b[0] : 0.5, v = b ? b[1] : 0;
    const H = [A.lon + dx * u - dy * v, A.lat + dy * u + dx * v];
    const C = [2 * H[0] - (A.lon + B.lon) / 2, 2 * H[1] - (A.lat + B.lat) / 2];   // (the curve's control point, so it passes through H)
    const pts = [];
    for (let k = 0; k <= 48; k++) { const t = k / 48, a = (1 - t) * (1 - t), c = 2 * t * (1 - t), d = t * t; pts.push([a * A.lon + c * C[0] + d * B.lon, a * A.lat + c * C[1] + d * B.lat]); }
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    return { A, B, H, bent: !!b, pts, cum };
  }
  // the spot f of the way along a route (by distance), and the heading there
  function along(r, f) {
    const L = r.cum[r.cum.length - 1], d = Math.max(0, Math.min(1, f)) * L;
    let k = 1;
    while (k < r.cum.length - 1 && r.cum[k] < d) k++;
    const a = r.pts[k - 1], b = r.pts[k], g = (d - r.cum[k - 1]) / ((r.cum[k] - r.cum[k - 1]) || 1);
    return { lon: a[0] + (b[0] - a[0]) * g, lat: a[1] + (b[1] - a[1]) * g, hdg: Math.round((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360) };
  }
  // a change to where it stands, at the step on screen
  function setPose(tk, ch, i = cur()) {
    if (i <= fromIdx(tk)) { if (ch.agl !== undefined) delete tk.msl; Object.assign(tk, ch); return; }
    const id = plan.steps[i].id;
    tk.keys = tk.keys || {};
    tk.keys[id] = Object.assign(poseAt(tk, i), ch);
  }
  // the step on screen, by the time: a glide to the next (the units move), a jump back
  // heading: the step a glide is on its way to, so a press during it counts on from there
  let glide = 0, heading = -1;
  const aim = () => (heading >= 0 ? heading : cur());
  function goStep(i, smooth) {
    if (!plan) return;
    i = Math.max(0, Math.min(plan.steps.length - 1, i));
    cancelAnimationFrame(glide); heading = -1;
    app.setPlaying(false);
    const to = i * STEP, from = app.state.t;
    const arrive = () => { heading = -1; app.seek(to); sync(true); const st = plan.steps[i]; const ph = phaseAt(i); app.say((ph ? 'PHASE ' + ph.n + ' · ' : '') + 'STEP ' + (i + 1) + '/' + plan.steps.length + (st.title ? ' · ' + st.title.toUpperCase() : '')); };
    if (!smooth || Math.abs(to - from) < 0.01) { arrive(); return; }
    const t0 = performance.now(), dur = glideFor(from, to);
    heading = i;
    const go = (now) => {
      const f = Math.min(1, (now - t0) / dur), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      app.seek(from + (to - from) * e);
      if (f < 1) glide = requestAnimationFrame(go); else arrive();
    };
    glide = requestAnimationFrame(go);
  }
  // How long a glide to the next step takes. Planning, a quick one (you're setting it
  // up); presenting, 2.2 s, or longer where the units would cross the screen faster
  // than an eye follows (close in, a move across the map is a blur): none goes faster
  // than SCREEN_SPEED at the middle of its glide, where it's quickest (twice its mean)
  const SCREEN_SPEED = 320, GLIDE_MAX = 9000;   // pixels a second; ms
  function glideFor(from, to) {
    if (!presenting) return 800;
    const rec = app.state.rec, map = app.map, N = 12;
    const W = map ? map.getContainer().clientWidth : 0, H = map ? map.getContainer().clientHeight : 0;
    const seen = (q) => q.x > -50 && q.y > -50 && q.x < W + 50 && q.y < H + 50;   // (a move off the screen doesn't count)
    let most = 0;
    if (rec && map) for (const o of rec.objects) {
      if (!o.planTok || !o.st || !o.st.length) continue;
      let px = 0, last = null;
      for (let k = 0; k <= N; k++) {
        const t = from + (to - from) * k / N, st = t >= o.t0 && t <= o.t1 ? ACMI.stateAt(o, t) : null;
        if (!st) { last = null; continue; }
        const q = map.project([st.lon, st.lat]);
        if (last && (seen(q) || seen(last))) px += Math.hypot(q.x - last.x, q.y - last.y);
        last = q;
      }
      most = Math.max(most, px);
    }
    return Math.min(GLIDE_MAX, Math.max(2200, 2 * most / SCREEN_SPEED * 1000));
  }
  function addStep() {
    const i = cur();
    plan.steps.splice(i + 1, 0, { id: 's' + newId(), title: '' });
    rebuild(); goStep(i + 1, false);
  }
  const nextStep = () => goStep(aim() + 1, true);
  function delStep() {
    if (plan.steps.length < 2) return;
    const i = cur(), st = plan.steps[i], before = plan.steps[i - 1], after = plan.steps[i + 1];
    const moves = plan.tokens.filter((tk) => tk.keys && tk.keys[st.id]).length, born = plan.tokens.filter((tk) => fromIdx(tk) === i && i > 0);
    if ((moves || born.length) && !confirm('Delete step ' + (i + 1) + '? Its ' + (moves ? moves + ' move(s)' : '') + (moves && born.length ? ' and ' : '') + (born.length ? born.length + ' unit(s) placed at it' : '') + ' go with it.')) return;
    // the first step going: what started at it starts at the next, where it stood then
    if (i === 0) for (const tk of plan.tokens) {
      if (fromIdx(tk) !== 0) continue;
      const at = poseAt(tk, 1); delete tk.msl;
      Object.assign(tk, at);
      if (tk.keys) delete tk.keys[plan.steps[1].id];
    }
    for (const tk of plan.tokens) {
      if (tk.keys) delete tk.keys[st.id];
      if (tk.until === st.id) { if (before) tk.until = before.id; else delete tk.until; }
    }
    plan.tokens = plan.tokens.filter((tk) => !born.includes(tk));
    // a phase it opens opens at the step after instead, unless that one opens its own
    if (st.phase && after && !after.phase) after.phase = st.phase;
    // lines drawn at it start at the step after; those that ended at it, at the one before
    for (const L of Tools.lines()) {
      if (L.from === st.id) { if (after) L.from = after.id; else delete L.from; }
      if (L.until === st.id) { if (before) L.until = before.id; else delete L.until; }
    }
    Tools.saveLines();
    plan.steps.splice(i, 1);
    rebuild(); goStep(Math.min(i, plan.steps.length - 1), false);
  }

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
    const p = normalise({ id: newId(), title: m.name, map: mapKey(m.map), mission: m.name, tokens, created: new Date().toISOString() });
    const side = missionSide(m);
    if (side) p.side = side;   // briefed for the mission's side from the start (FOR changes it)
    return p;
  }
  // Whose mission it is: the side the player flies (the campaign's), or the one its name
  // says (a co-op's "as PALA"); none for one flown on both sides, or a free flight
  function missionSide(m) {
    const mine = [...new Set((m.start || []).filter((u) => u.player).map((u) => u.faction))];
    if (mine.length === 1 && FACTION[mine[0]]) return mine[0];
    const n = /\bas\s+(BDF|PALA)\b/i.exec(m.name || '');
    return n ? (n[1].toUpperCase() === 'BDF' ? 'Boscali' : 'Primeva') : null;
  }
  function blank(key) {
    const m = Game.maps()[key];
    return normalise({ id: newId(), title: 'PLAN · ' + ((m && m.name) || key).toUpperCase(), map: key, mission: '', tokens: [], created: new Date().toISOString() });
  }
  // A mission's own title, so the briefing finds its objectives; else the plan's
  function titleFor(p) { return p.mission || p.title; }

  // The plan as a recording: a frame for each step, a minute apart, everything where the
  // plan puts it at that step (so playing it moves the units from step to step)
  function toRecording(p) {
    const esc = (s) => String(s).replace(/,/g, '\\,');
    const theater = (Game.maps()[p.map] && Game.maps()[p.map].key) || p.map;
    const out = ['FileType=text/acmi/tacview', 'FileVersion=2.2', '0,ReferenceTime=' + p.created, '0,Title=' + esc(titleFor(p)), '0,Theater=NuclearOption.' + theater];
    const prev = plan;
    plan = p;   // (poseAt reads the plan's steps)
    // heights are kept above the ground; the map's ground under it makes the altitude
    for (const tk of p.tokens) if (tk.msl != null) { const g = app.groundAt(tk.lon, tk.lat); if (g !== null) { tk.agl = Math.max(0, Math.round(tk.msl - g)); delete tk.msl; } }
    // Each step a frame; and where a unit moves on to the next, two more in between, so
    // it turns onto its path in the first TURN seconds, flies along it, and turns to the
    // heading it's given in the last (dragged, that's already along the path)
    const frames = new Map(), put = (t, line) => { if (!frames.has(t)) frames.set(t, []); frames.get(t).push(line); };
    const altOf = (tk, at, si) => {
      const up = flies(tk.type), g = app.groundAt(at.lon, at.lat);
      const agl = up ? (si === fromIdx(tk) && tk.msl != null ? tk.msl - (g || 0) : at.agl || 0) : 0;
      return [(g || 0) + agl, agl];
    };
    p.steps.forEach((st, si) => {
      p.tokens.forEach((tk, i) => {
        const at = poseAt(tk, si);
        if (!at || si > untilIdx(tk)) return;
        const ty = typeOf(tk.type), id = (i + 1).toString(16), [alt, agl] = altOf(tk, at, si);
        put(si * STEP, id + ',T=' + at.lon.toFixed(7) + '|' + at.lat.toFixed(7) + '|' + alt.toFixed(1) + '|0|0|' + (at.hdg || 0) +
          (si === fromIdx(tk) ? ',Type=' + ACMI_TYPE[ty.cat] + ',Name=' + esc(tk.type) + ',Color=' + tk.side + (tk.label ? ',CallSign=' + esc(tk.label) : '') : '') + ',AGL=' + agl.toFixed(1));
        const r = si + 1 < p.steps.length ? routeOf(tk, si + 1) : null;
        if (!r) return;   // (staying put: no turning)
        const [alt2, agl2] = altOf(tk, r.B, si + 1);
        // along a straight way the two turns are enough; a bent one, every few seconds, facing along it
        const fs = [TURN / STEP];
        if (r.bent) for (let t = TURN + 3; t < STEP - TURN; t += 3) fs.push(t / STEP);
        fs.push(1 - TURN / STEP);
        for (const f of fs) {
          const q = along(r, f);
          put(si * STEP + f * STEP, id + ',T=' + q.lon.toFixed(7) + '|' + q.lat.toFixed(7) + '|' + (alt + (alt2 - alt) * f).toFixed(1) + '|0|0|' + q.hdg + ',AGL=' + (agl + (agl2 - agl) * f).toFixed(1));
        }
      });
    });
    for (const t of [...frames.keys()].sort((a, b) => a - b)) { out.push('#' + t); out.push(...frames.get(t)); }
    out.push('#' + ((p.steps.length - 1) * STEP + 1));
    plan = prev;
    const rec = ACMI.parse(out.join('\n'));
    rec.objects.forEach((o) => { const tk = p.tokens[parseInt(o.id, 16) - 1]; if (tk) o.planTok = tk; });
    // a unit's last step: gone just after it. (Not a removal in the recording: one that
    // leaves early is read as shot down)
    plan = p;
    for (const o of rec.objects) { const u = o.planTok && untilIdx(o.planTok); if (u !== undefined && u < p.steps.length - 1) o.t1 = u * STEP + 0.5; }
    plan = prev;
    // briefed for a side: seen from it, as a player's recording is (theirs red, yours blue)
    rec.linesKey = linesKey(p);   // (the tools keep its drawings there)
    rec.forSide = FACTION[p.side] ? FACTION[p.side].toLowerCase() : null;
    rec.steps = p.steps.map((st, i) => { const ph = phaseAt(i, p); return { t: i * STEP, title: st.title, phase: st.phase ? ph : null }; });
    return rec;
  }

  // ---------- open, rebuild, leave ----------
  const stepOf = {};   // the step each plan was left at, for going back to it in this visit
  async function openPlan(p) {
    if (plan) {   // the one open, kept before changing to another
      stepOf[plan.id] = Math.round(app.state.t / STEP);
      save(true); cancelAnimationFrame(glide); heading = -1; present(false);
    }
    plan = normalise(p); placing = false; lastSel = undefined;
    if (Array.isArray(p.lines)) { app.store.set(linesKey(p), p.lines); delete p.lines; }   // (an imported plan's drawings)
    else oldLines(p);
    save(true);
    document.body.classList.add('planning');
    document.body.classList.toggle('stepped', p.steps.length > 1);
    $('planpick').hidden = true;
    await app.openRec(toRecording(p), 'plan:' + p.id, { plan: true });
    const back = stepOf[p.id];
    if (back > 0 && back < plan.steps.length) { app.seek(back * STEP); sync(true); }
    panel();
  }
  function rebuild() {
    if (!plan) return;
    document.body.classList.toggle('stepped', plan.steps.length > 1);
    const sel = app.state.selected && app.state.selected.planTok;
    const group = sel ? null : (app.state.group || []).map((o) => o.planTok).filter(Boolean);
    app.openRec(toRecording(plan), 'plan:' + plan.id, { plan: true, keep: true, select: sel, group, t: app.state.t });
    save();
  }
  // quietly: a recording is being opened instead, so nothing else to show
  function leave(quietly) {
    if (!plan) return;
    save(true);
    cancelAnimationFrame(glide); heading = -1;
    present(false);
    plan = null; placing = false;
    document.body.classList.remove('planning', 'stepped');
    $('planpanel').hidden = true; $('plcaption').hidden = true;
    if (quietly !== true) app.closePlan();
  }
  function reliefReady() { if (plan && plan.tokens.some((t) => t.msl != null || flies(t.type))) rebuild(); }

  // ---------- the panel ----------
  function panel() {
    const el = $('planpanel');
    el.hidden = false;
    const opts = types();
    // aircraft by the hangar they need: small (a shelter), medium, large
    const groups = [['unknown', 'UNKNOWN'], ['air1', 'SMALL AIRCRAFT'], ['air2', 'MEDIUM AIRCRAFT'], ['air3', 'LARGE AIRCRAFT'], ['heli', 'HELICOPTERS'], ['vehicle', 'VEHICLES'], ['ship', 'SHIPS'], ['building', 'BUILDINGS']];
    const groupOf = (o) => o.group || (o.cat === 'aircraft' ? 'air' + app.sizeClass(o.name) : o.cat);
    // two boxes: the plan's (its name, steps and phases), and under it the unit's
    el.innerHTML = '<div class="panel box" id="pl-plan">' +
      '<div class="row"><input id="pl-title" maxlength="60" title="The plan\'s name"><span id="pl-saved"></span>' +
      '<select id="pl-for" title="Who the briefing is for: a side sees its units as friendly, the enemy\'s as hostile, and only its own objectives">' +
        '<option value="">ALL SIDES</option><option value="Boscali">FOR BDF</option><option value="Primeva">FOR PALA</option></select>' +
      '<button id="pl-present" title="Present the plan as a briefing from its first step (F11 for full screen): Space or → steps on, ← back, Esc ends">PRESENT</button>' +
      '<button id="pl-export" title="Save the plan to a file, to keep or share">EXPORT</button><button id="pl-exit" title="Back to the recordings">EXIT</button></div>' +
      '<div class="row steps"><button id="pl-prev" title="The step before (,)">◀</button><b id="pl-step"></b><button id="pl-next" title="The next step: the units move to it (. or Space)">▶</button>' +
      '<button id="pl-addstep" title="A new step after this one: the units start where they are, then drag them to where they go">+ STEP</button><button id="pl-delstep" title="Remove this step, and the moves made at it">− STEP</button></div>' +
      '<div class="row"><input id="pl-phase" maxlength="32" title="Name a phase to start one at this step; it runs until a later step starts another. Clear it to carry on the phase before">' +
      '<input id="pl-steptitle" maxlength="48" placeholder="STEP TITLE" title="What happens at this step"></div></div>' +
      '<div class="panel box" id="pl-unit"><div class="row"><button id="pl-place" title="Click the map to place a unit (Esc stops)">+ PLACE</button>' +
      '<span class="sides">' + SIDES.map(([v, t, c]) => '<button data-side="' + v + '" title="' + t + '" style="--c: var(--' + c + ')"><i></i></button>').join('') + '</span>' +
      '<select id="pl-type" title="The unit\'s type">' + groups.map(([c, t]) => '<optgroup label="' + t + '">' +
        opts.filter((o) => groupOf(o) === c).map((o) => '<option value="' + o.key + '">' + o.name + '</option>').join('') + '</optgroup>').join('') + '</select>' +
      '<label title="Height above the ground">HGT <input id="pl-agl" type="number" min="0" max="20000" step="100"> M</label>' +
      '<label title="Heading">HDG <input id="pl-hdg" type="number" min="0" max="359" step="5">°</label>' +
      '<button id="pl-ccw" title="Turn left 15°">⟲</button><button id="pl-cw" title="Turn right 15°">⟳</button>' +
      '<input id="pl-label" maxlength="24" placeholder="CALLSIGN" title="A name to show on it">' +
      '<button id="pl-last" title="The picked unit, or line, arrow or zone, is gone after this step (click again to keep it)">LAST STEP</button>' +
      '<button id="pl-del" title="Remove the picked unit (Delete)">DELETE</button></div>' +
      '<div class="hint" id="pl-hint"></div></div>';
    $('pl-title').value = plan.title;
    $('pl-title').oninput = () => { plan.title = $('pl-title').value; save(); };
    $('pl-export').onclick = exportPlan;
    $('pl-exit').onclick = () => leave();
    $('pl-place').onclick = () => {   // placing puts away a drawing tool, so the next click places
      placing = !placing;
      if (placing && Tools.tool()) Tools.stop();
      mark();
    };
    el.querySelector('.sides').onclick = (e) => { const b = e.target.closest('button'); if (b) edit({ side: b.dataset.side }); };
    $('pl-type').onchange = () => edit({ type: $('pl-type').value });
    $('pl-agl').onchange = () => edit({ agl: Math.max(0, +$('pl-agl').value || 0) });
    $('pl-hdg').onchange = () => edit({ hdg: ((Math.round(+$('pl-hdg').value || 0) % 360) + 360) % 360 });
    $('pl-ccw').onclick = () => turn(-15);
    $('pl-cw').onclick = () => turn(15);
    $('pl-label').onchange = () => edit({ label: $('pl-label').value.trim() });
    $('pl-del').onclick = del;
    $('pl-last').onclick = toggleLast;
    $('pl-present').onclick = () => { $('pl-present').blur(); present(true); };
    $('pl-for').value = plan.side || '';
    $('pl-for').onchange = () => { if ($('pl-for').value) plan.side = $('pl-for').value; else delete plan.side; $('pl-for').blur(); save(); rebuild(); sync(true); };
    $('pl-prev').onclick = () => goStep(cur() - 1, false);
    $('pl-next').onclick = () => goStep(cur() + 1, true);
    $('pl-addstep').onclick = addStep;
    $('pl-delstep').onclick = delStep;
    $('pl-steptitle').oninput = () => { plan.steps[cur()].title = $('pl-steptitle').value; app.state.rec.steps[cur()].title = plan.steps[cur()].title; save(); caption(); };
    // the phase: kept as typed; the timeline's marks are redrawn once it's done
    $('pl-phase').oninput = () => { const v = $('pl-phase').value.trim(); if (v) plan.steps[cur()].phase = v; else delete plan.steps[cur()].phase; save(); caption(); };
    $('pl-phase').onchange = () => { $('pl-phase').blur(); rebuild(); };
    for (const i of el.querySelectorAll('input, select')) i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') i.blur(); });
    lastSel = undefined; lastStep = -1; sync(); mark();
  }
  function picked() { const o = app.state.selected; return o && o.planTok && plan && plan.tokens.includes(o.planTok) ? o.planTok : null; }
  // A change from the panel: to the picked unit, or to what the next one gets
  function edit(ch) {
    const tk = picked();
    if (ch.type && !flies(ch.type)) ch.agl = 0;
    if (!tk) { Object.assign(next, ch); if (ch.type && flies(ch.type) && !next.agl) next.agl = 1500; sync(true); return; }
    // where it stands is the step's; what it is, all of them
    const pose = {}, rest = {};
    for (const [k, v] of Object.entries(ch)) (POSE.includes(k) ? pose : rest)[k] = v;
    Object.assign(tk, rest);
    if (Object.keys(pose).length) setPose(tk, pose);
    if (ch.type && flies(ch.type) && !(poseAt(tk, cur()) || {}).agl) setPose(tk, { agl: 1500 });
    rebuild(); sync(true);
  }
  function turn(by) { const tk = picked(); const h = (((tk ? (poseAt(tk, cur()) || tk).hdg : next.hdg) || 0) + by + 360) % 360; edit({ hdg: h }); }
  // ---------- copy and paste ----------
  // Ctrl+C takes the picked unit (or the group) as it stands at the step on screen;
  // Ctrl+V puts copies down with their middle at the pointer (or a little aside, with the
  // pointer off the map), keeping their places and headings. They're there from the step
  // on screen, and are picked after. A callsign ending in a number gets the next one free
  let clip = null, pointerAt = null, pastes = 0;
  function copy() {
    const i = cur(), tk = picked();
    const toks = tk ? [tk] : (app.state.group || []).map((o) => o.planTok).filter((t) => t && plan.tokens.includes(t));
    const items = toks.map((t) => { const p = poseAt(t, i); return p && { type: t.type, side: t.side, label: t.label || '', lon: p.lon, lat: p.lat, agl: p.agl || 0, hdg: p.hdg || 0 }; }).filter(Boolean);
    if (!items.length) return false;
    clip = items; pastes = 0;
    app.say((items.length > 1 ? items.length + ' UNITS' : 'THE UNIT') + ' COPIED · CTRL+V PUTS ' + (items.length > 1 ? 'THEM' : 'IT') + ' DOWN AT THE POINTER');
    return true;
  }
  function nextLabel(label) {
    const m = /^(.*?)(\d+)$/.exec(label || '');
    if (!m) return label || '';
    let n = 0;
    for (const t of plan.tokens) { const k = /^(.*?)(\d+)$/.exec(t.label || ''); if (k && k[1] === m[1]) n = Math.max(n, +k[2]); }
    return m[1] + (n + 1);
  }
  function paste() {
    if (!clip || !clip.length) return;
    const i = cur(), mid = [clip.reduce((a, c) => a + c.lon, 0) / clip.length, clip.reduce((a, c) => a + c.lat, 0) / clip.length];
    pastes++;
    let to = [mid[0] + pastes * 1000 / DEG, mid[1]];   // (no pointer: a kilometre aside each time)
    if (pointerAt && lastEnv) {   // drawn under the pointer, at their height (as a drag keeps them)
      const g = app.unproject(pointerAt[0], pointerAt[1]);
      if (g) {
        const air = clip.some((c) => flies(c.type)), agl = clip.reduce((a, c) => a + c.agl, 0) / clip.length, alt = (app.groundAt(g.lng, g.lat) || 0) + (air ? agl : 0);
        const z = lastEnv.unitZ({ kind: air ? 'air' : 'ground' }, { lon: g.lng, lat: g.lat, alt });
        to = atHeight(pointerAt[0], pointerAt[1], z) || [g.lng, g.lat];
      }
    }
    const made = clip.map((c, k) => {
      const tk = { id: 't' + newId() + k, type: c.type, side: c.side, label: nextLabel(c.label), lon: c.lon - mid[0] + to[0], lat: c.lat - mid[1] + to[1], agl: c.agl, hdg: c.hdg };
      if (i > 0) tk.from = plan.steps[i].id;
      plan.tokens.push(tk);
      return tk;
    });
    cancelAnimationFrame(glide); heading = -1; app.setPlaying(false); app.seek(i * STEP);
    // picked after: one, or the lot as a group (found again when the plan is rebuilt)
    if (made.length > 1) { app.state.selected = null; app.state.group = made.map((tk) => ({ planTok: tk })); }
    else { app.state.group = []; app.state.selected = { planTok: made[0] }; }
    rebuild(); sync(true);
    app.say((made.length > 1 ? made.length + ' UNITS' : 'UNIT') + ' PASTED');
  }
  function del() {
    const tk = picked(); if (!tk) return;
    plan.tokens.splice(plan.tokens.indexOf(tk), 1);
    app.select(null); rebuild(); sync(true);
  }
  // The panel shows the picked unit, or what the next one gets
  let lastStep = -1;
  function sync(force) {
    if (!plan || $('planpanel').hidden) return;
    const tk = picked(), i = cur();
    // LAST STEP: on what's picked, a unit or a line (picking a line doesn't come through here)
    const x = lastTarget(), last = $('pl-last'), on = !!x && x.it.until === plan.steps[i].id, off = !x || plan.steps.length < 2;
    if (last.disabled !== off) last.disabled = off;
    if (last.classList.contains('on') !== on) last.classList.toggle('on', on);
    if (i !== lastStep || force) {
      if (i !== lastStep) Tools.stepChanged();
      lastStep = i;
      $('pl-step').textContent = 'STEP ' + (i + 1) + '/' + plan.steps.length;
      if (document.activeElement !== $('pl-steptitle')) $('pl-steptitle').value = plan.steps[i].title || '';
      if (document.activeElement !== $('pl-phase')) {
        // its own phase's name, or the one it carries on in, as a hint
        const ph = phaseAt(i);
        $('pl-phase').value = plan.steps[i].phase || '';
        $('pl-phase').placeholder = ph ? 'PHASE ' + ph.n + ': ' + ph.name.toUpperCase() + ' (NAME ONE TO START A NEW PHASE)' : 'PHASE: NAME ONE TO START IT HERE';
      }
      caption(true); counter();
      $('pl-prev').disabled = i === 0; $('pl-delstep').disabled = plan.steps.length < 2;
      force = true;
    }
    if (!force && tk === lastSel) return;
    lastSel = tk;
    const at = tk && poseAt(tk, i), v = tk ? Object.assign({}, tk, at || {}) : next, el = $('planpanel');
    // the side buttons in the colours the units are drawn in: blue yours, red theirs
    const rs = app.state.rec, f = rs && rs.friendly;
    for (const b of el.querySelectorAll('.sides button')) {
      b.classList.toggle('on', b.dataset.side === v.side);
      const sd = (SIDES.find((x) => x[0] === b.dataset.side) || [])[2];
      b.style.setProperty('--c', 'var(--' + (!f || sd === 'neutral' ? sd : sd === f ? 'blue' : 'red') + ')');
    }
    $('pl-type').value = v.type;
    $('pl-agl').value = tk && tk.msl != null && i <= fromIdx(tk) ? Math.round(tk.msl) : Math.round(v.agl || 0);
    $('pl-agl').disabled = !flies(v.type);
    $('pl-hdg').value = Math.round(v.hdg || 0);
    $('pl-label').value = (tk && tk.label) || '';
    $('pl-label').disabled = $('pl-del').disabled = !tk;
    $('pl-unit').classList.toggle('editing', !!tk);
    mark();
  }
  function mark() {
    if (!plan || !$('pl-place')) return;
    $('pl-place').classList.toggle('on', placing);
    const tk = picked();
    $('pl-hint').textContent = placing ? 'CLICK THE MAP TO PLACE ' + (typeOf(next.type).name || 'A UNIT').toUpperCase() + ' · ESC TO STOP' :
      tk ? 'EDITING ' + (typeOf(tk.type).name).toUpperCase() + (tk.label ? ' · ' + tk.label.toUpperCase() : '') + ' · DRAG IT TO MOVE' + (cur() > fromIdx(tk) ? ' AT THIS STEP' : '') + ' · DELETE REMOVES IT · ESC LETS GO' :
      'PICK A UNIT TO EDIT IT, DRAG ONE TO MOVE IT, OR + PLACE · + STEP, THEN DRAG UNITS TO WHERE THEY GO NEXT · ▶ OR SPACE PLAYS IT';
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
    if (presenting) return true;   // a briefing: the map pans and turns, nothing is picked or moved
    if (dragged) { dragged = false; return true; }
    if (placing && !unit) {
      const at = ll(e); if (!at) return true;
      const tk = { id: 't' + newId(), type: next.type, side: next.side, label: '', lon: at[0], lat: at[1], agl: flies(next.type) ? next.agl : 0, hdg: next.hdg };
      if (cur() > 0) tk.from = plan.steps[cur()].id;   // there from this step on
      app.seek(cur() * STEP);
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
    // A field being edited in the planner (height, heading, callsign, a title) takes its new
    // value when the pointer goes down anywhere else: the map's own handlers keep the focus
    // from moving, so it wouldn't otherwise
    addEventListener('pointerdown', (e) => {
      const a = document.activeElement;
      if (plan && a && (a.tagName === 'INPUT' || a.tagName === 'SELECT') && a.closest('#planpanel') && !e.target.closest('#planpanel')) a.blur();
    }, true);
    // right-dragging a unit: no menu after it
    c.addEventListener('contextmenu', (e) => { if (plan && !presenting && (turning || app.unitAt(e))) e.preventDefault(); }, true);
    c.addEventListener('dblclick', (e) => {   // the route handle, double-clicked: straight again
      if (!plan || presenting || !handles.length) return;
      const r = app.map.getCanvas().getBoundingClientRect();
      if (!nearHandle(e.clientX - r.left, e.clientY - r.top)) return;
      const { tk, i } = handle;
      e.preventDefault(); e.stopPropagation();
      if (!tk.bend || !tk.bend[plan.steps[i].id]) return;
      straighten(tk, i);
      for (const t of sameBend(tk, i)) faceAlong(t, i);
      rebuild();
    }, true);
    c.addEventListener('mousedown', (e) => {
      // a token drags whether or not PLACE is on, and with the select tool; the drawing
      // tools keep their own drags
      if (!plan || presenting || (Tools.active() && Tools.tool() !== 'select')) return;
      if (e.button === 2) {   // right-drag on a unit turns it (off one, the map turns, as ever)
        const o = app.unitAt(e);
        if (!o || !o.planTok) return;
        cancelAnimationFrame(glide); heading = -1;
        app.seek(cur() * STEP);
        const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (inGroup(o) && groupNow()) { if (startTurn(null, null, true, x, y)) { e.preventDefault(); e.stopPropagation(); } return; }   // one of the group: the formation turns
        app.select(o, false);
        if (startTurn(o, o.planTok)) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      if (e.button !== 0 || e.shiftKey) return;
      {   // the picked unit's turning knob, then its route handle: turning it, bending its way into this step
        const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (knob && Math.hypot(x - knob.x, y - knob.y) < 11 && startTurn(knob.o, knob.tk, knob.group, x, y)) { e.preventDefault(); e.stopPropagation(); return; }
        if (nearHandle(x, y)) {
          const { tk, i, z } = handle;
          bendDrag = { tk, i, z, moved: false, dx: handle.x - x, dy: handle.y - y };   // (held at its height as it's dragged)
          app.setPlaying(false);
          e.preventDefault(); e.stopPropagation(); return;
        }
      }
      const o = app.unitAt(e);
      if (!o || !o.planTok) return;
      // a drag moves it at the step on screen: its frame for that step
      cancelAnimationFrame(glide); heading = -1;
      const st = cur(), k = o.st.findIndex((t) => t === st * STEP);
      if (k < 0) return;
      app.setPlaying(false); app.seek(st * STEP);
      // the gap on screen between the unit and its spot on the ground (it's drawn at its
      // height), kept as it's dragged so it stays under the pointer
      const r = app.map.getCanvas().getBoundingClientRect(), g = app.P()(o.slon[k], o.slat[k], app.groundZ(o.slon[k], o.slat[k]));
      drag = { o, k, st, moved: false, dx: e.clientX - r.left - g[0], dy: e.clientY - r.top - g[1] };
      // one of a group: the others come along, keeping their places
      const m = inGroup(o) && groupNow();
      if (m) { drag.lon0 = o.slon[k]; drag.lat0 = o.slat[k]; drag.m = m.filter((u) => u.o !== o); }
      e.preventDefault(); e.stopPropagation();
    }, true);
    addEventListener('mousemove', (e) => {
      if (plan) {
        const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        pointerAt = e.target === app.map.getCanvas() ? [x, y] : null;   // (for a paste)
        overHandle = !!nearHandle(x, y);
        overKnob = !!knob && Math.hypot(x - knob.x, y - knob.y) < 11;
        if (turning) { turnTo(x, y, e.shiftKey); return; }
        if (bendDrag) {
          const g = atHeight(x + bendDrag.dx, y + bendDrag.dy, bendDrag.z);
          if (g) { bendTo(bendDrag.tk, bendDrag.i, g[0], g[1]); sameBend(bendDrag.tk, bendDrag.i); bendDrag.moved = true; }
          return;
        }
      }
      if (!drag) return;
      const r = app.map.getCanvas().getBoundingClientRect(), p = app.unproject(e.clientX - r.left - drag.dx, e.clientY - r.top - drag.dy);
      if (!p) return;
      const at = [p.lng, p.lat];
      const o = drag.o, k = drag.k, g = app.groundAt(at[0], at[1]), agl = +((poseAt(o.planTok, drag.st) || o.planTok).agl || 0);
      o.slon[k] = at[0]; o.slat[k] = at[1];
      if (g !== null) o.salt[k] = g + (flies(o.planTok.type) ? agl : 0);
      for (const u of drag.m || []) {
        const lon = u.lon + at[0] - drag.lon0, lat = u.lat + at[1] - drag.lat0, gu = app.groundAt(lon, lat), au = +((poseAt(u.tk, drag.st) || u.tk).agl || 0);
        u.o.slon[u.k] = lon; u.o.slat[u.k] = lat;
        if (gu !== null) u.o.salt[u.k] = gu + (flies(u.tk.type) ? au : 0);
      }
      drag.moved = true;
    });
    addEventListener('mouseup', () => {
      if (turning) {
        const t = turning; turning = null;
        dragged = true;   // (the click that follows is the turn's)
        if (t.moved && t.group) { for (const u of t.m) if (u.to) setPose(u.tk, u.to, t.i); rebuild(); sync(true); }
        else if (t.moved) { setPose(t.tk, { hdg: t.hdg }, t.i); rebuild(); sync(true); }
        return;
      }
      if (bendDrag) {
        const b = bendDrag; bendDrag = null;
        dragged = true;   // (the click that follows is the handle's, not a pick on the map)
        if (b.moved) { for (const t of sameBend(b.tk, b.i)) faceAlong(t, b.i); rebuild(); }
        return;
      }
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      dragged = true;
      // each unit moved (a group's, all of them); moved at a later step, each turns to face
      // the way it went
      for (const u of [{ o: d.o, k: d.k }].concat(d.m || [])) {
        const tk = u.o.planTok, to = { lon: u.o.slon[u.k], lat: u.o.slat[u.k] };
        const was = d.st > fromIdx(tk) && poseAt(tk, d.st - 1);
        if (was) { const dx = to.lon - was.lon, dy = to.lat - was.lat; if (Math.hypot(dx, dy) * DEG > 200) to.hdg = Math.round((Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360); }
        setPose(tk, to, d.st);
        if (tk.bend && tk.bend[plan.steps[d.st].id]) faceAlong(tk, d.st);   // (a bent way: along its end)
      }
      if (!d.m) app.select(d.o, false);   // (a group stays a group)
      rebuild();
    });
  }
  // ---------- the picked unit's way into this step, and its handle to bend it ----------
  // Drawn dashed from where it stood at the step before; the ring in its middle drags
  // to bend the way (it turns as it goes, and arrives facing along it); double-click
  // the ring to straighten it
  let handle = null, handles = [], bendDrag = null, overHandle = false;
  function routeZ(env, tk, r) {   // heights along it, as the unit's drawn: above the sea on raised ground, else above the ground
    const up = flies(tk.type), E = env.E, a = r.A.agl || 0, b = r.B.agl || 0;
    if (!env.raised) return (p, f) => (up ? a + (b - a) * f : 0) * E;
    const za = env.gh(r.A.lon, r.A.lat) + a, zb = env.gh(r.B.lon, r.B.lat) + b;
    return (p, f) => (up ? za + (zb - za) * f : env.gh(p[0], p[1])) * E;
  }
  let lastEnv = null;   // (how units are drawn: for a paste)
  function draw(env) {
    handle = null; handles = []; knob = null; lastEnv = env;
    if (!plan || presenting || (Tools.active() && Tools.tool() !== 'select')) return;
    drawRoute(env); drawKnob(env);
  }
  // The picked unit's turning knob: just ahead of its nose, on a short stalk. Drag it and
  // the unit turns to face the pointer (Shift: in 15° steps); right-dragging the unit
  // itself does the same. Its heading at the step on screen, as HDG sets it.
  // A group's knob stands ahead of its middle: turning it (or right-dragging one of the
  // group) swings the group round its middle as a formation, each unit turned as much
  let knob = null, turning = null, overKnob = false;
  // the group's units at the step on screen (two or more), with their frames for it
  function groupNow() {
    const g = app.state.group, i = cur();
    if (!plan || app.state.selected || !g || g.length < 2 || Math.abs(app.state.t - i * STEP) > 0.01) return null;
    const m = [];
    for (const o of g) {
      if (!o.planTok || !plan.tokens.includes(o.planTok)) continue;
      const k = o.st.findIndex((t) => t === i * STEP);
      if (k >= 0) m.push({ o, tk: o.planTok, k, lon: o.slon[k], lat: o.slat[k], hdg: o.shdg[k] });
    }
    return m.length > 1 ? m : null;
  }
  // the way a group faces: its units' headings, averaged round the compass
  function facing(m) {
    const sx = m.reduce((a, u) => a + Math.sin(u.hdg * Math.PI / 180), 0), sy = m.reduce((a, u) => a + Math.cos(u.hdg * Math.PI / 180), 0);
    return (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360;
  }
  const inGroup = (o) => (app.state.group || []).includes(o);
  function drawKnob(env) {
    const o = app.state.selected, tk = picked(), i = cur(), { ctx, P } = env;
    let c, z, hdg, at;
    if (tk && o) {
      if (Math.abs(app.state.t - i * STEP) > 0.01 || i > untilIdx(tk) || i < fromIdx(tk)) return;   // (at a step, not between)
      const s = ACMI.stateAt(o, app.state.t);
      if (!s) return;
      z = env.unitZ(o, s); at = [s.lon, s.lat]; hdg = turning ? turning.hdg : s.hdg;
    } else {
      const m = groupNow();
      if (!m) return;
      at = [m.reduce((a, u) => a + u.lon, 0) / m.length, m.reduce((a, u) => a + u.lat, 0) / m.length];
      z = m.reduce((a, u) => a + env.unitZ(u.o, ACMI.stateAt(u.o, app.state.t) || { lon: u.lon, lat: u.lat, alt: u.o.salt[u.k] }), 0) / m.length;
      hdg = turning && turning.group ? turning.face + turning.by : facing(m);
    }
    c = P(at[0], at[1], z);
    const rad = hdg * Math.PI / 180, e = 0.002, a = P(at[0] + Math.sin(rad) * e, at[1] + Math.cos(rad) * e, z);
    if (!c[2] || !a[2]) return;
    let dx = a[0] - c[0], dy = a[1] - c[1]; const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
    const group = !(tk && o), reach = group ? 44 : 34, k = [c[0] + dx * reach, c[1] + dy * reach];
    const hi = (env.look.ui && env.look.ui.hi) || '#fff', bg = (env.look.ui && env.look.ui.bg) || '#000', on = overKnob || turning;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.55; ctx.strokeStyle = bg; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(c[0] + dx * (group ? 0 : 14), c[1] + dy * (group ? 0 : 14)); ctx.lineTo(k[0], k[1]); ctx.stroke();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = hi; ctx.lineWidth = 1.5; ctx.stroke();
    if (group) {   // the middle it turns round: a small cross
      ctx.beginPath(); ctx.moveTo(c[0] - 5, c[1]); ctx.lineTo(c[0] + 5, c[1]); ctx.moveTo(c[0], c[1] - 5); ctx.lineTo(c[0], c[1] + 5); ctx.stroke();
    }
    ctx.globalAlpha = 0.8; ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(k[0], k[1], on ? 7.5 : 6, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = hi; ctx.lineWidth = on ? 2.4 : 1.8; ctx.stroke();
    // a curved arrow inside it: it turns
    ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(k[0], k[1], 3, -0.6, Math.PI * 1.1); ctx.stroke();
    if (turning) {   // the heading, as it's turned (a group: by how much)
      const t = turning.group ? 'TURN ' + (turning.by > 0 ? '+' : '') + Math.round(turning.by) + '°' : 'HDG ' + String(Math.round(hdg) % 360).padStart(3, '0') + '°';
      ctx.font = '600 12px ' + ((env.look.ui && env.look.ui.font) || 'monospace');
      ctx.textAlign = dx >= 0 ? 'left' : 'right'; ctx.textBaseline = 'middle';
      const tx = k[0] + (dx >= 0 ? 12 : -12), ty = k[1];
      ctx.lineWidth = 3; ctx.strokeStyle = bg; ctx.strokeText(t, tx, ty); ctx.fillStyle = hi; ctx.fillText(t, tx, ty);
    }
    ctx.restore();
    knob = { x: k[0], y: k[1], o, tk, z, lon: at[0], lat: at[1], hdg, group };
  }
  // the bearing from a spot to the pointer (on the screen at height z)
  function bearingTo(x, y, z, lon, lat) {
    const g = atHeight(x, y, z);
    if (!g) return null;
    return (Math.atan2((g[0] - lon) * Math.cos(lat * Math.PI / 180), g[1] - lat) * 180 / Math.PI + 360) % 360;
  }
  function turnTo(x, y, snap) {
    const b = bearingTo(x, y, turning.z, turning.lon, turning.lat);
    if (b === null) return;
    turning.moved = true;
    if (!turning.group) {
      const h = snap ? (Math.round(b / 15) * 15) % 360 : Math.round(b) % 360;
      turning.hdg = h;
      const k = turning.o.st.findIndex((t) => t === turning.i * STEP);
      if (k >= 0) turning.o.shdg[k] = h;   // (shown at once; kept on letting go)
      return;
    }
    // a group: how far round from where the drag began, -180..180
    let by = ((b - turning.a0 + 540) % 360) - 180;
    by = snap ? Math.round(by / 15) * 15 : Math.round(by);
    turning.by = by;
    const r = by * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), cl = Math.cos(turning.lat * Math.PI / 180);
    for (const u of turning.m) {
      const ex = (u.lon - turning.lon) * cl, ny = u.lat - turning.lat;   // east and north of the middle
      const e2 = ex * cs + ny * sn, n2 = -ex * sn + ny * cs;   // (clockwise, as a heading turns)
      u.to = { lon: turning.lon + e2 / cl, lat: turning.lat + n2, hdg: Math.round(((u.hdg + by) % 360 + 360) % 360) };
      u.o.slon[u.k] = u.to.lon; u.o.slat[u.k] = u.to.lat; u.o.shdg[u.k] = u.to.hdg;
      const g = app.groundAt(u.to.lon, u.to.lat), agl = +((poseAt(u.tk, turning.i) || u.tk).agl || 0);
      if (g !== null) u.o.salt[u.k] = g + (flies(u.tk.type) ? agl : 0);
    }
  }
  // a press here is the planner's: on a turning knob or a route's ring (so the select
  // tool doesn't start a box)
  function grabs(e) {
    if (!plan || presenting || e.button !== 0) return false;
    const r = app.map.getCanvas().getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return !!((knob && Math.hypot(x - knob.x, y - knob.y) < 11) || nearHandle(x, y));
  }
  // a right-drag here turns a planned unit (so the map doesn't turn)
  function turnsUnit(e) {
    if (!plan || presenting || (Tools.active() && Tools.tool() !== 'select')) return false;
    const o = app.unitAt(e);
    return !!(o && o.planTok);
  }
  // a turn begins: one unit, or (group) the group round its middle; x, y the pointer
  function startTurn(o, tk, group, x, y) {
    if (group) {
      const m = groupNow();
      if (!m) return false;
      const lon = m.reduce((a, u) => a + u.lon, 0) / m.length, lat = m.reduce((a, u) => a + u.lat, 0) / m.length;
      const z = knob && knob.group ? knob.z : app.groundZ(lon, lat);
      const a0 = bearingTo(x, y, z, lon, lat);
      if (a0 === null) return false;
      turning = { group: true, m, i: cur(), z, lon, lat, a0, by: 0, face: facing(m), moved: false };
      app.setPlaying(false);
      return true;
    }
    const s = ACMI.stateAt(o, app.state.t);
    if (!s) return false;
    const z = (knob && knob.o === o) ? knob.z : app.groundZ(s.lon, s.lat);
    turning = { o, tk, i: cur(), z, lon: s.lon, lat: s.lat, hdg: s.hdg, moved: false };
    app.setPlaying(false);
    return true;
  }
  function drawRoute(env) { for (const tk of routed()) drawRouteOf(env, tk); }
  function drawRouteOf(env, tk) {
    const i = cur(), r = routeOf(tk, i);
    if (!r) return;
    const { ctx, P } = env, z = routeZ(env, tk, r), L = r.cum[r.cum.length - 1];
    const hi = (env.look.ui && env.look.ui.hi) || '#fff', bg = (env.look.ui && env.look.ui.bg) || '#000';
    const sp = r.pts.map((p, k) => P(p[0], p[1], z(p, r.cum[k] / (L || 1))));
    if (sp.some((q) => !q[2])) return;
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    const path = () => { ctx.beginPath(); sp.forEach((q, k) => (k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); };
    path(); ctx.globalAlpha = 0.55; ctx.strokeStyle = bg; ctx.lineWidth = 4.5; ctx.stroke();
    path(); ctx.globalAlpha = 0.9; ctx.setLineDash([7, 5]); ctx.strokeStyle = hi; ctx.lineWidth = 1.8; ctx.stroke(); ctx.setLineDash([]);
    const fH = r.cum[24] / (L || 1), zH = z(r.H, fH), h = P(r.H[0], r.H[1], zH);
    if (h[2]) {
      const on = (overHandle && handle && handle.tk === tk) || (bendDrag && bendDrag.tk === tk);
      ctx.globalAlpha = 0.75; ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(h[0], h[1], on ? 8 : 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = hi; ctx.lineWidth = on ? 2.4 : 1.8; ctx.stroke();
      if (r.bent) { ctx.fillStyle = hi; ctx.beginPath(); ctx.arc(h[0], h[1], 2.5, 0, Math.PI * 2); ctx.fill(); }
      handles.push({ x: h[0], y: h[1], z: zH, tk, i });
    }
    ctx.restore();
  }
  // the spot at height z (as drawn) under a point on the screen
  function atHeight(x, y, z) {
    const g = app.unproject(x, y);
    if (!g) return null;
    let lon = g.lng, lat = g.lat;
    const P = app.P(), e = 1e-4;
    for (let k = 0; k < 8; k++) {
      const p = P(lon, lat, z), dx = x - p[0], dy = y - p[1];
      if (Math.hypot(dx, dy) < 0.3) break;
      const px = P(lon + e, lat, z), py = P(lon, lat + e, z);
      const a = (px[0] - p[0]) / e, b = (py[0] - p[0]) / e, c = (px[1] - p[1]) / e, d = (py[1] - p[1]) / e, det = a * d - b * c;
      if (!det) break;
      lon += (d * dx - b * dy) / det; lat += (a * dy - c * dx) / det;
    }
    return [lon, lat];
  }
  // the ring under a point, if any (and it's the one acted on)
  function nearHandle(x, y) {
    let best = null, bd = 11;
    for (const h of handles) { const d = Math.hypot(x - h.x, y - h.y); if (d < bd) { bd = d; best = h; } }
    if (best) handle = best;
    return best;
  }
  // the units whose routes are shown: the picked one, or a group's
  function routed() {
    const tk = picked();
    if (tk) return [tk];
    const g = (app.state.group || []).map((o) => o.planTok).filter((t) => t && plan.tokens.includes(t));
    return g.length > 1 ? g : [];
  }
  // a route bent (or straightened) at step i: a group's all the same way, so a formation
  // keeps its shape round the curve
  function sameBend(tk, i) {
    const id = plan.steps[i].id, b = tk.bend && tk.bend[id], all = routed();
    if (!all.includes(tk)) return [tk];
    for (const t of all) {
      if (t === tk) continue;
      if (b) { t.bend = t.bend || {}; t.bend[id] = b.slice(); } else straighten(t, i);
    }
    return all;
  }
  // the handle to a bend: [along, across] of the move from where it was to where it goes
  function bendTo(tk, i, lon, lat) {
    const A = poseAt(tk, i - 1), B = poseAt(tk, i), dx = B.lon - A.lon, dy = B.lat - A.lat, L2 = dx * dx + dy * dy, rx = lon - A.lon, ry = lat - A.lat;
    const u = (rx * dx + ry * dy) / L2, v = (rx * -dy + ry * dx) / L2;
    tk.bend = tk.bend || {};
    tk.bend[plan.steps[i].id] = [+u.toFixed(4), +v.toFixed(4)];
  }
  function straighten(tk, i) {
    if (!tk.bend) return;
    delete tk.bend[plan.steps[i].id];
    if (!Object.keys(tk.bend).length) delete tk.bend;
  }
  // arriving, it faces along the way it came (as a unit dragged there does)
  function faceAlong(tk, i) { const r = routeOf(tk, i); if (r) setPose(tk, { hdg: along(r, 1).hdg }, i); }

  // the pointer over a token: it can be dragged (or is being)
  function cursor(unit) {
    if (!plan) return null;
    if (bendDrag || turning) return 'grabbing';
    if ((overHandle || overKnob) && !presenting) return 'grab';
    if (drag) return 'grabbing';
    if (presenting) return 'default';
    if (unit && unit.planTok && (!Tools.active() || Tools.tool() === 'select')) return 'grab';
    return placing ? 'crosshair' : null;
  }
  // ---------- presenting: the plan as a briefing (F11, the browser's own, for full screen) ----------
  // Only the map, the title, the caption and where the briefing has got to; the keys
  // (or a presentation clicker's) step it, Esc ends it
  let presenting = false, endTimer = 0;
  function present(on) {
    if (on === presenting || !plan) return;
    presenting = on;
    document.body.classList.toggle('presenting', on);
    // the map's own keys (arrows pan, + and - zoom) wait: the arrows step the briefing
    if (on) app.map.keyboard.disable(); else app.map.keyboard.enable();
    if (on) {
      cancelAnimationFrame(glide); heading = -1; placing = false; app.select(null); Tools.stop();
      goStep(0, false);
      // how to drive it, for a few seconds
      const h = $('plkeys'); h.hidden = false; h.classList.remove('gone'); clearTimeout(endTimer); endTimer = setTimeout(() => h.classList.add('gone'), 4000);
    } else {
      $('plkeys').hidden = true; clearTimeout(endTimer);
      sync(true);
    }
    counter(); mark();
  }
  // STEP 2 / 5, with a pip for each step, the phases' first ones taller
  function counter() {
    const el = $('plcount');
    if (!el) return;
    el.hidden = !presenting;
    if (!presenting) return;
    const i = cur(), n = plan.steps.length;
    el.innerHTML = '<span>' + (i + 1 === n ? 'END · ' : '') + 'STEP ' + (i + 1) + ' / ' + n + '</span><i>' +
      plan.steps.map((st, j) => '<b class="' + (j < i ? 'done' : j === i ? 'now' : '') + (st.phase ? ' ph' : '') + '"></b>').join('') + '</i>';
  }
  function key(e) {
    if (!plan) return false;
    if (e.key === 'Escape' && !$('planpick').hidden) { $('planpick').hidden = true; e.preventDefault(); return true; }   // the list of plans, shut
    if (presenting) {
      const k = e.key;
      if (k === 'Escape') present(false);
      else if (k === ' ' || k === '.' || k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === 'Enter') goStep(aim() + 1, !e.shiftKey);
      else if (k === ',' || k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') goStep(aim() - 1, false);
      else if (k === 'Home') goStep(0, false);
      else if (k === 'End') goStep(plan.steps.length - 1, false);
      else return true;   // nothing else while presenting: the tools' and the app's keys wait
      e.preventDefault();
      return true;
    }
    if (e.key === 'Escape' && placing) { placing = false; mark(); return true; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && picked()) { del(); e.preventDefault(); return true; }
    // Ctrl+C / Ctrl+V: the picked unit or group, copied, and put down at the pointer
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'c' || e.key === 'C') && !String(getSelection() || '') && copy()) { e.preventDefault(); return true; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'v' || e.key === 'V') && clip) { paste(); e.preventDefault(); return true; }
    // the steps: on, with the units moving to it, or back
    if (e.key === '.' || e.key === ' ' || e.key === 'ArrowRight') { goStep(aim() + 1, !e.shiftKey); e.preventDefault(); return true; }
    if (e.key === ',' || e.key === 'ArrowLeft') { goStep(aim() - 1, false); e.preventDefault(); return true; }
    return false;
  }

  // ---------- the picker: missions, blank maps, your plans ----------
  // PLAN (J): the list of plans, to start one or to change to another (from inside a
  // plan too: EXIT in the panel is what leaves)
  function open() {
    app.closeMenus();
    if (plan && !$('planpick').hidden) { $('planpick').hidden = true; return; }   // pressed again: shut the list
    const el = $('planpick');
    if (!Game.ready()) { el.hidden = false; el.querySelector('.inner').innerHTML = '<h2>PLAN</h2><p class="hint">Planning needs the game\'s files: OPEN, then CHOOSE GAME FOLDER… first.</p><div class="row"><button class="btn" id="pp-close">CLOSE</button></div>'; $('pp-close').onclick = () => { el.hidden = true; }; return; }
    const maps = Object.fromEntries(Object.entries(Game.maps()).filter(([, m]) => !/encyclopedia/i.test(m.name || '')));   // (not the game's unit viewer)
    const missions = Object.values(Game.missions()).filter((m) => !m.custom);
    const mapName = (k) => (maps[k] && maps[k].name) || k;
    const byMap = new Map();
    for (const m of missions) { const k = mapKey(m.map); if (!byMap.has(k)) byMap.set(k, []); byMap.get(k).push(m); }
    const saved = index();   // (the browser's list at once; the folder's when the server answers)
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    el.querySelector('.inner').innerHTML =
      '<h2>PLAN</h2><p class="hint">Start from one of the game\'s missions (its units where they start, its objectives and airbases), a custom mission, or a blank map. EXPORT saves a plan to a file to share.</p>' +
      '<div id="pp-yours">' + yours(saved, null, mapName) + '</div>' +
      '<h2 class="sub">A BLANK MAP</h2><div class="row">' + Object.keys(maps).map((k) => '<button class="btn" data-blank="' + esc(k) + '">' + esc(mapName(k)).toUpperCase() + '</button>').join('') + '</div>' +
      '<h2 class="sub">A MISSION</h2>' + [...byMap].map(([k, list]) => '<div class="mgroup"><b>' + esc(mapName(k)).toUpperCase() + '</b>' +
        list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((m) => '<button data-mission="' + esc(m.name) + '">' + esc(m.name) + '</button>').join('') + '</div>').join('') +
      '<h2 class="sub">CUSTOM MISSIONS</h2><div class="mgroup" id="pp-custom"><b>LOOKING…</b></div>' +
      '<div class="row"><label class="btn" title="A plan file, or a mission file from the game\'s mission editor">OPEN A PLAN OR MISSION FILE…<input id="pp-file" type="file" accept=".json" hidden></label><button class="btn" id="pp-close">CLOSE</button></div>';
    el.hidden = false;
    el.onclick = (e) => {
      const b = e.target.closest('[data-del],[data-plan],[data-demo],[data-blank],[data-mission],[data-custom]');
      if (!b) return;
      if (b.dataset.del) {
        e.stopPropagation();
        // the list stays open, the row gone, so several can go one after another. A plan with
        // a file goes to plans/deleted/ (it can come back), so it isn't asked about; one kept
        // only in this browser is
        const id = b.dataset.del, li = b.closest('li'), t = li.querySelector('span').textContent.replace(/ · OPEN$/, '');
        const f = disk && disk.files[id];
        if (!f && !confirm('Delete ' + t + '?\n\nIt\'s kept only in this browser: deleted, it\'s gone.')) return;
        if (plan && plan.id === id) leave();   // (the one open: nothing's open after)
        remove(id);
        if (disk) disk.list = disk.list.filter((x) => x.id !== id);
        const ul = li.parentNode; li.remove();
        if (ul && !ul.children.length) { const h = ul.previousElementSibling; if (h && h.classList.contains('hint')) h.remove(); const h2 = ul.previousElementSibling; if (h2 && h2.tagName === 'H2') h2.remove(); ul.remove(); }
        el.hidden = false;
        app.say(f ? t.toUpperCase() + ' DELETED · ITS FILE IS IN plans/deleted/' : t.toUpperCase() + ' DELETED');
        return;
      }
      if (b.dataset.plan) {
        if (plan && plan.id === b.dataset.plan) { el.hidden = true; return; }   // the one that's open
        openSaved(b.dataset.plan); return;
      }
      if (b.dataset.demo) { openDemo(b.dataset.demo); return; }
      if (b.dataset.blank) { next.agl = 1500; openPlan(blank(b.dataset.blank)); return; }
      if (b.dataset.mission) { const m = Game.missions()[b.dataset.mission.toLowerCase()]; if (m) openPlan(fromMission(m)); }
      if (b.dataset.custom) openCustom(b.dataset.custom, b.textContent);
    };
    customList();
    readDisk().then(async (d) => {   // the plans/ folder: your plans as files, and the demos
      if (d) { await moveToDisk(); await readDisk(); }
      const box = $('pp-yours');
      if (box && box.isConnected) box.innerHTML = yours(index(), disk, mapName);
    });
    $('pp-close').onclick = () => { el.hidden = true; };
    $('pp-file').onchange = (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; };
  }

  // YOUR PLANS (each once: a file in plans/ with the server, else the browser's copy), and the demos
  // a plan briefed for a side, in that side's colour
  const rowSide = (p) => (FACTION[p.side] ? ' data-side style="--row: var(--' + FACTION[p.side].toLowerCase() + ')"' : '');
  function yours(local, d, mapName) {
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const side = { Boscali: 'FOR BDF · ', Primeva: 'FOR PALA · ' };
    const byId = new Map(local.map((x) => [x.id, x]));
    if (d) for (const f of d.list) if (f.id) byId.set(f.id, Object.assign({}, byId.get(f.id), f));
    const list = [...byId.values()].sort((a, b) => String(b.modified || '').localeCompare(String(a.modified || '')));
    const when = (m) => { const t = new Date(m); return isNaN(t) ? '' : ' · ' + t.toLocaleString(); };
    return (list.length ? '<h2 class="sub">YOUR PLANS</h2>' +
      '<p class="hint">' + (d ? 'Saved as you go, as files in the project\'s plans/ folder.' : 'Kept in this browser only: with the server running (start.bat, or start.sh), they\'re saved as files in the project\'s plans/ folder too.') + '</p>' +
      '<ul class="plist">' + list.map((p) => '<li data-plan="' + esc(p.id) + '"' + rowSide(p) + (plan && plan.id === p.id ? ' class="open"' : '') + '><span>' + esc(p.title) + (plan && plan.id === p.id ? ' · OPEN' : '') + '</span><small>' +
        (side[p.side] || '') + esc(mapName(p.map)) + ' · ' + p.n + ' UNITS' + when(p.modified) + (p.file ? ' · ' + esc(p.file) : '') + '</small><button class="del" data-del="' + esc(p.id) + '" title="Delete this plan">×</button></li>').join('') + '</ul>' : '') +
      (d && d.demos.length ? '<h2 class="sub">DEMOS</h2><p class="hint">Opening one starts a plan of your own from it; the demo stays as it is.</p><ul class="plist">' + d.demos.map((p) => '<li data-demo="' + esc(p.file) + '"' + rowSide(p) + '><span>' + esc(p.title) + '</span><small>' +
        (side[p.side] || '') + esc(mapName(p.map)) + ' · ' + p.n + ' UNITS</small></li>').join('') + '</ul>' : '');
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
    await importPlan(p, f.name);
  }
  async function importPlan(p, name, quiet) {
    const f = { name };
    if (p && p.JsonVersion !== undefined) {   // a mission from the game's editor, not a plan
      if (!Game.ready()) { app.say('MISSIONS NEED THE GAME\'S FILES: OPEN, THEN CHOOSE GAME FOLDER…'); return; }
      fromMissionJSON(p, f.name.replace(/\.json$/i, '')); return;
    }
    if (!p || !Array.isArray(p.tokens) || !p.map) { app.say('NOT A PLAN FILE: ' + f.name); return; }
    if (!Game.ready()) { app.say('PLANS NEED THE GAME\'S FILES: OPEN, THEN CHOOSE GAME FOLDER…'); return; }
    p.id = String(p.id || newId()); p.created = p.created || new Date().toISOString(); p.title = String(p.title || f.name);
    p.tokens = p.tokens.filter((t) => t && isFinite(t.lon) && isFinite(t.lat) && t.type);
    normalise(p);
    delete p.app;
    await openPlan(p);   // (from another plan: it's saved first)
    if (!quiet) app.say('PLAN OPENED: ' + p.title.toUpperCase());
  }

  function init(a) {
    app = a;
    // a drawing changed (the tools keep them under the plan's lines key): its file too
    const set = app.store.set;
    app.store.set = (k, v) => { set(k, v); if (plan && k === linesKey(plan)) toDisk(); };
    readDisk();
    const pick = document.createElement('div'); pick.id = 'planpick'; pick.hidden = true; pick.innerHTML = '<div class="panel inner"></div>';
    document.body.appendChild(pick);
    const pan = document.createElement('div'); pan.id = 'planpanel'; pan.hidden = true;
    document.body.appendChild(pan);
    const cap = document.createElement('div'); cap.id = 'plcaption'; cap.hidden = true;
    document.body.appendChild(cap);
    const cnt = document.createElement('div'); cnt.id = 'plcount'; cnt.hidden = true;
    document.body.appendChild(cnt);
    const keys = document.createElement('div'); keys.id = 'plkeys'; keys.hidden = true;
    keys.textContent = 'SPACE OR → NEXT · ← BACK · F11 FULL SCREEN · ESC ENDS';
    document.body.appendChild(keys);
    listen();
  }
  window.Plan = { init, open, draw, turnsUnit, grabs, next: () => plan && nextStep(), active: () => !!plan, presenting: () => presenting,
    // for the tools: the step on screen, the steps' ids, what shows at it
    steps: () => (plan ? { cur: cur(), ids: plan.steps.map((x) => x.id), flag: (k) => flag(k) } : null), setFlag, click, cursor, key, sync, reliefReady, importFile, leave };
})();
