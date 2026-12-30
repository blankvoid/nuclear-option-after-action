/* Reads Tacview ACMI 2.x recordings: plain text, or zipped (.zip.acmi).
 *
 * The format is public: https://www.tacview.net/documentation/acmi/
 *   FileType=text/acmi/tacview          header
 *   0,ReferenceLongitude=...            object 0 is the recording itself
 *   #12.5                               the time, in seconds from ReferenceTime
 *   a01,T=lon|lat|alt|roll|pitch|yaw|u|v|heading,Name=...,Type=Air+FixedWing
 *   -a01                                the object leaves the recording
 *   0,Event=Destroyed|a01|              something happened
 * An empty field in T means "same as before". Commas inside values are
 * written \, and a line ending in \ carries on onto the next one.
 *
 * One the game is still writing can be followed: loadStream(response, onProgress, true) gives a
 * recording with grow(bytes) for what's been written since, and settle(over) to work out again
 * what depends on the whole of it. Both change it in place: its objects stay the same ones.
 *
 * Exposes window.ACMI = { load(bytes) -> Promise<recording>, parse(text), stateAt(obj, t), sideAt(obj, t) }.
 */
(function () {
  'use strict';

  const M_PER_DEG_LAT = 110574, M_PER_DEG_LON = 111320;
  // Properties that change over a flight. Nuclear Option writes all of these
  // with "advanced telemetry" on. TAS is in m/s, AGL in metres, AOA in degrees.
  // Radius: how far an explosion has spread, in metres.
  const SERIES = new Set(['TAS', 'IAS', 'Mach', 'AGL', 'AOA', 'Throttle', 'LockedTarget', 'LockedTargetMode', 'RadarMode', 'LandingGear', 'Visible', 'Radius']);

  // ---------- zip (only what a .zip.acmi needs: one entry, stored or deflated) ----------
  async function unzipFirst(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // End of central directory: the last 0x06054b50 within the final 64 KB
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Not a zip file');
    let cd = dv.getUint32(eocd + 16, true);
    const entries = dv.getUint16(eocd + 10, true);
    let pick = null;
    for (let n = 0; n < entries; n++) {
      if (dv.getUint32(cd, true) !== 0x02014b50) break;
      const method = dv.getUint16(cd + 10, true);
      const csize = dv.getUint32(cd + 20, true);
      const nameLen = dv.getUint16(cd + 28, true), extraLen = dv.getUint16(cd + 30, true), commentLen = dv.getUint16(cd + 32, true);
      const local = dv.getUint32(cd + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(cd + 46, cd + 46 + nameLen));
      if (!name.endsWith('/') && (!pick || /\.acmi$|\.txt$/i.test(name))) pick = { method, csize, local, name };
      cd += 46 + nameLen + extraLen + commentLen;
    }
    if (!pick) throw new Error('The zip is empty');
    const lh = pick.local;
    const start = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true);
    const data = bytes.subarray(start, start + pick.csize);
    if (pick.method === 0) return data;
    if (pick.method !== 8) throw new Error('Unsupported zip compression (' + pick.method + ')');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function decodeText(bytes) {
    // ACMI text is UTF-8, sometimes with a BOM; very old files are UTF-16 with a BOM.
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    return new TextDecoder('utf-8').decode(bytes);
  }

  // A recording is read a piece at a time: a long game's is more than a browser
  // will hold as one string (an unfinished two-hour .tmp.acmi is 600 MB of text).
  const PIECE = 8 << 20;
  const yieldNow = () => new Promise((r) => setTimeout(r, 0));
  async function load(bytes, onProgress) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (isZip) bytes = await unzipFirst(bytes);
    const p = parser();
    if (bytes[0] === 0xff && bytes[1] === 0xfe) { p.feed(decodeText(bytes)); return p.finish(true); }
    const dec = new TextDecoder('utf-8');
    for (let i = 0; i < bytes.length; i += PIECE) {
      p.feed(dec.decode(bytes.subarray(i, i + PIECE), { stream: true }));
      if (onProgress) { onProgress(Math.min(1, (i + PIECE) / bytes.length)); await yieldNow(); }
    }
    p.feed(dec.decode());
    return p.finish(true);
  }
  // Straight from the network, never holding the whole file: for a plain-text
  // recording (a zip has to arrive whole to be opened, so it goes to load()).
  async function loadStream(response, onProgress, live) {
    const total = +response.headers.get('Content-Length') || 0;
    const reader = response.body.getReader(), told = onProgress;
    if (told) onProgress = (f) => { try { told(f); } catch (e) { reader.cancel().catch(() => {}); throw e; } };   // (it can call the reading off)
    const first = await reader.read();
    if (first.done) throw new Error('The recording is empty');
    const head = first.value;
    if (head[0] === 0x50 && head[1] === 0x4b || head[0] === 0xff && head[1] === 0xfe) {   // zip or UTF-16: whole
      const parts = [head]; let n = head.length;
      for (;;) { const r = await reader.read(); if (r.done) break; parts.push(r.value); n += r.value.length; if (onProgress && total) onProgress(n / total * 0.5); }
      const all = new Uint8Array(n); let o = 0;
      for (const x of parts) { all.set(x, o); o += x.length; }
      return load(all, onProgress && ((f) => onProgress(0.5 + f / 2)));
    }
    const p = parser(), dec = new TextDecoder('utf-8');
    let got = 0, sinceYield = 0, chunk = head;
    while (chunk) {
      p.feed(dec.decode(chunk, { stream: true }));
      got += chunk.length; sinceYield += chunk.length;
      if (onProgress && sinceYield > PIECE) { sinceYield = 0; onProgress(total ? got / total : 0); await yieldNow(); }
      const r = await reader.read();
      chunk = r.done ? null : r.value;
    }
    if (live) {
      const rec = p.settle(true, true);
      rec.got = got;   // bytes
      rec.grow = (bytes) => { rec.got += bytes.length; p.feed(dec.decode(bytes, { stream: true })); return p.grow(); };
      rec.settle = (over) => { if (over) { p.feed(dec.decode()); p.finish(); } else p.settle(false, true); };
      return rec;
    }
    p.feed(dec.decode());
    return p.finish(true);
  }

  // ---------- classification ----------
  function kindOf(type) {
    const t = (type || '').split('+');
    const has = (x) => t.includes(x);
    if (has('Weapon') || has('Projectile')) {
      if (has('Missile') || has('Rocket')) return 'missile';
      if (has('Bomb')) return 'bomb';
      if (has('Shell') || has('Bullet')) return 'shell';
      return 'missile';
    }
    if (has('Decoy') || has('Flare') || has('Chaff')) return 'decoy';
    if (has('Explosion')) return 'explosion';
    if (has('Parachutist') || has('Human')) return 'para';   // Nuclear Option: Ground+Light+Human+Air+Parachutist
    if (has('Air')) return has('Rotorcraft') ? 'heli' : 'air';
    if (has('Sea')) return 'sea';
    if (has('Ground') || has('Static')) return (has('Building') || has('Bullseye') || has('Aerodrome')) ? 'building' : 'ground';
    if (has('Navaid') || has('Waypoint') || has('Bullseye')) return 'marker';
    return 'other';
  }

  // A helicopter by its name in the files: the game's own (AttackHelo1; the Tarantula, a
  // VTOL to the game, which spawns from a helipad too) or a mod's, from a helicopter's
  // designation in it (UH-60, AH_64D, Mi-24, Ka52)
  const COPTER = /helo|heli|copter|^quadvtol|(^|[^a-z])(s?ah|uh|ch|hh|mh|oh|sh|mi|ka)[-_ ]?\d/i;

  // ---------- line splitting ----------
  function splitFields(line) {
    if (line.indexOf('\\') < 0) return line.split(',');
    const out = [];
    let cur = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '\\' && i + 1 < line.length) { cur += line[++i]; continue; }
      if (c === ',') { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    return out;
  }

  // ---------- the parser ----------
  function parse(text) { const p = parser(); p.feed(text); return p.finish(); }

  const TENS = Array.from({ length: 16 }, (_, n) => 10 ** n);
  // feed(text) as many times as it comes, then finish() for the recording
  function parser() {
    // A string cut from the text is kept by the engine as a view into the piece of
    // text it came from, so keeping it keeps that whole piece: a 600 MB recording
    // stays in memory, and every garbage collection has to wade through it. So what
    // the recording keeps is one copy of each different value (most repeat).
    const pool = new Map();
    const own = (x) => {
      if (x.length < 13) return x;   // short ones are copied anyway
      let c = pool.get(x);
      if (c === undefined) { c = (' ' + x).slice(1); pool.set(c, c); }
      return c;
    };
    const meta = {};
    const objects = new Map();
    const events = [];
    let made = [], gone = [], out = null;   // objects new and removed since the last grow(); the recording, once there is one
    let t = 0, tMax = 0, tMin = Infinity, refLon = 0, refLat = 0, sawHeader = false;

    function obj(id) {
      let o = objects.get(id);
      if (!o) {
        o = {
          id, props: {}, kind: 'other', t0: t, t1: null, destroyedAt: null,
          // the last full T, so an empty field means "unchanged"
          cur: [NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN], flat: false,
          st: [], slon: [], slat: [], salt: [], shdg: [], sroll: [], spitch: [], series: {},
          // everything worked out later, here from the start, so all objects keep one
          // shape and the draw loop's reads of them stay quick
          name: '', side: '', said: '', turns: null, disp: null, locks: null, removedAt: null, inferredKill: false, ejectedFrom: null, ejectedAt: null,
          shooter: null, target: null, pilot: null, life: 0, _i: 0, _player: undefined, _ground: undefined, _spotAt: 0, _spot: null, _at: null,
        };
        objects.set(id, o); made.push(o);
      }
      return o;
    }

    // The numbers of a T, read where they stand in the line from i to end. Most of a
    // recording is these, and cutting out a string for each took over half the time to open it.
    // Fifteen digits or fewer, over a power of ten, come out exactly as + would have them;
    // anything longer or odder is left to +
    const got = new Float64Array(9), has = new Uint8Array(9);
    const THREE = [0, 1, 2], FIVE = [0, 1, 2, 6, 7], ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    function applyT(o, line, i, end) {
      let n = 0;
      for (;;) {   // a field at a time, the last one ending the lot
        const from = i;
        let v = 0, digits = 0, point = -1, plain = true, ch = 0;
        if (i < end && line.charCodeAt(i) === 45) i++;
        for (; i < end && (ch = line.charCodeAt(i)) !== 124; i++) {
          if (ch >= 48 && ch <= 57) { v = v * 10 + ch - 48; digits++; }
          else if (ch === 46 && point < 0) point = digits;
          else plain = false;
        }
        if (n < 9) {
          has[n] = i > from ? 1 : 0;
          if (i > from) {
            if (!plain || !digits || digits > 15) got[n] = +line.slice(from, i);
            else { if (point >= 0) v /= TENS[digits - point]; got[n] = line.charCodeAt(from) === 45 ? -v : v; }
          }
        }
        n++;
        if (i >= end) break;
        i++;
      }
      const c = o.cur, map = n === 3 ? THREE : n === 5 ? FIVE : ALL;
      for (let k = 0; k < n && k < map.length; k++) if (has[k]) c[map[k]] = got[k];
      let lon, lat;
      if (!isNaN(c[0]) && !isNaN(c[1])) { lon = refLon + c[0]; lat = refLat + c[1]; }
      else if (!isNaN(c[6]) && !isNaN(c[7])) {
        // A flat-world recording: only native x/y in metres. Lay it on the map near the reference point.
        lon = refLon + c[6] / M_PER_DEG_LON; lat = refLat + c[7] / M_PER_DEG_LAT; o.flat = true;
      } else return;
      const hdg = !isNaN(c[8]) ? c[8] : c[5];   // (NaN for none: worked out once it's all here)
      const last = o.st.length - 1;
      const roll = isNaN(c[3]) ? 0 : c[3];   // degrees, right wing down positive
      const pitch = isNaN(c[4]) ? 0 : c[4];   // nose up positive
      if (last >= 0 && o.st[last] === t) { o.slon[last] = lon; o.slat[last] = lat; o.salt[last] = c[2]; o.shdg[last] = hdg; o.sroll[last] = roll; o.spitch[last] = pitch; return; }
      o.st.push(t); o.slon.push(lon); o.slat.push(lat); o.salt.push(isNaN(c[2]) ? 0 : c[2]); o.shdg.push(hdg); o.sroll.push(roll); o.spitch.push(pitch);
      if (t < tMin) tMin = t;
    }

    let rest = '', carry = null, first = true;
    function feed(text) {
      if (first && text.length) { first = false; if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); }
      const raw = (rest + text).split('\n');
      rest = raw.pop();   // the last line may not be whole yet
      for (let li = 0; li < raw.length; li++) take(raw[li]);
    }
    function take(line) {
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (carry !== null) { line = carry + line; carry = null; }
      // a line ending in an odd number of backslashes carries on onto the next
      if (line.endsWith('\\') && /(^|[^\\])(\\\\)*\\$/.test(line)) { carry = line.slice(0, -1) + '\n'; return; }
      lineOf(line);
    }
    function lineOf(line) {
      if (!line || line.startsWith('//')) return;
      const c0 = line[0];
      if (c0 === '#') { t = parseFloat(line.slice(1)) || 0; if (t > tMax) tMax = t; return; }
      if (c0 === '-') {
        const o = objects.get(line.slice(1).trim());
        if (o && o.removedAt === null) { o.t1 = t; o.removedAt = t; gone.push(o); }
        return;
      }
      if (line.startsWith('FileType=')) { sawHeader = true; meta.fileType = line.slice(9); return; }
      if (line.startsWith('FileVersion=')) { meta.fileVersion = line.slice(12); return; }
      const plain = line.indexOf('\\') < 0, comma = plain ? line.indexOf(',') : -1;
      if (comma > 0 && !(comma === 1 && c0 === '0')) {   // a unit's line, with nothing escaped: read as it stands
        const o = obj(own(line.slice(0, comma)));
        let sided = false;
        for (let i = comma + 1; i <= line.length;) {
          let end = line.indexOf(',', i);
          if (end < 0) end = line.length;
          if (line.charCodeAt(i) === 84 && line.charCodeAt(i + 1) === 61 && end > i + 1) applyT(o, line, i + 2, end);
          else {
            const eq = line.indexOf('=', i);
            if (eq >= 0 && eq < end && prop(o, own(line.slice(i, eq)), own(line.slice(eq + 1, end)))) sided = true;
          }
          i = end + 1;
        }
        if (sided) sideNow(o);
        return;
      }
      const fields = splitFields(line);
      const id = own(fields[0]);
      if (id === '0') {
        for (let i = 1; i < fields.length; i++) {
          const eq = fields[i].indexOf('=');
          if (eq < 0) continue;
          const k = fields[i].slice(0, eq), v = fields[i].slice(eq + 1);
          if (k === 'Event') {
            const p = v.split('|');
            // Event=Type|id|id|text. The text is always last, but be kind to "Type|id" without it.
            const ids = p.length > 2 ? p.slice(1, -1) : p.slice(1);
            events.push({ t, type: own(p[0]), ids: ids.filter(Boolean).map(own), text: p.length > 2 ? own(p[p.length - 1]) : '' });
          } else {
            meta[own(k)] = own(v);
            if (k === 'ReferenceLongitude') refLon = +v || 0;
            if (k === 'ReferenceLatitude') refLat = +v || 0;
          }
        }
        return;
      }
      const o = obj(id);
      let sided = false;
      for (let i = 1; i < fields.length; i++) {
        const fv = fields[i];
        const eq = fv.indexOf('=');
        if (eq < 0) continue;
        const k = fv.slice(0, eq);
        if (k === 'T') applyT(o, fv, eq + 1, fv.length);
        else if (prop(o, own(k), own(fv.slice(eq + 1)))) sided = true;
      }
      if (sided) sideNow(o);
    }
    // Anything but where it is. Says whether it's to do with whose side it's on
    function prop(o, k, raw) {
      o.props[k] = raw;
      if (SERIES.has(k)) {   // values that change in flight: keep their history
        const s = o.series[k] || (o.series[k] = { t: [], v: [] });
        // as numbers where they are (all but a locked target's id): a long game has millions
        const num = k === 'LockedTarget' || raw === '' ? raw : +raw;
        s.t.push(t); s.v.push(Number.isNaN(num) ? raw : num);
      }
      if (k.charCodeAt(0) === 76 && k.startsWith('LockedTarget') && k !== 'LockedTargetMode') lockOn(o, +k.slice(12) || 0, raw);
      if (k === 'Type') o.kind = kindOf(raw);
      return k === 'Color' || k === 'Coalition';
    }
    // An airbase that's taken, or anything else that changes hands: [[when, side], ...]
    function sideNow(o) {
      const s = sideOf(o.props);
      if (o.said && s !== o.said) (o.turns || (o.turns = [[-Infinity, o.said]])).push([t, s]);
      o.said = s;   // (not o.side: that's whose it is at the moment on screen)
    }
    // Everything something is locked on to: LockedTarget, LockedTarget1 and so on. The game
    // writes the whole list again when any of it changes, and never says one was dropped:
    // so what's written at one moment is the list, and anything left from before is gone.
    function lockOn(o, n, id) {
      const l = o.locks || (o.locks = { t: [], v: [] }), last = l.t.length - 1;
      if (last < 0 || l.t[last] !== t || n === 0) { l.t.push(t); l.v.push(n && last >= 0 ? l.v[last].slice(0, n) : []); }
      l.v[l.v.length - 1][n] = id;
    }
    // file: whether it came from one, rather than being made here (a plan may have nothing on it yet)
    function finish(file) {
      if (rest) { take(rest); rest = ''; }
      if (carry !== null) { lineOf(carry); carry = null; }
      return settle(file);
    }
    // What's new since last time, added to the recording: { made, gone }, the objects that came and went
    function grow() {
      const fresh = [], wait = [], left = gone;
      for (const o of made) (o.st.length ? fresh : wait).push(o);   // (one with no place yet isn't anywhere)
      made = wait; gone = [];
      for (const o of fresh) {
        o.t0 = o.st[0]; o.name = nameOf(o); o.side = sideOf(o.props);
        if (o.kind === 'air' && COPTER.test(o.name)) o.kind = 'heli';
        out.objects.push(o); out.byId.set(o.id, o);
        if (o.removedAt === null) out.here.push(o);
      }
      out.end = Math.max(tMax, out.start);
      out.here = out.here.filter((o) => o.removedAt === null);
      for (const o of out.here) o.t1 = out.end;
      return { made: fresh, gone: left };
    }
    // live: there's more to come, so what's still there is taken to be there now, and the
    // samples are kept as lists that can grow. Can be done over and over
    function settle(file, live) {
      for (const o of objects.values()) { o.destroyedAt = null; o.inferredKill = false; if (!live) o.ejectedFrom = o.ejectedAt = null; if (o.kind === 'heli') o.kind = kindOf(o.props.Type); }
    // Destroyed events mark their target
    // Nuclear Option sometimes says so in a message instead: Event=Message|id|Has been destroyed.
    const killMessage = (e) => e.type === 'Message' && /destroyed/i.test(e.text);
    for (const e of events) {
      if (e.type === 'Destroyed' || killMessage(e)) for (const id of e.ids) { const o = objects.get(id); if (o && o.destroyedAt === null) o.destroyedAt = e.t; }
    }
    const hasDestroyedEvents = events.some((e) => e.type === 'Destroyed');

    const list = [];
    for (const o of objects.values()) {
      if (!o.st.length) continue;
      o.t0 = o.st[0];
      // Never removed: weapons end at their last sample. Anything else is only
      // standing still (exporters skip objects that haven't moved), so it stays.
      if (o.removedAt === null) o.t1 = live ? tMax : ['missile', 'bomb', 'shell', 'decoy'].includes(o.kind) ? o.st[o.st.length - 1] : o.kind === 'explosion' ? o.st[0] + 3 : tMax;
      if (!live) {
      o.st = Float64Array.from(o.st); o.slon = Float64Array.from(o.slon); o.slat = Float64Array.from(o.slat);
      o.salt = Float32Array.from(o.salt); o.shdg = Float32Array.from(o.shdg); o.sroll = Float32Array.from(o.sroll); o.spitch = Float32Array.from(o.spitch);
      // No heading recorded: take it from the movement
      for (let i = 0; i < o.st.length; i++) {
        if (!isNaN(o.shdg[i])) continue;
        const j = i + 1 < o.st.length ? i + 1 : i - 1;
        if (j < 0) { o.shdg[i] = 0; continue; }
        const a = j > i ? i : j, b = j > i ? j : i;
        o.shdg[i] = bearing(o.slon[a], o.slat[a], o.slon[b], o.slat[b]);
      }
      o.cur = null;   // not delete: that would turn every object into a slow dictionary one
      }
      o.name = nameOf(o);
      o.side = sideOf(o.props);
      list.push(o);
    }
    // Any line of any file reads as an object with no place, so it's places that tell: a
    // photo has none, and nor has a recording that stopped before anything was in it
    if (file && !list.length) throw new Error(sawHeader ? 'there is nothing in this recording' : 'this does not look like a Tacview recording');

    if (!isFinite(tMin)) tMin = 0;

    // Nuclear Option writes no Destroyed events: a unit that's shot down just
    // leaves the recording. So with no events at all, a unit that leaves before
    // the end is taken as destroyed, unless it was sitting on the ground (landed
    // and despawned, or a player who left).
    if (!hasDestroyedEvents) {
      for (const o of list) {
        if (o.removedAt == null || o.removedAt >= tMax - 0.5 || o.destroyedAt !== null) continue;
        if (!['air', 'heli', 'ground', 'sea', 'building'].includes(o.kind)) continue;
        const n = o.st.length - 1;
        // Gone within two seconds of appearing: a player who swapped aircraft at spawn, not a kill
        if (o.removedAt - o.t0 < 2) continue;
        const agl = valueAt(o, 'AGL', o.removedAt);
        const slow = speedAt(o, Math.max(0, n - 1)) < 15;
        // On the ground and still: landed and despawned, or a player who left.
        // A helicopter can hover slowly, so it needs its height above ground to tell.
        const parked = (o.kind === 'air' || o.kind === 'heli') && slow && (agl !== null ? +agl < 3 : o.kind === 'air');
        if (!parked) { o.destroyedAt = o.removedAt; o.inferredKill = true; }
      }
    }
    // A parachutist is the pilot of the nearest aircraft on their side as they appear
    for (const p of list) {
      if (p.kind !== 'para' || p.ejectedFrom) continue;   // (live, those told already stay told)
      let best = null, bd = 2000;
      for (const o of list) {
        if ((o.kind !== 'air' && o.kind !== 'heli') || o.side !== p.side) continue;
        const s = stateAt(o, Math.min(Math.max(p.t0, o.t0), o.t1));
        if (!s || p.t0 < o.t0 - 1 || p.t0 > o.t1 + 2) continue;
        const d = metres(s.lon, s.lat, p.slon[0], p.slat[0]);
        if (d < bd) { bd = d; best = o; }
      }
      if (best) { p.ejectedFrom = best; best.ejectedAt = p.t0; }
    }

    // The game writes its helicopters down as fixed wing, so they're told by name. Last, so
    // what was lost is worked out the same way for everything it calls that
    for (const o of list) if (o.kind === 'air' && COPTER.test(o.name)) o.kind = 'heli';

    const fight = list.filter((o) => o.kind !== 'building' && o.kind !== 'marker');
    const bounds = live && out ? out.bounds : boundsOf(fight.length ? fight : list);
    made = made.filter((o) => !o.st.length); gone = [];
    return out = Object.assign(out || {}, {
      meta, events, objects: list, byId: new Map(list.map((o) => [o.id, o])),
      start: tMin, end: Math.max(tMax, tMin), bounds,
      flat: list.some((o) => o.flat),
      title: meta.Title || meta.Mission || 'Untitled recording',
      here: live ? list.filter((o) => o.removedAt === null) : null,
    });
    }
    return { feed, finish, grow, settle };
  }
  const nameOf = (o) => o.props.Name || o.props.ShortName || o.props.Type || o.id;

  function sideOf(p) {
    const s = ((p.Color || '') + ' ' + (p.Coalition || '')).toLowerCase();
    if (/blue|ally|allies|boscali|bdf/.test(s)) return 'blue';
    if (/red|enemy|enemies|primeva|pala/.test(s)) return 'red';
    if (/green/.test(s)) return 'green';
    if (/orange/.test(s)) return 'orange';
    if (/violet|purple/.test(s)) return 'violet';
    return 'neutral';   // Grey buildings, Yellow flares, #FFFF80 shells
  }

  // Whose it is at time t (o.side is whose it was last)
  function sideAt(o, t) {
    const l = o.turns;
    if (!l) return o.side;
    let i = l.length - 1; while (i > 0 && l[i][0] > t) i--;
    return l[i][1];
  }

  function bearing(lon1, lat1, lon2, lat2) {
    const dx = (lon2 - lon1) * Math.cos((lat1 + lat2) / 2 * Math.PI / 180), dy = lat2 - lat1;
    if (!dx && !dy) return 0;
    return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  }

  function boundsOf(list) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const o of list) {
      if (o.kind === 'marker') continue;
      for (let i = 0; i < o.st.length; i++) {
        const x = o.slon[i], y = o.slat[i];
        if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y;
      }
    }
    if (!isFinite(w)) return [[-0.5, -0.5], [0.5, 0.5]];
    return [[w, s], [e, n]];
  }

  // Where an object is at time t, interpolated between samples. null if it isn't there.
  function stateAt(o, t) {
    if (t < o.t0 || t > o.t1) return null;
    const st = o.st, n = st.length;
    let i = o._i || 0;
    if (i >= n || st[i] > t) i = 0;
    if (t - st[i] > 30) { // far ahead: binary search
      let lo = i, hi = n - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (st[m] <= t) lo = m; else hi = m - 1; }
      i = lo;
    }
    while (i + 1 < n && st[i + 1] <= t) i++;
    o._i = i;
    if (i + 1 >= n || t <= st[i]) return { lon: o.slon[i], lat: o.slat[i], alt: o.salt[i], hdg: o.shdg[i], roll: o.sroll[i], pitch: o.spitch[i], spd: speedAt(o, i) };
    const f = (t - st[i]) / (st[i + 1] - st[i]);
    let dh = o.shdg[i + 1] - o.shdg[i];
    if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    return {
      lon: o.slon[i] + (o.slon[i + 1] - o.slon[i]) * f,
      lat: o.slat[i] + (o.slat[i + 1] - o.slat[i]) * f,
      alt: o.salt[i] + (o.salt[i + 1] - o.salt[i]) * f,
      hdg: (o.shdg[i] + dh * f + 360) % 360,
      roll: turn(o.sroll[i], o.sroll[i + 1], f),
      pitch: o.spitch[i] + (o.spitch[i + 1] - o.spitch[i]) * f,
      spd: speedAt(o, i),
    };
  }

  // Speed in m/s over the sample step starting at i
  function speedAt(o, i) {
    const j = i + 1 < o.st.length ? i + 1 : i - 1;
    if (j < 0) return 0;
    const a = Math.min(i, j), b = Math.max(i, j);
    const dt = o.st[b] - o.st[a];
    if (dt <= 0) return 0;
    const lat = (o.slat[a] + o.slat[b]) / 2 * Math.PI / 180;
    const dx = (o.slon[b] - o.slon[a]) * M_PER_DEG_LON * Math.cos(lat), dy = (o.slat[b] - o.slat[a]) * M_PER_DEG_LAT, dz = o.salt[b] - o.salt[a];
    return Math.sqrt(dx * dx + dy * dy + dz * dz) / dt;
  }

  // A changing property (TAS, LockedTarget...) as it stood at time t, or null
  function valueAt(o, k, t) {
    const s = o.series && o.series[k];
    if (!s || !s.t.length) return o.props[k] !== undefined ? o.props[k] : null;
    if (t < s.t[0]) return null;
    let lo = 0, hi = s.t.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s.t[m] <= t) lo = m; else hi = m - 1; }
    return s.v[lo];
  }

  // The ids of everything an object is locked on to at time t, the main one first
  function locksAt(o, t) {
    const l = o.locks;
    if (!l || t < l.t[0]) return [];
    const mode = valueAt(o, 'LockedTargetMode', t);
    if (mode !== null && !(+mode > 0)) return [];
    let lo = 0, hi = l.t.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l.t[m] <= t) lo = m; else hi = m - 1; }
    return [...new Set(l.v[lo])].filter((id) => id && id !== '0');
  }

  function metres(lon1, lat1, lon2, lat2) {
    const dx = (lon2 - lon1) * M_PER_DEG_LON * Math.cos((lat1 + lat2) / 2 * Math.PI / 180), dy = (lat2 - lat1) * M_PER_DEG_LAT;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // An angle a part of the way to another, the short way round
  function turn(a, b, f) {
    let d = b - a;
    if (d > 180) d -= 360; else if (d < -180) d += 360;
    return a + d * f;
  }

  // The track an object flew between t-from and t, for trails: [[lon,lat], ...]
  function trail(o, from, t) {
    const out = [];
    const st = o.st;
    let lo = 0, hi = st.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (st[m] < from) lo = m + 1; else hi = m; }
    for (let i = lo; i < st.length && st[i] <= t; i++) out.push([o.slon[i], o.slat[i]]);
    return out;
  }
  // The same, with each point's height, heading, roll and pitch, for ribbons along the wings
  function track(o, from, t) {
    const out = [], st = o.st;
    let lo = 0, hi = st.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (st[m] < from) lo = m + 1; else hi = m; }
    for (let i = lo; i < st.length && st[i] <= t; i++) out.push({ lon: o.slon[i], lat: o.slat[i], alt: o.salt[i], hdg: o.shdg[i], roll: o.sroll[i], pitch: o.spitch[i] });
    return out;
  }

  window.ACMI = { load, loadStream, parse, stateAt, sideAt, trail, track, kindOf, valueAt, locksAt, metres };
})();
