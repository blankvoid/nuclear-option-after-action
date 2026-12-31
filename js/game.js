/* What After Action takes from the player's own copy of Nuclear Option: each map's
 * pictures, and the names the game gives its units. It is read in the browser,
 * from the game's folder on this computer, and kept in the browser's own storage
 * here, so it never travels anywhere and nobody has to share the game's art.
 *
 * Maps are found the way the game finds them: each level that has a MapSettings
 * names its size, its MapDetails (name and key) and its pictures. So any map built
 * that way is found too, not only the ones that ship today.
 *
 * Also the missions the game ships (their objectives, bases and briefings) and its own
 * table of unit values (radar and visual ranges).
 *
 * Until there's a game folder to read, the small maps in maps/ stand in: contours and
 * wireframe only, with no pictures, roads or missions. A briefing in somebody else's page
 * (embed.js) always uses one of them: simple(key).
 *
 * window.Game = { init, simple, setFolder, keepMaps, forget, mapFor, layers, relief, names, missionFor, statsOf, small, status }
 */
(function () {
  'use strict';

  const MAX = 4096;                 // the layers' longest side, in pixels
  const DEG = 111319.49;            // metres to a degree, the game's own figure, the same both ways
  const VERSION = 14;                // bump to rebuild everyone's cache when the recipe changes: what a mission gives, too

  // ---------- the browser's own storage ----------
  function idb() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('after-action', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('game');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  async function dbDo(mode, fn) {
    const d = await idb();
    return new Promise((ok, no) => {
      const tx = d.transaction('game', mode), r = fn(tx.objectStore('game'));
      tx.oncomplete = () => ok(r && r.result); tx.onerror = () => no(tx.error);
    });
  }
  const dbGet = (k) => dbDo('readonly', (s) => s.get(k)).catch(() => null);
  const dbPut = (k, v) => dbDo('readwrite', (s) => s.put(v, k)).catch(() => null);
  // the maps built from the game as it was before an update: never asked for again
  const dbPrune = (now) => dbDo('readwrite', (s) => {
    const r = s.getAllKeys();
    r.onsuccess = () => { for (const k of r.result) if (/^(relief|layers):/.test(k) && !String(k).endsWith(':' + now)) s.delete(k); };
  }).catch(() => null);
  const dbClear = () => dbDo('readwrite', (s) => s.clear()).catch(() => null);

  // ---------- where the game's files come from ----------
  let source = null, stamp = null, index = null;
  const status = { text: '', source: null };

  // The local server can hand them over (python server.py finds the game in Steam)
  async function serverSource() {
    if (window.HOSTED) return null;
    try {
      const r = await fetch('/api/game');
      if (!r.ok) return null;
      const j = await r.json();
      if (!j.found || !j.files.length) return null;
      return { src: Unity.httpSource('/game/', j.files.map((f) => f.name)), stamp: stampOf(j.files), where: 'Steam' };
    } catch (e) { return null; }
  }
  // Or the player points at the game's folder: Nuclear Option, or its NuclearOption_Data
  function folderSourceFrom(files) {
    const data = files.filter((f) => {
      const p = (f.webkitRelativePath || f.relPath || f.name).split('/');
      return p.length < 2 || /^NuclearOption_Data$/i.test(p[p.length - 2]) || p.length === 2;
    });
    const named = (n) => data.find((f) => f.name.toLowerCase() === n);
    if (!named('globalgamemanagers.assets')) return null;
    return { src: Unity.folderSource(data), stamp: stampOf(data.map((f) => ({ name: f.name, size: f.size, mtime: f.lastModified / 1000 }))), where: 'your folder' };
  }
  // A game update changes these files, and then the cache is made again
  function stampOf(files) {
    return VERSION + ':' + files.filter((f) => /^(level\d+|globalgamemanagers.*|resources\.assets)$/i.test(f.name))
      .map((f) => f.name + '=' + f.size + '@' + Math.round(f.mtime || 0)).sort().join(',');
  }

  async function init(progress) {
    index = named(await dbGet('index'));
    try { const s = await serverSource(); if (s) await use(s, progress); }
    finally { if (!index) await builtIn().catch((e) => console.warn('Built-in maps:', e)); }   // (none if this page was opened as a file)
    return ready();
  }
  async function setFolder(files, progress) {
    const s = folderSourceFrom(files);
    if (!s) throw new Error('That folder has no Nuclear Option data in it. Choose the Nuclear Option folder in your Steam library.');
    await use(s, progress);
    return ready();
  }
  async function use(s, progress) {
    source = s.src; stamp = s.stamp; status.source = s.where;
    shaped.clear();   // (any small map's ground: the game's own can be had now)
    if (!index || index.stamp !== stamp) {
      index = named(await scan(source, progress));
      index.stamp = stamp;
      await dbPut('index', index);
      await dbPrune(stamp);
    }
  }
  // The small maps that come with this (maps/, by tools/make_maps.js): enough for contours
  // and a wireframe, with the airbases and the units' names, for anyone without the game's
  // files to hand. simple(key) is just one of them, its ground and all: false if there isn't
  // one of that name. builtIn() is all of them, each one's ground worked out when it's asked for
  const small = new Map();   // key -> what's in its file
  async function smallFile(f) { const r = await fetch('maps/' + f + '.json'); if (!r.ok) throw new Error('maps/' + f + ': ' + r.status); return r.json(); }
  function smallMap(key) {
    if (!small.has(key)) { const p = smallFile(key); small.set(key, p); p.catch(() => small.delete(key)); }
    return small.get(key);
  }
  async function smallIndex(want) {
    const ix = await smallFile('index'), keys = want ? ix.maps.filter((k) => k === want) : ix.maps;
    if (!keys.length) return null;
    const names = {}, stats = {}, maps = {};
    for (const [k, [name, kind, size, radar, visual]] of Object.entries(ix.units)) { names[k] = { name, kind }; if (size !== undefined) stats[name] = { code: '', radar, visual, size, version: '' }; }
    (await Promise.all(keys.map(smallMap))).forEach((m, i) => { maps[keys[i]] = { key: m.key, name: m.name, size: m.size, simple: true, tex: {}, runways: [], targets: [], places: [], bases: m.bases.map(([name, x, z]) => ({ name, x, y: 0, z })) }; });
    return { maps, names, stats, missions: {}, stamp: 'simple' };
  }
  async function smallRelief(key) {
    const m = await smallMap(String(key).toLowerCase()).catch(() => null);
    if (!m) return null;   // (a map that isn't built in)
    const u = new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(m.heights), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    return finer(new Int8Array(u.buffer), m);
  }
  // What stands in the sea but isn't in the heights, being models of their own (Inverno's round
  // platforms and their bridge) or too small for them (an islet or two off Ignus, their height 0):
  // outlines, [height, x, z, x, z, ...] each, for the small maps and the game's own ground alike.
  // And the biggest things built there, to draw in a few lines: domes, [x, z, radius, height of
  // the foot, of the top], and bridges' skylines and towers, [x, height, z, ...] each. None, if they can't be had: the map's still good without
  const NONE = { outlines: [], domes: [], lines: [] };
  let works = null;
  async function worksOf(key) {
    works = works || smallFile('works');
    try { return (await works)[String(key).toLowerCase()] || NONE; } catch (e) { works = null; return NONE; }
  }
  async function simple(key) {
    const ix = await smallIndex(String(key).toLowerCase());
    if (!ix) return false;
    index = named(ix); await relief(Object.values(ix.maps)[0]);
    return true;
  }
  async function builtIn() { const ix = named(await smallIndex()); if (!index) index = ix; }
  // Twice the points, smoothed, so its coasts and contours are curves rather than stairs
  function finer(d, m) {
    const w = m.w, h = m.h, W = w * 2, H = h * 2, a = new Float32Array(w * h), out = new Float32Array(W * H);
    for (let r = 0, i = 0; r < h; r++) for (let c = 0, v = 0; c < w; c++, i++) a[i] = (v += d[i]) * m.step;
    const b = new Float32Array(w * h), at = (r, c) => a[Math.max(0, Math.min(h - 1, r)) * w + Math.max(0, Math.min(w - 1, c))];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) b[r * w + c] = (at(r, c) * 4 + (at(r - 1, c) + at(r + 1, c) + at(r, c - 1) + at(r, c + 1)) * 2 + at(r - 1, c - 1) + at(r - 1, c + 1) + at(r + 1, c - 1) + at(r + 1, c + 1)) / 16;
    let lo = Infinity, hi = -Infinity;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const y = Math.max(0, Math.min(h - 1, (r - 0.5) / 2)), x = Math.max(0, Math.min(w - 1, (c - 0.5) / 2)), r0 = Math.min(h - 2, Math.floor(y)), c0 = Math.min(w - 2, Math.floor(x)), fy = y - r0, fx = x - c0, i = r0 * w + c0;
      const v = (b[i] * (1 - fx) + b[i + 1] * fx) * (1 - fy) + (b[i + w] * (1 - fx) + b[i + w + 1] * fx) * fy;
      out[r * W + c] = v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    return { w: W, h: H, heights: out, lo, hi, roads: [], lanes: [], simple: true };
  }
  async function forget() { index = null; await dbClear(); }
  function ready() { return !!index; }

  // A few of the game's buildings have a description where their name should be (the pillbox a
  // paragraph, the helipad "Takeoff point for VTOL aircraft"): those are called by their code
  // name instead, "helipad1" as "Helipad". Done to whatever's read, as some was kept before this
  function named(ix) {
    if (!ix || !ix.names) return ix;
    const was = {};
    for (const [k, u] of Object.entries(ix.names)) {
      if (u.name.length <= 40 && !/\. |^takeoff point/i.test(u.name)) continue;
      const n = k.replace(/\d+$/, '').replace(/_+/g, ' ').trim();
      was[u.name] = was[u.name] || n.charAt(0).toUpperCase() + n.slice(1);
    }
    for (const u of Object.values(ix.names)) if (was[u.name]) u.name = was[u.name];
    for (const [a, b] of Object.entries(was)) if (ix.stats && ix.stats[a]) { ix.stats[b] = ix.stats[b] || ix.stats[a]; delete ix.stats[a]; }   // (they're by name)
    for (const m of Object.values(ix.maps || {})) for (const t of (m.targets || []).concat(m.places || [])) if (was[t.name]) t.name = was[t.name];
    return ix;
  }

  // ---------- finding the maps and the names ----------
  const files = new Map();
  async function open(name) {
    if (!files.has(name)) files.set(name, Unity.open(source, name));
    return files.get(name);
  }

  function strings(u8) {
    const out = [];
    let s = -1;
    for (let i = 0; i <= u8.length; i++) {
      const c = i < u8.length ? u8[i] : 0;
      if (c >= 0x20 && c <= 0x7e) { if (s < 0) s = i; }
      else { if (s >= 0 && i - s >= 2) out.push(new TextDecoder().decode(u8.subarray(s, i))); s = -1; }
    }
    return out;
  }

  async function scan(src, progress) {
    files.clear();
    progress && progress('READING YOUR GAME FILES…');
    const ggm = await open('globalgamemanagers.assets');
    const scripts = await ggm.scripts();
    const scriptOf = (f, b) => b.script.file > 0 && f.externals[b.script.file - 1] === 'globalgamemanagers.assets' ? scripts.get(b.script.pathId) || '' : '';
    const ref = (f, v, off) => {
      const fid = v.getInt32(off, true), pid = Number(v.getBigInt64(off + 4, true));
      return fid > 0 && fid <= f.externals.length && !f.externals[fid - 1].startsWith('Library/') ? { file: f.externals[fid - 1], pathId: pid } : null;
    };
    const maps = {};
    const levels = src.names().filter((n) => /^level\d+$/i.test(n)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
    for (const lv of levels) {
      progress && progress('LOOKING FOR MAPS · ' + lv.toUpperCase());
      const f = await open(lv);
      const [ms] = await f.behaviours((b) => scriptOf(f, b) === 'MapSettings');
      if (!ms || ms.data.length < 112) continue;
      const v = new DataView(ms.data.buffer, ms.data.byteOffset, ms.data.byteLength);
      const size = [v.getFloat32(12, true), v.getFloat32(16, true)];
      if (!(size[0] > 1000 && size[1] > 1000)) continue;
      const m = { level: lv, size, key: lv, name: lv.toUpperCase(), tex: {} };
      // MapDetails: the map's name, and the key a recording's Theater gives ("Terrain1")
      const d = ref(f, v, 0);
      if (d) {
        const df = await open(d.file), o = df.object(d.pathId);
        if (o) {
          const [det] = await df.behaviours((b) => b.object === o);
          if (det) {
            const ss = strings(det.data).filter((x) => !x.includes('/'));
            m.key = ss.slice(1).find((x) => /^[A-Za-z][A-Za-z0-9_]{2,}$/.test(x)) || det.name;
            m.name = (ss[ss.length - 1] || det.name).toUpperCase();
          }
        }
      }
      for (const [k, off] of [['water', 64], ['depth', 76], ['ground', 88], ['picture', 100]]) {
        const r = ref(f, v, off);
        if (!r) continue;
        const tf = await open(r.file), o = tf.object(r.pathId);
        if (!o) continue;
        const name = await tf.nameOf(o);
        if (o.classId === Unity.classes.TEXTURE2D) m.tex[k] = { file: r.file, pathId: r.pathId, name };
        else {   // the map screen's picture is a Sprite: its texture has the same name
          const t = (await tf.textures()).find((x) => x.name === name);
          if (t) m.tex[k] = { file: r.file, pathId: Number(t.object.pathId), name };
        }
      }
      // The terrain's own colour, in tiles named <prefix>_basecolor_x0y0 and so on
      const prefix = ((m.tex.depth || m.tex.ground || {}).name || '').replace(/_(water_?depth|ocean_depth|groundcolor|color)$/i, '');
      if (prefix) {
        const re = new RegExp('^' + prefix.replace(/[^\w]/g, '\\$&') + '_basecolor_x(\\d+)y(\\d+)$', 'i');
        const tiles = [];
        for (const ext of f.externals.filter((x) => /^sharedassets\d+\.assets$/i.test(x))) {
          for (const t of await (await open(ext)).textures()) {
            const mm = re.exec(t.name);
            if (mm) tiles.push({ x: +mm[1], y: +mm[2], file: ext, pathId: Number(t.object.pathId) });
          }
        }
        const grid = tiles.length ? Math.max(...tiles.map((t) => t.x)) + 1 : 0;
        if (grid && tiles.length === grid * grid) m.base = { grid, tiles };
      }
      // Roads: the road network the game's convoys drive, and the sea lanes ships follow
      const roads = ref(f, v, 40), lanes = ref(f, v, 52);
      if (roads) m.roads = roads;
      if (lanes) m.lanes = lanes;
      progress && progress('LOOKING FOR MAPS · ' + lv.toUpperCase() + ' · GROUND AND AIRBASES');
      Object.assign(m, await sceneOf(f, scriptOf));
      if (m.tex.picture || m.tex.ground || m.ground.length) maps[m.key.toLowerCase()] = m;
    }
    progress && progress('READING UNIT NAMES…');
    const res = await open('resources.assets');
    const defs = await res.behaviours((b) => scriptOf(res, b).endsWith('Definition'));
    const names = {};
    const ident = /^[A-Za-z0-9_\-.]+$/;
    for (const b of defs) {
      // A definition holds its code name, then the name the game shows ("FS-12 Revoker")
      const rest = strings(b.data);
      const key = rest.slice(0, 2).find((x) => ident.test(x)) || b.name;
      const after = rest.includes(key) ? rest.slice(rest.indexOf(key) + 1) : rest;
      const shown = after.find((x) => x !== key && x !== b.name && x.length > 2 && !/^[\W\d]{2,5}$/.test(x));
      if (!shown) continue;
      const e = { name: shown.trim(), kind: scriptOf(res, b).replace(/Definition$/, '').toLowerCase() };
      if (!names[key]) names[key] = e;
      if (!names[b.name]) names[b.name] = e;
    }
    // The targets' names, now they're known: "radarStation1" is "Radar Station"
    for (const m of Object.values(maps)) {
      for (const t of (m.targets || []).concat(m.places || [])) {
        const n = [t.key, t.key.replace(/_\d+$/, ''), t.key.replace(/\d+$/, ''), t.key.replace(/\d+$/, '1'), t.go, t.go.replace(/\d+$/, '1')]
          .map((k) => names[k]).find(Boolean);
        t.name = t.name || (n && n.name) || '';
        delete t.go;
      }
      m.targets = (m.targets || []).filter((t) => t.name);
    }
    progress && progress('READING MISSIONS…');
    const { missions, stats } = await missionsOf(res);
    return { maps, names, missions, stats, made: Date.now() };
  }

  // Some of the game's missions are saved the other way the editor has: the type as a
  // number beside its name (TypeName), and what the objective is about as a list of
  // general-purpose values (Data). Before the list, a value or two that set how it's
  // completed (how many, what share), with no name and no place; then each target:
  // a unit's or a base's name, or a place with its range. This puts one of those into
  // the same fields as the rest: Type, targetUnits, targetAirbases, waypoints, seconds.
  function older(o) {
    if (typeof o.Type === 'string' || !Array.isArray(o.Data)) return o;
    const t = o.TypeName || '', d = o.Data, x = Object.assign({}, o, { Type: t || 'Objective' });
    const named = d.filter((v) => v && v.StringValue).map((v) => v.StringValue);
    const placed = d.filter((v) => v && !v.StringValue && v.VectorValue && (v.VectorValue.x || v.VectorValue.z));
    if (t === 'CaptureAirbase') x.targetAirbases = named;
    else if (named.length) x.targetUnits = named;   // DestroyUnits, SpotUnit, ReachUnits
    if (placed.length) x.waypoints = placed.map((v) => ({ Position: v.VectorValue, Range: v.FloatValue || 0 }));
    if (t === 'WaitSeconds' && d[0]) x.seconds = d[0].FloatValue;
    return x;
  }

  // ---------- the game's missions, and its own table of unit values ----------
  // Both are text assets in resources.assets: each mission as the JSON the mission
  // editor saves (beside a second asset of the same name holding the editor's layout),
  // and "UnitValues", the game's own export of each unit's figures, ; separated.
  const TEXTASSET = 49;
  async function missionsOf(res) {
    const list = res.objects.filter((o) => o.classId === TEXTASSET);
    const nameOf = await res.namesOf(list);
    const missions = {}, stats = {};
    await res.each(list, 0, (o, buf) => {
      const name = nameOf.get(Number(o.pathId)) || '';
      const text = new TextDecoder().decode(new Uint8Array(buf));
      if (name === 'UnitValues') Object.assign(stats, unitValues(text));
      const a = text.indexOf('{'), b = text.lastIndexOf('}');
      if (a < 0 || b < a) return;
      let M;
      try { M = JSON.parse(text.slice(a, b + 1)); } catch (e) { return; }
      if (M && M.JsonVersion !== undefined) missions[name.toLowerCase()] = mission(name, M);
    });
    return { missions, stats };
  }
  // A unit's radar, eyes and size, by the name the game shows:
  // { radar: m, visual: m, size: m (the game's equivalentSize), code }
  function unitValues(text) {
    const lines = text.slice(text.indexOf('NUCLEAR OPTION')).split('\n');
    const head = (lines[1] || '').split(';').map((x) => x.trim());
    const col = (n) => head.indexOf(n), out = {};
    const iName = col('UnitName'), iCode = col('Code'), iRadar = col('radarRange'), iVis = col('visualRange'), iSize = col('equivalentSize');
    const version = (/Version ([\d.]+)/.exec(lines[0]) || [])[1] || '';
    if (iName < 0) return out;
    for (const l of lines.slice(2)) {
      const c = l.split(';');
      if (c.length < head.length - 2) continue;
      out[c[iName].trim()] = { code: (c[iCode] || '').trim(), radar: +c[iRadar] || 0, visual: +c[iVis] || 0, size: iSize < 0 ? 0 : +c[iSize] || 0, version };
    }
    return out;
  }
  // What After Action shows of a mission, in the game's metres (x east, z north):
  // its briefing and weather, the airbases' capture rings, each objective with where it
  // is (its target units, bases or waypoints, and any range around them), the messages
  // the mission can show, and the routes its units are given.
  function mission(name, M) {
    const arr = (v) => (Array.isArray(v) ? v : []);
    const at = (p) => (p && typeof p.x === 'number' ? [Math.round(p.x), Math.round(p.z)] : null);
    const units = {};
    for (const k of ['aircraft', 'vehicles', 'ships', 'buildings', 'scenery', 'containers', 'missiles']) {
      for (const u of arr(M[k])) if (u && u.UniqueName && u.globalPosition) units[u.UniqueName] = { at: at(u.globalPosition), type: u.type || '', faction: u.faction || '' };
    }
    const S = M.missionSettings || {}, E = M.environment || {};
    const out = {
      name, description: S.description || '', mode: S.playerMode || '',
      env: { time: E.timeOfDay, cloud: E.cloudAltitude, wind: E.windSpeed, windFrom: E.windHeading, weather: E.weatherIntensity },
      factions: arr(M.factions).map((f) => f.factionName),
      // the map it's flown on ("Terrain1"), when it says (most leave it to the default, Heartland)
      map: (M.MapKey && M.MapKey.Path) || '',
      // where everything starts, for planning on it: its height above the sea and its heading
      start: ['aircraft', 'vehicles', 'ships'].flatMap((k) => arr(M[k]).filter((u) => u && u.globalPosition).map((u) => {
        const q = u.rotation || {}, x = +q.x || 0, y = +q.y || 0, z = +q.z || 0, w = q.w === undefined ? 1 : +q.w;
        const fx = 2 * (x * z + w * y), fz = 1 - 2 * (x * x + y * y);   // the nose: Unity's forward, turned
        return { cat: k, name: u.UniqueName || '', type: u.type || '', faction: u.faction || '', at: at(u.globalPosition),
          alt: Math.round(+u.globalPosition.y || 0), hdg: Math.round((Math.atan2(fx, fz) * 180 / Math.PI + 360) % 360), player: !!u.playerControlled };
      })),
      // (off: not in use until something in the mission opens it)
      bases: arr(M.airbases).filter((b) => b && b.Center).map((b) => Object.assign({ id: b.UniqueName, name: b.DisplayName || b.UniqueName, faction: b.faction || '', at: at(b.Center), r: b.CaptureRange || 0, capturable: !!b.Capturable }, b.Disabled ? { off: true } : null)),
      objectives: [], messages: [], routes: [],
      // whose mission it is, where only one side can be joined
      side: (() => { const f = arr(M.factions), open = f.filter((x) => !x.preventJoin); return f.length > 1 && open.length === 1 ? open[0].factionName : ''; })(),
    };
    const used = new Set();
    const unitSpot = (u) => { const x = units[u]; if (x) { used.add(u); return { at: x.at, unit: u, type: x.type, faction: x.faction }; } return { unit: u }; };
    const objs = Array.isArray(M.objectives) ? M.objectives : arr(M.objectives && M.objectives.Objectives);
    for (let o of objs) {
      if (!o) continue;
      o = older(o);
      const ob = { id: o.UniqueName || o.objectiveName || '', name: o.DisplayName || o.UniqueName || o.objectiveName || '', type: (typeof o.Type === 'string' && o.Type) || (o.positionTrigger ? 'Position' : 'Objective'), faction: o.Faction || '', hidden: !!o.Hidden, spots: [] };
      for (const u of arr(o.targetUnits)) ob.spots.push(unitSpot(u));
      for (const t of arr(o.targets)) ob.spots.push(Object.assign(unitSpot(t.TargetUnit), { r: t.Range || 0 }));
      for (const b of arr(o.targetAirbases)) ob.spots.push({ base: b });
      for (const w of arr(o.waypoints)) ob.spots.push({ at: at(w.Position || w.position), r: w.Range || 0 });
      if (o.positionTrigger && o.position) ob.spots.push({ at: at(o.position), r: o.triggerRange || 0 });
      if (o.message) out.messages.push(o.message);
      if (o.Type === 'DialogueBox' && o.body) out.messages.push((o.title ? o.title + ': ' : '') + o.body);
      if (o.score) ob.score = o.score;
      if (o.seconds) ob.seconds = o.seconds;
      if (o.completeOrder === 'InOrder' && ob.type === 'ReachWaypoints' && ob.spots.length > 2) { ob.way = ob.id; ob.leg = 1; }   // (one aim, its waypoints flown in order)
      out.objectives.push(ob);
    }
    const outs = Array.isArray(M.outcomes) ? M.outcomes : arr(M.objectives && M.objectives.Outcomes);
    for (const o of outs) {
      if (o && o.Message) out.messages.push(o.Message);
      // (the other way: what a ShowMessage says is its first piece of data)
      else if (o && o.TypeName === 'ShowMessage' && Array.isArray(o.Data) && o.Data[0] && o.Data[0].StringValue) out.messages.push(o.Data[0].StringValue);
    }
    ways(out.objectives, objs, outs);
    // Routes: units sent somewhere, from where they start through their waypoints
    for (const k of ['vehicles', 'ships', 'aircraft']) {
      for (const u of arr(M[k])) {
        const w = arr(u.waypoints).map((p) => at(p.position)).filter(Boolean);
        if (!w.length || !u.globalPosition) continue;
        const pts = [at(u.globalPosition)].concat(w);
        const len = pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
        if (len > 300) out.routes.push({ unit: u.UniqueName, type: u.type || '', faction: u.faction || '', kind: k, pts });
      }
    }
    const flown = [...new Set(out.start.filter((u) => u.player).map((u) => u.faction))];
    if (!out.side && flown.length === 1) out.side = flown[0];
    // (one either side can join has no one order to play it in: no phases)
    try { out.phases = out.side ? phases(M, out, out.side) : []; } catch (e) { console.warn('phases of ' + name, e); out.phases = []; }   // (a file that's odd in some way still opens, on one step)
    return out;
  }

  // ---------- waypoints flown one after another ----------
  // A route is often made as one objective per waypoint, each starting the next: thirty of
  // them, to the game, and one thing to do, to whoever flies it. Those in a chain get the
  // same way (the first one's id) and a leg, their place in it. What's between two of them
  // may be hidden (a timer, a count); another aim to meet there ends the route. So does a new
  // name before the number ("IN 15/15", "OUT 01/28")
  const LONG = 6;   // (from here on its waypoints aren't steps of their own in a plan: see phases)
  const stem = (n) => { const m = /^(.*?)[\s_#-]*\d/.exec(n || ''); return m ? m[1].toLowerCase() : null; };   // (null: no number in it)
  function ways(list, raw, outs) {
    const arr = (v) => (Array.isArray(v) ? v : []);
    const starts = new Map(outs.filter((o) => o && (o.Type === 'StartObjective' || o.TypeName === 'StartObjective')).map((o) => [o.UniqueName, o.objectivesToStart || arr(o.Data).map((d) => d && d.StringValue).filter(Boolean)]));
    const then = new Map(raw.filter(Boolean).map((o) => older(o)).map((o) => [o.UniqueName, arr(o.Outcomes).flatMap((n) => starts.get(n) || [])]));
    const by = new Map(list.map((o) => [o.id, o])), leg = (o) => o && !o.hidden && !o.way && o.type === 'ReachWaypoints' && o.spots.some((s) => s.at);
    const next = new Map(), into = new Map();
    for (const o of list) {
      if (!leg(o)) continue;
      const seen = new Set([o.id]), hit = [];
      for (let from = [o.id]; from.length && !hit.length;) {
        const on = [];
        for (const a of from) for (const b of then.get(a) || []) { if (seen.has(b) || !by.has(b)) continue; seen.add(b); const x = by.get(b); if (!leg(x) && !x.hidden && !QUIET.has(x.type)) continue; (leg(by.get(b)) && by.get(b).faction === o.faction ? hit : on).push(b); }
        from = on;
      }
      if (hit.length === 1) { next.set(o.id, hit[0]); into.set(hit[0], (into.get(hit[0]) || 0) + 1); }   // (one that starts several isn't a route)
    }
    for (const o of list) {
      if (!leg(o) || into.get(o.id) === 1) continue;
      const chain = [o.id];
      while (next.has(chain[chain.length - 1]) && into.get(next.get(chain[chain.length - 1])) === 1) chain.push(next.get(chain[chain.length - 1]));
      let part = [], was = null;
      const put = () => { if (part.length > 1) part.forEach((id, i) => { by.get(id).way = part[0]; by.get(id).leg = i + 1; }); part = []; };
      for (const id of chain) { const s = stem(by.get(id).name); if (s !== null && was !== null && s !== was) put(); if (s !== null) was = s; part.push(id); }
      put();
    }
  }

  // ---------- a mission's phases ----------
  // A mission is a chain: an objective met (or a timer run out) starts others, and brings
  // units on or takes them off. This plays the chain through as its side would have it,
  // each aim met in turn and none of the enemy's, and gives what's new at each stage:
  // [{ title, aims: ids under way, on: units that arrive, off: units gone, dead: those of them
  // your side was sent to destroy (the rest the mission just takes away), maybe, holds }].
  // holds: the bases not as they began, by id ({ faction, off, capturable }: what's changed),
  // as the mission hands them over or its side takes them. seen: the other side's units it
  // reveals; sky: the time and weather, once they're not as it began (as m.env has them).
  // How long an aim takes isn't in the file, so AIM stands for it against the timers.
  // Units that only come if things go otherwise make a last one (maybe: true).
  const AIM = 480, LEG = 60, SAME = 90;   // seconds: an aim met; a route's next waypoint; and what's this close together is one phase
  const QUIET = new Set(['None', 'WaitSeconds', 'DialogueBox', 'CompleteOtherObjective']);
  function phases(M, m, side) {
    const arr = (v) => (Array.isArray(v) ? v : []), said = (o) => arr(o.Data).filter((d) => d && d.StringValue).map((d) => d.StringValue);
    const list = (v) => arr(Array.isArray(M[v]) ? M[v] : M.objectives && M.objectives[v === 'objectives' ? 'Objectives' : 'Outcomes']).filter(Boolean);
    const objs = new Map(list('objectives').map((o) => { const x = older(o); return [x.UniqueName, x]; }));
    const over = (v) => (v && v.IsOverride ? v.Value : undefined);   // (a setting an outcome may leave alone)
    const outs = new Map(list('outcomes').map((o) => [o.UniqueName, { type: typeof o.Type === 'string' ? o.Type : o.TypeName || '', who: o.objectivesToStart || o.UnitsToSpawn || o.UnitsToRemove || o.UnitsToReveal || said(o), sky: { time: over(o.timeOfDay), cloud: over(o.cloudAltitude), wind: over(o.windSpeed), windFrom: over(o.windHeading), weather: over(o.weather) }, complete: /complete/i.test(o.options || ''), airbase: o.airbase, set: { faction: over(o.faction), off: over(o.disabled), capturable: over(o.capturable) } }]));
    const units = new Map(m.start.map((u) => [u.name, u]));
    // (a route's later waypoints: no phase of their own, and no eight minutes to each)
    const long = new Set(m.objectives.filter((o) => o.leg >= LONG).map((o) => o.way)), onward = new Set(m.objectives.filter((o) => o.leg > 1 && long.has(o.way)).map((o) => o.id));
    const does = (o) => arr(o.Outcomes).map((n) => outs.get(n)).filter(Boolean);
    const away = new Set();   // units not on the map yet
    for (const o of outs.values()) if (o.type === 'SpawnUnit') for (const n of o.who) if (units.has(n)) away.add(n);
    const run = new Map(), done = new Set(), begun = new Set();
    const ours = (o) => !o.Hidden && !QUIET.has(o.Type) && (!side || o.Faction === side);
    const ends = (o) => does(o).some((x) => x.type === 'EndGame');
    // a timer that ends the game, or calls off an aim of ours that leads somewhere, is a
    // deadline: taken as met (one that leads nowhere is only put away, as in a cutscene)
    const leads = (o) => does(o).some((x) => /^(StartObjective|SpawnUnit|EndGame)$/.test(x.type));
    const deadline = (o) => ends(o) || does(o).some((x) => x.type === 'StopOrCompleteObjective' && !x.complete && x.who.some((n) => run.has(n) && ours(objs.get(n)) && leads(objs.get(n))));
    // ...and so is one that an aim of ours under way calls off: it's what comes of being late
    const late = (o) => o.Type === 'WaitSeconds' && [...run.keys()].some((k) => { const a = objs.get(k); return ours(a) && ready(a) && does(a).some((x) => x.type === 'StopOrCompleteObjective' && !x.complete && x.who.includes(o.UniqueName)); });
    // its targets are there to be met, and aren't our own (losing those isn't the aim)
    const ready = (o) => { const t = arr(o.targetUnits).filter((n) => units.has(n)); return !t.some((n) => away.has(n)) && !(side && t.length && t.every((n) => units.get(n).faction === side)); };
    let clock = 0, fresh = { aims: [], on: [], off: [], dead: [], by: '' };
    // a base handed over, opened or closed; what's not said, or is as it was, isn't a change
    const holds = {};
    let handed = [];   // bases with a new owner since the last phase
    const hand = (id, set) => {
      const b = m.bases.find((x) => x.id === id || x.name === id);
      if (!b) return;
      const was = Object.assign({ off: false }, b, holds[b.id]), now = {};
      for (const k of ['faction', 'off', 'capturable']) if (set[k] !== undefined && set[k] !== was[k]) now[k] = set[k];
      if (!Object.keys(now).length) return;
      holds[b.id] = Object.assign({}, holds[b.id], now);
      const is = Object.assign({}, was, now);
      if (!is.off && (now.faction !== undefined || now.off === false)) handed.push(b.name);
    };
    // the time and weather it sets, and units it reveals (each the once)
    let sky = null, seen = [];
    const known = new Set();
    const turn = (set) => {
      const was = sky || m.env, now = Object.entries(set).filter(([k, v]) => typeof v === 'number' && v !== was[k]);
      if (now.length) sky = Object.assign({}, was, Object.fromEntries(now));
    };
    const reveal = (n) => { if (units.has(n) && !away.has(n) && !known.has(n) && units.get(n).faction !== side) { known.add(n); seen.push(n); } };
    const begin = (id) => {
      const o = objs.get(id);
      if (!o || run.has(id) || done.has(id)) return;
      if (o.Type === 'None' || o.Type === 'DialogueBox') { done.add(id); effects(o); return; }
      run.set(id, { at: clock, due: o.Type === 'WaitSeconds' ? clock + (+o.seconds || 0) : Infinity });
      if (ours(o)) { fresh.aims.push(o); begun.add(id); }
    };
    const finish = (id) => { const o = objs.get(id); run.delete(id); done.add(id); effects(o); };
    function effects(o) {
      for (const x of does(o)) {
        if (x.type === 'SpawnUnit') { for (const n of x.who) if (away.delete(n)) { fresh.on.push(n); if (o.Type === 'WaitSeconds') fresh.by = fresh.by || o.DisplayName || ''; } }
        else if (x.type === 'RemoveUnit') { for (const n of x.who) if (units.has(n) && !away.has(n)) fresh.off.push(n); }
        else if (x.type === 'RevealUnit') x.who.forEach(reveal);
        else if (x.type === 'ModifyEnvironment') turn(x.sky);
        else if (x.type === 'ModifyAirbase') hand(x.airbase, x.set);
        else if (x.type === 'StartObjective') x.who.forEach(begin);
        else if (x.type === 'StopOrCompleteObjective') for (const n of x.who) if (run.has(n)) { if (x.complete) finish(n); else run.delete(n); }
      }
    }
    // The aim met next: one of ours; else a trigger that isn't the enemy's and sets
    // something off; else, with no timer left to run, the one that ends it
    const next = (waiting) => {
      const all = [...run.keys()].map((id) => objs.get(id)).filter((o) => !QUIET.has(o.Type) && ready(o)), theirs = (o) => side && o.Faction && o.Faction !== 'None' && o.Faction !== side;
      // (somewhere to get to is got to before what's to be destroyed: a waypoint shown often has a hidden one with it, and that's what starts the next aim)
      const triggers = all.filter((o) => !ours(o) && !theirs(o) && !ends(o) && !deadline(o) && does(o).some((x) => x.type === 'StartObjective' || x.type === 'SpawnUnit'));
      return all.find((o) => ours(o) && !ends(o)) ||
        triggers.find((o) => o.Type === 'ReachWaypoints') || triggers[0] ||
        (!waiting && all.find((o) => ours(o) && ends(o))) || null;
    };
    const name = (o) => String(o.DisplayName || o.UniqueName || '').replace(/_/g, ' ').trim();
    const base = (n) => n.replace(/([\s_(-]+\d+\)?)+$/, '').replace(/_/g, ' ');
    const titleOf = (f) => {
      const a = [...new Set(f.aims.map(name))].filter(Boolean);
      if (a.length) return a[0] + (a.length > 1 ? ' +' + (a.length - 1) : '');
      if (!f.on.length) return f.handed && f.handed.length ? f.handed[0] + ' changes hands' : '';
      // (names are often the editor's shorthand, "TaraSpawnDelay": not for reading)
      const code = (v) => !v || /[a-z][A-Z]|_|^[a-z]/.test(v) || /^(briefing|wait|delay)\b/i.test(v);   // (nor is "Briefing 9", a message's, who's arriving)
      const by = f.by.replace(/\b(spawn(ed|s)?|message|trigger|timer)\b:?/gi, '').replace(/^[\s:]+|[\s:]+$/g, '');
      const b = base(f.on[0]).trim();
      return !code(by) ? 'Arriving: ' + by : !code(b) && !b.startsWith(units.get(f.on[0]).type.replace(/_/g, ' ')) ? 'Arriving: ' + b : 'Reinforcements arrive';
    };
    const out = [];
    const told = new Set();   // the aims there's been a phase for: "Destroy launchers" sixteen times over is one
    let last = 0, cut = true;
    // what's new, as a phase of its own or part of the one just begun
    // (a reveal or a change of weather makes no phase of its own: it's part of the one it
    // comes in or, with that one's aims met, of the next)
    const put = (p) => { p.seen.push(...seen); seen = []; p.sky = sky; };
    const note = () => {
      const news = fresh.on.length || handed.length || fresh.aims.some((o) => !onward.has(o.UniqueName) && (/^Reach/.test(o.Type) || !told.has(name(o).toLowerCase())));   // (a waypoint is somewhere new each time)
      if (out.length && fresh.aims.length && !news) out[out.length - 1].aims.push(...fresh.aims.map((o) => o.UniqueName).filter((n) => !out[out.length - 1].aims.includes(n)));
      for (const o of fresh.aims) told.add(name(o).toLowerCase());
      if (!out.length || (news && (cut || clock - last > SAME))) out.push({ fresh: { aims: [], on: [], off: [], dead: [], by: '' }, aims: [], seen: [], sky: null });
      else if (!news) { fresh.aims = []; if (!cut) put(out[out.length - 1]); return; }   // (units gone wait for the next)
      const p = out[out.length - 1], f = p.fresh;
      f.aims.push(...fresh.aims); f.on.push(...fresh.on); f.off.push(...fresh.off); f.dead.push(...fresh.dead); f.by = f.by || fresh.by;
      f.handed = (f.handed || []).concat(handed); handed = [];
      p.holds = JSON.parse(JSON.stringify(holds)); put(p);
      p.aims = [...run.keys()].filter((id) => !QUIET.has(objs.get(id).Type));
      fresh = { aims: [], on: [], off: [], dead: [], by: '' }; last = clock; cut = false;
    };
    for (const o of objs.values()) if (o.UniqueName === 'Mission Start') begin(o.UniqueName);
    note();
    for (let i = 0, met = 0; i < 2000; i++) {
      let id = null, due = Infinity;
      for (const [k, r] of run) {
        const o = objs.get(k);
        if (o.Type === 'CompleteOtherObjective' && arr(o.targetObjectives).length && o.targetObjectives.every((n) => done.has(n)) && !ends(o)) { id = k; due = clock; break; }
        if (r.due < due) { id = k; due = r.due; }
      }
      const aim = next(due < Infinity), at = aim ? Math.max(met, run.get(aim.UniqueName).at) + (onward.has(aim.UniqueName) ? LEG : AIM) : Infinity;
      if (due === Infinity && !aim) break;
      if (due <= at) {
        clock = Math.max(clock, due);
        if (deadline(objs.get(id)) || late(objs.get(id))) run.delete(id); else finish(id);
      } else {
        clock = met = Math.max(clock, at); cut = true;
        // what it was to destroy is gone (where it's all of them, and the plan is for one side)
        if (side && ours(aim) && aim.Type === 'DestroyUnits') { const t = arr(aim.targetUnits); if (t.length === 1 || aim.completeOrder !== 'CompleteAny') { const hit = t.filter((n) => units.has(n) && units.get(n).faction !== side); fresh.off.push(...hit); fresh.dead.push(...hit); } }
        // ...or to take is ours, likewise
        if (side && ours(aim) && aim.Type === 'CaptureAirbase') { const t = arr(aim.targetAirbases); if (t.length === 1 || aim.completeOrder !== 'CompleteAny') for (const n of t) hand(n, { faction: side }); }
        const last = ends(aim);
        finish(aim.UniqueName);
        if (last) break;
      }
      note();
    }
    const phs = out.map((p, i) => ({ title: titleOf(p.fresh) || (i ? '' : 'Start'), aims: p.aims, on: p.fresh.on, off: p.fresh.off, dead: p.fresh.dead, holds: p.holds, seen: p.seen, sky: p.sky }));
    const missed = [...objs.values()].filter((o) => ours(o) && !begun.has(o.UniqueName)).map((o) => o.UniqueName);
    if (away.size) phs.push({ title: 'May also arrive', aims: (phs.length ? phs[phs.length - 1].aims : []).concat(missed), on: [...away], off: [], dead: [], maybe: true, holds: phs.length ? phs[phs.length - 1].holds : {}, seen: [], sky: phs.length ? phs[phs.length - 1].sky : null });
    return phs;
  }

  // From the level's scene: the meshes the ground is made of, the airbases by name, and
  // their runways (each a start and an end point, named so in the scene)
  async function sceneOf(f, scriptOf) {
    const sc = await f.scene();
    const ground = [];
    const GROUND = /(quadrant\d+|_x\d+y\d+|island\d+)$/i, NOT = /road|tree|decal|light|water|ocean|cloud|field|farland/i;
    // Which meshes the scene draws, by file, named in one pass per file
    const byFile = new Map();
    for (const mf of sc.meshes) {
      if (!mf.file || mf.file > f.externals.length) continue;
      const file = f.externals[mf.file - 1];
      if (file.startsWith('Library/')) continue;
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push(mf);
    }
    for (const [file, mfs] of byFile) {
      const mf2 = await open(file);
      const objs = [...new Set(mfs.map((x) => x.pathId))].map((id) => mf2.object(id)).filter((o) => o && o.classId === 43);
      const names = await mf2.namesOf(objs);
      const done = new Set();
      for (const mf of mfs) {
        const name = names.get(mf.pathId);
        if (!name || !GROUND.test(name) || NOT.test(name) || done.has(mf.pathId)) continue;
        done.add(mf.pathId);
        const info = await mf2.meshInfo(mf2.object(mf.pathId));
        if (!info.stream || !info.vcount || info.stream.size % info.vcount) continue;
        const g = sc.G.get(mf.go);
        ground.push({ name, vcount: info.vcount, stream: info.stream, stride: info.stream.size / info.vcount, matrix: sc.world(g && g.t) });
      }
    }
    // Every script on every object, by object: what each building is and does
    const roles = new Map(), keys = new Map(), bases = [];
    for (const b of await f.behaviours(() => true)) {
      const cls = scriptOf(f, b);
      if (!cls) continue;
      if (!roles.has(b.go)) roles.set(b.go, new Set());
      roles.get(b.go).add(cls);
      if (cls === 'Building' || cls === 'Bridge') {
        const k = /<MAP_UNIT>\+\+([\w.-]+)/.exec(new TextDecoder('latin1').decode(b.data));
        if (k) keys.set(b.go, k[1]);
        if (cls === 'Bridge') { const nm = strings(b.data).find((x) => / /.test(x) && x.length > 3); if (nm) keys.set(b.go, '=' + nm.trim()); }
      }
      // Airbases: the name the game shows, and where the base is
      if (cls === 'Airbase') {
        const name = strings(b.data).find((x) => / /.test(x) && x.length > 3);
        const p = sc.posOf(b.go);
        if (name && p) bases.push({ name: name.trim(), x: p[0], y: p[1], z: p[2], go: b.go });
      }
    }
    // Targets: what a strike would go for. Not the airbases' own hangars, shelters,
    // helipads and towers: the airbase stands for those.
    const targets = [], places = [];   // (places: the airbases' own, which a mission's objective can still name)
    const KIND = [['Factory', 'factory'], ['Radar', 'radar'], ['VehicleDepot', 'depot'], ['Dam', 'dam'], ['Bridge', 'dam'], ['Rearmer', 'munitions']];
    for (const [go, rs] of roles) {
      if (!rs.has('Building') && !rs.has('Bridge')) continue;
      const goName = sc.nameOf(go).replace(/\s*\(\d+\)$/, '');
      const key = keys.get(go) || goName;
      let kind = (KIND.find(([c]) => rs.has(c)) || [])[1];
      if (!kind) {
        if (rs.has('Hangar') || rs.has('WarheadStorage') || /tower|helipad|revetment|habitat/i.test(key)) { const p = keys.has(go) && sc.posOf(go); if (p) places.push({ key, go: goName, x: p[0], y: p[1], z: p[2] }); continue; }
        kind = /tank|refiner|fuel/i.test(key) ? 'fuel' : 'other';
      }
      const p = sc.posOf(go);
      if (p) targets.push({ kind, key: key.replace(/^=/, ''), name: key.startsWith('=') ? key.slice(1) : '', go: goName, x: p[0], y: p[1], z: p[2] });
    }
    // Runways: "runwayStart" and "runwayEnd", "runway03_start" and "runway03_end"... in pairs
    const ends = new Map();
    for (const [go, g] of sc.G) {
      const mm = /^(.*?)_?(start|end)$/i.exec(g.name || '');
      if (!mm || !/runway/i.test(g.name)) continue;
      const key = sc.fatherOf(go) + '|' + mm[1].toLowerCase();
      const e = ends.get(key) || {};
      e[mm[2].toLowerCase()] = sc.posOf(go);
      e.father = sc.fatherOf(go);
      ends.set(key, e);
    }
    const runways = [];
    for (const e of ends.values()) if (e.start && e.end) runways.push([e.start[0], e.start[1], e.start[2], e.end[0], e.end[1], e.end[2], e.father]);
    // A base's label goes at the middle of its own runways, or of its buildings if it has none
    for (const b of bases) {
      const mine = runways.filter((r) => r[6] === b.go || sc.ancestors(r[6]).includes(b.go));
      let pts = mine.map((r) => [(r[0] + r[3]) / 2, (r[2] + r[5]) / 2]);
      if (!pts.length) {
        for (const [go] of sc.G) if (sc.ancestors(go).includes(b.go)) { const p = sc.posOf(go); if (p) pts.push([p[0], p[2]]); }
      }
      if (pts.length) { b.x = pts.reduce((s, p) => s + p[0], 0) / pts.length; b.z = pts.reduce((s, p) => s + p[1], 0) / pts.length; }
      delete b.go;
    }
    for (const r of runways) r.length = 6;
    return { ground, bases, runways, targets, places };
  }

  // ---------- a map's shape ----------
  // The ground's height on a grid (metres, at most 1024 points across), from the meshes
  // the game draws it with; and the roads and sea lanes as lines with their heights.
  const shaped = new Map();
  async function relief(m, progress) {
    const key = 'relief:' + m.key + ':' + (index && index.stamp);
    if (shaped.has(key)) return shaped.get(key);
    const job = (async () => {
      if (m.simple) return smallRelief(m.key);
      const cached = await dbGet(key);
      if (cached) return cached;
      if (!source || !m.ground) return smallRelief(m.key);   // (known from an earlier visit, but its ground wasn't kept)
      const R = await buildRelief(m, progress);
      await dbPut(key, R);
      return R;
    })().then(async (R) => { if (R) { const w = await worksOf(m.key); R.works = w.outlines; R.built = w; } return R; });   // (after it's kept: they're not the game's to read again)
    shaped.set(key, job);
    job.then((R) => { if (!R) shaped.delete(key); }, () => shaped.delete(key));   // (none yet, with no game files to read: asked again once there are)
    return job;
  }

  async function buildRelief(m, progress) {
    const N = 1024, a = m.size[0] / m.size[1];
    const w = a >= 1 ? N : Math.round(N * a), h = a >= 1 ? Math.round(N / a) : N;
    const sum = new Float32Array(w * h), cnt = new Uint16Array(w * h);
    const hx = m.size[0] / 2, hz = m.size[1] / 2;
    let k = 0;
    for (const g of m.ground) {
      progress && progress('BUILDING ' + m.name + ' · GROUND ' + (++k) + '/' + m.ground.length);
      const buf = await source.read(g.stream.path, g.stream.offset, g.stream.size);
      const dv = new DataView(buf), M = g.matrix;
      for (let i = 0; i < g.vcount; i++) {
        const o = i * g.stride;
        const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
        const wx = M[0] * x + M[1] * y + M[2] * z + M[3];
        const wy = M[4] * x + M[5] * y + M[6] * z + M[7];
        const wz = M[8] * x + M[9] * y + M[10] * z + M[11];
        const c = Math.floor((wx + hx) / m.size[0] * w), r = Math.floor((hz - wz) / m.size[1] * h);
        if (c < 0 || r < 0 || c >= w || r >= h) continue;
        sum[r * w + c] += wy; cnt[r * w + c]++;
      }
    }
    const H = new Float32Array(w * h).fill(NaN);
    for (let i = 0; i < H.length; i++) if (cnt[i]) H[i] = sum[i] / cnt[i];
    // Gaps between vertices take their neighbours' height; past the last mesh is open sea
    for (let pass = 0; pass < 4; pass++) {
      const next = H.slice();
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
        const i = r * w + c;
        if (!Number.isNaN(H[i])) continue;
        let s = 0, n = 0;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < h && cc < w && !Number.isNaN(H[rr * w + cc])) { s += H[rr * w + cc]; n++; }
        }
        if (n) next[i] = s / n;
      }
      H.set(next);
    }
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < H.length; i++) { if (Number.isNaN(H[i])) H[i] = -50; lo = Math.min(lo, H[i]); hi = Math.max(hi, H[i]); }
    progress && progress('BUILDING ' + m.name + ' · ROADS');
    const lines = async (ref) => {
      if (!ref) return [];
      const f = await open(ref.file), o = f.object(ref.pathId);
      if (!o) return [];
      const [b] = await f.behaviours((x) => x.object === o);
      return b ? roadNetwork(b.data) : [];
    };
    return { w, h, heights: H, lo, hi, roads: await lines(m.roads), lanes: await lines(m.lanes) };
  }

  // A RoadNetworkSO: a count, then per road its bounds (centre, radius), two numbers, a
  // type, its points (x, height, z) and one number more
  function roadNetwork(u8) {
    const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = [];
    let p = 0;
    const n = v.getInt32(p, true); p += 4;
    for (let i = 0; i < n && p + 32 <= v.byteLength; i++) {
      const type = v.getInt32(p + 24, true), k = v.getInt32(p + 28, true); p += 32;
      if (k < 0 || p + k * 12 + 4 > v.byteLength) break;
      const pts = new Float32Array(k * 3);
      for (let j = 0; j < k * 3; j++) pts[j] = v.getFloat32(p + j * 4, true);
      p += k * 12 + 4;
      out.push({ type, pts });
    }
    return out;
  }

  function mapFor(theater) {
    if (!index || !theater) return null;
    const key = String(theater).split('.').pop().toLowerCase();
    const m = index.maps[key];
    return m ? Object.assign({ halfLon: m.size[0] / 2 / DEG, halfLat: m.size[1] / 2 / DEG }, m) : null;
  }
  function names() { return (index && index.names) || {}; }

  // ---------- a map's layers ----------
  // pic: the map screen's picture, as brightness; depth: 0 deepest .. 255 at the shore;
  // mask: 255 on land; colour: the ground's own colours (RGBA). All the same size.
  const built = new Map();
  async function layers(m, progress) {
    const key = 'layers:' + m.key + ':' + (index && index.stamp);
    if (m.simple) return null;   // (it has none)
    if (built.has(key)) return built.get(key);
    const job = (async () => {
      const cached = await dbGet(key);
      if (cached) return unpack(cached);
      if (!source) return null;
      const L = await build(m, progress);
      progress && progress('SAVING ' + m.name + ' FOR NEXT TIME…');
      await dbPut(key, await pack(L));
      return L;
    })();
    built.set(key, job);
    job.then((L) => { if (!L) built.delete(key); }, () => built.delete(key));
    return job;
  }

  function sizeFor(m) {
    const a = m.size[0] / m.size[1];
    return a >= 1 ? [MAX, Math.round(MAX / a)] : [Math.round(MAX * a), MAX];
  }

  async function texture(ref, maxSide) {
    const f = await open(ref.file);
    const t = await f.texture(f.object(ref.pathId));
    return Unity.decode(t, maxSide);
  }
  // ImageData to w x h, with the browser's own smooth scaling
  async function scaled(img, w, h) {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(await createImageBitmap(img), 0, 0, w, h);
    return x.getImageData(0, 0, w, h);
  }
  function grey(img) {
    const n = img.width * img.height, out = new Uint8Array(n), d = img.data;
    for (let i = 0; i < n; i++) out[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    return out;
  }
  // stretches the levels so the darkest and lightest half-percent become black and white
  function autocontrast(g, cut) {
    const h = new Uint32Array(256);
    for (let i = 0; i < g.length; i++) h[g[i]]++;
    const n = g.length * cut;
    let lo = 0, hi = 255, s = 0;
    while (lo < 255 && (s += h[lo]) <= n) lo++;
    s = 0;
    while (hi > 0 && (s += h[hi]) <= n) hi--;
    if (hi <= lo) return g;
    for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, (g[i] - lo) * 255 / (hi - lo)));
    return g;
  }
  // The grey level that best splits a picture in two (Otsu's method)
  function otsu(g) {
    const h = new Float64Array(256);
    for (let i = 0; i < g.length; i++) h[g[i]]++;
    let all = 0; for (let i = 0; i < 256; i++) all += i * h[i];
    let best = -1, cut = 128, w0 = 0, s0 = 0;
    for (let i = 0; i < 256; i++) {
      w0 += h[i];
      if (!w0 || w0 === g.length) continue;
      s0 += i * h[i];
      const m0 = s0 / w0, m1 = (all - s0) / (g.length - w0), between = w0 * (g.length - w0) * (m0 - m1) ** 2;
      if (between > best) { best = between; cut = i; }
    }
    return cut;
  }
  function blurGrey(g, w, h, px) {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    const img = new ImageData(w, h);
    for (let i = 0; i < g.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g[i]; img.data[i * 4 + 3] = 255; }
    x.putImageData(img, 0, 0);
    const c2 = new OffscreenCanvas(w, h), x2 = c2.getContext('2d', { willReadFrequently: true });
    x2.filter = 'blur(' + px + 'px)';
    x2.drawImage(c, 0, 0);
    const d = x2.getImageData(0, 0, w, h).data, out = new Uint8Array(g.length);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
    return out;
  }

  async function build(m, progress) {
    const [w, h] = sizeFor(m);
    const L = { w, h };
    if (m.tex.picture) {
      progress && progress('BUILDING ' + m.name + ' · MAP PICTURE');
      L.pic = autocontrast(grey(await scaled(await texture(m.tex.picture, MAX), w, h)), 0.005);
    }
    if (m.tex.depth) {
      progress && progress('BUILDING ' + m.name + ' · COASTLINE');
      // Every map's depth picture is brighter on land than under water, each in its own range
      const g = grey(await scaled(await texture(m.tex.depth, MAX), w, h));
      const cut = otsu(g);
      let lo = 255; for (let i = 0; i < g.length; i++) if (g[i] < lo) lo = g[i];
      L.depth = new Uint8Array(g.length);
      const mask = new Uint8Array(g.length);
      for (let i = 0; i < g.length; i++) {
        if (g[i] > cut) { L.depth[i] = 255; mask[i] = 255; }
        else L.depth[i] = 255 * (g[i] - lo) / Math.max(1, cut - lo);
      }
      L.mask = blurGrey(mask, w, h, 1.5);
    }
    progress && progress('BUILDING ' + m.name + ' · GROUND COLOUR');
    const cc = new OffscreenCanvas(w, h), cx = cc.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingQuality = 'high';
    if (m.base) {
      const n = m.base.grid, tw = w / n, th = h / n;
      let k = 0;
      for (const t of m.base.tiles) {
        progress && progress('BUILDING ' + m.name + ' · GROUND COLOUR ' + (++k) + '/' + m.base.tiles.length);
        const img = await texture(t, Math.max(tw, th) * 2);
        cx.drawImage(await createImageBitmap(img), t.x * tw, t.y * th, tw, th);
      }
      cx.filter = 'contrast(1.2)';
      cx.drawImage(cc, 0, 0);
      cx.filter = 'none';
    } else if (m.tex.ground) {
      cx.drawImage(await createImageBitmap(await texture(m.tex.ground, MAX)), 0, 0, w, h);
    }
    L.colour = cx.getImageData(0, 0, w, h).data;
    if (!L.pic) L.pic = autocontrast(grey(new ImageData(new Uint8ClampedArray(L.colour), w, h)), 0.005);
    if (!L.depth) { L.depth = new Uint8Array(w * h).fill(255); L.mask = new Uint8Array(w * h).fill(255); }
    return L;
  }

  // Stored as two pictures: the greys packed in one PNG (picture, depth, land), the colour as a JPEG
  async function pack(L) {
    const n = L.w * L.h, g = new ImageData(L.w, L.h);
    for (let i = 0; i < n; i++) { g.data[i * 4] = L.pic[i]; g.data[i * 4 + 1] = L.depth[i]; g.data[i * 4 + 2] = L.mask[i]; g.data[i * 4 + 3] = 255; }
    const c = new OffscreenCanvas(L.w, L.h), x = c.getContext('2d');
    x.putImageData(g, 0, 0);
    const greys = await c.convertToBlob({ type: 'image/png' });
    x.putImageData(new ImageData(new Uint8ClampedArray(L.colour), L.w, L.h), 0, 0);
    const colour = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    return { w: L.w, h: L.h, greys, colour };
  }
  async function unpack(p) {
    const read = async (blob) => {
      const b = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = new OffscreenCanvas(p.w, p.h), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(b, 0, 0);
      return x.getImageData(0, 0, p.w, p.h).data;
    };
    const g = await read(p.greys), n = p.w * p.h;
    const L = { w: p.w, h: p.h, pic: new Uint8Array(n), depth: new Uint8Array(n), mask: new Uint8Array(n), colour: await read(p.colour) };
    for (let i = 0; i < n; i++) { L.pic[i] = g[i * 4]; L.depth[i] = g[i * 4 + 1]; L.mask[i] = g[i * 4 + 2]; }
    return L;
  }

  // The mission a recording is of, by its title ("05. Furball"); and a unit's figures
  function maps() { return (index && index.maps) || {}; }
  // A custom mission (the editor's own JSON): kept for this visit, so the briefing finds it too
  function addMission(name, M) {
    if (!M || M.JsonVersion === undefined) return null;
    const m = mission(name, M);
    m.custom = true;
    if (index) { index.missions = index.missions || {}; index.missions[name.toLowerCase()] = m; }
    return m;
  }
  function missions() { return (index && index.missions) || {}; }
  function missionFor(title) { return (index && index.missions && title && index.missions[String(title).trim().toLowerCase()]) || null; }
  function statsOf(shownName) { return (index && index.stats && index.stats[shownName]) || null; }
  // Every map made and kept now, while the folder's to hand: a page can't open it again by
  // itself, so on the next visit a map not kept would have no ground
  async function keepMaps(progress) {
    const list = Object.values(maps()).filter((m) => m.ground && !/encyclopedia/i.test(m.name || ''));
    for (let i = 0; i < list.length; i++) {
      const m = list[i], had = built.has('layers:' + m.key + ':' + index.stamp);
      progress(i + 1, list.length, m);
      await relief(m); await layers(m);
      if (!had) built.delete('layers:' + m.key + ':' + index.stamp);   // (kept in the browser: not held in memory too)
    }
  }

  window.Game = { maps, missions, addMission, init, simple, setFolder, keepMaps, forget, mapFor, layers, relief, names, ready, status, blurGrey, missionFor, statsOf, hasSource: () => !!source, small: () => !!index && index.stamp === 'simple', named };
})();
