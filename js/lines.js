/* The ground's lines, drawn by the graphics card. There are tens of thousands of them, and
 * a 2D canvas spends 25 ms a frame painting them on a 4K screen; here each is sent once,
 * where it is on the ground, and moving the camera only sends the camera.
 *
 * A set of lines is pieces of eight numbers: u, v, height at each end (u and v as shares of
 * the world's width, from the map's middle: see U and V in wire.js), its kind (which of a
 * drawing's styles it takes), and how far along its line it starts (for dashes).
 *
 * Each of eight layers holds only how strongly each pixel is covered, the strongest line
 * there winning, so a line's pieces never show where they meet; finish() then colours the
 * layers, one over the other. (Eight: the red, green, blue and alpha of two pictures.)
 *
 * window.Lines = { set(numbers, split), begin(w, h, scale, M, ws, E), draw(layer, set, opt), finish(colours), clear(), canvas }
 */
(function () {
  'use strict';

  const canvas = document.getElementById('groundgl');
  let gl = null, line = null, mix = null, targets = [], W = 0, H = 0, gen = 0, blank = true;

  const LINE_V = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 a; layout(location = 1) in vec3 b; layout(location = 2) in vec2 ks;
    uniform mat4 M; uniform float E; uniform vec2 res; uniform vec4 ring; uniform float fade; uniform vec4 close; uniform float extra; uniform vec2 kinds[8];
    out vec2 at; out float s; flat out float len, half_, alpha;
    void main() {
      gl_Position = vec4(2., 2., 2., 1.);   // nowhere, unless it's to be drawn
      vec2 m = (a.xy + b.xy) * .5 - ring.xy; float d2 = dot(m, m);
      if (d2 < ring.z || d2 >= ring.w) return;
      vec2 style = kinds[int(ks.x)];
      if (style.x <= 0.) return;
      vec4 A = M * vec4(a.xy, a.z * E, 1.), B = M * vec4(b.xy, b.z * E, 1.);
      if (A.w <= 0. || B.w <= 0.) return;   // behind the camera
      vec2 p = A.xy / A.w, q = B.xy / B.w;
      float by = 1. - smoothstep(close.x, close.y, (A.w + B.w) * .5);   // how near the camera, 0 to 1
      if (extra > 0. && by <= 0.) return;
      half_ = style.y * (1. + close.w * by) * .5;
      float ext = half_ + 1.;
      if (max(p.x, q.x) < -ext || max(p.y, q.y) < -ext || min(p.x, q.x) > res.x + ext || min(p.y, q.y) > res.y + ext) return;
      vec2 d = q - p; len = length(d); d = len > 1e-4 ? d / len : vec2(1., 0.);
      float end = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2. - 1.;
      at = vec2(end * len + (end * 2. - 1.) * ext, side * ext);
      vec2 o = p + d * at.x + vec2(-d.y, d.x) * at.y;
      s = ks.y + length(b.xy - a.xy) * end;
      alpha = min(1., style.x * (1. + close.z * by)) * (extra > 0. ? by : 1.) * (fade > 0. ? 1. - smoothstep(.7, 1., sqrt(d2 / ring.w)) : 1.);
      gl_Position = vec4(o.x / res.x * 2. - 1., 1. - o.y / res.y * 2., 0., 1.);
    }`;
  const LINE_F = `#version 300 es
    precision highp float;
    in vec2 at; in float s; flat in float len, half_, alpha;
    uniform vec2 dash;   // its period, and the share of it that's drawn
    out vec4 c;
    void main() {
      if (dash.x > 0. && fract(s / dash.x) > dash.y) discard;
      float d = length(vec2(at.x - clamp(at.x, 0., len), at.y));   // to the nearest of the line: its ends and corners come out round
      c = vec4(alpha * clamp(half_ + .5 - d, 0., 1.));
    }`;
  const MIX_V = `#version 300 es
    void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
  const MIX_F = `#version 300 es
    precision highp float;
    uniform sampler2D one, two; uniform vec3 col[8];
    out vec4 c;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy); vec4 x = texelFetch(one, p, 0), y = texelFetch(two, p, 0);
      c = vec4(0.);
      for (int i = 0; i < 8; i++) { float a = i < 4 ? x[i] : y[i - 4]; c = vec4(col[i] * a, a) + c * (1. - a); }
    }`;

  function program(v, f, names) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('the ground\'s lines: ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join(' '));
    const at = {};
    for (const n of names) at[n] = gl.getUniformLocation(p, n);
    return { p, at };
  }
  function start() {
    // (kept after it's shown, so a picture or a video can be taken of it at any time)
    gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
    if (!gl) return;
    line = program(LINE_V, LINE_F, ['M', 'E', 'res', 'ring', 'fade', 'close', 'extra', 'kinds', 'dash']);
    mix = program(MIX_V, MIX_F, ['one', 'two', 'col']);
    gl.disable(gl.DEPTH_TEST);
    targets = []; W = H = 0; gen++;
  }
  // The graphics card can take everything back (a driver update, a sleeping laptop): it's
  // all made again from the numbers kept in each set
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { start(); if (Lines.back) Lines.back(); });

  function size(w, h) {
    if (w === W && h === H) return;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    W = w; H = h;
    for (const t of targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    targets = [0, 1].map(() => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb };
    });
  }

  // `split`: where a second part starts, for drawing the two apart
  const set = (numbers, split) => ({ data: numbers instanceof Float32Array ? numbers : new Float32Array(numbers), n: numbers.length / 8, split, vao: null, gen: 0 });
  function load(s) {
    s.vao = gl.createVertexArray(); s.gen = gen;
    gl.bindVertexArray(s.vao);
    s.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buf); gl.bufferData(gl.ARRAY_BUFFER, s.data, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
    point(s, 0);
  }
  // reading from the piece `first` on (there's no "first instance" to ask for)
  function point(s, first) {
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
    const o = first * 32;
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, o); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, o + 12); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, o + 24);
    s.first = first;
  }

  let open = false;
  const m4 = new Float32Array(16), kinds = new Float32Array(16);
  // A frame w by h pixels, `scale` of them to one of the page's; the camera is MapLibre's
  // own matrix (see projector() in wire.js), and heights are drawn E times as tall
  function begin(w, h, scale, M, ws, E) {
    if (!gl) start();
    open = !!(gl && M && ws && w && h && !gl.isContextLost());
    if (!open) return false;
    size(w, h);
    for (let r = 0; r < 4; r++) {
      const k = r === 3 ? 1 : scale;
      m4[r] = M[r] * ws * k; m4[4 + r] = M[4 + r] * ws * k; m4[8 + r] = M[8 + r] * k;
      m4[12 + r] = ((M[r] + M[4 + r]) * 0.5 * ws + M[12 + r]) * k;   // (from the map's middle, so the numbers stay small and exact)
    }
    gl.viewport(0, 0, w, h); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0);
    for (const t of targets) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX);
    gl.useProgram(line.p);
    gl.uniformMatrix4fv(line.at.M, false, m4); gl.uniform1f(line.at.E, E); gl.uniform2f(line.at.res, w, h);
    return true;
  }
  // opt: kinds, [how strong, how many pixels wide] for each; ring, [u, v, from, to]: only
  // pieces that far from a point (squared), and fade, thinning out toward the far side;
  // close, [from, to, brighter, wider]: lines nearer the camera than `to` drawn stronger, by
  // so many times more, in full from `from` in (as MapLibre counts distance: in pixels), and
  // extra, lines only there that near; dash, [period, share drawn]; part, 0 or 1: only what's before or after the split
  function draw(layer, s, opt) {
    if (!open || !s.n) return;
    const from = opt.part === 1 ? s.split : 0, n = (opt.part === 0 ? s.split : s.n) - from;
    if (n <= 0) return;
    if (s.gen !== gen) load(s); else gl.bindVertexArray(s.vao);
    if (s.first !== from) point(s, from);
    kinds.fill(0); opt.kinds.forEach((k, i) => { kinds[i * 2] = Math.min(1, k[0]); kinds[i * 2 + 1] = k[1]; });
    const ch = layer & 3, r = opt.ring, d = opt.dash;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[layer >> 2].fb);
    gl.colorMask(ch === 0, ch === 1, ch === 2, ch === 3);
    gl.uniform2fv(line.at.kinds, kinds);
    if (r) gl.uniform4f(line.at.ring, r[0], r[1], r[2], r[3]); else gl.uniform4f(line.at.ring, 0, 0, -1, 1e9);
    gl.uniform1f(line.at.fade, opt.fade ? 1 : 0);
    const c = opt.close;
    gl.uniform4f(line.at.close, c ? c[0] : 0, c ? c[1] : 1, c ? c[2] : 0, c ? c[3] : 0); gl.uniform1f(line.at.extra, opt.extra ? 1 : 0);
    gl.uniform2f(line.at.dash, d ? d[0] : 0, d ? d[1] : 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  function rgb(c) {
    if (c && c[0] === '#') { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
    const m = /([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec(c || '');
    return m ? [m[1] / 255, m[2] / 255, m[3] / 255] : [0, 0, 0];
  }
  function finish(colours) {
    if (!open) return;
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.colorMask(true, true, true, true); gl.disable(gl.BLEND);
    gl.useProgram(mix.p);
    targets.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.tex); });
    gl.uniform1i(mix.at.one, 0); gl.uniform1i(mix.at.two, 1);
    const col = new Float32Array(24);
    for (let i = 0; i < 8; i++) col.set(rgb(colours[i]), i * 3);
    gl.uniform3fv(mix.at.col, col);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    open = false; blank = false;
  }
  function clear() {
    if (blank || !gl) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    blank = true;
  }

  const Lines = window.Lines = { set, begin, draw, finish, clear, canvas, back: null };
})();
