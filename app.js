/* After Action: replays a Tacview recording on a tilted holo table.
 *
 * MapLibre draws the ground (a grid for now: the game's own terrain is a later
 * step) and moves the camera. The units are drawn on a canvas over it every
 * frame, from where each one is at the replay's current time.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const css = getComputedStyle(document.documentElement);
  const COLOR = {};
  for (const k of ['blue', 'red', 'green', 'orange', 'violet', 'neutral', 'ui', 'ui-hi', 'dim']) COLOR[k] = css.getPropertyValue('--' + k).trim();
  const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
  const TRAIL = { air: 45, heli: 30, missile: 12, bomb: 12, shell: 2, ground: 0, sea: 0, building: 0, decoy: 0, marker: 0, other: 0 };
  const WEAPON = new Set(['missile', 'bomb', 'shell', 'decoy']);
  const ALT_EXAGGERATION = 2.5;   // stalks are drawn taller than life, so low flying still shows

  const store = {
    get(k, d) { try { const v = localStorage.getItem('aar.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('aar.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };

  const state = {
    rec: null, t: 0, playing: false, speedIdx: store.get('speedIdx', 2),
    selected: null, follow: false, tilt: true,
    weapons: store.get('weapons', true), labels: store.get('labels', true), imperial: store.get('imperial', false),
    locks: store.get('locks', true),
  };

  // ---------- map ----------
  const map = new maplibregl.Map({
    container: 'map',
    style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#02070d' } }] },
    center: [0, 0], zoom: 8, pitch: 50, maxPitch: 75, attributionControl: false, dragRotate: true,
  });
  map.on('load', () => { addGrid([[-1, -1], [1, 1]]); boot(); });

  function addGrid(bounds) {
    // Lines every 10 km (a kilometre-ish grid looks like a plotting table), in a box a bit bigger than the fight.
    const [[w, s], [e, n]] = bounds;
    const pad = 0.25, kmLat = 1 / 110.574, kmLon = 1 / (111.32 * Math.cos(((s + n) / 2) * Math.PI / 180));
    const step = 10, W = w - pad, E = e + pad, S = s - pad, N = n + pad;
    const major = [], minor = [];
    const lon0 = Math.floor(W / (kmLon * step)), lon1 = Math.ceil(E / (kmLon * step));
    const lat0 = Math.floor(S / (kmLat * step)), lat1 = Math.ceil(N / (kmLat * step));
    for (let i = lon0; i <= lon1; i++) (i % 5 ? minor : major).push([[i * kmLon * step, lat0 * kmLat * step], [i * kmLon * step, lat1 * kmLat * step]]);
    for (let j = lat0; j <= lat1; j++) (j % 5 ? minor : major).push([[lon0 * kmLon * step, j * kmLat * step], [lon1 * kmLon * step, j * kmLat * step]]);
    const fc = (lines) => ({ type: 'FeatureCollection', features: lines.map((c) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c } })) });
    const box = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[w, s], [e, s], [e, n], [w, n], [w, s]] } }] };
    for (const [id, data] of [['grid-minor', fc(minor)], ['grid-major', fc(major)], ['area', box]]) {
      if (map.getSource(id)) map.getSource(id).setData(data);
      else map.addSource(id, { type: 'geojson', data });
    }
    if (!map.getLayer('grid-minor')) {
      map.addLayer({ id: 'grid-minor', type: 'line', source: 'grid-minor', paint: { 'line-color': '#8fe3ff', 'line-opacity': 0.07, 'line-width': 1 } });
      map.addLayer({ id: 'grid-major', type: 'line', source: 'grid-major', paint: { 'line-color': '#8fe3ff', 'line-opacity': 0.18, 'line-width': 1 } });
      map.addLayer({ id: 'area', type: 'line', source: 'area', paint: { 'line-color': '#8fe3ff', 'line-opacity': 0.35, 'line-width': 1, 'line-dasharray': [4, 4] } });
    }
  }

  // ---------- terrain ----------
  // Made on this computer by tools/extract_terrain.py from the player's own copy of
  // the game, into terrain/ (which git ignores). Without it the fight sits on the grid.
  const LOOKS = ['holo', 'colour', 'none'];
  let terrainIndex = null, terrainMap = null, terrainLayers = [];
  state.look = store.get('look', 'holo');

  // The names the game's menus use ("FS-12 Revoker" for "Fighter1"), from the same extraction
  let unitNames = {};
  async function loadTerrainIndex() {
    try { const r = await fetch('terrain/index.json'); if (r.ok) terrainIndex = (await r.json()).maps || {}; }
    catch (e) { terrainIndex = null; }
    try { const r = await fetch('terrain/units.json'); if (r.ok) unitNames = (await r.json()).units || {}; }
    catch (e) { unitNames = {}; }
  }
  function shownName(o) {
    const u = unitNames[o.name] || unitNames[String(o.name).toLowerCase()];
    return u ? u.name : null;
  }

  function pickTerrain(rec) {
    if (!terrainIndex) return null;
    const th = (rec.meta.Theater || '').toLowerCase();
    for (const [key, m] of Object.entries(terrainIndex)) {
      if (th && m.match.some((s) => th.includes(s.toLowerCase()))) return Object.assign({ key }, m);
    }
    return null;
  }

  function applyTerrain() {
    for (const id of terrainLayers) { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); }
    terrainLayers = [];
    const m = terrainMap, look = state.look;
    const tiles = m && look !== 'none' && (m.looks[look] || m.looks[Object.keys(m.looks)[0]]);
    if (tiles) {
      tiles.forEach((t, i) => {
        const id = 'terrain-' + i;
        map.addSource(id, { type: 'image', url: 'terrain/' + m.key + '/' + t.url, coordinates: t.coordinates });
        map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-fade-duration': 0, 'raster-opacity': look === 'colour' ? 0.85 : 1, 'raster-resampling': 'linear' } }, 'grid-minor');
        terrainLayers.push(id);
      });
    }
    const on = !!tiles;
    map.setPaintProperty('grid-minor', 'line-opacity', on ? 0.04 : 0.07);
    map.setPaintProperty('grid-major', 'line-opacity', on ? 0.12 : 0.18);
    setStatus();
  }

  function cycleLook() {
    state.look = LOOKS[(LOOKS.indexOf(state.look) + 1) % LOOKS.length];
    store.set('look', state.look);
    applyTerrain();
  }

  // ---------- canvas ----------
  const cv = $('units'), ctx = cv.getContext('2d');
  let dpr = 1;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px';
  }
  addEventListener('resize', resize); resize();

  function sideColor(o) { return COLOR[o.disp || o.side] || COLOR.neutral; }

  // How many screen pixels a metre of altitude gets at this point and zoom
  function pxPerMetre(lat) {
    return (512 * Math.pow(2, map.getZoom())) / (40075016.686 * Math.cos(lat * Math.PI / 180));
  }

  let shown = [];   // what was drawn this frame, for clicking: {o, x, y}
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    shown = [];
    const rec = state.rec;
    if (!rec) return;
    const t = state.t, bearing = map.getBearing(), pitch = map.getPitch() * Math.PI / 180;
    const lift = Math.sin(pitch) * ALT_EXAGGERATION;
    const placed = [], zoom = map.getZoom();

    // Wrecks first, under everything
    for (const o of rec.objects) {
      if (o.destroyedAt === null || o.destroyedAt > t || WEAPON.has(o.kind)) continue;
      const s = ACMI.stateAt(o, Math.min(o.destroyedAt, o.t1)) || lastState(o);
      if (!s) continue;
      const p = map.project([s.lon, s.lat]);
      const age = t - o.destroyedAt;
      ctx.strokeStyle = sideColor(o); ctx.globalAlpha = 0.6; ctx.lineWidth = 1.5;
      cross(p.x, p.y, 5);
      if (age < 4) {   // one expanding ring when it goes, the same whether playing or scrubbing
        ctx.globalAlpha = 1 - age / 4; ctx.strokeStyle = COLOR.orange; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, 6 + age * 14, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    for (const o of rec.objects) {
      if (o.kind === 'marker') continue;
      if (WEAPON.has(o.kind) && !state.weapons) continue;
      if (o.destroyedAt !== null && o.destroyedAt <= t && !WEAPON.has(o.kind)) continue;
      const s = ACMI.stateAt(o, t);
      if (!s) continue;
      const g = map.project([s.lon, s.lat]);
      const flying = o.kind === 'air' || o.kind === 'heli' || o.kind === 'missile' || o.kind === 'bomb' || o.kind === 'para';
      // Stalks stand on the ground, so they show height above it, not above the sea:
      // on Inverno a parked aircraft is 1,100 m above sea level.
      const ground = flying ? groundAt(o, t, s.alt) : 0;
      const h = flying ? Math.max(0, s.alt - ground) * pxPerMetre(s.lat) * lift : 0;
      const col = sideColor(o);

      // trail, lifted to its own altitude
      const tl = TRAIL[o.kind] || 0;
      if (tl) {
        const pts = ACMI.trail(o, t - tl, t);
        if (pts.length > 1) {
          ctx.strokeStyle = col; ctx.lineWidth = WEAPON.has(o.kind) ? 1.2 : 1.5;
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const q = map.project(pts[i]);
            const qa = flying ? Math.max(0, altAtIndex(o, t - tl, i) - ground) * pxPerMetre(pts[i][1]) * lift : 0;
            ctx.globalAlpha = 0.15 + 0.6 * (i / pts.length);
            if (i) { ctx.lineTo(q.x, q.y - qa); ctx.stroke(); ctx.beginPath(); }
            ctx.moveTo(q.x, q.y - qa);
          }
          ctx.lineTo(g.x, g.y - h); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // altitude stalk and its shadow on the ground
      if (h > 2) {
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(g.x, g.y - h); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(g.x, g.y, 4, 4 * Math.cos(pitch), 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (o.kind === 'explosion') {   // a flash that spreads and fades over three seconds
        const age = t - o.t0, ea = 0;   // no height above ground to stand it on, so it flashes on the map
        ctx.strokeStyle = COLOR.orange; ctx.lineWidth = 2; ctx.globalAlpha = Math.max(0, 1 - age / 3);
        ctx.beginPath(); ctx.arc(g.x, g.y - ea, 4 + age * 12, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        continue;
      }
      const x = g.x, y = g.y - h;
      const rot = (s.hdg - bearing) * Math.PI / 180;
      ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
      icon(o.kind, x, y, rot);
      if (o === state.selected) {
        ctx.strokeStyle = COLOR['ui-hi']; ctx.lineWidth = 1;
        ctx.strokeRect(x - 11, y - 11, 22, 22);
      }
      // Labels for aircraft and ships; ground units only close up, where there's room
      const labelled = o.kind === 'air' || o.kind === 'heli' || o.kind === 'sea' ? true : o.kind === 'ground' ? zoom >= 11.5 : false;
      if (state.labels && (labelled || o === state.selected)) {
        ctx.font = '11px "Share Tech Mono", monospace';
        const text = label(o), w = ctx.measureText(text).width + 4;
        // Two units side by side would print over each other: move the later label down a line
        let ly = y - 6;
        for (let tries = 0; tries < 4 && placed.some((r) => x + 10 < r.x + r.w && r.x < x + 10 + w && Math.abs(r.y - ly) < 24); tries++) ly += 24;
        placed.push({ x: x + 10, y: ly, w });
        if (ly !== y - 6) { ctx.strokeStyle = col; ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(x + 9, ly - 4); ctx.stroke(); }
        ctx.fillStyle = col; ctx.globalAlpha = 0.9;
        ctx.fillText(text, x + 10, ly);
        if (flying) { ctx.fillStyle = COLOR.dim; ctx.fillText(fmtAlt(s.alt), x + 10, ly + 12); }
        ctx.globalAlpha = 1;
      }
      shown.push({ o, x, y });
    }

    // Radar locks: a dashed line from whoever holds the lock to what it's locked on to.
    // Missiles get a fainter one to their target.
    if (state.locks) {
      const where = new Map(shown.map((s) => [s.o.id, s]));
      ctx.setLineDash([4, 5]); ctx.lineWidth = 1;
      for (const s of shown) {
        const o = s.o;
        const isWeapon = o.kind === 'missile' || o.kind === 'bomb';
        if (!isWeapon && o.kind !== 'air' && o.kind !== 'heli' && o.kind !== 'ground' && o.kind !== 'sea') continue;
        const mode = ACMI.valueAt(o, 'LockedTargetMode', t);
        if (!isWeapon && mode !== null && !(+mode > 0)) continue;
        const tgt = where.get(ACMI.valueAt(o, 'LockedTarget', t));
        if (!tgt || tgt.o === o) continue;
        ctx.strokeStyle = sideColor(o);
        ctx.globalAlpha = isWeapon ? 0.25 : (o === state.selected || tgt.o === state.selected ? 0.8 : 0.35);
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(tgt.x, tgt.y); ctx.stroke();
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
  }

  // The ground's height under something flying: its altitude less its height above
  // ground (AGL), when the recording has it. Weapons and parachutists have no AGL of
  // their own, so they take the ground under whoever launched them, or ejected.
  function groundAt(o, t, alt) {
    const agl = ACMI.valueAt(o, 'AGL', t);
    if (agl !== null && agl !== '') return alt - +agl;
    if (o._ground === undefined) {
      o._ground = 0;
      const p = o.shooter || o.ejectedFrom;
      if (p) {
        const pt = Math.max(p.t0, Math.min(o.t0, p.t1)), ps = ACMI.stateAt(p, pt), pa = ACMI.valueAt(p, 'AGL', pt);
        if (ps && pa !== null && pa !== '') o._ground = ps.alt - +pa;
      }
    }
    return o._ground;
  }

  function lastState(o) {
    const n = o.st.length - 1;
    return n < 0 ? null : { lon: o.slon[n], lat: o.slat[n], alt: o.salt[n], hdg: o.shdg[n] };
  }
  // altitude of the i-th trail point (trail() starts at the first sample at or after from)
  function altAtIndex(o, from, i) {
    let lo = 0, hi = o.st.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (o.st[m] < from) lo = m + 1; else hi = m; }
    return o.salt[Math.min(lo + i, o.st.length - 1)];
  }

  function cross(x, y, r) {
    ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
  }

  function icon(kind, x, y, rot) {
    ctx.save(); ctx.translate(x, y);
    switch (kind) {
      case 'air':   // a chevron pointing where it flies
        ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 2); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); break;
      case 'heli':
        ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.stroke(); ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.moveTo(0, -8); ctx.lineTo(0, 8); ctx.stroke(); break;
      case 'missile': case 'bomb':
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill(); break;
      case 'shell': case 'decoy':
        ctx.globalAlpha = 0.7; ctx.fillRect(-1, -1, 2, 2); break;
      case 'ground':
        ctx.rotate(rot); ctx.strokeRect(-4, -4, 8, 8); ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -8); ctx.stroke(); break;
      case 'sea':
        ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(4, 0); ctx.lineTo(3, 7); ctx.lineTo(-3, 7); ctx.lineTo(-4, 0); ctx.closePath(); ctx.stroke(); break;
      case 'building':
        ctx.globalAlpha = 0.3; ctx.fillRect(-1.5, -1.5, 3, 3); break;
      case 'para':   // a canopy over a dot
        ctx.beginPath(); ctx.arc(0, -3, 5, Math.PI, 0); ctx.stroke(); ctx.fillRect(-1, 2, 2, 2); break;
      default:
        ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function label(o) {
    const p = o.props;
    const n = o.kind === 'para' ? 'PILOT' : shownName(o) || String(o.name).replace(/_/g, ' ');
    if (p.Pilot && p.Pilot !== o.name) return n + ' · ' + p.Pilot;
    return n;
  }

  // ---------- units & time ----------
  function fmtAlt(m) { return state.imperial ? Math.round(m * 3.28084 / 10) * 10 + ' ft' : Math.round(m / 10) * 10 + ' m'; }
  function fmtSpd(ms) { return state.imperial ? Math.round(ms * 1.94384) + ' kt' : Math.round(ms * 3.6) + ' km/h'; }
  function fmtT(s) {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0');
  }
  function zulu(t) {
    const ref = state.rec && Date.parse(state.rec.meta.ReferenceTime || '');
    if (!ref) return '';
    return new Date(ref + t * 1000).toISOString().slice(11, 19) + 'Z';
  }

  // ---------- loading ----------
  async function openBytes(bytes, label) {
    setStatus('READING ' + label.toUpperCase() + '…');
    let rec;
    try { rec = await ACMI.load(bytes); }
    catch (e) { setStatus('COULD NOT READ ' + label.toUpperCase() + ': ' + e.message); return; }
    inferShooters(rec);
    state.rec = rec; state.t = rec.start; state.selected = rec.player || null; state.follow = false;
    $('title').textContent = rec.title.toUpperCase();
    const bits = [];
    if (rec.meta.ReferenceTime) bits.push(rec.meta.ReferenceTime.slice(0, 10));
    if (rec.meta.Author) bits.push(rec.meta.Author);
    bits.push(rec.objects.filter((o) => o.kind === 'air' || o.kind === 'heli').length + ' AIRCRAFT');
    bits.push(fmtT(rec.end - rec.start));
    $('sub').textContent = bits.join(' // ').toUpperCase();
    $('len').textContent = fmtT(rec.end - rec.start);
    terrainMap = pickTerrain(rec);
    if (terrainMap) {   // the grid covers the whole map, so it lines up with the terrain
      const hx = terrainMap.size[0] / 2 / 111319.49, hz = terrainMap.size[1] / 2 / 111319.49;
      addGrid([[-hx + 0.25, -hz + 0.25], [hx - 0.25, hz - 0.25]]);
    } else addGrid(rec.bounds);
    applyTerrain();
    frame(false);
    buildRoster(); buildTicks();
    $('picker').hidden = true;
    setStatus();
    document.title = 'AFTER ACTION // ' + rec.title.toUpperCase();
  }

  async function openFromServer(f) {
    const r = await fetch('/api/recording?id=' + encodeURIComponent(f.id));
    if (!r.ok) { setStatus('COULD NOT OPEN ' + f.name); return; }
    store.set('last', f.id);
    history.replaceState(null, '', '?id=' + encodeURIComponent(f.id));
    await openBytes(new Uint8Array(await r.arrayBuffer()), f.name);
  }

  // Who fired each weapon, and who killed whom. A recording may say neither:
  // Nuclear Option gives weapons no Parent and writes no Destroyed events. So:
  //  - the shooter is the Parent, or else the nearest unit on the weapon's side
  //    where it first appears;
  //  - the kill goes to the weapon that ended closest to the victim just before
  //    it went, favouring one that was locked on to it.
  function at(o, t) { return ACMI.stateAt(o, Math.max(o.t0, Math.min(t, o.t1))) || lastState(o); }
  function dist3(a, b) { return Math.hypot(ACMI.metres(a.lon, a.lat, b.lon, b.lat), (a.alt || 0) - (b.alt || 0)); }

  function inferShooters(rec) {
    const launchers = rec.objects.filter((o) => ['air', 'heli', 'ground', 'sea'].includes(o.kind));
    const weapons = rec.objects.filter((o) => o.kind === 'missile' || o.kind === 'bomb' || o.kind === 'shell');
    for (const w of weapons) {
      let s = w.props.Parent ? rec.byId.get(w.props.Parent) : null;
      if (!s) {
        const w0 = { lon: w.slon[0], lat: w.slat[0], alt: w.salt[0] };
        let bd = w.kind === 'shell' ? 2500 : 1500;
        for (const o of launchers) {
          if (w.side !== 'neutral' && o.side !== w.side) continue;
          if (w.t0 < o.t0 || w.t0 > o.t1 + 0.5) continue;
          const d = dist3(at(o, w.t0), w0);
          if (d < bd) { bd = d; s = o; }
        }
      }
      w.shooter = s || null;
      if (w.side === 'neutral' && s) w.side = s.side;   // shells don't say whose they are
      w.target = rec.byId.get(ACMI.valueAt(w, 'LockedTarget', w.t1)) || null;
    }
    rec.kills = [];
    for (const v of rec.objects) {
      if (v.destroyedAt === null || WEAPON.has(v.kind) || ['para', 'marker', 'explosion', 'other'].includes(v.kind)) continue;
      let best = null, bestScore = Infinity;
      for (const w of weapons) {
        const dt = v.destroyedAt - w.t1;
        if (dt < -1.5 || dt > 12 || w.shooter === v) continue;
        const d = dist3(lastState(w), at(v, w.t1));
        const locked = w.target === v;
        if (d > (locked ? 1500 : w.kind === 'shell' ? 200 : 400)) continue;
        const score = d + Math.max(0, dt) * 40 - (locked ? 400 : 0);
        if (score < bestScore) { bestScore = score; best = w; }
      }
      if (v.kind === 'building' && !best) continue;   // scenery that just went: not news
      rec.kills.push({ t: v.destroyedAt, victim: v, weapon: best, shooter: best ? best.shooter : null, inferred: !!v.inferredKill });
    }
    rec.kills.sort((a, b) => a.t - b.t);

    // You: the aircraft flown by the recording's author. Your side is drawn blue,
    // whoever you fight red, the way a briefing screen would.
    rec.player = rec.objects.find((o) => o.props.Pilot && rec.meta.Author && o.props.Pilot === rec.meta.Author) ||
      (rec.objects.filter((o) => o.props.Pilot).length === 1 ? rec.objects.find((o) => o.props.Pilot) : null);
    const friendly = rec.player ? rec.player.side : null;
    for (const o of rec.objects) {
      o.disp = !friendly || o.side === 'neutral' || o.side === 'green' ? o.side : (o.side === friendly ? 'blue' : 'red');
    }
  }

  // ---------- roster, ticks, feed, card ----------
  const SIDE_ORDER = ['blue', 'red', 'orange', 'violet', 'green', 'neutral'];
  const KIND_ORDER = { air: 0, heli: 1, sea: 2, ground: 3, building: 4, other: 5 };
  function buildRoster() {
    const el = $('roster'); el.innerHTML = '';
    const rec = state.rec;
    const units = rec.objects.filter((o) => !WEAPON.has(o.kind) && !['marker', 'building', 'para', 'explosion', 'other'].includes(o.kind));
    const sides = SIDE_ORDER.filter((s) => units.some((o) => o.side === s));
    if (rec.player) sides.sort((a, b) => (b === rec.player.side) - (a === rec.player.side));   // yours first
    for (const side of sides) {
      const us = units.filter((o) => o.side === side).sort((a, b) => (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || a.name.localeCompare(b.name));
      const h = document.createElement('h3'); h.className = us[0].disp || side;
      const sideName = (us.find((o) => o.props.Coalition) || {}).props;
      const friend = rec.player ? (side === rec.player.side ? ' · FRIENDLY' : (us[0].disp === 'red' ? ' · HOSTILE' : '')) : '';
      h.textContent = ((sideName && sideName.Coalition) || side).toUpperCase() + friend + ' · ' + us.length;
      el.appendChild(h);
      // A big multiplayer map has hundreds of vehicles: past 25, they're one line
      const ground = us.filter((o) => o.kind === 'ground');
      const many = ground.length > 25;
      for (const o of many ? us.filter((u) => u.kind !== 'ground') : us) {
        const d = document.createElement('div'); d.className = 'u' + (o === rec.player ? ' you' : '');
        d.innerHTML = '<span></span><small></small>';
        d.firstChild.textContent = label(o);
        d.lastChild.textContent = kindWord(o) + ' ' + o.id.replace(/^0+/, '');
        d.title = 'Object ' + o.id;
        d.onclick = () => { select(o, true); };
        o._row = d;
        el.appendChild(d);
      }
      if (many) {
        const d = document.createElement('div'); d.className = 'u more';
        d.innerHTML = '<span></span><small>GND</small>';
        d.firstChild.textContent = '+ ' + ground.length + ' ground units (click one on the map)';
        el.appendChild(d);
      }
    }
  }
  function kindWord(o) { return { air: 'AIR', heli: 'HELO', sea: 'SEA', ground: 'GND', other: '' }[o.kind] || ''; }

  function updateRoster() {
    const t = state.t;
    for (const o of state.rec.objects) {
      if (!o._row) continue;
      const dead = o.destroyedAt !== null && o.destroyedAt <= t;
      const gone = !dead && (t < o.t0 || t > o.t1);
      o._row.classList.toggle('dead', dead);
      o._row.classList.toggle('gone', gone);
      o._row.classList.toggle('sel', o === state.selected);
    }
  }

  function buildTicks() {
    const el = $('ticks'); el.innerHTML = '';
    const rec = state.rec, len = rec.end - rec.start || 1;
    for (const k of rec.kills) {
      const i = document.createElement('i');
      i.style.left = ((k.t - rec.start) / len * 100) + '%';
      if (k.victim.disp === 'red') i.className = 'blue';   // a kill by your side shows blue
      i.title = fmtT(k.t - rec.start) + '  ' + k.victim.name;
      el.appendChild(i);
    }
  }

  let lastFeed = '';
  function updateFeed() {
    const rec = state.rec, t = state.t;
    const recent = rec.kills.filter((k) => k.t <= t && t - k.t < 25).slice(-5);
    const key = recent.map((k) => k.victim.id + k.t).join();
    if (key === lastFeed) return;
    lastFeed = key;
    const el = $('feed'); el.innerHTML = '';
    for (const k of recent) {
      const li = document.createElement('li');
      li.className = k.victim.disp === 'red' ? 'ally-kill' : 'kill';
      const gun = k.weapon && k.weapon.kind === 'shell';
      const by = k.shooter ? label(k.shooter) + (k.weapon ? ' (' + (gun ? 'GUNS' : label(k.weapon)) + ')' : '') : (k.weapon ? (gun ? 'GUNS' : label(k.weapon)) : 'CAUSE UNKNOWN');
      li.innerHTML = '<span class="t"></span><span class="m"></span>';
      li.firstChild.textContent = fmtT(k.t - rec.start);
      li.lastChild.textContent = (k.victim.kind === 'air' || k.victim.kind === 'heli' ? 'SPLASH ' : 'DESTROYED ') + label(k.victim) +
        ' — ' + by + (k.victim.ejectedAt != null ? ' · PILOT EJECTED' : '');
      el.appendChild(li);
    }
  }

  function updateCard() {
    const o = state.selected, el = $('card');
    if (!o) { el.hidden = true; return; }
    el.hidden = false;
    const s = ACMI.stateAt(o, state.t);
    const dead = o.destroyedAt !== null && o.destroyedAt <= state.t;
    const rows = [['TYPE', shownName(o) ? o.name + ' · ' + (o.props.Type || o.kind) : (o.props.Type || o.kind)], ['PILOT', o.props.Pilot], ['GROUP', o.props.Group]];
    const v = (k) => { const x = ACMI.valueAt(o, k, state.t); return x === null || x === '' ? null : +x; };
    if (dead) rows.push(['STATUS', 'DESTROYED ' + fmtT(o.destroyedAt - state.rec.start) + (o.ejectedAt != null ? ' · EJECTED' : '')]);
    else if (s) {
      const tas = v('TAS'), mach = v('Mach'), agl = v('AGL'), aoa = v('AOA');
      rows.push(['ALT', fmtAlt(s.alt) + (agl !== null ? '  (' + fmtAlt(agl) + ' AGL)' : '')]);
      rows.push(['SPD', fmtSpd(tas !== null ? tas : s.spd) + (mach !== null ? '  M' + mach.toFixed(2) : '')]);
      rows.push(['HDG', String(Math.round(s.hdg)).padStart(3, '0') + '°' + (aoa !== null ? '  AOA ' + aoa.toFixed(1) + '°' : '')]);
      const mode = v('LockedTargetMode'), tgt = state.rec.byId.get(ACMI.valueAt(o, 'LockedTarget', state.t));
      if (tgt && (mode === null || mode > 0)) rows.push(['LOCK', label(tgt)]);
    }
    else rows.push(['STATUS', state.t < o.t0 ? 'NOT YET IN' : 'LEFT']);
    const kills = state.rec.kills.filter((k) => k.shooter === o && k.t <= state.t).length;
    if (kills) rows.push(['KILLS', String(kills)]);
    el.innerHTML = '<div class="n"></div>' + rows.filter((r) => r[1]).map(() => '<div><span class="k"></span><span class="v"></span></div>').join('') +
      (state.follow ? '<div class="follow">FOLLOWING · ESC TO STOP</div>' : '<div class="k" style="width:auto">F TO FOLLOW</div>');
    el.querySelector('.n').textContent = label(o).toUpperCase();
    const ks = el.querySelectorAll('.k'), vs = el.querySelectorAll('.v');
    rows.filter((r) => r[1]).forEach((r, i) => { ks[i].textContent = r[0]; vs[i].textContent = String(r[1]).toUpperCase(); });
  }

  function select(o, fly) {
    state.selected = o;
    if (!o) state.follow = false;
    if (o && fly) {
      const s = ACMI.stateAt(o, state.t) || lastState(o);
      if (s) map.easeTo({ center: [s.lon, s.lat], duration: 600 });
    }
    lastCard = -1;
  }

  // ---------- camera ----------
  function frame(animate) {
    if (!state.rec) return;
    map.fitBounds(state.rec.bounds, { padding: { top: 90, bottom: 120, left: 60, right: 280 }, pitch: state.tilt ? 50 : 0, bearing: map.getBearing(), duration: animate ? 800 : 0, maxZoom: 13 });
  }

  // ---------- the loop ----------
  let lastNow = performance.now(), lastCard = -1, lastUi = 0;
  function tick(now) {
    const dt = Math.min(1, (now - lastNow) / 1000);   // keeps real time on a slow frame, without leaping after a hidden tab
    lastNow = now;
    const rec = state.rec;
    if (rec && state.playing) {
      state.t += dt * SPEEDS[state.speedIdx];
      if (state.t >= rec.end) { state.t = rec.end; setPlaying(false); }
    }
    if (rec && state.follow && state.selected) {
      const s = ACMI.stateAt(state.selected, state.t);
      if (s) map.jumpTo({ center: [s.lon, s.lat] });
    }
    draw();
    if (rec && now - lastUi > 100) {   // the panels change ten times a second at most
      lastUi = now;
      const len = rec.end - rec.start || 1;
      if (!scrubbing) $('scrub').value = Math.round((state.t - rec.start) / len * 1000);
      $('elapsed').textContent = fmtT(state.t - rec.start);
      $('zulu').textContent = zulu(state.t);
      updateRoster(); updateFeed();
      const ck = Math.floor(state.t * 4);
      if (ck !== lastCard) { lastCard = ck; updateCard(); }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  function setPlaying(p) {
    if (p && state.rec && state.t >= state.rec.end) state.t = state.rec.start;
    state.playing = p && !!state.rec;
    $('play').textContent = state.playing ? '❚❚' : '▶';
  }
  function seek(t) {
    if (!state.rec) return;
    state.t = Math.max(state.rec.start, Math.min(state.rec.end, t));
    lastCard = -1;
  }
  function setSpeed(i) {
    state.speedIdx = Math.max(0, Math.min(SPEEDS.length - 1, i));
    store.set('speedIdx', state.speedIdx);
    const s = SPEEDS[state.speedIdx];
    $('speed').textContent = (s < 1 ? s : s) + '×';
  }
  setSpeed(state.speedIdx);

  // ---------- controls ----------
  let scrubbing = false;
  $('scrub').addEventListener('input', () => {
    scrubbing = true;
    if (state.rec) seek(state.rec.start + (state.rec.end - state.rec.start) * $('scrub').value / 1000);
  });
  $('scrub').addEventListener('change', () => { scrubbing = false; });
  $('play').onclick = () => setPlaying(!state.playing);
  $('speed').onclick = (e) => setSpeed(e.shiftKey ? state.speedIdx - 1 : (state.speedIdx + 1) % SPEEDS.length);
  $('open').onclick = () => showPicker();
  $('close-picker').onclick = () => { $('picker').hidden = true; };
  $('file').onchange = async () => {
    const f = $('file').files[0];
    if (f) await openBytes(new Uint8Array(await f.arrayBuffer()), f.name);
  };

  map.getCanvas().addEventListener('click', (e) => {
    const r = map.getCanvas().getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 16;
    for (const s of shown) {
      if (WEAPON.has(s.o.kind)) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = s.o; }
    }
    if (best || !state.follow) select(best, false);
  });
  map.on('dragstart', () => { if (state.follow) { state.follow = false; lastCard = -1; } });

  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    const k = e.key;
    if (k === ' ') { setPlaying(!state.playing); e.preventDefault(); }
    else if (k === 'ArrowRight') { seek(state.t + (e.shiftKey ? 60 : 10)); e.preventDefault(); }
    else if (k === 'ArrowLeft') { seek(state.t - (e.shiftKey ? 60 : 10)); e.preventDefault(); }
    else if (k === ']') setSpeed(state.speedIdx + 1);
    else if (k === '[') setSpeed(state.speedIdx - 1);
    else if (k === 'Home') frame(true);
    else if (k === 'f' || k === 'F') { if (state.selected) { state.follow = !state.follow; lastCard = -1; } }
    else if (k === 'Escape') { if (!$('picker').hidden) $('picker').hidden = true; else if (!$('help').hidden) $('help').hidden = true; else select(null); }
    else if (k === 't' || k === 'T') { state.tilt = !state.tilt; map.easeTo({ pitch: state.tilt ? 50 : 0, duration: 600 }); }
    else if (k === 'w' || k === 'W') { state.weapons = !state.weapons; store.set('weapons', state.weapons); }
    else if (k === 'l' || k === 'L') { state.labels = !state.labels; store.set('labels', state.labels); }
    else if (k === 'm' || k === 'M') cycleLook();
    else if (k === 'k' || k === 'K') { state.locks = !state.locks; store.set('locks', state.locks); }
    else if (k === 'r' || k === 'R') $('roster').classList.toggle('off');
    else if (k === 'u' || k === 'U') { state.imperial = !state.imperial; store.set('imperial', state.imperial); lastCard = -1; }
    else if (k === 'o' || k === 'O') showPicker();
    else if (k === 'h' || k === 'H') document.body.classList.toggle('bare');
    else if (k === '?') $('help').hidden = !$('help').hidden;
  });

  // drag and drop a file anywhere
  let dragDepth = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop').hidden = false; });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').hidden = true; } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', async (e) => {
    e.preventDefault(); dragDepth = 0; $('drop').hidden = true;
    const f = e.dataTransfer.files[0];
    if (f) await openBytes(new Uint8Array(await f.arrayBuffer()), f.name);
  });

  // ---------- picker ----------
  let listing = null;
  async function fetchList() {
    try { const r = await fetch('/api/recordings'); listing = await r.json(); }
    catch (e) { listing = { folders: [], recordings: [], offline: true }; }
    return listing;
  }
  async function showPicker() {
    $('picker').hidden = false;
    const ul = $('files'); ul.innerHTML = '<li class="empty">LOOKING…</li>';
    const l = await fetchList();
    ul.innerHTML = '';
    if (!l.recordings.length) {
      const li = document.createElement('li'); li.className = 'empty';
      li.textContent = l.offline ? 'No server: open a file instead, or start it with python server.py.' : 'No recordings found yet.';
      ul.appendChild(li);
    }
    for (const f of l.recordings) {
      const li = document.createElement('li');
      li.innerHTML = '<span></span><small></small>';
      li.firstChild.textContent = f.name;
      li.lastChild.textContent = new Date(f.modified * 1000).toLocaleString() + ' · ' + (f.size / 1048576).toFixed(1) + ' MB';
      li.title = f.folder;
      li.onclick = () => openFromServer(f);
      ul.appendChild(li);
    }
    $('folders').textContent = l.folders.length ? 'Looking in: ' + l.folders.filter((x) => x).join(' · ') : '';
  }

  function setStatus(msg) {
    const st = [];
    if (msg) st.push(msg);
    else if (state.rec) {
      if (terrainMap) st.push(terrainMap.name + ' · ' + (state.look === 'none' ? 'GRID ONLY' : state.look.toUpperCase()) + ' · M TO CHANGE');
      else if (!terrainIndex) st.push('NO TERRAIN YET: RUN tools/extract_terrain.py · GRID 10 KM');
      else st.push('NO TERRAIN FOR THIS MAP · GRID 10 KM');
      if (state.rec.flat) st.push('FLAT-WORLD RECORDING');
      if (state.rec.kills.some((k) => k.inferred)) st.push('KILLS WORKED OUT: THE FILE HAS NO KILL EVENTS');
      if (state.rec.meta.Theater && !terrainMap) st.push('MAP ' + state.rec.meta.Theater.replace(/^NuclearOption\./, '').toUpperCase());
      st.push('? FOR KEYS');
    } else st.push('? FOR KEYS');
    $('status').innerHTML = st.map((s) => '<div></div>').join('');
    [...$('status').children].forEach((d, i) => { d.textContent = st[i]; });
  }

  async function boot() {
    await loadTerrainIndex();
    setStatus();
    const want = new URLSearchParams(location.search).get('id') || store.get('last', null);
    const l = await fetchList();
    const f = (want && l.recordings.find((r) => r.id === want)) || null;
    if (f) await openFromServer(f);
    else showPicker();
  }

  window.aar = { state, map };   // for poking at from the console
})();
