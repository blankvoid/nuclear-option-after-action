/* Have you seen the Yellow Sign?
 *
 * CARCOSA isn't in the list of looks until it's been found, and its file isn't fetched until
 * then. Two ways to find it: once in a long while a town on the map is called Carcosa for a
 * few seconds, and that can be clicked; or the words are said, in a note, a plan's title or a
 * zone's name, or at the end of the page's address (#yellowsign).
 * Found once, it's kept for this browser. A briefing in somebody else's page that was sent in
 * it is shown in it, without its being found.
 *
 * index.html loads this among the looks, where CARCOSA's place in their order is.
 * window.Sign = { found(), init(app), heard(text), whisper(), forget() }   (the last two for the console)
 */
(function () {
  'use strict';
  const V = ((document.currentScript && document.currentScript.src) || '').split('?')[1], stamped = (f) => (V ? f + '?' + V : f);   // (the page's version: tools/stamp.py)
  const FILE = stamped('looks/carcosa.js'), WORDS = /\byellow\s*sign\b/i, HASH = /^#(the)?-?yellow-?sign$/i;
  const found = () => !window.EMBED && (!!Store.get('sign', false) || Store.get('look', '') === 'carcosa');
  // known already: loaded along with the rest, in its place
  if (found() || (window.EMBED && /&look=carcosa\b/.test(location.hash))) document.write('<script src="' + FILE + '"><\/script>');

  // its entry in the list, marked in each look's own way
  const mark = () => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = stamped('looks/carcosa.css'); document.head.appendChild(l); };
  if (found()) mark();

  let app = null, coming = false;
  const fetched = () => (Looks.LOOKS.carcosa ? Promise.resolve() : new Promise((yes, no) => {
    const s = document.createElement('script'); s.src = FILE; s.onload = yes; s.onerror = () => { s.remove(); no(new Error('CARCOSA didn\'t load')); }; document.head.appendChild(s);
  }));

  // The first time: what's on the screen yellows, a curtain comes down over it, and goes up on the look
  async function enter() {
    if (coming || found() || !app || !app.free()) return;
    coming = true;
    try { await fetched(); } catch (e) { console.warn(e); coming = false; return; }
    if (!app.free()) { coming = false; return; }   // (something else began meanwhile: another time)
    let on = false;
    const change = () => { if (on) return; on = true; Store.set('sign', true); mark(); app.wear('carcosa'); };
    Opening.start({ title: 'Carcosa', scene: 'carcosa.enter', cover: true, change, done: () => { change(); coming = false; app.wornIn(); } });
  }
  function heard(text) { if (WORDS.test(String(text || ''))) enter(); }

  // ---------- a town's name, for a few seconds ----------
  const EVERY = 60000, ODDS = 0.1, FADE = 700, STAYS = 7000;   // ms; how likely, each time
  let said = null;   // { i, t0, look, x, z }: which town, since when, the look it's written in
  function whisper() {
    if (said || !app || found() || !app.free()) return false;
    const towns = app.towns().map((t, i) => Object.assign({ i }, t)).filter((t) => (t.name || t.size === 'city') && clear(t));
    if (!towns.length) return false;
    const t = towns[Math.floor(Math.random() * towns.length)], look = app.look();
    said = { i: t.i, x: t.x, z: t.z, look, t0: performance.now() };
    look.called = (name, i) => {
      if (!said || i !== said.i) return { name };
      const s = performance.now() - said.t0, f = Math.min(s, 2 * FADE + STAYS + 2 * FADE - s) / FADE;   // out with the one, in with the other; and back
      return f < 1 ? { name, there: Math.max(0, 1 - f) } : { name: 'Carcosa', there: Math.min(1, f - 1) };
    };
    const step = () => {
      const s = performance.now() - said.t0, over = s > 4 * FADE + STAYS || app.look() !== said.look || found();
      if (over) { delete said.look.called; said = null; }
      app.redraw();
      if (!over) setTimeout(step, s < 2 * FADE || s > 2 * FADE + STAYS - 100 ? 60 : 100);
    };
    step();
    return true;
  }
  // in the open, not under a panel
  function clear(t) {
    const p = app.at(t);
    if (!p || p[0] < 90 || p[1] < 90 || p[0] > innerWidth - 90 || p[1] > innerHeight - 110) return false;
    return document.elementFromPoint(p[0], p[1]) === app.canvas();
  }
  // whether the pointer's on the name (which may be a little below its town, clear of another)
  function over(e) {
    if (!said || e.target !== app.canvas()) return false;
    const s = performance.now() - said.t0; if (s < 1.3 * FADE || s > 2.7 * FADE + STAYS) return false;
    const r = app.canvas().getBoundingClientRect(), p = app.at(said);
    return !!p && Math.abs(e.clientX - r.left - p[0]) < 70 && e.clientY - r.top > p[1] - 18 && e.clientY - r.top < p[1] + 44;
  }

  function init(a) {
    app = a;
    if (window.EMBED) return;
    addEventListener('click', (e) => { if (over(e)) { e.preventDefault(); e.stopImmediatePropagation(); enter(); } }, true);
    addEventListener('mousemove', (e) => { if (!e.buttons && over(e)) { app.canvas().style.cursor = 'pointer'; e.stopImmediatePropagation(); } }, true);
    // typed into anything on the page: once the typing has stopped
    let wait = 0;
    addEventListener('input', (e) => { const v = e.target && e.target.value; clearTimeout(wait); if (typeof v === 'string' && WORDS.test(v)) wait = setTimeout(() => heard(v), 1200); }, true);
    // in the address: once there's a map to bring it down over
    const asked = () => {
      if (!HASH.test(location.hash)) return;
      history.replaceState(null, '', location.pathname + location.search);
      let tries = 0; const go = () => { if (found()) app.wear('carcosa'); else if (app.free()) enter(); else if (tries++ < 120) setTimeout(go, 500); };
      go();
    };
    addEventListener('hashchange', asked); asked();
    setInterval(() => { if (!document.hidden && Math.random() < ODDS) whisper(); }, EVERY);
  }
  function forget() { for (const k of ['sign', 'carcosa.nights']) Store.del(k); if (Store.get('look', '') === 'carcosa') Store.del('look'); location.reload(); }

  window.Sign = { found, init, heard, whisper, forget };
})();
