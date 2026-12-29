/*
 * Emblems: the factions' and makers' marks, drawn as one-colour SVGs in emblems/, so
 * every look can tint them its own way (they take the colour of the text they sit in).
 *
 *   emblems/boscali.svg    Boscali Defense Force (BDF)
 *   emblems/primeva.svg    Primeva Armed Liberation Alliance (PALA)
 *   emblems/kramenka.svg   Kramenka Industries, who build the KR- aircraft
 *
 * A side is shown with its own; Kramenka's is for what Kramenka makes: its aircraft, and
 * the mission planner that the PALA look is. Only the paths' own shapes are read (d), so a
 * drawing's transforms have to be worked into them.
 */
(function () {
  const KEYS = ['boscali', 'primeva', 'kramenka'];
  const NAMES = { boscali: 'BOSCALI DEFENSE FORCE', primeva: 'PRIMEVA ARMED LIBERATION ALLIANCE', kramenka: 'KRAMENKA INDUSTRIES' };
  const SHORT = { boscali: 'BDF', primeva: 'PALA', kramenka: 'KRAMENKA' };
  // the recording's sides, as the game colours them
  const OF_SIDE = { violet: 'boscali', orange: 'primeva' };
  const marks = {};   // key: { viewBox, paths: [d] }
  const waiting = [];
  let done = false;

  async function load() {
    await Promise.all(KEYS.map(async (k) => {
      try {
        const r = await fetch('emblems/' + k + '.svg');
        if (!r.ok) return;
        const doc = new DOMParser().parseFromString(await r.text(), 'image/svg+xml'), svg = doc.querySelector('svg');
        if (!svg) return;
        const paths = [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')).filter(Boolean);
        if (paths.length) marks[k] = { viewBox: svg.getAttribute('viewBox') || '0 0 120 120', paths };
      } catch (e) { /* not drawn yet, or opened from the disk: no mark */ }
    }));
    done = true;
    for (const f of waiting.splice(0)) f();
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // The mark as inline SVG markup ('' if it isn't drawn), titled with its full name
  function html(k, cls) {
    const m = marks[k], name = NAMES[k];
    if (!m) return '';
    return '<svg class="emb' + (cls ? ' ' + cls : '') + '" viewBox="' + esc(m.viewBox) + '" fill="currentColor" role="img" aria-label="' + name + '"><title>' + name + '</title>' +
      m.paths.map((d) => '<path d="' + esc(d) + '"/>').join('') + '</svg>';
  }
  window.Emblems = {
    load, html, mark: (k) => marks[k] || null, has: (k) => !!marks[k],
    name: (k) => NAMES[k] || '', short: (k) => SHORT[k] || '',
    ofSide: (side) => OF_SIDE[side] || null,
    // run f once the marks are in (straight away if they are)
    ready: (f) => { if (done) f(); else waiting.push(f); },
  };
})();
