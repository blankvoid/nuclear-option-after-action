/* How long a briefing that plays by itself stays at a step, and the bar that shows it going.
 *
 * The bar's a small canvas under the caption, drawn each look's own way (STYLES), so a video
 * can have the same one. Nobody's hurried: it's there while a step is held, and not on the way
 * to the next, or when you step through it yourself.
 *
 * window.Hold = { stay(title, more) -> ms, show(f, look, under), hide(), canvas(), STYLES }
 */
(function () {
  'use strict';
  const STILL = 1800, PER_LETTER = 30, W = 240, H = 10;   // ms: to look at the map, and for each letter there is to read
  const stay = (title, more) => STILL + PER_LETTER * ((title || '') + (more || '')).length;

  // Each: f of the bar gone (0 to 1), on g, w by h; c: the look's colours { ui, hi, dim, sel, bg }
  const box = (g, col, x, y, w, h) => { if (w > 0) { g.fillStyle = col; g.fillRect(x, y, w, h); } };
  const path = (g, pts) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); };
  // n shapes in a row, filled as it goes: the one it's at in part
  const row = (g, n, w, h, f, c, shape) => {
    for (const [col, to] of [[c.dim, 1], [c.sel, f]]) {
      g.save(); g.beginPath(); g.rect(0, 0, w * to, h); g.clip(); g.fillStyle = col; g.globalAlpha = col === c.dim ? 0.55 : 1;
      for (let i = 0; i < n; i++) { shape(i * w / n, w / n, i); g.closePath(); g.fill(); }
      g.restore();
    }
  };
  const STYLES = {
    // a gauge between brackets, with a mark at its head
    tactical(g, w, h, f, c) {
      g.strokeStyle = c.ui; g.lineWidth = 1; path(g, [[4, 0.5], [0.5, 0.5], [0.5, h - 0.5], [4, h - 0.5]]); g.stroke(); path(g, [[w - 4, 0.5], [w - 0.5, 0.5], [w - 0.5, h - 0.5], [w - 4, h - 0.5]]); g.stroke();
      box(g, c.dim, 5, h / 2 - 0.5, w - 10, 1); box(g, c.sel, 5, h / 2 - 1.5, (w - 10) * f, 3); box(g, c.hi, 4 + (w - 10) * f, 1.5, 2, h - 3);
    },
    // cells of the terminal's screen, lit one at a time
    retro(g, w, h, f, c) { const n = 24, on = Math.floor(f * n + 0.001); for (let i = 0; i < n; i++) { g.globalAlpha = i < on ? 1 : 0.35; box(g, i < on ? c.hi : c.dim, i * w / n + 1, 1, w / n - 3, h - 2); } g.globalAlpha = 1; },
    // shaded in by hand, between two ruled lines
    casefile(g, w, h, f, c) {
      box(g, c.ui, 0, 0, w, 1); box(g, c.ui, 0, h - 1, w, 1); g.strokeStyle = c.hi; g.lineWidth = 1.3;
      for (let x = 2, i = 0; x < w * f; x += 4, i++) { const j = ((i * 37) % 7) / 4 - 0.8; path(g, [[x + j, h - 1.5], [x + 5 - j * 0.6, 1.5]]); g.stroke(); }
    },
    // the relief's embers: brightest where it's burning
    slab(g, w, h, f, c) {
      box(g, c.dim, 0, h / 2 - 0.5, w, 1); if (f <= 0) return;
      const q = g.createLinearGradient(0, 0, w * f, 0); q.addColorStop(0, 'rgba(255, 110, 40, .15)'); q.addColorStop(0.8, '#ff7a2c'); q.addColorStop(1, '#ffd9a0'); box(g, q, 0, h / 2 - 1.5, w * f, 3);
      g.fillStyle = '#ffe9c8'; g.beginPath(); g.arc(Math.max(3, Math.min(w - 3, w * f)), h / 2, 2.6, 0, Math.PI * 2); g.fill();
    },
    // a scale, and a pointer along it
    fusion(g, w, h, f, c) {
      for (let i = 0; i <= 20; i++) box(g, i / 20 <= f ? c.hi : c.dim, i * (w - 1) / 20, i % 5 ? h - 4 : h - 7, 1, i % 5 ? 4 : 7);
      const x = Math.max(4, Math.min(w - 4, w * f)); g.fillStyle = c.sel; path(g, [[x - 4, 0], [x + 4, 0], [x, 5]]); g.closePath(); g.fill();
    },
    // a plain block
    flat(g, w, h, f, c) { g.globalAlpha = 0.4; box(g, c.dim, 0, 2, w, h - 4); g.globalAlpha = 1; box(g, c.sel, 0, 2, w * f, h - 4); },
    // a rounded one
    colour(g, w, h, f, c) {
      const pill = (col, len) => { g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = 5; path(g, [[3, h / 2], [Math.max(3.01, len - 3), h / 2]]); g.stroke(); };
      g.globalAlpha = 0.45; pill(c.dim, w); g.globalAlpha = 1; pill(c.sel, w * f);
    },
    // chevrons, on toward the next step
    bdf(g, w, h, f, c) { row(g, 16, w, h, f, c, (x, s) => path(g, [[x, 1], [x + s - 7, 1], [x + s - 3, h / 2], [x + s - 7, h - 1], [x, h - 1], [x + 4, h / 2]])); },
    // its badge's triangles
    pala(g, w, h, f, c) { row(g, 20, w, h, f, c, (x, s, i) => path(g, i % 2 ? [[x, h - 1], [x + s - 1, h - 1], [x + s / 2, 1]] : [[x, 1], [x + s - 1, 1], [x + s / 2, h - 1]])); },
    // a line ruled across the programme, and a star that crosses it
    carcosa(g, w, h, f, c) {
      box(g, c.dim, 0, h / 2 - 0.5, w, 1); box(g, c.hi, 0, h / 2 - 1, w * f, 2);
      const x = Math.max(5, Math.min(w - 5, w * f)); g.fillStyle = '#b8860b'; path(g, Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 2 : 5; return [x + r * Math.cos(a), h / 2 + r * Math.sin(a)]; })); g.closePath(); g.fill();
    },
  };

  let cv = null;
  function show(f, look, under) {   // under: the caption it stays beneath, wherever that has moved to
    if (!cv) { cv = document.createElement('canvas'); cv.id = 'plhold'; cv.hidden = true; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv); }
    const k = Math.max(1, Math.min(3, window.devicePixelRatio || 1)) * 1.5;   // (it's shown larger on a big screen)
    if (cv.width !== Math.round(W * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
    const s = getComputedStyle(document.body), v = (n) => s.getPropertyValue(n).trim(), g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1;
    (STYLES[look] || STYLES.flat)(g, W, H, Math.max(0, Math.min(1, f)), { ui: v('--ui'), hi: v('--ui-hi'), dim: v('--dim'), sel: v('--sel') || v('--ui-hi'), bg: v('--bg') });
    cv.style.left = (under && under.style.left) || ''; cv.hidden = false;
  }
  const hide = () => { if (cv) cv.hidden = true; };
  window.Hold = { stay, show, hide, canvas: () => (cv && !cv.hidden ? cv : null), STYLES, PER_LETTER };
})();
