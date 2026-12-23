/* A plan inside a link: squeezed small and written after the #, which the browser keeps to
 * itself (it's never sent to the website). Whoever has the link has the plan.
 *
 * A link can come from anyone, so nothing in one is taken as it is: read() builds the plan
 * afresh from what a plan can have, each part checked, and the rest is dropped.
 *
 * window.PlanLink = { can, pack(plan) -> Promise<link>, has(hash), read(hash) -> Promise<plan>, clean }
 */
(function () {
  'use strict';
  const MARK = '#plan=', SITE = 'https://map.skyeaterstudio.com/';   // (a copy on your own computer makes links to the website)
  const LONGEST = 400000, MOST = 8 << 20;   // characters in a link; bytes in the plan it opens out to
  const can = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

  // to about a metre, and nothing that's empty
  function trim(o) {
    if (typeof o === 'number') return +o.toFixed(5);
    if (Array.isArray(o)) return o.map(trim);
    if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [k, trim(v)]));
    return o;
  }
  async function all(stream, most) {
    const r = stream.getReader(), parts = []; let n = 0;
    for (;;) {
      const x = await r.read(); if (x.done) break;
      n += x.value.length; if (n > most) { r.cancel().catch(() => {}); throw new Error('too big'); }
      parts.push(x.value);
    }
    const out = new Uint8Array(n); let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  async function pack(p) {
    const b = await all(new Blob([JSON.stringify(trim(p))]).stream().pipeThrough(new CompressionStream('deflate-raw')), Infinity);
    let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return (window.HOSTED ? location.origin + location.pathname : SITE) + MARK + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  const has = (hash) => String(hash || '').startsWith(MARK);
  async function read(hash) {
    const s = String(hash).slice(MARK.length).replace(/\s+/g, '');
    if (!s || s.length > LONGEST || /[^\w-]/.test(s)) throw new Error('not a plan link');
    const b = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    return clean(JSON.parse(new TextDecoder().decode(await all(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')), MOST))));
  }

  // ---------- only what a plan can have ----------
  const text = (v, n) => (typeof v === 'string' ? v.replace(/[\x00-\x1f]+/g, ' ').slice(0, n) : '');
  const num = (v) => typeof v === 'number' && isFinite(v);
  const place = (v) => num(v) && Math.abs(v) <= 20;
  const id = (v) => typeof v === 'string' && /^[\w-]{1,60}$/.test(v) && v !== '__proto__';
  const one = (v, of) => (of.includes(v) ? v : undefined);
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const SEES = ['Boscali', 'Primeva', 'none'];
  function clean(p) {
    p = obj(p);
    if (!/^[\w .-]{1,60}$/.test(p.map || '') || !Array.isArray(p.tokens)) throw new Error('not a plan');
    const put = (o, k, v) => { if (v !== undefined && v !== '') o[k] = v; };
    const steps = list(p.steps, 300).map(obj).filter((s) => id(s.id)).map((s) => {
      const t = { id: s.id, title: text(s.title, 60) }, show = Object.entries(obj(s.show)).filter(([k, v]) => /^[a-z]{1,20}$/i.test(k) && typeof v === 'boolean'), v = obj(s.view);
      put(t, 'phase', text(s.phase, 40));
      if (show.length) t.show = Object.fromEntries(show);
      if (Array.isArray(v.c) && v.c.length === 2 && v.c.every(place) && ['z', 'p', 'b', 'w', 'h'].every((k) => num(v[k]))) t.view = { c: v.c, z: v.z, p: v.p, b: v.b, w: v.w, h: v.h };
      if (Array.isArray(s.aims)) t.aims = list(s.aims, 200).map((a) => text(a, 120)).filter(Boolean);
      return t;
    });
    if (!steps.length) steps.push({ id: 's1', title: '' });
    const at = new Set(steps.map((s) => s.id)), step = (v) => (at.has(v) ? v : undefined);
    const each = (o, f) => Object.fromEntries([...at].map((s) => [s, Object.prototype.hasOwnProperty.call(obj(o), s) ? f(o[s]) : undefined]).filter(([, v]) => v));   // (what's kept by step)
    const pose = (k) => { k = obj(k); const q = {}; for (const a of ['lon', 'lat']) if (place(k[a])) q[a] = k[a]; for (const a of ['agl', 'hdg']) if (num(k[a])) q[a] = k[a]; return Object.keys(q).length ? q : undefined; };
    const used = new Set();
    const tokens = list(p.tokens, 5000).map(obj).filter((t) => place(t.lon) && place(t.lat) && text(t.type, 80)).map((t, n) => {
      const q = { id: id(t.id) && !used.has(t.id) ? t.id : 'u' + n + '-' + steps.length, type: text(t.type, 80), side: one(t.side, ['Violet', 'Orange']) || 'Grey', label: text(t.label, 40), lon: t.lon, lat: t.lat, agl: num(t.agl) ? t.agl : 0, hdg: num(t.hdg) ? t.hdg : 0 };
      used.add(q.id);
      put(q, 'cat', one(t.cat, ['aircraft', 'vehicle', 'ship'])); if (num(t.msl)) q.msl = t.msl;
      put(q, 'from', step(t.from)); put(q, 'until', step(t.until)); put(q, 'see', one(t.see, SEES));
      const keys = each(t.keys, pose), bend = each(t.bend, (b) => (Array.isArray(b) && b.length === 2 && b.every(num) ? b : undefined)), c = obj(t.pace), pace = {};
      if (Object.keys(keys).length) q.keys = keys;
      if (Object.keys(bend).length) q.bend = bend;
      if (num(c.spd)) pace.spd = c.spd; if (num(c.at)) pace.at = c.at; put(pace, 'wp', step(c.wp));
      if (Object.keys(pace).length) q.pace = pace;
      return q;
    });
    const lines = list(p.lines, 2000).map(obj).map((L) => {
      const q = { pts: list(L.pts, 2000).filter((a) => Array.isArray(a) && place(a[0]) && place(a[1])).map((a) => [a[0], a[1]]) };
      put(q, 'kind', one(L.kind, ['axis', 'zone'])); put(q, 'shape', one(L.shape, ['circle'])); put(q, 'color', one(L.color, ['violet', 'orange']));
      put(q, 'name', text(L.name, 40)); put(q, 'from', step(L.from)); put(q, 'until', step(L.until)); put(q, 'see', one(L.see, SEES));
      if (Array.isArray(L.w) && L.w.length === q.pts.length && L.w.every((v) => num(v) && v > 0 && v <= 20)) q.w = L.w.slice();
      return q;
    }).filter((L) => L.pts.length > 1);
    const out = { title: text(p.title, 60) || 'Plan', map: p.map, mission: text(p.mission, 120), v: 2, steps, tokens, lines };
    if (id(p.id)) out.id = p.id;
    put(out, 'side', one(p.side, ['Boscali', 'Primeva'])); if (p.still === true) out.still = true;
    return out;
  }
  window.PlanLink = { can, pack, has, read, clean };
})();
