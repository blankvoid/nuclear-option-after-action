/* What's known of each recording without opening it, for the list: its map, how long it runs and
 * whose side you were on, skimmed from the file's two ends in a fraction of a second; and your
 * kills and losses, once it's been opened (working those out takes far longer). All of it is
 * remembered, by the file's name and size, so it's done once. And the ones you've starred.
 *
 * window.Flights = { skim(src), info(f), note(f, what), save(), star(f), stars() }
 * src: { size, part(from, to) -> Promise<Blob> }
 */
(function () {
  'use strict';
  const HEAD = 24 << 20, PIECE = 2 << 20, TAIL = 1 << 20, MOST = 3000;   // how far to look for your aircraft; the end to look for the last time in; how many to remember

  // ---------- skimming ----------
  const prop = (text, k) => { const m = new RegExp('^0,(?:[^\\n]*,)?' + k + '=((?:\\\\.|[^,\\\\\\r\\n])*)', 'm').exec(text); return m ? m[1].replace(/\\(.)/g, '$1').trim() : ''; };
  const color = (line) => { const m = /,Color=([A-Za-z]+)/.exec(line); return m ? m[1].toLowerCase() : ''; };
  // Your side: the colour of the aircraft your name's given to. Undefined while it isn't there yet
  function sideIn(text, author) {
    const i = author ? text.search(new RegExp(',Pilot=' + author.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[,\\r\\n])')) : -1;
    if (i < 0) return undefined;
    const from = text.lastIndexOf('\n', i) + 1, id = text.slice(from, text.indexOf(',', from)), own = color(text.slice(from, (text.indexOf('\n', i) + 1 || text.length + 1) - 1));
    if (own) return own;
    for (let at = text.lastIndexOf('\n' + id + ',', from); at >= 0; at = at > 0 ? text.lastIndexOf('\n' + id + ',', at - 1) : -1) {
      const c = color(text.slice(at + 1, text.indexOf('\n', at + 1)));
      if (c) return c;
    }
    return null;
  }
  const firstTime = (s) => { const m = /^#(-?[\d.]+)/m.exec(s); return m ? +m[1] : NaN; };
  const lastTime = (s) => { const i = s.lastIndexOf('\n#'); return i < 0 ? NaN : parseFloat(s.slice(i + 2)); };
  // What's made of the text as it comes: add(bytes) till the end, then done()
  function reader() {
    const dec = new TextDecoder('utf-8'); let head = '', author = null, side, looking = true, ends = [], n = 0;
    return {
      get looking() { return looking; },
      add(bytes) {
        if (looking) {
          const was = head.length; head += dec.decode(bytes, { stream: true });
          if (author === null && firstTime(head) === firstTime(head)) author = prop(head, 'Author');
          if (author === '' || head.length > HEAD) looking = false;
          else if (author && head.indexOf(',Pilot=' + author, Math.max(0, was - 200)) >= 0 && (side = sideIn(head, author)) !== undefined) looking = false;
        }
        ends.push(bytes); n += bytes.length;
        while (n - ends[0].length > TAIL) n -= ends.shift().length;
      },
      done() {
        const all = new Uint8Array(n); let o = 0; for (const x of ends) { all.set(x, o); o += x.length; }
        const a = firstTime(head), b = lastTime(new TextDecoder('utf-8').decode(all));
        if (a !== a) return null;
        const out = { m: prop(head, 'Theater'), s: Math.max(0, Math.round((b === b ? b : a) - a)) };
        if (side) out.c = side;
        return out;
      },
    };
  }
  // { m: its map, s: seconds, c: your side }, or null for a file it can't make out
  async function skim(src) {
    const get = async (a, b) => new Uint8Array(await (await src.part(a, Math.min(b, src.size))).arrayBuffer());
    const start = await get(0, 4), r = reader();
    if (start[0] === 0x50 && start[1] === 0x4b) {
      // the directory at a zip's end says where the recording is in it (as acmi.js)
      const from = Math.max(0, src.size - 65557), end = await get(from, src.size), dv = new DataView(end.buffer); let at = end.length - 22;
      while (at >= 0 && dv.getUint32(at, true) !== 0x06054b50) at--;
      if (at < 0) return null;
      const cd = dv.getUint32(at + 16, true), dir = new DataView((await get(cd, cd + dv.getUint32(at + 12, true))).buffer); let pick = null, p = 0;
      for (let k = dv.getUint16(at + 10, true); k > 0 && p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50; k--) {
        const len = dir.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, len));
        if (!name.endsWith('/') && (!pick || /\.acmi$|\.txt$/i.test(name))) pick = { how: dir.getUint16(p + 10, true), size: dir.getUint32(p + 20, true), at: dir.getUint32(p + 42, true) };
        p += 46 + len + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
      }
      if (!pick || (pick.how !== 0 && pick.how !== 8)) return null;
      const lh = new DataView((await get(pick.at, pick.at + 30)).buffer), body = pick.at + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const packed = (await src.part(body, body + pick.size)).stream(), out = (pick.how === 8 ? packed.pipeThrough(new DecompressionStream('deflate-raw')) : packed).getReader();
      for (;;) { const x = await out.read(); if (x.done) break; r.add(x.value); }
      return r.done();
    }
    if (start[0] === 0xff && start[1] === 0xfe) return null;   // (UTF-16: very old)
    let i = 0; while (i < src.size && r.looking) { r.add(await get(i, i + PIECE)); i += PIECE; }
    if (i < src.size) r.add(await get(Math.max(i, src.size - TAIL), src.size));
    return r.done();
  }

  // ---------- remembering ----------
  // name: { z: the file's size, m, s, c, k: your kills, l: your losses, x: it couldn't be read }
  let all = null, dirty = false;
  const known = () => all || (all = window.Store.get('recInfo', {}));
  const info = (f) => { const i = Object.prototype.hasOwnProperty.call(known(), f.name) ? all[f.name] : null; return i && i.z === f.size ? i : null; };
  function note(f, what) { const had = info(f); delete known()[f.name]; all[f.name] = Object.assign({}, had, what, { z: f.size }); dirty = true; }
  function save() {
    if (!dirty) return;
    dirty = false; const names = Object.keys(known());
    for (const n of names.slice(0, Math.max(0, names.length - MOST))) delete all[n];   // (the ones noted longest ago)
    window.Store.set('recInfo', all);
  }
  const stars = () => new Set(window.Store.get('recStars', []));
  function star(f) { const s = stars(); if (!s.delete(f.name)) s.add(f.name); window.Store.set('recStars', [...s]); return s.has(f.name); }
  window.Flights = { skim, info, note, save, star, stars };
})();
