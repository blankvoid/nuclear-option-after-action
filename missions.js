/* Folders of custom missions you choose, beside those server.py finds: on a website, which
 * can't look for any, or for missions kept somewhere else. Any number of them, remembered.
 *
 * Two ways, as browsers have them:
 *   choose()     a "handle" to the folder (Chrome, Edge), read afresh each time, so a mission
 *                saved again in the game's editor is up to date here. Not for one in Program
 *                Files, where Steam usually is: Chrome won't hand those over
 *   take(files)  the files of an <input webkitdirectory> (any browser, any folder), which can
 *                be read only then: so a copy of its missions is kept, as they were
 *
 * window.Missions = { live, choose(), take(files), list(), read(id), find(name), allow(id), forget(id) }
 */
(function () {
  'use strict';
  const live = typeof window.showDirectoryPicker === 'function' && !!window.indexedDB;
  const DEEP = 4, BIG = 20 * 1024 * 1024, MOST = 20000;   // (folders inside it, a file's size, as server.py; and how many things to look at)
  const box = window.Replays.box;   // (the same small database as the replay folder's)

  let kept;   // [{ id, name, handle } or { id, name, files: [{ path, text, modified }] }]
  async function folders() {
    if (!kept) kept = (window.indexedDB && await box('readonly', (s) => s.get('missions')).catch(() => null)) || [];
    return kept;
  }
  async function change(f) {
    const was = await folders();
    kept = f((window.indexedDB && await box('readonly', (s) => s.get('missions')).catch(() => null)) || was);   // (another tab may have added one)
    const now = kept;
    return box('readwrite', (s) => s.put(now, 'missions')).then(() => true, () => false);   // (not kept: it's there for this visit)
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const isMission = (text) => text.includes('"JsonVersion"');   // (what the game's editor writes)
  const wanted = (f) => /\.json$/i.test(f.name) && f.size <= BIG;
  // "Raid/mission.json" goes by its folder's name, as in server.py
  function nameOf(path, root) {
    const p = path.split('/'), n = p.pop().replace(/\.json$/i, '');
    return /^missions?$/i.test(n) ? p.pop() || root : n;
  }

  // From a click: the browser won't show its picker otherwise. False if it was called off
  async function choose() {
    let d;
    try { d = await window.showDirectoryPicker({ id: 'missions', startIn: 'documents', mode: 'read' }); }
    catch (e) { if (e.name === 'AbortError') return false; throw e; }
    for (const f of await folders()) if (f.handle && await f.handle.isSameEntry(d).catch(() => false)) return true;   // (that one's here already)
    await change((l) => l.concat({ id: newId(), name: d.name, handle: d }));
    return true;
  }
  // { name, n: how many missions, kept }. One of the same name takes the earlier one's place
  async function take(files) {
    const all = [...files], root = all.length ? (all[0].webkitRelativePath || '').split('/')[0] : '';
    const name = root === '2168680' ? 'Workshop' : root || 'Folder';   // (Steam's number for the game)
    const got = [];
    for (const f of all.filter(wanted)) {
      const text = await f.text().catch(() => '');
      if (isMission(text)) got.push({ path: (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name, text, modified: f.lastModified });
    }
    if (!got.length) return { name, n: 0, kept: false };
    const ok = await change((l) => l.filter((x) => x.handle || x.name !== name).concat({ id: newId(), name, files: got }));
    return { name, n: got.length, kept: ok };
  }

  const seen = new Map();   // a file as it was when looked in: whether it's a mission
  async function inside(f) {
    const out = []; let looked = 0;
    const look = async (d, at, deep) => {
      for await (const h of d.values()) {
        if (++looked > MOST) return;
        const path = at + h.name;
        if (h.kind === 'directory') { if (deep < DEEP && !h.name.startsWith('.')) await look(h, path + '/', deep + 1).catch(() => {}); continue; }   // (one it can't read: the rest, then)
        if (!/\.json$/i.test(h.name)) continue;
        try {
          const file = await h.getFile(), key = [f.id, path, file.size, file.lastModified].join('|');
          if (!wanted(file)) continue;
          if (!seen.has(key)) seen.set(key, isMission(await file.text()));
          if (seen.get(key)) out.push({ path, handle: h });
        } catch (e) { /* gone since */ }
      }
    };
    await look(f.handle, '', 0);
    return out;
  }
  let found = new Map();   // id: what to read it from, as last listed
  // Each folder: { id, name, live, ask, gone, missions: [{ id, name }] }. ask: the browser
  // wants a click before it's read again
  async function list() {
    const next = new Map();
    const out = await Promise.all((await folders()).map(async (f) => {
      const o = { id: f.id, name: f.name, live: !!f.handle, ask: false, gone: false, missions: [] };
      let l = f.files;
      if (f.handle) {
        try {
          if ((await f.handle.queryPermission({ mode: 'read' })) !== 'granted') { o.ask = true; return o; }
          l = await inside(f);
        } catch (e) { o.gone = true; return o; }
      }
      o.missions = l.map((m) => { const id = '~' + f.id + '/' + m.path; next.set(id, m); return { id, name: nameOf(m.path, f.name) }; })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      return o;
    }));
    found = next;
    return out;
  }
  // The mission itself, as it is in the file now
  async function read(id) {
    const m = found.get(id);
    if (!m) throw new Error('not listed');
    return JSON.parse(m.handle ? await (await m.handle.getFile()).text() : m.text);
  }
  // The one of that name, or null: for the briefing of a recording of it
  async function find(name) {
    const same = (n) => n.trim().toLowerCase() === name.trim().toLowerCase();
    for (const f of await list()) for (const m of f.missions) if (same(m.name)) return read(m.id);
    return null;
  }
  async function allow(id) { const f = (await folders()).find((x) => x.id === id); return !!f && !!f.handle && (await f.handle.requestPermission({ mode: 'read' })) === 'granted'; }
  const forget = (id) => change((l) => l.filter((x) => x.id !== id));

  window.Missions = { live, choose, take, list, read, find, allow, forget };
})();
