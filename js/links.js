/* A plan inside a link: squeezed small and written after the #, which the browser keeps to
 * itself (it's never sent to the website). Whoever has the link has the plan.
 *
 * A link can come from anyone, so nothing in one is taken as it is: read() builds the plan
 * afresh from what a plan can have, each part checked, and the rest is dropped.
 *
 * window.PlanLink = { can, pack(plan) -> Promise<link>, has(hash), read(hash) -> Promise<plan>, clean, brief }
 */
(function () {
  'use strict';
  const MARK = '#plan=', SITE = 'https://map.skyeaterstudio.com/';   // (a copy on your own computer makes links to the website)
  const LONGEST = 400000, MOST = 8 << 20;   // characters in a link; bytes in the plan it opens out to
  const can = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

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
  // ---------- packing ----------
  // A plan file writes "lon", "lat", "hdg" beside every number. A link has only the values,
  // in a fixed order that write() and unwrite() both keep to: numbers in one run, words in
  // another, each squeezed. A place is written as how far it is from the one before, in
  // steps of about a metre, so most numbers are small, and small ones take one byte.
  // Steps and units go by their order: their ids aren't in it.
  // Change the order and NOW has to change too, or links people already have go wrong.
  // Something new can go after the end: links from before it stop short of it, and pages from before it don't look.
  const NOW = '2.', FINE = 1e5, SIDES = ['Grey', 'Violet', 'Orange'], CATS = ['aircraft', 'vehicle', 'ship'], COLS = ['violet', 'orange'], KINDS = ['axis', 'zone'], SKY = ['time', 'cloud', 'wind', 'windFrom', 'weather'];
  function writer() {
    const nums = [], words = []; let x = 0, y = 0;
    const num = (v) => {   // seven bits to a byte, the smallest first; the sign goes in the lowest bit
      v = Math.max(-1e12, Math.min(1e12, Math.round(v || 0))); v = v < 0 ? -v * 2 - 1 : v * 2;
      while (v > 127) { nums.push(v % 128 + 128); v = Math.floor(v / 128); }
      nums.push(v);
    };
    const lon = (v) => { v = Math.round(v * FINE); num(v - x); x = v; }, lat = (v) => { v = Math.round(v * FINE); num(v - y); y = v; };
    return { nums, words, num, lon, lat, word: (v) => words.push(v || ''), from: (a, b) => { x = Math.round(a * FINE); y = Math.round(b * FINE); } };
  }
  function reader(nums, words) {
    let i = 0, j = 0, x = 0, y = 0;
    const num = () => { let v = 0, k = 1, b; do { if (i >= nums.length) throw new Error('cut short'); b = nums[i++]; v += (b & 127) * k; k *= 128; } while (b > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
    return { num, more: () => i < nums.length, lon: () => (x += num()) / FINE, lat: () => (y += num()) / FINE, from: (a, b) => { x = Math.round(a * FINE); y = Math.round(b * FINE); },
      word: () => { if (j >= words.length) throw new Error('cut short'); return words[j++]; }, times: (n, f) => { const l = []; for (let k = 0; k < n; k++) l.push(f(k)); return l; } };
  }
  function write(p) {   // (p has been through clean)
    const w = writer(), { num, word, lon, lat } = w, nth = (id) => num(p.steps.findIndex((s) => s.id === id) + 1), which = (v, of) => num(of.indexOf(v) + 1);
    const types = [...new Set(p.tokens.map((t) => t.type))];
    word(p.id); word(p.title); word(p.map); word(p.mission); which(p.side, SEES); num(p.still ? 1 : 0);
    num(types.length); types.forEach(word);
    num(p.steps.length);
    for (const s of p.steps) {
      word(s.title); word(s.phase);
      const show = Object.entries(s.show || {}); num(show.length); for (const [k, v] of show) { word(k); num(v ? 1 : 0); }
      num(s.aims ? s.aims.length + 1 : 0); (s.aims || []).forEach(word);
      const v = s.view; num(v ? 1 : 0); if (v) { lon(v.c[0]); lat(v.c[1]); num(v.z * 100); num(v.p * 10); num(v.b * 10); num(v.w); num(v.h); }
    }
    num(p.tokens.length);
    for (const t of p.tokens) {
      num(types.indexOf(t.type)); num(SIDES.indexOf(t.side)); word(t.label); lon(t.lon); lat(t.lat); num(t.agl); num(t.hdg);
      which(t.cat, CATS); which(t.see, SEES); nth(t.from); nth(t.until);
      num(t.msl === undefined ? 0 : 1); if (t.msl !== undefined) num(t.msl);
      const c = t.pace; num(c ? 1 : 0); if (c) { nth(c.wp); num(c.spd === undefined ? 0 : c.spd * 100 + 1); num(c.at === undefined ? 0 : 1); if (c.at !== undefined) num(c.at); }
      let up = Math.round(t.agl), to = Math.round(t.hdg);   // (heights and headings too are written as the change)
      for (const s of p.steps) {
        const k = (t.keys || {})[s.id] || {}, b = (t.bend || {})[s.id];
        num((k.lon !== undefined ? 1 : 0) + (k.lat !== undefined ? 2 : 0) + (k.agl !== undefined ? 4 : 0) + (k.hdg !== undefined ? 8 : 0) + (b ? 16 : 0));
        if (k.lon !== undefined) lon(k.lon); if (k.lat !== undefined) lat(k.lat);
        if (k.agl !== undefined) { num(Math.round(k.agl) - up); up = Math.round(k.agl); } if (k.hdg !== undefined) { num(Math.round(k.hdg) - to); to = Math.round(k.hdg); }
        if (b) { num(b[0] * FINE); num(b[1] * FINE); }
      }
      w.from(t.lon, t.lat);   // (the next unit is likelier to be near where this one began than where it ends)
    }
    num(p.lines.length);
    for (const L of p.lines) {
      which(L.kind, KINDS); num(L.shape ? 1 : 0); which(L.color, COLS); word(L.name); nth(L.from); nth(L.until); which(L.see, SEES);
      num(L.pts.length); for (const q of L.pts) { lon(q[0]); lat(q[1]); }
      num(L.w ? 1 : 0); if (L.w) for (const v of L.w) num(v * 100);
    }
    // (since 28 December 2026: who has the bases at each step, where a mission hands any over)
    const ties = p.steps.some((s) => s.ties), lit = ties || p.steps.some((s) => s.lit), dead = lit || p.tokens.some((t) => t.dead), extra = dead || !!p.brief || p.steps.some((s) => s.notes), later = extra || p.steps.some((s) => s.sky) || p.tokens.some((t) => t.seen);
    if (later || p.steps.some((s) => s.holds)) for (const s of p.steps) {
      const held = Object.entries(s.holds || {}); num(s.holds ? held.length + 1 : 0);
      for (const [b, h] of held) { word(b); num(h.faction === undefined ? 0 : 1); if (h.faction !== undefined) word(h.faction); for (const k of ['off', 'capturable']) num(h[k] === undefined ? 0 : h[k] ? 2 : 1); }
    }
    // (and after that: the time and weather a mission changes, and the units it reveals)
    if (later) {
      for (const s of p.steps) { num(s.sky ? 1 : 0); if (s.sky) for (const k of SKY) { num(s.sky[k] === undefined ? 0 : 1); if (s.sky[k] !== undefined) num(s.sky[k] * 1000); } }
      for (const t of p.tokens) nth(t.seen);
    }
    // (and after that, 29 December: a step's notes, and a custom mission's briefing)
    if (extra) {
      for (const s of p.steps) word((s.notes || '').replace(/\n/g, '\r'));   // (a line ends a word)
      num(p.brief ? 1 : 0); if (p.brief) word(JSON.stringify(p.brief));
    }
    // (and after that: the units destroyed as they go, rather than just gone)
    if (dead) for (const t of p.tokens) num(t.dead ? 1 : 0);
    // (and after that, 31 December: the objectives each step highlights)
    if (lit) for (const s of p.steps) { num((s.lit || []).length); (s.lit || []).forEach(word); }
    // (and those attached to the phase it opens)
    if (ties) for (const s of p.steps) { num((s.ties || []).length); (s.ties || []).forEach(word); }
    return w;
  }
  function unwrite(nums, words) {   // (what comes out still goes through clean)
    const r = reader(nums, words), { num, word, lon, lat, times } = r, nth = () => { const n = num(); return n ? 's' + n : undefined; }, which = (of) => of[num() - 1];
    const p = { id: word(), title: word(), map: word(), mission: word(), side: which(SEES), still: num() === 1 }, types = times(num(), word);
    p.steps = times(num(), (i) => {
      const s = { id: 's' + (i + 1), title: word(), phase: word(), show: Object.fromEntries(times(num(), () => [word(), num() === 1])) }, n = num();
      if (n) s.aims = times(n - 1, word);
      if (num()) s.view = { c: [lon(), lat()], z: num() / 100, p: num() / 10, b: num() / 10, w: num(), h: num() };
      return s;
    });
    p.tokens = times(num(), (i) => {
      const t = { id: 't' + (i + 1), type: types[num()], side: SIDES[num()], label: word(), lon: lon(), lat: lat(), agl: num(), hdg: num(), cat: which(CATS), see: which(SEES), from: nth(), until: nth(), keys: {}, bend: {} };
      if (num()) t.msl = num();
      if (num()) { t.pace = { wp: nth() }; const v = num(); if (v) t.pace.spd = (v - 1) / 100; if (num()) t.pace.at = num(); }
      let up = t.agl, to = t.hdg;
      for (const s of p.steps) {
        const has = num(), k = {};
        if (has & 1) k.lon = lon(); if (has & 2) k.lat = lat(); if (has & 4) k.agl = up += num(); if (has & 8) k.hdg = to += num();
        if (has & 15) t.keys[s.id] = k;
        if (has & 16) t.bend[s.id] = [num() / FINE, num() / FINE];
      }
      r.from(t.lon, t.lat);
      return t;
    });
    p.lines = times(num(), () => {
      const L = { kind: which(KINDS), shape: num() ? 'circle' : undefined, color: which(COLS), name: word(), from: nth(), until: nth(), see: which(SEES), pts: times(num(), () => [lon(), lat()]) };
      if (num()) L.w = L.pts.map(() => num() / 100);
      return L;
    });
    if (r.more()) for (const s of p.steps) {
      const n = num(), flag = () => [undefined, false, true][num()];
      if (n) s.holds = Object.fromEntries(times(n - 1, () => [word(), { faction: num() ? word() : undefined, off: flag(), capturable: flag() }]));
    }
    if (r.more()) {
      for (const s of p.steps) if (num()) { s.sky = {}; for (const k of SKY) if (num()) s.sky[k] = num() / 1000; }
      for (const t of p.tokens) t.seen = nth();
    }
    if (r.more()) {
      for (const s of p.steps) s.notes = word().replace(/\r/g, '\n');
      if (num()) p.brief = JSON.parse(word());
    }
    if (r.more()) for (const t of p.tokens) if (num()) t.dead = true;
    if (r.more()) for (const s of p.steps) { const l = times(num(), word); if (l.length) s.lit = l; }
    if (r.more()) for (const s of p.steps) { const l = times(num(), word); if (l.length) s.ties = l; }
    return p;
  }

  const squeeze = (b) => all(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw')), Infinity);
  const open = (b) => all(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')), MOST);
  async function pack(p) {
    const w = write(clean(p)), nums = await squeeze(Uint8Array.from(w.nums)), words = await squeeze(new TextEncoder().encode(w.words.join('\n')));
    const b = new Uint8Array(3 + nums.length + words.length);   // how long the numbers are, then them, then the words
    b[0] = nums.length >> 16; b[1] = nums.length >> 8 & 255; b[2] = nums.length & 255; b.set(nums, 3); b.set(words, 3 + nums.length);
    let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return (window.HOSTED ? location.origin + location.pathname : SITE) + MARK + NOW + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  const has = (hash) => String(hash || '').startsWith(MARK);
  async function read(hash) {
    let s = String(hash).slice(MARK.length).replace(/\s+/g, '');
    const now = s.startsWith(NOW); if (now) s = s.slice(NOW.length);
    if (!s || s.length > LONGEST || /[^\w-]/.test(s)) throw new Error('not a plan link');
    const b = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), text = (x) => new TextDecoder().decode(x);
    if (!now) return clean(JSON.parse(text(await open(b))));   // (the first links, of 23 December 2026: the plan as its file has it)
    const n = b[0] * 65536 + b[1] * 256 + b[2];
    return clean(unwrite(await open(b.subarray(3, 3 + n)), text(await open(b.subarray(3 + n))).split('\n')));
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
  const NOTES = 600, notes = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f]+/g, ' ').slice(0, NOTES).trim() : '');
  // A custom mission's briefing, for those without the mission (see game.js's mission()): places to the metre
  function brief(v) {
    v = obj(v);
    const spot = (a) => (Array.isArray(a) && a.length === 2 && a.every((n) => num(n) && Math.abs(n) < 1e7) ? a.map(Math.round) : undefined), size = (r) => (num(r) && r > 0 && r < 1e7 ? Math.round(r) : undefined);
    const put = (o, q) => { for (const [k, x] of Object.entries(q)) if (x !== undefined && x !== '') o[k] = x; return o; }, env = obj(v.env);
    const out = {
      objectives: list(v.objectives, 1000).map(obj).filter((o) => text(o.id, 120)).map((o) => put({ id: text(o.id, 120), name: text(o.name, 120), type: typeof o.type === 'number' ? o.type : text(o.type, 40), faction: text(o.faction, 40), spots:
        list(o.spots, 500).map(obj).map((s) => { const at = spot(s.at); return put({}, at ? { at, unit: s.unit ? '1' : undefined, type: text(s.type, 80), r: size(s.r) } : { base: text(s.base, 120), unit: s.base ? undefined : text(s.unit, 160), r: size(s.r) }); }).filter((s) => s.at || s.base || s.unit) },
      { hidden: o.hidden === true ? true : undefined, score: num(o.score) ? o.score : undefined, way: text(o.way, 120) || undefined, leg: text(o.way, 120) && num(o.leg) ? o.leg : undefined, no: num(o.no) && o.no > 0 ? Math.round(o.no) : undefined })),
      bases: list(v.bases, 200).map(obj).filter((b) => text(b.id, 120) && spot(b.at)).map((b) => put({ id: text(b.id, 120), name: text(b.name, 120) || text(b.id, 120), faction: text(b.faction, 40), at: spot(b.at), r: size(b.r) || 0, capturable: b.capturable === true }, { off: b.off === true ? true : undefined })),
      env: Object.fromEntries(SKY.filter((k) => num(env[k])).map((k) => [k, env[k]])),
    };
    put(out, { description: typeof v.description === 'string' ? v.description.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f]+/g, ' ').slice(0, 6000) : '', side: one(v.side, ['Boscali', 'Primeva']) });
    return out.objectives.length || out.description || Object.keys(out.env).length ? out : undefined;
  }
  function clean(p) {
    p = obj(p);
    if (!/^[\w .-]{1,60}$/.test(p.map || '') || !Array.isArray(p.tokens)) throw new Error('not a plan');
    const put = (o, k, v) => { if (v !== undefined && v !== '') o[k] = v; };
    const steps = list(p.steps, 300).map(obj).filter((s) => id(s.id)).map((s) => {
      const t = { id: s.id, title: text(s.title, 60) }, show = Object.entries(obj(s.show)).filter(([k, v]) => /^[a-z]{1,20}$/i.test(k) && typeof v === 'boolean'), v = obj(s.view);
      put(t, 'phase', text(s.phase, 40)); put(t, 'notes', notes(s.notes));
      if (show.length) t.show = Object.fromEntries(show);
      if (Array.isArray(v.c) && v.c.length === 2 && v.c.every(place) && ['z', 'p', 'b', 'w', 'h'].every((k) => num(v[k]))) t.view = { c: v.c, z: v.z, p: v.p, b: v.b, w: v.w, h: v.h };
      if (Array.isArray(s.aims)) t.aims = list(s.aims, 200).map((a) => text(a, 120)).filter(Boolean);
      for (const k of ['lit', 'ties']) if (Array.isArray(s[k]) && (k === 'lit' || t.phase)) { const l = list(s[k], 200).map((a) => text(a, 120)).filter(Boolean); if (l.length) t[k] = l; }
      if (s.sky) { const k = Object.fromEntries(SKY.filter((x) => num(obj(s.sky)[x])).map((x) => [x, s.sky[x]])); if (Object.keys(k).length) t.sky = k; }
      if (s.holds) t.holds = Object.fromEntries(Object.entries(obj(s.holds)).slice(0, 200).filter(([b]) => text(b, 120) && b !== '__proto__').map(([b, h]) => {
        const q = {}; h = obj(h); if (typeof h.faction === 'string') q.faction = text(h.faction, 40);
        for (const k of ['off', 'capturable']) if (typeof h[k] === 'boolean') q[k] = h[k];
        return [text(b, 120), q];
      }));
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
      put(q, 'from', step(t.from)); put(q, 'until', step(t.until)); if (q.until && t.dead === true) q.dead = true; put(q, 'seen', step(t.seen)); put(q, 'see', one(t.see, SEES));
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
    if (p.brief) put(out, 'brief', brief(p.brief));
    return out;
  }
  window.PlanLink = { can, pack, has, read, clean, brief };
})();
