/* Reads textures and a few settings straight out of a Unity 6 game's files, in
 * the browser, so each player makes the terrain from their own copy of the game
 * and nothing from it has to be shared.
 *
 * Only what After Action needs: serialized files of format 22 (Unity 6) without
 * type trees, Texture2D objects, MonoBehaviour raw data and the names of their
 * scripts, and the DXT1 / DXT5 / BC4 / RGBA32 / RGB24 / R8 / Alpha8 texture formats.
 *
 * A "source" is anything with  read(name, offset, length) -> Promise<ArrayBuffer>
 * and  size(name) -> Promise<number>; see Unity.folderSource and Unity.httpSource.
 *
 * window.Unity = { open(source, name) -> SerializedFile, folderSource, httpSource, decode }
 */
(function () {
  'use strict';

  const TEXTURE2D = 28, MONOBEHAVIOUR = 114, MONOSCRIPT = 115;

  // ---------- sources ----------
  // A folder picked with showDirectoryPicker (or the files of an <input webkitdirectory>)
  function folderSource(files) {
    const byName = new Map();
    for (const f of files) byName.set(f.name.toLowerCase(), f);
    const get = (n) => { const f = byName.get(n.toLowerCase()); if (!f) throw new Error('No ' + n + ' in that folder'); return f; };
    return {
      has: (n) => byName.has(n.toLowerCase()),
      names: () => [...byName.values()].map((f) => f.name),
      size: async (n) => get(n).size,
      read: async (n, off, len) => get(n).slice(off, off + len).arrayBuffer(),
    };
  }
  // The dev server's /game/ route (python server.py --game-files): byte ranges over HTTP
  function httpSource(base, listing) {
    const names = new Set(listing.map((n) => n.toLowerCase()));
    return {
      has: (n) => names.has(n.toLowerCase()),
      names: () => listing.slice(),
      size: async (n) => +(await fetch(base + encodeURIComponent(n), { method: 'HEAD' })).headers.get('Content-Length'),
      read: async (n, off, len) => {
        const r = await fetch(base + encodeURIComponent(n), { headers: { Range: 'bytes=' + off + '-' + (off + len - 1) } });
        if (!r.ok) throw new Error('Could not read ' + n);
        return r.arrayBuffer();
      },
    };
  }

  // ---------- a little-endian (or big-endian) reader over an ArrayBuffer ----------
  class Reader {
    constructor(buf, little = true) { this.v = new DataView(buf); this.b = new Uint8Array(buf); this.p = 0; this.le = little; }
    u8() { return this.v.getUint8(this.p++); }
    bool() { return this.u8() !== 0; }
    i16() { const x = this.v.getInt16(this.p, this.le); this.p += 2; return x; }
    i32() { const x = this.v.getInt32(this.p, this.le); this.p += 4; return x; }
    u32() { const x = this.v.getUint32(this.p, this.le); this.p += 4; return x; }
    f32() { const x = this.v.getFloat32(this.p, this.le); this.p += 4; return x; }
    i64() { const x = this.v.getBigInt64(this.p, this.le); this.p += 8; return x; }
    u64() { const x = this.v.getBigUint64(this.p, this.le); this.p += 8; return Number(x); }
    skip(n) { this.p += n; }
    align() { this.p = (this.p + 3) & ~3; }
    cstr() { let e = this.p; while (this.b[e]) e++; const s = new TextDecoder().decode(this.b.subarray(this.p, e)); this.p = e + 1; return s; }
    str() { const n = this.i32(); const s = new TextDecoder().decode(this.b.subarray(this.p, this.p + n)); this.p += n; this.align(); return s; }
  }

  // ---------- serialized files ----------
  async function open(source, name) {
    const head = new Reader(await source.read(name, 0, 64), false);
    head.skip(8);
    const version = head.u32();
    if (version < 22) throw new Error(name + ' is an older Unity format (' + version + ') than this reader knows');
    head.skip(4);
    const little = head.u8() === 0;
    head.skip(3);
    const metaSize = head.u32(), fileSize = head.u64(), dataOffset = head.u64();
    const metaStart = 48;
    const r = new Reader(await source.read(name, metaStart, metaSize), little);
    const unityVersion = r.cstr();
    r.i32();                       // target platform
    const typeTree = r.bool();
    if (typeTree) throw new Error(name + ' carries type trees, which this reader skips none of: not supported yet');
    const types = [];
    const typeCount = r.i32();
    for (let i = 0; i < typeCount; i++) {
      const classId = r.i32();
      r.u8();                      // stripped
      const scriptIndex = r.i16();
      if (classId === MONOBEHAVIOUR) r.skip(16);   // script id
      r.skip(16);                  // old type hash
      types.push({ classId, scriptIndex });
    }
    const objects = [];
    const objectCount = r.i32();
    for (let i = 0; i < objectCount; i++) {
      r.align();
      const pathId = r.i64();
      const start = r.u64();
      const size = r.u32();
      const typeIndex = r.i32();
      objects.push({ pathId, start: dataOffset + start, size, classId: types[typeIndex].classId, scriptIndex: types[typeIndex].scriptIndex });
    }
    const scriptRefs = [];
    const scriptCount = r.i32();
    for (let i = 0; i < scriptCount; i++) { const file = r.i32(); r.align(); scriptRefs.push({ file, pathId: r.i64() }); }
    const externals = [];
    const externalCount = r.i32();
    for (let i = 0; i < externalCount; i++) { r.cstr(); r.skip(16); r.i32(); externals.push(r.cstr()); }
    return new SerializedFile(source, name, { unityVersion, fileSize, objects, scriptRefs, externals });
  }

  class SerializedFile {
    constructor(source, name, meta) { Object.assign(this, meta); this.source = source; this.name = name; }
    async raw(o) { return this.source.read(this.name, o.start, o.size); }
    object(pathId) {
      if (!this._byId) { this._byId = new Map(); for (const o of this.objects) this._byId.set(Number(o.pathId), o); }
      return this._byId.get(Number(pathId)) || null;
    }
    // The name every named object starts with
    async nameOf(o) {
      const buf = await this.source.read(this.name, o.start, Math.min(o.size, 260));
      const r = new Reader(buf); const n = r.i32();
      if (n < 0 || n > 250) return '';
      return new TextDecoder().decode(new Uint8Array(buf, 4, n));
    }
    // Reads many objects with few, large reads: objects lie in order through the file,
    // so neighbours are read together (a few MB at a time) instead of one by one.
    async each(objects, head, fn) {
      const list = objects.slice().sort((a, b) => a.start - b.start);
      const WINDOW = 16 << 20;
      for (let i = 0; i < list.length;) {
        const from = list[i].start;
        let j = i, to = from;
        while (j < list.length && list[j].start + Math.min(list[j].size, head || 1e12) - from <= WINDOW) { to = list[j].start + Math.min(list[j].size, head || 1e12); j++; }
        if (j === i) { to = from + Math.min(list[i].size, head || 1e12); j = i + 1; }
        const buf = await this.source.read(this.name, from, to - from);
        for (let k = i; k < j; k++) {
          const o = list[k], off = o.start - from, len = Math.min(o.size, head || 1e12);
          await fn(o, buf.slice(off, off + len));
        }
        i = j;
      }
    }
    // The names of many objects at once (every named object starts with its name)
    async namesOf(objects) {
      const out = new Map();
      await this.each(objects, 260, (o, buf) => {
        const r = new Reader(buf), n = r.i32();
        out.set(Number(o.pathId), n > 0 && n < 250 ? new TextDecoder().decode(new Uint8Array(buf, 4, n)) : '');
      });
      return out;
    }
    async textures() {
      const out = [];
      await this.each(this.objects.filter((o) => o.classId === TEXTURE2D), 260, (o, buf) => {
        const r = new Reader(buf), n = r.i32();
        out.push({ name: n > 0 && n < 250 ? new TextDecoder().decode(new Uint8Array(buf, 4, n)) : '', object: o, file: this });
      });
      return out;
    }
    // Every MonoBehaviour: { object, name, script: {file, pathId}, data (its fields, after the name) }
    async behaviours(filter) {
      const out = [];
      await this.each(this.objects.filter((o) => o.classId === MONOBEHAVIOUR), 0, (o, buf) => {
        const r = new Reader(buf);
        r.i32(); const go = Number(r.i64()); r.u8(); r.align();
        const file = r.i32(), pathId = r.i64();
        let name = '';
        try { name = r.str(); } catch (e) { return; }
        const b = { object: o, go, name, script: { file, pathId }, data: new Uint8Array(buf, r.p) };
        if (!filter || filter(b)) out.push(b);
      });
      return out;
    }
    // MonoScripts: pathId -> class name
    async scripts() {
      const out = new Map();
      await this.each(this.objects.filter((o) => o.classId === MONOSCRIPT), 0, (o, buf) => {
        const r = new Reader(buf);
        try { r.str(); r.i32(); r.skip(16); out.set(o.pathId, r.str()); } catch (e) { /* not one we can read */ }
      });
      return out;
    }
    // Texture2D, laid out as Unity 6000.x writes it (checked byte for byte against 6000.3)
    async texture(o) {
      const r = new Reader(await this.raw(o));
      const t = { name: r.str() };
      r.bool(); r.align();                                    // m_IsAlphaChannelOptional
      t.width = r.i32(); t.height = r.i32();
      t.size = r.u32(); r.i32();                              // complete image size, mips stripped
      t.format = r.i32(); t.mips = r.i32();
      r.bool(); r.bool(); r.bool(); r.align();                // readable, preprocessed, ignore mip limit
      r.str();                                                // mip limit group
      r.bool(); r.align(); r.i32();                           // streaming mips, priority
      r.i32(); r.i32();                                       // image count, dimension
      r.skip(24);                                             // filter, aniso, bias, wrap u/v/w
      r.i32(); r.i32();                                       // lightmap format, colour space
      const blob = r.i32(); r.skip(blob); r.align();          // platform blob
      const inline = r.i32();
      if (inline > 0) { t.data = new Uint8Array(r.b.buffer.slice(r.p, r.p + inline)); r.skip(inline); r.align(); }
      t.streamOffset = r.u64(); t.streamSize = r.u32(); t.streamPath = r.str();
      if (!t.data) {
        const file = t.streamPath.split('/').pop();
        t.data = new Uint8Array(await this.source.read(file, t.streamOffset, firstMip(t)));
      }
      return t;
    }
    // The scene's objects: their names, where they are (world position, from the chain
    // of transforms up to the root) and which mesh each draws.
    async scene() {
      const T = new Map(), G = new Map(), meshes = [];
      await this.each(this.objects.filter((o) => o.classId === 1 || o.classId === 4 || o.classId === 33 || o.classId === 224), 0, (o, buf) => {
        const r = new Reader(buf), id = Number(o.pathId);
        try {
          if (o.classId === 1) {
            const n = r.i32(); r.skip(n * 12); r.u32();
            G.set(id, Object.assign(G.get(id) || {}, { name: r.str() }));
          } else if (o.classId === 33) {
            r.i32(); const go = Number(r.i64()); const file = r.i32(), pathId = Number(r.i64());
            meshes.push({ go, file, pathId });
          } else {
            r.i32(); const go = Number(r.i64());
            const q = [r.f32(), r.f32(), r.f32(), r.f32()], p = [r.f32(), r.f32(), r.f32()], sc = [r.f32(), r.f32(), r.f32()];
            const nc = r.i32(); r.skip(nc * 12); r.i32(); const father = Number(r.i64());
            T.set(id, { go, q, p, s: sc, father });
            G.set(go, Object.assign(G.get(go) || {}, { t: id }));
          }
        } catch (e) { /* one we can't read */ }
      });
      const memo = new Map();
      // 3x4 world matrix of a transform, row-major [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]
      const world = (tid) => {
        if (memo.has(tid)) return memo.get(tid);
        const t = T.get(tid);
        if (!t) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
        const [x, y, z, w] = t.q, [sx, sy, sz] = t.s;
        const L = [
          (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y - z * w)) * sy, (2 * (x * z + y * w)) * sz, t.p[0],
          (2 * (x * y + z * w)) * sx, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z - x * w)) * sz, t.p[1],
          (2 * (x * z - y * w)) * sx, (2 * (y * z + x * w)) * sy, (1 - 2 * (x * x + y * y)) * sz, t.p[2],
        ];
        const P = T.has(t.father) ? world(t.father) : null, M = P ? mul(P, L) : L;
        memo.set(tid, M);
        return M;
      };
      const ancestors = (go) => { const out = []; let g = G.get(go), t = g && T.get(g.t); while (t && T.get(t.father)) { t = T.get(t.father); out.push(t.go); } return out; };
      const fatherOf = (go) => { const g = G.get(go), t = g && T.get(g.t); const f = t && T.get(t.father); return f ? f.go : null; };
      const posOf = (go) => { const g = G.get(go), M = g ? world(g.t) : null; return M ? [M[3], M[7], M[11]] : null; };
      return { T, G, meshes, world, posOf, fatherOf, ancestors, nameOf: (go) => (G.get(go) || {}).name || '' };
    }

    // What a Mesh needs for its shape: name, vertex count, bounds, and where its vertex
    // data is streamed from. Reads only its start and end, not the (big) index buffer.
    async meshInfo(o) {
      const head = new Reader(await this.source.read(this.name, o.start, Math.min(o.size, 4096)));
      const name = head.str();
      const subs = head.i32();
      let vcount = 0;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < subs && i < 64; i++) {
        head.skip(16); const first = head.u32(), n = head.u32();
        const c = [head.f32(), head.f32(), head.f32()], e = [head.f32(), head.f32(), head.f32()];
        vcount = Math.max(vcount, first + n);
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k] - e[k]); hi[k] = Math.max(hi[k], c[k] + e[k]); }
      }
      // m_StreamData is the last field: offset (8), size (4), then the .resS file's name
      const tailLen = Math.min(o.size, 512);
      const tail = new Uint8Array(await this.source.read(this.name, o.start + o.size - tailLen, tailLen));
      const txt = new TextDecoder('latin1').decode(tail);
      const at = txt.lastIndexOf('.resS');
      let stream = null;
      if (at > 0) {
        let s = at; while (s > 0 && tail[s - 1] >= 0x20 && tail[s - 1] < 0x7f) s--;
        const v = new DataView(tail.buffer);
        const len = v.getInt32(s - 4, true);
        const path = txt.slice(s, s + len);
        if (path.endsWith('.resS')) stream = { offset: Number(v.getBigUint64(s - 16, true)), size: v.getUint32(s - 8, true), path: path.split('/').pop() };
      }
      return { name, vcount, lo, hi, stream };
    }
    // A MonoBehaviour's own fields, after its name, and the class name of its script
    async behaviour(o, scriptName) {
      const buf = await this.raw(o);
      const r = new Reader(buf);
      r.skip(12); r.u8(); r.align(); r.skip(12);              // game object, enabled, script
      const name = r.str();
      return { name, script: scriptName, data: new Uint8Array(buf, r.p), view: new DataView(buf, r.p) };
    }
  }

  function mul(A, B) {   // 3x4 by 3x4, as 4x4 with a last row of 0 0 0 1
    const o = new Array(12);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        o[r * 4 + c] = A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c] + (c === 3 ? A[r * 4 + 3] : 0);
      }
    }
    return o;
  }

  // ---------- texture formats ----------
  const BLOCK = { 10: 8, 12: 16, 26: 8 };     // DXT1, DXT5, BC4: bytes per 4x4 block
  const PIXEL = { 1: 1, 3: 3, 4: 4, 63: 1 };   // Alpha8, RGB24, RGBA32, R8
  function firstMip(t) {
    if (BLOCK[t.format]) return Math.max(1, (t.width + 3) >> 2) * Math.max(1, (t.height + 3) >> 2) * BLOCK[t.format];
    if (PIXEL[t.format]) return t.width * t.height * PIXEL[t.format];
    throw new Error('Texture format ' + t.format + ' is not supported (' + t.name + ')');
  }

  // 5 and 6 bit channels widened by repeating their top bits, as the GPU does
  function rgb565(c, out, i) {
    const r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31;
    out[i] = (r << 3) | (r >> 2); out[i + 1] = (g << 2) | (g >> 4); out[i + 2] = (b << 3) | (b >> 2);
  }

  // Returns RGBA, top row first (Unity stores the bottom row first). With maxSide, a
  // big texture comes back halved as often as needed to fit, each pixel the average
  // of the ones it covers, so an 8192 px map never needs its full size in memory.
  function decode(t, maxSide) {
    const W = t.width, H = t.height, src = t.data;
    let f = 1;
    while (maxSide && Math.max(W, H) / f > maxSide) f *= 2;
    const w = Math.ceil(W / f), h = Math.ceil(H / f);
    const out = new Uint8ClampedArray(w * h * 4);
    const sum = f > 1 ? new Uint32Array(w * h * 4) : null;
    const put = sum
      ? (x, y, r, g, b, a) => { if (x >= W || y >= H) return; const i = (((H - 1 - y) / f | 0) * w + (x / f | 0)) * 4; sum[i] += r; sum[i + 1] += g; sum[i + 2] += b; sum[i + 3] += a; }
      : (x, y, r, g, b, a) => { if (x >= W || y >= H) return; const i = ((H - 1 - y) * W + x) * 4; out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = a; };
    const pal = new Uint8Array(16), alpha = new Uint8Array(8);
    const bw = (W + 3) >> 2, bh = (H + 3) >> 2;
    if (t.format === 10 || t.format === 12) {
      const size = BLOCK[t.format];
      for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
        let o = (by * bw + bx) * size;
        let ab = null;
        if (t.format === 12) { ab = bc4Block(src, o, alpha); o += 8; }
        const c0 = src[o] | (src[o + 1] << 8), c1 = src[o + 2] | (src[o + 3] << 8);
        rgb565(c0, pal, 0); rgb565(c1, pal, 4);
        if (c0 > c1 || t.format === 12) {
          for (let k = 0; k < 3; k++) { pal[8 + k] = (2 * pal[k] + pal[4 + k]) / 3; pal[12 + k] = (pal[k] + 2 * pal[4 + k]) / 3; }
          pal[15] = 255;
        } else {
          for (let k = 0; k < 3; k++) { pal[8 + k] = (pal[k] + pal[4 + k]) / 2; pal[12 + k] = 0; }
          pal[15] = 0;
        }
        pal[3] = pal[7] = pal[11] = 255;
        const bits = src[o + 4] | (src[o + 5] << 8) | (src[o + 6] << 16) | (src[o + 7] << 24);
        for (let p = 0; p < 16; p++) {
          const c = ((bits >>> (2 * p)) & 3) * 4;
          put(bx * 4 + (p & 3), by * 4 + (p >> 2), pal[c], pal[c + 1], pal[c + 2], ab ? ab[p] : pal[c + 3]);
        }
      }
    } else if (t.format === 26) {
      for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
        const v = bc4Block(src, (by * bw + bx) * 8, alpha);
        for (let p = 0; p < 16; p++) put(bx * 4 + (p & 3), by * 4 + (p >> 2), v[p], v[p], v[p], 255);
      }
    } else if (PIXEL[t.format]) {
      const n = PIXEL[t.format];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * n;
        if (n === 1) put(x, y, src[i], src[i], src[i], 255);
        else put(x, y, src[i], src[i + 1], src[i + 2], n === 4 ? src[i + 3] : 255);
      }
    } else throw new Error('Texture format ' + t.format + ' is not supported');
    if (sum) { const ff = f * f; for (let i = 0; i < sum.length; i++) out[i] = sum[i] / ff; }
    return new ImageData(out, w, h);
  }

  const bc4Out = new Uint8Array(16);
  function bc4Block(src, o, v) {
    const a0 = src[o], a1 = src[o + 1];
    v[0] = a0; v[1] = a1;
    if (a0 > a1) for (let k = 1; k < 7; k++) v[k + 1] = ((7 - k) * a0 + k * a1) / 7;
    else { for (let k = 1; k < 5; k++) v[k + 1] = ((5 - k) * a0 + k * a1) / 5; v[6] = 0; v[7] = 255; }
    // 48 bits of 3-bit indices
    let lo = src[o + 2] | (src[o + 3] << 8) | (src[o + 4] << 16), hi = src[o + 5] | (src[o + 6] << 8) | (src[o + 7] << 16);
    for (let p = 0; p < 8; p++) { bc4Out[p] = v[lo & 7]; lo >>= 3; }
    for (let p = 8; p < 16; p++) { bc4Out[p] = v[hi & 7]; hi >>= 3; }
    return bc4Out;
  }

  window.Unity = { open, folderSource, httpSource, decode, Reader, classes: { TEXTURE2D, MONOBEHAVIOUR, MONOSCRIPT } };
})();
