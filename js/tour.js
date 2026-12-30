/* A short tour for someone new: a box round each control in turn and a note on what it
 * does, with BACK, NEXT and SKIP. It runs once, the first time the page opens with a
 * recording or the picker up, and again from the help panel (TAKE THE TOUR).
 *
 * window.Tour = { start(), maybe() }
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const KEY = 'aar.toured';
  const STEPS = [
    [null, 'WELCOME TO AFTER ACTION', 'A replay of a Nuclear Option fight, drawn on the game\'s own map. This tour takes a minute: NEXT to go on, SKIP to leave it (? brings it back).'],
    ['open', 'REPLAY', 'Go over a fight after it\'s flown: your Tacview recordings, newest first. Or drop an .acmi or .zip file anywhere on the page.'],
    ['map', 'THE MAP', 'Drag to move, wheel to zoom, right-drag to turn and tilt. Click a unit to pick it: its card shows what it is, its height, speed and heading, and the camera follows. Esc lets go.'],
    ['roster', 'WHO WAS THERE', 'Every aircraft by side. Click one to pick it; right-click to mark it as your squadron. AI units shot down drop off the list.'],
    ['bar', 'TIME', 'Play and pause (Space), drag along the timeline, and the marks on it are the kills. The buttons either side of play jump to the kill before or after.'],
    ['toolrail', 'THE TOOLS', 'Box-select, measure, draw lines and arrows, range rings, radar and visual ranges, the mission briefing, and the debrief. Delete removes a picked drawing; the bin clears them all.'],
    ['lookbtn', 'THE LOOK', 'The map\'s style: tactical, retro, flat and more. M steps through them.'],
    ['groundbtn', 'THE GROUND', 'Contours, a wireframe, or the game\'s own picture (that one needs your game folder). G steps through them.'],
    ['viewbtn', 'WHAT IT SHOWS', 'Labels, weapons, lock lines, the roster and the rest, on and off.'],
    ['sharebtn', 'SHARE', 'Save a picture of the map, or record a video.'],
    ['planbtn', 'PLAN', 'Plan a fight before it\'s flown: a mission or a blank map, units you place by side, type, height and heading. A short guide helps with the first one. REPLAY and PLAN switch between the two, each as you left it.'],
    ['helpbtn', 'KEYS AND SETTINGS', 'Help for whatever you\'re doing, every key, and settings like sensitivity. The tour starts again from there.'],
  ];
  let i = 0, box, tip, soon = 0;

  function shown(el) { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; }
  function steps() { return STEPS.filter(([id]) => !id || shown($(id))); }

  function draw() {
    const list = steps(), [id, head, text] = list[i];
    const el = id && $(id);
    tip.innerHTML = '<small>' + (i + 1) + ' / ' + list.length + '</small><h3>' + head + '</h3><p>' + text + '</p>' +
      '<div class="row"><button data-t="skip">SKIP</button><span></span>' + (i ? '<button data-t="back">BACK</button>' : '') +
      '<button data-t="next" class="on">' + (i === list.length - 1 ? 'DONE' : 'NEXT') + '</button></div>';
    if (!el || id === 'map') {   // the whole page: a note in the middle
      box.hidden = id !== 'map';
      if (id === 'map') { const r = { left: innerWidth * 0.3, top: innerHeight * 0.3, width: innerWidth * 0.4, height: innerHeight * 0.4 }; place(r); return; }
      tip.style.left = (innerWidth - tip.offsetWidth) / 2 + 'px'; tip.style.top = innerHeight * 0.35 + 'px';
      return;
    }
    box.hidden = false;
    place(el.getBoundingClientRect());
  }
  function place(r) {
    const pad = 6;
    Object.assign(box.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    const w = tip.offsetWidth || 360, h = tip.offsetHeight || 170;
    // beside it where there's room: below, above, right, left
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 14;
    if (y + h > innerHeight - 8) y = r.top - h - 14;
    if (y < 8) { y = Math.max(8, r.top + r.height / 2 - h / 2); x = r.right + 14 + w < innerWidth ? r.right + 14 : r.left - w - 14; }
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
    tip.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
  }
  function end() {
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* private mode */ }
    box.remove(); tip.remove(); box = tip = null;
    removeEventListener('keydown', keys, true); removeEventListener('resize', draw);
  }
  function go(d) { const n = steps().length; i += d; if (i >= n) end(); else { i = Math.max(0, i); draw(); } }
  function keys(e) {
    if (e.key === 'Escape') end(); else if (e.key === 'ArrowRight' || e.key === 'Enter') go(1); else if (e.key === 'ArrowLeft') go(-1); else return;
    e.preventDefault(); e.stopPropagation();
  }
  function start() {
    if (tip) return;
    if ($('help')) $('help').hidden = true;
    i = 0;
    box = document.createElement('div'); box.id = 'tourbox';
    tip = document.createElement('div'); tip.id = 'tourtip'; tip.className = 'panel';
    document.body.append(box, tip);
    tip.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; ({ skip: end, back: () => go(-1), next: () => go(1) })[b.dataset.t](); };
    addEventListener('keydown', keys, true); addEventListener('resize', draw);
    draw();
  }
  // the first time only: once a recording is up, so there's something to point at
  function maybe() { let seen = null; try { seen = localStorage.getItem(KEY); } catch (e) { /* private mode */ } if (!seen) { clearTimeout(soon); soon = setTimeout(start, 1200); } }
  // a plan opened: it's about replays, so it goes (or doesn't come)
  function stop() { clearTimeout(soon); if (tip) end(); }
  window.Tour = { start, maybe, stop };
})();
