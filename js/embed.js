/* One briefing, shown in somebody else's page (an <iframe>), under the name REMOTE ACCESS: the address has the plan in it,
 * as a plan link does, but after #show=. Once started it plays by itself, with only FULL
 * SCREEN on it: a click goes on early. At the end the buttons come up, to step through it
 * and look round the map; there's nothing to change, and nothing's kept in their browser.
 *
 * It's drawn on the small maps in maps/ (tools/make_maps.js), so nobody needs the game.
 * &look=<name> after the plan is the look it was sent in, &ground=wire the wireframe rather
 * than contours. The game's own pictures of the ground are never in one.
 *
 * The page it's in keeps its own scrolling: a wheel, or one finger, goes past the map to it.
 * Ctrl and the wheel zooms, two fingers move it; full screen, it's all the map's.
 * A click picks a unit's squadron (again lets go), or on the empty map is the next step.
 *
 * window.Embed = { start(app) -> Promise, moved(), tap(e, unit), passes(wheel event), foot(), code(link, title, look, ground), address(link, look, ground) }
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const HASH = location.hash, [PLAN, ...REST] = HASH.split('&'), asked = new URLSearchParams(REST.join('&'));

  // ---------- making one (EXPORT) ----------
  const address = (link, look, ground) => link.replace('#plan=', '#show=') + (look && look !== 'tactical' ? '&look=' + look : '') + (ground === 'wire' ? '&ground=wire' : '');
  const code = (link, title, look, ground) => '<iframe src="' + esc(address(link, look, ground)) + '" title="' + esc(title) + '" allow="fullscreen" loading="lazy" style="width:100%;aspect-ratio:16/9;min-height:420px;border:0"></iframe>';

  const PLAY = '▶<span> PLAY</span>', FULL = '<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true"><path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span>FULL SCREEN</span>';

  // ---------- showing one ----------
  if (window.EMBED) {
    document.body.classList.add('embed');
    // the look it was sent in, whichever side it's for
    const look = Looks.LOOKS[asked.get('look')] ? asked.get('look') : 'tactical';
    Store.set('look', look); Store.set('sideLooks', { violet: look, orange: look }); Store.set('planGuided', true);
    Store.set('ground', asked.get('ground') === 'wire' ? 'wire' : 'contour');
    addEventListener('hashchange', () => location.reload());
  }
  let app = null, playing = 0, full = '', low = 0, tip = null, plan = null, first = false, seen = true;   // (first: its first time through; seen: scrolled to, in the page it's in)
  // how long step i is held, playing: longer with more to read (its notes too, if they're up)
  const stay = (s, notes) => STILL + PER_LETTER * ((s.title || '') + (notes || '')).length;   // (notes: what else there is to read)
  const STILL = 2500, PER_LETTER = 45;   // ms a step is held while it plays: and longer to read a longer title

  async function start(a) {
    app = a;
    const box = document.createElement('div'); box.id = 'emstart'; box.innerHTML = '<div class="panel"><small>REMOTE ACCESS</small><p>CONNECTING…</p></div>'; document.body.appendChild(box);
    const sorry = (why) => { box.innerHTML = '<div class="panel"><small>REMOTE ACCESS</small><h2>THIS BRIEFING DIDN\'T OPEN</h2><p>' + esc(why) + '</p></div>'; };
    let p;
    try { p = await PlanLink.read(PLAN.replace('#show=', '#plan=')); }
    catch (e) { console.warn('Embed:', e); sorry('Part of its address may be missing. Whoever put it here can copy the embed code again.'); return; }
    try { if (!await Game.simple(p.map)) { sorry('It\'s on a map that isn\'t built in yet.'); return; } }
    catch (e) { console.warn('Embed:', e); sorry('Its map couldn\'t be fetched. Try loading the page again.'); return; }
    full = location.pathname + PLAN.replace('#show=', '#plan=');
    plan = p; manners(); addEventListener('fullscreenchange', manners);
    const n = p.steps.length, map = (Game.mapFor(p.map) || {}).name || '';
    // everywhere anything in it goes: units, drawings and what's highlighted
    const all = p.tokens.flatMap((t) => [[t.lon, t.lat], ...Object.values(t.keys || {}).filter((k) => k.lon !== undefined && k.lat !== undefined).map((k) => [k.lon, k.lat])]).concat(p.lines.flatMap((L) => L.pts));
    await Plan.show(p, () => fill(all.concat(Plan.litPlaces())));
    history.replaceState(null, '', location.pathname + HASH);   // (opening a plan takes it off: loaded again, the page should show it again)
    bar(p);
    box.innerHTML = '<div class="panel"><small>REMOTE ACCESS' + (map ? ' · ' + esc(map) : '') + '</small><h2></h2><p>' + (n > 1 ? 'BRIEFING IN ' + n + ' STEPS' : 'BRIEFING') + '</p><button class="btn go">START BRIEFING</button></div>';
    box.querySelector('h2').textContent = p.title.toUpperCase();
    box.querySelector('.go').onclick = () => { box.remove(); $('embar').hidden = false; first = n > 1; document.body.classList.toggle('first', first); Plan.present(); moved(); goOn(); told(); };
    hover();
    new IntersectionObserver((l) => { seen = l[l.length - 1].intersectionRatio >= 0.25; }, { threshold: 0.25 }).observe(document.documentElement);
  }

  // The whole of it, as big as this window will take (a frame in a page is often a small one),
  // clear of the title above and the caption and buttons below. A tilted map isn't seen
  // evenly, so it's looked at, and put right, a few times over
  function fill(all) {
    if (!all.length) return;
    const lon = all.map((c) => c[0]), lat = all.map((c) => c[1]), w = Math.min(...lon) - 0.02, e = Math.max(...lon) + 0.02, s = Math.min(...lat) - 0.02, n = Math.max(...lat) + 0.02;
    const m = app.map, box = m.getContainer(), W = box.clientWidth, H = box.clientHeight, x0 = W * 0.04, x1 = W * 0.96, y0 = H * 0.13, y1 = H - Math.max(110, H * 0.17);
    for (let k = 0; k < 8 && y1 > y0; k++) {
      const q = [[w, s], [e, s], [e, n], [w, n]].map((c) => m.project(c)), xs = q.map((a) => a.x), ys = q.map((a) => a.y), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
      const c = m.unproject([W / 2 + (l + r - x0 - x1) / 2, H / 2 + (t + b - y0 - y1) / 2]), by = Math.max((r - l) / (x1 - x0), (b - t) / (y1 - y0));
      m.jumpTo({ center: c, zoom: m.getZoom() - Math.max(-0.5, Math.min(1.5, Math.log2(Math.max(by, 0.01)))) });
    }
  }

  // Whose the wheel and one finger are: the page's, but for full screen
  const manners = () => { const g = app.map.cooperativeGestures; if (document.fullscreenElement) g.disable(); else g.enable(); };
  function passes(e) { const g = app && app.map.cooperativeGestures; return !!g && g.isEnabled() && !e.ctrlKey && !g.isBypassed(e); }

  // The controls: the steps, playing it by itself, and the way back from a look round
  function bar(p) {
    const el = document.createElement('nav'); el.id = 'embar'; el.hidden = true;
    const b = (id, text, title, more) => '<button id="' + id + '" title="' + title + '"' + (more || '') + '>' + text + '</button>';
    el.innerHTML = b('em-prev', '◀', 'The step before (←)', ' aria-label="The step before"') + b('em-play', PLAY, 'Go through the steps by itself') + b('em-next', 'NEXT ▶', 'The next step (→ or Space)') +
      '<select id="em-step" aria-label="Step" title="Go to a step"></select><span class="gap"></span><span id="em-more">' + b('em-notes', 'NOTES', 'Show or hide the notes', ' hidden') + b('em-ground', '', 'How the ground is drawn: contours or a wireframe') + b('em-view', 'RESET VIEW', 'Back to where the briefing looks from, after a look round') +
      '<a class="btn" id="em-open" target="_blank" rel="noopener" title="Your own copy of this plan, in the full app">OPEN IN AFTER ACTION ↗</a></span>' +
      (document.fullscreenEnabled ? b('em-full', FULL, 'Fill the screen (Esc comes back)', ' aria-label="Full screen"') : '') + b('em-dots', '•••', 'More', ' aria-label="More" aria-expanded="false"');
    document.body.appendChild(el);
    new ResizeObserver(() => { low = el.offsetHeight; }).observe(el);
    // (in a small frame, what's wanted less is behind •••)
    const more = (on) => { $('em-more').classList.toggle('up', on); $('em-dots').setAttribute('aria-expanded', String(on)); };
    $('em-dots').onclick = () => more(!$('em-more').classList.contains('up'));
    addEventListener('pointerdown', (e) => { if (!e.target.closest('#em-more, #em-dots')) more(false); }, true);
    $('em-more').addEventListener('click', () => more(false));
    if (p.steps.some((s) => s.notes || (p.brief && (s.lit || s.ties)))) {
      const n = $('em-notes'); n.hidden = false; n.classList.add('on');
      n.onclick = () => { Plan.noNotes(n.classList.contains('on')); n.classList.toggle('on'); };
    }
    p.steps.forEach((s, i) => { const o = document.createElement('option'); o.value = i; o.textContent = (i + 1) + ' / ' + p.steps.length + (s.title || s.phase ? ' · ' + (s.title || s.phase).toUpperCase() : ''); $('em-step').appendChild(o); });
    $('em-open').href = full;
    const go = (i, smooth) => { stop(); Plan.toStep(i, smooth); moved(); };
    $('em-prev').onclick = () => go(Plan.at() - (Plan.ended() || Plan.roaming() ? 0 : 1), false);   // (from the end, back to the last)
    $('em-next').onclick = () => { stop(); Plan.onward(); moved(); };
    $('em-step').onchange = (e) => { go(+e.target.value, false); e.target.blur(); };
    $('em-view').onclick = () => { stop(); hush(); Plan.lookBack(); };
    const ground = () => { $('em-ground').textContent = app.ground() === 'wire' ? 'WIREFRAME' : 'CONTOURS'; }; ground();
    $('em-ground').onclick = () => { app.setGround(app.ground() === 'wire' ? 'contour' : 'wire'); ground(); };
    $('em-play').onclick = () => { if (playing) stop(); else play(p); };
    if ($('em-full')) {
      $('em-full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); };
      addEventListener('fullscreenchange', () => { $('em-full').querySelector('span').textContent = document.fullscreenElement ? 'EXIT FULL SCREEN' : 'FULL SCREEN'; });
    }
    if (p.steps.length < 2) for (const id of ['em-prev', 'em-play', 'em-next', 'em-step']) $(id).hidden = true;
    for (const x of el.querySelectorAll('button')) x.addEventListener('click', () => x.blur());   // (so Space steps on, rather than pressing it again)
  }
  function stop() { playing = 0; if ($('em-play')) $('em-play').innerHTML = PLAY; }
  // The first time through goes on playing, whatever's clicked or pressed on the way
  function goOn() { if (first) play(plan, true); }
  async function play(p, here) {   // (here: from this step, even the last)
    const me = playing = performance.now() || 1, wait = (ms) => new Promise((r) => setTimeout(r, ms)), on = () => playing === me;
    $('em-play').innerHTML = '❚❚<span> PAUSE</span>';
    // (time out of sight isn't time to read)
    const hold = async (ms) => { for (let t = performance.now(); on() && ms > 0;) { await wait(100); const now = performance.now(); if (seen && !document.hidden) ms -= now - t; t = now; } };
    if (!here && Plan.at() >= p.steps.length - 1) Plan.toStep(0, false);
    while (on()) {
      while (on() && (Plan.moving() || Opening.titled())) await wait(50);
      const i = Plan.at();
      if (!on()) break;
      await hold(stay(p.steps[i], Plan.toRead(i)));
      if (!on()) break;
      if (i >= p.steps.length - 1) { Plan.onward(); moved(); break; }
      Plan.toStep(i + 1, true); moved();
    }
    if (on()) stop();
  }
  // the step on screen changed, by a button, a key or itself
  function moved() {
    const s = $('em-step'); if (!s || !app) return;
    if (first && (Plan.ended() || Plan.roaming())) { first = false; document.body.classList.remove('first'); }   // (been through it: the buttons, from now on)
    hush(); if (Plan.at() || Plan.ended() || Plan.roaming()) hint(false);
    const i = Plan.at(); s.value = i; $('em-prev').disabled = i <= 0; $('em-next').disabled = Plan.roaming(); $('em-next').textContent = Plan.ended() || Plan.roaming() ? 'FREE LOOK' : 'NEXT ▶';
  }
  // What a unit is, with the pointer on it (or a finger's tap)
  const hush = () => { if (tip) tip.hidden = true; };   // (the step's changing: it's no longer there)
  function name(e, u) {
    if (!tip) return;
    tip.hidden = !u; if (!u) return;
    const is = app.shownName(u) || u.name, call = u.planTok && u.planTok.label;
    tip.textContent = (call && call !== is ? call + ' · ' : '') + is;
    tip.style.left = Math.max(4, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)) + 'px'; tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 8) + 'px';
  }
  function hover() {
    tip = document.createElement('div'); tip.id = 'emtip'; tip.className = 'panel'; tip.hidden = true; document.body.appendChild(tip);
    const c = app.map.getCanvas();
    c.addEventListener('mousemove', (e) => name(e, e.buttons || !Plan.presenting() || Opening.titled() || Plan.ended() ? null : app.unitAt(e)));
    c.addEventListener('mouseleave', hush);
  }
  // A click on the map that wasn't a drag (plan.js): a unit's squadron, or on to the next step.
  // One that's in no squadron says what it is, and that's all
  function tap(e, unit) {
    if (Plan.ended()) { stop(); Plan.onward(); moved(); return; }   // (a free look; there, clicks are plan.js's)
    if (unit && !Opening.titled()) { app.tapSquad(unit); name(e, unit); hint(false); return; }
    stop(); Plan.onward(); moved(); goOn();
  }
  // What a click does, said at the start for a few seconds
  let hinted = 0;
  function hint(on) { const el = $('emhint'); if (el) el.classList.toggle('gone', !on); clearTimeout(hinted); }
  async function told() {
    const el = document.createElement('div'); el.id = 'emhint'; el.className = 'panel gone';
    const does = [plan.steps.length > 1 && (matchMedia('(hover: none)').matches ? 'TAP' : 'CLICK') + (first ? ' THE MAP TO SKIP AHEAD' : ' THE MAP FOR THE NEXT STEP'), app.squads() && 'A UNIT FOR ITS SQUADRON'].filter(Boolean); if (!does.length) return;
    el.textContent = does.join(' · '); document.body.appendChild(el);
    while (Opening.on() || Opening.titled()) await new Promise((r) => setTimeout(r, 100));
    if (Plan.at()) return;
    const n = $('plnotes'); if (n && n.offsetHeight) el.style.top = n.offsetTop + n.offsetHeight + 8 + 'px';   // (under the notes, if there are some)
    hint(true); hinted = setTimeout(() => hint(false), 7000);
  }
  window.Embed = { start, moved: () => { if (window.EMBED) { moved(); goOn(); } }, stop, tap, passes, foot: () => low, stay, code, address, wear: (a) => { app = a; } };   // (wear: for the tests)
})();
