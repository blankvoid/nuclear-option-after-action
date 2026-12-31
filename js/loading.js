/* The box that says something's still loading: what, how far along, and a bar that moves.
 *
 * Reading a long recording or drawing the map can hold the page still for up to a second at
 * a time. The bar's own movement is all transforms, which the browser goes on with by itself
 * meanwhile, so it doesn't look stuck. Anything over in a moment never shows it.
 *
 * What's loading goes by a name ('rec', 'ground', ...): the box is up until each is done.
 *
 * window.Loading = { step(name, words, about, share), painted(sure) -> Promise, done(name), clear(), words(text) }
 */
(function () {
  'use strict';
  const WAIT = 250, STAY = 500, FADE = 220;   // ms: before it shows; how long it's up at least; its going
  const $ = (id) => document.getElementById(id), on = new Set();
  let since = 0, shown = 0, wait = 0, going = 0;
  function show() {
    clearTimeout(wait); clearTimeout(going); wait = going = 0;
    const el = $('loading');
    if (!el || window.EMBED || !on.size) return;   // (an embedded briefing has a card of its own up)
    if (!shown) shown = performance.now();
    el.hidden = false; el.classList.remove('off'); document.body.classList.add('loading');
  }
  // words: what's being done; about: to what; share: how much of it is, 0 to 1, if that's known
  function step(name, words, about, share) {
    if (!on.size && !shown) since = performance.now();
    on.add(name);
    const el = $('loading'); if (!el) return;
    const known = Number.isFinite(share);
    $('ld-what').textContent = words.replace(/…$/, ''); $('ld-about').textContent = about || '';
    $('ld-share').textContent = known ? Math.round(share * 100) + '%' : '';
    el.classList.toggle('known', known); $('ld-fill').style.transform = known ? 'scaleX(' + Math.max(0, Math.min(1, share)) + ')' : '';
    if (shown || performance.now() - since > WAIT) show();
    else if (!wait) wait = setTimeout(show, WAIT);
  }
  // Before something that will hold the page still: the box as it is now is on the screen once
  // this is over. sure: it's long enough to put the box up for, if it isn't yet
  function painted(sure) {
    if (sure && on.size) show();
    if (!shown) return new Promise((r) => setTimeout(r, 0));
    return new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); })); });   // (a tab that's not in front has no frames)
  }
  function done(name) {
    if (!on.delete(name) || on.size) return;
    clearTimeout(wait); wait = 0;
    if (!shown) return;
    const el = $('loading');
    clearTimeout(going);
    going = setTimeout(() => {
      el.classList.add('off'); document.body.classList.remove('loading');
      going = setTimeout(() => { el.hidden = true; shown = going = 0; }, FADE);
    }, Math.max(0, STAY - (performance.now() - shown)));
  }
  function clear() { for (const n of [...on]) done(n); }
  // The look's own words over it
  function words(text) { const el = $('ld-kick'); if (el) el.textContent = text || 'LOADING'; }
  // Whatever goes wrong, it doesn't stay up over the map
  if (window.addEventListener) for (const e of ['error', 'unhandledrejection']) window.addEventListener(e, clear);
  window.Loading = { step, painted, done, clear, words };
})();
