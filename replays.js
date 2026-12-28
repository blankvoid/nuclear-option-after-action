/* On a website, the folder your recordings are in, remembered: chosen once, then listed
 * each time as server.py does for a copy on your computer. A browser that can't keep a
 * folder (Firefox, Safari) opens recordings one by one instead.
 *
 * The browser hands over a "handle" to the folder, which only it can make, and which can
 * be stored; on a later visit it may ask again before letting the page read it.
 *
 * window.Replays = { can, choose(), list(), allow(), forget(), box }   (box: for missions.js)
 */
(function () {
  'use strict';
  const can = !!window.HOSTED && typeof window.showDirectoryPicker === 'function' && !!window.indexedDB;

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
  async function forget() { dir = null; await box('readwrite', (s) => s.delete('replays')).catch(() => null); }

  const isRec = (n) => /\.acmi$/i.test(n) && !n.startsWith('.');
  // As /api/recordings gives them, each with its file's handle; those in folders just inside
  // it too (Tacview keeps some in Recordings). ask: the browser wants a click first
  async function list() {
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
  window.Replays = { can, choose, list, allow, forget, box };
})();
