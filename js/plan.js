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
  const ACMI_TYPE = { aircraft: 'Air+FixedWing', heli: 'Air+Rotorcraft', vehicle: 'Ground+Vehicle', ship: 'Sea+Watercraft', building: 'Ground+Static+Building', nuke: 'Ground+Static+Building' };

  let app = null, plan = null, placing = false, drag = null, dragged = false, saveTimer = 0, lastSel;
  // what a new token gets; with a token picked, the panel edits that one instead
  const next = { side: 'Violet', type: '', agl: 1500, hdg: 0 };

  // ---------- the game's units, for the type list ----------
  // and, for a plan only, an aircraft of no set type, as players fly what they like (on the
  // map it's just its callsign), and an unknown contact: something there, not yet known what
  const UNKNOWN = {
    'plan.air': { key: 'plan.air', name: 'Any aircraft', cat: 'aircraft', group: 'any' },
    'plan.heli': { key: 'plan.heli', name: 'Any helicopter', cat: 'heli', group: 'any' },
    'unknown.air': { key: 'unknown.air', name: 'Unknown aircraft', cat: 'aircraft', group: 'unknown' },
    'unknown.ground': { key: 'unknown.ground', name: 'Unknown vehicle', cat: 'vehicle', group: 'unknown' },
    'unknown.sea': { key: 'unknown.sea', name: 'Unknown ship', cat: 'ship', group: 'unknown' },
    'plan.building': { key: 'plan.building', name: 'Building', cat: 'building', group: 'building' },   // any building, game files or not
  };
  // Nuclear strikes, at the yields the game has. One goes off on the way into the step it's placed
  // at, so its wave has gone all the way by the time that's on screen, and it's gone by the next
  for (const [kt, by] of [[1.5, 'GPO-N'], [20, 'ALND-4, PILEDRIVER'], [250, 'GPO-N']]) UNKNOWN['plan.nuke' + kt] = { key: 'plan.nuke' + kt, name: 'Nuclear strike ' + kt + ' kt (' + by + ')', cat: 'nuke', group: 'nuke', kt };
  const ktOf = (key) => (UNKNOWN[key] && UNKNOWN[key].kt) || 0;
  let typeList = null;
  // what spawns from a helipad: the helicopters, and the Tarantula (the game calls it a VTOL)
  const HELIPAD = /helo|heli|^quadvtol/i;
  // A mod's helicopter: a mission only says it's an aircraft, so by its name, or a helicopter's
  // designation in it (UH-60, AH_64D, Mi-24, Ka52)
  const COPTER = /helo|heli|copter|(^|[^a-z])(s?ah|uh|ch|hh|mh|oh|sh|mi|ka)[-_ ]?\d/i;
  function types() {
    if (typeList) return typeList;
    const n = Game.names(), seen = new Map();
    for (const [k, v] of Object.entries(n)) {
      if (!['aircraft', 'vehicle', 'ship', 'building'].includes(v.kind) || seen.has(v.name)) continue;
      const heli = v.kind === 'aircraft' && HELIPAD.test(k);
      seen.set(v.name, { key: k, name: v.name, cat: heli ? 'heli' : v.kind });
    }
    typeList = [...Object.values(UNKNOWN), ...[...seen.values()].sort((a, b) => a.name.localeCompare(b.name))];
    if (!next.type) { const f = typeList.find((t) => t.cat === 'aircraft' && !t.group); next.type = f ? f.key : ''; }
    return typeList;
  }
  // Types the game's files don't have (a mod's): what a mission said each is, kept with its
  // units (tk.cat), so a modded aircraft is still an aircraft
  const odd = new Map(), CAT = { aircraft: 'aircraft', vehicles: 'vehicle', ships: 'ship' };
  function typeOf(key) {
    if (UNKNOWN[key]) return UNKNOWN[key];
    const n = Game.names()[key];
    if (!n) { const cat = odd.get(key) || 'vehicle'; return { key, name: key.replace(/_/g, ' '), cat: cat === 'aircraft' && COPTER.test(key) ? 'heli' : cat }; }
    return { key, name: n.name, cat: n.kind === 'aircraft' ? (HELIPAD.test(key) ? 'heli' : 'aircraft') : n.kind };
  }
  const flies = (key) => { const c = typeOf(key).cat; return c === 'aircraft' || c === 'heli'; };

  // ---------- keeping plans ----------
  const lofty = (key) => flies(key) || !!ktOf(key);   // it has a height: a strike's is how high it bursts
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
    if (Array.isArray(v) && !app.store.get(linesKey(p), null)) { app.store.set(linesKey(p), v); app.store.del(was); }
  }
  // A mission that's only been opened isn't kept as a plan until you change something, which is
  // whatever could be undone (see note). bare: this one's still as it came. again: how to open
  // it afresh, as there's no copy to go back to
  let bare = false, again = null, leftBare = null;   // (leftBare: one left for a recording, to go back to)
  const keepLast = (step) => app.store.set('lastPlan', Object.assign({ id: plan.id, step }, bare && again));
  function save(now) {
    if (!plan) return;
    changed();
    clearTimeout(saveTimer);
    const go = () => {
      saveTimer = 0;
      if (bare && pend) note();
      if (bare) return;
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
    app.store.del('plan.' + id); app.store.del('lines.plan:' + id);
    app.store.set('plans', index().filter((x) => x.id !== id));
    if (disk) writing = writing.then(async () => {   // (after any save still on its way, which would bring it back)
      const f = disk && disk.files[id];
      if (f) { delete disk.files[id]; await post('api/plan/delete?file=' + encodeURIComponent(f), {}); }
    });
  }

  // ---------- plans as files: plans/ ----------
  // With the server, each plan is a file in the project's plans/ folder, written a moment
  // after each change (its drawings with it), so it outlasts the browser: cleared site
  // data, another browser, another port. The browser keeps a copy as well, which is all
  // there is without the server. Deleted ones go to plans/deleted/. The demos, in
  // plans/demos/, are never written: opening one starts a plan of your own from it
  let disk = null;   // { files: { id: file name }, list, demos }, once the server has said
  let diskTimer = 0, diskBad = false, warnedAt = -1e9;   // diskBad: the last save to a file didn't go through
  const fileText = (p) => JSON.stringify(Object.assign({ app: 'After Action plan' }, p, { lines: app.store.get(linesKey(p), []) }));
  async function post(url, body, last) {   // last: the page is closing, and it's to go through all the same
    try {
      const r = await fetch(url, { method: 'POST', keepalive: !!last, headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    } catch (e) { return { status: 0, body: {} }; }
  }
  async function readDisk() {
    if (window.HOSTED) return null;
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
  // The demos with no server to list them: on a website they can still be read
  const DEMOS = ['Operation Dust Curtain.plan.json', 'Operation Iron Sirocco.plan.json'];
  async function demosHere() {
    if (disk) return disk.demos;
    const got = await Promise.all(DEMOS.map(async (file) => {
      try { const r = await fetch('plans/demos/' + encodeURIComponent(file)); if (!r.ok) return null; const p = await r.json(); return { file, title: p.title, side: p.side, map: p.map, n: p.tokens.length }; }
      catch (e) { return null; }
    }));
    return got.filter(Boolean);
  }
  // its file: named after its title (in any alphabet), not a name another plan has, and
  // renamed with it
  const fileName = (s) => [...String(s || 'plan').normalize('NFC').replace(/[^\p{L}\p{N}_\- .,'()&]+/gu, '_').replace(/^[ .]+/, '')].slice(0, 60).join('').trim() || 'plan';
  function fileFor(p) {
    const n0 = fileName(p.title), base = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n0) ? n0 + '_' : n0;   // (names Windows keeps for itself)
    const had = disk.files[p.id];
    if (had && new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( \\d+)?\\.plan\\.json$', 'i').test(had)) return had;   // (still its title's)
    const taken = new Set(Object.entries(disk.files).filter(([k]) => k !== p.id).map(([, f]) => f.toLowerCase()));
    for (let n = 1; ; n++) { const f = base + (n > 1 ? ' ' + n : '') + '.plan.json'; if (!taken.has(f.toLowerCase())) return f; }
  }
  // One at a time, in the order they were asked for, each as the plan stood when asked
  let writing = Promise.resolve();
  function writeDisk(p, last) {
    if (!disk) return Promise.resolve(false);
    const as = { id: p.id, title: p.title }, text = fileText(p);
    if (last) return put(as, text, true);   // (the page is closing: no waiting)
    return (writing = writing.then(() => put(as, text)));
  }
  async function put(p, text, last) {
    if (!disk) return false;
    for (let tries = 0; tries < 5; tries++) {
      const f = fileFor(p), was = disk.files[p.id];
      const r = await post('api/plan?file=' + encodeURIComponent(f) + (was && was !== f ? '&was=' + encodeURIComponent(was) : ''), text, last);
      if (r.status === 200) { disk.files[p.id] = f; markHadFile([p.id]); if (diskBad) { diskBad = false; mark(); } return true; }
      if (r.status === 409) { disk.files['?' + f] = f; continue; }   // (a plan of that name the list didn't have: another name)
      break;
    }
    diskBad = true; mark();   // (by the plan's title, for as long as it's so)
    if (performance.now() - warnedAt > 60000) { warnedAt = performance.now(); app.say('COULDN\'T SAVE TO plans/: KEPT IN THIS BROWSER FOR NOW'); }
    return false;
  }
  function toDisk() {
    if (!disk || !plan) return;
    clearTimeout(diskTimer);
    const p = plan;
    diskTimer = setTimeout(() => { diskTimer = 0; if (plan === p) writeDisk(p); }, 700);
  }
  // now, not in a moment: the plan's being left, or the page closed
  function flush(last) {
    if (saveTimer) save(true);
    if (diskTimer) { clearTimeout(diskTimer); diskTimer = 0; if (plan) writeDisk(plan, last); }
  }
  // plans kept only in this browser (from before plans/, or made without the server): to files
  async function moveToDisk() {
    if (!disk) return;
    const had = hadFile(), at = new Map(disk.list.map((p) => [p.id, String(p.modified || '')]));
    for (const x of index()) {
      // one whose file has gone isn't written back unasked: it's listed apart (see lost).
      // One whose file is behind the browser's copy (the page closed on it) is
      if ((had.has(x.id) && !disk.files[x.id]) || (plan && plan.id === x.id) || (disk.files[x.id] && at.get(x.id) >= String(x.modified || ''))) continue;
      const p = app.store.get('plan.' + x.id, null);
      if (p && Array.isArray(p.tokens) && p.map) { oldLines(p); await writeDisk(p); }
    }
  }
  // Plans whose files have gone from plans/ (deleted or moved there; or this is a newer
  // After Action whose plans/ is still empty), with this browser's copies: to put back or not
  function lost() {
    if (!disk) return [];
    const had = hadFile(), known = new Map(index().map((x) => [x.id, x]));
    for (const k of app.store.names()) {   // (and those an older version took off the list)
      const id = /^plan\.(.+)$/.exec(k) && k.slice(5);
      if (!id || known.has(id) || disk.files[id]) continue;
      const p = app.store.get(k, null);
      if (p && Array.isArray(p.tokens) && p.map) known.set(id, { id, title: String(p.title || 'plan'), map: p.map, modified: p.modified, n: p.tokens.length, side: p.side });
    }
    return [...known.values()].filter((x) => !disk.files[x.id] && had.has(x.id));
  }
  async function putBack(ids) {
    let n = 0;
    for (const id of ids) {
      const p = app.store.get('plan.' + id, null);
      if (p && await writeDisk(p)) { n++; if (!index().some((x) => x.id === id)) app.store.set('plans', index().concat([{ id, title: p.title, map: p.map, mission: p.mission || '', modified: p.modified, n: p.tokens.length }])); }
    }
    app.say(n + (n === 1 ? ' PLAN' : ' PLANS') + ' BACK IN plans/');
  }
  // one of your plans: the file, or the browser's copy if that's later (saved while the server was away)
  async function readSaved(id) {
    const mine = app.store.get('plan.' + id, null), f = disk && disk.files[id];
    if (f) {
      try {
        const r = await fetch('plans/' + encodeURIComponent(f), { cache: 'no-store' });
        const p = r.ok ? await r.json() : null;
        if (p && (!mine || String(p.modified || '') >= String(mine.modified || ''))) return p;
      } catch (e) { /* the browser's copy, then */ }
    }
    return mine;
  }
  async function openSaved(id) {
    if (leftBare && leftBare.p.id === id) { await openPlan(leftBare.p, leftBare.again); return; }
    const p = await readSaved(id); if (p) await importPlan(p, p.title, true);
  }
  // A copy of a plan (the open one, or one from the list), its drawings with it, opened as
  // a plan of its own: to brief the other side, say. The open one's copy opens at its step
  async function duplicate(id) {
    const open = plan && plan.id === id;
    if (open) { save(true); if (disk && !bare) await writeDisk(plan); }
    const p = open ? plan : await readSaved(id);
    if (!p) { app.say('COULDN\'T READ THAT PLAN'); return; }
    if (!open && !Array.isArray(p.lines)) oldLines(p);
    const q = JSON.parse(JSON.stringify(p));
    q.lines = !open && Array.isArray(p.lines) ? q.lines : app.store.get(linesKey(p), []);
    q.id = newId(); q.created = new Date().toISOString(); delete q.modified;
    q.title = copyTitle(p.title);
    if (open) stepOf[q.id] = cur();
    await importPlan(q, q.title, true);
    app.say('NOW IN THE COPY: ' + q.title.toUpperCase());
  }
  function copyTitle(t) {
    const taken = new Set(index().concat(disk ? disk.list : []).map((x) => String(x.title).toLowerCase()));
    const base = String(t || 'plan').replace(/ copy( \d+)?$/i, '').slice(0, 50);   // (the title's field holds 60)
    for (let n = 1; ; n++) { const c = base + ' copy' + (n > 1 ? ' ' + n : ''); if (!taken.has(c.toLowerCase())) return c; }
  }
  async function openDemo(name) {
    let p;
    try { const r = await fetch('plans/demos/' + encodeURIComponent(name), { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); p = await r.json(); }
    catch (e) { app.say('COULDN\'T READ plans/demos/' + name); return; }
    p.id = newId(); p.created = new Date().toISOString(); delete p.modified;   // a plan of your own, the demo left as it is
    await importPlan(p, name);
  }
  // ---------- undo and redo ----------
  // The plan and its drawings as they stood before each change, for this visit: Ctrl+Z
  // goes back one, Ctrl+Y (or Ctrl+Shift+Z) on again, each showing the step it was made
  // at. Everything done in one go is one change, and so is a title typed without a break
  const UNDOS = 100;
  let past = [], ahead = [], kept = null, pend = 0, pendAt = 0, typing = '';   // kept: how it stands now (null: no plan opened yet)
  const shot = () => JSON.stringify([Object.assign({}, plan, { modified: undefined }), app.store.get(linesKey(plan), [])]);
  function changed() {
    if (!plan || kept === null || pend) return;
    pendAt = cur(); pend = setTimeout(note, 0);
  }
  function note() {
    clearTimeout(pend); pend = 0;
    if (!plan || kept === null) return;
    const s = shot();
    if (s === kept) return;
    if (bare) { bare = false; if (!saveTimer) save(); }   // (yours now)
    const a = document.activeElement, field = a && ['pl-title', 'pl-steptitle', 'pl-phase', 'pl-notes'].includes(a.id) ? a.id + cur() : '';
    if (!field || field !== typing) { past.push({ s: kept, before: pendAt, after: cur() }); if (past.length > UNDOS) past.shift(); }
    typing = field; ahead = []; kept = s;
    markUndo();
  }
  // from here on (a plan opened; or changed by the app itself, not by you)
  function settle(fresh) {
    clearTimeout(pend); pend = 0; typing = '';
    if (fresh) { past = []; ahead = []; }
    kept = plan ? shot() : null;
    markUndo();
  }
  function undo(redo) {
    if (!plan || presenting || drag || turning || bendDrag) return;
    if (pend) note();
    const from = redo ? ahead : past, to = redo ? past : ahead, h = from.pop();
    if (!h) { app.say('NOTHING TO ' + (redo ? 'REDO' : 'UNDO')); return; }
    to.push({ s: kept, before: h.before, after: h.after });
    cancelAnimationFrame(glide); heading = -1; app.setPlaying(false);
    // what's picked stays picked, if it's still there
    const ids = new Set(pickedAll().map((t) => t.id)), [p, lines] = JSON.parse(h.s);
    for (const k of Object.keys(plan)) delete plan[k];
    Object.assign(plan, p);
    app.store.set(linesKey(plan), lines);
    const still = plan.tokens.filter((t) => ids.has(t.id));
    app.state.selected = still.length === 1 ? { planTok: still[0] } : null;
    app.state.group = still.length > 1 ? still.map((t) => ({ planTok: t })) : [];
    app.seek(Math.min(redo ? h.after : h.before, plan.steps.length - 1) * STEP);
    rebuild();
    settle();
    $('pl-title').value = plan.title; $('pl-for').value = plan.side || '';
    lastStep = -1; sync(true);
    app.say(redo ? 'REDONE' : 'UNDONE · CTRL+Y PUTS IT BACK');
  }
  function markUndo() {
    if (!$('pl-undo')) return;
    $('pl-undo').disabled = !past.length; $('pl-redo').disabled = !ahead.length;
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
    for (const tk of p.tokens || []) if (tk && Object.values(CAT).includes(tk.cat)) odd.set(tk.type, tk.cat);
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
  // (fresh: it comes in, if it isn't up already: arriving at a step says its caption again)
  let captioned = '';
  function caption(fresh) {
    const el = $('plcaption');
    notes();
    if (!el) return;
    const i = cur(), st = plan && plan.steps[i], ph = plan && phaseAt(i);
    if (i === heading && !leading) document.body.classList.remove('titled');   // (over halfway there after a title: it's the new phase's now)
    const show = !!plan && plan.steps.length > 1 && !!(ph || (st && st.title));
    el.hidden = !show;
    if (!show) { captioned = ''; return; }
    const last = ph && i > ph.at && plan.steps[i + 1] && plan.steps[i + 1].phase;   // (another opens next)
    el.innerHTML = (ph ? '<small>PHASE ' + ph.n + (last ? ' · LAST STEP' : '') + '</small><b>' + esc(ph.name.toUpperCase()) + '</b>' : '') +
      '<span>' + esc('STEP ' + (i + 1) + (st.title ? ' · ' + st.title.toUpperCase() : '')) + '</span>' + (st.sky && Tools.skyTurn() ? '<span class="sky">' + esc(Tools.skyTurn()) + '</span>' : '');
    const key = plan.id + '|' + st.id;
    if (fresh && captioned === key) { clearOf(el, back); return; }
    captioned = key;
    if (fresh) { el.style.transition = 'none'; el.style.left = ''; clearOf(el, back); void el.offsetWidth; el.style.transition = ''; }
    if (fresh) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
  }
  // A step's notes: what's to be said at it, up beside the map as it's presented (NOTES puts them away),
  // and under them the objectives it's about: those it highlights, or with none, those attached to its phase.
  // With both, each folds to its heading at a click. Both are open if there's room; if not, the notes are first,
  // and once there's been time to read them the objectives are instead: once a step, and not if one's been clicked there
  function aimsFor(i) {
    const s = plan && plan.steps[i], ph = s && phaseAt(i); if (!s || !Tools.listed) return [];
    const own = s.lit ? Tools.listed(s.lit) : [];
    return own.length || !ph ? own : Tools.listed(plan.steps[ph.at].ties || []);
  }
  const AIMS = 8;   // the most listed: past that, how many more. (Where a route goes is only said in a short list: a video can't scroll)
  let part = { key: '', notes: true, aims: false, due: 0 };   // the step on screen's: which are open; due: the timer that turns it over
  function noteHtml(i, open = part) {
    const st = plan && plan.steps[i], l = st ? aimsFor(i) : [], cut = l.length > AIMS ? AIMS - 1 : l.length;
    const both = !!(st && st.notes && l.length), title = l.length > 1 ? 'OBJECTIVES' : 'OBJECTIVE';
    const head = (k, say) => '<button data-part="' + k + '" aria-expanded="' + !!open[k] + '" title="Click to ' + (open[k] ? 'fold' : 'open') + '">' + say + '</button>';
    return (both ? head('notes', 'NOTES') : '') + (st && st.notes && (!both || open.notes) ? '<p>' + esc(st.notes) + '</p>' : '') +
      (both ? head('aims', title + (l.length > 1 ? ' · ' + l.length : '')) : l.length ? '<h3>' + title + '</h3>' : '') + (l.length && (!both || open.aims) ? '<ol class="obj">' +
      l.slice(0, cut).map((o) => '<li><i style="background:' + o.col + '">' + o.n + '</i><b>' + esc(o.name) + '</b><span class="st">' + esc(o.count) + '</span>' + (o.ends && l.length < 4 ? '<small>' + esc(o.ends) + '</small>' : '') + '</li>').join('') +
      (cut < l.length ? '<li><small>+ ' + (l.length - cut) + ' MORE</small></li>' : '') + '</ol>' : '');
  }
  // what there is to read at a step but its title, for how long it's held as it plays by itself
  const toRead = (i) => (notesOff ? '' : (plan.steps[i].notes || '') + aimsFor(i).slice(0, AIMS).map((o) => o.name).join(''));
  let notesOff = false;
  // what `see` makes of the box with each of these in it (put there and taken away again before anything's drawn)
  function tryIn(el, htmls, see) {
    const was = [el.innerHTML, el.hidden];
    el.hidden = false; el.style.setProperty('display', 'block', 'important');
    const got = htmls.map((h) => { el.innerHTML = h; return see(el); });
    el.innerHTML = was[0]; el.hidden = was[1]; el.style.removeProperty('display');
    return got;
  }
  const BOTH = { notes: true, aims: true }, roomy = (el, i) => tryIn(el, [noteHtml(i, BOTH)], (e) => !(e.scrollHeight > e.clientHeight + 1))[0];
  function notes() {
    const el = $('plnotes'), on = presenting && !roaming && !notesOff && !!plan, key = presenting && plan ? plan.id + '|' + plan.steps[cur()].id : '', size = window.innerWidth + '|' + window.innerHeight;
    if (key !== part.key || (size !== part.size && part.due !== -1)) { clearTimeout(part.due); part = { key, size, notes: true, aims: !!key && !!el && roomy(el, cur()), due: 0 }; }
    const html = on ? noteHtml(cur()) : '';
    if (el) { el.hidden = !html; if (html && el.innerHTML !== html) el.innerHTML = html; }
    if (html && !part.due && !part.aims && heading < 0 && html.includes('data-part')) {   // (there, and not on the way)
      const mine = part; mine.due = setTimeout(() => { if (part === mine) { mine.notes = false; mine.aims = true; notes(); } }, Math.max(3000, 1000 + 45 * plan.steps[cur()].notes.length));
    }
    const b = $('pn-notes'); if (b) { b.hidden = !plan || !plan.steps.some((s, i) => s.notes || aimsFor(i).length); b.classList.toggle('on', !notesOff); }
  }
  function fold(b) {
    const k = b.dataset.part; b.blur(); clearTimeout(part.due); part.due = -1;
    part[k] = !part[k]; notes();
  }
  // how much of the map a step's notes will cover, whichever's open: [left, top, right, bottom], or null without any
  function noteBox(i) {
    const el = $('plnotes'); if (!el || notesOff || !noteHtml(i)) return null;
    const at = app.map.getContainer().getBoundingClientRect(), rs = tryIn(el, (roomy(el, i) ? [BOTH] : [{ notes: true }, { aims: true }]).map((o) => noteHtml(i, o)), (e) => e.getBoundingClientRect()), r = rs[0];
    return r.width ? [r.left - at.left, r.top - at.top, r.right - at.left, Math.max(...rs.map((q) => q.bottom)) - at.top] : null;
  }
  function noNotes(off) { notesOff = off; notes(); }
  // Presenting, the buttons for whoever has only a mouse: they come up as it moves
  let navTimer = 0;
  function navUp() {
    const el = $('plnav'); if (!el || !presenting || filming || window.EMBED || Opening.on()) return;
    el.classList.add('up'); clearTimeout(navTimer); navTimer = setTimeout(() => { if (!el.matches(':hover')) el.classList.remove('up'); else navUp(); }, 2500);
  }
  function navigate(b) {
    b.blur();
    if (b.id === 'pn-back') backward();
    else if (b.id === 'pn-on') onward();
    else if (b.id === 'pn-notes') noNotes(!notesOff);
    else if (b.id === 'pn-full') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { b.textContent = 'PRESS F11'; }); }   // (the browser wouldn't: its own key does it)
    else if (b.id === 'pn-end') { if (document.fullscreenElement) document.exitFullscreen(); present(false); }
    navUp();
  }
  // With units under the caption, it goes to the side that has the fewest, if that's any better. home: as clearOf
  function offUnits(el, home) {
    const m = app.map, box = m.getContainer().getBoundingClientRect(), W = box.width, w = el.offsetWidth / 2, y0 = el.offsetTop - 8, y1 = y0 + el.offsetHeight + 16, t = cur() * STEP;
    const units = app.state.rec.objects.filter((o) => o.planTok).map((o) => { const s = ACMI.stateAt(o, t); return s && [s.lon, s.lat, flies(o.planTok.type) || o.kind === 'sea']; }).filter(Boolean);
    const spots = () => units.map(([lon, lat, named]) => { const p = m.project([lon, lat]); return [p.x - 14, p.x + (named ? 110 : 14), p.y]; });
    const under = (home ? atView(home, spots) : spots()).filter((q) => q[2] > y0 && q[2] < y1);
    const no = ['squads', 'ckey', 'plnotes', 'toolrail', 'roster', 'planpanel'].map((id) => { const e = $(id), r = e && e.getClientRects().length && e.getBoundingClientRect(); return r && r.bottom - box.top > y0 && r.top - box.top < y1 ? [r.left - box.left, r.right - box.left] : null; }).filter(Boolean);
    const cost = (x) => under.filter((q) => q[1] > x - w && q[0] < x + w).length + (x === W / 2 ? 0 : 1.5), free = (x) => x - w >= 16 && x + w <= W - 16 && !no.some((r) => x + w + 12 > r[0] && x - w - 12 < r[1]);
    const at = parseFloat(el.style.left) || W / 2, to = [W / 2, w + 24, W * 0.3, W * 0.7, W - w - 24].filter((x) => x === W / 2 || free(x)).sort((a, b) => cost(a) - cost(b))[0];
    if (Math.abs(to - at) > 1 && (cost(to) + 1 < cost(at) || !free(at))) el.style.left = to + 'px';
  }
  // The caption stands in the middle, unless that's over a nuclear strike: then to the left or
  // the right of it, clear of what else is there. home: the view the camera's going back to, if it is
  function clearOf(el, home) {
    const bs = (app.state.rec.blasts || []).filter((b) => b.unit && b.at === cur() * STEP);
    if (el.hidden || Opening.on()) return;
    if (!bs.length) { offUnits(el, home); return; }
    const m = app.map, box = m.getContainer().getBoundingClientRect(), W = box.width, big = parseFloat(getComputedStyle(document.body).getPropertyValue('--big')) || 1;
    const boxes = () => bs.map((b) => {   // all of it on the screen, a dome's top too, and what's written under it
      const r = b.reach / DEG, q = [[-r, 0], [r, 0], [0, -r], [0, r]].map(([x, y]) => m.project([b.lon + x, b.lat + y])), xs = q.map((p) => p.x), ys = q.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), mid = m.project([b.lon, b.lat]);
      return [Math.min(x0, mid.x - 45 * big), Math.min(...ys, m.getPitch() > 5 ? mid.y - (x1 - x0) / 2 * Math.sin(m.getPitch() * Math.PI / 180) : mid.y), Math.max(x1, mid.x + 45 * big), Math.max(...ys, mid.y + 75 * big)];
    });
    const no = boxes().concat(home ? atView(home, boxes) : []);
    for (const id of ['squads', 'ckey', 'toolrail', 'roster', 'planpanel']) { const e = $(id), r = e && e.getClientRects().length && e.getBoundingClientRect(); if (r) no.push([r.left - box.left, r.top - box.top, r.right - box.left, r.bottom - box.top]); }
    const w = el.offsetWidth / 2, y1 = el.offsetTop + el.offsetHeight, y0 = el.offsetTop, at = parseFloat(el.style.left) || W / 2;
    const clear = (x) => x - w >= 12 && x + w <= W - 12 && !no.some((q) => x + w + 14 > q[0] && x - w - 14 < q[2] && y1 + 6 > q[1] && y0 - 6 < q[3]);
    if (clear(at)) return;
    // the nearest place to the middle that's clear, if there is one
    const to = [W / 2].concat(no.flatMap((q) => [q[0] - w - 16, q[2] + w + 16])).filter(clear).sort((a, b) => Math.abs(a - W / 2) - Math.abs(b - W / 2))[0];
    if (to !== undefined) el.style.left = to + 'px';
  }
  let clearAt = 0;
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // its last step (tk.until): gone after it
  function untilIdx(tk) { if (ktOf(tk.type)) return fromIdx(tk); const i = tk.until ? plan.steps.findIndex((x) => x.id === tk.until) : -1; return i < 0 ? Infinity : i; }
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
  // The objectives a step highlights (their ids): at that step only
  function setLit(ids) {
    const st = plan.steps[cur()];
    if (ids.length) st.lit = ids.slice(); else delete st.lit;
    save();
  }
  // The objectives a phase is about (st.ties, at the step that opens it): on, those of one more objective
  // as well; off, without them. Looking round after the briefing, picking one brings up the phase's drawings
  function tie(ids, on) {
    const ph = phaseAt(cur()); if (!ph) return;
    const st = plan.steps[ph.at], l = (st.ties || []).filter((id) => !ids.includes(id)).concat(on ? ids.slice(0, 1) : []);
    if (l.length) st.ties = l; else delete st.ties;
    save();
  }
  // The steps an objective (its ids) belongs to: those that highlight it, and all of any phase
  // it's attached to, unless some in that phase highlight it: then those say which it's about
  function stepsAbout(ids, steps) {
    const has = (l) => (l || []).some((id) => ids.includes(id)), out = new Set();
    steps.forEach((s, i) => { if (has(s.lit)) out.add(i); });
    steps.forEach((s, i) => {
      if (!s.phase || !has(s.ties)) return;
      const run = [i]; for (let j = i + 1; j < steps.length && !steps[j].phase; j++) run.push(j);
      if (!run.some((j) => has(steps[j].lit))) for (const j of run) out.add(j);
    });
    return out;
  }
  // a unit's, or with none picked a drawn line's, last step: here, or not
  function toggleLast() {   // all that's picked, units and drawings
    const units = pickedAll(), ls = Tools.picked(), all = units.concat(ls); if (!all.length) return;
    const id = plan.steps[cur()].id, on = all.every((x) => x.until === id && !x.dead);
    for (const x of all) { if (on && !x.dead) delete x.until; else x.until = id; delete x.dead; }   // (destroyed at it: now only gone)
    if (ls.length) Tools.saveLines();
    if (units.length) rebuild();
    sync(true);
  }
  // The units picked are destroyed after this step (tk.dead, with tk.until), or not. Gone and
  // destroyed aren't the same: one may only have left, and only you know which
  const mortal = () => pickedAll().filter((x) => !ktOf(x.type));
  function toggleDead() {
    const units = mortal(), id = plan.steps[cur()].id; if (!units.length) return;
    const on = units.every((x) => x.until === id && x.dead);
    for (const x of units) { if (on) { delete x.until; delete x.dead; } else { x.until = id; x.dead = true; } }
    rebuild(); sync(true);
    app.say(on ? 'NOT DESTROYED AFTER ALL' : cur() === plan.steps.length - 1 ? 'DESTROYED AFTER THIS STEP: ADD ANOTHER, AS IT\'S SEEN ON THE WAY THERE' : 'DESTROYED ON THE WAY TO STEP ' + (cur() + 2));
  }
  // When each goes (o.destroyedAt, as a recording has it): as its last step is left, a group's
  // rippling across from the west; but one a strike at the next step reaches, as its wave does (o.waved)
  const RIPPLE = 4, RING = 4;   // of a step's minute: the longest a ripple takes, and how long the ring by each is seen (see goStep)
  function fall(rec, p) {
    if (!p.tokens.some((t) => t.dead)) return;
    const at = new Map(), blasts = rec.planned.length ? Blasts.find(rec) : [];
    for (const o of rec.objects) {
      const tk = o.planTok, u = tk && tk.dead ? untilIdx(tk) : Infinity;
      if (u >= p.steps.length - 1 || !o.st || !o.st.length || ktOf(tk.type)) continue;
      const n = o.st.length - 1, s = { lon: o.slon[n], lat: o.slat[n] };
      const hit = blasts.filter((b) => b.at === (u + 1) * STEP).map((b) => { const d = Math.hypot((s.lon - b.lon) * DEG, (s.lat - b.lat) * DEG); return d <= b.reach ? b.t + Math.max(0, d - b.r0) * b.took / (b.reach - b.r0) : Infinity; });
      const wave = Math.min(...hit);
      if (wave < Infinity) { o.destroyedAt = o.t1 = wave; o.waved = true; continue; }
      if (!at.has(u)) at.set(u, []);
      at.get(u).push([s.lon, o]);
    }
    for (const [u, l] of at) {
      l.sort((a, b) => a[0] - b[0]);
      const gap = Math.min(0.5, RIPPLE / Math.max(1, l.length - 1));
      l.forEach(([, o], k) => { o.destroyedAt = o.t1 = u * STEP + 0.2 + k * gap; });
    }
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
  let leading = false;   // the first phase's title is up, over the step it's for
  const HURRY = 300;   // ms: the rest of a glide, when it's told to get on with it
  let hurry = null, land = null;   // of the glide going on: quickly to its end, and there at once
  const aim = () => (heading >= 0 ? heading : cur());
  function goStep(i, smooth, said, fell) {   // said: its phase's title has been up; fell: what's destroyed on the way has been seen to go
    if (!plan) return;
    if (roaming) unroam();
    const over = unfinish();   // (the end's fading: let it)
    leading = false;
    if (!said) { if (struck > performance.now()) struck = -1e9; Opening.untitle(over); document.body.classList.remove('titled'); }
    i = Math.max(0, Math.min(plan.steps.length - 1, i));
    cancelAnimationFrame(glide); heading = -1;
    app.setPlaying(false);
    const to = i * STEP, from = app.state.t, on = i === stepAt(from) + 1;
    // What's destroyed at the step being left goes first, slowly enough to be seen, and then on
    const last = smooth && on && !fell ? Math.max(0, ...app.state.rec.objects.map((o) => (o.planTok && o.destroyedAt > from && o.destroyedAt < from + RIPPLE + 1 ? o.destroyedAt : 0))) : 0;
    if (last) {
      const end = last + RING, ms = (end - from) * (presenting ? 260 : 110), t0 = performance.now(), onto = () => { cancelAnimationFrame(glide); goStep(i, true, said, true); };
      heading = i; hurry = () => { onto(); return true; }; land = () => goStep(i, false);
      const go = (now) => { const f = Math.max(0, Math.min(1, (now - t0) / ms)); app.seek(from + (end - from) * f); if (f < 1) glide = requestAnimationFrame(go); else onto(); };
      glide = requestAnimationFrame(go);
      return;
    }
    if (presenting && smooth && on && plan.steps[i].phase && !said) {   // a new phase: its title, and then on to it
      const ph = phaseAt(i), was = phaseAt(i - 1);
      heading = i; hurry = Opening.hurry;
      document.body.classList.add('titled');   // (the old caption's put away till the new one's true)
      strike(450);   // (as its name lands)
      Opening.title({ n: ph.n, of: plan.steps.filter((st) => st.phase).length, name: ph.name, was }, () => { if (plan && presenting && heading === i) goStep(i, true, true, true); });
      return;
    }
    let dur = smooth && Math.abs(to - from) > 0.01 ? glideFor(from, to) : 0, look = 0, homeward = 1200, rush = null;   // rush: the camera's part of a hurry
    if (presenting) {
      const v = app.state.follow ? null : viewFor(i, on), lit = plan.still || (v && plan.steps[i].view) ? [] : litAt(i);
      const all = (dur && on && !v && !plan.still ? newAt(i) : []).concat(lit);
      const home = all.length ? (v ? sized(v) : back || viewNow()) : back, wide = all.length ? wideFor(all, home, to, i) : null;
      held = !!wide && lit.length > 0 && !!wideFor(lit, home, to, i);
      if (wide) {   // out to what's new as the units move, and back once it's been seen
        const far = 500 * Math.max(0, Math.min(1, home.z - wide.z - 1));   // (a big move's given longer)
        if (dur) dur = Math.max(2800 + far * 1.5, atView(wide, () => glideFor(from, to)));
        camTo(wide, dur ? Math.min(1600 + far, dur * 0.5) : Opening.on() ? 1 : 700, true); rush = () => camTo(wide, HURRY, true);
        back = homeFrom(home, wide); app.state.touring = true;
        homeward += 500 * Math.max(0, Math.min(1, back.z - wide.z - 1));
        look = held ? 0 : 900 + 120 * Math.min(5, all.length);   // (what's highlighted is what's being talked about: it's stayed with till the next step)
      } else if (v) { back = null; camTo(v, dur || (Opening.on() ? 1 : 700)); rush = () => camTo(v, HURRY); }   // (an opening starts from there)
      else if (back) { goBack(Math.min(1600, dur || 700)); rush = () => goBack(HURRY); }   // (stepped on before it was back)
      else if (dur && app.state.follow && near && near.z - viewNow().z > 0.1 && followedAt(to)) {   // (nothing new: all the way back in, going along with them)
        dur = Math.max(dur, 2200); near.at = near.z;
        const there = Object.assign(viewNow(), { c: followedAt(to), z: near.z });
        camTo(there, dur, true); rush = () => camTo(there, HURRY, true);
      } else stopCam();
    }
    const arrive = () => { heading = -1; if (held && back) app.state.touring = true; document.body.classList.remove('titled'); if (look) tourTimer = setTimeout(goBack, look, homeward); app.seek(to); sync(true); const st = plan.steps[i]; const ph = phaseAt(i); app.say((ph ? 'PHASE ' + ph.n + ' · ' : '') + 'STEP ' + (i + 1) + '/' + plan.steps.length + (st.title ? ' · ' + st.title.toUpperCase() : '')); };
    if (!smooth || Math.abs(to - from) < 0.01) { arrive(); return; }
    // Nuclear strikes at the step: on to just before the first goes off, then slower, for it to be seen
    const booms = on ? (app.state.rec.blasts || []).filter((b) => b.at === to) : [], first = Math.min(...booms.map((b) => b.t)) - 0.2, stop = booms.length && first > from ? first : to, slow = stop < to ? (presenting ? 2600 : 1500) : 0;
    const t0 = performance.now();
    heading = i;
    let fast = null;   // when it was hurried, and where the units were
    hurry = () => {
      if (fast) return false;
      fast = { at: performance.now(), t: app.state.t };
      if (rush && app.state.gliding) rush();   // (one that's there already stays put: the map may have been dragged since)
      return true;
    };
    land = () => { cancelAnimationFrame(glide); arrive(); };
    const go = (now) => {
      if (fast) {
        const f = Math.max(0, Math.min(1, (now - fast.at) / HURRY));
        app.seek(fast.t + (to - fast.t) * (1 - (1 - f) ** 2));
        if (f < 1) glide = requestAnimationFrame(go); else arrive();
        return;
      }
      const f = Math.min(1, (now - t0) / dur), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2, s = slow ? Math.max(0, Math.min(1, (now - t0 - dur) / slow)) : 1;
      app.seek(from + (stop - from) * e + (to - stop) * (f < 1 ? 0 : 1 - (1 - s) ** 1.5));
      if (f < 1 || s < 1) glide = requestAnimationFrame(go); else arrive();
    };
    glide = requestAnimationFrame(go);
  }
  // On, when presenting. As slides go: a press while the units are still moving takes them
  // quickly to where they were going, so no step is ever passed by, and the next one goes
  // on. Pressed again even as they hurry, it's there at once and on to the next
  // What the plan comes to, for the end of its briefing: [what, how much], the ones worth most first.
  // As it's briefed: nothing that's kept from its side
  function facts() {
    const own = FACTION[plan.side], toks = plan.tokens.filter((t) => !hidden_(t)), units = toks.filter((t) => !ktOf(t.type)), out = [], many = (n, one) => n + ' ' + one + (n === 1 ? '' : 'S');
    const kinds = (l) => { const n = { AIR: 0, GROUND: 0, SEA: 0 }; for (const t of l) { const c = typeOf(t.type).cat; n[c === 'aircraft' || c === 'heli' ? 'AIR' : c === 'ship' ? 'SEA' : 'GROUND']++; } return Object.entries(n).filter((e) => e[1]).map(([k, v]) => v + ' ' + k).join(' \u00b7 '); };
    const add = (k, v) => { if (v) out.push([k, v]); }, of = (side) => units.filter((t) => t.side === side), called = (side) => { const k = Object.keys(FACTION).find((f) => FACTION[f] === side); return k === 'Boscali' ? 'BDF' : 'PALA'; };
    if (own) { const them = own === 'Violet' ? 'Orange' : 'Violet', gone = of(them).filter((t) => t.dead && t.until).length; add('TARGETS', kinds(of(them))); add('OUR FORCE', kinds(of(own))); if (gone) add('TO DESTROY', gone + ' OF ' + of(them).length); }
    else for (const side of ['Violet', 'Orange']) add(called(side), kinds(of(side)));
    add('UNKNOWN', kinds(of('Grey')));
    // the weather and time, from the mission's first to its last
    const sky = [Tools.skyFirst && Tools.skyFirst()].concat(plan.steps.map((s) => s.sky)).filter(Boolean), a = sky[0], b = sky[sky.length - 1], turn = (f) => { const x = f(a), y = f(b); return !y || x === y ? x : x ? x + ' \u2192 ' + y : y; };
    if (a) {
      const time = (e) => { if (typeof e.time !== 'number') return ''; const m = Math.round(e.time * 60) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
      const pc = (e) => (typeof e.weather === 'number' ? Math.round(e.weather * 100) + '%' : '');   // (a change is the figures alone: short enough to read)
      add('CLOUD', pc(a) !== pc(b) ? turn(pc) : pc(a) === '0%' ? 'CLEAR' : pc(a) && Sky.level(a.weather).toUpperCase().replace(' CLOUD', '') + ' ' + pc(a));
      if (b.cloud && b.weather >= 0.005) add('CLOUD BASE', String(app.fmtAlt(b.cloud) || '').toUpperCase());
      const from = (e) => String(Math.round(e.windFrom || 0)).padStart(3, '0') + '\u00b0', kt = app.state.imperial, fast = (e) => String(Math.round((e.wind || 0) * (kt ? 1.94384 : 1))), unit = kt ? ' KT' : ' M/S';
      add('WIND', !a.wind && !b.wind ? 'CALM' : from(a) === from(b) ? from(a) + ' ' + turn(fast) + unit : turn((e) => from(e) + ' ' + fast(e)) + unit);
      add('LOCAL TIME', turn(time));
    }
    const nukes = toks.filter((t) => ktOf(t.type)); if (nukes.length) add('NUCLEAR', many(nukes.length, 'STRIKE') + ' \u00b7 ' + nukes.reduce((n, t) => n + ktOf(t.type), 0) + ' KT');
    let far = 0; for (const t of units) if (flies(t.type) && (!own || t.side === own)) { let d = 0; plan.steps.forEach((s, i) => { const r = routeOf(t, i); if (r) d += r.cum[r.cum.length - 1] * DEG; }); far = Math.max(far, d); }
    if (far) add('FLIGHT', 'UP TO ' + app.reachText(far));
    if (out.length < 4) add('BRIEFED IN', many(plan.steps.length, 'STEP'));
    return (out.length > 8 ? out.filter((e) => e[0] !== 'CLOUD BASE') : out).slice(0, 8);
  }
  // ...and all of it at once, for a look that draws the plan small: each unit's ways and where it ends, and the drawings
  function picture() {
    const rec = app.state.rec, units = [], done = new Set();
    for (const o of (rec && rec.objects) || []) {
      const tk = o.planTok; if (!tk || done.has(tk) || hidden_(tk) || !plan.tokens.includes(tk)) continue;
      done.add(tk); const ways = [], last = Math.min(plan.steps.length - 1, untilIdx(tk)), q = poseAt(tk, Math.max(last, fromIdx(tk))); plan.steps.forEach((s, i) => { const r = routeOf(tk, i); if (r) ways.push(r.pts); });
      if (q) units.push({ o, at: [q.lon, q.lat], ways, cat: typeOf(tk.type).cat, dead: !!tk.dead && untilIdx(tk) < Infinity, name: (app.squadOf && app.squadOf(o)) || '' });
    }
    return { units, lines: Tools.lines().filter((L) => !hidden_(L) && Array.isArray(L.pts) && L.pts.length > 1).map((L) => ({ pts: L.pts, kind: L.kind, name: L.name || '', col: Tools.colour ? Tools.colour(L.color) : '' })) };
  }
  // ---------- after the end: a free look ----------
  // On from the end card, the whole plan at once, to look round: every unit the side sees, at
  // the last place it had, whichever steps it was there for, with the lists of its squadrons and
  // objectives. A click picks one out, on the map or in the lists; nothing can be changed
  let roaming = false, briefWas = true, endedAt = 0;
  function gathered(p) {
    const n = p.steps.length - 1;
    return Object.assign({}, p, { tokens: p.tokens.map((tk) => (ktOf(tk.type) ? tk :
      Object.assign({}, tk, poseAt(tk, Math.max(fromIdx(tk), Math.min(n, untilIdx(tk)))), { from: undefined, until: undefined, dead: undefined, keys: undefined, bend: undefined }))) });
  }
  function roam() {
    if (roaming || !presenting || filming) return;
    stopCam(); back = null; held = false; roaming = true; briefWas = $('brief').hidden;
    document.body.classList.remove('ended'); document.body.classList.add('roaming');
    app.select(null); redraw(); Opening.untitle(true);
    const small = innerWidth <= 720 || innerHeight <= 460;
    $('brief').classList.toggle('folded', small); $('brief').hidden = !Tools.listsAny(); $('brief').scrollTop = 0;
    app.updateSquads(); if (small) $('squads').classList.add('folded');
    counter(); notes(); overview(900);
    const h = $('plkeys'), tap = matchMedia('(hover: none)').matches; clearTimeout(endTimer);
    h.textContent = (tap ? 'TAP' : 'CLICK') + ' A UNIT OR AN OBJECTIVE TO PICK IT OUT' + (tap || small ? '' : ' · DRAG TO MOVE · RIGHT-DRAG TO TURN'); h.hidden = false; h.classList.remove('gone');
    endTimer = setTimeout(() => h.classList.add('gone'), 7000);
  }
  function unroam() {
    roaming = false; document.body.classList.remove('roaming'); $('plkeys').hidden = true;
    $('brief').classList.toggle('folded', app.isFolded('brief')); $('squads').classList.toggle('folded', app.isFolded('squads'));
    Tools.unlight(); app.select(null); redraw(); $('brief').hidden = briefWas; app.updateSquads();
    counter(); notes();
  }
  // all of it on the screen, clear of the lists; or only some places (each a list of points)
  function overview(ms, only) {
    const all = only || gathered(plan).tokens.filter((t) => !hidden_(t)).map((t) => [[t.lon, t.lat]]).concat(only ? [] : Tools.allPlaces()), pts = all.flat(), now = viewNow();
    if (!pts.length) return;
    const lon = pts.map((p) => p[0]), lat = pts.map((p) => p[1]), W = app.map.getContainer().clientWidth, wide = (id, on) => { const e = $(id); return on && e && e.getClientRects().length ? e.offsetWidth + 40 : W * 0.06; };
    const home = { c: [(Math.min(...lon) + Math.max(...lon)) / 2, (Math.min(...lat) + Math.max(...lat)) / 2], z: 12, p: Math.min(now.p, 45), b: now.b, e: now.e, follow: false };
    camTo(wideFor(all, home, 0, -1, W > 1000 ? [wide('brief', true), wide('squads', true)] : null) || home, ms, true);
  }
  // a click there: a unit's squadron, or an objective, picked out; on nothing, all let go of
  function look(e, unit) {
    if (unit) { Tools.unlight(); app.tapRow(unit); } else if (Tools.aimAt(e)) app.select(null); else letGo();
  }
  function letGo() { const had = !!(app.state.selected || app.state.group.length), lit = Tools.unlight(); if (had) app.select(null); app.updateSquads(); return had || lit; }

  // The last step's been, and the look says so in its own way (opening.js): till it's stepped back from, or ended
  function finish() {
    if (back) goBack(500);
    const phases = plan.steps.filter((st) => st.phase).map((st) => st.phase), map = Game.mapFor && Game.mapFor(plan.map);
    document.body.classList.add('ended'); $('plkeys').hidden = true; endedAt = performance.now();
    Opening.ending({ title: plan.title, map: map && map.name, steps: plan.steps.length, phases, facts: facts(), whole: picture(), by: plan.side || '', hint: filming ? '' : window.EMBED ? (matchMedia('(hover: none)').matches ? 'TAP' : 'CLICK') + ' THE MAP FOR A FREE LOOK' : 'CLICK FOR A FREE LOOK \u00b7 \u2190 BACK TO THE LAST STEP \u00b7 ESC ENDS' });
    counter();
  }
  function unfinish() { if (!Opening.ended()) return false; document.body.classList.remove('ended'); Opening.untitle(true); counter(); return true; }
  const backward = () => { if (roaming) goStep(plan.steps.length - 1, false); else if (!unfinish()) goStep(aim() - 1, false); };
  function onward() {
    if (roaming) return;
    if (Opening.ended()) { if (performance.now() - endedAt > 1000) roam(); return; }   // (it's over: a free look, or BACK, or END. Not for a click too many)
    if (heading >= 0) { if (hurry()) return; land(); if (cur() === plan.steps.length - 1) return; }   // (there: the end's another press)
    if (presenting && cur() === plan.steps.length - 1) { finish(); return; }
    goStep(cur() + 1, true);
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
  // A step's own view (st.view): the camera, kept with SET VIEW. Presenting, stepping on
  // to it takes the camera there as the units move; a step without one leaves the camera
  // be, and stepping back or jumping shows the view in force there. Following a squadron,
  // the camera stays with it.
  // But where a step without one (or any, following) brings units or drawings that would be
  // off the screen, the camera goes out to take them in, then back to where it was
  // (AUTO CAMERA, plan.still when it's off). Out to objectives the step highlights, however
  // it's come to, it stays till the next step
  // Planning, the camera stays where you're working: SEE VIEW is how a step's own is looked at
  function seeView() {
    const v = plan.steps[cur()].view;
    if (v) { app.state.follow = false; app.recard(); camTo(v, 700, true); }   // (or what's followed would pull it back)
  }
  function setView() {
    const m = app.map, c = m.getCenter(), box = m.getContainer();
    plan.steps[cur()].view = { c: [+c.lng.toFixed(6), +c.lat.toFixed(6)], z: +m.getZoom().toFixed(3), p: +m.getPitch().toFixed(1), b: +m.getBearing().toFixed(1), w: box.clientWidth, h: box.clientHeight };
    save(); sync(true);
    app.say('STEP ' + (cur() + 1) + ' OPENS ON THIS VIEW WHEN PRESENTED');
  }
  let camJob = 0;
  let back = null, held = false, tourTimer = 0;   // back: the view to go back to, while looking round at what's new; held: it's staying out till the next step
  const lookingRound = () => !!back && !held;
  function stopCam() { cancelAnimationFrame(camJob); clearTimeout(tourTimer); app.state.gliding = app.state.touring = false; }
  function endTour() { if (back) { stopCam(); back = null; } }
  // the camera as it is; e: the height it's about, where it's free of the ground's
  function viewNow() {
    const m = app.map, c = m.getCenter(), free = m.getCenterClampedToGround && !m.getCenterClampedToGround();
    return { c: [c.lng, c.lat], z: m.getZoom(), p: m.getPitch(), b: m.getBearing(), e: free ? m.getCenterElevation() : undefined, follow: !!app.state.follow };
  }
  // f() with the camera at a view, and the camera put back: nothing is drawn in between
  function atView(v, f) {
    const set = (x) => { const to = { center: x.c, zoom: x.z, pitch: x.p, bearing: x.b }; if (x.e !== undefined) to.elevation = x.e; app.map.jumpTo(to); }, was = viewNow();
    set(v);
    try { return f(); } finally { set(was); }
  }
  // the middle of what's followed, at a time
  function followedAt(t) {
    const g = app.state.group.length ? app.state.group : app.state.selected ? [app.state.selected] : [];
    const s = g.filter((o) => t >= o.t0 && t <= o.t1).map((o) => ACMI.stateAt(o, t)).filter(Boolean);
    return s.length ? [s.reduce((a, q) => a + q.lon, 0) / s.length, s.reduce((a, q) => a + q.lat, 0) / s.length] : null;
  }
  // what a step brings: each new unit's place, each new drawing's points
  function newAt(i) {
    const id = plan.steps[i].id;
    return plan.tokens.filter((tk) => tk.from === id && !hides(tk)).map((tk) => {
      const r = ktOf(tk.type) ? Blasts.size(ktOf(tk.type)).reach / DEG : 0;   // (a strike: all it reaches)
      return r ? [[tk.lon - r, tk.lat], [tk.lon + r, tk.lat], [tk.lon, tk.lat - r], [tk.lon, tk.lat + r]] : [[tk.lon, tk.lat]];
    })
      .concat(Tools.lines().filter((L) => L.from === id && !hides(L) && L.pts && L.pts.length).map((L) => L.pts));
  }
  // ...and where the objectives it highlights are, those it goes on highlighting too
  const litAt = (i) => { const st = plan.steps[i]; return st.lit && st.lit.length ? Tools.placesOf(st.lit, st.aims, i * STEP) : []; };
  // a kept view as it comes out on this screen (see camTo)
  function sized(v) {
    const box = app.map.getContainer(), free = viewNow().e !== undefined;
    return { c: v.c, z: v.z + (v.w && v.h ? Math.log2(Math.min(box.clientWidth / v.w, box.clientHeight / v.h)) : 0), p: v.p, b: v.b, e: free ? (v.e !== undefined ? v.e : app.groundZ(v.c[0], v.c[1])) : undefined, follow: false };
  }
  // Following, the camera doesn't come all the way back from a long way out, only to where
  // there's SWING times the zoom between the two: it would swing in and out at every step.
  // near: how near you had it, for when there's less of a way to come
  const SWING = 1.25;
  let near = null;   // { z, at }: at, where it was left
  function homeFrom(home, wide) {
    if (!home.follow) return home;
    if (!near || Math.abs(home.z - near.at) > 0.05) near = { z: home.z };   // (zoomed by hand since)
    near.at = Math.min(near.z, wide.z + SWING);
    return Object.assign({}, home, { z: near.at });
  }
  // The view that takes in what's new, as near as it can be (never nearer than home), and
  // what was being looked at too if that's hardly any wider; null when it would all be on
  // the screen anyway. Clear of the step's notes, too: beside them or below, whichever's nearer in
  // (sides: the room to leave at the left and the right, for lists there)
  function wideFor(all, home, to, i, sides) {
    const m = app.map, box = m.getContainer(), W = box.clientWidth, H = box.clientHeight;
    let x0 = sides ? sides[0] : W * 0.06, y0 = H * 0.13;
    const x1 = sides ? W - sides[1] : W * 0.94, y1 = H * 0.76, note = noteBox(i), NAME = 55;   // (clear of the title and the caption; NAME: room for what's written at a place)
    const mid = home.follow && app.state.follow && followedAt(to) || home.c, pts = all.flat();
    const spread = (ps) => { const q = ps.map((p) => m.project(p)), xs = q.map((a) => a.x), ys = q.map((a) => a.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    const inside = (b) => b[0] >= x0 && b[1] >= y0 && b[2] <= x1 && b[3] <= y1;
    const under = (ps) => !!note && ps.some((p) => { const a = m.project(p); return a.x > note[0] - NAME && a.x < note[2] + NAME && a.y > note[1] - 12 && a.y < note[3] + 12; });
    const there = Object.assign({}, home, { c: mid }), seen = atView(there, () => inside(spread(pts)));
    if (seen && !atView(there, () => under(pts))) return null;
    const fit = (ps) => {
      const lon = ps.map((p) => p[0]), lat = ps.map((p) => p[1]), SW = [Math.min(...lon), Math.min(...lat)], NE = [Math.max(...lon), Math.max(...lat)];
      const cam = m.cameraForBounds([SW, NE], { bearing: home.b, padding: Math.min(W, H) * 0.15 });
      const v = { c: [(SW[0] + NE[0]) / 2, (SW[1] + NE[1]) / 2], z: Math.min(home.z, cam ? cam.zoom : home.z), p: Math.min(home.p, 45), b: home.b, e: home.e };
      // a tilted map isn't seen evenly: looked at from there, and put right, a few times over
      for (let k = 0; k < 6; k++) atView(v, () => {
        const b = spread(ps), c = m.unproject([W / 2 + (b[0] + b[2]) / 2 - (x0 + x1) / 2, H / 2 + (b[1] + b[3]) / 2 - (y0 + y1) / 2]);
        const by = Math.max((b[2] - b[0]) / (x1 - x0), (b[3] - b[1]) / (y1 - y0));
        v.c = [c.lng, c.lat];
        v.z = Math.max(m.getMinZoom(), Math.min(home.z, v.z - Math.max(-0.5, Math.min(1.5, Math.log2(Math.max(by, 0.01)) + 0.05))));
      });
      return v;
    };
    const best = () => { const both = fit(pts.concat([mid])), only = fit(pts); return only.z - both.z > 0.35 ? only : both; }, v = best();
    if (!atView(v, () => under(pts))) return v;
    const ways = [[note[2] + NAME, y0], [x0, note[3] + 24]].filter((q) => x1 - q[0] > W * 0.4 && y1 - q[1] > H * 0.2).map((q) => { [x0, y0] = q; return best(); }).filter((q) => !atView(q, () => under(pts)));
    return ways.sort((a, b) => b.z - a.z)[0] || (seen ? null : v);
  }
  // back to the view before, or to the squadron it was following, where that is now
  function goBack(ms) {
    const v = back;
    if (!v) return;
    held = false;
    if (app.state.follow && !v.follow) { endTour(); return; }   // (one picked meanwhile: the camera goes to it by itself)
    const c = v.follow && app.state.follow && followedAt(heading >= 0 ? heading * STEP : app.state.t);
    camTo(c ? Object.assign({}, v, { c }) : v, ms, true, () => { back = null; });
  }
  function viewFor(i, on) {
    if (on) return plan.steps[i].view;
    for (let j = i; j >= 0; j--) if (plan.steps[j].view) return plan.steps[j].view;
    return null;
  }
  function camTo(v, dur, anyway, done) {   // anyway: following or not
    stopCam();
    if (!v || (app.state.follow && !anyway)) return;
    const m = app.map, box = m.getContainer(), a = m.getCenter(), z0 = m.getZoom(), p0 = m.getPitch(), b0 = m.getBearing();
    // on a screen of another size, as much of the map as was seen
    const z1 = v.z + (v.w && v.h ? Math.log2(Math.min(box.clientWidth / v.w, box.clientHeight / v.h)) : 0), turn = ((v.b - b0 + 540) % 360) - 180;
    const free = m.getCenterClampedToGround && !m.getCenterClampedToGround(), e0 = free ? m.getCenterElevation() : 0, e1 = v.e !== undefined ? v.e : app.groundZ(v.c[0], v.c[1]);
    const scale = Math.pow(2, z1 - z0), base = z1 > z0 ? Math.min(2, scale) : Math.max(0.5, scale), t0 = performance.now();
    app.state.gliding = true;
    const go = (now) => {
      const f = Math.max(0, Math.min(1, (now - t0) / dur)), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2, k = e * Math.pow(base, 1 - e);
      const to = { center: [a.lng + (v.c[0] - a.lng) * k, a.lat + (v.c[1] - a.lat) * k], zoom: z0 + (z1 - z0) * e, pitch: p0 + (v.p - p0) * e, bearing: b0 + turn * e };
      if (free) to.elevation = e0 + (e1 - e0) * e;
      if (!app.held()) m.jumpTo(to);   // (a press might be the start of a drag, which this would cut short)
      if (f < 1 || app.held()) camJob = requestAnimationFrame(go); else { app.state.gliding = false; if (done) done(); }
    };
    camJob = requestAnimationFrame(go);
  }
  // A step between two is a copy of the one before it: what was there up to that one (a mission's
  // units, mostly) is there for the copy too, and goes after it. At the end of the plan there's
  // nothing for it to stand between, so LAST STEP there means what it says: gone from the new one
  function addStep() {
    const i = cur(), was = plan.steps[i].id, st = { id: 's' + newId(), title: '' };
    if (i < plan.steps.length - 1) {
      for (const tk of plan.tokens) if (tk.until === was && !ktOf(tk.type)) tk.until = st.id;
      const ls = Tools.lines().filter((L) => L.until === was);
      if (ls.length) { for (const L of ls) L.until = st.id; Tools.saveLines(); }
    }
    plan.steps.splice(i + 1, 0, st);
    rebuild(); goStep(i + 1, false);
  }
  // A step before the one on screen. Between two, units start it where the step before left
  // them; before the first, where the first has them, for bringing them on from elsewhere. A unit's own place is where it stands at the first step, so what was
  // the first keeps the places it had as moves; a building doesn't move, so it needs none
  function addBefore() {
    const i = cur(), was = plan.steps[0], st = { id: 's' + newId(), title: '' };
    if (i > 0) {
      plan.steps.splice(i, 0, st);
      rebuild(); goStep(i, false);
      app.say('A NEW STEP ' + (i + 1) + ': DRAG UNITS TO WHERE THEY PASS THROUGH');
      return;
    }
    for (const tk of plan.tokens) {
      if (ktOf(tk.type) && !tk.from) tk.from = was.id;   // (a strike goes off when it did)
      if (tk.from || typeOf(tk.type).cat === 'building') continue;
      tk.keys = Object.assign({}, tk.keys, { [was.id]: poseAt(tk, 0) });
    }
    if (was.show) st.show = Object.assign({}, was.show);
    if (was.view) st.view = Object.assign({}, was.view);
    for (const L of Tools.lines()) if (L.kind === 'axis' && !L.from) L.from = was.id;   // (an arrow is a move from the step it was drawn at)
    Tools.saveLines();
    plan.steps.unshift(st);
    rebuild(); goStep(0, false);
    app.say('A NEW STEP 1: DRAG UNITS TO WHERE THEY COME FROM');
  }
  const nextStep = () => goStep(aim() + 1, true);
  async function delStep() {
    if (plan.steps.length < 2) return;
    const p = plan, i = cur(), st = plan.steps[i], before = plan.steps[i - 1], after = plan.steps[i + 1];
    const moves = plan.tokens.filter((tk) => tk.keys && tk.keys[st.id]).length, born = plan.tokens.filter((tk) => fromIdx(tk) === i && i > 0);
    if ((moves || born.length) && !(await Ask.yes('Delete step ' + (i + 1) + '? Its ' + (moves ? moves + ' move(s)' : '') + (moves && born.length ? ' and ' : '') + (born.length ? born.length + ' unit(s) placed at it' : '') + ' go with it.', 'DELETE') && plan === p)) return;
    // the first step going: what started at it starts at the next, where it stood then
    if (i === 0) for (const tk of plan.tokens) {
      if (fromIdx(tk) !== 0) continue;
      const at = poseAt(tk, 1); delete tk.msl;
      Object.assign(tk, at);
      if (tk.keys) delete tk.keys[plan.steps[1].id];
    }
    for (const tk of plan.tokens) {
      if (tk.keys) delete tk.keys[st.id];
      if (tk.until === st.id) { if (before) tk.until = before.id; else { delete tk.until; delete tk.dead; } }
      if (tk.seen === st.id) { if (after) tk.seen = after.id; else delete tk.seen; }
    }
    plan.tokens = plan.tokens.filter((tk) => !born.includes(tk));
    // a phase it opens opens at the step after instead, unless that one opens its own
    if (st.phase && after && !after.phase) { after.phase = st.phase; if (st.ties) after.ties = st.ties; }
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
  // What a mission calls a unit ("Joust 1"), where its maker named it: the editor's own names
  // are the type and a number ("Fighter1_2_6"), which say nothing the type doesn't
  function ownName(u, known) {
    const n = String(u.name || '').replace(/[\x00-\x1f]+/g, ' ').trim(), base = n.replace(/([\s_(-]+\d+\)?)+$/, '');
    // ("Supply Convoy_8" is Supply Convoy 8: a squadron, with the rest of the convoy)
    return !n || n === u.type || base === u.type || known[n] || known[base] ? '' : n.replace(/_/g, ' ').trim();
  }
  function fromMission(m) {
    const known = Game.names(), strange = new Set();
    const tokens = (m.start || []).filter((u) => u.at && u.type).map((u, i) => Object.assign({
      id: 't' + (i + 1), type: u.type, side: FACTION[u.faction] || 'Grey', label: ownName(u, known),
      lon: u.at[0] / DEG, lat: u.at[1] / DEG, msl: u.cat === 'aircraft' ? u.alt : null, agl: 0, hdg: u.hdg || 0,
    }, known[u.type] ? null : (strange.add(u.type), { cat: CAT[u.cat] || 'vehicle' })));
    if (strange.size) setTimeout(() => app.say('NOT IN YOUR GAME\'S FILES (A MOD\'S?): ' + [...strange].map((k) => typeOf(k).name.toUpperCase()).slice(0, 3).join(', ') + (strange.size > 3 ? ' AND ' + (strange.size - 3) + ' MORE' : '')), 1500);
    const p = { id: newId(), title: m.name, map: mapKey(m.map), mission: m.name, tokens, created: new Date().toISOString() };
    if ((m.phases || []).length > 1) phased(p, m);
    normalise(p);
    const side = missionSide(m);
    if (side) p.side = side;   // briefed for the mission's side from the start (FOR changes it)
    return p;
  }
  // The campaign's longer missions open with phases named, as their briefings tell them: the
  // first from the start, each of the others from the step where its objective (by its id in
  // the mission's file) comes up. The rest are short enough without, or have no one order
  const TOLD = {
    '03. point blank': [['Ingress'], ['Destroy the R9s', 'Destroy Supply Point'], ['Rearm', 'Rendezvous with ships'], ['Airfield raid', 'Assist Attack on Airfield']],
    '08. infiltration': [['Ingress'], ['Strike', 'Destroy FARP'], ['Egress', 'Return to Base']],
    '10. dustbowl': [['Ingress'], ['Strike', 'Destroy Shelters'], ['Recovery', 'Land']],
    '15. breaking the atoll': [['Into the storm'], ['Strike', 'Neutralize Artillery'], ['Egress', 'Leave Combat Area']],
  };
  function tellPhases(p, m) {
    const told = TOLD[String(m.name).toLowerCase()];
    if (!told) return;
    const at = told.map(([, id]) => (id ? m.phases.findIndex((ph) => ph.aims.includes(id)) : 0));
    // (a game update may have changed the mission, or a website read it before its order was
    // right: then it's as any other, not half told)
    if (at.every((i, k) => i >= 0 && (!k || i > at[k - 1]))) told.forEach(([name], k) => { p.steps[at[k]].phase = name; });
  }
  // The mission's phases (game.js works them out; not the plan's own, which you name) as its steps: what's new at each, the
  // aims under way at it (st.aims, for the briefing), who has the bases (st.holds), the
  // time and weather where they've changed (st.sky), and units there from when they arrive
  function phased(p, m) {
    p.steps = m.phases.map((ph, i) => ({ id: 's' + (i + 1), title: ph.title.slice(0, 48), aims: ph.aims, holds: ph.holds, sky: ph.sky || undefined }));
    const by = new Map();
    m.start.filter((u) => u.at && u.type).forEach((u, i) => { if (u.name) by.set(u.name, p.tokens[i]); });
    const first = new Map();
    m.phases.forEach((ph, i) => { for (const n of ph.on) { const tk = by.get(n); if (tk && i > 0 && !first.has(tk)) { first.set(tk, i); tk.from = p.steps[i].id; } } });
    m.phases.forEach((ph, i) => { for (const n of ph.off) { const tk = by.get(n); if (tk && !tk.until && i > (first.get(tk) || 0)) { tk.until = p.steps[i - 1].id; if ((ph.dead || []).includes(n)) tk.dead = true; } } });
    // (what's revealed as it begins was known from the start. A website keeps the missions it read
    // until it's given the folder again, so they may be from before there was seen, holds or sky)
    m.phases.forEach((ph, i) => { for (const n of ph.seen || []) { const tk = by.get(n); if (tk && i > 0) tk.seen = p.steps[i].id; } });
    tellPhases(p, m);
    const more = m.phases.some((ph) => ph.maybe);
    setTimeout(() => plan && plan.id === p.id && p.steps.length > 1 && app.say(p.steps.length + ' STEPS, FROM THE MISSION\'S OBJECTIVES AND ARRIVALS' + (more ? ' (THE LAST: WHAT MIGHT ALSO ARRIVE)' : '') + ' · MORE → ONE STEP PUTS IT ALL TOGETHER'), 4500);
  }
  // ...or not: everything there from the start, on the one step
  async function oneStep() {
    const p = plan, first = plan.steps[0];
    if (plan.tokens.some((tk) => tk.keys) && !(await Ask.yes('Put everything on one step? Moves you have made between steps go.', 'ONE STEP') && plan === p)) return;
    for (const tk of plan.tokens) { delete tk.from; delete tk.until; delete tk.dead; delete tk.keys; delete tk.seen; }
    for (const L of Tools.lines()) { delete L.from; delete L.until; }
    Tools.saveLines();
    delete first.aims; delete first.lit; delete first.holds; delete first.sky; first.title = ''; delete first.phase; delete first.ties;
    plan.steps = [first];
    rebuild(); goStep(0, false);
  }
  // The aims under way at a step: its own, else those of the step before it that has some
  function aimsAt(i = cur()) {
    for (let j = i; j >= 0; j--) if (plan.steps[j].aims) return plan.steps[j].aims;
    const s = plan.steps.find((x) => x.aims);
    return s ? s.aims : null;
  }
  // Who has the bases at a step, likewise: those not as the mission began (see phases in game.js)
  function holdsAt(i = cur()) {
    for (let j = i; j >= 0; j--) if (plan.steps[j].holds) return plan.steps[j].holds;
    return {};
  }
  // ...and the time and weather: null while they're as the mission began
  function skyAt(i = cur()) {
    for (let j = i; j >= 0; j--) if (plan.steps[j].sky) return plan.steps[j].sky;
    return null;
  }
  // Whose mission it is: the side the player flies (the campaign's), or the one its name
  // says (a co-op's "as PALA"); none for one flown on both sides, or a free flight
  function missionSide(m) {
    const mine = [...new Set((m.start || []).filter((u) => u.player).map((u) => u.faction))];
    if (mine.length === 1 && FACTION[mine[0]]) return mine[0];
    const n = /\bas\s+(BDF|PALA)\b/i.exec(m.name || '');
    return n ? (n[1].toUpperCase() === 'BDF' ? 'Boscali' : 'Primeva') : FACTION[m.side] ? m.side : null;   // (or the one side it lets you join)
  }
  function blank(key) {
    const m = Game.maps()[key];
    return normalise({ id: newId(), title: 'PLAN · ' + ((m && m.name) || key).toUpperCase(), map: key, mission: '', tokens: [], created: new Date().toISOString() });
  }
  // A mission's own title, so the briefing finds its objectives; else the plan's
  function titleFor(p) { return p.mission || p.title; }

  // ---------- who sees what ----------
  // A unit or drawing can be kept to one side's briefing, or to the planner (it.see: a
  // faction, or 'none'). It's in the plan while you plan, tagged; presented (or saved as a
  // picture) it's there only for the side the plan is for. For ALL SIDES, only what
  // everyone sees. While you plan, choosing a side takes the other's off the map as well (what's
  // for the planner stays): ALL SIDES has everything
  const SEES = [['', 'ALL'], ['Boscali', 'BDF ONLY'], ['Primeva', 'PALA ONLY'], ['none', 'PLANNER ONLY']];
  let audience = false;   // the plan shown as its audience sees it, for a picture
  const hidden_ = (it) => !!it.see && it.see !== plan.side;   // kept from the briefing as it's set now
  const others = (it) => !!FACTION[plan.side] && !!FACTION[it.see] && it.see !== plan.side;
  const hides = (it) => !!plan && (presenting || audience ? hidden_(it) : others(it));
  function awayNow() {   // what choosing a side has taken off the map, in words ('' for nothing)
    const n = plan.tokens.filter(others).length, d = Tools.lines().filter(others).length, side = plan.side === 'Boscali' ? 'PALA' : 'BDF';
    return !n && !d ? '' : [n && n + (n === 1 ? ' UNIT' : ' UNITS'), d && d + (d === 1 ? ' DRAWING' : ' DRAWINGS')].filter(Boolean).join(' AND ') + ' HIDDEN (' + side + ' ONLY)';
  }
  const anyHidden = () => plan.tokens.some(hidden_);
  async function asSeen(f) {
    if (!plan || presenting) return f();
    audience = true;
    if (anyHidden()) rebuild();
    try { return await f(); } finally { audience = false; if (plan && anyHidden()) rebuild(); }
  }
  function drawTags(env) {
    const { ctx, P } = env, dim = (env.look.ui && env.look.ui.hi) || '#fff', bg = (env.look.ui && env.look.ui.bg) || '#000';
    const tag = (see, p, dy) => {
      if (!p[2]) return;
      const s = SEES.find((x) => x[0] === see);
      if (s) { ctx.strokeText(s[1], p[0], p[1] + dy); ctx.fillText(s[1], p[0], p[1] + dy); }
    };
    ctx.save();
    ctx.font = '600 10px ' + ((env.look.ui && env.look.ui.font) || 'monospace'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = bg; ctx.fillStyle = dim; ctx.globalAlpha = 0.85;
    for (const o of app.state.rec.objects) {
      if (!o.planTok || !o.planTok.see || o.planTok.see === plan.side) continue;   // (its own side's are the rest of what's there)
      const s = ACMI.stateAt(o, app.state.t);
      if (s) tag(o.planTok.see, P(s.lon, s.lat, env.unitZ(o, s)), 20);
    }
    for (const L of Tools.lines()) {
      if (!L.see || L.see === plan.side || !Tools.seen(L)) continue;
      const n = L.kind === 'zone' && L.shape !== 'circle' ? L.pts.length : 1, lon = L.pts.slice(0, n).reduce((a, q) => a + q[0], 0) / n, lat = L.pts.slice(0, n).reduce((a, q) => a + q[1], 0) / n;
      tag(L.see, P(lon, lat, app.groundZ(lon, lat)), L.kind === 'axis' ? 32 : 0);
    }
    ctx.restore();
  }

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
        const at = !hides(tk) && poseAt(tk, si);
        if (!at || si > untilIdx(tk)) return;
        const ty = typeOf(tk.type), id = (i + 1).toString(16), [alt, agl] = altOf(tk, at, si);
        put(si * STEP, id + ',T=' + at.lon.toFixed(7) + '|' + at.lat.toFixed(7) + '|' + alt.toFixed(1) + '|0|0|' + (at.hdg || 0) +
          (si === fromIdx(tk) ? ',Type=' + ACMI_TYPE[ty.cat] + ',Name=' + esc(tk.type) + ',Color=' + tk.side + (tk.label ? ',CallSign=' + esc(tk.label) : '') : '') + ',AGL=' + agl.toFixed(1));
        const r = si + 1 < p.steps.length ? routeOf(tk, si + 1) : null;
        if (!r) return;   // (staying put: no turning)
        const [alt2, agl2] = altOf(tk, r.B, si + 1);
        // its nose up or down along the way, level again at the step
        const slope = flies(tk.type) ? (Math.atan2(alt2 - alt, r.cum[r.cum.length - 1] * DEG) * 180 / Math.PI).toFixed(1) : 0;
        // along a straight way the two turns are enough; a bent one, every few seconds, facing along it
        const fs = [TURN / STEP];
        if (r.bent) for (let t = TURN + 3; t < STEP - TURN; t += 3) fs.push(t / STEP);
        fs.push(1 - TURN / STEP);
        for (const f of fs) {
          const q = along(r, f);
          put(si * STEP + f * STEP, id + ',T=' + q.lon.toFixed(7) + '|' + q.lat.toFixed(7) + '|' + (alt + (alt2 - alt) * f).toFixed(1) + '|0|' + slope + '|' + q.hdg + ',AGL=' + (agl + (agl2 - agl) * f).toFixed(1));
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
    plan = p;
    rec.planned = rec.objects.filter((o) => o.planTok && ktOf(o.planTok.type)).map((o) => ({ at: fromIdx(o.planTok) * STEP, kt: ktOf(o.planTok.type), high: o.planTok.agl || 0, unit: o }));   // (blasts.js makes them blasts)
    fall(rec, p);
    plan = prev;
    // briefed for a side: seen from it, as a player's recording is (theirs red, yours blue)
    rec.linesKey = linesKey(p);   // (the tools keep its drawings there)
    rec.title = p.title || rec.title;   // (its own name, whichever mission it's for)
    rec.forSide = FACTION[p.side] ? FACTION[p.side].toLowerCase() : null;
    rec.steps = p.steps.map((st, i) => { const ph = phaseAt(i, p); return { t: i * STEP, title: st.title, phase: st.phase ? ph : null }; });
    return rec;
  }

  // ---------- open, rebuild, leave ----------
  const stepOf = {};   // the step each plan was left at, for going back to it in this visit
  let left = null;   // the plan last left in this visit: PLAN goes back to it
  async function goBack_() {
    if (left && Game.ready()) { app.closeMenus(); $('picker').hidden = true; await openSaved(left); }
    if (!plan) open();   // (none, or gone since: the list)
  }
  // how: for a mission just opened, how to open it again (see bare)
  async function openPlan(p, how) {
    if (plan) {   // the one open, kept before changing to another
      stepOf[plan.id] = Math.round(app.state.t / STEP);
      save(true); flush(); cancelAnimationFrame(glide); heading = -1; present(false);
    }
    kept = null;   // (nothing to undo until it's open)
    bare = !!how; again = how || null; leftBare = null;
    history.replaceState(null, '', location.pathname);   // (the page opens here next time)
    plan = normalise(p); placing = false; lastSel = undefined;
    keepLast(0);
    if (Array.isArray(p.lines)) { app.store.set(linesKey(p), p.lines); delete p.lines; }   // (an imported plan's drawings)
    else oldLines(p);
    save(true);
    document.body.classList.add('planning');
    document.body.classList.toggle('stepped', p.steps.length > 1);
    $('planpick').hidden = true;
    await app.openRec(toRecording(p), 'plan:' + p.id, { plan: true });
    if (plan !== p) return;   // (something else was opened meanwhile)
    const back = stepOf[p.id];
    if (back > 0 && back < plan.steps.length) { app.seek(back * STEP); sync(true); }
    panel();
    settle(true);
  }
  function rebuild() { redraw(); save(); }
  function redraw() {
    if (!plan) return;
    document.body.classList.toggle('stepped', plan.steps.length > 1);
    const shown = (t) => t && !hides(t), one = app.state.selected && app.state.selected.planTok, sel = shown(one) ? one : null;
    const group = one ? null : (app.state.group || []).map((o) => o.planTok).filter(shown);
    app.openRec(toRecording(roaming ? gathered(plan) : plan), 'plan:' + plan.id, { plan: true, keep: true, select: sel, group, t: app.state.t });
  }
  // The same plan open in another tab, and changed there: taken in here too, so neither
  // tab saves over the other's work. (Mid-drag, once that's done.) It can be undone
  let hearing = 0;
  function heard(e) {
    if (!plan || !e.key || (e.key !== 'aar.plan.' + plan.id && e.key !== 'aar.' + linesKey(plan))) return;
    clearTimeout(hearing);
    if (e.key === 'aar.plan.' + plan.id && e.newValue === null) { leave(false, true); app.say('THAT PLAN WAS DELETED IN ANOTHER TAB'); return; }
    hearing = setTimeout(takeIn, 50);
  }
  function takeIn() {
    if (!plan) return;
    if (drag || turning || bendDrag) { hearing = setTimeout(takeIn, 300); return; }
    if (pend) note();
    const p = app.store.get('plan.' + plan.id, null);
    if (!p || !Array.isArray(p.tokens)) return;
    clearTimeout(saveTimer); saveTimer = 0;
    pendAt = cur();
    const ids = new Set(pickedAll().map((t) => t.id));
    for (const k of Object.keys(plan)) delete plan[k];
    Object.assign(plan, normalise(p));
    const still = plan.tokens.filter((t) => ids.has(t.id));
    app.state.selected = still.length === 1 ? { planTok: still[0] } : null;
    app.state.group = still.length > 1 ? still.map((t) => ({ planTok: t })) : [];
    app.seek(Math.min(pendAt, plan.steps.length - 1) * STEP);
    redraw(); note();
    if (document.activeElement !== $('pl-title')) $('pl-title').value = plan.title;
    $('pl-for').value = plan.side || '';
    lastStep = -1; sync(true);
  }
  // quietly: a recording is being opened instead, so nothing else to show
  // (drop: it's gone, so it isn't saved)
  function leave(quietly, drop) {
    if (!plan) return;
    left = drop ? null : plan.id; stepOf[plan.id] = cur();
    if (drop) { clearTimeout(saveTimer); clearTimeout(diskTimer); saveTimer = diskTimer = 0; } else { save(true); flush(); }
    leftBare = bare && !drop ? { p: plan, again } : null; bare = false;
    cancelAnimationFrame(glide); heading = -1;
    present(false);
    plan = null; placing = false; settle(true);
    document.body.classList.remove('planning', 'stepped');
    $('planpanel').hidden = true; $('plcaption').hidden = true; captioned = ''; $('plcard').hidden = true;
    if (quietly !== true) { app.store.set('lastPlan', null); app.closePlan(); }
  }
  function reliefReady() { if (plan && plan.tokens.some((t) => t.msl != null || lofty(t.type))) { if (pend) note(); rebuild(); if (kept !== null) settle(); } }   // (heights worked out from the ground: not a change of yours)

  // ---------- the panel ----------
  function panel() {
    const el = $('planpanel');
    el.hidden = false;
    const opts = types();
    // aircraft by the hangar they need: small (a shelter), medium, large
    const groups = [['any', 'ANY TYPE: PLAYERS CHOOSE'], ['unknown', 'UNKNOWN'], ['air1', 'SMALL AIRCRAFT'], ['air2', 'MEDIUM AIRCRAFT'], ['air3', 'LARGE AIRCRAFT'], ['heli', 'HELICOPTERS'], ['vehicle', 'VEHICLES'], ['ship', 'SHIPS'], ['building', 'BUILDINGS'], ['nuke', 'NUCLEAR']];
    const groupOf = (o) => o.group || (o.cat === 'aircraft' ? 'air' + app.sizeClass(o.name) : o.cat);
    // two boxes: the plan's (its name, steps and phases), and under it the unit's
    el.innerHTML = '<div class="panel box" id="pl-plan">' +
      '<div class="row"><button id="pl-fold" aria-label="Fold the plan\'s panel, or show it all"></button><input id="pl-title" maxlength="60" title="The plan\'s name"><span id="pl-saved"></span>' +
      '<select id="pl-for" title="Who the briefing is for: a side sees its units as friendly, the enemy\'s as hostile, and only its own objectives. What\'s marked as the other side\'s only is hidden">' +
        '<option value="">ALL SIDES</option><option value="Boscali">FOR BDF</option><option value="Primeva">FOR PALA</option></select>' +
      '<button id="pl-present" title="Present the plan as a briefing from its first step (F11 for full screen): Space or → steps on, ← back, Esc ends">PRESENT</button>' +
      '<button id="pl-more" title="More: a copy, export, a view for the step, flight cards, who sees what">MORE</button><button id="pl-exit" title="Leave the plan: back to the recording you had open, or the list of them">EXIT</button></div>' +
      '<div class="row xtra"><button id="pl-dup" title="Make a copy of the plan, drawings and all, and open it (set FOR to the other side to brief them)">DUPLICATE</button>' +
      '<button id="pl-export" title="Save the plan to a file: all of it, or only what one side is to see">EXPORT</button>' +
      '<button id="pl-view" class="many" title="Keep the camera as it is now for this step: presenting, it moves there with the step (click again to set it afresh)">SET VIEW</button><button id="pl-seeview" title="Take the camera to this step\'s view, as it will be when presented" hidden>SEE VIEW</button><button id="pl-noview" title="Forget this step\'s view" hidden>×</button>' +
      '<button id="pl-still" class="many" title="Presenting, where a step brings units or drawings that are off the screen, the camera goes out to show them, then back. For highlighted objectives it stays out till the next step. A step with a view of its own keeps to that">AUTO CAMERA</button>' +
      '<button id="pl-before" title="A new step before this one: drag units to where they come from, or pass through, on the way here">STEP BEFORE</button>' +
      '<button id="pl-one" title="Put the whole mission on one step, everything there from the start" hidden>ONE STEP</button>' +
      '<button id="pl-mission"></button></div>' +
      '<div class="row steps"><button id="pl-prev" class="many" title="The step before (,)">◀</button><b id="pl-step"></b><button id="pl-next" class="many" title="The next step: the units move to it (. or Space)">▶</button>' +
      '<button id="pl-addstep" title="A new step after this one: the units start where they are, then drag them to where they go">+ STEP</button><button id="pl-delstep" class="many" title="Remove this step, and the moves made at it">− STEP</button>' +
      '<button id="pl-notesbtn" title="Notes for this step, shown beside the map as you present it">NOTES</button>' +
      '<span class="gap"></span><button id="pl-undo" title="Take back the last change to the plan or its drawings (Ctrl+Z)">UNDO</button><button id="pl-redo" title="Put it back (Ctrl+Y)">REDO</button></div>' +
      '<div class="row many"><input id="pl-phase" maxlength="32" title="Name a phase to start one at this step; it runs until a later step starts another. Clear it to carry on the phase before">' +
      '<input id="pl-steptitle" maxlength="48" placeholder="STEP TITLE" title="What happens at this step"></div>' +
      '<div class="row" id="pl-notesrow" hidden><textarea id="pl-notes" maxlength="' + NOTES + '" rows="3" placeholder="NOTES FOR THIS STEP: WHAT TO SAY, OR WHAT TO REMEMBER. SHOWN BESIDE THE MAP WHEN PRESENTED, AND TO WHOEVER YOU SHARE THE PLAN WITH"></textarea></div></div>' +
      '<div class="panel box" id="pl-unit"><div class="row"><button id="pl-place" title="Choose a side and a type, then click the map: a unit for each click (Esc, or this again, stops)"></button><span class="hint" id="pl-hint"></span><button id="pl-fresh" title="Leave the one just placed as it is: what you choose is then only for the next">NEXT UNIT</button></div><div class="row fields">' +
      '<span class="sides ed">' + SIDES.map(([v, t, c]) => '<button data-side="' + v + '" title="' + t + '" style="--c: var(--' + c + ')"><i></i></button>').join('') + '</span>' +
      '<select id="pl-type" class="ed" title="The unit\'s type (a group: all of them)"><option value="" hidden>MIXED TYPES</option>' + groups.map(([c, t]) => '<optgroup label="' + t + '">' +
        opts.filter((o) => groupOf(o) === c).map((o) => '<option value="' + o.key + '">' + o.name + '</option>').join('') + '</optgroup>').join('') + '</select>' +
      '<label class="ed" title="Height above the ground at this step (a group: all that fly). +600 or -200 raises or lowers each by that much, from its own height; so do the up and down arrows, by 100">HGT <input id="pl-agl" type="text" inputmode="numeric" maxlength="6"> M</label>' +
      '<label class="ed solo" title="Heading">HDG <input id="pl-hdg" type="number" min="0" max="359" step="5">°</label>' +
      '<button id="pl-ccw" class="ed solo" title="Turn left 15°">⟲</button><button id="pl-cw" class="ed solo" title="Turn right 15°">⟳</button>' +
      '<input id="pl-label" class="one" maxlength="24" placeholder="CALLSIGN" title="A name to show on it (a group: one name, and each gets a number after it)">' +
      '<button id="pl-copy" class="one" title="Another of what\'s picked, put down beside it (or Ctrl+C, then Ctrl+V at the pointer)">COPY</button><button id="pl-del" class="one" title="Remove the picked unit, or group (Delete)">DELETE</button></div>' +
      '<div class="row xtra any"><label id="pl-seeby">SEEN BY <select id="pl-see" title="Who sees the picked unit, group or drawing when the plan is presented: everyone, one side\'s briefing, or only you while planning">' + SEES.map(([v, t]) => '<option value="' + v + '">' + t + '</option>').join('') + '</select></label>' +
      '<button id="pl-card" title="The picked squadron\'s (or unit\'s) flight card: its waypoints, distances, headings and times">FLIGHT CARD</button>' +
      '<button id="pl-last" class="many" title="The picked unit, or line, arrow or zone, is gone after this step: it left, or no longer matters (click again to keep it)">LAST STEP</button>' +
      '<button id="pl-dead" class="many one" title="The picked unit or group is destroyed after this step, and seen to be on the way to the next (click again to undo it)">DESTROYED</button></div></div>' +
      '<div class="panel box" id="pl-guide" hidden></div>';
    el.classList.toggle('more', !!app.store.get('planMore', false)); $('pl-more').classList.toggle('on', el.classList.contains('more'));
    $('pl-more').onclick = () => { $('pl-more').blur(); const on = el.classList.toggle('more'); $('pl-more').classList.toggle('on', on); app.store.set('planMore', on); };
    guideSig = '';
    $('pl-title').value = plan.title;
    $('pl-title').oninput = () => { plan.title = $('pl-title').value; save(); };
    $('pl-export').onclick = exportPlan;
    $('pl-dup').onclick = () => { $('pl-dup').blur(); duplicate(plan.id); };
    $('pl-mission').onclick = () => { $('pl-mission').blur(); chooseMission(); };
    $('pl-one').onclick = () => { $('pl-one').blur(); oneStep(); };
    $('pl-exit').onclick = () => leave();
    $('pl-place').onclick = () => {   // placing puts away a drawing tool, so the next click places
      placing = !placing;
      if (placing && Tools.tool()) Tools.stop();
      sync(true);
    };
    $('pl-fresh').onclick = () => { $('pl-fresh').blur(); app.select(null); sync(true); };
    el.querySelector('.sides').onclick = (e) => { const b = e.target.closest('button'); if (b) edit({ side: b.dataset.side }); };
    $('pl-type').onchange = () => edit({ type: $('pl-type').value });
    $('pl-agl').onchange = () => {   // a height, or (+600, -200) how much higher or lower
      const v = $('pl-agl').value.replace(/[\s,]/g, '').replace(/^[−–]/, '-');
      if (/^[+-]\d+$/.test(v)) climb(+v);
      else if (/^\d+(\.\d+)?$/.test(v)) edit({ agl: Math.min(TOP, Math.round(+v)) });
      else sync(true);   // (not a height: as it was)
    };
    $('pl-agl').addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); climb(e.key === 'ArrowUp' ? 100 : -100); } });
    $('pl-hdg').onchange = () => edit({ hdg: ((Math.round(+$('pl-hdg').value || 0) % 360) + 360) % 360 });
    $('pl-ccw').onclick = () => turn(-15);
    $('pl-cw').onclick = () => turn(15);
    $('pl-label').onchange = () => { const v = $('pl-label').value.trim(); if (!picked() && pickedAll().length) nameAll(v); else edit({ label: v }); };
    $('pl-del').onclick = () => { if (pickedAll().length) del(); else if (Tools.dropPicked()) app.say('DRAWING DELETED · CTRL+Z BRINGS IT BACK'); };
    $('pl-last').onclick = toggleLast;
    $('pl-dead').onclick = () => { $('pl-dead').blur(); toggleDead(); };
    $('pl-copy').onclick = () => { $('pl-copy').blur(); if (copy()) paste(true); };
    $('pl-notesbtn').onclick = () => { $('pl-notesbtn').blur(); notesOpen = !notesOpen; showNotes(); if (notesOpen) $('pl-notes').focus(); };
    $('pl-notes').oninput = () => { const v = $('pl-notes').value.slice(0, NOTES), st = plan.steps[cur()]; if (v.trim()) st.notes = v; else delete st.notes; save(); showNotes(); };
    $('pl-notes').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') $('pl-notes').blur(); };
    $('pl-see').onchange = () => {
      const v = $('pl-see').value || undefined, ls = Tools.picked();
      $('pl-see').blur();
      if (ls.length) { for (const L of ls) L.see = v; Tools.saveLines(); }
      if (pickedAll().length) edit({ see: v });
      if (v && others({ see: v })) { mark(); app.say('HIDDEN NOW, AS THIS IS FOR ' + (plan.side === 'Boscali' ? 'BDF' : 'PALA') + ' · ALL SIDES SHOWS IT'); }
    };
    $('pl-card').onclick = () => { $('pl-card').blur(); cardOpen = !cardOpen; cardSig = ''; card(); };
    $('pl-view').onclick = () => { $('pl-view').blur(); setView(); };
    $('pl-seeview').onclick = () => { $('pl-seeview').blur(); seeView(); };
    $('pl-noview').onclick = () => { delete plan.steps[cur()].view; save(); sync(true); };
    $('pl-present').onclick = () => { $('pl-present').blur(); present(true); };
    $('pl-for').value = plan.side || '';
    $('pl-for').onchange = () => { if ($('pl-for').value) plan.side = $('pl-for').value; else delete plan.side; $('pl-for').blur(); save(); rebuild(); sync(true); mark(); const a = awayNow(); app.say(a ? a + ' · ALL SIDES SHOWS THEM' : ''); };
    $('pl-prev').onclick = () => goStep(cur() - 1, false);
    $('pl-next').onclick = () => goStep(cur() + 1, true);
    $('pl-addstep').onclick = addStep;
    $('pl-still').onclick = () => { $('pl-still').blur(); if (plan.still) delete plan.still; else plan.still = true; save(); sync(true); };
    $('pl-before').onclick = () => { $('pl-before').blur(); addBefore(); };
    $('pl-delstep').onclick = delStep;
    $('pl-undo').onclick = () => { $('pl-undo').blur(); undo(); };
    $('pl-redo').onclick = () => { $('pl-redo').blur(); undo(true); };
    $('pl-steptitle').oninput = () => { plan.steps[cur()].title = $('pl-steptitle').value; app.state.rec.steps[cur()].title = plan.steps[cur()].title; save(); caption(); };
    // the phase: kept as typed; the timeline's marks are redrawn once it's done
    $('pl-phase').oninput = () => { const v = $('pl-phase').value.trim(); if (v) plan.steps[cur()].phase = v; else delete plan.steps[cur()].phase; save(); caption(); };
    $('pl-phase').onchange = () => { $('pl-phase').blur(); rebuild(); };
    for (const i of el.querySelectorAll('input, select')) i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') i.blur(); });
    lastSel = undefined; lastStep = -1; sync(); mark(); markUndo();
  }
  function picked() { const o = app.state.selected; return o && o.planTok && plan && plan.tokens.includes(o.planTok) && !hides(o.planTok) ? o.planTok : null; }
  // The panel folded to one line, or shown again (app.js): placing goes with its button
  function folded(on) { if (on && placing) { placing = false; mark(); } $('pl-fold').blur(); }
  // the picked unit, or a picked group's: [] with nothing picked
  function pickedAll() {
    const tk = picked();
    return tk ? [tk] : (app.state.group || []).map((o) => o.planTok).filter((t) => t && plan.tokens.includes(t) && !hides(t));   // (never one that's hidden: a change would go to it unseen)
  }
  // A change from the panel: to the picked unit (or each of a group: a height, only those
  // that fly), or to what the next one gets
  function edit(ch) {
    const toks = pickedAll();
    if (ch.type && !flies(ch.type)) ch.agl = 0;
    if (ktOf(ch.type)) for (const tk of toks) { if (!cur() || ktOf(tk.type)) continue; const at = poseAt(tk, cur()); Object.assign(tk, at, { from: plan.steps[cur()].id }); delete tk.keys; delete tk.msl; }   // (a unit made one: here, now)
    if (!toks.length) Object.assign(next, ch);
    else for (const k of ['side', 'type']) if (ch[k]) next[k] = ch[k];   // (the last side and type chosen are the next one's, whatever they were chosen for)
    if (ch.type && flies(ch.type) && !next.agl) next.agl = 1500;
    if (!toks.length) { sync(true); return; }
    // where it stands is the step's; what it is, all of them
    const pose = {}, rest = {};
    for (const [k, v] of Object.entries(ch)) (POSE.includes(k) ? pose : rest)[k] = v;
    for (const tk of toks) {
      Object.assign(tk, rest);
      const to = Object.assign({}, pose);
      if (to.agl && !lofty(tk.type)) delete to.agl;
      if (Object.keys(to).length) setPose(tk, to);
      if (ch.type && flies(ch.type) && !(poseAt(tk, cur()) || tk).agl) setPose(tk, { agl: 1500 });
    }
    rebuild(); sync(true);
  }
  // what's picked (or the next one placed) higher or lower by so much, each from its own
  // height at the step on screen; what doesn't fly stays put
  const TOP = 20000;
  function climb(by) {
    const toks = pickedAll(), to = (h) => Math.max(0, Math.min(TOP, Math.round((h || 0) + by)));
    if (!toks.length) { if (lofty(next.type)) next.agl = to(next.agl); sync(true); return; }
    const up = toks.filter((t) => lofty(t.type));
    for (const tk of up) {
      if (tk.msl != null && cur() <= fromIdx(tk)) tk.msl = Math.max(0, tk.msl + by);   // (above the sea until the ground's known)
      else setPose(tk, { agl: to((poseAt(tk, cur()) || tk).agl) });
    }
    rebuild(); sync(true);
    if (up.length > 1) app.say(up.length + ' UNITS ' + Math.abs(by) + ' M ' + (by < 0 ? 'LOWER' : 'HIGHER'));
  }
  // a callsign taken apart: BRAVO 3 is BRAVO and 3 (as app.squadOf does), or null without a number
  const callsign = (s) => { const m = /^(.*?\D)[\s-]*(\d+)$/.exec(String(s || '').trim()); return m && { name: m[1].replace(/[\s-]+$/, ''), n: +m[2] }; };
  // One callsign for a group: BRAVO makes them BRAVO 1, BRAVO 2... Each keeps its own
  // number if it can; or they're numbered in the order they had, from 1 (or from the
  // number typed), past any BRAVO of theirs outside the group. Cleared, none has one
  function nameAll(v) {
    const toks = pickedAll(), typed = callsign(v), name = (typed ? typed.name : v).slice(0, 20);
    if (!name) { for (const tk of toks) tk.label = ''; rebuild(); sync(true); return; }
    const sides = new Set(toks.map((t) => t.side)), taken = new Set(), had = new Map(toks.map((t) => [t, callsign(t.label)]));
    for (const t of plan.tokens) { const c = !toks.includes(t) && sides.has(t.side) && callsign(t.label); if (c && c.name.toUpperCase() === name.toUpperCase()) taken.add(c.n); }
    const nums = toks.map((t) => had.get(t) && had.get(t).n), order = toks.slice();
    if (typed || nums.some((n) => n === null || taken.has(n)) || new Set(nums).size < nums.length) {
      const key = (t) => (had.get(t) ? had.get(t).n : Infinity);
      order.sort((a, b) => (key(a) === key(b) ? 0 : key(a) - key(b)));
      let n = typed ? typed.n : 1;
      for (const t of order) { while (taken.has(n)) n++; t.label = name + ' ' + n++; }
    } else for (const t of toks) t.label = name + ' ' + had.get(t).n;
    rebuild(); sync(true);
    app.say(toks.length + ' UNITS NAMED ' + name.toUpperCase());
  }
  function turn(by) { const tk = picked(); const h = (((tk ? (poseAt(tk, cur()) || tk).hdg : next.hdg) || 0) + by + 360) % 360; edit({ hdg: h }); }
  // ---------- copy and paste ----------
  // Ctrl+C takes the picked unit (or the group) as it stands at the step on screen;
  // Ctrl+V puts copies down with their middle at the pointer (or a little aside, with the
  // pointer off the map), keeping their places and headings. They're there from the step
  // on screen, and are picked after. A callsign ending in a number gets the next one free
  let clip = null, pointerAt = null, pastes = 0;
  function copy() {
    const i = cur();
    const items = pickedAll().map((t) => { const p = poseAt(t, i); return p && { type: t.type, side: t.side, label: t.label || '', see: t.see, pace: t.pace, lon: p.lon, lat: p.lat, agl: p.agl || 0, hdg: p.hdg || 0 }; }).filter(Boolean);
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
  function paste(beside) {   // (beside: by the button, so the pointer's nowhere in particular)
    if (!clip || !clip.length) return;
    const i = cur(), mid = [clip.reduce((a, c) => a + c.lon, 0) / clip.length, clip.reduce((a, c) => a + c.lat, 0) / clip.length];
    pastes++;
    let to = [mid[0] + pastes * 1000 / DEG, mid[1]];   // (no pointer: a kilometre aside each time)
    if (beside) to = [mid[0] + Math.max(1000 / DEG, 60 * 360 / (512 * 2 ** app.map.getZoom())), mid[1]];   // (far enough to see, at any zoom)
    else if (pointerAt && lastEnv) {   // drawn under the pointer, at their height (as a drag keeps them)
      const g = app.unproject(pointerAt[0], pointerAt[1]);
      if (g) {
        const air = clip.some((c) => flies(c.type)), agl = clip.reduce((a, c) => a + c.agl, 0) / clip.length, alt = (app.groundAt(g.lng, g.lat) || 0) + (air ? agl : 0);
        const z = lastEnv.unitZ({ kind: air ? 'air' : 'ground' }, { lon: g.lng, lat: g.lat, alt });
        to = atHeight(pointerAt[0], pointerAt[1], z) || [g.lng, g.lat];
      }
    }
    const made = clip.map((c, k) => {
      const tk = { id: 't' + newId() + k, type: c.type, side: c.side, label: nextLabel(c.label), lon: c.lon - mid[0] + to[0], lat: c.lat - mid[1] + to[1], agl: c.agl, hdg: c.hdg };
      if (c.see) tk.see = c.see;
      if (c.pace) tk.pace = Object.assign({}, c.pace);
      if (i > 0) tk.from = plan.steps[i].id;
      plan.tokens.push(tk);
      return tk;
    });
    cancelAnimationFrame(glide); heading = -1; app.setPlaying(false); app.seek(i * STEP);
    // picked after: one, or the lot as a group (found again when the plan is rebuilt)
    if (made.length > 1) { app.state.selected = null; app.state.group = made.map((tk) => ({ planTok: tk })); }
    else { app.state.group = []; app.state.selected = { planTok: made[0] }; }
    rebuild(); sync(true);
    app.say((made.length > 1 ? made.length + ' UNITS' : 'UNIT') + (beside ? ' COPIED · DRAG ' + (made.length > 1 ? 'THEM' : 'IT') + ' WHERE YOU WANT' : ' PASTED'));
  }
  function del() {
    const toks = pickedAll(); if (!toks.length) return;
    plan.tokens = plan.tokens.filter((t) => !toks.includes(t));
    const d = Tools.dropPicked();   // and the drawings picked with them
    app.select(null); rebuild(); sync(true);
    app.say((toks.length > 1 ? toks.length + ' UNITS' : 'UNIT') + (d ? ' AND ' + d + (d > 1 ? ' DRAWINGS' : ' DRAWING') : '') + ' DELETED · CTRL+Z BRINGS ' + (toks.length + d > 1 ? 'THEM' : 'IT') + ' BACK');
  }
  // The notes' box: open or not, for this visit; lit while the step has some
  const NOTES = 600;
  let notesOpen = false;
  function showNotes() {
    const st = plan.steps[cur()];
    $('pl-notesrow').hidden = !notesOpen;
    $('pl-notesbtn').classList.toggle('on', notesOpen); $('pl-notesbtn').textContent = st.notes ? 'NOTES ✓' : 'NOTES';
    if (document.activeElement !== $('pl-notes') && $('pl-notes').value !== (st.notes || '')) $('pl-notes').value = st.notes || '';
  }
  // The panel shows the picked unit, or what the next one gets
  let lastStep = -1;
  function sync(force) {
    if (!plan || $('planpanel').hidden) return;
    const tk = picked(), i = cur();
    // LAST STEP: on what's picked, a unit or a line (picking a line doesn't come through here)
    const all = pickedAll().concat(Tools.picked()), last = $('pl-last'), on = !!all.length && all.every((x) => x.until === plan.steps[i].id && !x.dead), off = plan.steps.length < 2 || !all.some((x) => !ktOf(x.type));
    if (last.disabled !== off) last.disabled = off;
    if (last.classList.contains('on') !== on) last.classList.toggle('on', on);
    const die = mortal(), dead = $('pl-dead');
    dead.disabled = !die.length; dead.classList.toggle('on', !!die.length && die.every((x) => x.until === plan.steps[i].id && x.dead));
    shape(); guide();
    // who sees it: what's picked, a unit, a group or a drawing
    const seers = all, see = $('pl-see');
    if (see.disabled !== !seers.length) see.disabled = !seers.length;
    const sv = seers.length ? (seers.every((q) => (q.see || '') === (seers[0].see || '')) ? seers[0].see || '' : null) : '';
    if (document.activeElement !== see && (sv === null ? see.selectedIndex !== -1 : see.value !== sv)) { if (sv === null) see.selectedIndex = -1; else see.value = sv; }
    const ms = plan.mission; $('pl-mission').textContent = ms ? 'MISSION: ' + (ms.length > 24 ? ms.slice(0, 23) + '\u2026' : ms).toUpperCase() : 'USE A MISSION';
    $('pl-mission').title = ms ? 'Its weather, time, objectives and airbases are ' + ms + '\'s. Click to change it, or go without' : 'Brief this plan for a mission on its map, one of the game\'s or your own: it takes on the mission\'s weather, time, objectives and airbases. Your units, steps and drawings stay as they are';
    $('pl-one').hidden = plan.steps.length < 2 || !plan.steps.some((x) => x.aims);
    $('pl-still').classList.toggle('on', !plan.still);
    $('pl-view').classList.toggle('on', !!plan.steps[i].view); $('pl-noview').hidden = $('pl-seeview').hidden = !plan.steps[i].view;
    $('pl-card').classList.toggle('on', cardOpen); card();
    if (i !== lastStep || force) {
      if (i !== lastStep) Tools.stepChanged();
      lastStep = i;
      $('pl-step').textContent = 'STEP ' + (i + 1) + '/' + plan.steps.length;
      if (document.activeElement !== $('pl-steptitle')) $('pl-steptitle').value = plan.steps[i].title || '';
      showNotes();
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
    const g = tk ? [] : pickedAll(), sel = tk || g.map((t) => t.id).join('|');
    if (!force && sel === lastSel) return;
    lastSel = sel;
    // a group: what they share, blank where they differ
    const same = (f) => (g.every((t) => f(t) === f(g[0])) ? f(g[0]) : '');
    const aglOf = (t) => Math.round(t.msl != null && i <= fromIdx(t) ? t.msl : (poseAt(t, i) || t).agl || 0), fly = g.filter((t) => lofty(t.type));
    const at = tk && poseAt(tk, i);
    // Placing, the next click puts down what the box shows: another of the one picked
    if (placing && tk) { Object.assign(next, { side: tk.side, type: tk.type, hdg: (at || tk).hdg || 0 }); if (lofty(tk.type) && tk.msl == null) next.agl = (at || tk).agl || 0; }
    const v = g.length ? { side: same((t) => t.side), type: same((t) => t.type) } : tk ? Object.assign({}, tk, at || {}) : next, el = $('planpanel');
    // the side buttons in the colours the units are drawn in: blue yours, red theirs
    const rs = app.state.rec, f = rs && rs.friendly;
    for (const b of el.querySelectorAll('.sides button')) {
      b.classList.toggle('on', b.dataset.side === v.side);
      const sd = (SIDES.find((x) => x[0] === b.dataset.side) || [])[2];
      b.style.setProperty('--c', 'var(--' + (!f || sd === 'neutral' ? sd : sd === f ? 'blue' : 'red') + ')');
    }
    // (a type the game's files don't have, a mod's: offered while one of them is picked)
    const own = $('pl-type').querySelector('[data-odd]'), strange = v.type && !UNKNOWN[v.type] && !Game.names()[v.type];
    if (own && own.value !== v.type) own.remove();
    if (strange && !(own && own.value === v.type)) { const o = document.createElement('option'); o.value = v.type; o.textContent = typeOf(v.type).name; o.dataset.odd = '1'; $('pl-type').append(o); }
    $('pl-type').value = v.type;
    $('pl-agl').value = g.length ? (fly.length && fly.every((t) => aglOf(t) === aglOf(fly[0])) ? aglOf(fly[0]) : '') : tk ? aglOf(tk) : Math.round(v.agl || 0);
    $('pl-agl').disabled = g.length ? !fly.length : !lofty(v.type);
    $('pl-hdg').value = g.length ? '' : Math.round(v.hdg || 0);
    $('pl-hdg').disabled = $('pl-ccw').disabled = $('pl-cw').disabled = !!g.length || !!ktOf(v.type);   // (a group turns by its knob)
    const cs = g.map((t) => callsign(t.label));   // (a group: the name they share)
    $('pl-label').value = tk ? tk.label || '' : cs.length && cs.every((c) => c && c.name.toUpperCase() === (cs[0] || c).name.toUpperCase()) ? cs[0].name : '';
    $('pl-label').disabled = !tk && !g.length;
    $('pl-label').placeholder = g.length ? 'CALLSIGN FOR ALL' : 'CALLSIGN';
    $('pl-agl').placeholder = g.length && fly.length ? 'MIXED' : '';
    $('pl-unit').classList.toggle('editing', !!tk || !!g.length);
    mark();
  }
  // the picked unit has others of its squadron up at this step (so a double-click picks them)
  function inSquad() {
    const o = app.state.selected, n = o && app.squadOf(o);
    return !!n && app.state.rec.objects.some((q) => q !== o && q.side === o.side && app.squadOf(q) === n && ACMI.stateAt(q, app.state.t));
  }
  let drawnSig = '';
  // The unit box shows only what applies: what to place, or what's picked
  function shape() {
    const u = $('pl-unit'); if (!u) return;
    const n = pickedAll().length, ds = Tools.picked(), d = ds.length;
    const what = d ? ds.map((L) => (L.kind || 'line') + (L.name || '')).join() : '';
    if (what !== drawnSig) { drawnSig = what; mark(); }   // (a drawing picked or let go: the line under the buttons)
    for (const [c, on] of [['placing', placing], ['has1', n === 1], ['hasn', n > 1], ['hasany', !!(n || d)]]) if (u.classList.contains(c) !== on) u.classList.toggle(c, on);
  }
  // A first plan, a line at a time: each ticked off as it's done. Up until it's shared
  // once, or shut; SHOW ME HOW in the help brings it back
  let guideSig = '';
  function guide() {
    const el = $('pl-guide'); if (!el) return;
    const off = app.store.get('planGuided', false);
    if (off) { if (!el.hidden) el.hidden = true; guideSig = ''; return; }
    // (yours, not the mission's: what it brings is numbered t1, s1 and on. There's nothing to place in one)
    const skip = plan.mission ? 1 : 0, mine = (x) => !/^[ts]\d{1,4}$/.test(x.id);
    const did = [plan.tokens.length > 0, plan.steps.some(mine), plan.tokens.some((t) => t.keys && Object.keys(t.keys).length), app.store.get('planShown', false), false].slice(skip), at = did.indexOf(false), sig = did.join() + placing;
    if (sig === guideSig) return;
    guideSig = sig; el.hidden = false;
    const how = [placing ? 'Choose a side and a unit above, then click the map. DONE when you have enough' : 'Press + PLACE UNIT, then click the map', 'Press + STEP: the units start it where they are', 'At the new step, drag a unit to where it goes next', 'Press PRESENT: a click moves on, and END is in the buttons that come up as you move the mouse', 'Press MORE, then EXPORT, choose who it\'s for, then ' + (PlanLink.can ? 'COPY A LINK (best for small briefings) or SAVE THE FILE' : 'SAVE THE FILE')].slice(skip);
    el.innerHTML = '<div class="row"><b>YOUR FIRST PLAN</b><span class="gap"></span><button id="pl-noguide" title="Shut this (? then PLAN brings it back)">×</button></div><ol>' +
      ['Place a unit', 'Add a step', 'Move it', 'Show it', 'Share it'].slice(skip).map((t, j) => '<li class="' + (did[j] ? 'done' : j === at ? 'now' : '') + '">' + t + (j === at ? '<small>' + how[j] + '</small>' : '') + '</li>').join('') + '</ol>';
    $('pl-noguide').onclick = () => { app.store.set('planGuided', true); guide(); };
  }
  function showGuide() {   // from the help
    app.store.set('planGuided', false); app.store.set('planShown', false); guideSig = '';
    if (plan) sync(true); else open();
  }
  // What a strike does, for the hint: how far it reaches, and who's inside that at its step
  function strikeOf(tk) {
    const i = fromIdx(tk), far = Blasts.size(ktOf(tk.type)).reach, n = { Violet: 0, Orange: 0, Grey: 0 };
    for (const t of plan.tokens) {
      const q = !ktOf(t.type) && i <= untilIdx(t) && poseAt(t, i); if (!q) continue;
      if (Math.hypot((q.lon - tk.lon) * DEG, (q.lat - tk.lat) * DEG, (flies(t.type) ? q.agl : 0) - (tk.agl || 0)) <= far) n[t.side]++;
    }
    const who = [['Violet', 'BDF'], ['Orange', 'PALA'], ['Grey', 'UNKNOWN']].filter(([k]) => n[k]).map(([k, s]) => n[k] + ' ' + s).join(', ');
    return 'REACHES ' + app.reachText(far).toUpperCase() + ' · ' + (who ? 'INSIDE IT: ' + who : 'NOBODY INSIDE IT');
  }
  function mark() {
    if (!plan || !$('pl-place')) return;
    shape(); guide();
    $('pl-place').classList.toggle('on', placing); $('pl-place').textContent = placing ? 'DONE' : '+ PLACE UNIT';
    const tk = picked(), n = tk ? 1 : pickedAll().length;
    $('pl-hint').textContent = placing ? (n ? 'CLICK FOR ANOTHER ' : 'CLICK THE MAP TO PLACE ') + (typeOf(next.type).name || 'A UNIT').toUpperCase() + (n ? ' · CHANGES GO TO THIS ONE TOO' : '') :
      tk && ktOf(tk.type) ? strikeOf(tk) + (fromIdx(tk) ? ' · GOES OFF ON THE WAY INTO STEP ' + (fromIdx(tk) + 1) : ' · HAS JUST GONE OFF AS THE PLAN OPENS') + ' · HGT IS HOW HIGH IT BURSTS · DRAG IT TO MOVE · DELETE REMOVES IT' :
      tk ? 'EDITING ' + (typeOf(tk.type).name).toUpperCase() + (tk.label ? ' · ' + tk.label.toUpperCase() : '') + ' · DRAG IT TO MOVE' + (cur() > fromIdx(tk) ? ' AT THIS STEP' : '') + (inSquad() ? ' · DOUBLE-CLICK FOR ITS SQUADRON' : '') + ' · CLICK THE MAP TO LET GO' :
      !n && Tools.picked().length ? (Tools.picked().length > 1 ? Tools.picked().length + ' DRAWINGS PICKED' : Tools.nameOf(Tools.picked()[0]) + ' PICKED') + ' · ITS COLOURS ARE BESIDE IT · CLICK THE MAP TO LET GO' :
      n ? 'EDITING ' + n + ' UNITS · CHANGES GO TO ALL' + (pickedAll().some((t) => flies(t.type)) ? ' · HGT +600 RAISES EACH BY 600' : '') + ' · DRAG ONE TO MOVE THEM · CLICK THE MAP TO LET GO' :
      plan.tokens.length ? (awayNow() ? awayNow() + ' · ALL SIDES SHOWS THEM' : 'CLICK A UNIT TO EDIT IT · DRAG IT TO MOVE IT') : 'AIRCRAFT, VEHICLES, SHIPS, BUILDINGS AND STRIKES';
    $('pl-saved').classList.toggle('bad', diskBad);
    $('pl-saved').textContent = bare ? 'UNCHANGED' : diskBad ? 'NOT IN A FILE' : plan.modified ? 'SAVED ' + new Date(plan.modified).toLocaleTimeString().slice(0, 5) : '';
  }

  // ---------- the mouse ----------
  function ll(e) {
    const r = app.map.getCanvas().getBoundingClientRect();
    const p = app.unproject(e.clientX - r.left, e.clientY - r.top);
    return p ? [p.lng, p.lat] : null;
  }
  function click(e, unit) {
    if (!plan) return false;
    if (presenting) {   // a briefing: a click steps on, a drag moves the map; nothing is picked or moved
      const still = pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) < 5;
      if (still && roaming) { look(e, unit); return true; }
      if (still && !Opening.on() && filming !== 'auto') { if (window.EMBED) Embed.tap(e, unit); else onward(); }   // (there, a unit's squadron can be picked)
      return true;
    }
    if (dragged) { dragged = false; return true; }
    if (placing && (!unit || (ktOf(next.type) && !(unit.planTok && ktOf(unit.planTok.type))))) {   // (a strike goes on top of what it's for)
      const at = ll(e); if (!at) return true;
      const tk = { id: 't' + newId(), type: next.type, side: next.side, label: '', lon: at[0], lat: at[1], agl: lofty(next.type) ? next.agl : 0, hdg: next.hdg };
      if (cur() > 0) tk.from = plan.steps[cur()].id;   // there from this step on
      app.seek(cur() * STEP);
      plan.tokens.push(tk);
      rebuild();
      const o = app.state.rec.objects.find((x) => x.planTok === tk);
      if (o) app.select(o, false);
      sync(true);
      return true;
    }
    if (unit) { Tools.letGo(); app.select(unit, false); sync(); return true; }
    return false;
  }
  function listen() {
    const c = app.map.getCanvasContainer();
    // where a press began, for telling a click from a drag (none for one that skipped the opening)
    addEventListener('pointerdown', (e) => { pressed = presenting && !Opening.on() ? [e.clientX, e.clientY] : null; }, true);
    // A field being edited in the planner (height, heading, callsign, a title) takes its new
    // value when the pointer goes down anywhere else: the map's own handlers keep the focus
    // from moving, so it wouldn't otherwise
    addEventListener('pointerdown', (e) => {
      const a = document.activeElement;
      if (plan && a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA') && a.closest('#planpanel, #plcard') && a.closest('#planpanel, #plcard') !== e.target.closest('#planpanel, #plcard')) a.blur();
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
      const parked = [];
      for (const u of [{ o: d.o, k: d.k }].concat(d.m || [])) {
        const tk = u.o.planTok, to = { lon: u.o.slon[u.k], lat: u.o.slat[u.k] };
        const was = d.st > fromIdx(tk) && poseAt(tk, d.st - 1);
        if (was && flies(tk.type) && (was.agl || 0) < 60 && !(tk.keys && tk.keys[plan.steps[d.st].id]) && Math.hypot(to.lon - was.lon, to.lat - was.lat) * DEG > 1000) parked.push(tk);
        if (was) { const dx = to.lon - was.lon, dy = to.lat - was.lat; if (Math.hypot(dx, dy) * DEG > 200) to.hdg = Math.round((Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360); }
        setPose(tk, to, d.st);
        if (tk.bend && tk.bend[plan.steps[d.st].id]) faceAlong(tk, d.st);   // (a bent way: along its end)
      }
      const up = parked.filter((tk) => !onDeck(tk, d.st));
      for (const tk of up) setPose(tk, { agl: typeOf(tk.type).cat === 'heli' ? 150 : 1500 }, d.st);
      if (!d.m) app.select(d.o, false);   // (a group stays a group)
      rebuild();
      if (up.length) { sync(true); app.say((up.length > 1 ? up.length + ' UNITS HAVE' : 'IT HAS') + ' TAKEN OFF · HGT SETS HOW HIGH'); }
    });
  }
  // An aircraft at a step, by an airfield or on a ship: somewhere it could have landed, so a
  // drag from its parking place to there leaves it on the ground. Anywhere else, it's flying
  function onDeck(tk, i) {
    const p = poseAt(tk, i), near = (lon, lat, m) => Math.hypot(lon - p.lon, lat - p.lat) * DEG < m, map = Game.maps()[plan.map] || {};
    if ((map.bases || []).some((b) => near(b.x / DEG, b.z / DEG, 2500))) return true;
    return plan.tokens.some((t) => { const q = t !== tk && typeOf(t.type).cat === 'ship' && i <= untilIdx(t) && poseAt(t, i); return !!q && near(q.lon, q.lat, 300); });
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
  // ---------- the picked squadron's waypoints ----------
  // Its whole way through the plan: a waypoint where the middle of the squadron stands at
  // each step, numbered as the step, and the path the middle takes between them (what the
  // camera follows: the average of the units there at the time, round their bends too)
  function squadPath(env, tks) {
    const up = tks.some((tk) => flies(tk.type)), N = 24;
    const mid = (list) => {   // [lon, lat, z as drawn]; on the ground, the ground's under the middle
      const n = list.length, m = [0, 1, 2].map((k) => list.reduce((a, q) => a + q[k], 0) / n);
      if (!up) m[2] = env.raised ? env.gh(m[0], m[1]) * env.E : 0;
      return m;
    };
    const stops = plan.steps.map((st, i) => {
      const here = tks.filter((tk) => i >= fromIdx(tk) && i <= untilIdx(tk)).map((tk) => {
        const A = poseAt(tk, i); return [A.lon, A.lat, routeZ(env, tk, { A, B: A })([A.lon, A.lat], 0)];
      });
      return here.length ? mid(here) : null;
    });
    const legs = [];   // legs[i]: the way into step i
    for (let i = 1; i < plan.steps.length; i++) {
      const ways = tks.filter((tk) => i > fromIdx(tk) && i <= untilIdx(tk)).map((tk) => {
        const r = routeOf(tk, i), A = poseAt(tk, i - 1), B = poseAt(tk, i), z = routeZ(env, tk, { A, B });
        return (f) => {
          const q = r ? along(r, f) : { lon: A.lon + (B.lon - A.lon) * f, lat: A.lat + (B.lat - A.lat) * f };
          return [q.lon, q.lat, z([q.lon, q.lat], f)];
        };
      });
      if (!ways.length || !stops[i - 1] || !stops[i]) continue;
      const pts = [stops[i - 1]];
      for (let k = 0; k <= N; k++) pts.push(mid(ways.map((w) => w(k / N))));
      pts.push(stops[i]);   // (units that join or leave at a step shift the middle there)
      legs[i] = pts;
    }
    // steps it stands at the same spot share a waypoint
    const points = [];
    stops.forEach((s, i) => {
      if (!s) return;
      const w = points.find((x) => Math.hypot(x.at[0] - s[0], x.at[1] - s[1]) * DEG < 200);
      if (w) w.steps.push(i); else points.push({ at: s, steps: [i] });
    });
    return { legs, points, stops };
  }
  // steps as a waypoint's number: 1 or 2-4, or 1, 6 where it comes back
  function stepNumbers(list) {
    const out = [];
    for (const i of list) { const l = out[out.length - 1]; if (l && l[1] === i - 1) l[1] = i; else out.push([i, i]); }
    return out.map(([a, b]) => (a === b ? a + 1 : (a + 1) + '-' + (b + 1))).join(', ');
  }
  // Under the units, presenting too: what's flown already fainter, the step on screen's filled
  function drawUnder(env) {
    if (!plan) { drawOver(env); return; }
    if (plan.steps.length < 2) return;
    const tks = app.squadUnits().map((o) => o.planTok).filter((tk) => tk && plan.tokens.includes(tk));
    const way = tks.length > 1 && squadPath(env, tks);
    if (!way || way.points.length < 2) return;
    const times = timesOf(tks, way), { ctx, P } = env, col = app.squadColour(), bg = (env.look.ui && env.look.ui.bg) || '#000', i = cur(), now = app.state.t / STEP, m = env.big || 1;
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    way.legs.forEach((pts, k) => {
      const past = k <= now + 1e-6;
      ctx.beginPath();
      let on = false;
      for (const q of pts) { const p = P(q[0], q[1], q[2]); if (!p[2]) { on = false; continue; } if (on) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); on = true; }
      ctx.globalAlpha = past ? 0.25 : 0.55; ctx.strokeStyle = bg; ctx.lineWidth = 5; ctx.stroke();
      ctx.globalAlpha = past ? 0.4 : 0.95; ctx.strokeStyle = col; ctx.lineWidth = 2.2 * m; ctx.stroke();
    });
    ctx.font = '600 ' + 12 * m + 'px ' + ((env.look.ui && env.look.ui.font) || 'monospace');
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const w of way.points) {
      const p = P(w.at[0], w.at[1], w.at[2]);
      if (!p[2]) continue;
      const here = w.steps.includes(i), past = !here && w.steps[w.steps.length - 1] < i, d = (here ? 8 : 6.5) * m;
      ctx.beginPath(); ctx.moveTo(p[0], p[1] - d); ctx.lineTo(p[0] + d, p[1]); ctx.lineTo(p[0], p[1] + d); ctx.lineTo(p[0] - d, p[1]); ctx.closePath();
      ctx.globalAlpha = 1; ctx.fillStyle = here ? col : bg; ctx.fill();
      ctx.globalAlpha = past ? 0.55 : 1; ctx.strokeStyle = here ? bg : col; ctx.lineWidth = here ? 1.5 : 2; ctx.stroke();
      const s = 'WP ' + stepNumbers(w.steps), x = p[0] - d - 5, y = p[1] - d - 3;   // (left: the units' labels are on the right)
      ctx.lineWidth = 3; ctx.strokeStyle = bg; ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
      // under it, when it's there (with a speed on its flight card), and how it came
      const own = w.steps.filter((k) => times[k] && (k === w.steps[0] || times[k].dist > 200));
      const more = [times.set && own.map((k) => clock(times[k].t)).join(', '), own.length === 1 && times[own[0]].dist > 200 && Tools.fmtLen(times[own[0]].dist) + ' · ' + Tools.fmtBrg(times[own[0]].hdg)].filter(Boolean);
      ctx.save(); ctx.font = '600 ' + 10 * m + 'px ' + ((env.look.ui && env.look.ui.font) || 'monospace');
      more.forEach((s, k) => { const yy = y + (13 + k * 12) * m; ctx.strokeText(s, x, yy); ctx.fillText(s, x, yy); });
      ctx.restore();
    }
    ctx.restore();
  }
  // ---------- times, and the flight card ----------
  // Each unit of a squadron keeps its pace (tk.pace: spd in m/s; at, seconds into the day,
  // when it's at step wp): the times at the rest follow from the way between them. Time
  // spent waiting at a waypoint isn't known, so none is counted
  function paceOf(tks) { const tk = tks.find((t) => t.pace); return (tk && tk.pace) || {}; }
  function timesOf(tks, way) {
    const out = [], pace = paceOf(tks);
    let d = 0, last = null;
    way.stops.forEach((s, i) => {
      if (!s) return;
      const leg = way.legs[i], dist = leg ? leg.reduce((a, q, k) => a + (k ? Math.hypot(q[0] - leg[k - 1][0], q[1] - leg[k - 1][1]) * DEG : 0), 0) : 0;
      d += dist;
      out[i] = { dist, d, hdg: last ? (Math.atan2(s[0] - last[0], s[1] - last[1]) * 180 / Math.PI + 360) % 360 : null };
      last = s;
    });
    out.set = pace.spd > 0;
    let w = plan.steps.findIndex((x) => x.id === pace.wp);
    if (w < 0 || !out[w]) w = out.findIndex(Boolean);
    out.wp = w;
    if (out.set) for (const r of out) if (r) r.t = (pace.at || 0) + (r.d - out[w].d) / pace.spd;
    return out;
  }
  function clock(t) { t = ((Math.round(t) % 86400) + 86400) % 86400; return [t / 3600, t / 60 % 60, t % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':'); }
  const flat = { raised: false, E: 0, gh: () => 0 };   // (a path's lengths don't need its heights)
  let cardOpen = false, cardSig = '';
  function flight() {   // whose card: the picked unit's, or the picked squadron's
    const tk = picked();
    if (tk && ktOf(tk.type)) return null;   // (a strike doesn't fly the plan)
    if (tk) return { name: tk.label || typeOf(tk.type).name, tks: [tk] };
    const os = app.squadUnits(), tks = os.map((o) => o.planTok).filter((t) => t && plan.tokens.includes(t));
    return tks.length > 1 ? { name: tks[0].label.replace(/[\s-]*\d+$/, ''), tks } : null;
  }
  function cardRows(fl) {
    const way = squadPath(flat, fl.tks), times = timesOf(fl.tks, way), up = fl.tks.filter((t) => flies(t.type));
    const rows = [];
    way.stops.forEach((s, i) => {
      if (!s) return;
      const r = times[i], here = up.map((t) => (i >= fromIdx(t) && i <= untilIdx(t) ? poseAt(t, i) : null)).filter(Boolean);
      rows.push({ i, title: plan.steps[i].title || '', grid: app.gridRef(s), dist: r.dist > 200 ? Tools.fmtLen(r.dist) : '', hdg: r.dist > 200 ? Tools.fmtBrg(r.hdg) : '', agl: here.length ? app.fmtAlt(here.reduce((a, q) => a + (q.agl || 0), 0) / here.length).toUpperCase() : '', t: times.set ? clock(r.t) : '' });
    });
    return { rows, times, total: Tools.fmtLen(rows.length ? times[rows[rows.length - 1].i].d : 0) };
  }
  const HEADS = ['WP', 'GRID', 'DISTANCE', 'HEADING', 'HEIGHT AGL', 'TIME', 'STEP'];
  const cells = (r) => [r.i + 1, r.grid, r.dist, r.hdg, r.agl, r.t, r.title];
  function card() {
    const el = $('plcard'), fl = plan && cardOpen && !presenting && flight();
    if (!plan || !cardOpen || presenting) { el.hidden = true; return; }
    if (el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;   // (being filled in)
    const c = fl && cardRows(fl), pace = fl ? paceOf(fl.tks) : {}, kt = app.state.imperial, U = kt ? 1.94384 : 3.6;
    // when every squadron with a speed is at the step on screen, to see who's together
    const all = new Map();
    for (const o of app.state.rec.objects) { const n = app.squadOf(o); if (n && o.planTok) { const k = o.side + '|' + n; if (!all.has(k)) all.set(k, []); all.get(k).push(o.planTok); } }
    const meet = [...all].map(([k, tks]) => { const t = tks.length > 1 && paceOf(tks).spd ? timesOf(tks, squadPath(flat, tks))[cur()] : null; return t && [k.split('|')[1], t.t]; }).filter(Boolean).sort((a, b) => a[1] - b[1]);
    const sig = JSON.stringify([fl && fl.name, c && c.rows, c && c.total, pace, kt, cur(), meet]);
    if (sig === cardSig && !el.hidden) return;
    cardSig = sig; el.hidden = false;
    if (!fl) { el.innerHTML = '<h2>FLIGHT CARD</h2><p class="hint">Pick a squadron, or a unit, to see its card.</p>'; return; }
    el.innerHTML = '<h2>FLIGHT CARD · ' + esc(fl.name.toUpperCase()) + '</h2><div class="row"><label>SPEED <input id="pc-spd" type="number" min="0" step="10" value="' + (pace.spd ? Math.round(pace.spd * U) : '') + '"> ' + (kt ? 'KT' : 'KM/H') + '</label>' +
      '<label>AT WP <select id="pc-wp">' + c.rows.map((r) => '<option value="' + r.i + '"' + (r.i === c.times.wp ? ' selected' : '') + '>' + (r.i + 1) + '</option>').join('') + '</select> AT <input id="pc-at" type="time" step="1" value="' + clock(pace.at || 0) + '"></label>' +
      '<button id="pc-print" title="The card on a page of its own, to print or keep on another screen">PRINT…</button></div>' +
      '<table><tr>' + HEADS.map((h) => '<th>' + h + '</th>').join('') + '</tr>' + c.rows.map((r) => '<tr' + (r.i === cur() ? ' class="on"' : '') + '>' + cells(r).map((v) => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table>' +
      '<p class="hint">' + c.total + ' IN ALL' + (c.times.set ? ' · NO TIME COUNTED FOR WAITING AT A WAYPOINT' : ' · SET A SPEED FOR THE TIMES') + '</p>' +
      (meet.length > 1 ? '<p class="hint">AT STEP ' + (cur() + 1) + ': ' + meet.map(([n, t]) => esc(n) + ' ' + clock(t)).join(' · ') + '</p>' : '');
    const put = (ch) => {
      document.activeElement.blur();
      const p = Object.assign({}, pace, ch);
      for (const t of fl.tks) t.pace = Object.assign({}, p);
      save(); cardSig = ''; card();
    };
    $('pc-spd').onchange = () => put({ spd: Math.max(0, +$('pc-spd').value || 0) / U });
    $('pc-wp').onchange = () => { const i = +$('pc-wp').value; put({ wp: plan.steps[i].id }); };
    $('pc-at').onblur = () => { if ($('pc-at').value === clock(pace.at || 0).replace(/:00$/, '') || $('pc-at').value === clock(pace.at || 0)) return; const v = $('pc-at').value.split(':').map(Number); put({ at: (v[0] || 0) * 3600 + (v[1] || 0) * 60 + (v[2] || 0), wp: plan.steps[c.times.wp].id }); };
    $('pc-print').onclick = () => printCard(fl, c, pace.spd ? Math.round(pace.spd * U) + (kt ? ' KT' : ' KM/H') : '');
  }
  function printCard(fl, c, spd) {
    const w = window.open('', '_blank');
    if (!w) { app.say('THE BROWSER BLOCKED THE CARD\'S PAGE: ALLOW POP-UPS HERE'); return; }
    w.document.write('<!DOCTYPE html><meta charset="utf-8"><title>' + esc(fl.name) + ' flight card</title><style>body{font:14px system-ui,sans-serif;margin:24px;color:#111;background:#fff}h1{font-size:22px;margin:0}p{margin:4px 0 12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #888;padding:6px 8px;text-align:left}th{background:#eee;font-size:12px}button{margin-top:14px;padding:6px 14px}@media print{button{display:none}}</style>' +
      '<h1>' + esc(fl.name.toUpperCase()) + '</h1><p>' + esc(plan.title) + ' · ' + fl.tks.length + ' × ' + esc([...new Set(fl.tks.map((t) => typeOf(t.type).name))].join(', ')) + (spd ? ' · ' + spd : '') + ' · ' + c.total + '</p>' +
      '<table><tr>' + HEADS.map((h) => '<th>' + h + '</th>').join('') + '</tr>' + c.rows.map((r) => '<tr>' + cells(r).map((v) => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table><button onclick="print()">Print</button>');
    w.document.close();
  }
  // ---------- a page for each squadron, to print ----------
  // Made only from what's in the plan: the squadron's way on a plain map, its waypoints
  // under their phases, and who else is flying. For the side the plan is for (every side's,
  // for ALL SIDES), without what's kept from it, as presented
  function squadPages() {
    const by = new Map(), done = new Set();
    if (!plan || !app.state.rec) return [];
    for (const o of app.state.rec.objects) {
      const tk = o.planTok, n = tk && app.squadOf(o);
      if (!n || ktOf(tk.type) || done.has(tk) || hidden_(tk) || !plan.tokens.includes(tk) || (FACTION[plan.side] && tk.side !== FACTION[plan.side])) continue;
      done.add(tk);
      const k = tk.side + '|' + n;
      if (!by.has(k)) by.set(k, { name: n, side: tk.side, tks: [] });
      by.get(k).tks.push(tk);
    }
    return [...by.values()].filter((q) => q.tks.length > 1).sort((a, b) => a.side.localeCompare(b.side) || a.name.localeCompare(b.name));
  }
  const typesOf = (tks) => { const n = new Map(); for (const t of tks) { const k = typeOf(t.type).name; n.set(k, (n.get(k) || 0) + 1); } return [...n].map(([k, c]) => c + ' × ' + k).join(', '); };
  const PW = 720, PH = 470;   // the map on the page
  // A side's pages in a shade of its own look, dark enough to read on white paper:
  // Boscali's grey-green, PALA's orange. [the ink, a tint of it to go behind text]
  const PAPER = { Violet: ['#2c5e4c', '#e8f0ec'], Orange: ['#a84f08', '#fbefe0'] };
  // The ground all the pages share: everything in the plan, and a margin round it
  function pageMap(lines) {
    const at = [];
    for (const t of plan.tokens) if (!hidden_(t)) plan.steps.forEach((s, i) => { const q = i <= untilIdx(t) && poseAt(t, i); if (!q) return; const r = ktOf(t.type) ? Blasts.size(ktOf(t.type)).reach / DEG : 0; at.push([q.lon - r, q.lat - r], [q.lon + r, q.lat + r]); });
    for (const L of lines) for (const p of L.pts) at.push(p);
    let [w, e, s, n] = [0, 0, 1, 1].map((k, i) => at.reduce((a, p) => (i % 2 ? Math.max(a, p[k]) : Math.min(a, p[k])), i % 2 ? -Infinity : Infinity));
    const cx = (w + e) / 2, cy = (s + n) / 2, deg = Math.max((e - w) * 1.16 / PW, (n - s) * 1.16 / PH, 20000 / DEG / PW);   // (degrees to a pixel; 20 km across at least)
    const X = (lon) => (lon - cx) / deg + PW / 2, Y = (lat) => PH / 2 - (lat - cy) / deg;
    const c = document.createElement('canvas'); c.width = PW; c.height = PH;
    const g = c.getContext('2d'), im = g.createImageData(PW, PH), H = new Float32Array(PW * PH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) H[y * PW + x] = app.groundAt(cx + (x - PW / 2) * deg, cy + (PH / 2 - y) * deg) || 0;
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const i = y * PW + x, h = H[i], r = x < PW - 1 ? H[i + 1] : h, d = y < PH - 1 ? H[i + PW] : h;
      const shore = (h > 0) !== (r > 0) || (h > 0) !== (d > 0), hill = Math.max(-1, Math.min(1, (h - d + h - r) / (deg * DEG) * 1.5));
      const v = shore ? 90 : h > 0 ? 246 - Math.round(16 * Math.max(0, -hill)) - Math.min(26, Math.round(h / 60)) : 222;
      im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = h > 0 || shore ? v : v + 8; im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return { X, Y, deg, west: cx - PW / 2 * deg, north: cy + PH / 2 * deg, src: c.toDataURL('image/png') };
  }
  function pageSvg(m, q, all, lines) {
    const { X, Y } = m, f = (v) => v.toFixed(1), xy = (p) => f(X(p[0])) + ',' + f(Y(p[1]));
    const text = (x, y, s, o = '') => '<text x="' + f(x) + '" y="' + f(y) + '" ' + o + '>' + esc(s) + '</text>';
    let s = '<svg viewBox="0 0 ' + PW + ' ' + PH + '" role="img" aria-label="' + esc(q.name) + ' on the map"><defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#777"/></marker></defs><image href="' + m.src + '" width="' + PW + '" height="' + PH + '"/><rect class="tint" width="' + PW + '" height="' + PH + '"/>';
    // names go on last, the squadron's own first; one that would land on another is left out
    let marks = '';   // (the units' and waypoints' marks go over the names)
    const names = [], put = (rank, x, y, str, cls, at = 0) => names.push({ rank, x, y, str, cls, at, w: str.length * (cls === 'wl' ? 7.5 : 5) });   // (at: -1 it ends at x, 0 its middle's there, 1 it starts there)
    // the game's grid, every 10 km, its squares named along the top and left
    for (const w of app.works()) { let d = ''; for (let i = 1; i < w.length; i += 2) d += (d ? 'L' : 'M') + xy([w[i] / DEG, w[i + 1] / DEG]); s += '<path class="wk" d="' + d + 'Z"/>'; }
    const K = 10000 / DEG;
    for (let a = Math.ceil(m.west / K); X(a * K) < PW; a++) { const x = X(a * K); s += '<path class="g" d="M' + f(x) + ' 0V' + PH + '"/>' + text(x + X(K / 2) - X(0), 11, app.gridRef([(a + 0.5) * K, 0]).replace(/^\D+/, '').slice(0, -1), 'class="gl"'); }
    for (let a = Math.floor(m.north / K); Y(a * K) < PH; a--) { const y = Y(a * K); s += '<path class="g" d="M0 ' + f(y) + 'H' + PW + '"/>' + text(9, y + Y(0) - Y(K / 2) + 4, app.gridRef([0, (a - 0.5) * K]).slice(0, 1), 'class="gl"'); }
    for (const b of app.bases()) { const x = X(b.x / DEG), y = Y(b.z / DEG); if (x > 0 && x < PW && y > 0 && y < PH) s += '<path class="b" d="M' + f(x - 3) + ' ' + f(y) + 'h6m-3 -3v6"/>'; put(3, x, y + 13, b.name, 'bl'); }
    for (const L of lines) {
      if (L.kind === 'zone' && L.shape === 'circle') s += '<circle class="d" cx="' + f(X(L.pts[0][0])) + '" cy="' + f(Y(L.pts[0][1])) + '" r="' + f(Math.hypot(X(L.pts[1][0]) - X(L.pts[0][0]), Y(L.pts[1][1]) - Y(L.pts[0][1]))) + '"/>';
      else if (L.kind === 'zone') s += '<polygon class="d" points="' + L.pts.map(xy).join(' ') + '"/>';
      else s += '<polyline class="d ' + (L.kind === 'axis' ? 'a" marker-end="url(#ah)' : '') + '" points="' + L.pts.map(xy).join(' ') + '"/>';
      if (L.name) { const n = L.shape === 'circle' ? 1 : L.pts.length; put(2, L.pts.slice(0, n).reduce((a, p) => a + X(p[0]), 0) / n, L.shape === 'circle' ? Y(L.pts[0][1]) : Math.min(...L.pts.map((p) => Y(p[1]))) - 4, L.name, 'dl'); }
    }
    // the other side where it starts, or first shows: a diamond
    for (const t of plan.tokens) if (!hidden_(t) && ktOf(t.type)) {   // a strike: a ring round all it reaches
      const x = X(t.lon), y = Y(t.lat), r = Blasts.size(ktOf(t.type)).reach / DEG / m.deg;
      s += '<circle class="d" cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r) + '"/>'; put(1, x, y + r + 11, ktOf(t.type) + ' KT, STEP ' + (fromIdx(t) + 1), 'dl');
    }
    for (const t of plan.tokens) if (!hidden_(t) && !ktOf(t.type) && t.side !== q.side) { const p = poseAt(t, fromIdx(t)); if (p) { const x = X(p.lon), y = Y(p.lat); marks += '<path class="e" d="M' + f(x) + ' ' + f(y - 4.5) + 'l4.5 4.5l-4.5 4.5l-4.5 -4.5z"/>'; } }
    const way = (sq, cls) => { const w = squadPath(flat, sq.tks); return [w, w.legs.filter(Boolean).map((pts) => '<polyline class="' + cls + '" points="' + pts.map(xy).join(' ') + '"/>').join('')]; };
    for (const o of all) if (o !== q && o.side === q.side) { const [w, p] = way(o, 'o'), a = w.points[0]; s += p; if (a) put(1, X(a.at[0]) + 5, Y(a.at[1]) - 4, o.name, 'ol', 1); }
    const [w, p] = way(q, 'r');
    s += p; marks += w.points.map((o) => { const x = X(o.at[0]), y = Y(o.at[1]); return '<circle class="w" cx="' + f(x) + '" cy="' + f(y) + '" r="4.5"/>'; }).join('');
    for (const o of w.points) { const x = X(o.at[0]), left = x > PW - 60; put(0, x + (left ? -8 : 8), Y(o.at[1]) - 6, stepNumbers(o.steps), 'wl', left ? -1 : 1); }
    const taken = [];
    for (const n of names.sort((a, b) => a.rank - b.rank)) {
      const x0 = n.x + (n.at === 1 ? 0 : n.at ? -n.w : -n.w / 2);
      if (n.rank && taken.some((r) => x0 < r[1] && r[0] < x0 + n.w && Math.abs(r[2] - n.y) < 10)) continue;
      taken.push([x0, x0 + n.w, n.y]);
      s += text(n.x, n.y, n.str, 'class="' + n.cls + '" text-anchor="' + (n.at === 1 ? 'start' : n.at ? 'end' : 'middle') + '"');
    }
    return s + marks + '</svg>';
  }
  function printSquads() {
    const all = squadPages();
    if (!all.length) { app.say('NO SQUADRONS TO PRINT: GIVE UNITS CALLSIGNS LIKE VIPER 1, VIPER 2'); return; }
    const w = window.open('', '_blank');
    if (!w) { app.say('THE BROWSER BLOCKED THE PAGES: ALLOW POP-UPS HERE'); return; }
    const lines = Tools.lines().filter((L) => !hidden_(L) && Array.isArray(L.pts) && L.pts.length > 1), m = pageMap(lines), kt = app.state.imperial;
    const page = (q) => {
      const c = cardRows(q), pace = paceOf(q.tks), H = HEADS.map((h, i) => i).filter((i) => (i !== 5 || c.times.set) && (i !== 4 || c.rows.some((r) => r.agl)));   // (no times without a speed, no heights on the ground)
      let last = null;
      const rows = c.rows.map((r) => {
        const ph = phaseAt(r.i), head = ph && ph.at !== last ? '<tr class="ph"><td colspan="' + H.length + '">PHASE ' + ph.n + ' · ' + esc(ph.name.toUpperCase()) + '</td></tr>' : '';
        if (ph) last = ph.at;
        const v = cells(r); return head + '<tr>' + H.map((i) => '<td>' + esc(v[i]) + '</td>').join('') + '</tr>';
      }).join('');
      const own = new Set(all.flatMap((o) => o.tks)), rest = plan.tokens.filter((t) => t.side === q.side && !ktOf(t.type) && !hidden_(t) && !own.has(t));
      const nukes = plan.tokens.filter((t) => ktOf(t.type) && !hidden_(t)).sort((a, b) => fromIdx(a) - fromIdx(b)).map((t) => ktOf(t.type) + ' KT at step ' + (fromIdx(t) + 1) + (app.gridRef([t.lon, t.lat]) ? ', ' + app.gridRef([t.lon, t.lat]) : '') + ', reaching ' + app.reachText(Blasts.size(ktOf(t.type)).reach));
      const others = all.filter((o) => o !== q && o.side === q.side).map((o) => '<b>' + esc(o.name) + '</b> ' + esc(typesOf(o.tks))).concat(rest.length ? [esc(rest.map((t) => (t.label ? t.label + ' (' + typeOf(t.type).name + ')' : typeOf(t.type).name)).join(', '))] : []);
      const ink = PAPER[q.side], k = ink && Emblems.ofSide(q.side.toLowerCase());
      return '<section' + (ink ? ' style="--c:' + ink[0] + ';--t:' + ink[1] + '"' : '') + '><header>' + (k ? Emblems.html(k) : '') + '<h1>' + esc(q.name) + '</h1>' + (k ? '<b>' + esc(Emblems.short(k)) + '</b>' : '') + '</header><p>' + esc(plan.title) + ' · ' + esc(typesOf(q.tks)) + (pace.spd ? ' · ' + Math.round(pace.spd * (kt ? 1.94384 : 3.6)) + (kt ? ' KT' : ' KM/H') : '') + ' · ' + c.total + ' in all</p>' + pageSvg(m, q, all, lines) +
        '<table><tr>' + H.map((i) => '<th>' + HEADS[i] + '</th>').join('') + '</tr>' + rows + '</table>' + (others.length ? '<p class="with">With you: ' + others.join(' · ') + '</p>' : '') + (nukes.length ? '<p class="with"><b>Nuclear strike' + (nukes.length > 1 ? 's' : '') + '</b>: ' + esc(nukes.join(' · ')) + '</p>' : '') + (plan.tokens.some((t) => t.side !== q.side && !ktOf(t.type) && !hidden_(t)) ? '<p class="with"><span style="color:#c33">◆</span> Enemy and unknown units, where they start</p>' : '') + '</section>';
    };
    w.document.write('<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>' + esc(plan.title) + ' squadrons</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:13px system-ui,sans-serif;margin:24px auto;max-width:720px;color:#111;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}section{--c:#111;--t:#eee;break-after:page;margin-bottom:48px}section:last-of-type{break-after:auto}header{display:flex;align-items:center;gap:10px;color:var(--c);border-bottom:3px solid var(--c);padding-bottom:6px;margin-bottom:6px}header b{margin-left:auto;letter-spacing:.12em}.emb{width:30px;height:30px;fill:currentColor}h1{font-size:24px;margin:0}p{margin:4px 0 10px}section>svg{display:block;width:100%;border:1px solid var(--c)}.tint{fill:var(--c);opacity:.07}' +
      'text{font:600 10px system-ui,sans-serif;fill:#111;stroke:#fff;stroke-width:3px;paint-order:stroke}.g{stroke:#999;stroke-width:.4;fill:none}.gl{font-size:9px;fill:#666;text-anchor:middle}.wk{fill:#f6f6f6;stroke:#5a5a5a;stroke-width:.8}.b{stroke:#555;fill:none}.bl{font-size:8px;font-weight:400;fill:#555}.d{fill:none;stroke:#777;stroke-width:1.2;stroke-dasharray:5 3}.d.a{stroke-width:3;stroke-dasharray:none}.dl{font-size:9px;fill:#555}.e{fill:#c33;stroke:#fff;stroke-width:.8}.o{fill:none;stroke:#888;stroke-width:1.4}.ol{font-size:9px;fill:#666}.r{fill:none;stroke:var(--c);stroke-width:2.8;stroke-linejoin:round}.w{fill:#fff;stroke:var(--c);stroke-width:2}.wl{font-size:12px;font-weight:700;fill:var(--c)}' +
      'table{border-collapse:collapse;width:100%;margin-top:10px}th,td{border:1px solid #999;padding:4px 7px;text-align:left}th{background:var(--c);border-color:var(--c);color:#fff;font-size:11px}.ph td{font-weight:700;font-size:11px;color:var(--c);background:var(--t)}tr{break-inside:avoid}.with{margin-top:10px;color:#333}button{padding:7px 16px;margin-bottom:18px}@media print{body{margin:0}button{display:none}}</style><body><button onclick="print()">Print, or save as a PDF</button>' + all.map(page).join('') + '</body></html>');
    w.document.close();
  }
  // ---------- a plan over a recording ----------
  // One of your plans' routes and waypoints under the replay, to see what was flown
  // against what was planned: OVER REPLAY beside a plan in the list, kept per recording
  let over = null, overKey = '', overWays = [];
  function setOver(p) {
    const rec = app.state.rec; if (!rec) return;
    over = p; overKey = '';
    app.store.set('over.' + rec.key, p ? p.id : null);
    app.say(p ? 'OVER THE REPLAY: ' + p.title.toUpperCase() : 'THE PLAN IS OFF THE REPLAY');
  }
  async function overlay(id) {
    const rec = app.state.rec, p = await readSaved(id);
    if (!p || !rec || app.state.rec !== rec) return;
    const a = Game.maps()[p.map], b = Game.mapFor(rec.meta.Theater);
    if (!a || !b || a.key !== b.key) { app.say('THAT PLAN IS ON ANOTHER MAP'); return; }
    $('planpick').hidden = true;
    setOver(normalise(p));
  }
  async function recOpened(rec) {   // a recording opened: the plan it had over it
    over = null; overKey = '';
    const id = app.store.get('over.' + rec.key, null), p = id && await readSaved(id);
    if (p && app.state.rec === rec && !plan) { over = normalise(p); overKey = ''; }
  }
  function overPaths(env) {
    const key = [env.raised, env.E, app.groundAt(0, 0) !== null].join();
    if (key === overKey) return overWays;
    overKey = key; overWays = [];
    const was = plan;
    plan = over;   // (the paths are worked out from the open plan)
    try {
      const by = new Map();
      for (const tk of over.tokens) {
        const m = /^(.*?\D)[\s-]*\d+$/.exec(String(tk.label || '').trim()), k = m ? tk.side + '|' + m[1].replace(/[\s-]+$/, '').toUpperCase() : tk.side + '|' + (tk.label || typeOf(tk.type).name).toUpperCase() + '|' + tk.id;
        if (!by.has(k)) by.set(k, []);
        by.get(k).push(tk);
      }
      for (const [k, tks] of by) { const w = squadPath(env, tks); if (w.points.length > 1) overWays.push(Object.assign(w, { name: k.split('|')[1], side: tks[0].side.toLowerCase() })); }
    } finally { plan = was; }
    return overWays;
  }
  function drawOver(env) {
    if (!over) return;
    const { ctx, P } = env, bg = (env.look.ui && env.look.ui.bg) || '#000';
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.font = '600 11px ' + ((env.look.ui && env.look.ui.font) || 'monospace');
    for (const w of overPaths(env)) {
      const col = app.sideColour(w.side);
      for (const pts of w.legs) {
        if (!pts) continue;
        const path = () => { const to = Tools.pen(ctx); let on = false; ctx.beginPath(); for (const q of pts) { const p = P(q[0], q[1], q[2]); if (!p[2]) { on = false; continue; } if (on) to.line(p[0], p[1]); else to.move(p[0], p[1]); on = true; } };
        ctx.globalAlpha = 0.45; ctx.setLineDash([]); path(); ctx.strokeStyle = bg; ctx.lineWidth = 4; ctx.stroke();
        ctx.globalAlpha = 0.75; ctx.setLineDash([8, 6]); path(); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
      }
      ctx.setLineDash([]);
      w.points.forEach((pt, k) => {
        const p = P(pt.at[0], pt.at[1], pt.at[2]); if (!p[2]) return;
        ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.moveTo(p[0], p[1] - 5); ctx.lineTo(p[0] + 5, p[1]); ctx.lineTo(p[0], p[1] + 5); ctx.lineTo(p[0] - 5, p[1]); ctx.closePath();
        ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
        const s = (k ? '' : w.name + ' ') + 'WP ' + stepNumbers(pt.steps);
        ctx.lineWidth = 3; ctx.strokeStyle = bg; ctx.strokeText(s, p[0] - 9, p[1] - 8); ctx.fillStyle = col; ctx.fillText(s, p[0] - 9, p[1] - 8);
      });
    }
    ctx.restore();
  }
  // how far a spot is from the nearest route its side was planned to fly: { name, m }
  function offPlan(lon, lat, side) {
    let best = null;
    if (!plan && over) for (const w of overWays) if (w.side === side) for (const pts of w.legs) for (let k = 1; pts && k < pts.length; k++) {
      const a = pts[k - 1], dx = pts[k][0] - a[0], dy = pts[k][1] - a[1], l = dx * dx + dy * dy, f = l ? Math.max(0, Math.min(1, ((lon - a[0]) * dx + (lat - a[1]) * dy) / l)) : 0;
      const m = Math.hypot(a[0] + dx * f - lon, a[1] + dy * f - lat) * DEG;
      if (!best || m < best.m) best = { name: w.name, m };
    }
    return best;
  }
  // ---------- the plan as a video: presented by itself ----------
  // Each step held long enough to read, until the last; or (mine) until you step on, as when
  // presenting, for talking over it. Esc ends it
  async function playThrough(cut, mine) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    present(true, mine ? 'mine' : 'auto'); $('plkeys').hidden = true;
    while (presenting && Opening.on() && !cut()) await wait(50);
    while (presenting && heading >= 0 && !cut()) await wait(50);   // (the first phase's title)
    if (cut()) { present(false); return; }
    while (mine && presenting && !cut()) await wait(50);
    while (!mine) {
      const i = cur(), until = performance.now() + 2500 + 45 * ((plan.steps[i].title || '') + toRead(i)).length, toured = lookingRound();
      while (presenting && (lookingRound() || performance.now() < until) && !cut()) await wait(50);
      if (toured && presenting && !cut()) await wait(300);   // (a moment back where it was)
      if (!presenting || cut() || i >= plan.steps.length - 1) break;
      goStep(i + 1, true);
      while (presenting && heading >= 0 && !cut()) await wait(50);
    }
    if (!mine && presenting && !cut()) { finish(); const until = performance.now() + 6500; while (presenting && performance.now() < until && !cut()) await wait(50); }
    present(false);
  }
  let lastEnv = null;   // (how units are drawn: for a paste)
  function draw(env) {
    handle = null; handles = []; knob = null; lastEnv = env;
    if (plan && heading < 0 && !lookingRound() && !app.state.gliding && !app.held() && performance.now() - clearAt > 400) { clearAt = performance.now(); clearOf($('plcaption')); }   // (the map moved by hand, or a strike dragged)
    if (!plan || presenting || audience) return;
    drawTags(env);
    if (Tools.active() && Tools.tool() !== 'select') return;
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
      if (ktOf(tk.type)) return;   // (a strike has no heading)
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
    const path = () => { const to = Tools.pen(ctx); ctx.beginPath(); sp.forEach((q, k) => (k ? to.line(q[0], q[1]) : to.move(q[0], q[1]))); };
    path(); ctx.globalAlpha = 0.55; ctx.strokeStyle = bg; ctx.lineWidth = 4.5; ctx.stroke();
    ctx.setLineDash([7, 5]); path(); ctx.globalAlpha = 0.9; ctx.strokeStyle = hi; ctx.lineWidth = 1.8; ctx.stroke(); ctx.setLineDash([]);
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
    if (roaming) return unit ? 'pointer' : null;
    if (presenting) return 'default';
    if (unit && unit.planTok && (!Tools.active() || Tools.tool() === 'select')) return 'grab';
    return placing ? 'crosshair' : null;
  }
  // ---------- presenting: the plan as a briefing (F11, the browser's own, for full screen) ----------
  // Only the map, the title, the caption and where the briefing has got to; the keys
  // (or a presentation clicker's) step it, Esc ends it
  let presenting = false, endTimer = 0, pressed = null;
  let filming = null;   // presented for a video: 'auto' (it steps itself) or 'mine'
  // Lightning, for a storm on a flat look (sky.js): when there was last cause for it, in ms. Not
  // twice in two seconds, however fast you step on
  let struck = -1e9;
  function strike(after) { const at = performance.now() + after; if (at - struck > 2000) struck = at; }
  function present(on, film) {
    if (on === presenting || !plan || (window.EMBED && !on)) return;   // (one in somebody else's page is always presented)
    if (!on && filming) { filming = null; app.stopFilm(); }   // (before anything the briefing keeps back shows again)
    presenting = on; filming = on && film || null; near = null;
    document.body.classList.toggle('presenting', on);
    if (!on && roaming) unroam();
    // the map's own keys (arrows pan, + and - zoom) wait: the arrows step the briefing
    if (on) app.map.keyboard.disable(); else app.map.keyboard.enable();
    if (on) {
      cancelAnimationFrame(glide); heading = -1; placing = false; Tools.stop();
      if (!filming || !(app.state.group.length || app.state.follow)) app.select(null);   // (a video keeps the squadron picked for it, and follows it if it was followed)
      if (anyHidden()) rebuild();   // (without what this side isn't to see)
      app.map.doubleClickZoom.disable();   // (a click steps on)
      openUp();
    } else {
      if (leading || (Opening.titled() && stepAt(app.state.t) !== heading)) heading = -1;   // (left while a title was up)
      leading = false; Opening.untitle(); document.body.classList.remove('titled', 'ended');
      Opening.stop(); app.map.doubleClickZoom.enable();
      $('plkeys').hidden = true; clearTimeout(endTimer);
      if (back) goBack(500); else stopCam();
      if (plan.tokens.length && plan.steps.length > 1 && plan.tokens.some((t) => t.keys && Object.keys(t.keys).length)) app.store.set('planShown', true);   // (the guide goes on to sharing it)
      if (anyHidden()) rebuild();
      sync(true);
    }
    counter(); mark(); notes();
    if (!on && $('plnav')) $('plnav').classList.remove('up');
  }
  // The first step, brought up in the look's own way (opening.js), and then how to drive it, for a few seconds
  function openUp() {
    const begin = () => {
      if (!presenting || filming === 'auto' || window.EMBED) return;   // (that has buttons)
      const h = $('plkeys'); h.textContent = filming ? 'CLICK, SPACE OR → NEXT · ← BACK · ESC SAVES THE VIDEO' : 'CLICK FOR THE NEXT STEP · MOVE THE MOUSE FOR THE BUTTONS · ESC ENDS'; h.hidden = false; h.classList.remove('gone'); clearTimeout(endTimer); endTimer = setTimeout(() => h.classList.add('gone'), 4000);
    };
    // the first of the phases has its title too, once the map's up; then its step's caption
    const done = () => {
      const ph = presenting && plan.steps[0].phase && cur() === 0 && heading < 0 && phaseAt(0), of = plan.steps.filter((st) => st.phase).length;
      if (!ph || of < 2) { if (presenting) strike(0); begin(); return; }
      heading = 0; leading = true; hurry = Opening.hurry; land = () => goStep(0, false);
      document.body.classList.add('titled'); strike(450);
      Opening.title({ n: ph.n, of, name: ph.name }, () => { if (!plan || !presenting || !leading) return; captioned = ''; goStep(0, false, true); begin(); });
    };
    Opening.start({ title: plan.title, steps: plan.steps.length, film: !!filming, done });
    goStep(0, false); app.snapFollow();   // (the opening starts from where the camera is)
  }
  // STEP 2 / 5, with a pip for each step, a phase's together and the one it's in lit
  function counter() {
    const el = $('plcount');
    if (!el) return;
    el.hidden = !presenting;
    const over = Opening.ended();
    if ($('pn-on')) { $('pn-on').disabled = roaming || (over && !!filming); $('pn-on').textContent = over || roaming ? 'FREE LOOK' : 'NEXT ▶'; }
    if (!presenting) return;
    if (roaming) { el.innerHTML = '<span>FREE LOOK</span>'; return; }
    const i = cur(), n = plan.steps.length, runs = [];   // (each phase's steps, together)
    plan.steps.forEach((st, j) => { if (st.phase || !j) runs.push([]); runs[runs.length - 1].push(j); });
    el.classList.toggle('many', n > 24);
    el.innerHTML = '<span>' + (i + 1 === n ? 'LAST · ' : '') + 'STEP ' + (i + 1) + ' / ' + n + '</span><i>' +
      runs.map((r) => '<u' + (r.includes(i) ? ' class="on"' : '') + '>' + r.map((j) => '<b class="' + (j < i ? 'done' : j === i ? 'now' : '') + '"></b>').join('') + '</u>').join('') + '</i>';
  }
  function key(e) {
    if (!plan) return false;
    if (e.key === 'Escape' && !$('planpick').hidden) { $('planpick').hidden = true; e.preventDefault(); return true; }   // the list of plans, shut
    const held = e.ctrlKey || e.metaKey || e.altKey;   // (Alt+←, Ctrl+Home and the like are the browser's)
    if (presenting) {
      if (held) return true;
      const k = e.key;
      if (Opening.on() && k !== 'Escape') { if (!/^(F\d+|Shift|Control|Alt|AltGraph|Meta|CapsLock)$/.test(k)) { Opening.stop(); e.preventDefault(); } return true; }   // (on to the first step)
      if (k === 'Escape') { if (!roaming || !letGo()) present(false); }
      else if (k === ' ' || k === '.' || k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === 'Enter') { if (e.shiftKey && aim() < plan.steps.length - 1) goStep(aim() + 1, false); else if (!e.repeat) onward(); }   // (held down a moment too long, it's still one press)
      else if (k === ',' || k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') backward();
      else if (k === 'Home') goStep(0, false);
      else if (k === 'o' || k === 'O') openUp();
      else if (k === 'End') goStep(plan.steps.length - 1, false);
      else return true;   // nothing else while presenting: the tools' and the app's keys wait
      if (window.EMBED) { Embed.stop(); Embed.moved(); }
      e.preventDefault();
      return true;
    }
    if (e.key === 'Escape' && placing) { placing = false; mark(); return true; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && pickedAll().length) { del(); e.preventDefault(); return true; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key)) { undo(/y/i.test(e.key) || e.shiftKey); e.preventDefault(); return true; }
    // Ctrl+C / Ctrl+V: the picked unit or group, copied, and put down at the pointer
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'c' || e.key === 'C') && !String(getSelection() || '') && copy()) { e.preventDefault(); return true; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'v' || e.key === 'V') && clip) { paste(); e.preventDefault(); return true; }
    if (held) return false;
    // the steps: on, with the units moving to it, or back
    if (e.key === '.' || e.key === ' ' || e.key === 'ArrowRight') { goStep(aim() + 1, !e.shiftKey); e.preventDefault(); return true; }
    if (e.key === ',' || e.key === 'ArrowLeft') { goStep(aim() - 1, false); e.preventDefault(); return true; }
    return false;
  }

  // ---------- the picker: missions, blank maps, your plans ----------
  // PLAN (J): the list of plans, to start one or to change to another (from inside a
  // plan too: EXIT in the panel is what leaves)
  let waiting = false;   // PLAN was pressed before the game's files were read
  function gameReady() {   // they have been, or can't be found: true if the list took over
    if (linked && Game.ready()) { openLinked(); return true; }
    if (!waiting || $('planpick').hidden) { waiting = false; return false; }
    waiting = false; $('planpick').hidden = true; open(); return true;   // (shut first: open() on an open list shuts it)
  }
  // A plan in the page's own address (links.js): opened, once there are maps to draw it on.
  // True if there was one, whether or not it could be read
  let linked = null;
  async function fromLink() {
    if (!PlanLink.has(location.hash)) return false;
    try { linked = await PlanLink.read(location.hash); }
    catch (e) { console.warn('Plan link:', e); noLink('It may have been cut short on its way to you: long links sometimes are. Ask for it again, or for the plan as a file.'); return true; }
    if (Game.ready()) await openLinked(); else { $('planpick').hidden = true; $('picker').hidden = true; open(); }
    return true;
  }
  async function openLinked() {
    const p = linked; linked = null; waiting = false;
    if (!Game.maps()[p.map]) { noLink(Game.small() ? 'It\'s on a map that isn\'t built in. Choose your game folder (press O), then open the link again.' : 'It\'s on a map your copy of the game doesn\'t have.'); return; }
    await readDisk();
    $('picker').hidden = true;
    // the one you have already, if it's the same: a link leaves out ids, so the two are compared as links
    if (plan && plan.id === p.id) save(true);
    const mine = plan && plan.id === p.id ? plan : p.id && await readSaved(p.id);
    const whole = (q) => Object.assign({}, q, { lines: Array.isArray(q.lines) ? q.lines : app.store.get(linesKey(q), []) });
    if (mine && await PlanLink.pack(whole(mine)).catch(() => 0) === await PlanLink.pack(p)) {
      history.replaceState(null, '', location.pathname); $('planpick').hidden = true;
      if (mine !== plan) await openSaved(p.id);
      return;
    }
    await importPlan(p, p.title, false, true);
  }
  // For a briefing in somebody else's page (embed.js): the plan opened, and where the camera
  // is then, for a step with no view of its own to come back to
  let opened = null;
  async function show(p, fill) { await importPlan(p, p.title, true); fill(); opened = viewNow(); }
  function lookBack() { if (roaming) { letGo(); overview(700); return; } back = null; app.select(null); app.state.follow = false; camTo(viewFor(cur(), false) || opened, 700, true); }
  function noLink(why) {
    const el = $('planpick'); app.onlyOpen('planpick'); history.replaceState(null, '', location.pathname);
    el.querySelector('.inner').innerHTML = '<h2>THAT PLAN LINK DIDN\'T OPEN</h2><p class="hint">' + esc(why) + '</p><div class="row"><button class="btn" id="pp-close">CLOSE</button></div>';
    el.hidden = false; el.onclick = null;
    $('pp-close').onclick = () => { el.hidden = true; if (!app.state.rec && !app.loading()) app.showPicker(); };
  }
  // a mission that was only looked at, at the step it was on
  function reopen(l, p, how) { if (l && l.step > 0) stepOf[p.id] = l.step; return openPlan(p, how); }
  // The plan that was open when the page was last closed, at its step: false if there wasn't one
  async function resume() {
    const l = app.store.get('lastPlan', null);
    if (!l || !l.id || !Game.ready()) return false;
    await readDisk();
    if (disk && !disk.files[l.id] && hadFile().has(l.id)) { app.store.set('lastPlan', null); open(); return true; }   // (its file's gone: the list, where it can be put back)
    if (l.step > 0) stepOf[l.id] = l.step;
    await openSaved(l.id);
    if (!plan && l.mission) { const m = Game.missions()[l.mission.toLowerCase()]; if (m) await reopen(l, fromMission(m), { mission: l.mission }); }
    if (!plan && l.custom) await openCustom(l.custom[0], l.custom[1], l);
    if (plan) return true;
    app.store.set('lastPlan', null); open(); return true;   // (gone since: the list, to choose another)
  }
  function open() {
    app.onlyOpen('planpick');
    if (plan && !$('planpick').hidden) { $('planpick').hidden = true; return; }   // pressed again: shut the list
    const el = $('planpick');
    if (!Game.ready()) {
      waiting = true; el.hidden = false; el.onclick = null;
      el.querySelector('.inner').innerHTML = '<h2>' + (linked ? esc(linked.title.toUpperCase()) : 'PLAN') + '</h2>' + (app.loading() ? '<p class="hint">Reading the game\'s maps and missions. This opens by itself when they\'re in: a few seconds, longer the first time.</p><div class="row">' :
        '<p class="hint">' + (linked ? 'This plan opens as soon as there\'s a map to draw it on. ' : '') + 'Plans are drawn on the maps from your own copy of the game. Choose your Nuclear Option folder (in Steam: right-click it, Manage, Browse local files). Your browser will ask to "upload" it, which here just means letting this page read it.</p><div class="row"><label class="btn" for="game-dir">CHOOSE GAME FOLDER…</label>') +
        '<button class="btn" id="pp-close">CLOSE</button></div>';
      $('pp-close').onclick = () => { el.hidden = true; waiting = false; if (linked) { linked = null; history.replaceState(null, '', location.pathname); } if (!app.state.rec && !app.loading()) app.showPicker(); };
      return;
    }
    if (Game.small()) waiting = true;   // (drawn again, with the game's missions, if its folder's chosen)
    const maps = Object.fromEntries(Object.entries(Game.maps()).filter(([, m]) => !/encyclopedia/i.test(m.name || '')));   // (not the game's unit viewer)
    const missions = Object.values(Game.missions()).filter((m) => !m.custom);
    const mapName = (k) => (maps[k] && maps[k].name) || k;
    const byMap = new Map();
    for (const m of missions) { const k = mapKey(m.map); if (!byMap.has(k)) byMap.set(k, []); byMap.get(k).push(m); }
    const saved = index();   // (the browser's list at once; the folder's when the server answers)
    el.querySelector('.inner').innerHTML =
      '<h2>PLAN</h2><div class="row"><label class="btn" title="A plan file, or a mission file from the game\'s mission editor">OPEN A PLAN OR MISSION FILE…<input id="pp-file" type="file" accept=".json" hidden></label><span class="gap"></span><button class="btn" id="pp-close">CLOSE</button></div>' +
      '<input id="pp-find" type="search" placeholder="FIND A PLAN OR MISSION, BY NAME OR DATE" title="Words in any order. Down goes to the list, Enter opens" aria-label="Find a plan or mission"><p class="hint" id="pp-zero" hidden>NOTHING MATCHES THAT</p>' +
      '<h2 class="sub">START A NEW ONE</h2><p class="hint">From a blank map, or from a mission with its units and objectives in place.</p><div class="row">' + Object.keys(maps).map((k) => '<button class="btn" data-blank="' + esc(k) + '">' + esc(mapName(k)).toUpperCase() + '</button>').join('') + '</div>' +
      '<details id="pp-missions"' + (app.store.get('planMissions', !saved.length) ? ' open' : '') + '><summary>FROM A MISSION: THE GAME\'S, THE WORKSHOP\'S AND YOUR OWN</summary>' +
      '<h2 class="sub" id="pp-game">A MISSION FROM THE GAME</h2>' + (Game.small() ? '<p class="hint">To start from one of the game\'s own missions, choose your Nuclear Option folder (in Steam: right-click it, Manage, Browse local files). Your browser will ask to "upload" it, which here just means letting this page read it.</p><div class="row"><label class="btn" for="game-dir">CHOOSE GAME FOLDER…</label></div>' : '') + [...byMap].map(([k, list]) => missionGroup(esc, mapName(k), list)).join('') +
      '<div id="pp-customs"><h2 class="sub">CUSTOM MISSIONS</h2><div class="mgroup" id="pp-custom"><b>LOOKING…</b></div><div class="row" id="pp-folders"></div></div></details>' +
      '<div id="pp-yours">' + yours(saved, null, mapName, []) + '</div>' +
      '<div class="row" id="pp-end"><span class="gap"></span><a class="hub" href="https://github.com/blankvoid/nuclear-option-after-action" target="_blank" rel="noopener" title="What After Action does, how to get your own copy, and its code">AFTER ACTION ON GITHUB ↗</a></div>';
    el.hidden = false; missionsOpen = null;
    const inner = el.querySelector('.inner'), down = lookedFor.down;   // (as it was left: what was looked for, and how far down)
    $('pp-find').value = lookedFor.q; findIn(); inner.scrollTop = down;
    $('pp-find').oninput = () => { lookedFor.q = $('pp-find').value; findIn(); };
    inner.onscroll = () => { if (inner.offsetParent && $('pp-yours')) lookedFor.down = inner.scrollTop; };
    $('pp-find').onkeydown = (e) => { if (e.key === 'Escape') el.hidden = true; };
    const ms = $('pp-missions'); if (ms) ms.onclick = (e) => { if (e.target.tagName === 'SUMMARY' && e.target.parentNode === ms && !$('pp-find').value.trim()) app.store.set('planMissions', !ms.open); };
    if (window.matchMedia && matchMedia('(pointer: fine)').matches) { $('pp-find').focus({ preventScroll: true }); $('pp-find').select(); }   // (not on a phone, whose keyboard would cover the list)
    el.onclick = async (e) => {
      const b = e.target.closest('[data-back],[data-del],[data-dup],[data-over],[data-plan],[data-demo],[data-blank],[data-mission],[data-custom],[data-folder],[data-mpick],[data-mallow],[data-mforget]');
      if (!b) return;
      if (b.dataset.back) { putBack(b.dataset.back === '*' ? lost().map((x) => x.id) : [b.dataset.back]).then(relist); return; }
      if (b.dataset.del) {
        e.stopPropagation();
        // the list stays open, the row gone, so several can go one after another. A plan with
        // a file goes to plans/deleted/ (it can come back), so it isn't asked about; one kept
        // only in this browser is
        const id = b.dataset.del, li = b.closest('li'), t = li.querySelector('span').textContent.replace(/ · OPEN$/, '');
        const f = disk && disk.files[id];
        if (!f && !await Ask.yes('Delete ' + t + '?\n\nIt\'s kept only in this browser: deleted, it\'s gone.', 'DELETE')) return;
        if (plan && plan.id === id) leave();   // (the one open: nothing's open after)
        remove(id);
        if (disk) disk.list = disk.list.filter((x) => x.id !== id);
        const ul = li.parentNode; li.remove();
        if (ul && !ul.children.length) { const h = ul.previousElementSibling; if (h && h.classList.contains('hint')) h.remove(); const h2 = ul.previousElementSibling; if (h2 && h2.tagName === 'H2') h2.remove(); ul.remove(); }
        el.hidden = false;
        app.say(f ? t.toUpperCase() + ' DELETED · ITS FILE IS IN plans/deleted/' : t.toUpperCase() + ' DELETED');
        return;
      }
      if (b.dataset.over) { overlay(b.dataset.over); return; }
      if (b.dataset.dup) { duplicate(b.dataset.dup); return; }
      if (b.dataset.plan) {
        if (plan && plan.id === b.dataset.plan) { el.hidden = true; return; }   // the one that's open
        openSaved(b.dataset.plan); return;
      }
      if (b.dataset.demo) { openDemo(b.dataset.demo); return; }
      if (b.dataset.blank) { next.agl = 1500; openPlan(blank(b.dataset.blank)); return; }
      if (b.dataset.mission) { const m = Game.missions()[b.dataset.mission.toLowerCase()]; if (m) openPlan(fromMission(m), { mission: m.name }); }
      if ('mpick' in b.dataset) { pickFolder(); return; }
      if (b.dataset.mallow) { Missions.allow(b.dataset.mallow).catch(() => false).then((ok) => { if (ok) customList(); else app.say('THE BROWSER SAID NO: CLICK TO BE ASKED AGAIN'); }); return; }
      if (b.dataset.mforget) { Missions.forget(b.dataset.mforget).then(customList); return; }
      if (b.dataset.folder) { showFolder(b.dataset.folder); return; }
      if (b.dataset.custom) openCustom(b.dataset.custom, b.dataset.name);
    };
    customList();
    const relist = async () => {   // the plans/ folder: your plans as files, and the demos
      if (await readDisk()) { await moveToDisk(); await readDisk(); }
      const demos = await demosHere();
      const box = $('pp-yours');
      if (box && box.isConnected) box.innerHTML = yours(index(), disk, mapName, demos);
      findIn(); if (el.contains(box) && down) inner.scrollTop = down;
    };
    relist();
    $('pp-close').onclick = () => { el.hidden = true; };
    $('pp-file').onchange = (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; };
  }

  // A map's missions: the co-op versions of one beside it, the tutorials and free flight folded away
  function missionGroup(esc, title, list) {
    const names = list.map((m) => m.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const but = (n, t) => '<button data-mission="' + esc(n) + '"' + (t ? ' class="co" title="' + esc(n) + '"' : '') + '>' + esc(t || n) + '</button>';
    const coop = (n) => { const m = /^(.*) Co-op as (BDF|PALA)$/.exec(n); return m && names.includes(m[1]) ? m : null; };
    const plain = names.filter((n) => !coop(n)), side = (n) => /^(Tutorial|Free Flight)/i.test(n);
    const one = (n) => { const c = names.filter((x) => { const m = coop(x); return m && m[1] === n; }); return c.length ? '<span class="mset">' + but(n) + c.map((x) => but(x, 'CO-OP ' + coop(x)[2])).join('') + '</span>' : but(n); };
    const more = plain.filter(side);
    return '<div class="mgroup"><b>' + esc(title).toUpperCase() + '</b>' + plain.filter((n) => !side(n)).map(one).join('') +
      (more.length ? '<details><summary>TUTORIALS AND FREE FLIGHT</summary>' + more.map(one).join('') + '</details>' : '') + '</div>';
  }
  const lookedFor = { q: '', down: 0 };   // in PLAN's list, kept while the page is open
  let missionsOpen = null;   // whether its missions were folded away, before looking for something opened them
  const FOUND = 'li[data-plan], li[data-demo], button[data-blank], button[data-mission], button[data-custom]';
  // FIND: only what has the words in it, and no headings over nothing
  function findIn() {
    const box = $('planpick').querySelector('.inner'), f = $('pp-find'); if (!f) return;
    const q = f.value.trim(), text = (x) => (x.tagName === 'LI' ? x.querySelector('span').textContent + ' ' + x.querySelector('small').textContent : x.textContent + ' ' + (x.dataset.mission || ''));
    const hit = (x) => !q || Lists.match(q, text(x), x.dataset.when);
    for (const x of box.querySelectorAll(FOUND)) x.hidden = !hit(x);
    for (const x of box.querySelectorAll('button[data-folder]')) x.hidden = x.previousElementSibling.hidden;   // (goes with its mission)
    for (const x of box.querySelectorAll('[data-mforget], [data-mallow]')) x.hidden = !!q;
    for (const d of box.querySelectorAll('.mgroup details')) { d.hidden = !d.querySelector('button:not([hidden])'); d.open = !!q && !d.hidden; }
    for (const g of box.querySelectorAll('.mgroup')) g.hidden = !!q && !g.querySelector('button:not([hidden])');
    for (const s of box.querySelectorAll('.mset')) s.hidden = !!q && ![...s.querySelectorAll(FOUND)].some((x) => !x.hidden);
    const ms = $('pp-missions');
    if (ms && box.contains(ms)) {   // (open while there's something of theirs found, then as it was)
      if (q) { if (missionsOpen === null) missionsOpen = ms.open; ms.hidden = ![...ms.querySelectorAll(FOUND)].some((x) => !x.hidden); ms.open = !ms.hidden; }
      else { ms.hidden = false; if (missionsOpen !== null) { ms.open = missionsOpen; missionsOpen = null; } }
    }
    // a heading goes, with the note under it, when there's nothing left before the next one
    for (const h of box.querySelectorAll('h2.sub')) {
      const under = []; for (let x = h.nextElementSibling; x && x.tagName !== 'H2' && x.id !== 'pp-end' && x.id !== 'pp-customs' && x.id !== 'pp-yours'; x = x.nextElementSibling) under.push(x);
      const none = !!q && !under.some((x) => (x.matches(FOUND) ? !x.hidden : [...x.querySelectorAll(FOUND)].some((y) => !y.hidden)));
      h.hidden = none; for (const x of under) if (x.matches('.hint, .row')) x.hidden = none || (!!q && x.matches('.row') && ![...x.querySelectorAll(FOUND)].some((y) => !y.hidden));
    }
    const zero = $('pp-zero'); if (zero) zero.hidden = !q || [...box.querySelectorAll(FOUND)].some((x) => !x.hidden);
    Lists.reach(box, FOUND);
  }

  // YOUR PLANS (each once: a file in plans/ with the server, else the browser's copy), and the demos
  // a plan briefed for a side, in that side's colour
  const rowSide = (p) => (FACTION[p.side] ? ' data-side style="--row: var(--' + FACTION[p.side].toLowerCase() + ')"' : '');
  function yours(local, d, mapName, demos) {
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const side = { Boscali: 'FOR BDF · ', Primeva: 'FOR PALA · ' };
    const byId = new Map(local.map((x) => [x.id, x]));
    if (d) for (const f of d.list) if (f.id) byId.set(f.id, Object.assign({}, byId.get(f.id), f));
    const gone = d ? lost() : [], away = new Set(gone.map((x) => x.id));
    const list = [...byId.values()].filter((x) => !away.has(x.id)).sort((a, b) => String(b.modified || '').localeCompare(String(a.modified || '')));
    const dated = (p) => ' data-when="' + esc(Lists.days(new Date(p.modified || NaN))) + '"';   // (to be found by)
    const when = (m) => { const t = new Date(m); return isNaN(t) ? '' : ' · ' + t.toLocaleString(); };
    return (list.length ? '<h2 class="sub">YOUR PLANS</h2>' +
      '<p class="hint">' + (d ? 'Saved as you go, as files in the project\'s plans/ folder.' : window.HOSTED ? 'Kept in this browser only: EXPORT THE PLAN, under SHARE, saves one as a file, to keep or pass on.' : 'Kept in this browser only: with the server running (start.bat, or start.sh), they\'re saved as files in the project\'s plans/ folder too.') + '</p>' +
      '<ul class="plist">' + list.map((p) => '<li data-plan="' + esc(p.id) + '"' + dated(p) + rowSide(p) + (plan && plan.id === p.id ? ' class="open"' : '') + '><span>' + esc(p.title) + (plan && plan.id === p.id ? ' · OPEN' : '') + '</span><small>' +
        (side[p.side] || '') + esc(mapName(p.map)) + ' · ' + p.n + ' UNITS' + when(p.modified) + (p.file ? ' · ' + esc(p.file) : '') + '</small>' + (app.state.rec && !plan ? '<button class="over" data-over="' + esc(p.id) + '" title="Its routes and waypoints over the recording that\'s open">OVER REPLAY</button>' : '') + '<button class="dup" data-dup="' + esc(p.id) + '" title="Duplicate this plan, and open the copy">COPY</button><button class="del" data-del="' + esc(p.id) + '" title="Delete this plan">×</button></li>').join('') + '</ul>' : '') +
      (gone.length ? '<h2 class="sub">NOT IN plans/</h2><p class="hint">Their files have gone from the plans/ folder: deleted or moved there, or this is a new copy of After Action. This browser still has them. <button class="btn" data-back="*">PUT ' + (gone.length > 1 ? 'ALL ' + gone.length : 'IT') + ' BACK</button></p>' +
        '<ul class="plist">' + gone.map((p) => '<li data-plan="' + esc(p.id) + '"' + dated(p) + rowSide(p) + '><span>' + esc(p.title) + '</span><small>' + esc(mapName(p.map)) + ' · ' + p.n + ' UNITS' + when(p.modified) + '</small><button class="over" data-back="' + esc(p.id) + '" title="Save it to plans/ again">PUT BACK</button><button class="del" data-del="' + esc(p.id) + '" title="Delete this browser\'s copy too">×</button></li>').join('') + '</ul>' : '') +
      (demos.length ? '<h2 class="sub">DEMOS</h2><p class="hint">Opening one starts a plan of your own from it; the demo stays as it is.</p><ul class="plist">' + demos.map((p) => '<li data-demo="' + esc(p.file) + '"' + rowSide(p) + '><span>' + esc(p.title) + '</span><small>' +
        (side[p.side] || '') + esc(mapName(p.map)) + ' · ' + p.n + ' UNITS</small></li>').join('') + '</ul>' : '');
  }

  // ---------- custom missions: the mission editor's and the Workshop's ----------
  // The server finds them (server.py: the game's save folder and its Workshop downloads), and
  // you can choose folders of them too (missions.js), which is all there is without it
  let looking = 0;
  const mapTitle = (k) => { const m = Game.maps()[mapKey(k)]; return (m && m.name) || k; };
  async function customList() {
    const el = $('pp-custom'), me = ++looking;
    let list = [], server = false;
    const ask = async () => { try { const r = window.HOSTED ? {} : await fetch('api/missions'); if (r.ok) { list = (await r.json()).missions || []; server = true; } } catch (e) { /* no server */ } };
    const [mine] = await Promise.all([Missions.list().catch(() => []), ask()]);
    if (!el || !el.isConnected || me !== looking) return;
    // (for a plan already drawn, only those on its map; one whose map isn't known is asked when it's chosen)
    const map = el.dataset.map, here = (m) => !map || m.map === undefined || mapKey(m.map) === map;
    if (map) { list = list.filter(here); for (const f of mine) if (f.missions) f.missions = f.missions.filter(here); }
    const but = (m, folder) => '<button data-custom="' + esc(m.id) + '" data-name="' + esc(m.name) + '">' + esc(m.name) + (server && m.map !== undefined ? '<small>' + esc(mapTitle(m.map)) + '</small>' : '') + '</button>' + (folder ? '<button class="co" data-folder="' + esc(m.id) + '" title="Open the folder this mission is in" aria-label="Open the folder of ' + esc(m.name) + '">FOLDER</button>' : '');
    const forget = (f) => ' <button class="co" data-mforget="' + esc(f.id) + '" title="Take this folder off the list: nothing in it is touched" aria-label="Forget the folder ' + esc(f.name) + '">FORGET</button>';
    // yours come before the game's, once there are some
    const all = $('pp-customs'), game = $('pp-game'); if (all && game && (list.length || mine.length)) game.before(all);
    el.innerHTML = ['mine', 'workshop'].map((k) => { const l = list.filter((m) => m.kind === k); return l.length ? '<b>' + (k === 'mine' ? 'YOURS' : 'FROM THE WORKSHOP') + '</b>' + l.map((m) => '<span class="mset">' + but(m, true) + '</span>').join('') : ''; }).join('') +
      mine.map((f) => '<b>IN ' + esc(f.name.toUpperCase()) + (f.live ? '' : ' · AS IT WAS WHEN CHOSEN') + (f.gone ? ' · COULDN\'T BE READ: IT MAY HAVE BEEN MOVED' : !f.ask && !f.missions.length ? ' · NO MISSIONS YET' : '') + forget(f) + '</b>' +
        (f.ask ? '<button data-mallow="' + esc(f.id) + '" title="The browser asks before this page can read it again">SHOW ITS MISSIONS</button>' : f.missions.map((m) => but(m)).join(''))).join('') +
      (list.length || mine.length ? '' : server ? '<b>NONE FOUND: MISSIONS YOU MAKE IN THE GAME\'S EDITOR, OR GET FROM THE WORKSHOP, SHOW HERE. OR CHOOSE THE FOLDER YOURS ARE IN.</b>'
        : '<b>CHOOSE THE FOLDER YOURS ARE IN, AND THEY\'RE LISTED HERE EACH TIME. THE GAME KEEPS THEM IN AppData\\LocalLow\\Shockfront\\NuclearOption</b>');
    // Chrome won't let a page keep a folder in Program Files, where Steam usually is: that one's read once, and copied
    const once = (t, title) => '<label class="btn" title="' + title + '">' + t + '<input type="file" data-mtake webkitdirectory hidden></label>';
    $('pp-folders').innerHTML = (Missions.live ? '<button class="btn" data-mpick title="A folder of missions, listed here each time and always up to date: choose as many as you like">ADD A MISSIONS FOLDER…</button>' : once('ADD A MISSIONS FOLDER…', 'Its missions are copied into this browser: choose it again when they change')) +
      (Missions.live && !server ? once('ADD THE WORKSHOP FOLDER…', 'In your Steam library: steamapps, workshop, content, 2168680. Its missions are copied into this browser: choose it again after getting more') : '');
    for (const i of $('pp-folders').querySelectorAll('[data-mtake]')) i.onchange = () => takeFolder(i.files);
    findIn();
  }
  async function pickFolder() {
    try { if (await Missions.choose()) customList(); } catch (e) { app.say('THE BROWSER WOULDN\'T OPEN THAT FOLDER'); }
  }
  async function takeFolder(files) {
    if (!files.length) return;
    app.say('LOOKING FOR MISSIONS…');
    const r = await Missions.take(files);
    app.say(!r.n ? 'NO MISSIONS IN ' + r.name.toUpperCase() : r.n + (r.n === 1 ? ' MISSION' : ' MISSIONS') + ' FROM ' + r.name.toUpperCase() + (r.kept ? '' : ' · THE BROWSER WOULDN\'T KEEP THEM: THEY\'RE HERE UNTIL YOU CLOSE THE PAGE'));
    customList();
  }
  // Its folder, in the computer's own file manager: the Workshop's are named only by number
  async function showFolder(id) {
    const r = await post('api/mission/folder?id=' + encodeURIComponent(id), {});
    app.say(r.status === 200 ? 'ITS FOLDER IS OPEN: IT MAY BE BEHIND THIS WINDOW' : 'COULD NOT OPEN ITS FOLDER');
  }
  async function openCustom(id, name, l) {   // (l: it was open when the page closed, there)
    try {
      const how = { custom: [id, name] };
      if (id[0] === '~') { await fromMissionJSON(await Missions.read(id), name, how, l); return; }   // (in a folder you chose)
      const r = await fetch('api/mission?id=' + encodeURIComponent(id));
      if (!r.ok) throw new Error(r.status);
      await fromMissionJSON(await r.json(), name, how, l);
    } catch (e) { app.say('COULD NOT READ THAT MISSION'); }
  }
  // A mission editor file: a plan from its units, and its objectives for the briefing
  // ---------- a mission for a plan that has one already drawn ----------
  // Its weather, time, objectives and airbases, and nothing else of it: the plan's own units, steps
  // and drawings stay. One of yours is read again by its name each time the page opens the plan (customBriefing in
  // app.js), so what you've changed in it since shows; from a file of its own (file), it can't be, so its briefing's kept
  function useMission(m, file) {
    if (m && mapKey(m.map) !== mapKey(plan.map)) { app.say('THAT MISSION IS ON ANOTHER MAP: ' + String((Game.maps()[mapKey(m.map)] || {}).name || m.map).toUpperCase()); return false; }
    const name = m ? m.name : '';
    if (name !== plan.mission) for (const s of plan.steps) { delete s.aims; delete s.lit; delete s.ties; delete s.holds; delete s.sky; }   // (the last mission's)
    plan.mission = name; delete plan.brief;
    if (file) { const b = briefFor('*'); if (b) plan.brief = b; }
    $('planpick').hidden = true; rebuild(); sync(true);
    app.say(m ? 'NOW FOR ' + name.toUpperCase() + ': ITS WEATHER, TIME, OBJECTIVES AND AIRBASES' : 'NO MISSION NOW: YOUR UNITS, STEPS AND DRAWINGS ARE AS THEY WERE');
    return true;
  }
  async function readCustom(id) {
    if (id[0] === '~') { try { return await Missions.read(id); } catch (e) { await Missions.list(); return Missions.read(id); } }   // (in a folder you chose)
    const r = await fetch('api/mission?id=' + encodeURIComponent(id)); if (!r.ok) throw new Error(r.status); return r.json();
  }
  async function useCustom(id, name) {
    const p = plan;
    try { const M = await readCustom(id); if (plan !== p) return; const m = Game.addMission(name, M); if (m) useMission(m); else app.say('NOT A MISSION FILE: ' + name); } catch (e) { app.say('COULD NOT READ THAT MISSION'); }
  }
  // The list, of missions on the plan's map only
  function chooseMission() {
    const el = $('planpick'); app.onlyOpen('planpick'); $('picker').hidden = true;
    const own = (Game.maps()[mapKey(plan.map)] || {}).name || plan.map, list = Object.values(Game.missions()).filter((m) => !m.custom && mapKey(m.map) === mapKey(plan.map));
    el.querySelector('.inner').innerHTML = '<h2>A MISSION FOR THIS PLAN</h2><p class="hint">The plan takes on its weather, time, objectives and airbases. Your units, steps, phases and drawings stay as they are. Only missions on ' + esc(own) + ' are here.</p>' +
      '<input id="pp-find" type="search" placeholder="FIND A MISSION" aria-label="Find a mission"><p class="hint" id="pp-zero" hidden>NOTHING MATCHES THAT</p>' +
      '<h2 class="sub" id="pp-game">FROM THE GAME</h2>' + (list.length ? missionGroup(esc, own, list) : '<p class="hint">' + (Game.small() ? 'Choose your Nuclear Option folder, from PLAN, to have the game\'s own missions here.' : 'The game has none on this map.') + '</p>') +
      '<div id="pp-customs"><h2 class="sub">CUSTOM MISSIONS</h2><div class="mgroup" id="pp-custom" data-map="' + esc(mapKey(plan.map)) + '"><b>LOOKING\u2026</b></div><div class="row" id="pp-folders"></div></div>' +
      '<div class="row" id="pp-end"><label class="btn" title="A mission file from the game\'s mission editor">OPEN A MISSION FILE\u2026<input id="pp-file" type="file" accept=".json" hidden></label>' + (plan.mission ? '<button class="btn" id="pp-none" title="The plan keeps its units, steps and drawings">NO MISSION</button>' : '') + '<button class="btn" id="pp-close">CLOSE</button></div>';
    el.hidden = false; $('pp-find').oninput = findIn;
    $('pp-find').onkeydown = (e) => { if (e.key === 'Escape') el.hidden = true; };
    if (window.matchMedia && matchMedia('(pointer: fine)').matches) $('pp-find').focus({ preventScroll: true });
    el.onclick = (e) => {
      const b = e.target.closest('[data-mission],[data-custom],[data-folder],[data-mpick],[data-mallow],[data-mforget],#pp-none,#pp-close');
      if (!b) { if (e.target === el) el.hidden = true; return; }
      if (b.id === 'pp-close') el.hidden = true; else if (b.id === 'pp-none') useMission(null);
      else if (b.dataset.mission) { const m = Game.missions()[b.dataset.mission.toLowerCase()]; if (m) useMission(m); }
      else if (b.dataset.custom) useCustom(b.dataset.custom, b.dataset.name);
      else if ('mpick' in b.dataset) pickFolder();
      else if (b.dataset.mallow) Missions.allow(b.dataset.mallow).catch(() => false).then((ok) => { if (ok) customList(); else app.say('THE BROWSER SAID NO: CLICK TO BE ASKED AGAIN'); });
      else if (b.dataset.mforget) Missions.forget(b.dataset.mforget).then(customList);
      else if (b.dataset.folder) showFolder(b.dataset.folder);
    };
    $('pp-file').onchange = async (e) => {
      const f = e.target.files[0], p = plan; e.target.value = ''; if (!f) return; const name = f.name.replace(/\.json$/i, ''); let m = null;
      try { m = Game.addMission(name, JSON.parse(await f.text())); } catch (x) { /* said below */ }
      if (plan !== p) return; if (m) useMission(m, true); else app.say('NOT A MISSION FILE: ' + f.name);
    };
    customList();
  }
  async function fromMissionJSON(M, name, how, l) {
    const m = Game.addMission(name, M);
    if (!m) { app.say('NOT A MISSION FILE: ' + name); return false; }
    if (plan) leave(true);
    await reopen(l, fromMission(m), how || {});
    if (!how && plan && plan.mission === m.name) { const b = briefFor('*'); if (b) plan.brief = b; }   // (a file from anywhere: it can't be read again, so its objectives are kept with the plan)
    return true;
  }

  // ---------- sharing: a file ----------
  // A copy of the plan for one side (who: a faction), with nothing in it
  // that they aren't to see: not hidden, as when presenting, but never written. Only what's
  // named here goes in, so anything added to plans later stays out until it's thought about
  // A custom mission's briefing, for people who haven't got the mission: its objectives, bases and
  // weather, and what its author wrote if it's their side it was written for. (who: a side, or '*'
  // for all of it.) The game's own missions come with the game, so nothing of theirs goes along
  function briefFor(who) {
    const m = plan.mission && Game.missions()[plan.mission.toLowerCase()], b = m ? m.custom && m : plan.brief;
    if (!b) return undefined;
    const all = who === '*', side = m ? missionSide(m) : b.side;
    // the enemy's bases, only those anyone sees on the map or that the side's own objectives name: a mission may have made others, out of sight
    const map = Game.mapFor && Game.mapFor(plan.map), aims = new Set((b.objectives || []).filter((o) => !o.hidden && o.faction === who).flatMap((o) => (o.spots || []).map((s) => s.base)));
    const plain = (x) => !FACTION[x.faction] || x.faction === who || aims.has(x.id) || aims.has(x.name) || ((map && map.bases) || []).some((y) => Math.hypot(y.x - x.at[0], y.z - x.at[1]) < 2500);
    return PlanLink.brief(Object.assign({}, b, { bases: (b.bases || []).filter((x) => all || (x.at && plain(x))), side: side || undefined, description: all || !side || side === who ? b.description : '',
      objectives: (b.objectives || []).filter((o) => all || (!o.hidden && (!FACTION[o.faction] || o.faction === who))).sort((a, b) => !!a.hidden - !!b.hidden) }));   // (there's a limit: the hidden ones go last)
  }
  // ...and as one that came with a plan, for the tools (as game.js reads a mission)
  function brief() {
    const b = plan && plan.brief;
    return b ? Object.assign({ messages: [], routes: [], start: [], factions: [], custom: true, name: plan.mission || plan.title, description: '', env: {} }, b) : null;
  }
  const whole = () => Object.assign({}, plan, { lines: app.store.get(linesKey(plan), []), brief: briefFor('*') });
  // Its steps' notes may say more than a side should know: a side's copy goes without, unless asked for
  let noteToo = false;
  function copyFor(who) {
    const kept = (it) => !it.see || it.see === who, lines = app.store.get(linesKey(plan), []);
    const m = plan.mission && Game.missions()[plan.mission.toLowerCase()], known = m || plan.brief, aims = known && new Map((known.objectives || []).map((o) => [o.id, o.faction])), secret = new Set(((known && known.objectives) || []).filter((o) => o.hidden).map((o) => o.id));
    const out = { app: 'After Action plan', id: newId(), title: plan.title, map: plan.map, mission: plan.mission || '', side: who, created: new Date().toISOString(), v: plan.v };   // (an id of its own: opened here, it mustn't replace the whole one)
    if (plan.still) out.still = true;
    out.steps = plan.steps.map((s) => {
      const t = {};
      for (const k of ['id', 'title', 'phase', 'notes', 'show', 'view', 'aims', 'lit', 'ties', 'holds', 'sky']) if (s[k] !== undefined && (k !== 'notes' || noteToo)) t[k] = s[k];
      if (t.aims) { if (aims) t.aims = t.aims.filter((id) => !FACTION[aims.get(id)] || aims.get(id) === who); else delete t.aims; }   // (not what the enemy is after)
      for (const k of ['lit', 'ties']) if (t[k]) { t[k] = t[k].filter((id) => aims && aims.has(id) && !secret.has(id) && (!FACTION[aims.get(id)] || aims.get(id) === who)); if (!t[k].length) delete t[k]; }
      return t;
    });
    // a unit's moves only while it's there: ones at steps since deleted, or after it's gone, stay behind in the plan
    const there = (tk, moves) => Object.fromEntries(plan.steps.filter((s, i) => i > fromIdx(tk) && i <= untilIdx(tk) && moves[s.id]).map((s) => [s.id, moves[s.id]]));
    out.tokens = plan.tokens.filter(kept).map((tk, n) => {
      const t = { id: 't' + (n + 1) };   // (numbered afresh: a gap would say something was there)
      for (const k of ['type', 'cat', 'side', 'label', 'lon', 'lat', 'msl', 'agl', 'hdg', 'from', 'until', 'dead', 'seen', 'pace']) if (tk[k] !== undefined) t[k] = tk[k];
      for (const k of ['keys', 'bend']) if (tk[k]) { const v = there(tk, tk[k]); if (Object.keys(v).length) t[k] = v; }
      return t;
    });
    out.brief = briefFor(who);
    out.lines = lines.filter(kept).map((L) => { const q = Object.assign({}, L); delete q.see; return q; });
    return JSON.parse(JSON.stringify(out));
  }
  function saveFile(out, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
    a.download = fileName(name) + '.plan.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    app.say('PLAN SAVED TO ' + a.download.toUpperCase());
  }
  // EXPORT: who it's for, and before it's saved, what's hidden from them, what of the
  // enemy's they'll still see, and the titles, which nothing can check for you
  const FOR = [['Boscali', 'FOR BDF', 'BDF'], ['Primeva', 'FOR PALA', 'PALA'], ['*', 'FULL PLAN', '']], FEW = 8;
  function exportPlan() {
    if (!plan) { app.say('OPEN A PLAN FIRST'); return; }
    if (presenting) return;
    const el = $('planpick'), lines = app.store.get(linesKey(plan), []);
    let who = FACTION[plan.side] ? plan.side : '*';
    noteToo = false;
    const unit = (t) => t.label || typeOf(t.type).name, drawn = (L) => L.name || (L.kind === 'axis' ? 'an arrow' : L.kind === 'zone' ? 'a zone' : 'a line');
    // names, the same ones counted ("Linebreaker × 4"); past the first few, the rest unfold
    const names = (l) => {
      const n = new Map(); for (const x of l) n.set(x, (n.get(x) || 0) + 1);
      const all = [...n].map(([x, c]) => esc(x) + (c > 1 ? ' × ' + c : '')), few = all.length > FEW + 2 ? FEW : all.length;
      return all.slice(0, few).join(' · ') + (few < all.length ? '<details><summary>AND ' + (all.length - few) + ' MORE</summary>' + all.slice(few).join(' · ') + '</details>' : '');
    };
    const part = (title, body, warn) => '<h3' + (warn ? ' class="warn"' : '') + '>' + title + '</h3><div>' + body + '</div>';
    const show = () => {
      const us = who === 'Boscali' ? 'BDF' : 'PALA', them = who === 'Boscali' ? 'PALA' : 'BDF', full = who === '*';
      const out = (x) => !!x.see && x.see !== who, gone = plan.tokens.filter(out).map(unit).concat(lines.filter(out).map(drawn));
      let h = '<h2>EXPORT THE PLAN</h2><p class="hint">Who is this for? (' + (full ? 'the full plan hides nothing: for your own copy, or a fellow planner' : 'hides anything marked as seen by ' + them + ' only, or by the planner only') + ')</p><div class="row fors">' +
        FOR.map(([v, t]) => '<button data-for="' + v + '"' + (v === who ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>';
      if (full) { if (gone.length) h += part('ITEMS ONLY SOME SHOULD SEE (' + gone.length + ')', names(gone) + '<small>Marked as seen by BDF, PALA or PLANNER ONLY. Whoever opens it can see them.</small>', true); }
      else {
        const foe = plan.tokens.filter((t) => !out(t) && t.side !== 'Grey' && t.side !== FACTION[who]).map(unit);
        const said = [plan.title].concat(plan.steps.flatMap((s) => [s.phase, s.title]), lines.filter((L) => !out(L)).map((L) => L.name)).filter(Boolean);
        h += part('HIDDEN FROM ' + us + ' (' + gone.length + ')', gone.length ? names(gone) : '<small>You haven\'t marked anything to be hidden from ' + us + '.</small>');
        if (foe.length) h += part(them + ' UNITS ' + us + ' WILL SEE (' + foe.length + ')', names(foe) + '<small>To hide one, pick it on the map and change SEEN BY, under MORE.</small>', true);
        h += part('TITLES AND NAMES ' + us + ' WILL SEE', [...new Set(said)].map(esc).join(' · ') + '<small>These are never hidden, so check that none of them gives ' + them + '\'s plans away.</small>');
      }
      const b = briefFor(who), noted = plan.steps.filter((s) => s.notes).length;
      if (noted) h += part('NOTES (' + noted + (noted > 1 ? ' STEPS' : ' STEP') + ')', full ? '<small>They go with the plan, for whoever opens it to read.</small>' : '<label><input type="checkbox" data-notes' + (noteToo ? ' checked' : '') + '> Include them</label><small>' + (noteToo ? 'Whoever opens it can read them, so check that none of them gives ' + them + '\'s plans away.' : 'Left out of a copy for one side, in case they say more than it should know.') + '</small>', !full && noteToo);
      const high = (full ? plan : copyFor(who)).steps.filter((s) => s.lit || s.ties).length;
      if (high) h += part('HIGHLIGHTED OBJECTIVES (' + high + (high > 1 ? ' STEPS' : ' STEP') + ')', '<small>' + (b ? 'They stand out in the file, the link and the embed. An embed has these objectives and no others.' : 'They stand out for anyone who has the mission in their own game. An embed goes without.') + '</small>');
      if (b) h += part('THE MISSION\'S BRIEFING', b.objectives.length + (b.objectives.length === 1 ? ' objective' : ' objectives') + (b.description ? ' and its briefing text' : '') + '<small>They go with the file or the link, so people who haven\'t got the mission see them too.</small>');
      else if (plan.mission) h += part('THE MISSION\'S BRIEFING', '<small>Not in the file or the link: its objectives show for anyone who has the mission in their own game.</small>');
      el.querySelector('.inner').innerHTML = '<div class="xport">' + h + '<div class="row"><button class="btn" data-save="1">SAVE THE FILE</button>' + (PlanLink.can ? '<button class="btn" data-link="1" title="A link with the plan inside it: whoever opens it sees the plan, with no file to send">COPY A LINK</button><button class="btn" data-embed="1" title="For whoever runs a website: pasted into a page, it shows this plan there as a briefing to step through">COPY EMBED CODE</button>' : '') + '<button class="btn" data-shut="1">CLOSE</button></div><p class="hint" id="xp-link"></p></div>';
      const mine = $('xp-link'); if (PlanLink.can) linkSize(who, () => $('xp-link') === mine && !mine.textContent);
    };
    el.onclick = (e) => {
      if (e.target.matches('[data-notes]')) { noteToo = e.target.checked; show(); return; }
      const b = e.target.closest('[data-for],[data-save],[data-link],[data-embed],[data-shut]');
      if (!b) return;
      if (b.dataset.for) { who = b.dataset.for; show(); return; }
      if (b.dataset.link) { copyLink(who, FOR.find((f) => f[0] === who)[2]); return; }
      if (b.dataset.embed) { copyEmbed(who); return; }
      el.hidden = true;
      if (!b.dataset.save || !plan) return;
      save(true); shared();
      if (who === '*') saveFile(Object.assign({ app: 'After Action plan' }, whole()), plan.title);
      else saveFile(copyFor(who), plan.title.slice(0, 48) + ' (' + FOR.find((f) => f[0] === who)[2] + ')');
    };
    show(); el.hidden = false;
  }
  function shared() { if (app.store.get('planShown', false) && !app.store.get('planGuided', false)) { app.store.set('planGuided', true); guide(); } }   // (the guide's last step)
  const DISCORD = 2000;   // the most characters in a message there
  // On a web page there's no briefing to open, so its code has only the objectives its steps highlight, or its phases have attached
  function forPage(p) {
    const b = p.brief, all = Tools.forHighlights(b ? p.steps.flatMap((s) => (s.lit || []).concat(s.ties || [])) : []);
    p = Object.assign({}, p, { brief: undefined });
    if (all.ids.size) p.brief = { side: b.side, bases: (b.bases || []).filter((x) => all.bases.has(x.id)), env: {}, objectives: b.objectives.filter((o) => all.ids.has(o.id) && !o.hidden).map((o) => Object.assign({}, o, { no: all.ids.get(o.id) })) };
    p.steps = p.steps.map((s) => { const t = Object.assign({}, s); for (const k of ['lit', 'ties']) if (t[k]) { t[k] = t[k].filter((id) => all.ids.has(id)); if (!t[k].length) delete t[k]; } return t; });
    return p;
  }
  const linkFor = (who, page) => { const p = who === '*' ? whole() : copyFor(who); return PlanLink.pack(page ? forPage(p) : p); };
  async function linkSize(who, still) {   // under the buttons, before one's pressed: is a link a good idea for this one?
    const link = await linkFor(who).catch(() => null), el = $('xp-link');
    if (!el || !still()) return;
    const n = link && link.length.toLocaleString() + ' characters';
    el.textContent = !link ? 'This plan can\'t go in a link: save the file.' : link.length > DISCORD ?
      'Links are best for small briefings. This one\'s would be ' + n + ', too long for an ordinary Discord message (' + DISCORD.toLocaleString() + '), so SAVE THE FILE is the better choice.' :
      'Links are best for small briefings, like this one: ' + n + ', short enough for a Discord message (' + DISCORD.toLocaleString() + ').';
  }
  async function copyLink(who, name) {
    if (!plan) return;
    save(true);
    const say = (t) => { const el = $('xp-link'); if (el) el.textContent = t; };
    let link;
    try { link = await linkFor(who); }
    catch (e) { console.warn('Plan link:', e); say('Couldn\'t make a link: save the file instead.'); return; }
    try { await navigator.clipboard.writeText(link); } catch (e) { Ask.copy('Copy this link:', link); }
    shared();
    say('Link copied' + (name ? ', for ' + name : ', with everything in it') + ': ' + link.length.toLocaleString() + ' characters. ' +
      (link.length > DISCORD ? 'That\'s too long for an ordinary Discord message (' + DISCORD.toLocaleString() + '): send the file instead, or put the link behind a button on a web page. ' : '') +
      'Anyone who has it can open the plan, as it is now: after a change, copy a new one.');
  }
  // The same link, as a piece of a web page (embed.js)
  async function copyEmbed(who) {
    if (!plan) return;
    save(true);
    const el = $('xp-link'), look = app.state.look;
    let link;
    try { link = await linkFor(who, true); }
    catch (e) { console.warn('Embed code:', e); el.textContent = 'Couldn\'t make the code: save the file instead.'; return; }
    const code = Embed.code(link, plan.title, look, app.state.ground);
    try { await navigator.clipboard.writeText(code); } catch (e) { Ask.copy('Copy this code:', code); }
    shared();
    el.textContent = 'Embed code copied: paste it into a web page\'s HTML, and the plan is a briefing there, for people without the game too. It\'s drawn on a simpler map, in contours or wireframe' + (!plan.mission && !plan.brief ? '' : briefFor(who) && (who === '*' ? plan : copyFor(who)).steps.some((s) => s.lit || s.ties) ? ', with only the objectives your steps highlight or your phases have attached' : ', without the mission\'s own objectives') + '. Anyone who can see the page can get the whole plan out of it, so choose above who it\'s for. ';
    const a = document.createElement('a'); a.href = location.pathname + new URL(Embed.address(link, look, app.state.ground)).hash; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'SEE HOW IT LOOKS ↗';
    el.appendChild(a);
  }
  async function importFile(f) {
    let p;
    try { p = JSON.parse(await f.text()); } catch (e) { app.say('NOT A PLAN FILE: ' + f.name); return; }
    await importPlan(p, f.name, false, true);
  }
  // two plans the same but for when they were saved?
  const sameAs = (a, b) => { const s = (p) => JSON.stringify([p.title, p.map, p.mission || '', p.side || '', p.tokens, p.steps, p.lines || []]); return s(a) === s(b); };
  // file: from a file, which may be another version of a plan you have
  async function importPlan(p, name, quiet, file) {
    const f = { name };
    if (p && p.JsonVersion !== undefined) {   // a mission from the game's editor, not a plan
      if (!Game.ready()) { app.say('MISSIONS NEED THE GAME\'S FILES: PRESS O, THEN CHOOSE GAME FOLDER…'); return; }
      await fromMissionJSON(p, f.name.replace(/\.json$/i, '')); return;
    }
    if (!p || !Array.isArray(p.tokens) || !p.map) { app.say('NOT A PLAN FILE: ' + f.name); return; }
    if (!Game.ready()) { app.say('PLANS NEED THE GAME\'S FILES: PRESS O, THEN CHOOSE GAME FOLDER…'); return; }
    p.id = String(p.id || newId()); p.created = p.created || new Date().toISOString(); p.title = String(p.title || f.name);
    p.tokens = p.tokens.filter((t) => t && isFinite(t.lon) && isFinite(t.lat) && t.type);
    for (const t of p.tokens) { t.type = String(t.type); if (t.label != null) t.label = String(t.label).replace(/[\x00-\x1f]+/g, ' '); }
    if (Array.isArray(p.steps)) { p.steps = p.steps.filter((s) => s && s.id); for (const s of p.steps) for (const k of ['title', 'phase', 'notes']) if (s[k] != null) s[k] = String(s[k]).slice(0, k === 'notes' ? NOTES : undefined); }
    normalise(p);
    delete p.app;
    if (p.brief) { p.brief = PlanLink.brief(p.brief); if (!p.brief) delete p.brief; }   // (from anyone: only what a briefing can have)
    let apart = false;
    if (file) {
      // The one you have isn't written over by the one in the file: that opens as a plan of
      // its own, beside it (or if they're the same, it's just opened)
      if (plan && plan.id === p.id) save(true);
      const mine = plan && plan.id === p.id ? plan : await readSaved(p.id);
      if (mine && !sameAs(Object.assign({}, mine, { lines: Array.isArray(mine.lines) ? mine.lines : app.store.get(linesKey(mine), []) }), p)) { p.id = newId(); p.title = copyTitle(p.title); apart = true; }
    }
    await openPlan(p);   // (from another plan: it's saved first)
    if (apart) app.say('YOU HAVE ANOTHER VERSION OF THAT PLAN: THIS ONE IS NOW ' + p.title.toUpperCase());
    else if (!quiet) app.say('PLAN OPENED: ' + p.title.toUpperCase());
  }

  function init(a) {
    app = a;
    // a drawing changed (the tools keep them under the plan's lines key): its file too
    const set = app.store.set;
    app.store.set = (k, v) => { set(k, v); if (plan && k === linesKey(plan)) { if (bare) save(); else { changed(); toDisk(); } } };
    readDisk();
    addEventListener('storage', heard);
    addEventListener('hashchange', () => { if (location.hash.startsWith('#show=')) { location.reload(); return; } if (!app.loading()) fromLink(); });   // (a link pasted into a page that's already open)
    for (const k of app.store.names()) if (k.startsWith('lines.plan:') && !app.store.get('plan.' + k.slice(11), null)) app.store.del(k);   // (the drawings of plans long deleted)
    if (index().length > 1 && app.store.get('planGuided', null) === null) app.store.set('planGuided', true);   // (planned before: no need of the guide)
    addEventListener('pagehide', () => { if (plan) flush(true); if (plan) keepLast(cur()); });
    const pick = document.createElement('div'); pick.id = 'planpick'; pick.hidden = true; pick.innerHTML = '<div class="panel inner"></div>';
    document.body.appendChild(pick);
    Lists.keys(pick.querySelector('.inner'), () => $('pp-find'), FOUND);
    if (PlanLink.has(location.hash)) {   // come by a plan link: the maps are read first, so say what's going on
      pick.querySelector('.inner').innerHTML = '<h2>OPENING A PLAN…</h2><p class="hint">Getting the maps ready: a few seconds, longer the first time.</p>'; pick.hidden = false;
    }
    const pan = document.createElement('div'); pan.id = 'planpanel'; pan.hidden = true;
    document.body.appendChild(pan);
    const crd = document.createElement('div'); crd.id = 'plcard'; crd.className = 'panel'; crd.hidden = true;
    crd.addEventListener('keydown', (e) => { if (/INPUT|SELECT/.test(e.target.tagName)) { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); } });
    document.body.appendChild(crd);
    // your own hand on the map wins (but looking round, a press may only be a click to step on)
    for (const n of ['mousedown', 'wheel']) app.map.getCanvasContainer().addEventListener(n, (e) => { if ((back && n === 'mousedown' && !e.button) || (n === 'wheel' && window.EMBED && Embed.passes(e))) return; stopCam(); back = null; }, true);
    app.map.on('dragstart', endTour);
    const cap = document.createElement('div'); cap.id = 'plcaption'; cap.hidden = true;
    document.body.appendChild(cap);
    const cnt = document.createElement('div'); cnt.id = 'plcount'; cnt.hidden = true;
    document.body.appendChild(cnt);
    const keys = document.createElement('div'); keys.id = 'plkeys'; keys.hidden = true;
    document.body.appendChild(keys);
    const said = document.createElement('div'); said.id = 'plnotes'; said.className = 'panel'; said.hidden = true;
    document.body.appendChild(said); $('plnotes').onclick = (e) => { const b = e.target.closest('[data-part]'); if (b) fold(b); };
    const nav = document.createElement('div'); nav.id = 'plnav'; nav.className = 'panel';
    nav.innerHTML = '<button id="pn-back" title="The step before (←)">◀ BACK</button><button id="pn-on" title="The next step (Space or →)">NEXT ▶</button><button id="pn-notes" title="Show or hide the notes" hidden>NOTES</button><button id="pn-full" title="Full screen, or out of it (F11)">FULL SCREEN</button><button id="pn-end" title="Stop presenting (Esc)">END</button>';
    nav.onclick = (e) => { const b = e.target.closest('button'); if (b) navigate(b); };
    document.body.appendChild(nav);
    addEventListener('mousemove', navUp); addEventListener('resize', () => { if (presenting) notes(); });
    listen();
  }
  window.Plan = { noNotes, toRead: (i) => (plan && plan.steps[i] ? toRead(i) : ''), litPlaces: () => (plan ? plan.steps.flatMap((s, i) => litAt(i).flat()) : []), useMission: (name) => (plan ? useMission(name ? Game.missions()[name.toLowerCase()] : null) : false), facts: () => (plan ? facts() : []), STEP, brief, struck: () => (presenting ? (performance.now() - struck) / 1000 : -1), show, folded, lookBack, present: () => present(true), ended: () => Opening.ended(), roaming: () => roaming, frame: (all) => overview(700, all), stepOf: (t) => stepAt(t), toStep: (i, smooth) => { if (Opening.on()) Opening.stop(); goStep(i, smooth); }, onward: () => { if (Opening.on()) Opening.stop(); onward(); }, at: () => aim(), moving: () => heading >= 0 || lookingRound() || Opening.on(), goBack: goBack_, id: () => plan && plan.id, onDisk: () => !!disk, resume, gameReady, guide: showGuide, export: exportPlan, copyFor, fromLink, printSquads, hides, asSeen, playThrough, recOpened, offPlan, over: () => over, clearOver: () => setOver(null), init, open, draw, drawUnder, turnsUnit, grabs, next: () => plan && nextStep(), active: () => !!plan, presenting: () => presenting,
    // for the tools: the step on screen, the steps' ids, what shows at it
    steps: () => (plan ? { cur: cur(), ids: plan.steps.map((x) => x.id), flag: (k) => flag(k), lit: plan.steps[cur()].lit, phase: phaseAt(cur()), ties: (phaseAt(cur()) && plan.steps[phaseAt(cur()).at].ties) || [], about: (ids) => stepsAbout(ids, plan.steps), aims: aimsAt(), holds: holdsAt(), held: cur() ? holdsAt(cur() - 1) : {}, sky: skyAt(), skyWas: cur() ? skyAt(cur() - 1) : null,
      first: (ids) => plan.steps.findIndex((x) => x.aims && ids.some((id) => x.aims.includes(id))),   // the step they first come up at
      later: (ids) => plan.steps.some((x, i) => i > cur() && x.aims && ids.some((id) => x.aims.includes(id))) } : null), setFlag, setLit, tie, click, cursor, key, sync, reliefReady, importFile, leave };
})();
