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
 * Exposes window.ACMI = { load(bytes) -> Promise<recording>, parse(text), stateAt(obj, t) }.
 */
(function () {
  'use strict';

  const M_PER_DEG_LAT = 110574, M_PER_DEG_LON = 111320;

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

  async function load(bytes) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    return parse(decodeText(isZip ? await unzipFirst(bytes) : bytes));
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
    if (has('Air')) return has('Rotorcraft') ? 'heli' : 'air';
    if (has('Sea')) return 'sea';
    if (has('Ground') || has('Static')) return (has('Building') || has('Bullseye') || has('Aerodrome')) ? 'building' : 'ground';
    if (has('Navaid') || has('Waypoint') || has('Bullseye')) return 'marker';
    return 'other';
  }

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
  function parse(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const raw = text.split(/\r?\n/);
    const meta = {};
    const objects = new Map();
    const events = [];
    let t = 0, tMax = 0, tMin = Infinity, refLon = 0, refLat = 0, sawHeader = false;

    function obj(id) {
      let o = objects.get(id);
      if (!o) {
        o = {
          id, props: {}, kind: 'other', t0: t, t1: null, destroyedAt: null,
          // the last full T, so an empty field means "unchanged"
          cur: [NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN], flat: false,
          st: [], slon: [], slat: [], salt: [], shdg: [],
        };
        objects.set(id, o);
      }
      return o;
    }

    function applyT(o, value) {
      const f = value.split('|');
      const c = o.cur;
      let map;
      if (f.length === 3) map = [0, 1, 2];
      else if (f.length === 5) map = [0, 1, 2, 6, 7];
      else if (f.length === 6) map = [0, 1, 2, 3, 4, 5];
      else map = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      for (let i = 0; i < f.length && i < map.length; i++) if (f[i] !== '') c[map[i]] = +f[i];
      let lon, lat;
      if (!isNaN(c[0]) && !isNaN(c[1])) { lon = refLon + c[0]; lat = refLat + c[1]; }
      else if (!isNaN(c[6]) && !isNaN(c[7])) {
        // A flat-world recording: only native x/y in metres. Lay it on the map near the reference point.
        lon = refLon + c[6] / M_PER_DEG_LON; lat = refLat + c[7] / M_PER_DEG_LAT; o.flat = true;
      } else return;
      const hdg = !isNaN(c[8]) ? c[8] : c[5];
      const n = o.st.length;
      if (n && o.st[n - 1] === t) { o.slon[n - 1] = lon; o.slat[n - 1] = lat; o.salt[n - 1] = c[2]; o.shdg[n - 1] = hdg; return; }
      o.st.push(t); o.slon.push(lon); o.slat.push(lat); o.salt.push(isNaN(c[2]) ? 0 : c[2]); o.shdg.push(hdg);
      if (t < tMin) tMin = t;
    }

    for (let li = 0; li < raw.length; li++) {
      let line = raw[li];
      // a line ending in an odd number of backslashes carries on onto the next
      while (line.endsWith('\\') && /(^|[^\\])(\\\\)*\\$/.test(line) && li + 1 < raw.length) line = line.slice(0, -1) + '\n' + raw[++li];
      if (!line || line.startsWith('//')) continue;
      const c0 = line[0];
      if (c0 === '#') { t = parseFloat(line.slice(1)) || 0; if (t > tMax) tMax = t; continue; }
      if (c0 === '-') {
        const o = objects.get(line.slice(1).trim());
        if (o && o.t1 === null) o.t1 = t;
        continue;
      }
      if (line.startsWith('FileType=')) { sawHeader = true; meta.fileType = line.slice(9); continue; }
      if (line.startsWith('FileVersion=')) { meta.fileVersion = line.slice(12); continue; }
      const fields = splitFields(line);
      const id = fields[0];
      if (id === '0') {
        for (let i = 1; i < fields.length; i++) {
          const eq = fields[i].indexOf('=');
          if (eq < 0) continue;
          const k = fields[i].slice(0, eq), v = fields[i].slice(eq + 1);
          if (k === 'Event') {
            const p = v.split('|');
            // Event=Type|id|id|text. The text is always last, but be kind to "Type|id" without it.
            const ids = p.length > 2 ? p.slice(1, -1) : p.slice(1);
            events.push({ t, type: p[0], ids: ids.filter(Boolean), text: p.length > 2 ? p[p.length - 1] : '' });
          } else {
            meta[k] = v;
            if (k === 'ReferenceLongitude') refLon = +v || 0;
            if (k === 'ReferenceLatitude') refLat = +v || 0;
          }
        }
        continue;
      }
      const o = obj(id);
      for (let i = 1; i < fields.length; i++) {
        const fv = fields[i];
        const eq = fv.indexOf('=');
        if (eq < 0) continue;
        const k = fv.slice(0, eq);
        if (k === 'T') applyT(o, fv.slice(eq + 1));
        else {
          o.props[k] = fv.slice(eq + 1);
          if (k === 'Type') o.kind = kindOf(o.props.Type);
        }
      }
    }
    if (!sawHeader && !objects.size) throw new Error('This does not look like a Tacview recording');

    // Destroyed events mark their target
    for (const e of events) {
      if (e.type === 'Destroyed') for (const id of e.ids) { const o = objects.get(id); if (o && o.destroyedAt === null) o.destroyedAt = e.t; }
    }

    const list = [];
    for (const o of objects.values()) {
      if (!o.st.length) continue;
      o.t0 = o.st[0];
      // Never removed: weapons end at their last sample. Anything else is only
      // standing still (exporters skip objects that haven't moved), so it stays.
      if (o.t1 === null) o.t1 = ['missile', 'bomb', 'shell', 'decoy'].includes(o.kind) ? o.st[o.st.length - 1] : tMax;
      o.st = Float64Array.from(o.st); o.slon = Float64Array.from(o.slon); o.slat = Float64Array.from(o.slat);
      o.salt = Float32Array.from(o.salt); o.shdg = Float32Array.from(o.shdg);
      // No heading recorded: take it from the movement
      for (let i = 0; i < o.st.length; i++) {
        if (!isNaN(o.shdg[i])) continue;
        const j = i + 1 < o.st.length ? i + 1 : i - 1;
        if (j < 0) { o.shdg[i] = 0; continue; }
        const a = j > i ? i : j, b = j > i ? j : i;
        o.shdg[i] = bearing(o.slon[a], o.slat[a], o.slon[b], o.slat[b]);
      }
      o.name = o.props.Name || o.props.ShortName || o.props.Type || o.id;
      o.side = sideOf(o.props);
      delete o.cur;
      list.push(o);
    }

    if (!isFinite(tMin)) tMin = 0;
    const bounds = boundsOf(list);
    return {
      meta, events, objects: list, byId: new Map(list.map((o) => [o.id, o])),
      start: tMin, end: Math.max(tMax, tMin), bounds,
      flat: list.some((o) => o.flat),
      title: meta.Title || meta.Mission || 'Untitled recording',
    };
  }

  function sideOf(p) {
    const s = ((p.Color || '') + ' ' + (p.Coalition || '')).toLowerCase();
    if (/blue|ally|allies|boscali|bdf/.test(s)) return 'blue';
    if (/red|enemy|enemies|primeva|pala/.test(s)) return 'red';
    if (/green/.test(s)) return 'green';
    if (/orange|yellow/.test(s)) return 'orange';
    return 'neutral';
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
    if (i + 1 >= n || t <= st[i]) return { lon: o.slon[i], lat: o.slat[i], alt: o.salt[i], hdg: o.shdg[i], spd: speedAt(o, i) };
    const f = (t - st[i]) / (st[i + 1] - st[i]);
    let dh = o.shdg[i + 1] - o.shdg[i];
    if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    return {
      lon: o.slon[i] + (o.slon[i + 1] - o.slon[i]) * f,
      lat: o.slat[i] + (o.slat[i + 1] - o.slat[i]) * f,
      alt: o.salt[i] + (o.salt[i + 1] - o.salt[i]) * f,
      hdg: (o.shdg[i] + dh * f + 360) % 360,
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

  // The track an object flew between t-from and t, for trails: [[lon,lat], ...]
  function trail(o, from, t) {
    const out = [];
    const st = o.st;
    let lo = 0, hi = st.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (st[m] < from) lo = m + 1; else hi = m; }
    for (let i = lo; i < st.length && st[i] <= t; i++) out.push([o.slon[i], o.slat[i]]);
    return out;
  }

  window.ACMI = { load, parse, stateAt, trail, kindOf };
})();
