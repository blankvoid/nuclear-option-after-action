/* A question over the page: a line to type, or yes and no. The browser's own boxes
 * (prompt, confirm) are refused in some places, an app's web pane or an embedded page, and
 * then answer "cancelled" without a word: a bookmark that never was. This one's ours.
 *
 * window.Ask = {
 *   text(question, was, { ok, max }) -> Promise of what was typed, or null if it was called off
 *   yes(question, ok) -> Promise of true or false; ok is the button's word (DELETE)
 *   copy(what, text) -> shows text to copy by hand, for when the clipboard's refused
 * }
 */
(function () {
  'use strict';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  let up = null;   // the one that's open: another asked over it calls it off

  function box(question, field, ok, cancel, answer) {
    if (up) up();
    return new Promise((done) => {
      const d = el('dialog', 'panel ask'), p = el('p', '', question), row = el('div', 'row');
      p.id = 'askq'; d.setAttribute('aria-labelledby', 'askq');
      const yes = el('button', 'btn on', ok), no = cancel && el('button', 'btn', cancel);
      yes.type = 'button'; if (no) no.type = 'button';
      const end = (v) => { if (up !== off) return; up = null; d.close(); d.remove(); done(v); };
      const off = () => end(answer(false));
      yes.onclick = () => end(answer(true));
      if (no) no.onclick = off;
      d.addEventListener('cancel', (e) => { e.preventDefault(); off(); });   // Esc
      // its keys are its own: a space typed in it doesn't play the replay
      d.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); off(); }
        else if (e.key === 'Enter' && e.target === field && !e.isComposing) { e.preventDefault(); yes.click(); }
      });
      if (no) row.append(no);
      row.append(yes);
      d.append(p); if (field) d.append(field);
      d.append(row); document.body.append(d);
      up = off;
      d.showModal();
      if (field) { field.focus(); field.select(); } else yes.focus();
    });
  }
  function line(value, max) {
    const f = el('input'); f.type = 'text'; f.value = value || ''; f.autocomplete = 'off';
    if (max) f.maxLength = max;
    f.setAttribute('aria-labelledby', 'askq');
    return f;
  }
  const text = (question, was, o = {}) => { const f = line(was, o.max); return box(question, f, o.ok || 'SAVE', 'CANCEL', (y) => (y ? f.value : null)); };
  const yes = (question, ok) => box(question, null, ok || 'OK', 'CANCEL', (y) => y);
  const copy = (what, t) => { const f = line(t); f.readOnly = true; return box(what, f, 'DONE', null, () => true); };
  window.Ask = { text, yes, copy };
})();
