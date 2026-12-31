/* On a website, the folder your recordings are in, remembered: chosen once, then listed
 * each time as server.py does for a copy on your computer. A browser that can't keep a
 * folder (Firefox, Safari) hands over the files in it for that visit only, so the list is
 * remembered instead, and a copy kept of each recording opened: those open again without
 * the folder, and any other asks for it again.
 *
 * The browser hands over a "handle" to the folder, which only it can make, and which can
 * be stored; on a later visit it may ask again before letting the page read it.
 *
 * window.Replays = { can, takes, choose(), take(files), list(), file(f), keep(f, blob, spare), allow(), forget(), box }   (box: for missions.js)
 */
(function () {
  'use strict';
  const can = !!window.HOSTED && typeof window.showDirectoryPicker === 'function' && !!window.indexedDB;

  const takes = !!window.HOSTED && !window.EMBED && !can && !!window.indexedDB;
  const ROOM = 500 << 20, BIG = 200 << 20;   // the copies kept: this much in all, and none bigger than this

  // a database of its own: the game's is cleared when the game updates
  function box(mode, f) {
    return new Promise((yes, no) => {
      const o = indexedDB.open('after-action-folders', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('kv');
      o.onerror = () => no(o.error);
      o.onsuccess = () => {
        const tx = o.result.transaction('kv', mode), q = f(tx.objectStore('kv'));
        tx.oncomplete = () => { o.result.close(); yes(q.result); };
        tx.onabort = tx.onerror = () => { o.result.close(); no(tx.error); };
      };
    });
  }
  let dir;   // the folder: undefined until it's been looked for, null for none
  async function folder() {
    if (dir === undefined) dir = can ? (await box('readonly', (s) => s.get('replays')).catch(() => null)) || null : null;
    return dir;
  }
  // (from a click: the browser won't show its picker otherwise). False if it was called off
  async function choose() {
    let d;
    try { d = await window.showDirectoryPicker({ id: 'replays', startIn: 'documents', mode: 'read' }); }
    catch (e) { if (e.name === 'AbortError') return false; throw e; }
    dir = d;
    await box('readwrite', (s) => s.put(d, 'replays')).catch(() => null);   // (not kept: it's there for this visit)
    return true;
  }
  // the browser's own question, if it has one (from a click too): may the page read it?
  async function allow() { const d = await folder(); return !!d && (await d.requestPermission({ mode: 'read' })) === 'granted'; }
  // ---------- without handles ----------
  let given = new Map();   // the files handed over this visit: id -> File
  const same = (a, b) => a.name === b.name && a.size === b.size;
  const row = (f, where) => ({ id: '~' + where + '/' + f.name, name: f.name, folder: where, size: f.size, modified: f.lastModified / 1000, unfinished: /\.tmp\.acmi$/i.test(f.name) });
  const get = (k, d) => box('readonly', (s) => s.get(k)).then((v) => v || d, () => d);
  // The folder's files, from an <input webkitdirectory>. How many are recordings
  async function take(files) {
    const list = [], now = new Map(); let name = '';
    for (const f of files) {
      if (!isRec(f.name)) continue;
      const path = (f.webkitRelativePath || f.name).split('/').slice(0, -1); if (path.length > 2) continue;   // (as list())
      const r = row(f, path.join('/')); name = name || path[0] || ''; list.push(r); now.set(r.id, f);
    }
    if (!list.length) return 0;
    given = now;
    await box('readwrite', (s) => s.put({ name: name || 'YOUR FOLDER', list }, 'replayList')).catch(() => null);
    return list.length;
  }
  async function listTaken() {
    const l = await get('replayList', null), copies = await get('copies', []), all = l ? l.list.slice() : [];
    for (const c of copies) if (!all.some((r) => same(r, c))) all.push(c);   // (opened on its own, or gone from the folder since)
    return { folders: l ? [l.name] : [], name: l ? l.name : '', ask: false, gone: false, kept: { n: copies.length, size: copies.reduce((n, c) => n + c.size, 0) },
      recordings: all.map((r) => Object.assign({}, r, { copy: copies.some((c) => same(r, c)), away: !given.has(r.id) && !copies.some((c) => same(r, c)) })).sort((a, b) => b.modified - a.modified) };
  }
  // A recording's file, wherever it is: null if the folder has to be chosen again
  async function file(f) {
    if (f.handle) return f.handle.getFile();
    return given.get(f.id) || (f.copy && await get('copy:' + f.name + '|' + f.size, null)) || null;
  }
  // One that's been opened, kept for next time; the ones opened longest ago make room, but not
  // those in spare (names). False if it's too big, or the browser wouldn't
  async function keep(f, blob, spare = new Set()) {
    if (!takes || !isRec(f.name) || blob.size > BIG) return false;
    const key = (c) => 'copy:' + c.name + '|' + c.size, had = await get('copies', []), me = had.find((c) => same(c, f));
    const now = Object.assign(me || row({ name: f.name, size: f.size, lastModified: (f.modified || 0) * 1000 || f.lastModified || Date.now() }, f.folder || ''), { used: Date.now() });
    const list = had.filter((c) => c !== me).concat(now), out = [];
    let n = list.reduce((s, c) => s + c.size, 0);
    for (const c of list.slice().sort((a, b) => a.used - b.used)) if (n > ROOM && c !== now && !spare.has(c.name)) { n -= c.size; out.push(c); }
    if (n > ROOM && !me) return false;   // (all of it starred)
    return box('readwrite', (s) => { for (const c of out) s.delete(key(c)); if (!me) s.put(blob, key(now)); return s.put(list.filter((c) => !out.includes(c)), 'copies'); }).then(() => true, () => false);
  }
  async function forgetTaken() {
    given = new Map(); const copies = await get('copies', []);
    await box('readwrite', (s) => { for (const c of copies) s.delete('copy:' + c.name + '|' + c.size); s.delete('copies'); return s.delete('replayList'); }).catch(() => null);
  }
  async function forget() { if (takes) return forgetTaken(); dir = null; await box('readwrite', (s) => s.delete('replays')).catch(() => null); }

  const isRec = (n) => /\.acmi$/i.test(n) && !n.startsWith('.');
  // As /api/recordings gives them, each with its file's handle; those in folders just inside
  // it too (Tacview keeps some in Recordings). ask: the browser wants a click first
  async function list() {
    if (takes) return listTaken();
    const d = await folder(), out = { folders: d ? [d.name] : [], recordings: [], name: d ? d.name : '', ask: false, gone: false };
    if (!d) return out;
    if ((await d.queryPermission({ mode: 'read' })) !== 'granted') { out.ask = true; return out; }
    const found = [];
    const look = async (from, where, deeper) => {
      for await (const h of from.values()) {
        if (h.kind === 'file') { if (isRec(h.name)) found.push([h, where]); }
        else if (deeper) await look(h, where + '/' + h.name, false).catch(() => {});   // (one it can't read: the rest, then)
      }
    };
    try { await look(d, d.name, true); } catch (e) { out.gone = true; return out; }
    const all = await Promise.all(found.map(async ([handle, where]) => {
      try { const f = await handle.getFile(); return { id: '~' + where + '/' + f.name, name: f.name, folder: where, size: f.size, modified: f.lastModified / 1000, unfinished: /\.tmp\.acmi$/i.test(f.name), handle }; }
      catch (e) { return null; }   // (moved since)
    }));
    out.recordings = all.filter(Boolean).sort((a, b) => b.modified - a.modified);
    return out;
  }
  window.Replays = { can, takes, choose, take, list, file, keep, allow, forget, box };
})();
