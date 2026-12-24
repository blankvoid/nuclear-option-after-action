/* What the browser keeps for After Action: settings, plans, drawings, bookmarks, each
 * under "aar.<name>". When the browser won't keep something (its storage is full, or
 * switched off), it's held here for as long as the page is open, so what's on screen
 * isn't lost at the next edit, and full(name) is told.
 *
 * window.Store = { get(name, otherwise), set(name, value) -> kept?, del(name), names(), full }
 * window.HOSTED: whether this is a website, rather than someone's own copy
 * window.EMBED: one briefing, shown in somebody else's page (embed.js): nothing's kept
 */
(function () {
  'use strict';
  const held = new Map();   // name: its JSON, when the browser wouldn't take it
  const EMBED = window.EMBED = String(location.hash || '').startsWith('#show=');
  const Store = {
    get(k, d) {
      try { const v = held.has(k) ? held.get(k) : EMBED ? null : localStorage.getItem('aar.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set(k, v) {
      const s = JSON.stringify(v);
      if (EMBED) { held.set(k, s); return true; }
      try { localStorage.setItem('aar.' + k, s); held.delete(k); return true; }
      catch (e) { held.set(k, s); if (Store.full) Store.full(k); return false; }
    },
    del(k) { held.delete(k); if (EMBED) return; try { localStorage.removeItem('aar.' + k); } catch (e) { /* nothing kept */ } },
    names() {
      const out = new Set(held.keys());
      if (EMBED) return [...out];
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('aar.')) out.add(k.slice(4)); } } catch (e) { /* none kept */ }
      return [...out];
    },
    full: null,
  };
  window.Store = Store;
  // on a website, with no server.py behind it: nothing can find the game, the recordings or
  // the missions, so it isn't asked. (On this computer, or opened as a file, it may be there)
  window.HOSTED = EMBED || /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
})();
