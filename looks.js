/* The looks, after the Briefing Theatre's styles: the same colours, type, tilt and
 * screen effects, with each one's own way of drawing the ground from the map's layers
 * (see game.js). Changing look recolours the layers, so it takes a moment, not a
 * rebuild.
 *
 * window.Looks = { ORDER, get(key), paint(layers, look) -> canvas }
 */
(function () {
  'use strict';

  // Players are drawn in the side colours; AI units in a muted shade of them, faded
  // toward the background (ai: picks one by hand where that isn't right), so the few
  // players stand out from the hundreds of vehicles. selected: the picked unit's colour.
  // ui: the screen's colours; side: friendly, hostile and the rest; land and sea: colour
  // ramps (land by the map picture's brightness, sea by depth); coast and glow: the shore
  const LOOKS = {
    tactical: {
      name: 'TACTICAL', era: 'TILTED HOLO TABLE // CRIMSON', pitch: 55, bearing: 0,
      selected: '#ffe14d',   // the unit you've picked: its icon, trail and label
      ribbon: 4.5,   // trails as ribbons across the wings, this many px from the track to a tip
      ui: { bg: '#02040a', ui: '#8fd4ff', hi: '#e6f7ff', dim: '#47708a', panel: 'rgba(4, 12, 24, .82)', font: '"Share Tech Mono", monospace', head: 'Rajdhani, sans-serif' },
      side: { blue: '#5fe0ff', red: '#ff3f9e', green: '#6effa0', orange: '#ffdc6e', violet: '#e27bff', neutral: '#dcebf5' },
      fx: { scan: 0, grain: 0.08, vignette: 0.7, bloom: 1 }, glow: 10, air: 'dart', label: '600 13px Rajdhani, sans-serif',
      grid: ['#8cb4dc', 0.16],
      // after Ace Combat 7's briefings: cyan and magenta, a hexagon lattice, beams on targets
      hex: { size: 1500, colour: '#5fe0ff', alpha: 0.32 }, beam: 140,
      terrain: {
        land: [[0, '#040d1a'], [0.45, '#123a52'], [1, '#8fe3ff']], sea: ['#02060e', '#062236'],
        coast: '#dcf0ff', glow: '#2e6680', texture: 'cloud', amount: 0.025,
      },
    },
    slab: {
      name: 'SLAB', era: 'TILTED RELIEF THEATRE // EMBER', pitch: 48, bearing: -8,
      selected: '#7dffb4',   // the unit you've picked: its icon, trail and label
      ribbon: 7,   // trails as ribbons across the wings, this many px from the track to a tip
      // after Ace Combat 8's briefings: charcoal relief, the enemy a hot orange-red, the
      // other side a cool blue, the map a slab in a glowing blue frame
      ui: { bg: '#050607', ui: '#b4c4d0', hi: '#f2f6fa', dim: '#5e6870', panel: 'rgba(8, 10, 12, .86)', font: 'Rajdhani, sans-serif', head: 'Rajdhani, sans-serif' },
      side: { blue: '#7cc8ff', red: '#ff5a2a', green: '#78f582', orange: '#ffb03c', violet: '#c48cff', neutral: '#e1e6ea' },
      // (an observer's replay keeps the factions' own colours, amber and violet, so it
      // doesn't look like a friend-or-foe one: those are the blue and the orange-red)
      fx: { scan: 0, grain: 0.08, vignette: 0.65, bloom: 0.8 }, glow: 10, air: 'delta', label: '600 13px Rajdhani, sans-serif',
      grid: ['#9aa6b0', 0.16], frame: '#5fd0ff',
      terrain: {
        land: [[0, '#0e0f11'], [0.5, '#33363b'], [1, '#b0b4b8']], sea: ['#040506', '#0b0e12'],
        coast: '#d8ecff', glow: '#2a5a7a', texture: 'relief', amount: 0.6, contour: '#a4adb6',
      },
    },
    flat: {
      name: 'FLAT', era: 'TOP-DOWN THEATRE // 2D', pitch: 0, bearing: 0, flat: true,
      // after Ace Combat Zero's briefings: amber and gold over a dark olive-brown map
      selected: '#6dffcf',   // the unit you've picked: its icon, trail and label
      ui: { bg: '#0b0905', ui: '#e2bd72', hi: '#fff3d6', dim: '#86703f', panel: 'rgba(18, 13, 6, .86)', font: 'Rajdhani, sans-serif', head: 'Rajdhani, sans-serif' },
      side: { blue: '#a8d4ff', red: '#ff3434', green: '#9cf08c', orange: '#ff8040', violet: '#c4a8ff', neutral: '#ece0c4' },
      fx: { scan: 0, grain: 0.1, vignette: 0.6 }, glow: 8, air: 'chevron', label: '600 13px Rajdhani, sans-serif',
      grid: ['#d8b870', 0.14], groundDim: 0.8,
      terrain: {
        land: [[0, '#15110a'], [0.6, '#352c1c'], [1, '#a2916a']], sea: ['#060504', '#110e09'],
        coast: '#f2d698', glow: '#6a4614', texture: 'mosaic', amount: 0.06, contour: '#a88c58',
      },
    },
    retro: {
      name: 'RETRO', era: 'CRT CHART TERMINAL // FLAT', pitch: 0, bearing: 0, flat: true,
      // after Ace Combat 04 and 5: a saturated blue chart under a crosshair, the units in
      // strong colours with a navy edge so they stand off the blue, the ground behind them
      chart: true, edge: true, groundDim: 0.72,
      selected: '#fff04a',   // the unit you've picked: its icon, trail and label
      ui: { bg: '#04157a', ui: '#9cc8ff', hi: '#e8f2ff', dim: '#6a8fd0', panel: 'rgba(4, 18, 90, .82)', font: '"Share Tech Mono", monospace', head: '"Share Tech Mono", monospace' },
      side: { blue: '#ffffff', red: '#ff6ad2', green: '#7dffa0', orange: '#ffd94a', violet: '#c9a2ff', neutral: '#d2e6ff' },
      // AI units: dimmer by hand, as fading toward the navy would sink them into the blue ground
      ai: { blue: '#c8d8f0', red: '#d070b8', green: '#78d090', orange: '#d8b850', violet: '#a890e0', neutral: '#a8bce0' },
      fx: { scan: 0.35, grain: 0.12, vignette: 0.55 }, glow: 6, air: 'arrow', label: '600 12px Rajdhani, sans-serif',
      grid: ['#a0c8ff', 0.16],
      terrain: {
        land: [[0, '#1838b8'], [0.6, '#2e5ad8'], [1, '#a8c8ff']], sea: ['#04137a', '#0a2ca8'],
        coast: '#c8e0ff', glow: '#3a6cf0', texture: null, contour: '#7aa4ff',
      },
    },
    fusion: {
      name: 'FUSION', era: 'CLASSIFIED SENSOR FUSION // MODERN', pitch: 28, bearing: 0,
      selected: '#fff04a',   // the unit you've picked: its icon, trail and label
      ribbon: 5,   // trails as ribbons across the wings, this many px from the track to a tip
      ui: { bg: '#020604', ui: '#7fe0a0', hi: '#e4ffee', dim: '#3f7a54', panel: 'rgba(3, 12, 7, .84)', font: '"Share Tech Mono", monospace', head: '"Share Tech Mono", monospace' },
      side: { blue: '#96ebd7', red: '#ff4840', green: '#cdff6e', orange: '#ffb43c', violet: '#b6a8ff', neutral: '#c8dccd' },
      fx: { scan: 0.12, grain: 0.16, vignette: 0.75, bloom: 0.45 }, glow: 7, air: 'arrow', label: '400 11px "Share Tech Mono", monospace',
      grid: ['#6fcf94', 0.12],
      terrain: {
        // the ground's own imagery, greyed and tinted like a sensor's picture
        imagery: { mix: 0.75, contrast: 1.25 },
        land: [[0, '#030a06'], [0.5, '#24402e'], [1, '#b0e0bc']], sea: ['#010403', '#06140d'],
        coast: '#b9e6c6', glow: '#1f5a36', texture: 'noise', amount: 0.06,
      },
    },
    casefile: {
      name: 'CASEFILE', era: 'PHOTOSTAT CASE FILE // 1980s', pitch: 0, bearing: -2, ink: true, flat: true,
      selected: '#b0108a',   // the unit you've picked: its icon, trail and label
      ui: { bg: '#d9d3c1', ui: '#3a2e22', hi: '#1c150e', dim: '#7a6a56', panel: 'rgba(236, 229, 210, .92)', font: '"Courier New", monospace', head: '"Courier New", monospace' },
      side: { blue: '#2846aa', red: '#be1e18', green: '#1e6e32', orange: '#c2600c', violet: '#6a3a9a', neutral: '#322c24' },
      // AI units: a lighter ink by hand, as fading toward the paper left them tan on tan
      ai: { blue: '#6a80c4', red: '#cc6a5a', green: '#5a9468', orange: '#cf8a4a', violet: '#9474bc', neutral: '#7a6e5e' },
      groundDim: 0.8,   // the contours a touch lighter, behind the units
      fx: { scan: 0, grain: 0.14, vignette: 0.4 }, glow: 0, air: 'chevron', label: '700 12px "Courier New", monospace',
      grid: ['#5a4a38', 0.18],
      terrain: {
        // a photocopy: the map picture's detail in ink on paper, the sea a shade darker
        land: [[0, '#ece5d1'], [0.3, '#d4cab0'], [0.65, '#8c806a'], [1, '#3a3228']], sea: ['#b4ab94', '#c6bda6'],
        coast: '#2e2820', glow: null, texture: 'paper', amount: 0.05,
      },
    },
    colour: {
      name: 'COLOUR', era: 'DAYLIGHT FLYOVER // MODERN', pitch: 50, bearing: 0, day: true,
      // The one in daylight: the ground in its own colours under a pale sky, light glass
      // panels, and the units solid chips of colour edged in white, like a modern map's
      selected: '#00b8a0',   // the unit you've picked: its icon, trail and label
      ribbon: 6,   // trails as ribbons across the wings, this many px from the track to a tip
      ui: { bg: '#e6ecf1', ui: '#2a3946', hi: '#0a1520', dim: '#77858f', panel: 'rgba(247, 250, 252, .84)', font: 'Rajdhani, sans-serif', head: 'Rajdhani, sans-serif' },
      side: { blue: '#1f6bff', red: '#e3203a', green: '#0f9c4c', orange: '#ff7400', violet: '#8a38ff', neutral: '#55626c' },
      ai: { blue: '#5b8de0', red: '#d65a6a', green: '#4a9a6a', orange: '#e8964a', violet: '#9a74dc', neutral: '#86919a' },
      fx: { scan: 0, grain: 0.03, vignette: 0.18 }, glow: 0, air: 'chevron', label: '600 12px Rajdhani, sans-serif',
      edge: true,   // the edge is the screen's colour: here white
      grid: ['#2a3946', 0.1], road: '#46535e', roadEdge: 0.4,   // roads a slate line on a faint light edge
      terrain: {
        imagery: { mix: 0, contrast: 1.05 },
        sea: ['#2c6a94', '#5d9cbf'], coast: null, glow: null, contour: '#3f4f5c',
      },
    },
  };
  // The dark screens, then the light ones (paper and daylight), each oldest first: the
  // order of the list, of M and of the demo. (flat: straight down, heights laid flat.)
  const ORDER = ['retro', 'flat', 'tactical', 'slab', 'fusion', 'casefile', 'colour'];
  const isLight = (k) => !!(LOOKS[k].ink || LOOKS[k].day);

  // ---------- painting ----------
  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function ramp(stops) {   // 256 colours along the stops
    const out = new Uint8Array(768);
    const s = stops.map(([p, c]) => [p, rgb(c)]);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let k = 0; while (k < s.length - 2 && t > s[k + 1][0]) k++;
      const [p0, c0] = s[k], [p1, c1] = s[k + 1], f = Math.max(0, Math.min(1, (t - p0) / ((p1 - p0) || 1)));
      for (let j = 0; j < 3; j++) out[i * 3 + j] = c0[j] + (c1[j] - c0[j]) * f;
    }
    return out;
  }

  // The coast: a thin line where land meets water, and a wider glow (made once per map)
  function coast(L) {
    if (L._edge) return;
    const soft = Game.blurGrey(L.mask, L.w, L.h, 1), edge = new Uint8Array(L.mask.length);
    for (let i = 0; i < edge.length; i++) edge[i] = Math.min(255, Math.abs(L.mask[i] - soft[i]) * 6);
    L._edge = edge;
    const wide = Game.blurGrey(edge, L.w, L.h, 5);
    for (let i = 0; i < wide.length; i++) wide[i] = Math.min(255, wide[i] * 4);
    L._glow = wide;
  }

  // Smooth noise, the same everywhere for a given map: a coarse random grid, eased between
  function noiseField(w, h, cell, seed) {
    const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, g = new Float32Array(gw * gh);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; g[i] = s / 4294967296 - 0.5; }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const gy = y / cell, y0 = gy | 0, fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < w; x++) {
        const gx = x / cell, x0 = gx | 0, fx = gx - x0, sx = fx * fx * (3 - 2 * fx), i = y0 * gw + x0;
        const a = g[i] + (g[i + 1] - g[i]) * sx, b = g[i + gw] + (g[i + gw + 1] - g[i + gw]) * sx;
        out[y * w + x] = a + (b - a) * sy;
      }
    }
    return out;
  }

  function paint(L, look) {
    const T = look.terrain, w = L.w, h = L.h, n = w * h;
    coast(L);
    const sea0 = rgb(T.sea[0]), sea1 = rgb(T.sea[1]);
    const land = T.land ? ramp(T.land) : null;
    const coastC = T.coast ? rgb(T.coast) : null, glowC = T.glow ? rgb(T.glow) : null;
    const img = new ImageData(w, h), d = img.data, C = L.colour, P = L.pic;
    const im = T.imagery;
    let tex = null;
    if (T.texture === 'cloud') tex = noiseField(w, h, 96, 7);
    else if (T.texture === 'noise' || T.texture === 'paper') tex = noiseField(w, h, 3, 11);
    for (let i = 0; i < n; i++) {
      let r, g, b;
      // the land
      if (im) {   // from the ground's colours
        const cr = C[i * 4], cg = C[i * 4 + 1], cb = C[i * 4 + 2];
        let lum = (cr * 77 + cg * 150 + cb * 29) >> 8;
        lum = Math.max(0, Math.min(255, (lum - 128) * im.contrast + 128));
        if (land) {   // its brightness along the look's ramp, with some of its own colour left in
          const k = (lum | 0) * 3, m = im.mix;
          r = cr + (land[k] - cr) * m; g = cg + (land[k + 1] - cg) * m; b = cb + (land[k + 2] - cb) * m;
        } else { r = cr; g = cg; b = cb; }
      } else {    // from the map picture
        const k = P[i] * 3;
        r = land[k]; g = land[k + 1]; b = land[k + 2];
      }
      if (T.texture === 'relief') {   // light from the top left, on the picture's own shading
        const x = i % w, y = (i / w) | 0;
        const a = P[Math.max(0, y - 1) * w + Math.max(0, x - 1)], c = P[Math.min(h - 1, y + 1) * w + Math.min(w - 1, x + 1)];
        const sh = (a - c) * T.amount;
        r += sh; g += sh * 0.95; b += sh * 0.9;
      } else if (T.texture === 'mosaic') {   // flat cells of slightly different shade
        const x = i % w, y = (i / w) | 0, cell = ((x >> 5) * 73856093 ^ (y >> 5) * 19349663) >>> 0;
        const sh = ((cell % 1000) / 1000 - 0.5) * 255 * T.amount;
        r += sh; g += sh; b += sh;
      } else if (tex) {
        const sh = tex[i] * 255 * T.amount * 2;
        r += sh; g += sh; b += sh;
      }
      // the sea, by depth, under the land's edge
      const m = L.mask[i] / 255;
      if (m < 1) {
        const dd = L.depth[i] / 255;
        let sr = sea0[0] + (sea1[0] - sea0[0]) * dd, sg = sea0[1] + (sea1[1] - sea0[1]) * dd, sb = sea0[2] + (sea1[2] - sea0[2]) * dd;
        if (tex && T.texture !== 'cloud') { const sh = tex[i] * 255 * T.amount * 2; sr += sh; sg += sh; sb += sh; }
        r = sr + (r - sr) * m; g = sg + (g - sg) * m; b = sb + (b - sb) * m;
      }
      // the shore
      if (look.ink) {
        if (coastC) { const e = L._edge[i] / 255; r += (coastC[0] - r) * e; g += (coastC[1] - g) * e; b += (coastC[2] - b) * e; }
      } else {
        if (glowC) { const e = L._glow[i] / 255; r = 255 - (255 - r) * (1 - glowC[0] * e / 255); g = 255 - (255 - g) * (1 - glowC[1] * e / 255); b = 255 - (255 - b) * (1 - glowC[2] * e / 255); }
        if (coastC) { const e = L._edge[i] / 255; r = 255 - (255 - r) * (1 - coastC[0] * e / 255); g = 255 - (255 - g) * (1 - coastC[1] * e / 255); b = 255 - (255 - b) * (1 - coastC[2] * e / 255); }
      }
      d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').putImageData(img, 0, 0);
    return c;
  }

  window.Looks = { ORDER, LOOKS, isLight, get: (k) => LOOKS[k] || LOOKS.tactical, paint };
})();
