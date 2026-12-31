/* What the list of recordings and the list of plans share: finding by words in any order,
 * dates too, and the keyboard.
 *
 * window.Lists = { match(q, name, when), days(date), since(date), keys(box, find, rows), reach(box, rows) }
 */
(function () {
  'use strict';
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Every word of q somewhere in the name, or starting a word of when: "cold front 28 dec". A
  // number is a whole one (5 finds 05. Furball and the 5th, not 15 or 2025)
  function match(q, name, when = '') {
    const n = String(name).toLowerCase(), w = ' ' + String(when).toLowerCase().replace(/,/g, ' ');
    return q.toLowerCase().split(/[\s,]+/).filter(Boolean).every((x) => {
      if (/^\d{1,2}$/.test(x)) { const whole = '0*' + esc(x.replace(/^0(?=\d)/, '')) + '(?!\\d)'; return new RegExp('(^|\\D)' + whole).test(n) || new RegExp('\\s' + whole + '(?!:)').test(w); }
      return n.includes(x) || w.includes(' ' + x);
    });
  }
  // A date in the words it might be looked for by
  function days(d) {
    if (!d || isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0'), say = (o) => d.toLocaleDateString(undefined, o), ago = since(d);
    return [d.getDate(), say({ month: 'long' }), say({ month: 'short' }), d.getFullYear(), say({ weekday: 'long' }), d.toLocaleDateString(), p(d.getHours()) + ':' + p(d.getMinutes()), ago === 0 ? 'today' : ago === 1 ? 'yesterday' : ''].join(' ');
  }
  // how many days ago, by the calendar
  function since(d) { const a = new Date(), day = (x) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()); return Math.round((day(a) - day(d)) / 864e5); }

  // The rows Tab can get to: one, and the arrows do the rest (hundreds would be a long way to Tab)
  const seen = (box, rows) => [...box.querySelectorAll(rows)].filter((x) => x.offsetParent && !x.closest('details:not([open])'));
  function reach(box, rows) {
    const all = seen(box, rows), at = all.find((x) => x.classList.contains('open')) || all[0];
    for (const x of box.querySelectorAll(rows)) if (x.tagName === 'LI') x.tabIndex = x === at ? 0 : -1;
  }
  // Up and Down through the rows, from the search and back to it; Enter opens one; a letter goes
  // back to searching
  function keys(box, find, rows) {
    const to = (x) => { x.focus({ preventScroll: true }); x.scrollIntoView({ block: 'nearest' }); };
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || !box.offsetParent) return;
      e.stopPropagation();   // (not the map's as well: the arrows wind the replay there)
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const f = find(), all = seen(box, rows), row = e.target.closest(rows), i = all.indexOf(row);
      if (e.target === f) {
        if (e.key === 'ArrowDown' && all.length) { e.preventDefault(); to(all[0]); }
        else if (e.key === 'Enter' && f.value.trim()) { e.preventDefault(); if (all.length === 1) all[0].click(); else if (all.length) to(all[0]); }
        return;
      }
      if (!row) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); const next = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) to(next); else if (i === 0 && f && f.offsetParent) { to(f); f.select(); }
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {   // (to a row's own buttons, and back)
        const at = [row, ...row.querySelectorAll('button')], next = at[at.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1)];
        e.preventDefault(); if (next) next.focus({ preventScroll: true });
      } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); to(all[e.key === 'Home' ? 0 : all.length - 1]); }
      else if (e.target === row && row.tagName === 'LI' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); row.click(); }
      else if (f && f.offsetParent && e.key.length === 1 && e.key !== ' ') { f.focus(); f.select(); }   // (the letter lands in it)
    });
  }
  window.Lists = { match, days, since, keys, reach };
})();
