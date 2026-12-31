/* After Action: replays a Tacview recording on a briefing table.
 *
 * MapLibre draws the ground (from the player's own game files, see game.js, in
 * one of the looks in looks/) and moves the camera. The units are drawn on a
 * canvas over it every frame, from where each one is at the replay's current time.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const css = getComputedStyle(document.documentElement);
  const COLOR = {};
  const SIDES = ['blue', 'red', 'green', 'orange', 'violet', 'neutral'];
  for (const k of [...SIDES, ...SIDES.map((x) => 'ai-' + x), 'sel', 'squad', 'ui', 'ui-hi', 'dim', 'bg']) COLOR[k] = css.getPropertyValue('--' + k).trim();
  const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
  let MENUS = [];   // the bar's pick-lists (speed, look, ground), set up with the bar
  const TRAIL = { air: 45, heli: 30, missile: 12, bomb: 12, shell: 2, ground: 0, sea: 0, building: 0, decoy: 3, marker: 0, other: 0 };
  const WEAPON = new Set(['missile', 'bomb', 'shell', 'decoy']);
  // Drawn at their own height: everything that flies, gunfire and flares included
  const FLYING = new Set(['air', 'heli', 'missile', 'bomb', 'shell', 'decoy', 'para', 'explosion']);

  const store = Object.assign({}, Store);
  // the browser won't keep any more: said when it's something made here, not a setting
  let fullAt = -1e9;
  Store.full = (k) => {
    if (!/^(plan\.|plans$|lines\.|marks\.)/.test(k) || performance.now() - fullAt < 60000) return;
    fullAt = performance.now();
    setTimeout(() => { setStatus('THIS BROWSER\'S STORAGE IS FULL: ' + (/^(plan|lines\.plan:)/.test(k) && Plan.onDisk() ? 'PLANS STILL SAVE TO plans/' : 'THIS LASTS ONLY UNTIL THE PAGE CLOSES') + ' · DELETE OLD PLANS TO MAKE ROOM'); setTimeout(() => setStatus(), 8000); }, 0);
  };

  const state = {
    rec: null, t: 0, playing: false, speedIdx: store.get('speedIdx', 2),
    selected: null, follow: false, tilt: true,
    weapons: store.get('weapons', true), labels: store.get('labels', true), imperial: store.get('imperial', false),
    locks: store.get('locks', true),
  };

  // ---------- map ----------
  // (with no WebGL 2 there's no map to be had, and the page would just stay empty: say why)
  function noMap() {
    const d = document.createElement('div'); d.id = 'nogl'; d.setAttribute('role', 'alert');
    d.innerHTML = '<h2>THE MAP CAN\'T BE DRAWN</h2><p>This browser isn\'t letting the page use the graphics card (WebGL 2). Turn on “graphics acceleration” or “hardware acceleration” in its settings and restart it, update the graphics driver, or try another browser.</p>';
    document.body.append(d);
  }
  const map = (() => { try { return new maplibregl.Map({
    container: 'map',
    // its background is see-through: the page behind gives the look's colour. (Painted
    // onto the 3D terrain, a colour would be kept in tiles it has drawn, and a change of
    // look would leave patches of the old one.)
    style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': 'rgba(0, 0, 0, 0)' } }] },
    center: [0, 0], zoom: 8, pitch: 50, maxPitch: 75, attributionControl: false, dragRotate: true,
  }); } catch (e) { noMap(); throw e; } })();
  // MapLibre's raised ground is in square tiles, each with a skirt hung round it to hide the
  // cracks between them: kilometres deep, so from low down they hung below the map's edge,
  // the picture smeared down them. Here they stop at sea level, which is as deep as a crack
  // goes. There's no setting for it, so that line of its shader is changed on its way to the
  // graphics card (if a later MapLibre words it otherwise, it's left as it is)
  const mapGl = map.getCanvas().getContext('webgl2');
  if (mapGl) {
    const send = mapGl.shaderSource;
    mapGl.shaderSource = (s, code) => send.call(mapGl, s, code.replace('projectTileFor3D(a_pos3d.xy,ele-ele_delta)', 'projectTileFor3D(a_pos3d.xy,max(ele-ele_delta,min(ele,0.0)))'));
  }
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

  // ---------- terrain and looks ----------
  // The ground comes from the player's own copy of the game, read in this browser
  // (game.js) and drawn in the look of their choice (looks/, after the Briefing
  // Theatre's styles). Without the game's files the fight sits on the grid.
  let terrainMap = null, layers = null, painted = null, paintJob = 0;
  state.look = Looks.LOOKS[store.get('look', 'tactical')] ? store.get('look', 'tactical') : 'tactical';
  let followed = null, autoLook = false, autoGround = false;   // a side's look and its ground, and whether they're on (see followSide)
  let look = Looks.get(state.look);

  const NUKE = /^plan\.nuke/;   // a plan's nuclear strike
  const iconOf = (o) => (o.planTok && o.kind === 'building' ? (NUKE.test(o.name) ? 'plan-nuke' : 'plan-building') : o.kind);
  const UNKNOWN_NAME = { 'unknown.air': 'UNKNOWN AIRCRAFT', 'unknown.ground': 'UNKNOWN VEHICLE', 'unknown.sea': 'UNKNOWN SHIP' };   // a plan's unknown contacts (plan.js)
  const ANY_NAME = { 'plan.air': 'AIRCRAFT', 'plan.heli': 'HELICOPTER' };   // and those of no set type: called this only without a callsign
  function shownName(o) {
    if (ANY_NAME[o.name]) return ANY_NAME[o.name];
    if (UNKNOWN_NAME[o.name]) return UNKNOWN_NAME[o.name];
    if (NUKE.test(o.name)) return 'Nuclear strike';
    if (o.name === 'plan.building') return 'Building';   // a plan's building of no type in particular
    const n = Game.names(), u = n[o.name] || n[String(o.name).toLowerCase()];
    return u ? u.name : ARMS[String(o.name).toLowerCase()] ? ARMS[String(o.name).toLowerCase()][0] : null;
  }
  // The game's weapons, by the names recordings use: what the game calls each, and what
  // kind it is, as its own description of it says (December 2026)
  const ARMS = {
    aam1: ['MMR-S3', 'HEAT'], aam3: ['IRM-S2', 'HEAT'], sam_ir1: ['IRM-S1', 'HEAT'],
    aam2: ['AAM-29 Scythe', 'RADAR'], aam4: ['AAM-36 Scimitar', 'RADAR'], arh1: ['NL-98', 'RADAR'], sam_radar1: ['RAM-45', 'RADAR'], sam_radar2: ['StratoLance R9', 'RADAR'],
    arm1: ['ARAD-116', 'ANTI-RADAR'], arm2: ['ARAD-45', 'ANTI-RADAR'],
    agm1: ['AGM-48', 'GROUND ATTACK'], agm_heavy: ['AGM-68', 'GROUND ATTACK'], ashm3: ['Tusko-B (HE)', 'GROUND ATTACK'], agm_scanner1: ['Eyeball Mk.II', 'SCOUT'],
    agm2: ['ATP-1', 'ANTI-TANK'], missile_g2g: ['AT-145', 'ANTI-TANK'], gtg1: ['AT-145', 'ANTI-TANK'],
    ashm1: ['AShM-300', 'ANTI-SHIP'], ashm2: ['AGM-99', 'ANTI-SHIP'],
    cruisemissile1: ['ALM-C450', 'CRUISE'], cruisemissile20kt: ['ALND-4 (20kt)', 'NUCLEAR CRUISE'],
    ballisticmissile1: ['Piledriver TBM (HE)', 'BALLISTIC'], ballisticmissile1_tacnuke: ['Piledriver TBM (20kt)', 'NUCLEAR BALLISTIC'],
    'air-2_genie': ['AIR-2 Genie', 'NUCLEAR ROCKET'],
    rocket1: ['AGR-18 Lynchpin', 'ROCKET'], rocket2: ['AGR-24 Kingpin', 'ROCKET'], rocket_mlrs1: ['MLRS rocket', 'ROCKET'],
    shell_76mm_guided: ['76mm Guided Shell', 'SHELL'], shell_127mm_guided: ['127mm Guided Shell', 'SHELL'], shell_155mm_guided: ['155mm Guided Shell', 'SHELL'],
    bomb_125_hd: ['PAB-125HD', 'BOMB'], bomb_125_1: ['PAB-125', 'BOMB'], bomb_250_1: ['PAB-250', 'BOMB'], bomb500: ['GPO-500', 'BOMB'], bomb_penetrator1: ['GPO-2P Auger', 'BOMB'], bomb_demolition: ['Demolition Bomb', 'BOMB'],
    bomb_glide1: ['PAB-80LR', 'GLIDE BOMB'], bomb_250_glide: ['PAB-250LR', 'GLIDE BOMB'], bomb_500_glide: ['GBM-500LR', 'GLIDE BOMB'],
    bomb_cluster_1: ['CBO-400', 'CLUSTER BOMB'], bomb_cluster1: ['CBO-400', 'CLUSTER BOMB'], submunition1: ['GS25', 'SUBMUNITION'],
    nuclearbomb1: ['GPO-N (1.5kt)', 'NUCLEAR BOMB'], nuclearbomb1_strategic: ['GPO-N (250kt)', 'NUCLEAR BOMB'],
  };
  function armKind(o) { const a = (o.kind === 'missile' || o.kind === 'bomb') && ARMS[String(o.name).toLowerCase()]; return a ? a[1] : ''; }
  // How much bigger than a fighter to draw an aircraft: by the hangar it needs. The
  // smallest place each spawns from, as the wiki lists them (nuclearoption.wiki.gg,
  // December 2026): a revetment or hardened shelter (fighter size), a medium hangar (a
  // touch bigger) or only a large hangar (half as big again, with a heavy's mark).
  // Helicopters spawn from helipads, which say nothing of size: theirs is the game's own
  // figure from its table of units (the Tarantula large, the rest small), as is any
  // aircraft newer than this list
  const MID = 1.2, BIG = 1.5, MEDIUM = 22, LARGE = 30;
  const HANGAR = {
    'CI-22 Cricket': 1, 'T/A-30 Compass': 1, 'VT-7 Vagrant': 1, 'A-19 Brawler': 1, 'FS-12 Revoker': 1,
    'FS-20 Vortex': 1, 'KR-67 Ifrit': 1, 'Q-4D Hammerhead': 1,
    'EW-25 Medusa': MID, 'SFB-81 Darkreach': MID, 'Alkyon AB-4': MID,
    'C-75 Mercator': BIG,
  };
  const HELI = { 'UH-90 Ibis': 16 };   // (not in the game's table: its length and width, from the wiki)
  // by the name the game shows: 1, MID or BIG
  function sizeByName(n) {
    if (!n) return 1;
    if (HANGAR[n]) return HANGAR[n];
    const st = Game.statsOf && Game.statsOf(n), m = (st && st.size) || HELI[n] || 0;
    return m >= LARGE ? BIG : m >= MEDIUM ? MID : 1;
  }
  function sizeOf(o) {
    if (o._k === undefined) {
      if (!Game.ready()) return 1;   // (asked again once the game's table is read)
      o._k = sizeByName((o.kind === 'air' || o.kind === 'heli') && shownName(o));
    }
    return o._k;
  }

  // How big to draw a ship: its length and width in px (see ships.js)
  function hullOf(o) {
    if (o._hull) return o._hull;
    const n = shownName(o), st = Game.statsOf && Game.statsOf(n), h = Ships.size(n, st && st.size);
    if (Game.ready()) o._hull = h;   // (asked again once the game's table is read)
    return h;
  }

  // How much of a wake a ship has, 0 to 1 (at 15 m/s): from how far it's come in 4 seconds
  function underWay(o, s, t) {
    const p = t - 4 >= o.t0 && ACMI.stateAt(o, t - 4);
    return p ? Math.min(1, Math.hypot(s.lon - p.lon, s.lat - p.lat) * Wire.DEG / 4 / 15) : 0;
  }

  // The screen's colours, type and effects, from the look
  function styleScreen() {
    const r = document.documentElement.style, u = look.ui;
    r.setProperty('--bg', u.bg); r.setProperty('--ui', u.ui); r.setProperty('--ui-hi', u.hi); r.setProperty('--dim', readable(u.dim, u.bg, u.ui));
    r.setProperty('--panel', u.panel); r.setProperty('--font', u.font); r.setProperty('--head', u.head);
    for (const [k, v] of Object.entries(look.side)) {
      r.setProperty('--' + k, v);
      r.setProperty('--ai-' + k, (look.ai && look.ai[k]) || faded(v, u.bg, look.ink ? 3.0 : 3.2));
    }
    r.setProperty('--sel', look.selected || u.hi);
    r.setProperty('--contour', look.terrain.contour || u.ui); r.setProperty('--coastc', look.terrain.coast || u.hi);
    r.setProperty('--squad', squadColour());
    r.setProperty('--scan', look.fx.scan); r.setProperty('--grain', look.fx.grain); r.setProperty('--vignette', look.fx.vignette);
    r.setProperty('--bloom', look.fx.bloom || 0);
    const chip = Tools.markOf(look); r.setProperty('--chip', chip.chip || 'none'); document.body.classList.toggle('chipline', !!chip.chipLine); document.body.classList.toggle('chipround', !!chip.chipRound);   // (the objectives' numbers in the briefing)
    document.body.dataset.look = state.look;   // (for looks/carcosa.css)
    document.body.classList.toggle('ink', !!look.ink);
    document.body.classList.toggle('light', !!(look.ink || look.day));   // a light screen: no glow on the writing
    document.body.classList.toggle('chart', !!look.chart);
    document.body.classList.toggle('overdark', !!look.dark);
    document.body.classList.toggle('tilted', !look.flat);
    markKicker(); Loading.words(look.wait);
    for (const k of Object.keys(COLOR)) COLOR[k] = getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim();
    if (map.getLayer('grid-minor')) {
      for (const id of ['grid-minor', 'grid-major', 'area']) map.setPaintProperty(id, 'line-color', look.grid[0]);
    }
    styleGrid();
  }
  function styleGrid() {
    if (!map.getLayer('grid-minor')) return;
    // With a map from the game, the game's own grid is drawn on the ground instead
    const on = !!painted, a = terrainMap ? 0 : look.grid[1];
    map.setPaintProperty('grid-minor', 'line-opacity', a * (on ? 0.3 : 0.5));
    map.setPaintProperty('grid-major', 'line-opacity', a * (on ? 0.8 : 1.1));
    map.setPaintProperty('area', 'line-opacity', Math.min(1, a * 2.2));
  }

  // The ground, four ways (G changes it), each with the game's own map grid on it:
  //  BOTH      the terrain's real heights as a raised wireframe, with contour lines
  //  WIRE      the wireframe alone
  //  CONTOURS  the contour lines alone: best for the flat looks
  //  PICTURE   the map's pictures, coloured by the look, with faint contours
  // Roads, targets, runways and airbases are on all of them: shapes, heights and names
  // from the game, none of its pictures but PICTURE's.
  // (wireframe and contours together was dropped: with the grid on the raised ground,
  // the mesh under the contours only added clutter; a saved 'both' becomes contours)
  const GROUNDS = window.EMBED ? ['contour', 'wire'] : ['contour', 'wire', 'picture'];   // (never the game's own pictures in somebody else's page)
  const GROUND_NAME = { wire: 'WIREFRAME', contour: 'CONTOURS', picture: 'PICTURE' };
  state.ground = GROUNDS.includes(store.get('ground', 'contour')) ? store.get('ground', 'contour') : 'contour';
  state.exag = store.get('exag', 2);   // heights drawn taller than life, so low flying shows
  let relief = null, groundSig = '';
  let contourStep = 0;   // the contour interval last drawn, for the status line

  async function loadTerrain(rec) {
    terrainMap = Game.mapFor(rec.meta.Theater);
    layers = null; painted = null; relief = null; groundSig = ''; groundTried = false; paintJob++;   // (one being drawn is of the last map)
    showGround();
    if (!terrainMap) { Loading.done('ground'); return; }
    const m = terrainMap;   // (another map opened while this one's read: its own heights come, and these are dropped)
    let R = null;
    Loading.step('ground', 'READING THE GROUND', m.name);
    try { R = await Game.relief(m, groundStep(m)); }
    catch (e) { console.error(e); if (terrainMap === m) setStatus('COULD NOT READ THE GROUND: ' + e.message); }
    if (terrainMap !== m) return;   // (that one's loading now)
    if (!state.rec) { Loading.done('ground'); return; }
    relief = R; groundTried = true;
    groundSig = ''; setStatus();
    drape();   // the heights are known: MapLibre's camera can use them now
    Plan.reliefReady();
    if (state.ground === 'picture') await loadPicture(); else await Loading.painted();   // (its lines are made in the next frames)
    if (terrainMap === m) Loading.done('ground');
  }
  // How a map's reading or building is going, for the status line and the loading box
  const groundStep = (m) => (s) => { if (terrainMap !== m) return; setStatus(s); const [what, ...of] = s.split(' · '); Loading.step('ground', what.replace(m.name, 'THE MAP'), [m.name, ...of].join(' · ')); };
  async function loadPicture() {
    const m = terrainMap;
    if (!layers && m) Loading.step('ground', 'READING THE MAP PICTURE', m.name);
    try { await readPicture(m); } finally { if (terrainMap === m) Loading.done('ground'); }
  }
  async function readPicture(m) {
    const L0 = !layers;   // (not when it's only drawn again, in another look)
    if (!layers && m) {
      let L = null;
      try { L = await Game.layers(m, groundStep(m)); }
      catch (e) { console.error(e); if (terrainMap === m) setStatus('COULD NOT BUILD THE PICTURE: ' + e.message); }
      if (terrainMap !== m) return;
      layers = L;
      if (!L && relief && state.ground === 'picture') { setGround('contour', true); return; }   // (none to be had: only what's built in)
    }
    if (state.rec) { if (L0 && m) { Loading.step('ground', 'DRAWING THE MAP', m.name); await Loading.painted(true); if (terrainMap !== m) return; } await paintGround(L0 && ((f) => Loading.step('ground', 'DRAWING THE MAP', m.name, f))); }
  }

  // Recolours the map's pictures in the current look, the page going on meanwhile. Over when the ground's
  // as it should be: if it's to be drawn again before it's done (another look), once that is
  let drawing = null;
  function paintGround(share) { const mine = colourGround(share).then(() => (drawing === mine ? undefined : drawing)); return drawing = mine; }
  async function colourGround(share) {
    const job = ++paintJob, wanted = () => job === paintJob;
    if (!layers || state.ground !== 'picture') { painted = null; showGround(); return; }
    setStatus('DRAWING ' + terrainMap.name + ' · ' + look.name + '…');
    await new Promise((r) => setTimeout(r, 30));
    const c = wanted() && await Looks.paint(layers, look, wanted, share);
    if (!wanted()) return;
    painted = c;
    showGround();
  }
  function showGround() {
    if (map.getLayer('ground')) map.removeLayer('ground');
    if (map.getSource('ground')) map.removeSource('ground');
    if (painted && terrainMap) {
      const x = terrainMap.halfLon, y = terrainMap.halfLat;
      map.addSource('ground', { type: 'canvas', canvas: painted, animate: false, coordinates: [[-x, y], [x, y], [x, -y], [-x, -y]] });
      map.addLayer({ id: 'ground', type: 'raster', source: 'ground', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'grid-minor');
    }
    drape();
    groundSig = '';
    styleGrid();
    setStatus();
  }

  // MapLibre's own 3D terrain, fed from the same height grid as the wireframe, as tiles
  // made here on request (nothing is fetched). PICTURE lies over it; in the other modes
  // it's unseen, there so the camera knows where the raised ground is.
  let draped = false;
  function setTerrain(source) {
    map.setTerrain({ source, exaggeration: heightE() });
    // What's under the pointer, MapLibre finds by drawing the ground once more and asking
    // the graphics card what's there: that waits for the card, 11 ms on every move of the
    // mouse while the map's moving. The heights are here, so it's worked out from them
    if (map.terrain) map.terrain.pointCoordinate = (p) => {
      const q = relief && terrainMap ? Wire.under(map, relief, terrainMap, p.x, p.y, heightE()) : null;
      return q && new maplibregl.MercatorCoordinate(q[0], q[1], q[2]);
    };
  }
  maplibregl.addProtocol('aar-dem', async (params) => {
    const [z, x, y] = params.url.split('/').slice(-3).map(Number);
    const S = 256, img = new ImageData(S, S);
    const n = Math.pow(2, z);
    for (let j = 0; j < S; j++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (j + 0.5) / S) / n))) * 180 / Math.PI;
      for (let i = 0; i < S; i++) {
        const lon = (x + (i + 0.5) / S) / n * 360 - 180;
        const h = relief && terrainMap ? Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat)) : 0;
        const v = h + 32768, k = (j * S + i) * 4;   // Terrarium: red, green, blue = height + 32768
        img.data[k] = Math.floor(v / 256); img.data[k + 1] = Math.floor(v) % 256; img.data[k + 2] = Math.floor((v % 1) * 256); img.data[k + 3] = 255;
      }
    }
    return { data: await createImageBitmap(img) };
  });
  function demId() { return 'dem-' + terrainMap.key + (relief && relief.simple ? '-small' : ''); }   // (the small map's and the game's own are different ground)
  function drape() {
    // In every mode, not only PICTURE: MapLibre then knows the raised ground, so a zoom at
    // the pointer holds what's under it (not the sea level beneath), and the camera turns
    // about the ground. In the hand-drawn modes there's nothing of its own to show on it.
    if (!map.getStyle() || !map.getStyle().sources) return;   // (the map isn't up yet)
    const want = !!relief && !!terrainMap;
    const id = want ? demId() : null;
    const now = map.getTerrain();
    if (want && now && now.source === id && map.getSource(id)) { draped = true; return; }   // already so: a reload would jolt the view
    if (now) map.setTerrain(null);
    for (const src of Object.keys(map.getStyle().sources)) if (src.startsWith('dem-') && src !== id) map.removeSource(src);
    draped = false;
    if (!want) return;
    if (!map.getSource(id)) {
      map.addSource(id, { type: 'raster-dem', tiles: ['aar-dem://' + terrainMap.key + '/{z}/{x}/{y}'], tileSize: 256, encoding: 'terrarium', maxzoom: 13 });
    }
    setTerrain(id);
    if (map.setCenterClampedToGround) map.setCenterClampedToGround(true);   // its own ground is real here
    draped = true;
  }

  // The line over the title: the app's name (which would read oddly over a plan: that's before
  // the action), after the system a side's own look stands for
  function markKicker() {
    const el = document.querySelector('#head .kicker');
    if (!el) return;
    el.innerHTML = (look.badge ? Emblems.html(look.badge) : '') + '<span></span>';
    el.classList.toggle('sys', !!look.kicker);
    el.lastChild.textContent = (look.kicker ? look.kicker + ' // ' : '') + (window.EMBED ? (look.kicker ? '' : 'MISSION PLANNING // ') + 'REMOTE ACCESS' : state.rec && state.rec.isPlan ? 'MISSION PLANNING' : 'AFTER ACTION' + (look.kicker ? '' : ' // REPLAY'));
  }
  // auto: put on to follow the side, not picked, so it isn't kept for next time
  function setLook(key, auto) {
    state.look = key; look = Looks.get(key); if (!auto) { store.set('look', key); autoLook = false; } markMenus();
    styleScreen();
    // Your own turn of the map stays; only the tilt is the look's, and that glides.
    // A flat look is always straight down.
    if (look.flat) tiltTo(0); else if (state.tilt) tiltTo(look.pitch || 0);
    setTerrainHeight();
    groundSig = '';
    return paintGround();
  }
  // Changing look in front of you: the old one is caught as a picture and fades away
  // over the new (the panels' colours fade with it, in the CSS)
  let fades = 0;
  function changeLook(key, auto) {
    if (!state.rec) { setLook(key, auto); return; }
    map.once('render', () => {   // the map's own picture can only be read while it is drawn
      const f = $('fade');
      if (f) {
        f.width = cv.width; f.height = cv.height;
        const g = f.getContext('2d');
        g.fillStyle = look.ui.bg; g.fillRect(0, 0, f.width, f.height);   // the map's own is see-through
        g.drawImage(map.getCanvas(), 0, 0, f.width, f.height);
        for (const c of [Lines.canvas, gcv]) g.drawImage(c, 0, 0, f.width, f.height);
        g.drawImage(cv, 0, 0, f.width, f.height);
        f.style.transition = 'none'; f.style.opacity = 1;
      }
      const ready = setLook(key, auto), me = ++fades;
      // (once the ground's drawn in it, or it would come to the old one's; but not held long for a slow computer)
      if (f) Promise.race([ready, new Promise((r) => setTimeout(r, 900))]).catch(() => {}).then(() => {
        if (me !== fades) return;
        void f.offsetWidth;
        f.style.transition = 'opacity .8s ease-in-out'; f.style.opacity = 0;
      });
      announceLook();
    });
    map.triggerRepaint();
  }
  // The camera's tilt, moved a little each frame (not by MapLibre's easing, which
  // following a unit or the ground's height would cut short). Your own hand wins.
  let tilt = null;
  function tiltTo(p) { tilt = { from: map.getPitch(), to: p, t0: performance.now(), dur: 900 }; }
  function stepTilt(now) {
    if (!tilt) return;
    if (userMoving()) { tilt = null; return; }
    const f = Math.min(1, (now - tilt.t0) / tilt.dur), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
    map.jumpTo({ pitch: tilt.from + (tilt.to - tilt.from) * e });
    if (f >= 1) tilt = null;
  }
  function cycleLook(back) {
    const o = Looks.ORDER, i = o.indexOf(state.look);
    changeLook(o[(i + (back ? o.length - 1 : 1)) % o.length]);
    if (state.demo) startDemo();   // a look picked by hand gets its full turn
  }
  // The look's name across the screen for a moment when it changes
  let lookCardTimer = 0;
  function announceLook() {
    const el = $('lookcard');
    if (!el) return;
    el.innerHTML = '<b></b><small></small>';
    el.firstChild.textContent = look.name; el.lastChild.textContent = look.era;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(lookCardTimer);
    lookCardTimer = setTimeout(() => el.classList.remove('on'), 2600);
  }

  // DEMO (D): the looks take turns by themselves, for showing it off
  const DEMO_EVERY = 5000;
  state.demo = false;
  let demoTimer = 0;
  function startDemo() { clearInterval(demoTimer); demoTimer = setInterval(() => cycleLook(false), DEMO_EVERY); }
  function toggleDemo() {
    state.demo = !state.demo;
    clearInterval(demoTimer);
    if (state.demo) { startDemo(); announceLook(); }
    setStatus();
  }
  function cycleGround() { const l = Game.small() ? GROUNDS.filter((g) => g !== 'picture') : GROUNDS; setGround(l[(l.indexOf(state.ground) + 1) % l.length]); }
  // auto: put on with a side's look (see followSide), not picked, so not kept
  function setGround(g, auto) {
    if (g === 'picture' && Game.small()) {   // the picture is the game's own: it isn't built in
      if (!auto) { setStatus('PICTURE NEEDS THE GAME\'S OWN MAPS: PRESS O AND CHOOSE YOUR GAME FOLDER'); setTimeout(() => setStatus(), 4000); return; }
      g = 'contour';
    }
    state.ground = g;
    if (!auto) { store.set('ground', state.ground); autoGround = false; } markMenus();
    groundSig = '';
    if (state.ground === 'picture' && state.rec) loadPicture();
    else paintGround();
    drape();
  }
  // Heights as drawn: laid flat in a flat look, so all sits right over where it is
  function heightE() { return look.flat ? 0 : state.exag; }
  function setTerrainHeight() { if (draped) setTerrain(demId()); }
  function cycleExag() {
    const E = [1, 2, 4];
    state.exag = E[(E.indexOf(state.exag) + 1) % E.length];
    store.set('exag', state.exag); groundSig = ''; setStatus();
    setTerrainHeight();
  }

  // The wireframe, roads and airbases, on their own canvas under the units. Drawn again
  // only when the camera, the look or the ground changes, not every frame.
  const gcv = $('groundcv'), gctx = gcv.getContext('2d');
  // Is the user zooming, turning, tilting or dragging the map (or is it still easing
  // from that)? Anything that moves the camera then would cut it short.
  // A button held on the map counts too: a drag isn't "active" until it has moved a few
  // pixels, and a camera move in that moment resets it, so it would never start.
  let buttonsDown = 0;
  map.getCanvasContainer().addEventListener('mousedown', () => { if (!turning) buttonsDown++; });   // (a turn about a followed plane is its own)
  window.addEventListener('mouseup', () => { buttonsDown = 0; });
  window.addEventListener('blur', () => { buttonsDown = 0; });
  function userMoving() {
    const h = map.handlers || map._handlers;
    return buttonsDown > 0 || map.isMoving() || !!(h && h.isActive && h.isActive());
  }

  let lastLift = 0;
  function drawGround(now = performance.now()) {
    if (Opening.on() && !Opening.live()) {   // a briefing opening: it draws the ground, its own way
      groundSig = '';
      Lines.clear(); gctx.setTransform(dpr, 0, 0, dpr, 0, 0); gctx.clearRect(0, 0, innerWidth, innerHeight);
      Opening.ground(gctx); return;
    }
    // The camera turns about the raised ground under the middle of the screen, not sea
    // level: otherwise, close in over mountains, the ground drawn above it is out of sight
    // Only between gestures: moving the camera cancels a zoom or turn in progress
    if (!draped && !state.gliding && map.setCenterElevation && !userMoving()) {   // (nor while a plan's step takes the camera to its view)
      // MapLibre would hold the centre to its own ground, which isn't there in these
      // modes (sea level everywhere): it would undo every height set here, each frame
      if (map.getCenterClampedToGround && map.getCenterClampedToGround()) map.setCenterClampedToGround(false);
      const c0 = map.getCenter();
      const want = relief && terrainMap ? Math.max(0, Wire.heightAt(relief, terrainMap, c0.lng, c0.lat)) * heightE() : 0;
      if (Math.abs(map.getCenterElevation() - want) > 5 && now - lastLift > 200) {
        // Only until MapLibre has the heights itself (or if it never gets them): once it
        // has, it keeps the camera's centre on the ground and this is skipped
        try { map.setCenterElevation(want); } catch (e) { /* the map isn't ready for it yet */ }
        lastLift = now;
      }
    }
    const c = map.getCenter();
    const sky = chartSky(), sig = [big, state.gridLabels, c.lng, c.lat, map.getZoom(), map.getPitch(), map.getBearing(), map.getCenterElevation ? map.getCenterElevation() : 0, innerWidth, innerHeight, state.look, state.ground, heightE(), !!relief, !!terrainMap, state.imperial, sky && [sky.weather, sky.cloud, sky.wind, sky.windFrom]].join();
    if (sig === groundSig) return;
    groundSig = sig;
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!terrainMap) { Lines.clear(); return; }
    const r = wireDraw(gctx, { whole: !!film });   // (a video doesn't wait for detail to come in)
    if (look.play && state.ground === 'picture') {   // the picture's painted once: its paper yellows by a wash over it, under the names
      gctx.save(); gctx.globalCompositeOperation = 'destination-over'; gctx.globalAlpha = 0.55 * Carcosa.depth(state.rec, state.t); gctx.fillStyle = look.ui.bg; gctx.fillRect(0, 0, innerWidth, innerHeight); gctx.restore();
    }
    if (sky && relief) { gctx.save(); gctx.globalCompositeOperation = 'destination-over'; Sky.mark(gctx, look, sky, { R: relief, m: terrainMap, P: Wire.projector(map), big }); gctx.restore(); }   // (under the names)
    if (r.more) { groundSig = ''; awake = Math.max(awake, now + 100); }
    const step = state.ground === 'wire' ? 0 : r.interval;
    if (step !== contourStep) { contourStep = step; setStatus(); }
    markKey(step);
  }

  Lines.back = () => { groundSig = ''; };
  function wireDraw(g, how) { return Wire.draw(g, map, relief, terrainMap, look, Object.assign({ mode: state.ground, exag: heightE(), font: typeSize(look.label), big, draped, gridLabels: state.gridLabels }, how)); }

  // Lightning keeps the wall's time, not the recording's: a replay run fast would strobe with it. None if you've asked for less motion
  const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // (when it is, for the lightning; -1 for none. On a flat look it's since the last strike: one
  // as each phase's title comes up in a briefing, which is a pause anyway)
  const skyClock = () => (lessMotion.matches ? -1 : look.flat ? Plan.struck() : performance.now() / 1000);
  const flashing = () => { const now = state.weather && Tools.skyNow(); return !!now && !!(look.play ? state.rec && state.rec.isPlan && Carcosa.cue(state.rec, 0, now.e.weather, skyClock(), 1) : (look.flat ? Sky.strike : Sky.flash)(now.e.weather, skyClock())); };
  // The weather now, in the 2D looks: they mark the ground up in the cloud and say the rest here
  function chartSky() { const now = state.weather && look.flat && Tools.skyNow(); return now ? Sky.high(look, now.e) : null; }
  // The contours' key, in the 2D looks, where they're drawn for reading: what the thin and
  // the thick lines are, at the interval in use. Under them the weather, in the look's own words if it has some (say): only
  // what this mission has, and the mark for high ground only if some ground is that high
  let keySig = '';
  function markKey(step) {
    const el = $('ckey'), lines = !!(step && look.flat), e = chartSky(), wind = e && Tools.skyBits(e).find((b) => /^WIND /.test(b));
    const up = !!(e && e.cloud > 0 && relief && terrainMap && Sky.reach(relief, terrainMap, e.cloud).length);
    const sig = lines || e ? [lines && step, state.look, e && [e.weather, e.cloud, wind, up, state.imperial]].join('|') : '';
    if (sig === keySig) return;
    keySig = sig; el.hidden = !sig;
    let html = lines ? '<b>HEIGHTS · METRES</b><span><i class="t"></i>EVERY ' + step + '</span><span><i class="h"></i>EVERY ' + step * 5 + ', LABELLED</span><span><i class="s"></i>SEA LEVEL</span><span><i class="p">▲</i>SUMMIT, ITS HEIGHT</span>' : '';
    if (e) {
      const head = lines ? 'em' : 'b', w = { much: Math.round(e.weather * 100) + '%', cloud: e.cloud > 0 ? fmtAlt(e.cloud).toUpperCase() : '', wind: (wind || '').slice(5), name: Sky.level(e.weather).toUpperCase() };
      const { say } = Sky.STYLES[look.sky], t = say ? say(w) : { head: w.name + ' · ' + w.much, rows: [w.cloud && 'CLOUD AT ' + w.cloud, wind], ground: 'GROUND ABOVE ' + w.cloud };
      html += '<' + head + '>' + t.head + '</' + head + '>' + t.rows.filter(Boolean).map((r) => '<span>' + r + '</span>').join('') + (up ? '<span><canvas width="66" height="30"></canvas>' + t.ground + '</span>' : '');
    }
    el.innerHTML = html;
    if (up) {
      const g = el.querySelector('canvas').getContext('2d'), path = new Path2D(); path.rect(1, 1, 20, 8); g.scale(3, 3);
      Sky.fill(g, look, path, { w: 22, h: 10, at: [1, 1], sample: true });
    }
    if (sig) document.body.style.setProperty('--keyh', el.children.length * 17 + 14 + 'px');   // (what's listed over it keeps clear)
  }

  // The game's folder, for anyone without the local server's help (or with the game elsewhere)
  async function chooseGame(fileList) {
    busy = 'READING THE GAME\'S FILES…'; readErr = '';
    try {
      await Game.setFolder([...fileList], (m) => setStatus(m));
      gameNote(); Plan.gameReady();
      if (state.rec) { buildRoster(); lastFeed = ''; lastCard = -1; await loadTerrain(state.rec); }
      // (not asked to keep them for good, a browser short of room could clear the maps and plans)
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      await Game.keepMaps((i, n, m) => setStatus('KEEPING THE MAPS FOR NEXT TIME: ' + m.name.toUpperCase() + ', ' + i + ' OF ' + n));
      busy = ''; setStatus();
    } catch (e) { busy = ''; readErr = e.message; setStatus(e.message.toUpperCase()); gameNote(e.message); }
  }
  // A replay opened before the game folder's been chosen is on a plain grid, and someone new
  // could take that for all there is: a note over it asks for the folder (NOT NOW, and it
  // isn't asked again this visit). While the maps are read, it says how far that's got
  let busy = '', readErr = '', notNow = false, groundTried = false;
  // The game a recording says it's from, when that isn't Nuclear Option ("DCS 2.9.1" -> DCS)
  function otherGame(rec) {
    const s = String(rec.meta.DataSource || '');
    return !s || rec.isPlan || /NuclearOption/i.test(s + rec.meta.Theater) ? '' : s.replace(/\s+v?\d.*$/i, '');
  }
  function askGround(msg) {
    const el = $('noground'), lacking = Game.small() ? !terrainMap : Game.ready() ? !!terrainMap && groundTried && !relief && !painted && !Game.hasSource() : !terrainMap;
    if (busy && msg) busy = msg;
    const say = busy ? '<b>LOADING THE MAPS</b><p>' + esc(busy) + '</p>'
      : state.rec && !state.rec.isPlan && !otherGame(state.rec) && !loading && lacking && !notNow ? '<b>NO TERRAIN YET</b><p>' + (readErr ? '<em>' + esc(readErr) + '</em> ' : '') +
        'This replay is on a plain grid. To add the game\'s maps and unit names, choose your Nuclear Option folder (in Steam: right-click it, Manage, Browse local files). They\'re kept in this browser for next time. Your browser will ask to "upload" it, which here just means letting this page read it.</p>' +
        '<div class="row"><label class="btn on" for="game-dir">CHOOSE GAME FOLDER…</label><button class="btn">NOT NOW</button></div>' : '';
    if (el.dataset.say === say) return;
    el.dataset.say = say; el.innerHTML = say; el.hidden = !say; el.classList.toggle('busy', !!busy);
    const no = el.querySelector('button'); if (no) no.onclick = () => { notNow = true; askGround(); };
  }
  function gameNote(err) {
    const el = $('game-note');
    if (!el) return;
    el.textContent = err ? err : Game.small()
      ? 'Contours and wireframe maps are built in, so you can skip this. To add roads, runways, the PICTURE ground and the game\'s own missions, choose your Nuclear Option folder (in Steam: right-click it, Manage, Browse local files). They\'re kept in this browser for next time. Your browser will ask to "upload" it, which here just means letting this page read it.'
      : Game.ready()
      ? 'Maps and unit names read from ' + (Game.status.source || 'your game files, earlier') + '. Kept in this browser only.'
      : 'Maps are drawn from your own copy of the game. Choose your Nuclear Option folder (in Steam: right-click it, Manage, Browse local files) and they\'re kept in this browser for next time. Your browser will ask to "upload" it, which here just means letting this page read it.';
  }

  // The quiet text's colour, brought toward the look's main one until it can be read on the
  // background (4.6 to 1; the usual least is 4.5)
  function readable(dim, bg, ui) {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const a = rgb(dim), b = rgb(ui), l = lum(rgb(bg));
    let c = a;
    for (let k = 0; k <= 1; k += 0.05) {
      c = a.map((x, i) => Math.round(x + (b[i] - x) * k));
      const m = lum(c);
      if ((Math.max(m, l) + 0.05) / (Math.min(m, l) + 0.05) >= 4.6) break;
    }
    return 'rgb(' + c.join(', ') + ')';
  }

  // ---------- canvas ----------
  const cv = $('units'), ctx = cv.getContext('2d');
  const bcv = $('bloom'), bctx = bcv.getContext('2d');
  let dpr = 1;
  // A briefing's watched from further off, and often as a video, made smaller: on a big
  // window its units and their names are drawn bigger, so they look the same on any
  let big = 1;
  const screenful = () => Math.min(innerWidth / 1600, innerHeight / 900);   // (1: an ordinary laptop's or monitor's)
  function sizeUp() {
    const b = document.body.classList.contains('presenting') ? Math.max(1, Math.min(2.4, screenful())) : 1;
    if (b !== big) { big = b; document.documentElement.style.setProperty('--big', b); }
  }
  const typeSize = (font) => (big === 1 ? font : font.replace(/([\d.]+)px/, (m, n) => (n * big).toFixed(1) + 'px'));
  function resize() {
    dpr = window.devicePixelRatio || 1;
    for (const c of [cv, Lines.canvas, gcv]) {
      c.width = innerWidth * dpr; c.height = innerHeight * dpr;
      c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px';
    }
    groundSig = '';
  }
  addEventListener('resize', resize); resize();
  // The map takes a new size a moment after the window does, and until then the ground drawn
  // on it would be lined up with the old one: drawn again once it has
  map.on('resize', () => { groundSig = ''; awake = Math.max(awake, performance.now() + 500); });

  // A player's colour is the side's; an AI's, the muted shade. A weapon or a parachute
  // goes with whoever fired it or bailed out.
  // Your squadron: units you've marked (right-click one). A player is kept by name, so
  // they're marked in every recording they turn up in, whichever aircraft they fly.
  // An AI unit has no name that carries over, so it's kept for its own recording only
  // ('ai:' + the recording + '#' + its id). One of them can be your wingman, with a
  // line kept from you to them.
  const squad = new Set(store.get('squad', []));
  let wingman = store.get('wingman', null);
  let squadAI = new Set();   // this recording's AI in the squadron: looked up every frame
  const markable = (o) => !!o && !WEAPON.has(o.kind) && (!['marker', 'building', 'para', 'explosion', 'other'].includes(o.kind) || (o.kind === 'building' && !!o.planTok));
  function memberOf(o) { return o.pilot ? o.pilot.name : 'ai:' + state.rec.key + '#' + o.id; }
  function memberName(o) { return o.pilot ? o.pilot.name : label(o); }
  function isYou(o) { return !!(o.pilot && o.pilot === state.rec.you); }
  function toggleSquad(o) {
    if (!markable(o) || isYou(o)) return;
    const k = memberOf(o);
    if (squad.has(k)) { squad.delete(k); if (wingman === k) { wingman = null; store.set('wingman', null); } }
    else squad.add(k);
    store.set('squad', [...squad]);
    setStatus((squad.has(k) ? 'SQUADRON: ' : 'OUT OF THE SQUADRON: ') + memberName(o).toUpperCase());
    setTimeout(() => setStatus(), 2000);
    markSquad(); lastCard = -1;
  }
  function toggleWingman(o) {
    if (!markable(o) || isYou(o)) return;
    const k = memberOf(o);
    wingman = wingman === k ? null : k;
    if (wingman) squad.add(k);   // a wingman is in your squadron
    store.set('wingman', wingman); store.set('squad', [...squad]);
    markSquad(); lastCard = -1;
  }
  function markSquad() {
    const rec = state.rec, pre = rec ? 'ai:' + rec.key + '#' : null;
    squadAI = new Set();
    if (rec) for (const k of squad) if (k.startsWith(pre)) { const o = rec.byId.get(k.slice(pre.length)); if (o) squadAI.add(o); }
    for (const r of rows) {
      const k = r.p ? r.p.name : memberOf(r.o), on = squad.has(k);
      r.el.classList.toggle('squad', on);
      r.el.classList.toggle('wing', k === wingman);
      if (r.p || on) r.el.style.setProperty('--row', on ? 'var(--squad)' : 'var(--' + (r.o.disp || r.o.side) + ')');
      else r.el.style.removeProperty('--row');
    }
  }
  // you and your wingman, as you are at t, while you're both up
  function wingPair(t) {
    const rec = state.rec;
    if (!rec || !rec.you || !wingman) return null;
    let b = null;
    if (rec.pilots.has(wingman)) b = lifeAt(rec.pilots.get(wingman), t);
    else if (wingman.startsWith('ai:' + rec.key + '#')) b = rec.byId.get(wingman.slice(rec.key.length + 4)) || null;
    if (!b) return null;
    const a = lifeAt(rec.you, t);
    return stateOf(a, t) === 'up' && stateOf(b, t) === 'up' ? [a, b] : null;
  }
  // The squadron's colour in each look: the hue furthest from both sides' and the
  // picked unit's, at the friendly side's own strength, so it reads like a side.
  function squadColour() {
    const hsl = (c) => {
      const m = c.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
      if (!m) return null;
      const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      if (!d) return [0, 0, l];
      const sat = d / (1 - Math.abs(2 * l - 1));
      const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return [h * 60, sat, l];
    };
    // a squad mate must never pass for the enemy, so keep further from the hostile colour
    const cols = [...Object.entries(look.side), ['sel', look.selected || look.ui.hi]].map(([k, c]) => [k, hsl(c)]).filter((c) => c[1]);
    const avoid = cols.filter((c) => c[1][1] > 0.25).map(([k, c]) => [c[0], k === 'red' ? 0.6 : 1]);
    const base = hsl(look.side.blue || look.side.violet || '#88ccff') || [0, 0.8, 0.6];
    let best = 0, bd = -1;
    for (let h = 0; h < 360; h += 5) {
      const d = Math.min(...avoid.map(([a, w]) => Math.min(Math.abs(h - a), 360 - Math.abs(h - a)) * w), 999);
      if (d > bd) { bd = d; best = h; }
    }
    const sat = Math.max(base[1], 0.6);
    let l = Math.min(Math.max(base[2], 0.3), 0.7);
    // on a light screen, darker until it stands out as ink does: a green as light as the
    // side's blue by the numbers is far brighter to the eye
    if (look.ink || look.day) {
      const lum = (r, g, b) => { const v = [r, g, b].map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const bg = lum(...[1, 3, 5].map((i) => parseInt(look.ui.bg.slice(i, i + 2), 16) / 255));
      const at = (n) => { const k = (n + best / 30) % 12; return l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
      while (l > 0.12 && (bg + 0.05) / (lum(at(0), at(8), at(4)) + 0.05) < (look.ink ? 4.8 : 5.6)) l -= 0.01;
    }
    return 'hsl(' + best + ', ' + Math.round(sat * 100) + '%, ' + Math.round(l * 100) + '%)';
  }

  function isPlayer(o) {
    if (o._player === undefined) {
      const from = o.shooter || o.ejectedFrom;
      o._player = !!o.planTok || !!(o.props.Pilot && (o.kind === 'air' || o.kind === 'heli')) || !!(from && from !== o && isPlayer(from));
    }
    return o._player;
  }
  const AI = Object.fromEntries(['blue', 'red', 'orange', 'violet', 'green', 'neutral'].map((k) => [k, 'ai-' + k]));
  function sideColor(o) {
    if (o.pilot ? squad.has(o.pilot.name) : squadAI.has(o)) return COLOR.squad;
    const k = o.disp || o.side;
    return (isPlayer(o) ? COLOR[k] : COLOR[AI[k]]) || COLOR['ai-neutral'] || COLOR.neutral;
  }
  // A side colour faded toward the background as far as it can go and still read:
  // no further than 40%, and never below the given contrast with the background
  function faded(c, bg, least) {
    for (let t = 0.4; t > 0.05; t -= 0.05) { const m = mix(c, bg, t); if (contrast(m, bg) >= least) return m; }
    return mix(c, bg, 0.05);
  }
  function contrast(a, b) {
    const L = (h) => {
      const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return 99;
    const x = L(a), y = L(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // a mixed a part of the way to b, both #rrggbb
  function mix(a, b, t) {
    const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
    const x = p(a), y = p(b);
    // fade toward the background, and take a little of the colour out
    const grey = (x[0] + x[1] + x[2]) / 3;
    return '#' + x.map((v, i) => Math.round((v + (grey - v) * 0.25) * (1 - t) + y[i] * t).toString(16).padStart(2, '0')).join('');
  }

  let frames = 0;   // (drawn so far)
  let shown = [];   // what was drawn this frame, for clicking: {o, x, y}
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    shown = [];
    const rec = state.rec;
    if (!rec) { bloom(); return; }   // (so no glow is left behind)
    const t = state.t, bearing = map.getBearing(), pitch = map.getPitch() * Math.PI / 180;
    if (look.play && Carcosa.dress(look, Carcosa.depth(rec, t), Carcosa.fall(rec, t), Carcosa.gone(rec, t), !!(rec && rec.isPlan))) { styleScreen(); groundSig = ''; }   // (its paper changes as the recording plays)
    sizeUp(); sidesAt(rec, t);
    const placed = [], zoom = map.getZoom() - Math.log2(big), type = typeSize(look.label);
    // Everything goes through one 3D projection. On the raised wireframe, heights are
    // above the sea, like the ground's; on a flat picture or grid, above the ground.
    const P = Wire.projector(map), E = heightE(), raised = !!relief && (state.ground !== 'picture' || draped);
    const gh = (lon, lat) => Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat));
    // what the mission and the tools draw with (theirs goes under the units and over)
    const env = { ctx, P, E, raised, gh, t, look, map, big, type, flying: (o) => FLYING.has(o.kind),
      unitZ: (o, s) => (raised ? (FLYING.has(o.kind) ? Math.max(s.alt, gh(s.lon, s.lat)) : gh(s.lon, s.lat)) * E : (FLYING.has(o.kind) ? Math.max(0, s.alt - (relief ? gh(s.lon, s.lat) : 0)) * E : 0)) };
    env.ground = relief;   // (which heights those are: what's worked out from them is kept till they change)
    // Where a unit is now, how high the ground is there, and (on raised ground) where that puts
    // it on the screen: asked for by the clouds and again by the unit, so worked out once a frame
    const W = innerWidth, H = innerHeight, now = ++frames;
    const spot = (o) => {
      if (o._spotAt === now) return o._spot;
      const s = ACMI.stateAt(o, t), q = s && { s, ground: raised ? gh(s.lon, s.lat) : 0, p: null };
      if (q && raised) q.p = P(s.lon, s.lat, (FLYING.has(o.kind) ? Math.max(s.alt, q.ground) : q.ground) * E);
      o._spotAt = now; o._spot = q;
      return q;
    };
    let live = rec.liveAt(t);   // only what's in the recording about now, not the whole game
    const S = sighted(), lostTouch = [];   // (what your side has lost sight of is drawn where they last knew it: ghosts)
    if (S) live = live.filter((o) => {
      const q = unseen(o, t);
      if (q && q.at !== null && t <= o.t1 && (o.destroyedAt === null || o.destroyedAt > t)) lostTouch.push([o, q.at]);
      return !q;
    });
    Opening.arrivals(Plan.active() ? Plan.id() : null, live, t, performance.now(), Plan.active() ? Tools.lines().filter(Tools.seen) : []);   // (a plan's new units and drawings, brought in the look's own way)
    // Buildings never move and are only faint dots (there are more than a thousand of them
    // on Inverno): drawn solid on the empty canvas, then all thinned at once, so where they
    // crowd they don't add up. Hangars and factories are drawn bigger, as plans laid on the
    // ground the way they face, growing a little as you zoom in
    const dots = new Map(), dot = (o) => o.kind === 'building' && o !== state.selected && !o.planTok;   // (a picked one, or a plan's, is drawn in full)
    const grow = big * Math.max(0.6, Math.min(2, 2 ** ((zoom - 12.5) / 2))), lie = Math.cos(pitch);
    for (const o of live) {
      if (!dot(o) || Opening.hides(o) || (o.destroyedAt !== null && o.destroyedAt <= t) || t < o.t0 || t > o.t1) continue;
      const n = o.st.length - 1;
      let at = o._at;   // (where it stands, kept: there are more of these than of everything else)
      if (!at || at.ground !== relief || at.n !== n) at = o._at = { ground: relief, n, u: Wire.across(o.slon[n]), v: Wire.down(o.slat[n]), h: gh(o.slon[n], o.slat[n]) };
      const q = P.at(at.u, at.v, raised ? at.h * E : 0);
      if (!q[2]) continue;
      if (q[0] > -20 && q[0] < W + 20 && q[1] > -20 && q[1] < H + 20) {
        if (o._plan === undefined) o._plan = Ground.plan(o.name);
        const col = sideColor(o), l = dots.get(col), at = [q[0], q[1], o._plan, o._plan ? ((o.shdg[n] || 0) - bearing) * Math.PI / 180 : 0];
        if (l) l.push(at); else dots.set(col, [at]);
      }
      shown.push({ o, x: q[0], y: q[1] });
    }
    if (dots.size) {
      for (const [col, l] of dots) { ctx.fillStyle = col; for (const [x, y, plan] of l) if (!plan) ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
      ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'; ctx.fillRect(0, 0, innerWidth, innerHeight); ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = COLOR.bg; ctx.lineWidth = 2 * big; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.6;
      for (const [col, l] of dots) {   // the plans, plainer, on a dark edge: airbases' tarmac is pale in PICTURE
        ctx.fillStyle = col; ctx.beginPath();
        for (const [x, y, plan, a] of l) {
          if (!plan) continue;
          const cos = Math.cos(a) * grow, sin = Math.sin(a) * grow;
          plan.forEach(([u, v], i) => { const px = x + u * cos - v * sin, py = y + (u * sin + v * cos) * lie; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
          ctx.closePath();
        }
        ctx.stroke(); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.lineJoin = 'miter';
    }
    if (look.play) timed('play', () => Carcosa.under(Object.assign({}, env, { map: { size: terrainMap && terrainMap.size, pitch }, pilot: state.selected && state.selected.pilot }), rec));
    if (state.weather && Tools.skyNow()) timed('sky', () => Sky.draw(env, Tools.skyNow().e, { size: terrainMap && terrainMap.size, since: rec.isPlan ? 0 : t - rec.start, clock: skyClock(), pitch, big, fade: look.play ? 1 - Carcosa.fall(rec, t) : 1, strike: look.play && ((clouds, weather) => Carcosa.thunder(env, rec, clouds, weather, skyClock(), SPEEDS[state.speedIdx], () => live.map((o) => { const s = ACMI.stateAt(o, t); return s && P(s.lon, s.lat, env.unitZ(o, s)); }).filter((q) => q && q[2]))), units: () => {
      const at = [];   // where they are, for the cloud to be thinned behind them
      for (const o of live) {
        if (dot(o) || o.kind === 'marker' || WEAPON.has(o.kind) || Opening.hides(o) || (o.destroyedAt !== null && o.destroyedAt <= t)) continue;
        const w = spot(o), q = w && (w.p || P(w.s.lon, w.s.lat, env.unitZ(o, w.s)));
        if (q && q[2] && q[0] > -200 && q[1] > -40 && q[0] < W + 40 && q[1] < H + 40) at.push([q[0], q[1], state.labels && (FLYING.has(o.kind) || o.kind === 'sea')]);
      }
      return at;
    } }));
    timed('tools-under', () => Tools.draw(env, true));
    timed('plan-under', () => Plan.drawUnder(env));   // (a picked squadron's waypoints, in a plan)
    const drawn = Opening.marks();   // (a briefing opening: the drawings fade in at its end)
    if (drawn < 1) { ctx.save(); ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = 'rgba(0, 0, 0,' + drawn + ')'; ctx.fillRect(0, 0, innerWidth, innerHeight); ctx.restore(); }

    const blasts = { rec, relief: !!relief, speed: SPEEDS[state.speedIdx], distance: fmtReach };
    timed('blasts', () => Blasts.draw(env, blasts));   // nuclear ones: the ground they reach

    // Wrecks first, under everything, and only for a while: an aircraft's for 20 s,
    // anything else's for a minute, fading out over the last third. Otherwise a long
    // game ends up covered in them.
    for (let i = rec.wrecks.length - 1; i >= 0; i--) {
      const o = rec.wrecks[i];
      if (o.destroyedAt > t || (S && unseen(o, Math.max(o.t0, o.destroyedAt - 0.1)))) continue;
      const age = t - o.destroyedAt;
      if (age > WRECK_LONGEST) break;
      const life = o.kind === 'air' || o.kind === 'heli' ? WRECK_AIR : WRECK_GROUND;
      if (age > life) continue;
      const s = ACMI.stateAt(o, Math.min(o.destroyedAt, o.t1)) || lastState(o);
      if (!s) continue;
      const pp = P(s.lon, s.lat, raised ? gh(s.lon, s.lat) * E : 0), p = { x: pp[0], y: pp[1] };
      ctx.strokeStyle = sideColor(o); ctx.globalAlpha = 0.6 * Math.min(1, (life - age) / (life / 3)); ctx.lineWidth = 1.5;
      cross(p.x, p.y, 5);
      if (age < 4) {   // one expanding ring when it goes, the same whether playing or scrubbing: a small one in a nuclear blast, which has a wave of its own and may take a hundred at once
        ctx.globalAlpha = 1 - age / 4; ctx.strokeStyle = COLOR.orange; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, 6 + age * (o.waved || nuked(rec).has(o) ? 2 : 14), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    const order = state.selected && live.includes(state.selected) ? live.filter((o) => o !== state.selected).concat(state.selected) : live;   // the picked one on top
    const labels = [];
    // A name by a unit, and a dimmer line under it. Two units side by side would print over
    // each other: the later one moves down a line, up to 8 times; or (tries) fewer, and then
    // goes without
    // out: how far to its right the unit itself comes
    const tag = (x, y, col, text, under, tries, out = 0) => {
      ctx.font = type;
      const w = ctx.measureText(text).width + 4, lx = x + Math.max(10, out + 3) * big, high = 24 * big;
      let ly = y - 6 * big;
      const taken = () => placed.some((r) => lx < r.x + r.w && r.x < lx + w && Math.abs(r.y - ly) < high);
      for (let n = 0; n < (tries || 8) && taken(); n++) ly += high;
      if (tries && taken()) return;
      placed.push({ x: lx, y: ly, w });
      // written after all the units (so over them, and left out of the bloom)
      labels.push(() => {
        ctx.font = type; ctx.lineWidth = 1;
        if (ly !== y - 6 * big) { ctx.strokeStyle = col; ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.moveTo(x + Math.max(4, out) * big, y); ctx.lineTo(lx - 1, ly - 4 * big); ctx.stroke(); }
        // on a dark halo, so it reads over the ground's lines and other labels
        ctx.lineJoin = 'round'; ctx.lineWidth = look.halo || 3; ctx.strokeStyle = COLOR.bg; ctx.globalAlpha = 0.85;
        ctx.strokeText(text, lx, ly);
        if (under) ctx.strokeText(under, lx, ly + 12 * big);
        ctx.lineJoin = 'miter';
        ctx.fillStyle = look.day ? mix(col, COLOR['ui-hi'], 0.45) : col; ctx.globalAlpha = 0.95;   // by day, a deep shade of it: ink on a light halo
        ctx.fillText(text, lx, ly);
        if (under) { ctx.fillStyle = COLOR.dim; ctx.fillText(under, lx, ly + 12 * big); }
        ctx.globalAlpha = 1;
      });
    };
    // In a plan, names are given room in turn: what's picked, then those with callsigns, aircraft
    // before ships. One with none left goes without, until you're nearer or pick it
    const names = [], nameIt = (o, chosen, ...at) => { if (!rec.isPlan) tag(...at); else names.push([(chosen ? 0 : 4) + (o.planTok && o.planTok.label ? 0 : 2) + (FLYING.has(o.kind) ? 0 : 1), at]); };
    for (const o of order) {
      if (Opening.hides(o)) continue;
      if (dot(o) || o.kind === 'marker') continue;
      if (WEAPON.has(o.kind) && !state.weapons) continue;
      if (o.destroyedAt !== null && o.destroyedAt <= t && !WEAPON.has(o.kind)) continue;
      const at = spot(o);
      if (!at) continue;
      const s = at.s, flying = FLYING.has(o.kind);
      // Stalks stand on the ground, so they show height above it: on Inverno a parked
      // aircraft is 1,100 m above sea level.
      let ground, baseZ, topZ;
      if (raised) { ground = at.ground; baseZ = ground * E; topZ = (flying ? Math.max(s.alt, ground) : ground) * E; }
      else { ground = flying ? groundAt(o, t, s.alt, s.lon, s.lat) : 0; baseZ = 0; topZ = flying ? Math.max(0, s.alt - ground) * E : 0; }
      const tp = at.p || P(s.lon, s.lat, topZ), gp = baseZ === topZ ? tp : P(s.lon, s.lat, baseZ);
      if (!gp[2] || !tp[2]) continue;
      const g = { x: gp[0], y: gp[1] }, h = o.kind === 'explosion' ? 0 : gp[1] - tp[1];
      const picked = o === state.selected;
      // one of the group (a squadron picked): in the look's squadron colour (the hue furthest
      // from both sides and the picked unit's), glowing and named, as a picked unit is
      const grouped = !picked && groupKeys.size > 0 && groupKeys.has(o.pilot || o);
      const col = picked ? COLOR.sel : grouped ? COLOR.squad : sideColor(o);

      // trail, lifted to its own altitude
      const tl = S && TRAIL[o.kind] && theirs(o, t) ? Math.max(0.01, Math.min(TRAIL[o.kind], t - S.since(o, t))) : TRAIL[o.kind] || 0;   // (no further back than it's been seen)
      const k = sizeOf(o);
      if (tl && look.ribbon && o.kind === 'air' && flying) ribbon(o, t - tl, t, s, col, flying, raised, baseZ, ground, k);
      else if (tl) {
        const pts = ACMI.trail(o, t - tl, t);
        if (pts.length) {   // (one is enough, as the line runs on to where it is now: a round of gunfire is only recorded every half second)
          // fading toward its tail, in a few bands of one stroke each, not a stroke a piece
          ctx.strokeStyle = col; ctx.lineWidth = WEAPON.has(o.kind) ? 1.2 : 1.5;
          const bands = Math.max(2, Math.min(6, pts.length));
          let px = 0, py = 0, band = -1;
          for (let i = 0; i <= pts.length; i++) {
            let qx, qy;
            if (i < pts.length) {
              const a = altAtIndex(o, t - tl, i);
              const qz = !flying ? baseZ : raised ? Math.max(a, gh(pts[i][0], pts[i][1])) * E : Math.max(0, a - ground) * E;
              const q = P(pts[i][0], pts[i][1], qz); qx = q[0]; qy = q[1];
            } else { qx = tp[0]; qy = tp[1]; }
            const b = Math.min(bands - 1, Math.floor(i / pts.length * bands));
            if (b !== band) {
              if (band >= 0) ctx.stroke();
              band = b; ctx.globalAlpha = 0.15 + 0.6 * ((b + 0.5) / bands);
              ctx.beginPath(); ctx.moveTo(i ? px : qx, i ? py : qy);
            }
            ctx.lineTo(qx, qy); px = qx; py = qy;
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // off the screen, stalk, glow and label too (which is written to its right): it's
      // only kept for the locks drawn to it
      if (!picked && (Math.max(gp[0], tp[0]) < -420 || Math.min(gp[0], tp[0]) > W + 60 || Math.max(gp[1], tp[1]) < -120 || Math.min(gp[1], tp[1]) > H + 120)) {
        if (o.kind !== 'explosion' && o.kind !== 'decoy') shown.push({ o, x: tp[0], y: tp[1] });
        continue;
      }

      // altitude stalk and its shadow on the ground
      if (h > 2 && o.kind !== 'shell' && o.kind !== 'decoy') {   // not for every round of gunfire
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(g.x, g.y - h); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(g.x, g.y, 4, 4 * Math.cos(pitch), 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (o.kind === 'explosion') {   // a flash that spreads and fades over three seconds
        if (o.blast) continue;   // (a nuclear one is drawn already)
        const age = t - o.t0;   // where it went off, in the air or on the ground
        ctx.strokeStyle = COLOR.orange; ctx.lineWidth = 2; ctx.globalAlpha = Math.max(0, 1 - age / 3);
        ctx.beginPath(); ctx.arc(tp[0], tp[1], 4 + age * 12, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        continue;
      }
      if (o.kind === 'decoy') {   // a flare: burning white-hot, a warm glow, fading as it burns out
        const left = o.t1 - t, a = Math.max(0.15, Math.min(1, left / 1.5)), fx = tp[0], fy = tp[1];
        ctx.globalAlpha = 0.28 * a; ctx.fillStyle = COLOR.orange;
        ctx.beginPath(); ctx.arc(fx, fy, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = a; ctx.fillStyle = look.ink ? COLOR.orange : '#fffbe8';
        ctx.beginPath(); ctx.arc(fx, fy, 2, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      }
      const x = tp[0], y = tp[1];
      const rot = (s.hdg - bearing) * Math.PI / 180;
      const hull = o.kind === 'sea' ? hullOf(o) : null;
      if (hull && look.ship === 'wake') hull.way = underWay(o, s, t);
      const half = hull ? Math.max(11, hull.l / 2 + 3) : 11 * k;   // (half: of the box round it when it's picked)
      // a ground unit is stamped; anything else (or a picked one) drawn: first a dark edge in the screen's own colour, so the unit stands off whatever
      // lines run behind it; then the unit itself
      const kindly = o.kind === 'ground' ? vehicle(o) : hull;   // (what icon() needs to know of it)
      if (o.kind === 'ground' && !picked && !grouped) groundUnit(x, y, rot, col, kindly);
      else {
        if (look.edge && EDGED.has(o.kind)) {   // only in a look that asks for it (edge: true)
          edge = 3; ctx.fillStyle = ctx.strokeStyle = COLOR.bg; ctx.lineWidth = 1.5 * big + edge; ctx.globalAlpha = 0.8; ctx.lineJoin = 'round';
          if (look.ribbon && o.kind === 'air' && flying) plane3d(s, topZ, P, k); else icon(iconOf(o), x, y, rot, k, kindly);
          edge = 0; ctx.globalAlpha = 1; ctx.lineJoin = 'miter';
        }
        ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.5 * big;
        if (picked || grouped) { ctx.shadowColor = col; ctx.shadowBlur = Math.max(picked ? 8 : 10, look.glow || 0); }
        else if (look.glow && (o.kind === 'air' || o.kind === 'heli' || o.kind === 'sea')) { ctx.shadowColor = col; ctx.shadowBlur = look.glow; }
        if (look.ribbon && o.kind === 'air' && flying) plane3d(s, topZ, P, k);   // banked with its ribbon
        else if (o.kind === 'shell') { ctx.globalAlpha = 0.7; ctx.fillRect(x - 1, y - 1, 2, 2); ctx.globalAlpha = 1; }
        else icon(iconOf(o), x, y, rot, k, kindly);
        ctx.shadowBlur = 0;
      }
      if (UNKNOWN_NAME[o.name]) {   // an unknown contact: a question mark by it (left: the label is on the right)
        const m = k * big;
        ctx.font = '700 ' + Math.round(13 * m) + 'px Rajdhani, sans-serif'; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = COLOR.bg; ctx.strokeText('?', x - 11 * m, y - 6 * m);
        ctx.fillStyle = col; ctx.fillText('?', x - 11 * m, y - 6 * m);
        ctx.textAlign = 'left'; ctx.lineJoin = 'miter'; ctx.lineWidth = 1.5;
      }
      if (picked) {
        ctx.strokeStyle = COLOR['ui-hi']; ctx.lineWidth = 1;
        ctx.strokeRect(x - half * big, y - half * big, 2 * half * big, 2 * half * big);
      } else if (grouped) brackets(x, y, (hull ? half + 2 : 13 * k) * big, col);   // one of the group
      // Labels for aircraft and ships; ground units only close up, where there's room
      // (in a plan, aircraft too: they sit parked in rows at their bases). A missile or bomb
      // only when it's picked, with what kind it is
      const far = !!o.planTok && zoom < 10.5, called = !!ANY_NAME[o.name] && !!o.props.CallSign;   // (one of no set type is its callsign: shown from any distance, its height only close to)
      const labelled = called || (o.planTok ? zoom >= (o.kind === 'ground' ? 11.5 : 10.5) : o.kind === 'air' || o.kind === 'heli' || o.kind === 'sea' ? true : o.kind === 'ground' ? zoom >= 11.5 : false);
      if (state.labels && (labelled || picked || grouped)) {
        const kind = armKind(o), high = fmtAlt(s.alt);
        // (a ground unit with no room close by goes without, until you zoom in or pick it: a
        // parked convoy is a heap of names otherwise)
        const note = look.play && flying ? Carcosa.aside(rec, o, t, SPEEDS[state.speedIdx]) : '';
        nameIt(o, picked || grouped, x, y, col, label(o), !flying || called && far && !picked && !grouped ? '' : (kind ? kind + ' · ' + high : high) + (note && '  ' + note), picked || grouped ? 0 : o.kind === 'ground' ? 2 : rec.isPlan ? 4 : 0, hull ? (Math.abs(Math.sin(rot)) * hull.l + Math.abs(Math.cos(rot)) * hull.w) / 2 : 0);
      }
      // (a ship: how far from its middle its bow is, and how far out marks go to clear it)
      shown.push(hull ? { o, x, y, bow: [Math.sin(rot) * hull.l / 2 * big, -Math.cos(rot) * hull.l / 2 * big], half } : { o, x, y });
    }

    if (lostTouch.length) ghosts(env, lostTouch, tag);
    if (look.play) Carcosa.strings(env, rec, shown.filter((s) => s.o.kind === 'air' || s.o.kind === 'heli').map((s) => ({ x: s.x, y: s.y, k: sizeOf(s.o), person: !!s.o.pilot && isPlayer(s.o) })));

    // Radar locks: a dashed line from whoever holds the lock to what it's locked on to.
    // Missiles get a fainter one to their target.
    if (state.locks) {
      const where = new Map(shown.map((s) => [s.o.id, s]));
      for (const s of shown) {
        const o = s.o;
        if (S && unseen(o, t)) continue;
        const isWeapon = o.kind === 'missile' || o.kind === 'bomb';
        if (!isWeapon && o.kind !== 'air' && o.kind !== 'heli' && o.kind !== 'ground' && o.kind !== 'sea') continue;
        const mode = ACMI.valueAt(o, 'LockedTargetMode', t);
        if (!isWeapon && mode !== null && !(+mode > 0)) continue;
        const tgt = where.get(ACMI.valueAt(o, 'LockedTarget', t));
        if (!tgt || tgt.o === o) continue;
        ctx.globalAlpha = isWeapon ? (tgt.o === state.selected ? 0.7 : 0.25) : (o === state.selected || tgt.o === state.selected ? 0.8 : 0.35);
        dashes(s.x, s.y, tgt.x, tgt.y, sideColor(o));
      }
      ctx.globalAlpha = 1;
      const me = state.selected && where.get(state.selected.id);
      if (me && LOCKERS.has(me.o.kind)) lockMarks(me, where, live, t);
    }
    for (const [, at] of names.sort((a, b) => a[0] - b[0])) tag(...at);
    Opening.arrive(ctx);
    Blasts.flashes(env, blasts);
    timed('bloom', bloom);   // the units, trails and locks glow; the writing doesn't
    for (const f of labels) f();
    Blasts.labels(env, blasts);
    hitMarks(rec, t, env);   // over the locks and the names
    if (look.play && drawn >= 1) Carcosa.words(env, rec, SPEEDS[state.speedIdx]);
    if (drawn >= 1) timed('tools', () => Tools.draw(env, false));
    else if (drawn > 0) {   // (on a canvas of their own, to fade)
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = cv.width; c.height = cv.height; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      Tools.draw(Object.assign({}, env, { ctx: g }), false);
      ctx.globalAlpha = drawn; ctx.drawImage(c, 0, 0, innerWidth, innerHeight); ctx.globalAlpha = 1;
    }
    Plan.draw(env);   // (a picked unit's way into this step, in a plan)
  }

  // The enemy's units your side has lost sight of, where they were last known: an outline of
  // where one was, fading over the first two minutes but never gone, and how long ago
  function ghosts(env, list, tag) {
    const { P, t } = env, W = innerWidth, H = innerHeight, bearing = map.getBearing(), named = map.getZoom() - Math.log2(big) >= 11.5;
    for (const [o, at] of list) {
      const s = ACMI.stateAt(o, Math.min(at, o.t1)); if (!s) continue;
      const q = P(s.lon, s.lat, env.unitZ(o, s)), x = q[0], y = q[1];
      if (!q[2] || x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
      const picked = o === state.selected, col = picked ? COLOR.sel : sideColor(o), a = picked ? 0.9 : Math.max(0.3, 0.65 - (t - at) / 340);
      const hull = o.kind === 'sea' ? hullOf(o) : null, r = (hull ? Math.max(11, hull.l / 2 + 3) : 11 * sizeOf(o)) * big;
      ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 1.2 * big;
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = a * 0.55; ctx.lineWidth = 1.5 * big;
      const rot = (s.hdg - bearing) * Math.PI / 180;
      if (o.kind === 'ground') groundUnit(x, y, rot, col, vehicle(o)); else icon(iconOf(o), x, y, rot, sizeOf(o), hull);
      ctx.restore();
      if (state.labels && (picked || named || o.kind !== 'ground')) tag(x, y, col, label(o), 'SEEN ' + fmtT(t - at) + ' AGO', picked ? 0 : 2, r / big);
      shown.push({ o, x, y });
    }
  }

  // The ground's height under something flying: its altitude less its height above
  // ground (AGL), when the recording has it; else the map's own heights. Without either,
  // weapons and parachutists take the ground under whoever launched them, or ejected.
  function groundAt(o, t, alt, lon, lat) {
    const agl = ACMI.valueAt(o, 'AGL', t);
    if (agl !== null && agl !== '') return alt - +agl;
    if (relief && lon !== undefined) return Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat));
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
  // A trail as a ribbon across the wings: flat when the wings are level, on edge in a
  // hard bank, a twist through a roll, and darker where its underside faces you
  function ribbon(o, from, t, now, col, flying, raised, baseZ, ground, k = 1) {
    const pts = ACMI.track(o, from, t);
    const P = Wire.projector(map), E = heightE(), D = Wire.DEG;
    // It comes out of the arrow's tail, not its middle: the last stretch, as long as the
    // arrow reaches behind its centre on screen, is left off
    const zNow = !flying ? baseZ : raised ? Math.max(now.alt, Math.max(0, Wire.heightAt(relief, terrainMap, now.lon, now.lat))) * E : Math.max(0, now.alt - ground) * E;
    const c0 = P(now.lon, now.lat, zNow), ce = P(now.lon + 50 / D, now.lat, zNow), cn = P(now.lon, now.lat + 50 / D, zNow);
    const back = tailPx() * k * 50 / Math.max(1e-6, Math.hypot(ce[0] - c0[0], ce[1] - c0[1]), Math.hypot(cn[0] - c0[0], cn[1] - c0[1]));   // metres
    const far = (p) => Math.hypot((p.lon - now.lon) * D, (p.lat - now.lat) * D, (p.alt - now.alt) * E) >= back;
    while (pts.length && !far(pts[pts.length - 1])) pts.pop();
    const { nose } = attitude(now, E);
    pts.push({ lon: now.lon - nose[0] * back / D, lat: now.lat - nose[1] * back / D, z: zNow - nose[2] * back, hdg: now.hdg, roll: now.roll, pitch: now.pitch });
    if (pts.length < 2) return;
    // As wide as the look's arrow, wingtip to wingtip, wherever it is on screen
    const span = look.ribbon * k;
    const gh = (lon, lat) => Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat));
    const L = [], R = [];
    for (const p of pts) {
      const z = p.z !== undefined ? p.z : !flying ? baseZ : raised ? Math.max(p.alt, gh(p.lon, p.lat)) * E : Math.max(0, p.alt - ground) * E;
      const { wing } = attitude(p, E);
      const v = Wire.down(p.lat), o0 = P.at(Wire.across(p.lon), v, z), oe = P.at(Wire.across(p.lon + 50 / D), v, z), on = P(p.lon, p.lat + 50 / D, z);
      const pxm = Math.max(Math.hypot(oe[0] - o0[0], oe[1] - o0[1]), Math.hypot(on[0] - o0[0], on[1] - o0[1])) / 50;
      const hw = span / Math.max(1e-6, pxm);   // metres
      const ex = wing[0] * hw, ny = wing[1] * hw, up = wing[2] * hw;   // right wing tip
      R.push(P(p.lon + ex / D, p.lat + ny / D, z + up));
      L.push(P(p.lon - ex / D, p.lat - ny / D, z - up));
    }
    // Banded by age, so it fades along its length in a handful of fills, not one per piece
    const BANDS = 8, top = [], under = [];
    for (let q = 0; q < BANDS; q++) { top.push(new Path2D()); under.push(new Path2D()); }
    const n = pts.length;
    for (let i = 0; i + 1 < n; i++) {
      const A = R[i], B = R[i + 1], C = L[i + 1], Dd = L[i];
      if (!A[2] || !B[2] || !C[2] || !Dd[2]) continue;
      const area = (A[0] * B[1] - B[0] * A[1]) + (B[0] * C[1] - C[0] * B[1]) + (C[0] * Dd[1] - Dd[0] * C[1]) + (Dd[0] * A[1] - A[0] * Dd[1]);
      const band = Math.min(BANDS - 1, Math.floor(i / (n - 1) * BANDS));
      const path = area <= 0 ? top[band] : under[band];
      path.moveTo(A[0], A[1]); path.lineTo(B[0], B[1]); path.lineTo(C[0], C[1]); path.lineTo(Dd[0], Dd[1]); path.closePath();
    }
    ctx.fillStyle = col;
    for (let q = 0; q < BANDS; q++) {
      const fade = 0.06 + 0.5 * ((q + 1) / BANDS);
      ctx.globalAlpha = fade; ctx.fill(top[q]);
      ctx.globalAlpha = fade * 0.4; ctx.fill(under[q]);
    }
    // and on into the notch at the arrow's back (a chevron's V), so the trail fills it
    const sh = SHAPES[look.air] || SHAPES.chevron, notch = sh.fill && sh.fill.find(([x, y]) => x === 0 && y > 0);
    if (notch && R[n - 1][2] && L[n - 1][2]) {
      // the V's point is on the centre line, so the bank doesn't move it
      const fwd = (tailPx() - notch[1]) * back / tailPx();   // (k cancels: both scale)   // metres from the back line forward to it
      const v = P(pts[n - 1].lon + nose[0] * fwd / D, pts[n - 1].lat + nose[1] * fwd / D, pts[n - 1].z + nose[2] * fwd);
      if (v[2]) {
        const A = R[n - 1], B = L[n - 1];
        const area = (A[0] - v[0]) * (B[1] - v[1]) - (B[0] - v[0]) * (A[1] - v[1]);
        ctx.globalAlpha = 0.56 * (area <= 0 ? 1 : 0.4);
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(v[0], v[1]); ctx.lineTo(B[0], B[1]); ctx.closePath(); ctx.fill();
      }
    }
    // its wingtip edges, faintly, so it reads as a surface
    ctx.strokeStyle = col; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.35;
    for (const side of [L, R]) {
      ctx.beginPath();
      let first = true;
      for (let i = Math.floor(n / 3); i < n; i++) { const p = side[i]; if (!p[2]) { first = true; continue; } if (first) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); first = false; }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // The look's aircraft shape (in px, nose up at -y, right wing +x), as drawn flat
  // fill: an outline, or lines; dot: a dot inside, its radius; face: a pale shape on it;
  // parts: what to draw in place of the filled outline (see drawParts)
  // Its helicopter's a list of parts
  const PENS = {
    disc: (x, y, r, n = 14) => Array.from({ length: n }, (_, i) => [x + r * Math.sin(i / n * Math.PI * 2), y - r * Math.cos(i / n * Math.PI * 2)]),
    box: (x, y, w, h) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]],
    flip: (pts) => pts.map(([x, y]) => [-x, y]),   // its other side
    // gone over by hand: a little off, another way for each k
    wobble: (pts, k) => pts.map(([x, y], i) => [x + 0.5 * Math.sin(i * 2.4 + k), y + 0.6 * Math.cos(i * 3.1 + k)]),
  };
  const SHAPES = Looks.drawings('air', PENS), HELIS = Looks.drawings('heli', PENS);
  // How far the look's arrow reaches behind its centre, in px: where its ribbon starts
  function tailPx() {
    const sh = SHAPES[look.air] || SHAPES.chevron;
    return Math.max(...(sh.fill || sh.lines.flat()).map((v) => v[1]));
  }
  // Which way a plane's nose and its right wing point, as [east, north, up] a unit long,
  // from its heading, pitch and roll. Heights are drawn E times as tall, so a climb looks
  // steeper by as much: the nose is raised the same, to stay along its trail
  function attitude(s, E) {
    const h = s.hdg * Math.PI / 180, r = (s.roll || 0) * Math.PI / 180, p = (s.pitch || 0) * Math.PI / 180;
    const a = Math.atan2(Math.sin(p) * E, Math.cos(p)), sh = Math.sin(h), ch = Math.cos(h), sa = Math.sin(a), ca = Math.cos(a), sr = Math.sin(r), cr = Math.cos(r);
    return { nose: [sh * ca, ch * ca, sa], wing: [ch * cr + sh * sa * sr, -sh * cr + ch * sa * sr, -ca * sr] };
  }
  // The arrow laid in 3D like the ribbon behind it: its nose along the recorded heading
  // and pitch, its wings across at the roll, the same size on screen as the flat one, then
  // projected. So a climb lifts the nose, and a bank tips one wing up and the other down,
  // the way the trail twists.
  function plane3d(s, z, P, k = 1) {
    const D = Wire.DEG, o0 = P(s.lon, s.lat, z);
    if (!o0[2]) return;
    const oe = P(s.lon + 50 / D, s.lat, z), on = P(s.lon, s.lat + 50 / D, z);
    const mpp = 50 / Math.max(1e-6, Math.hypot(oe[0] - o0[0], oe[1] - o0[1]), Math.hypot(on[0] - o0[0], on[1] - o0[1]));
    const { nose, wing } = attitude(s, heightE());
    aircraft(([px, py]) => {
      const f = -py * mpp, w = px * mpp;
      return P(s.lon + (nose[0] * f + wing[0] * w) / D, s.lat + (nose[1] * f + wing[1] * w) / D, z + nose[2] * f + wing[2] * w);
    }, k);
  }
  // seen edge on (diving straight away from you, say), there's next to nothing to fill
  function thin(pts, area) {
    let a = 0;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; });
    return Math.abs(a) / 2 < area;
  }
  // Parts, through at(): each a fill (an outline) or a line (width px wide; closed: back to
  // its start), in the unit's own colour, a hot one or the screen's (pale), at an alpha.
  // Only the first glows. In the dark edge's pass, just what's solid, wider.
  function drawParts(parts, at, k) {
    const own = ctx.fillStyle, a = ctx.globalAlpha, blur = ctx.shadowBlur, lw = ctx.lineWidth, cap = ctx.lineCap, join = ctx.lineJoin, hot = mix(own, COLOR['ui-hi'], 0.55);
    let glow = blur;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const p of parts) {
      if (edge && (p.pale || p.alpha)) continue;
      ctx.shadowBlur = p.pale ? 0 : glow;
      ctx.beginPath();
      (p.fill || p.line).forEach((v, i) => { const q = at([v[0] * k, v[1] * k]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      if (p.fill || p.closed) ctx.closePath();
      if (!edge) { ctx.fillStyle = ctx.strokeStyle = p.pale ? COLOR.bg : p.hot ? hot : own; ctx.globalAlpha = a * (p.alpha || 1); }
      if (p.fill) { ctx.fill(); if (edge) { ctx.lineWidth = edge; ctx.stroke(); } }
      else { ctx.lineWidth = p.width * big + edge; ctx.stroke(); }
      if (!p.pale) glow = 0;
    }
    ctx.fillStyle = ctx.strokeStyle = own; ctx.globalAlpha = a; ctx.shadowBlur = blur; ctx.lineWidth = lw; ctx.lineCap = cap; ctx.lineJoin = join;
  }
  // The look's aircraft through at(), which takes its px (nose up) to the screen; k
  // times the size. A heavy (k at BIG) gets its mark: a filled shape a second outline
  // around it (the vee too), and a line arrow a second head behind the first, like a rank
  // chevron.
  function aircraft(at, k) {
    const shape = SHAPES[look.air] || SHAPES.chevron, heavy = k >= BIG;
    k *= big;
    const trace = (pts, m, dy = 0) => pts.forEach((v, i) => { const p = at([v[0] * m, v[1] * m + dy]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
    if (shape.fill) {
      if (shape.parts) drawParts(shape.parts, at, k);   // (its lines show even edge on)
      else { ctx.beginPath(); trace(shape.fill, k); ctx.closePath(); ctx.fill(); }
      if (!shape.parts && edge) { ctx.lineWidth = edge; ctx.stroke(); }   // the dark edge: round the shape
      else if (!shape.parts && thin(shape.fill.map(([x, y]) => at([x * k, y * k])), 14 * k * k)) { const lw = ctx.lineWidth; ctx.lineWidth = 1.5 * big; ctx.stroke(); ctx.lineWidth = lw; }
      if (shape.face && !edge) { const f = ctx.fillStyle; ctx.fillStyle = COLOR.bg; ctx.beginPath(); trace(shape.face, k); ctx.closePath(); ctx.fill(); ctx.fillStyle = f; }
      if (heavy) {
        const lw = ctx.lineWidth, a = ctx.globalAlpha;
        ctx.lineWidth = 1.2 * big + edge; ctx.globalAlpha = a * 0.6;
        ctx.beginPath(); trace(shape.fill, k * 1.45); ctx.closePath(); ctx.stroke();
        ctx.lineWidth = lw; ctx.globalAlpha = a;
      }
    } else if (shape.dot) {
      const lw = ctx.lineWidth, a = ctx.globalAlpha, cap = ctx.lineCap, join = ctx.lineJoin, vee = shape.lines[0];
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = 2.2 * big + edge; ctx.beginPath(); trace(vee, k); ctx.stroke();
      if (heavy) { ctx.lineWidth = 1.2 * big + edge; ctx.globalAlpha = a * 0.6; ctx.beginPath(); trace(vee, k * 1.45); ctx.stroke(); }
      ctx.lineWidth = lw; ctx.globalAlpha = a; ctx.lineCap = cap; ctx.lineJoin = join;
      // The dot faces the screen, as one lying on the tilted map would squash to nothing. So
      // it's placed there: in from the line between the wingtips, until its edge touches it
      const [l, n, r] = vee.map(([x, y]) => at([x * k, y * k])), mx = (l[0] + r[0]) / 2, my = (l[1] + r[1]) / 2;
      const long = Math.hypot(n[0] - mx, n[1] - my) || 1, ux = (n[0] - mx) / long, uy = (n[1] - my) / long, wide = Math.hypot(r[0] - l[0], r[1] - l[1]) || 1;
      const off = Math.abs(ux * (r[1] - l[1]) - uy * (r[0] - l[0])) / wide, rad = shape.dot * k, d = Math.min(rad / Math.max(0.2, off), long * 0.6);
      const f = ctx.fillStyle;
      if (!edge) ctx.fillStyle = mix(f, COLOR['ui-hi'], 0.55);   // hotter than the wings
      ctx.beginPath(); ctx.arc(mx + ux * d, my + uy * d, rad + edge / 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = f;
    } else {
      ctx.lineWidth = 2 * big + edge;
      ctx.beginPath();
      for (const line of shape.lines) trace(line, k);
      if (heavy) trace(shape.lines[1], k, 5 * k);   // the head again, behind
      ctx.stroke();
    }
  }

  function altAtIndex(o, from, i) {
    let lo = 0, hi = o.st.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (o.st[m] < from) lo = m + 1; else hi = m; }
    return o.salt[Math.min(lo + i, o.st.length - 1)];
  }

  // a group member's mark: the four corners of a square, in the selected colour
  function brackets(x, y, r, colour, width = 1.6) {
    const c = r * 0.45;
    ctx.strokeStyle = colour || COLOR.sel; ctx.lineWidth = width; ctx.globalAlpha = 0.95;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = x + sx * r, py = y + sy * r;
      ctx.moveTo(px, py - sy * c); ctx.lineTo(px, py); ctx.lineTo(px - sx * c, py);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  function cross(x, y, r) {
    ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
  }

  // A dashed line a pixel wide, 4 on and 5 off, laid down from a strip of dashes and only
  // where it's on the screen: a dozen long ones drawn as dashes took longer than all the
  // units together
  const DASHES = 576, strips = new Map();   // (a whole number of dashes)
  // The picked unit's locks, marked on the targets as a jet's own display would, not with a
  // line to each (some hold ten): the main one in heavier brackets, the rest in light ones,
  // and filled in while a missile of its own is on the way there. And whoever has a lock on
  // it: a diamond round them, in their colour, with a line to it.
  const LOCKERS = new Set(['air', 'heli', 'ground', 'sea']);
  function lockMarks(me, where, live, t) {
    const coming = new Set();
    for (const w of live) if ((w.kind === 'missile' || w.kind === 'bomb') && w.shooter === me.o && t >= w.t0 && t < w.t1) coming.add(ACMI.valueAt(w, 'LockedTarget', t));
    ACMI.locksAt(me.o, t).forEach((id, n) => {
      const s = where.get(id);
      if (!s || s === me) return;
      const r = Math.max(n ? 11 : 14, (s.half || 0) + (n ? 0 : 3)) * big;
      if (coming.has(id)) { ctx.globalAlpha = 0.28; ctx.fillStyle = COLOR.sel; ctx.fillRect(s.x - r, s.y - r, r * 2, r * 2); }
      brackets(s.x, s.y, r, COLOR.sel, n ? 1.2 : 2.4);
    });
    for (const o of lockedBy(me.o, t)) {
      const s = where.get(o.id);
      if (!s) continue;
      const r = Math.max(15, (s.half || 0) + 4) * big, col = sideColor(o);
      ctx.strokeStyle = col; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x + r, s.y); ctx.lineTo(s.x, s.y + r); ctx.lineTo(s.x - r, s.y); ctx.closePath(); ctx.stroke();
      if (ACMI.locksAt(o, t)[0] !== me.o.id) { ctx.globalAlpha = 0.5; dashes(s.x, s.y, me.x, me.y, col); ctx.globalAlpha = 1; }   // (a main lock has its line already)
    }
  }
  // The enemies with a lock on something at time t, whether it's their main one or not
  function lockedBy(o, t) {
    const rec = state.rec, l = rec.lockers || (rec.lockers = rec.objects.filter((x) => x.locks && LOCKERS.has(x.kind)));
    return l.filter((x) => x.side !== o.side && t >= x.t0 && t <= x.t1 && (x.destroyedAt === null || x.destroyedAt > t) && ACMI.locksAt(x, t).includes(o.id) && !unseen(x, t));
  }
  // The hits kills are put down to, as they land: marked in the colour of whoever hit it,
  // the look's own way (its hit: see looks/), broken or hollow where it's only likely.
  // Clear of where a lock's brackets and diamond go, on an edge of the screen's colour.
  // Three seconds, or longer at speed, to be seen.
  // Each adds its lines to p, about a middle of 0, 0: go is how far it's come in (0 to 1,
  // over the first half second) and f how far through it is; seed is the hit's own number.
  // What it returns is drawn too: a line's width, a solid shape, how strong it all is, and
  // a word: its size, where it goes (at, from: its left, centre or right) and on: written
  // on the solid shape. It's told how the ground lies too: lie, how much of its depth shows
  // (1 from straight above), and many: whether a nuclear blast took it.
  // Those are drawn at under half the size, with no word: there may be a hundred at once.
  // (Only a few go round the aircraft: the rest point at it, stand over it or call it out.)
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]], SIDEWAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  // Those a nuclear blast took: often dozens at once, so marked smaller
  function nuked(rec) {
    if (!rec.nuked) { const by = new Set((rec.blasts || []).map((b) => b.weapon)); rec.nuked = new Set(rec.kills.filter((k) => k.weapon && by.has(k.weapon)).map((k) => k.victim)); }
    return rec.nuked;
  }
  const HITS = Looks.drawings('hit', { CORNERS, SIDEWAYS });
  function hitMarks(rec, t, env) {
    const speed = Math.max(1, SPEEDS[state.speedIdx]), long = 3 * speed, how = HITS[look.hit] || HITS.ticks, lie = Math.cos(map.getPitch() * Math.PI / 180);
    let at = null;
    for (const k of rec.kills) {
      if (k.hitAt === null || k.hitAt === undefined || t < k.hitAt || t > k.hitAt + long || !sawKill(k)) continue;
      if (!at) at = new Map(shown.map((s) => [s.o, s]));
      // (one shot down is marked where it was when it went: most don't outlast the mark)
      const s = at.get(k.victim) || lostAt(k.victim, t, env), f = (t - k.hitAt) / long, u = Math.min(1, (t - k.hitAt) / (0.4 * speed)), go = 1 - (1 - u) ** 3;
      if (!s) continue;
      if (s.wreck && Math.hypot(s.wreck[0] - s.x, s.wreck[1] - s.y) > 12) {   // up in the air: a cross there, and a line down to its wreck
        ctx.save(); ctx.strokeStyle = sideColor(k.victim); ctx.lineWidth = 1.5; ctx.globalAlpha = 0.9 * (1 - f ** 4);
        cross(s.x, s.y, 5);
        if (s.wreck[2]) { ctx.globalAlpha *= 0.5; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); const to = Tools.pen(ctx); to.move(s.x, s.y + 8); to.line(s.wreck[0], s.wreck[1]); ctx.stroke(); }
        ctx.restore();
      }
      const many = nuked(rec).has(k.victim), p = new Path2D(), as = how(p, go, f, (k.hitAt - rec.start) % 1000, k.likely, { lie, many }) || {}, size = many ? 0.45 : 1, width = (as.width || 3.4) * (many ? 1.4 : 1), col = k.shooter ? sideColor(k.shooter) : COLOR['ui-hi'];
      ctx.save();
      ctx.translate(s.x, s.y); ctx.scale(big * size, big * size);
      const strong = (1 - f ** 4) * (as.strong || 1);
      ctx.globalAlpha = strong; ctx.lineJoin = 'round';
      if (as.glow) { ctx.globalAlpha = strong * (k.likely ? 0.14 : 0.32); ctx.fillStyle = col; ctx.fill(as.glow); ctx.globalAlpha = strong; }
      if (k.likely && !as.solid) ctx.setLineDash([6, 3.5]);
      ctx.strokeStyle = COLOR.bg; ctx.lineWidth = width + 3; ctx.stroke(p);
      if (as.solid) { ctx.fillStyle = k.likely ? COLOR.bg : col; ctx.fill(as.solid); }   // (hollow if likely)
      ctx.strokeStyle = col; ctx.lineWidth = width; ctx.stroke(p);
      const word = !many && (as.word || as.solid) ? (as.word || '') + (k.likely ? '?' : '') : '';
      if (word) {
        const [x, y] = as.at || [-42, -20];   // (on the left if it doesn't say: names go on the right)
        ctx.setLineDash([]); ctx.font = look.label.replace(/^\d+ [\d.]+px/, '700 ' + (as.size || 15) + 'px'); ctx.textAlign = as.from || 'right'; ctx.textBaseline = 'middle';
        if (!as.on) { ctx.strokeStyle = COLOR.bg; ctx.lineWidth = 4; ctx.strokeText(word, x, y); }
        ctx.fillStyle = as.on && !k.likely ? COLOR.bg : col; ctx.fillText(word, x, y);
      }
      ctx.restore();
    }
  }
  // Where on the screen something was when it was destroyed, once it has been, and where
  // its wreck is under that
  function lostAt(o, t, env) {
    if (o.destroyedAt === null || o.destroyedAt > t) return null;
    const s = ACMI.stateAt(o, Math.min(o.destroyedAt, o.t1)) || lastState(o), q = s && env.P(s.lon, s.lat, env.unitZ(o, s));
    if (!q || !q[2]) return null;
    const g = env.P(s.lon, s.lat, env.raised ? env.gh(s.lon, s.lat) * env.E : 0);
    return { x: q[0], y: q[1], wreck: g };
  }
  function dashes(x0, y0, x1, y1, col) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    let f0 = 0, f1 = 1;
    for (const [d, a, max] of [[dx, x0, innerWidth], [dy, y0, innerHeight]]) {   // the share of it on the screen
      if (!d) { if (a < 0 || a > max) return; continue; }
      const p = -a / d, q = (max - a) / d;
      f0 = Math.max(f0, Math.min(p, q)); f1 = Math.min(f1, Math.max(p, q));
    }
    if (len < 1 || f0 >= f1) return;
    const key = col + dpr;
    let im = strips.get(key);
    if (!im) {
      if (strips.size > 40) strips.clear();
      strips.set(key, im = document.createElement('canvas')); im.width = Math.ceil(DASHES * dpr); im.height = Math.ceil(3 * dpr);
      const g = im.getContext('2d'); g.scale(im.width / DASHES, im.height / 3); g.fillStyle = col;
      for (let x = 0; x < DASHES; x += 9) g.fillRect(x, 1, 4, 1);
    }
    const c = dx / len * dpr, s = dy / len * dpr, end = f1 * len;
    ctx.setTransform(c, s, -s, c, x0 * dpr, y0 * dpr);
    for (let at = Math.floor(f0 * len / DASHES) * DASHES; at < end; at += DASHES) { const w = Math.min(DASHES, end - at); ctx.drawImage(im, 0, 0, w / DASHES * im.width, im.height, at, -1.5, w, 3); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // What kind of vehicle it is (ground.js): by both its names, once the game's are read
  function vehicle(o) {
    if (o._vehicle) return o._vehicle;
    const k = UNKNOWN_NAME[o.name] ? 'plain' : Ground.kindOf(o.name, shownName(o));
    if (Game.ready()) o._vehicle = k;
    return k;
  }
  // A vehicle as icon() draws it, for the hundreds there can be: drawn once for each kind
  // and colour (twice the size, so it's clean at any turn), then stamped, which the browser
  // does many times faster than drawing each. One a look keeps upright (BDF's symbols) has
  // its heading drawn on it, so there's a stamp for each of 24 of them
  const stamps = new Map(), STAMP = 32;   // its square of the page, the unit in the middle
  let stampsOn = -1, stampsOf = '';
  function stamp(col, kind, turn) {
    if (stampsOn !== frames) {   // (what they all share, looked at once a frame)
      const of = [look.ship, COLOR.bg, COLOR['ui-hi'], big, dpr, !!look.edge].join('|');
      stampsOn = frames;
      if (of !== stampsOf) { stamps.clear(); stampsOf = of; }
    }
    const key = col + '|' + kind + '|' + turn;
    let c = stamps.get(key);
    if (c) return c;
    if (stamps.size > 400) stamps.clear();
    const g = (c = document.createElement('canvas')).getContext('2d');
    c.width = c.height = Math.ceil(STAMP * big * dpr * 2);
    g.scale(c.width / STAMP, c.height / STAMP); g.translate(STAMP / 2, STAMP / 2);
    if (look.edge) { g.fillStyle = g.strokeStyle = COLOR.bg; g.globalAlpha = 0.8; Ground.draw(g, look.ship, kind, { edge: 3 / big, turn }); g.globalAlpha = 1; }
    g.fillStyle = g.strokeStyle = col;
    Ground.draw(g, look.ship, kind, { hot: mix(g.fillStyle, COLOR['ui-hi'], 0.55), pale: COLOR.bg, turn });
    stamps.set(key, c);
    return c;
  }
  function groundUnit(x, y, rot, col, kind) {
    const up = Ground.upright(look.ship), at = Math.round(rot / (Math.PI / 12)), im = stamp(col, kind, up ? ((at % 24) + 24) % 24 * Math.PI / 12 : 0);
    const c = (up ? 1 : Math.cos(rot)) * dpr, s = (up ? 0 : Math.sin(rot)) * dpr, h = STAMP * big / 2;
    ctx.setTransform(c, s, -s, c, x * dpr, y * dpr);
    ctx.drawImage(im, -h, -h, h * 2, h * 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // The units drawn with a dark edge first (edge: how much wider than the unit's own
  // lines, while that pass is drawn; 0 the rest of the time)
  const EDGED = new Set(['air', 'heli', 'sea', 'ground', 'para']);
  let edge = 0;
  function icon(kind, x, y, rot, k = 1, hull = null) {
    ctx.save(); ctx.translate(x, y);
    if (big !== 1 && kind !== 'air' && kind !== 'heli') { ctx.scale(big, big); ctx.lineWidth /= big; }
    switch (kind) {
      case 'air':   // pointing where it flies, in the look's own shape
        ctx.rotate(rot);
        aircraft((v) => v, k);
        break;
      case 'heli':
        ctx.rotate(rot);
        drawParts(HELIS[look.heli] || HELIS.rotor, (v) => v, k * big); break;
      case 'missile': case 'bomb':
        ctx.fillStyle = COLOR['ui-hi']; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill(); break;
      case 'shell': case 'decoy':
        ctx.globalAlpha = 0.7; ctx.fillRect(-1, -1, 2, 2); break;
      case 'ground':   // (hull: which kind of vehicle)
        if (!Ground.upright(look.ship)) ctx.rotate(rot);
        Ground.draw(ctx, look.ship, hull || 'plain', { edge, hot: mix(ctx.fillStyle, COLOR['ui-hi'], 0.55), pale: COLOR.bg, turn: rot }); break;
      case 'sea':
        ctx.rotate(rot); Ships.draw(ctx, look.ship, hull || Ships.size(null), { edge, hot: mix(ctx.fillStyle, COLOR['ui-hi'], 0.55), pale: COLOR.bg, way: hull ? hull.way : 0 }); break;
      case 'building':
        ctx.globalAlpha = 0.3; ctx.fillRect(-1.5, -1.5, 3, 3); break;
      case 'plan-building':   // a plan's building: a house's outline, square to the screen, shaded inside like a vehicle
        ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(-6, -2); ctx.lineTo(0, -8); ctx.lineTo(6, -2); ctx.lineTo(6, 6); ctx.closePath();
        if (!edge) { const f = ctx.fillStyle; ctx.fillStyle = COLOR.bg; ctx.globalAlpha = 0.6; ctx.fill(); ctx.fillStyle = f; ctx.globalAlpha = 0.3; ctx.fill(); ctx.globalAlpha = 1; }
        ctx.stroke(); break;
      case 'plan-nuke':   // ground zero: a trefoil
        for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 3; ctx.beginPath(); ctx.arc(0, 0, 9, a - 0.52, a + 0.52); ctx.arc(0, 0, 3.4, a + 0.52, a - 0.52, true); ctx.closePath(); ctx.fill(); if (edge) ctx.stroke(); }
        ctx.beginPath(); ctx.arc(0, 0, 1.9, 0, Math.PI * 2); ctx.fill(); if (edge) ctx.stroke(); break;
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
    if (p.CallSign) return ANY_NAME[o.name] ? p.CallSign : n + ' · ' + p.CallSign;
    return n;
  }

  // ---------- MY SIDE'S VIEW (sight.js) ----------
  // Only what your side could have seen: the enemy's units while they're seen, then where they
  // last were. Everything that would give one away asks here: the map, the lists, the kills
  state.sight = store.get('sight', false);
  // A game still being played opens with it on, whatever it's set to for replays: turned off, it's
  // off for that game (rec.sight), and the next one starts with it on again
  const sightOn = (r = state.rec) => (r && r.sight !== undefined ? r.sight : state.sight);
  let sightNow = null, sightDone = 0;   // for the recording that's open; how much of it is worked out, 0 to 1
  function sightFor(rec) {
    const g = relief && terrainMap ? relief : null;
    if (!sightNow || sightNow.rec !== rec || sightNow.side !== rec.friendly || sightNow.ground !== g) {
      sightNow = Sight.make(rec, rec.friendly, g && { heights: g.heights, w: g.w, h: g.h, size: terrainMap.size });
      sightNow.ground = g; sightDone = 0;
    }
    return sightNow;
  }
  const sighted = () => { const r = state.rec; return r && sightOn(r) && r.friendly && !r.isPlan && !window.EMBED ? sightFor(r) : null; };
  const theirs = (o, t) => { const f = state.rec.friendly, s = ACMI.sideAt(o, t); return s !== f && s !== 'neutral'; };
  // null: shown where it is; else { at: when it was last known, or null: not known of }
  function unseen(o, t) {
    const S = sighted();
    if (!S || !theirs(o, t)) return null;
    if (o.kind === 'para') return o.ejectedFrom ? S.of(o.ejectedFrom, Math.min(t, o.t0)) : { at: null };
    if (o.kind === 'shell' || o.kind === 'decoy' || o.kind === 'explosion') {   // with whatever it came from
      if (o.blast) return null;
      if (o._from === undefined) {
        o._from = o.shooter || null;
        if (!o._from && o.st.length) { let bd = 300; for (const x of state.rec.liveAt(o.t0)) { const q = (x.kind === 'air' || x.kind === 'heli' || x.kind === 'sea' || x.kind === 'ground') && x.side === o.side && ACMI.stateAt(x, o.t0), d = q ? ACMI.metres(q.lon, q.lat, o.slon[0], o.slat[0]) : bd; if (d < bd) { bd = d; o._from = x; } } }
      }
      const q = o._from && S.of(o._from, Math.min(t, o.t0));
      return o._from && !q ? null : { at: null };
    }
    const q = S.of(o, t);
    return q && q.at !== null && WEAPON.has(o.kind) ? { at: null } : q;   // (a weapon that's lost isn't kept)
  }
  // where it is as far as your side knows: null if it isn't there, or they never knew
  function knownAt(o, t) { const q = unseen(o, t); return !q ? ACMI.stateAt(o, t) : q.at === null || (o.destroyedAt !== null && o.destroyedAt <= t) ? null : ACMI.stateAt(o, Math.min(q.at, o.t1)); }
  // What one unit finds, and what finds it, nearest first and as far as your side would know:
  // looked at again five times a second
  let found = { o: null, t: NaN, at: 0, got: null };
  function finds(o, t) {
    const now = performance.now();
    if (found.o === o && found.rec === state.rec && (found.t === t || (now - found.at < 200 && Math.abs(found.t - t) < 5))) return found.got;
    const s = ACMI.stateAt(o, t), near = (l) => l.filter((x) => !unseen(x.o, t)).map((x) => { const q = ACMI.stateAt(x.o, t); x.d = ACMI.metres(s.lon, s.lat, q.lon, q.lat); return x; }).sort((a, b) => a.d - b.d);
    const got = s ? sightFor(state.rec).from(o, t, state.rec.liveAt(t)) : { sees: [], by: [] };
    found = { o, t, rec: state.rec, at: now, got: { sees: near(got.sees), by: near(got.by) } };
    return found.got;
  }
  // A kill your side made, suffered or saw; and whether they'd know who made it
  const sawKill = (k) => !sighted() || !theirs(k.victim, k.t - 0.1) || (!!k.shooter && !theirs(k.shooter, k.t)) || !unseen(k.victim, Math.max(k.victim.t0, k.t - 0.1));
  const sawBy = (k) => !k.shooter || !sighted() || !theirs(k.shooter, k.t) || !unseen(k.shooter, Math.min(k.t, k.shooter.t1));
  // Whether they'd know it's gone: from the kill, or for one with none, if it was in sight
  function sawLost(o) {
    const rec = state.rec;
    if (!sighted() || !theirs(o, o.destroyedAt - 0.1)) return true;
    if (!rec._how || rec._how.n !== rec.kills.length) { rec._how = new Map(rec.kills.map((k) => [k.victim, k])); rec._how.n = rec.kills.length; }
    const k = rec._how.get(o);
    return k ? sawKill(k) : !unseen(o, Math.max(o.t0, o.destroyedAt - 0.1));
  }
  const killsOf = (rec) => (sighted() ? rec.kills.filter(sawKill) : rec.kills);
  // A few milliseconds of it a frame, and what's listed brought up to date once it's all done
  function lookOut() {
    const S = sighted(), el = $('sightnote');
    if (S && S.left() > 0 && (!terrainMap || groundTried)) {   // (the ground's height first: hills hide things)
      const was = sightDone; sightDone = S.work(state.t, S.ready(state.t) ? 5 : 14);
      if (sightDone >= 1 && was < 1 && !scrubbing) { buildTicks(); lastFeed = null; rosterKey = ''; }
      lastCard = S.ready(state.t) ? lastCard : -1;
    }
    const say = !S ? '' : (Emblems.short(Emblems.ofSide(S.side)) || 'YOUR SIDE') + '\'S VIEW · ESTIMATED' + (S.left() > 0 && !state.rec.live ? ' · ' + Math.floor(sightDone * 100) + '%' : '');
    if (el.textContent !== say) { el.textContent = say; el.hidden = !say; }
  }
  function toggleSight() {
    const rec = state.rec;
    if (!sightOn(rec) && rec && !rec.isPlan && !rec.friendly) { setStatus('NO SIDE OF YOURS IN THIS RECORDING'); setTimeout(() => setStatus(), 3000); return; }
    if (rec && rec.sight !== undefined) rec.sight = !rec.sight; else { state.sight = !state.sight; store.set('sight', state.sight); }
    lastFeed = null; lastCard = -1; rosterKey = '';
    if (rec) { subLine(rec, rec.isPlan); buildTicks(); }
    markView();
  }
  $('sightnote').onclick = (e) => { e.currentTarget.blur(); toggleSight(); };

  // ---------- units & time ----------
  function fmtAlt(m) { return state.imperial ? Math.round(m * 3.28084 / 10) * 10 + ' ft' : Math.round(m / 10) * 10 + ' m'; }
  function fmtReach(m) { const d = m / (state.imperial ? 1852 : 1000); return d.toFixed(1) + (state.imperial ? ' NM' : ' KM'); }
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
  // Each thing opened takes a turn; one still being read when the next is opened stops
  // there, so a long recording can't take the place of what you opened after it
  let turn = 0;
  const reading = (label, me) => (f) => { if (me !== turn) throw new Error('something else was opened'); setStatus('READING ' + label.toUpperCase() + '… ' + Math.round(f * 100) + '%'); Loading.step('rec', 'READING THE RECORDING', tidyName(label), f); };
  const tidyName = (s) => s.replace(/^Tacview-(\d{4})(\d\d)(\d\d)-\d+-(NuclearOption-)?/i, '$1-$2-$3 · ').replace(/(\.tmp)?(\.zip|\.txt)?\.acmi/i, '').toUpperCase();
  async function openBytes(bytes, label) {
    const me = ++turn;
    setStatus('READING ' + label.toUpperCase() + '…'); Loading.step('rec', 'READING THE RECORDING', tidyName(label));
    let rec;
    try { rec = await ACMI.load(bytes, reading(label, me)); }
    catch (e) {
      if (me !== turn) return;
      Loading.done('rec');
      setStatus('COULD NOT READ ' + label.toUpperCase() + ': ' + e.message);
      if (state.rec) setTimeout(() => { if (me === turn) setStatus(); }, 8000);   // (what was open still is)
      return;
    }
    if (me === turn) { await openRec(rec, label); return state.rec === rec ? rec : null; }
  }
  // A file of your own, chosen or dropped: known to the list from then on (and kept, by a browser that can't keep a folder)
  async function openFile(f) {
    const rec = await openBytes(new Uint8Array(await f.arrayBuffer()), f.name);
    if (!rec) return;
    keepSide(rec, f);
    if (Replays.takes && await Replays.keep(f, f, Flights.stars())) { const x = (await Replays.list()).recordings.find((r) => r.name === f.name && r.size === f.size); if (x && state.rec === rec) { rec.listed = lastOpened = x.id; store.set('last', x.id); } }
  }
  // Each 20 s of the recording, the objects in it at some point then: so a frame
  // looks at the few hundred there are, not the tens of thousands in a long game
  const WRECK_AIR = 20, WRECK_GROUND = 60, WRECK_LONGEST = 60;   // seconds a wreck stays marked
  function indexTime(rec) {
    rec.slots = []; rec.staying = [];
    fillSlots(rec, rec.objects);
    rec.liveAt = (t) => rec.slots[slotOf(rec, t)];
    listUnits(rec);
  }
  const slotOf = (rec, t) => Math.max(0, Math.min(rec.slots.length - 1, Math.floor((t - rec.start) / 20)));
  // Objects put in the slots they're there for; in a game still being played, what was there
  // already (rec.staying) goes into the slots since as well
  function fillSlots(rec, fresh) {
    const slots = rec.slots, had = slots.length, n = Math.max(1, Math.floor((rec.end - rec.start) / 20) + 1);
    while (slots.length < n) slots.push([]);
    if (slots.length > had) for (const o of rec.staying) for (let i = had, j = slotOf(rec, o.t1); i <= j; i++) slots[i].push(o);
    for (const o of fresh) {
      if (o.kind === 'marker') continue;
      for (let i = slotOf(rec, o.t0), j = slotOf(rec, o.t1); i <= j; i++) slots[i].push(o);
    }
    rec.staying = rec.live ? rec.staying.concat(fresh).filter((o) => o.removedAt === null && o.kind !== 'marker') : [];
  }
  function listUnits(rec) {
    rec.squaddies = rec.objects.filter(squadOf);   // the few with a squadron's callsign: not every shell, ten times a second
    rec.wrecks = rec.objects.filter((o) => o.destroyedAt !== null && !WEAPON.has(o.kind)).sort((a, b) => a.destroyedAt - b.destroyedAt);
  }
  // What each pilot (or AI unit) fired: missiles, rockets and bombs, in launch order, and which
  // of them a kill is put down to. Gunfire isn't counted: a burst is dozens of rounds.
  function tallyShots(rec) {
    rec.fired = new Map();
    const hit = new Map();   // weapon -> when the kill it's put down to happened
    for (const k of rec.kills) if (k.weapon && !hit.has(k.weapon)) hit.set(k.weapon, k.t);
    for (const w of rec.objects) {
      if ((w.kind !== 'missile' && w.kind !== 'bomb') || !w.shooter) continue;
      const k = w.shooter.pilot || w.shooter;
      let l = rec.fired.get(k);
      if (!l) rec.fired.set(k, l = []);
      const tn = (w.props.Type || '') + ' ' + w.name;   // (the game types rockets and glide bombs as missiles; their names say)
      const what = w.kind === 'bomb' || /bomb/i.test(w.name) ? 'BOMB' : /Rocket/i.test(tn) ? 'ROCKET' : 'MISSILE';
      l.push({ t: w.t0, what, at: hit.has(w) ? hit.get(w) : Infinity });
    }
    for (const l of rec.fired.values()) l.sort((a, b) => a.t - b.t);
  }
  // What depends on the whole recording. A game still being played has it done again as it goes on
  function workOut(rec) { Blasts.find(rec); inferShooters(rec); tallyShots(rec); listUnits(rec); }
  // opts.plan: a plan (plan.js); opts.keep: the same plan again, edited: the camera and
  // the ground stay, the time is opts.t (its step), and opts.select (its token) stays picked
  // opts.back: the recording open before a plan, again: as it was left, with nothing to work out
  let before = null;   // that recording: { rec, t, sel, cam }
  async function openRec(rec, label, opts = {}) {
    const me = opts.keep ? turn : ++turn;
    if (!opts.plan) before = null;
    else if (state.rec && !state.rec.isPlan) { const c = map.getCenter(); before = { rec: state.rec, t: state.t, sel: state.selected, cam: { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() } }; }
    rec.isPlan = !!opts.plan;
    if (!opts.plan && Plan.active()) Plan.leave(true);
    const back = opts.back;
    if (!opts.keep && !back) {
      const what = opts.plan ? 'SETTING OUT THE PLAN' : 'WORKING OUT WHO SHOT WHOM';
      setStatus(what + '…'); Loading.step('rec', what, rec.title.toUpperCase()); await Loading.painted(rec.objects.length > 8000); if (me !== turn) return;
    }
    if (!back) { indexTime(rec); workOut(rec); }
    state.group = []; groupKeys = new Set();   // (a group belongs to its recording)
    rec.key = String(label || rec.title);   // which recording an AI squadron mate belongs to
    state.rec = rec; state.t = opts.keep && opts.t !== undefined ? Math.min(rec.end, Math.max(rec.start, opts.t)) : back ? back.t : rec.start; state.follow = false;
    state.selected = opts.keep ? (opts.select && rec.objects.find((o) => o.planTok === opts.select)) || null : back ? back.sel : rec.player || null;
    if (opts.keep && opts.group && opts.group.length > 1 && !state.selected) {   // a plan's group, kept through its edit
      const g = rec.objects.filter((o) => opts.group.includes(o.planTok));
      if (g.length > 1) { state.group = g; groupKeys = new Set(g.map(gkey)); }
    }
    $('title').textContent = rec.title.toUpperCase();
    headMark();
    followSide();
    subLine(rec, opts.plan);
    $('len').textContent = fmtT(rec.end - rec.start);
    const m = Game.mapFor(rec.meta.Theater);
    if (m) addGrid([[-m.halfLon + 0.25, -m.halfLat + 0.25], [m.halfLon - 0.25, m.halfLat - 0.25]]);   // the whole map, lined up with it
    else addGrid(rec.bounds);
    styleScreen();
    if (!(opts.keep && terrainMap && terrainMap.key === (Game.mapFor(rec.meta.Theater) || {}).key)) loadTerrain(rec);   // the replay doesn't wait for it (an edited plan keeps its ground)
    // the unit list before the briefing: a mission the briefing can't read must not
    // leave the last recording's units listed
    buildRoster(); buildTicks();
    try { Tools.setRecording(rec, terrainMap, Game.missionFor(rec.meta.Title) || (opts.plan && Plan.brief()) || null); }
    catch (e) { console.error('Briefing:', e); Tools.setRecording(rec, terrainMap, null); }
    if (!opts.keep) customBriefing(rec);
    if (back) map.jumpTo(back.cam); else if (!opts.keep) frame(false);
    $('picker').hidden = true;
    if (!opts.keep) { setStatus(); Loading.done('rec'); }
    markView(); lastCard = -1;
    document.title = (opts.plan ? 'MISSION PLANNING // ' : 'AFTER ACTION // ') + rec.title.toUpperCase();
    if (!opts.plan) { store.set('lastPlan', null); Plan.recOpened(rec); Tour.maybe(); }
    else if (!opts.keep) Tour.stop();
  }

  // Under the title: when it was, whose, how many and how long
  function subLine(rec, plan) {
    const bits = [];
    if (rec.meta.ReferenceTime) bits.push(rec.meta.ReferenceTime.slice(0, 10));
    if (rec.meta.Author) bits.push(rec.meta.Author);
    const tell = !(sightOn(rec) && rec.friendly);   // (not with only your side's view)
    if (tell) bits.push(rec.objects.filter((o) => o.kind === 'air' || o.kind === 'heli').length + ' AIRCRAFT');
    if (tell && rec.pilots.size > 1) bits.push(rec.pilots.size + ' PILOTS');
    bits.push(fmtT(rec.end - rec.start));
    if (rec.live) bits.push('LIVE'); else if (rec.unfinished) bits.push('UNFINISHED');
    if (plan) { bits.length = 0; bits.push('PLAN', (Game.mapFor(rec.meta.Theater) || {}).name || '', rec.objects.length + ' UNITS'); }
    $('sub').textContent = bits.filter(Boolean).join(' // ').toUpperCase();
  }

  // A recording of a custom mission (or a plan of one): its briefing, from the mission of
  // that name in the game's save folder or its Workshop downloads, or a folder you chose
  async function customBriefing(rec) {
    const name = String(rec.meta.Title || '').trim(), same = (m) => m.name.trim().toLowerCase() === name.toLowerCase();
    if (!name || Tools.mission() || window.EMBED) return;
    const served = async () => {
      if (window.HOSTED) return null;
      const r = await fetch('/api/missions'), m = r.ok && ((await r.json()).missions || []).find(same);
      const f = m && await fetch('/api/mission?id=' + encodeURIComponent(m.id));
      return f && f.ok ? f.json() : null;
    };
    try {
      const M = await served().catch(() => null) || await Missions.find(name), mis = M && Game.addMission(name, M);
      const now = state.rec;   // (a plan's edited meanwhile: the same one, made again)
      if (!mis || !now || String(now.meta.Title || '').trim() !== name || Tools.mission()) return;
      Tools.setRecording(now, terrainMap, mis);
      setStatus();
    } catch (e) { console.warn('Briefing:', e); /* no server, or a mission it can't read: none, then */ }
  }

  // Back to the recording that was open before the plan, if there was one
  function backToRec() {
    const b = before;
    if (!b) return false;
    setPlaying(false);
    history.replaceState(null, '', location.pathname + (b.rec.from || ''));
    openRec(b.rec, b.rec.key, { back: b });
    return true;
  }

  async function openFromServer(f) {
    const me = ++turn;
    Loading.step('rec', 'READING THE RECORDING', tidyName(f.name));
    if (f.size > 2e7) { await Loading.painted(true); if (me !== turn) return; }   // (a big one holds the page still from the start)
    let r = null;
    try {
      if (window.HOSTED) { const file = await Replays.file(f); if (!file) { wanted = f.id; if (me === turn) { Loading.done('rec'); pickReplays(); } return; } f.file = file; r = new Response(file, { headers: { 'Content-Length': String(file.size) } }); }
      else r = await fetch('/api/recording?id=' + encodeURIComponent(f.id));
    } catch (e) { /* the server's gone, or the file */ }
    if (me !== turn) { if (r && r.body) r.body.cancel(); return; }
    if (!r || !r.ok) { Loading.done('rec'); setStatus('COULD NOT OPEN ' + f.name); return; }
    const label = f.unfinished ? f.name + ' (unfinished)' : f.name;
    setStatus('READING ' + label.toUpperCase() + '…');
    let rec;
    try { rec = await ACMI.loadStream(r, reading(label, me), !!f.live); }
    catch (e) { if (me === turn) { Loading.done('rec'); setStatus('COULD NOT READ ' + label.toUpperCase() + ': ' + e.message); } return; }
    if (me !== turn) return;
    store.set('last', f.id); rec.listed = lastOpened = f.id;
    history.replaceState(null, '', window.HOSTED ? location.pathname : '?id=' + encodeURIComponent(f.id));   // (a website's link to it would only work here)
    rec.unfinished = !!f.unfinished || /\.tmp\.acmi$/i.test(f.name);
    rec.live = !!rec.grow;   // (the game's still writing it: see follow)
    if (rec.live) rec.sight = true;
    rec.from = location.search;   // (its address, put back when it's gone back to)
    await openRec(rec, label);
    keepSide(rec, f);
    if (rec.live && state.rec === rec) { goLive(); follow(rec, f); }
    if (f.file) Replays.keep(f, f.file, Flights.stars());
  }
  // the player's side, and how they did, kept for the list of recordings
  function keepSide(rec, f) {
    const you = rec.you, what = { m: rec.meta.Theater || '', s: Math.round(rec.end - rec.start) };
    if (rec.friendly) what.c = rec.friendly;
    if (you && rec.kills) { what.k = rec.kills.filter((k) => k.shooter && k.shooter.pilot === you && k.victim.pilot !== you).length; what.l = you.lives.filter((o) => o.destroyedAt !== null).length; }   // (as the debrief has them)
    if (!rec.live) { Flights.note(f, what); Flights.save(); }   // (one still being played: once it's over)
    const sides = store.get('recSides', {});
    if (sides[f.name] !== (rec.friendly || '')) { sides[f.name] = rec.friendly || ''; store.set('recSides', sides); }
  }

  // ---------- a game still being played ----------
  // The game writes its recording as it goes, so it can be followed: what's new is fetched
  // a few times a second and added on. It's shown LAG seconds behind the last of it, as
  // positions come every half second (every second, for a ship) and there has to be a next
  // one to move towards. Kills need the whole recording gone over: done when something's
  // been lost or has come in, and every few seconds, but never for more than a twentieth
  // of the time.
  const LAG = 1.5, ASK = 300, SETTLE = 700, EVERY = 5000;   // seconds; then milliseconds
  let pace = 1;   // how fast live is running: a little over or under 1, to stay LAG behind
  state.live = false;   // showing it as it happens, rather than somewhere earlier
  const kept = (rec) => state.rec === rec || !!before && before.rec === rec;   // (open, or behind a plan)
  async function follow(rec, f) {
    let due = performance.now() + EVERY, rest = 0, lost = 0;
    while (rec.live) {
      await new Promise((r) => setTimeout(r, ASK));
      if (!kept(rec)) { rec.live = false; return; }
      let over = false;
      try {
        const r = await fetch('/api/recording?id=' + encodeURIComponent(f.id) + '&since=' + rec.got);
        if (r.status === 404) over = true;   // zipped up, and gone
        else if (!r.ok) throw new Error(r.status);
        else {
          const more = r.headers.get('X-Live') === '1', bytes = new Uint8Array(await r.arrayBuffer());
          if (!kept(rec)) { rec.live = false; return; }
          if (bytes.length && extend(rec, rec.grow(bytes))) due = Math.min(due, performance.now() + SETTLE);
          over = !more && !bytes.length;
        }
        lost = 0;
      } catch (e) { if (++lost === 1) console.warn('Live:', e); over = lost > 30; }   // (the server's been closed, say)
      const now = performance.now();
      if (over) await endLive(rec, f);
      else if (now >= due && now >= rest && state.rec === rec) {
        safely(() => refresh(rec, f));
        const took = performance.now() - now;
        due = performance.now() + EVERY; rest = performance.now() + took * 20;
      }
    }
  }
  // What's just come in: on the map at once. Says if a unit came or went, so the kills want doing
  function extend(rec, { made, gone }) {
    fillSlots(rec, made);
    rec.lockers = null; rec.sidesT = null;
    let news = false;
    for (const o of made) {
      if (o.kind === 'missile' || o.kind === 'bomb' || o.kind === 'shell') fireFrom(rec, o, rec.liveAt(o.t0).filter(launches));
      o.disp = dispFor(o.side, rec.friendly);
      const n = o.st.length - 1, b = rec.bounds, x = o.slon[n], y = o.slat[n];
      if (o.kind !== 'building' && o.kind !== 'marker') { b[0][0] = Math.min(b[0][0], x); b[0][1] = Math.min(b[0][1], y); b[1][0] = Math.max(b[1][0], x); b[1][1] = Math.max(b[1][1], y); }
      news = news || launches(o);
    }
    return news || gone.some((o) => launches(o) || o.kind === 'building');
  }
  // Who shot whom, the pilots and the lists, from all there is so far
  function refresh(rec, f, over) {
    const was = rec.friendly, open = new Set(groups.filter((g) => g.open).map((g) => g.title)), at = $('roster').scrollTop;
    rec.settle(over);
    for (const o of rec.objects) { o._player = undefined; o._ground = undefined; }
    rec.lockers = null; rec.sidesT = null; rec._lost = null;
    workOut(rec);
    keepSide(rec, f);
    if (state.rec !== rec) return;
    if (rec.friendly && !was) {   // you've just got into an aircraft: now it's seen from your side
      if (!state.selected && !state.group.length) state.selected = rec.player;
      headMark(); followSide();
      try { Tools.setRecording(rec, terrainMap, Tools.mission(), true); } catch (e) { console.error('Briefing:', e); }
    }
    buildRoster();
    for (const g of groups) g.open = open.has(g.title);
    if (sightNow && sightNow.rec === rec) sightNow.grow();
    updateRoster(); $('roster').scrollTop = at;
    if (!scrubbing) buildTicks();
    subLine(rec); lastCard = -1; lastFeed = null;
  }
  // The game's finished with it: it's a recording like any other from here on
  async function endLive(rec, f) {
    rec.live = false; state.live = false;
    safely(() => refresh(rec, f, true));
    if (state.rec === rec) { markLive(); setStatus('THE RECORDING HAS ENDED'); setTimeout(() => { if (state.rec === rec) setStatus(); }, 5000); }
    // the zip the game makes of it is what to open next time
    const zip = f.id.replace(/\.tmp\.acmi$/i, '.zip.acmi');
    for (let i = 0; i < 20 && kept(rec); i++) {
      const l = await fetch('/api/recordings').then((r) => r.json()).catch(() => null), z = l && l.recordings.find((r) => r.id === zip);
      if (z) {
        rec.unfinished = false; keepSide(rec, z);
        if (store.get('last', null) === f.id) store.set('last', zip);
        rec.from = '?id=' + encodeURIComponent(zip);
        if (state.rec === rec) { history.replaceState(null, '', rec.from); subLine(rec); }
        return;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  function goLive() {
    const rec = state.rec;
    if (!rec || !rec.live) return;
    state.t = Math.max(rec.start, rec.end - LAG); pace = 1; lastCard = -1;
    setPlaying(true); state.live = true; markLive();
  }
  // A frame's worth, live: evenly, though what's new comes in lumps. It slows to a stop if the
  // game's paused, and skips ahead if it's been left far behind (a tab that was hidden)
  function liveStep(rec, dt) {
    const gap = rec.end - state.t;
    if (gap > 10) { state.t = rec.end - LAG; pace = 1; return; }
    pace += (Math.max(0, Math.min(3, gap / LAG)) - pace) * (1 - Math.exp(-dt));
    state.t = Math.min(rec.end, state.t + dt * pace);
  }
  function markLive() {
    const b = $('livebtn'), rec = state.rec, on = !!rec && !!rec.live;
    if (b.hidden === on) b.hidden = !on;
    b.classList.toggle('on', on && state.live);
    if (on) $('len').textContent = fmtT(rec.end - rec.start);
  }

  // Who fired each weapon, and who killed whom. A recording may say neither:
  // Nuclear Option gives weapons no Parent and writes no Destroyed events. So:
  //  - the shooter is the Parent, or else the nearest unit on the weapon's side
  //    where it first appears;
  //  - the kill goes to the weapon that ended closest to the victim just before
  //    it went, favouring one that was locked on to it;
  //  - but one that goes just as a nuclear blast's wave gets to it goes to that, unless
  //    something else hit it square on (HIT);
  //  - failing that, an aircraft goes to the last enemy to hit it (LATE), as a jet can
  //    limp on a good while, or else to whoever's shells were passing close by it (PASS).
  // A weapon that ends within HIT metres of an aircraft nearly always did hit: over six
  // recordings, 80 to 95% of those aircraft were gone within a minute, and 12% by chance.
  const HIT = { missile: 50, bomb: 50, shell: 35 }, LATE = 120, PASS = { s: 30, m: 20 };
  function at(o, t) { return ACMI.stateAt(o, Math.max(o.t0, Math.min(t, o.t1))) || lastState(o); }
  function dist3(a, b) { return Math.hypot(ACMI.metres(a.lon, a.lat, b.lon, b.lat), (a.alt || 0) - (b.alt || 0)); }

  // Where something was at t, carried on along its path after its last sample: positions
  // come every half second, in which a missile covers hundreds of metres
  function carried(o, t) {
    const n = o.st.length - 1;
    if (n < 1 || t <= o.st[n]) return at(o, t);
    const dt = o.st[n] - o.st[n - 1], f = dt > 0 ? Math.min(t - o.st[n], 0.6) / dt : 0, on = (a) => a[n] + (a[n] - a[n - 1]) * f;
    return { lon: on(o.slon), lat: on(o.slat), alt: on(o.salt) };
  }
  // How near a weapon came to a unit between two times: { d, t }
  function nearest(w, v, from, to) {
    let d = Infinity, when = to;
    for (let t = to; t >= from - 1e-6; t -= 0.05) { const x = dist3(carried(w, t), carried(v, t)); if (x < d) { d = x; when = t; } }
    return { d, t: when };
  }
  // Down and stopped at some point between two times: repaired, for all we know
  function landed(v, from, to) {
    for (let t = from; t < to; t += 2) { const agl = ACMI.valueAt(v, 'AGL', t); if (agl !== null && +agl < 3 && at(v, t).spd < 15) return true; }
    return false;
  }

  const launches = (o) => o.kind === 'air' || o.kind === 'heli' || o.kind === 'ground' || o.kind === 'sea';
  // Who fired a weapon, of those who were about, and at what
  function fireFrom(rec, w, about) {
    let s = w.props.Parent ? rec.byId.get(w.props.Parent) : null;
    if (!s) {
      const w0 = { lon: w.slon[0], lat: w.slat[0], alt: w.salt[0] };
      let bd = w.kind === 'shell' ? 2500 : 1500;
      for (const o of about) {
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
  function inferShooters(rec) {
    const launchers = rec.objects.filter(launches);
    const weapons = rec.objects.filter((o) => o.kind === 'missile' || o.kind === 'bomb' || o.kind === 'shell');
    // Live, this is gone over every few seconds, so what can't change any more is kept: who
    // fired a weapon, soon after it was; a kill, once its weapons and any blast have run their course
    const sure = rec.live ? rec.sure || { fired: new Map(), kills: new Map(), new: true } : null, first = !sure || sure.new;
    if (sure) sure.new = false;
    rec.sure = sure;
    // Where every launcher is, every 6 s, in 5 km squares: so a weapon only looks at
    // the launchers near where it appeared (a long game has tens of thousands of shells)
    const SLOT = 6, CELL = 5000 / Wire.DEG, near = new Map(), stillNear = new Map();
    const cellKey = (slot, lon, lat) => slot + ':' + Math.floor(lon / CELL) + ':' + Math.floor(lat / CELL);
    const put = (m, k, o) => { let l = m.get(k); if (!l) m.set(k, l = []); l.push(o); };
    if (first) for (const o of launchers) {
      if (o.st.length === 1) { put(stillNear, cellKey(0, o.slon[0], o.slat[0]), o); continue; }   // never moves: one square for all time
      for (let slot = Math.floor(o.t0 / SLOT); slot * SLOT <= o.t1 + 0.5; slot++) {
        const p = at(o, slot * SLOT + SLOT / 2);
        put(near, cellKey(slot, p.lon, p.lat), o);
      }
    }
    const around = (t, lon, lat) => {
      const slot = Math.floor(t / SLOT), cx = Math.floor(lon / CELL), cy = Math.floor(lat / CELL), out = [];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const l of [near.get(slot + ':' + (cx + dx) + ':' + (cy + dy)), stillNear.get('0:' + (cx + dx) + ':' + (cy + dy))]) if (l) for (const o of l) out.push(o);
      }
      return out;
    };
    for (const w of weapons) {
      const from = sure ? sure.fired.get(w) : undefined;
      if (from !== undefined) { w.shooter = from; if (w.side === 'neutral' && from) w.side = from.side; w.target = rec.byId.get(ACMI.valueAt(w, 'LockedTarget', w.t1)) || null; continue; }
      fireFrom(rec, w, w.props.Parent && rec.byId.get(w.props.Parent) ? [] : first ? around(w.t0, w.slon[0], w.slat[0]) : rec.liveAt(w.t0).filter(launches));
      if (sure && rec.end > w.t0 + 3) sure.fired.set(w, w.shooter);
    }
    rec.kills = []; rec.nuked = null;
    const byEnd = weapons.slice().sort((a, b) => a.t1 - b.t1), ends = Float64Array.from(byEnd, (w) => w.t1);
    const firstEnd = (t) => { let lo = 0, hi = ends.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ends[m] < t) lo = m + 1; else hi = m; } return lo; };
    for (const v of rec.objects) {
      if (v.destroyedAt === null || v.planTok || WEAPON.has(v.kind) || ['para', 'marker', 'explosion', 'other'].includes(v.kind)) continue;
      const known = sure && sure.kills.get(v), settled = !!sure && rec.end > v.destroyedAt + 30;
      if (known && known.at === v.destroyedAt) { if (known.kill) rec.kills.push(known.kill); continue; }
      let best = null, bestScore = Infinity, bestD = Infinity, hitAt = null, likely = false;
      for (let i = firstEnd(v.destroyedAt - 12); i < byEnd.length && ends[i] <= v.destroyedAt + 1.5; i++) {
        const w = byEnd[i];
        const dt = v.destroyedAt - w.t1;
        if (dt < -1.5 || dt > 12 || w.shooter === v) continue;
        const locked = w.target === v, rough = dist3(lastState(w), at(v, w.t1));
        if (rough > 2500) continue;
        const d = Math.min(rough, nearest(w, v, Math.max(w.t0, w.t1 - 0.5), w.t1).d);
        if (d > (locked ? 1500 : w.kind === 'shell' ? 200 : 400)) continue;
        const score = d + Math.max(0, dt) * 40 - (locked ? 400 : 0);
        if (score < bestScore) { bestScore = score; best = w; bestD = d; }
      }
      const blast = rec.blasts && rec.blasts.length && !(best && bestD <= HIT[best.kind]) ? Blasts.caught(rec, v, at(v, v.destroyedAt), !best && v.kind === 'sea' ? 2 : undefined) : null;   // (a boat can take a second or so to go)
      if (blast && blast.weapon.shooter !== v) { best = blast.weapon; hitAt = v.destroyedAt; }
      // Nothing right by it: who hit it last?
      else if ((v.kind === 'air' || v.kind === 'heli') && bestD > 100) {
        const gone = v.destroyedAt, foe = (w) => w.shooter && w.shooter !== v && w.side !== v.side;
        const far = (w, t) => { const a = carried(w, t), b = carried(v, t); return Math.abs(a.lon - b.lon) + Math.abs(a.lat - b.lat) > 0.05; };   // (5 km: not worth a closer look)
        let hit = null;
        for (let i = firstEnd(gone + 0.5) - 1; i >= 0 && ends[i] >= gone - LATE && !hit; i--) {
          const w = byEnd[i];
          if (!foe(w) || w.t1 < v.t0 || far(w, w.t1)) continue;
          if (nearest(w, v, Math.max(w.t0, w.t1 - 0.5), w.t1).d <= HIT[w.kind]) hit = { w, t: w.t1 };
        }
        if (!hit) {
          for (let i = firstEnd(gone - PASS.s); i < byEnd.length && ends[i] <= gone + 6; i++) {
            const w = byEnd[i];
            if (w.kind !== 'shell' || !foe(w)) continue;
            const from = Math.max(w.t0, v.t0, gone - PASS.s), to = Math.min(w.t1, gone);
            if (to <= from || far(w, to)) continue;
            const n = nearest(w, v, from, to);
            if (n.d <= PASS.m && (!hit || n.t > hit.t)) hit = { w, t: n.t, likely: true };
          }
        }
        if (hit && !landed(v, hit.t, gone - 3)) { best = hit.w; hitAt = hit.t; likely = !!hit.likely; }
      } else if (best && bestD <= 100 && (v.kind === 'air' || v.kind === 'heli')) hitAt = Math.min(best.t1, v.destroyedAt);
      // (credited, but last recorded short of it: marked as it went)
      if (hitAt === null && best && (v.kind === 'air' || v.kind === 'heli')) hitAt = v.destroyedAt;
      const kill = v.kind === 'building' && !best ? null   // scenery that just went: not news
        : { t: v.destroyedAt, victim: v, weapon: best, shooter: best ? best.shooter : null, inferred: !!v.inferredKill, hitAt, likely };
      if (settled) sure.kills.set(v, { at: v.destroyedAt, kill });
      if (kill) rec.kills.push(kill);
    }
    rec.kills.sort((a, b) => a.t - b.t);

    // Pilots: a respawn is a new aircraft (a new object) under the same name, so
    // each pilot is the run of aircraft they flew, one life after another.
    const known = rec.pilots || new Map();   // (gone over again, live: the same pilots, as what's picked holds on to them)
    rec.pilots = new Map();
    for (const o of rec.objects) {
      const n = o.props.Pilot;
      if (!n || !(o.kind === 'air' || o.kind === 'heli')) continue;
      let p = rec.pilots.get(n);
      if (!p) { p = known.get(n) || { name: n }; p.lives = []; rec.pilots.set(n, p); }
      p.lives.push(o); o.pilot = p;
    }
    for (const p of rec.pilots.values()) {
      p.lives.sort((a, b) => a.t0 - b.t0);
      p.lives.forEach((o, i) => { o.life = i + 1; });
    }

    // You: the pilot who made the recording. Your side is drawn blue,
    // whoever you fight red, the way a briefing screen would.
    const mine = (rec.meta.Author && rec.pilots.get(rec.meta.Author)) || (rec.pilots.size === 1 ? [...rec.pilots.values()][0] : null);
    rec.you = mine;
    rec.player = mine ? mine.lives[0] : null;
    // whose side the replay is seen from: the player's, or the side a plan is briefed for
    const friendly = rec.player ? rec.player.side : rec.forSide || null;
    rec.friendly = friendly;
    for (const o of rec.objects) {
      o.disp = dispFor(o.side, friendly);
    }
    rec.turned = rec.objects.filter((o) => o.turns);
  }
  const dispFor = (side, friendly) => (!friendly || side === 'neutral' || side === 'green' ? side : side === friendly ? 'blue' : 'red');
  // What changes hands (an airbase, mostly) is its owner's of the moment
  function sidesAt(rec, t) {
    if (!rec.turned || rec.sidesT === t) return;
    rec.sidesT = t;
    for (const o of rec.turned) { const s = ACMI.sideAt(o, t); if (s !== o.side) { o.side = s; o.disp = dispFor(s, rec.friendly); } }
  }

  // The emblem of the side the replay is seen from, by the title: a player's recording,
  // or a plan briefed for a side
  function headMark() {
    let el = $('headmark');
    if (!el) { el = document.createElement('div'); el.id = 'headmark'; $('head').prepend(el); }
    const k = state.rec && state.rec.friendly && Emblems.ofSide(state.rec.friendly);
    el.innerHTML = k ? Emblems.html(k) : '';
    $('head').classList.toggle('marked', !!el.innerHTML);
    markKicker();
  }
  // LOOK FOLLOWS MY SIDE (in VIEW, off at first): a replay seen from a side, or a plan
  // briefed for one, is shown in that side's own look
  // A side's look: a plan briefed for a side opens in it (and, with REPLAYS IN THEIR
  // SIDE'S LOOK on, a player's own recording). Which look each side gets is a setting
  // in VIEW (its own at first, or OFF). It's put on only when what's open is seen from
  // a new side: a look picked by hand after that stays, and leaving for something with
  // no side brings back the look you'd picked.
  state.sideLook = store.get('sideLook', false);
  state.sideLooks = Object.assign({ violet: Looks.forSide('violet'), orange: Looks.forSide('orange') }, store.get('sideLooks', {}));
  function followSide(again) {
    const rec = state.rec, plan = !!rec && /^plan:/.test(rec.key), side = rec && rec.friendly;
    const want = side && (plan || state.sideLook) && !state.demo ? state.sideLooks[side] : null;
    const key = rec ? rec.key + '|' + (side || '') : null;
    if (!again && key === followed) return;   // the same thing, seen from the same side: your look stays
    followed = key;
    if (want && Looks.LOOKS[want]) {
      if (want !== state.look) changeLook(want, true);
      autoLook = true;
      const g = !window.EMBED && Looks.get(want).ground;   // the ground the look is meant for, if it has one (a page's own is the one it was copied in: embed.js)
      if (g && GROUNDS.includes(g)) { if (g !== state.ground) setGround(g, true); autoGround = true; }
      else restoreGround();
    } else {
      if (autoLook) { autoLook = false; const own = store.get('look', 'tactical'); if (own !== state.look && Looks.LOOKS[own]) changeLook(own, true); }
      restoreGround();
    }
  }
  function restoreGround() {
    if (!autoGround) return;
    autoGround = false;
    const own = store.get('ground', 'contour');
    if (own !== state.ground && GROUNDS.includes(own)) setGround(own, true);
  }
  function toggleSideLook() { state.sideLook = !state.sideLook; store.set('sideLook', state.sideLook); followSide(true); }
  // the look a side gets: each in turn, then OFF
  function cycleSideLook(side) {
    const o = [...Looks.ORDER, null], i = o.indexOf(state.sideLooks[side]);
    state.sideLooks[side] = o[(i + 1) % o.length];
    store.set('sideLooks', state.sideLooks); followSide(true);
  }
  const sideLookName = (side) => state.sideLooks[side] ? Looks.get(state.sideLooks[side]).name : 'OFF';
  // Built in Kramenka (the KR- types). Only PALA flies them with the maker's mark still on
  const kramenka = (o) => /^KR-/i.test(shownName(o) || '');

  // ---------- roster, ticks, feed, card ----------
  const SIDE_ORDER = ['blue', 'red', 'orange', 'violet', 'green', 'neutral'];
  const KIND_ORDER = { air: 0, heli: 1, sea: 2, ground: 3, building: 4, other: 5 };
  function buildRoster() {
    const el = $('roster'); el.innerHTML = '';
    const rec = state.rec;
    const units = rec.objects.filter(markable);   // (a planned building is a unit of the plan's)
    const sides = SIDE_ORDER.filter((s) => units.some((o) => o.side === s));
    if (rec.player) sides.sort((a, b) => (b === rec.player.side) - (a === rec.player.side));   // yours first
    rows = []; groups = [];
    // a header that folds the whole list away (see FOLDS); each side's heading folds that side
    const top = document.createElement('div'); top.className = 'rtop';
    top.innerHTML = '<span></span><small>R HIDES</small>';
    top.firstChild.textContent = 'UNITS · ' + units.length;
    if (units.length) el.appendChild(top);   // an empty list stays hidden (#roster:empty)
    for (const side of sides) {
      const us = units.filter((o) => o.side === side);
      const pilots = [...new Set(us.filter((o) => o.pilot).map((o) => o.pilot))].sort((a, b) => (b === rec.you) - (a === rec.you) || a.name.localeCompare(b.name));
      const ai = us.filter((o) => !o.pilot).sort((a, b) => (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || a.name.localeCompare(b.name));
      const h = document.createElement('h3'); h.className = us[0].disp || side;
      const sideName = (us.find((o) => o.props.Coalition) || {}).props;
      const friend = rec.friendly ? (side === rec.friendly ? ' · FRIENDLY' : (us[0].disp === 'red' ? ' · HOSTILE' : '')) : '';
      // its text in a span of its own (the count rewrites it), then the side's mark once it's drawn
      const title = ((sideName && sideName.Coalition) || Emblems.short(Emblems.ofSide(side)) || side).toUpperCase() + friend;   // BDF and PALA, not the game's colour names
      h.innerHTML = '<span></span>' + Emblems.html(Emblems.ofSide(side));
      h.firstChild.textContent = title;
      el.appendChild(h);
      // everything under the heading, so the heading can fold it
      const wrap = document.createElement('div'); el.appendChild(wrap);
      const fold = () => { const f = foldedSides.has(side); wrap.hidden = f; h.classList.toggle('shut', f); h.title = f ? 'Show this side' : 'Fold this side'; };
      h.onclick = () => { foldedSides.has(side) ? foldedSides.delete(side) : foldedSides.add(side); fold(); };
      fold();
      // Players first, one row each however many times they respawned: the row is
      // whichever aircraft they're in at the time. Then the AI.
      const box = document.createElement('div'); wrap.appendChild(box);
      const add = (o, p) => {
        const d = document.createElement('div'); d.className = 'u' + (p && p === rec.you ? ' you' : '') + (isPlayer(o) ? ' pl' : '');
        if (isPlayer(o)) d.style.setProperty('--row', 'var(--' + (o.disp || o.side) + ')');
        d.innerHTML = '<span></span><button class="add" title="Add it to what\'s picked, or take it away (or Shift + click)">+</button><small></small>';
        const row = { el: d, o, p, ai: !p, side, life: null };
        d.onclick = (e) => { const u = p ? lifeAt(p, state.t) : o; if (e.shiftKey || e.target.className === 'add') { toggleGroup(u); lastCard = -1; } else select(u, true); };
        d.oncontextmenu = (e) => { e.preventDefault(); toggleSquad(p ? lifeAt(p, state.t) : o); };
        if (!p) { d.firstChild.textContent = label(o); d.lastChild.textContent = kindWord(o) + ' ' + o.id.replace(/^0+/, ''); d.title = 'Object ' + o.id; }
        rows.push(row);
        return row;
      };
      const group = { box, h, rows: [], title };
      for (const p of pilots) group.rows.push(add(p.lives[0], p));
      // A big multiplayer map has hundreds of vehicles: past 25, they're one line
      const ground = ai.filter((o) => o.kind === 'ground');
      const many = ground.length > 25;
      for (const o of many ? ai.filter((u) => u.kind !== 'ground') : ai) group.rows.push(add(o, null));
      groups.push(group);
      if (many) {
        const d = document.createElement('div'); d.className = 'u more';
        d.innerHTML = '<span></span><small>GND</small>';
        d.firstChild.textContent = '+ ' + ground.length + ' ground units (click one on the map)';
        d.dataset.side = side; wrap.appendChild(d);
      }
    }
    rosterKey = '';
    markSquad();
  }
  let rows = [], groups = [], rosterKey = '';
  const foldedSides = new Set();   // kept across rebuilds (a plan rebuilds on every edit)
  const LOST_AFTER = 30;   // seconds an AI loss stays on the list
  function kindWord(o) { return { air: 'AIR', heli: 'HELO', sea: 'SEA', ground: 'GND', other: '' }[o.kind] || ''; }
  // the aircraft a pilot is in at t: the last one they'd spawned in by then
  function lifeAt(p, t) {
    let o = p.lives[0];
    for (const l of p.lives) if (l.t0 <= t + 0.05) o = l;
    return o;
  }
  function stateOf(o, t) {
    if (t < o.t0) return 'gone';
    if (o.destroyedAt !== null && o.destroyedAt <= t) return 'dead';
    return t > o.t1 ? 'gone' : 'up';
  }

  // Ten times a second: who's in, who's down. Players keep their place; the AI's
  // dead sink to the bottom of their side, and what isn't in yet isn't listed,
  // so a long game's roster stays the units that matter now.
  const pickedNow = () => state.group.map((k) => (k.lives ? lifeAt(k, state.t) : k)).concat(state.selected ? [state.selected] : []).filter(Boolean);
  const squaddiesOf = (n, g) => g.rows.filter((r) => r.st === 'up' && squadOf(r.o) === n).map((r) => r.o);
  function updateRoster() {
    const t = state.t;
    $('roster').classList.toggle('adding', !!(state.selected || state.group.length));   // (its rows have a + while there's something to add to)
    let key = '';
    for (const r of rows) {
      const o = r.p ? lifeAt(r.p, t) : r.o, q = unseen(o, o.destroyedAt !== null && o.destroyedAt <= t ? Math.max(o.t0, o.destroyedAt - 0.1) : Math.max(o.t0, Math.min(t, o.t1)));
      const is = stateOf(o, t), st = q && is !== 'gone' && !(is === 'dead' && sawLost(o)) ? 'lost' : is;   // (lost: your side doesn't know where it is)
      r.hid = !!q && (is === 'dead' ? !sawLost(o) : q.at === null);   // (as in the game, one destroyed out of sight just drops off your side's map)
      if (r.p && o !== r.life) {
        r.life = o; r.o = o;
        r.el.firstChild.textContent = r.p.name + ' · ' + (shownName(o) || String(o.name).replace(/_/g, ' '));   // the name first: it's what you look for
        r.el.lastChild.textContent = r.p.lives.length > 1 ? 'LIFE ' + o.life + '/' + r.p.lives.length : kindWord(o);
        r.el.title = 'Object ' + o.id;
      }
      r.st = st;
      r.el.classList.toggle('dead', st === 'dead');
      r.el.classList.toggle('gone', st === 'gone' || st === 'lost');   // a player between lives, or gone home
      r.el.classList.toggle('sel', o === state.selected);
      r.el.classList.toggle('grp', groupKeys.has(gkey(o)));
      key += r.hid ? '-' : st === 'lost' ? 'l' : r.ai ? (st === 'up' ? 'u' : st === 'dead' ? (t - o.destroyedAt > LOST_AFTER ? 'x' : 'd') : t < o.t0 ? 'n' : t - o.t1 > LOST_AFTER ? 'h' : 'g') : st[0];
    }
    key += groups.map((g) => (g.open ? 1 : 0)).join('') + '|' + (groupSquad() || '') + state.group.length;
    if (key === rosterKey) return;
    rosterKey = key;
    const S = sighted(), count = $('roster').querySelector('.rtop span'), n = state.rec ? state.rec.objects.filter(markable).length : 0;   // (how many there are would tell)
    if (count) count.textContent = S ? 'UNITS' : 'UNITS · ' + n;
    for (const d of $('roster').querySelectorAll('.more[data-side]')) d.style.display = S && d.dataset.side !== S.side ? 'none' : '';
    for (const g of groups) {
      // AI not in yet isn't listed; AI that went home is, dimmed, for as long as a loss is
      const shown = g.rows.filter((r) => !r.hid).filter((r) => !r.ai || r.st !== 'gone' || (t > r.o.t1 && t - r.o.t1 <= LOST_AFTER));
      const dead = shown.filter((r) => r.ai && r.st === 'dead');
      // the AI's losses stay listed a little while, struck through; then they go
      // into one line at the foot of the side (click it to see them all again)
      const fresh = dead.filter((r) => t - r.o.destroyedAt <= LOST_AFTER), old = dead.filter((r) => !fresh.includes(r));
      const order = shown.filter((r) => !r.ai).concat(shown.filter((r) => r.ai && r.st !== 'dead'), g.open ? dead : fresh);
      const up = shown.filter((r) => r.st === 'up' && !(r.o && NUKE.test(r.o.name))).length;
      g.h.firstChild.textContent = g.title + ' · ' + up + ' UP' + (dead.length ? ' · ' + dead.length + ' LOST' : '');
      if (!g.lost) {
        g.lost = document.createElement('div'); g.lost.className = 'u more lost';
        g.lost.innerHTML = '<span></span><small></small>';
        g.lost.onclick = () => { g.open = !g.open; };
      }
      // a squadron's units (COBRA 1, COBRA 2: see squadOf) fold into one row, the
      // squadrons first, by name, then the rest; open, its units follow it, set in
      const bySq = new Map();
      for (const r of order) { r.el.classList.remove('insq'); const n = squadOf(r.o); if (n) { if (!bySq.has(n)) bySq.set(n, []); bySq.get(n).push(r); } }
      const num = (r) => +(/(\d+)\s*$/.exec(String(r.o.props.CallSign || '')) || [0, 0])[1];
      for (const m of bySq.values()) m.sort((a, b) => num(a) - num(b));   // COBRA 1, 2, 3 in turn
      g.sq = g.sq || new Map();
      const els = [], sqEls = [];
      for (const r of order) { const n = squadOf(r.o), m = n && bySq.get(n); if (!m || m.length < 2) els.push(r.el); }
      for (const [n, m] of [...bySq].sort((a, b) => a[0].localeCompare(b[0]))) {
        if (m.length < 2) continue;
        let q = g.sq.get(n);
        if (!q) {
          q = { open: false, el: document.createElement('div') };
          q.el.className = 'u sq'; q.el.innerHTML = '<span></span><small></small>';
          q.el.title = 'Show or fold the squadron (the squadron list, bottom right, picks it)';
          q.el.onclick = (e) => { if (e.shiftKey) { setGroup(pickedNow().concat(squaddiesOf(n, g))); return; } q.open = !q.open; rosterKey = ''; updateRoster(); };
          g.sq.set(n, q);
        }
        const up = m.filter((x) => x.st === 'up').length;
        q.el.firstChild.textContent = (q.open ? '▾ ' : '▸ ') + n;
        q.el.lastChild.textContent = m.length + (up < m.length ? ' · ' + up + ' UP' : '');
        q.el.classList.toggle('grp', m.some((x) => groupKeys.has(gkey(x.o))));
        sqEls.push(q.el);
        if (q.open) for (const x of m) { x.el.classList.add('insq'); sqEls.push(x.el); }
      }
      els.unshift(...sqEls);
      if (old.length || (g.open && dead.length)) {
        const by = {};
        for (const r of dead) { const n = shownName(r.o) || r.o.name; by[n] = (by[n] || 0) + 1; }
        g.lost.firstChild.textContent = g.open ? '− hide the ' + dead.length + ' lost' : '+ ' + old.length + ' lost';
        g.lost.lastChild.textContent = g.open ? '' : Object.keys(by).length + ' TYPES';
        g.lost.title = 'Lost so far:\n' + Object.entries(by).sort((a, b) => b[1] - a[1]).map(([n, k]) => k + ' × ' + n).join('\n');
        els.push(g.lost);
      }
      g.box.replaceChildren(...els);
    }
  }

  // Phase names that would run into one another on the timeline are down to their numbers
  // (the last keeps its name longest; hovering gives any of them in full)
  function fitPhases() {
    const all = [...$('ticks').querySelectorAll('i.phase b')];
    for (const b of all) b.textContent = b.dataset.name;
    let edge = Infinity;
    all.reverse().forEach((b, i) => {
      // (one near the end is named to its left, so it has the mark before it, and that one's number, to clear too)
      const was = all[i + 1], clear = b.parentNode.classList.contains('end') && was ? was.parentNode.getBoundingClientRect().left + (was.parentNode.classList.contains('end') ? 4 : 24) : -Infinity;
      if (b.getBoundingClientRect().right > edge - 6 || b.getBoundingClientRect().left < clear) b.textContent = b.dataset.n;
      if (b.getBoundingClientRect().right > edge - 1) b.textContent = '';   // (not even room for that: its mark alone)
      edge = Math.min(b.getBoundingClientRect().left, b.parentNode.getBoundingClientRect().left);
    });
  }
  window.addEventListener('resize', fitPhases);
  function buildTicks() {
    const el = $('ticks'); el.innerHTML = ''; tickEls = []; tipFor(null);
    const rec = state.rec, len = rec.end - rec.start || 1;
    // a plan's steps, where the kills would be
    if (rec.steps && rec.steps.length > 1) for (const [n, st] of rec.steps.entries()) {
      const i = document.createElement('i');
      i.className = st.phase ? 'step phase' : 'step'; i.style.left = ((st.t - rec.start) / len * 100) + '%';
      i.title = (st.phase ? 'PHASE ' + st.phase.n + ': ' + st.phase.name + ' · ' : '') + 'STEP ' + (n + 1) + (st.title ? '  ' + st.title : '');
      // a phase's start is named over the timeline (to its left near the end, clear of the buttons)
      if (st.phase) { if ((st.t - rec.start) / len > 0.75) i.classList.add('end'); const b = document.createElement('b'); b.dataset.n = st.phase.n; b.dataset.name = st.phase.n + ' · ' + st.phase.name.toUpperCase(); i.appendChild(b); }
      el.appendChild(i);
    }
    fitPhases();
    for (const k of killsOf(rec)) {
      const i = document.createElement('i');
      i.style.left = ((k.t - rec.start) / len * 100) + '%';
      if (k.victim.disp === 'red') i.className = 'blue';   // a kill by your side shows blue
      if (rec.you && k.shooter && k.shooter.pilot === rec.you) i.className += ' mine';   // yours stand taller
      if (rec.you && k.victim.pilot === rec.you) i.className = 'you';   // and where you were lost, brightest
      i.title = fmtT(k.t - rec.start) + '  ' + label(k.victim) + ' destroyed';
      el.appendChild(i);
      tickEls.push([i, k]);
      if (k.hitAt === null || k.hitAt === undefined || k.t - k.hitAt < 3) continue;
      const h = document.createElement('i');   // where the hit was, if well before: seen only with one of the two picked
      h.className = 'hit'; h.style.left = ((k.hitAt - rec.start) / len * 100) + '%'; h.title = fmtT(k.hitAt - rec.start) + '  ' + label(k.victim) + ' hit';
      el.appendChild(h); tickEls.push([h, k]);
    }
    for (const b of rec.blasts) {   // nuclear blasts, over the line: click to go to just before one
      const i = document.createElement('i');
      i.className = 'nuke'; i.style.left = (((b.unit ? b.at : b.t) - rec.start) / len * 100) + '%';   // (a plan's: at its step)
      i.title = (b.unit ? '' : fmtT(b.t - rec.start) + '  ') + 'Nuclear blast, ' + Blasts.yieldName(b.kt).toLowerCase() + (b.weapon && b.weapon.shooter ? ' from ' + label(b.weapon.shooter) : '') + ', reaching ' + fmtReach(b.reach).toLowerCase();
      i.onclick = () => (b.unit ? Plan.toStep(Plan.stepOf(b.at), true) : seek(Math.max(rec.start, b.t - 2)));
      el.appendChild(i);
    }
    markBooks();
    tickFor = undefined;
  }
  // What the mark under the pointer is: the marks let the pointer through (or there'd be no
  // dragging the timeline past them), so the nearest one's words show over the line
  function tipFor(x) {
    const tip = $('ticktip'), w = $('ticks').clientWidth;
    let best = null, bd = 5;   // px
    if (x !== null) for (const i of $('ticks').children) {
      if (!i.title || (i.classList.contains('hit') && !i.classList.contains('pick') && !i.classList.contains('picklost'))) continue;
      const d = Math.abs(parseFloat(i.style.left) / 100 * w - x);
      if (d < bd) { bd = d; best = i; }
    }
    tip.hidden = !best;
    if (!best) return;
    tip.textContent = best.title;
    const at = parseFloat(best.style.left) / 100 * w, half = tip.offsetWidth / 2, r = $('ticks').getBoundingClientRect();
    tip.style.left = Math.max(half + 4 - r.left, Math.min(innerWidth - half - 4 - r.left, at)) + 'px';   // (all of it on the screen)
  }
  $('scrub').addEventListener('pointermove', (e) => tipFor(e.clientX - $('ticks').getBoundingClientRect().left));
  $('scrub').addEventListener('pointerleave', () => tipFor(null));
  // With a unit picked, its kills and losses stand out on the timeline and the rest
  // step back: the same ones Shift + , and . step between (a pilot's across all lives)
  let tickEls = [], tickFor;
  function markTicks() {
    const o = state.selected, who = o ? o.pilot || o : state.group.length ? groupKeys : null;
    if (who === tickFor) return;
    tickFor = who;
    $('ticks').classList.toggle('picking', !!who);
    const has = (x) => (who instanceof Set ? who.has(x) : x === who);
    for (const [i, k] of tickEls) {
      const by = !!who && !!k.shooter && has(k.shooter.pilot || k.shooter), lost = !!who && has(k.victim.pilot || k.victim);
      i.classList.toggle('pick', by);
      i.classList.toggle('picklost', lost);
    }
  }

  // ---------- bookmarks: moments in a recording, with a note ----------
  // / marks the moment on screen; Page Up and Page Down step between them. They're on the
  // timeline (click to go there, right-click to remove) and in the debrief, each shown
  // over the map for a few seconds as the replay passes it. Kept per recording, here
  const bookKey = () => 'marks.' + (state.rec.meta.Title || '') + '@' + (state.rec.meta.RecordingTime || state.rec.meta.ReferenceTime || '');
  function books() { const v = state.rec && !Plan.active() ? store.get(bookKey(), []) : []; return Array.isArray(v) ? v : []; }
  function setBooks(list) { store.set(bookKey(), list.sort((a, b) => a.t - b.t)); markBooks(); if (!$('debrief').hidden) updateDebrief(); }
  async function addBook() {
    if (!state.rec || Plan.active()) { setStatus('BOOKMARKS ARE FOR RECORDINGS: OPEN ONE FIRST'); setTimeout(() => setStatus(), 2500); return; }
    const rec = state.rec, t = state.t, was = state.playing;
    setPlaying(false);
    const text = await Ask.text('Bookmark at ' + fmtT(t - rec.start) + ': a note, if you like', '', { max: 120 }); if (window.Sign) Sign.heard(text);
    if (state.rec !== rec) return;   // (another was opened meanwhile)
    if (text !== null) setBooks(books().concat([{ t: +t.toFixed(1), text: text.trim().slice(0, 120) }]));
    if (was) setPlaying(true);
  }
  function dropBook(i) { const l = books(); l.splice(i, 1); setBooks(l); }
  function stepBook(dir) {
    const l = books(), b = dir > 0 ? l.find((x) => x.t > state.t + 0.05) : l.filter((x) => x.t < state.t - (state.playing ? 1.5 : 0.05)).pop();
    if (b) seek(b.t); else { setStatus(!l.length ? 'NO BOOKMARKS YET: / MAKES ONE' : dir > 0 ? 'NO MORE BOOKMARKS' : 'NO BOOKMARKS BEFORE THIS'); setTimeout(() => setStatus(), 2500); }
  }
  function markBooks() {
    const el = $('ticks'), rec = state.rec, len = rec.end - rec.start || 1;
    for (const i of el.querySelectorAll('.book')) i.remove();
    books().forEach((b, n) => {
      const i = document.createElement('i');
      i.className = 'book'; i.style.left = ((b.t - rec.start) / len * 100) + '%';
      i.title = fmtT(b.t - rec.start) + '  ' + (b.text || 'Bookmark') + ' (right-click removes it)';
      i.onclick = () => seek(b.t);
      i.oncontextmenu = (e) => { e.preventDefault(); dropBook(n); };
      el.appendChild(i);
    });
  }
  function showBook() {
    const el = $('bookcap'), b = books().filter((x) => x.t <= state.t + 0.05 && state.t - x.t < 6).pop(), text = b ? b.text || 'BOOKMARK' : '';
    if (el.textContent !== text) el.textContent = text;
    el.hidden = !text;
  }

  // ---------- pictures and video ----------
  // What's on the map (the ground, the units, the title and any caption, not the panels)
  // put together on one canvas: once for a picture, or frame by frame for a video
  let shotMap = null, film = null;   // shotMap: the map's own picture, caught while it's drawn (it can't be read after)
  function catchMap() {
    const m = map.getCanvas();
    if (!shotMap) shotMap = document.createElement('canvas');
    if (shotMap.width !== m.width || shotMap.height !== m.height) { shotMap.width = m.width; shotMap.height = m.height; }
    const g = shotMap.getContext('2d'); g.clearRect(0, 0, m.width, m.height); g.drawImage(m, 0, 0);
  }
  map.on('render', () => { if (film) catchMap(); });
  function compose(g, W, H) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    g.fillStyle = look.ui.bg; g.fillRect(0, 0, W, H);
    for (const c of [shotMap, Lines.canvas, gcv, cv]) if (c && c.width) g.drawImage(c, 0, 0, W, H);
    if (look.fx.bloom && bcv.width > 1) {
      g.save(); g.filter = 'blur(' + (5 * W / innerWidth) + 'px) brightness(1.6)'; g.globalCompositeOperation = 'screen'; g.globalAlpha = Math.min(1, look.fx.bloom);
      g.drawImage(bcv, 0, 0, W, H); g.restore();
    }
    if (Opening.on() && !Opening.live()) { g.drawImage(Opening.canvas(), 0, 0, W, H); return; }   // (a briefing opening: its titles come after)
    // the title and captions, word by word where the page has them
    g.save(); g.scale(W / innerWidth, H / innerHeight);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.shadowColor = look.dark ? look.ui.hi : look.ui.bg; g.shadowBlur = 8;
    const range = document.createRange(), nb = $('plnotes'), nr = nb && nb.getClientRects().length && nb.getBoundingClientRect();
    if (nr && getComputedStyle(nb).visibility !== 'hidden') {   // (the notes' box, as they're over the map)
      const s = getComputedStyle(nb), line = parseFloat(s.borderTopWidth) || 0;
      g.save(); g.shadowBlur = 0; g.globalAlpha = 0.85; g.fillStyle = look.ui.bg; g.fillRect(nr.left, nr.top, nr.width, nr.height); g.globalAlpha = 1;
      if (line) { g.strokeStyle = s.borderTopColor; g.lineWidth = line; g.strokeRect(nr.left + line / 2, nr.top + line / 2, nr.width - line, nr.height - line); }
      g.fillStyle = s.getPropertyValue('--sel').trim() || look.ui.hi; g.fillRect(nr.left, nr.top, 3, nr.height);
      for (const el of nb.querySelectorAll('i')) {   // (its objectives' numbers, on the shape this look has for them)
        const r = el.getBoundingClientRect(), c = getComputedStyle(el), at = [...c.clipPath.matchAll(/(-?[\d.]+)(%|px)\s+(-?[\d.]+)(%|px)/g)], b = parseFloat(c.borderTopWidth) || 0; if (r.bottom > nr.bottom) continue;
        const of = (v, u, size) => (u === '%' ? v / 100 * size : +v);
        g.beginPath();
        if (at.length > 2) at.forEach((m, i) => g[i ? 'lineTo' : 'moveTo'](r.left + of(m[1], m[2], r.width), r.top + of(m[3], m[4], r.height)));
        else if (c.borderTopLeftRadius.endsWith('%')) g.ellipse(r.left + r.width / 2, r.top + r.height / 2, (r.width - b) / 2, (r.height - b) / 2, 0, 0, Math.PI * 2);
        else g.rect(r.left + b / 2, r.top + b / 2, r.width - b, r.height - b);
        g.closePath(); g.fillStyle = c.backgroundColor; g.fill(); if (b) { g.strokeStyle = c.borderTopColor; g.lineWidth = b; g.stroke(); }
      }
      g.restore();
    }
    for (const el of document.querySelectorAll('#title, #plcaption small, #plcaption b, #plcaption span, #plcount span, #plnotes :is(p, h3, button, i, b, span, small), #bookcap')) {
      const n = el.firstChild;
      if (!n || n.nodeType !== 3 || !el.getClientRects().length) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden') continue;
      g.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; g.fillStyle = s.color; g.shadowBlur = el.tagName === 'I' ? 0 : 8;
      if ('letterSpacing' in g) g.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
      for (const m of n.data.matchAll(/\S+/g)) {
        range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
        // (one that's broken over two lines, at a hyphen say, goes letter by letter)
        for (const [c, k] of range.getClientRects().length > 1 ? Array.from(m[0].matchAll(/./gu), (x) => [x[0], x.index]) : [[m[0], 0]]) {
          range.setStart(n, m.index + k); range.setEnd(n, m.index + k + c.length);
          const r = range.getBoundingClientRect();
          if (nr && nb.contains(el) && r.bottom > nr.bottom) continue;   // (scrolled out of the notes' box)
          g.fillText(c, r.left, r.top + r.height / 2);
        }
      }
    }
    const hb = Hold.canvas(), hr = hb && hb.getBoundingClientRect(); if (hr && hr.width) { g.shadowBlur = 0; g.drawImage(hb, hr.left, hr.top, hr.width, hr.height); }   // (how long the step has left)
    g.restore();
    if (Opening.canvas()) g.drawImage(Opening.canvas(), 0, 0, W, H);   // (a replay closing, or a phase's title: over it all)
  }
  function download(blob, ext) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ((state.rec && $('title').textContent) || 'after action').replace(/[^\p{L}\p{N}_\- .]+/gu, '_').slice(0, 60) + (state.rec && !Plan.active() ? ' ' + fmtT(state.t - state.rec.start).replace(/:/g, '-') : '') + '.' + ext;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    setStatus('SAVED TO YOUR DOWNLOADS: ' + a.download.toUpperCase()); setTimeout(() => setStatus(), 3500);
  }
  async function picture() {
    if (!state.rec) return;
    const c = document.createElement('canvas');
    await Plan.asSeen(async () => {   // (a plan: without what its briefing keeps back)
      await new Promise((done) => requestAnimationFrame(() => {
        map.once('render', () => { mapCam = camKey(); drawOverlays(); catchMap(); done(); });
        map.triggerRepaint();
      }));
      c.width = cv.width; c.height = cv.height;
      compose(c.getContext('2d'), c.width, c.height);
    });
    // (toBlob waits for an idle moment, which a page drawing every frame hardly has: seconds)
    download(await (await fetch(c.toDataURL('image/png'))).blob(), 'png');
  }
  // A video: of the replay as you play it, until stopped; of a plan, presented by itself
  // from its first step to its last
  function startFilm() {
    const kind = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((k) => window.MediaRecorder && MediaRecorder.isTypeSupported(k));
    if (!kind) { setStatus('THIS BROWSER CAN\'T RECORD VIDEO'); setTimeout(() => setStatus(), 3000); return false; }
    const k = Math.min(1, 1920 / cv.width, 1080 / cv.height), c = document.createElement('canvas');
    c.width = Math.floor(cv.width * k / 2) * 2; c.height = Math.floor(cv.height * k / 2) * 2;
    const g = c.getContext('2d'), rec = new MediaRecorder(c.captureStream(30), { mimeType: kind, videoBitsPerSecond: 8e6 }), bits = [];
    const me = film = { c, g, rec, t0: performance.now(), last: 0 };
    rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
    rec.onstop = () => { if (bits.length) download(new Blob(bits, { type: kind.split(';')[0] }), /mp4/.test(kind) ? 'mp4' : 'webm'); };
    rec.onerror = () => { if (film === me) stopFilm(); setStatus('THE VIDEO STOPPED: THE BROWSER COULDN\'T GO ON WITH IT'); };
    map.triggerRepaint();
    rec.start(1000);
    $('filming').hidden = false; markView();
    return true;
  }
  function stopFilm() {
    if (!film) return;
    const f = film; film = null; $('filming').hidden = true; markView();
    if (f.rec.state !== 'inactive') f.rec.stop();
  }
  // mine: a plan's steps wait for you, not a clock
  let mineNow = false;
  async function toggleFilm(mine) {
    if (film) { stopFilm(); return; }
    mineNow = !!mine;
    if (!state.rec || !startFilm()) return;
    const me = film;
    if (Plan.active()) { await Plan.playThrough(() => film !== me, mine); if (film === me) stopFilm(); }
  }
  function filmFrame(now) {
    if (!film || now - film.last < 30) return;
    film.last = now;
    compose(film.g, film.c.width, film.c.height);
    const s = '● ' + fmtT((now - film.t0) / 1000) + ' · CLICK HERE' + (Plan.presenting() ? ' OR ESC' : '') + ' TO STOP';
    if ($('filming').textContent !== s) $('filming').textContent = s;
  }

  let lastFeed = '';
  function updateFeed() {
    const rec = state.rec, t = state.t;
    const recent = rec.kills.filter((k) => k.t <= t && t - k.t < 25 && sawKill(k)).slice(-5);
    const key = recent.map((k) => k.victim.id + k.t).join();
    if (key === lastFeed) return;
    lastFeed = key;
    const el = $('feed'); el.innerHTML = '';
    for (const k of recent) {
      const li = document.createElement('li');
      li.className = k.victim.disp === 'red' ? 'ally-kill' : 'kill';
      const gun = k.weapon && k.weapon.kind === 'shell';
      const by = !sawBy(k) ? 'SOMETHING UNSEEN' : k.shooter ? label(k.shooter) + (k.weapon ? ' (' + (gun ? 'GUNS' : label(k.weapon)) + ')' : '') : (k.weapon ? (gun ? 'GUNS' : label(k.weapon)) : k.victim.kind === 'air' || k.victim.kind === 'heli' ? 'NO HIT SEEN' : 'CAUSE UNKNOWN');
      const before = k.hitAt === null || k.hitAt === undefined ? 0 : Math.round(k.t - k.hitAt);
      li.innerHTML = '<span class="t"></span><span class="m"></span>';
      li.firstChild.textContent = fmtT(k.t - rec.start);
      li.lastChild.textContent = (k.victim.kind === 'air' || k.victim.kind === 'heli' ? 'SPLASH ' : 'DESTROYED ') + label(k.victim) +
        ' — ' + by + (k.likely ? ' · LIKELY' : before >= 3 ? ' · HIT ' + before + ' S BEFORE' : '') + (k.victim.ejectedAt != null ? ' · PILOT EJECTED' : '');
      el.appendChild(li);
    }
  }

  // One your side has lost sight of, or hasn't found: only what they'd know
  function unseenCard(el, o, q) {
    const off = o.destroyedAt !== null && o.destroyedAt <= state.t, told = off && sawLost(o), s = q.at === null || off ? null : ACMI.stateAt(o, Math.min(q.at, o.t1)), rows = [['STATUS', told ? 'DESTROYED OUT OF SIGHT' : off && q.at !== null ? 'OFF YOUR SIDE\'S MAP' : s ? 'LAST SEEN ' + fmtT(state.t - q.at) + ' AGO' : 'NOT SEEN BY YOUR SIDE']];
    if (s) { rows.push(['ALT', fmtAlt(s.alt) + ' THEN']); rows.push(['HDG', String(Math.round(s.hdg)).padStart(3, '0') + '° THEN']); if (terrainMap) rows.push(['GRID', Wire.gridRef(s.lon * Wire.DEG, s.lat * Wire.DEG)]); }
    el.innerHTML = '<div class="n"></div>' + rows.map(() => '<div><span class="k"></span><span class="v"></span></div>').join('');
    el.querySelector('.n').textContent = q.at !== null || told ? label(o).toUpperCase() : 'UNKNOWN';
    const ks = el.querySelectorAll('.k'), vs = el.querySelectorAll('.v');
    rows.forEach((r, i) => { ks[i].textContent = r[0]; vs[i].textContent = r[1]; });
  }
  function updateCard() {
    const o = state.selected, el = $('card');
    if (!o && state.group.length && state.rec) { groupCard(el); return; }
    if (!o) { el.hidden = true; return; }
    el.hidden = false;
    const gone = unseen(o, o.destroyedAt !== null && o.destroyedAt <= state.t ? Math.max(o.t0, o.destroyedAt - 0.1) : state.t);   // (hidden from your side)
    if (gone) { unseenCard(el, o, gone); return; }
    const s = ACMI.stateAt(o, state.t);
    const dead = o.destroyedAt !== null && o.destroyedAt <= state.t;
    const boom = (state.rec.blasts || []).find((b) => b.unit === o);   // (a plan's nuclear strike)
    const rows = [['TYPE', boom ? Blasts.yieldName(boom.kt) + ' · REACHES ' + fmtReach(boom.reach) : armKind(o) ? armKind(o) + ' · ' + o.name : ANY_NAME[o.name] ? 'ANY ' + ANY_NAME[o.name] : UNKNOWN_NAME[o.name] ? UNKNOWN_NAME[o.name] : shownName(o) ? o.name + ' · ' + (o.props.Type || o.kind) : (o.props.Type || o.kind)], ['PILOT', o.props.Pilot], ['GROUP', o.props.Group]];
    if (kramenka(o)) rows.push(['MAKER', 'KRAMENKA · UNDER LICENCE']);
    const v = (k) => { const x = ACMI.valueAt(o, k, state.t); return x === null || x === '' ? null : +x; };
    const next = o.pilot && o.pilot.lives[o.life];   // between lives: when they're back
    const back = next ? ' · BACK ' + fmtT(next.t0 - state.rec.start) : '';
    if (dead) rows.push(['STATUS', 'DESTROYED ' + (o.planTok ? 'AFTER STEP ' + (Math.floor((o.destroyedAt - state.rec.start) / Plan.STEP) + 1) : fmtT(o.destroyedAt - state.rec.start)) + (o.ejectedAt != null ? ' · EJECTED' : '') + back]);
    else if (s) {
      const tas = v('TAS'), mach = v('Mach'), agl = v('AGL'), aoa = v('AOA');
      if (boom) rows.push(['BURST', o.planTok.agl ? fmtAlt(o.planTok.agl) + ' UP' : 'ON THE GROUND']);
      else rows.push(['ALT', fmtAlt(s.alt) + (agl !== null ? '  (' + fmtAlt(agl) + ' AGL)' : '')]);
      if (!boom) rows.push(['SPD', fmtSpd(tas !== null ? tas : s.spd) + (mach !== null ? '  M' + mach.toFixed(2) : '')]);
      if (!boom) rows.push(['HDG', String(Math.round(s.hdg)).padStart(3, '0') + '°' + (aoa !== null ? '  AOA ' + aoa.toFixed(1) + '°' : '')]);
      if (terrainMap) rows.push(['GRID', Wire.gridRef(s.lon * Wire.DEG, s.lat * Wire.DEG)]);
      const off = markable(o) && Plan.offPlan(s.lon, s.lat, o.side);   // with a plan over the replay: how far from its nearest route
      if (off) rows.push(['PLAN', Tools.fmtLen(off.m) + ' FROM ' + off.name + '\'S ROUTE']);
      const some = (l) => label(l[0]) + (l.length > 1 ? ' + ' + (l.length - 1) + ' MORE' : '');
      const on = ACMI.locksAt(o, state.t).map((id) => state.rec.byId.get(id)).filter(Boolean);
      if (on.length) rows.push(['LOCK', some(on)]);
      const by = LOCKERS.has(o.kind) ? lockedBy(o, state.t) : [];
      if (by.length) rows.push(['THREAT', some(by)]);
      if (Tools.opts.radar && !state.rec.isPlan && LOCKERS.has(o.kind)) {   // with the radar ranges on: what it has found, and what has found it
        const f = finds(o, state.t), count = (l) => { const n = l.filter((x) => x.o.kind !== 'building'), r = n.filter((x) => x.how === 2).length; return [r && r + ' BY RADAR', n.length - r && (n.length - r) + ' BY EYE'].filter(Boolean).join(' · ') || 'NOTHING'; };
        rows.push(['SEES', count(f.sees)]); rows.push(['SEEN', count(f.by)]);
      }
    }
    else rows.push(['STATUS', state.t < o.t0 ? 'NOT YET IN · SPAWNS ' + fmtT(o.t0 - state.rec.start) : 'LEFT' + back]);
    // a weapon: who fired it, what it was after, and (once it's done) what it did
    if (o.kind === 'missile' || o.kind === 'bomb') {
      if (o.shooter && !unseen(o.shooter, Math.min(o.t0, o.shooter.t1))) rows.push(['FROM', label(o.shooter)]);
      if (o.target) rows.push(['AT', label(o.target)]);
      if (state.t >= o.t1) {
        const k = state.rec.kills.find((x) => x.weapon === o);
        rows.push(['RESULT', k ? 'HIT · ' + label(k.victim) + (k.victim !== o.target && o.target ? ' (NOT ITS TARGET)' : '') : 'NO KILL PUT DOWN TO IT']);
      }
    }
    // a pilot's kills count across all their lives so far; LOST is how many aircraft they've lost
    const p = o.pilot, mine = (k) => p ? k.shooter && k.shooter.pilot === p : k.shooter === o;
    const kills = state.rec.kills.filter((k) => mine(k) && k.t <= state.t && sawKill(k)).length;
    if (kills) rows.push(['KILLS', String(kills)]);
    // what they've fired so far, and how much of it a kill is put down to by now
    const fired = sighted() && theirs(o, state.t) ? [] : (state.rec.fired.get(p || o) || []).filter((f) => f.t <= state.t);
    if (fired.length) {
      const part = (l, n) => l.length ? l.length + ' ' + n + (l.length === 1 ? '' : 'S') + ' · ' + l.filter((f) => f.at <= state.t).length + ' HIT' : '';
      rows.push(['FIRED', ['MISSILE', 'ROCKET', 'BOMB'].map((n) => part(fired.filter((f) => f.what === n), n)).filter(Boolean).join(' / ')]);
    }
    if (p && p.lives.length > 1) {
      const lost = p.lives.filter((l) => l.destroyedAt !== null && l.destroyedAt <= state.t).length;
      rows.push(['LIFE', o.life + ' OF ' + p.lives.length + (lost ? ' · ' + lost + ' LOST' : '')]);
    }
    el.innerHTML = '<div class="n"></div>' + rows.filter((r) => r[1]).map(() => '<div><span class="k"></span><span class="v"></span></div>').join('') +
      (state.follow ? '<div class="lives"><button class="followbtn on" title="Let the camera go (Esc, or drag the map)">STOP FOLLOWING</button></div>' : '<div class="lives"><button class="followbtn" title="Keep the camera on it (F)">FOLLOW</button></div>');
    el.querySelector('.n').textContent = label(o).toUpperCase();
    const ks = el.querySelectorAll('.k'), vs = el.querySelectorAll('.v');
    rows.filter((r) => r[1]).forEach((r, i) => {
      ks[i].textContent = r[0]; vs[i].textContent = String(r[1]).toUpperCase();
      // PALA leaves the maker's plate on; the BDF paints over it
      if (r[0] === 'MAKER' && o.side === 'orange') { vs[i].insertAdjacentHTML('afterbegin', Emblems.html('kramenka', 'maker')); const m = vs[i].querySelector('.emb'); if (m) m.style.color = 'var(--' + (o.disp || o.side) + ')'; }
    });
    if (markable(o) && !isYou(o) && state.rec.you) {   // make them your wingman (or not)
      const k = memberOf(o), who = memberName(o);
      const w = document.createElement('div'); w.className = 'lives';
      const b = document.createElement('button'); b.className = 'wingbtn' + (wingman === k ? ' on' : '');
      b.textContent = wingman === k ? 'WINGMAN ✓' : 'MAKE WINGMAN';
      b.title = 'Keep a line from you to ' + who + ', with range, bearing and closure';
      const q = document.createElement('button'); q.className = 'sqbtn' + (squad.has(k) ? ' on' : '');
      q.textContent = squad.has(k) ? 'SQUADRON ✓' : 'SQUADRON';
      q.title = 'Mark ' + who + ' in the squadron\'s colour, ' + (o.pilot ? 'in every recording' : 'in this recording') + ' (or right-click them)';
      w.append(b, q);
      el.insertBefore(w, el.lastChild);
    }
    if (p && p.lives.length > 1) {   // one button a life: to the moment it spawned
      const bar = document.createElement('div'); bar.className = 'lives';
      for (const l of p.lives) {
        const b = document.createElement('button'); b.textContent = l.life;
        b.dataset.t = l.t0; b.className = (l === o ? 'on' : '') + (stateOf(l, state.t) === 'dead' ? ' lost' : '');
        b.title = 'Life ' + l.life + ': ' + l.name + ', in at ' + fmtT(l.t0 - state.rec.start) + (l.destroyedAt !== null ? ', lost at ' + fmtT(l.destroyedAt - state.rec.start) : '');
        bar.appendChild(b);
      }
      el.insertBefore(bar, el.lastChild);
    }
  }

  // the card is rebuilt as it plays, so its life buttons are heard on the card itself
  $('card').addEventListener('mousedown', (e) => {
    const b = e.target.closest('.lives button');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.classList.contains('grpframe')) frameGroup();
    else if (b.classList.contains('grpclear')) { clearGroup(); lastCard = -1; }
    else if (b.classList.contains('followbtn')) follows();
    else if (b.classList.contains('wingbtn')) toggleWingman(state.selected);
    else if (b.classList.contains('sqbtn')) toggleSquad(state.selected);
    else seek(+b.dataset.t + 0.1);
  });

  // Picking a unit follows it: the camera glides onto it, then keeps it in the middle
  // (dragging the map, or Esc, lets go). Something not in the air now, or gone, is
  // just shown where it last was.
  let followZoom = null, followAt = 0;
  function follows() { if (state.selected || state.group.length) { state.follow = !state.follow; followAt = 0; lastCard = -1; } }
  // how near to go to what's followed: the same stretch of ground across whatever the
  // screen's size (null: near enough already)
  function nearer() {
    const z = Math.log2(Math.max(0.7, Math.min(3, screenful())));
    return map.getZoom() < 10.5 + z ? 11.5 + z : null;
  }
  // While following, the wheel zooms about the aircraft (by the follow's own glide):
  // MapLibre's wheel zoom would close in on the pointer and then be pulled back
  let followWheel = false;
  function followMode() {
    const on = !!(state.follow && (state.selected || state.group.length));
    if (on === followWheel) return;
    followWheel = on;
    if (on) { map.scrollZoom.disable(); if (map.setCenterClampedToGround) map.setCenterClampedToGround(false); }
    else {
      map.scrollZoom.enable();
      // back to the ground under the middle (MapLibre's own, where it has the heights),
      // with the camera left exactly where it is, so letting go doesn't move the view
      if (draped && map.setCenterClampedToGround) {
        map.setCenterClampedToGround(true);
        try { map.transform.recalculateZoomAndCenter(map.terrain); map.triggerRepaint(); } catch (e) { /* it'll settle by itself */ }
      }
    }
  }
  // Turning and tilting with a right-drag (or Ctrl+left) is done here, not by MapLibre,
  // whose rates are fixed when the map is made: this way they follow the sensitivity
  // setting. Side to side turns, up and down tilts, half a degree a pixel for both, the
  // same wherever the pointer is. (MapLibre's own swings the map round the middle of the
  // screen: slower the further out you are, and the other way above it.) While following,
  // the turn goes into the follow's own camera move, about the aircraft, so nothing cuts it.
  let turning = null, turnBy = { bearing: 0, pitch: 0 };
  map.dragRotate.disable();
  map.getCanvasContainer().addEventListener('mousedown', (e) => {
    if (!(e.button === 2 || (e.button === 0 && e.ctrlKey))) return;
    if (e.button === 2 && window.Plan && Plan.turnsUnit(e)) return;   // a planned unit right-dragged: it turns, not the map
    turning = { x: e.clientX, y: e.clientY };
    tilt = null;   // a look's tilt glide gives way to your hand
    e.preventDefault(); e.stopPropagation();
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!turning) return;
    const k = 0.5 * state.sensitivity;
    const db = (e.clientX - turning.x) * k, dp = look.flat ? 0 : (turning.y - e.clientY) * k;   // (a flat look stays straight down)
    turning = { x: e.clientX, y: e.clientY };
    if (followWheel) { turnBy.bearing += db; turnBy.pitch += dp; return; }
    map.jumpTo({ bearing: map.getBearing() + db, pitch: Math.max(0, Math.min(map.getMaxPitch(), map.getPitch() + dp)) });
  });
  window.addEventListener('mouseup', () => { turning = null; });
  // a right-click that didn't turn the camera marks the unit under it as squadron
  let rightAt = null;
  map.getCanvasContainer().addEventListener('mousedown', (e) => { if (e.button === 2) rightAt = { x: e.clientX, y: e.clientY }; }, true);
  // the middle button drags the map along, whatever tool is in use (and not the browser's
  // autoscroll)
  let midAt = null;
  map.getCanvasContainer().addEventListener('mousedown', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    midAt = { x: e.clientX, y: e.clientY };
    map.getCanvas().style.cursor = 'grabbing';
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!midAt) return;
    if (!(e.buttons & 4)) { midAt = null; map.getCanvas().style.cursor = ''; return; }
    map.panBy([midAt.x - e.clientX, midAt.y - e.clientY], { duration: 0 });
    midAt = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 1 && midAt) { midAt = null; map.getCanvas().style.cursor = ''; } });
  // a unit double-clicked: its squadron picked as a group (see squadOf)
  map.getCanvasContainer().addEventListener('dblclick', (e) => {
    const o = state.rec && unitAt(e);
    if (o && pickSquad(o)) { e.preventDefault(); e.stopPropagation(); }   // (and the map doesn't zoom)
  }, true);
  map.getCanvasContainer().addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
  map.getCanvasContainer().addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!rightAt || Math.hypot(e.clientX - rightAt.x, e.clientY - rightAt.y) > 5) return;
    const o = unitAt(e);
    if (o) toggleSquad(o);
  });

  // Camera sensitivity (in the ? panel): the turn above, and the wheel's zoom
  state.sensitivity = store.get('sensitivity', 0.7);
  function setSensitivity(v) {
    state.sensitivity = Math.max(0.2, Math.min(2, +v || 0.7));
    store.set('sensitivity', state.sensitivity);
    map.scrollZoom.setWheelZoomRate(state.sensitivity / 450);
    map.scrollZoom.setZoomRate(state.sensitivity / 100);
    const el = $('sens'), out = $('sens-v');
    if (el && +el.value !== state.sensitivity) el.value = state.sensitivity;
    if (out) out.textContent = Math.round(state.sensitivity * 100) + '%';
  }
  setSensitivity(state.sensitivity);
  if ($('sens')) $('sens').oninput = (e) => setSensitivity(e.target.value);
  map.getCanvasContainer().addEventListener('wheel', (e) => {
    if (!followWheel) return;
    if (window.EMBED && Embed.passes(e)) { map.cooperativeGestures.notifyGestureBlocked('wheel_zoom', e); return; }   // (the page's to scroll)
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const from = followZoom !== null ? followZoom : map.getZoom();
    followZoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), from - px / 450 * state.sensitivity));
  }, { passive: false });
  // ---------- a group: units boxed with the Select tool (Z) ----------
  // Kept by pilot for players (so through their respawns), by the object for AI.
  state.group = [];
  let groupKeys = new Set();
  const GROUPABLE = new Set(['air', 'heli', 'ground', 'sea']);
  const gkey = (o) => o.pilot || o;
  const groupable = (o) => GROUPABLE.has(o.kind) || (o.kind === 'building' && !!o.planTok);   // (a plan's buildings too)
  function setGroup(list) {
    const keys = [], seen = new Set();
    for (const o of list) { const k = gkey(o); if (!seen.has(k)) { seen.add(k); keys.push(k); } }
    if (keys.length === 1) { const k = keys[0]; select(k.lives ? lifeAt(k, state.t) : k, false); return; }   // one: just pick it
    state.group = keys; groupKeys = seen;
    if (keys.length) { state.selected = null; state.follow = false; }
    tickFor = undefined; lastCard = -1; rosterKey = '';
    if (keys.length) { setStatus(keys.length + ' IN THE GROUP' + (state.rec && state.rec.isPlan ? ' · DRAG ONE TO MOVE THEM ALL' : ' · SHIFT , . STEPS THEIR KILLS') + ' · CLEAR LETS GO'); setTimeout(() => setStatus(), 3000); }
  }
  // Squadrons, loosely: units of a side whose callsigns share a name before a number
  // (COBRA 1, COBRA 2), in a recording or a plan
  function squadOf(o) {
    const cs = String(o.props.CallSign || (o.planTok && o.planTok.label) || '').trim();
    const m = /^(.*?\D)[\s-]*\d+$/.exec(cs);
    return m && groupable(o) ? m[1].replace(/[\s-]+$/, '').toUpperCase() : null;
  }
  // every squadron with a unit up now: [{ name, side, units }], by side then name
  function squadrons() {
    const by = new Map(), t = state.t;
    for (const o of state.rec ? state.rec.squaddies : []) {
      const n = squadOf(o); if (!n || !knownAt(o, t)) continue;
      const k = o.side + '|' + n;
      if (!by.has(k)) by.set(k, { name: n, side: o.side, units: [] });
      by.get(k).units.push(o);
    }
    return [...by.values()].filter((q) => q.units.length > 1).sort((a, b) => (a.side + a.name).localeCompare(b.side + b.name));
  }
  // the group, if it's one squadron whole: its name
  function groupSquad() {
    const lives = state.group.map((k) => (k.lives ? lifeAt(k, state.t) : k)).filter(Boolean);
    const n = lives.length > 1 && squadOf(lives[0]);
    return n && lives.every((o) => squadOf(o) === n && o.side === lives[0].side) ? n : null;
  }
  // every unit of the picked squadron, whether or not it's up now: [] with none picked
  function squadUnits() {
    const n = groupSquad(); if (!n) return [];
    const k = state.group.map((x) => (x.lives ? lifeAt(x, state.t) : x)).find(Boolean);
    return state.rec.squaddies.filter((o) => o.side === k.side && squadOf(o) === n);
  }
  // pick a unit's squadron as a group
  function pickSquad(o) {
    const n = squadOf(o); if (!n) return false;
    const q = squadrons().find((x) => x.name === n && x.side === o.side);
    if (!q) return false;
    const was = state.follow;
    setGroup(q.units); state.follow = was; followAt = 0;
    setStatus('SQUADRON ' + n + ' · ' + q.units.length + ' · F FOLLOWS THEM · TAB THE NEXT'); setTimeout(() => setStatus(), 3000);
    return true;
  }
  // ...or let go of, if it's the one that's picked: a click on one of its units, in somebody else's page (embed.js)
  function tapSquad(o) {
    const n = squadOf(o), k = state.group.length && state.group[0], one = k && (k.lives ? lifeAt(k, state.t) : k);
    const on = !!n && groupSquad() === n && !!one && one.side === o.side;
    if (on) { clearGroup(); select(null); } else if (!pickSquad(o)) return false;
    updateSquads(); return true;
  }
  // the next (or last) squadron, followed: the camera keeps to the middle of them
  function nextSquad(back) {
    const qs = squadrons(); if (!qs.length) { setStatus('NO SQUADRONS: CALLSIGNS LIKE COBRA 1, COBRA 2 MAKE ONE'); setTimeout(() => setStatus(), 3000); return; }
    const cur = groupSquad(), side = state.group.length ? (state.group[0].lives ? lifeAt(state.group[0], state.t) || {} : state.group[0]).side : null;
    let i = qs.findIndex((q) => q.name === cur && q.side === side);
    i = i < 0 ? (back ? qs.length - 1 : 0) : (i + (back ? qs.length - 1 : 1)) % qs.length;
    setGroup(qs[i].units);
    state.follow = true; followAt = 0;
    followZoom = nearer();
    setStatus('FOLLOWING SQUADRON ' + qs[i].name + ' · ' + (i + 1) + ' OF ' + qs.length + ' · TAB THE NEXT · ESC STOPS'); setTimeout(() => setStatus(), 3000);
  }
  // where the camera follows: the picked unit, or the middle of the group's units up now
  function followTarget() {
    if (state.selected) return knownAt(state.selected, state.t);
    let lon = 0, lat = 0, alt = 0, n = 0;
    for (const k of state.group) {
      const o = k.lives ? lifeAt(k, state.t) : k, st = o && knownAt(o, state.t);
      if (st) { lon += st.lon; lat += st.lat; alt += st.alt; n++; }
    }
    return n ? { lon: lon / n, lat: lat / n, alt: alt / n } : null;
  }
  // the camera straight onto it, without the glide
  function snapFollow() {
    const s = state.follow && followTarget();
    if (!s) return;
    const to = { center: [s.lon, s.lat] };
    if (map.getCenterElevation) to.elevation = Math.max(s.alt, relief && terrainMap ? Wire.heightAt(relief, terrainMap, s.lon, s.lat) : 0, 0) * heightE();
    if (followZoom !== null) { to.zoom = followZoom; followZoom = null; }
    map.jumpTo(to); followAt = performance.now();
  }
  // The squadron list, always up (presenting too): click one to pick it and follow the
  // middle of it; click it again to let go
  const squadsEl = document.createElement('div'); squadsEl.id = 'squads'; squadsEl.className = 'panel'; squadsEl.hidden = true;
  document.body.appendChild(squadsEl);
  let squadsKey = '', squadsList = [];
  // Looking round after a briefing, everything's in the list: a unit in no squadron by its own name, or with the others of its kind
  function everyone() {
    const by = new Map();
    for (const o of state.rec.objects) {
      if (!groupable(o) || !knownAt(o, state.t)) continue;
      const n = squadOf(o) || String(o.props.CallSign || '').trim().toUpperCase() || String(shownName(o) || o.name || '').toUpperCase(), k = o.side + '|' + n;
      if (!by.has(k)) by.set(k, { name: n, side: o.side, units: [] });
      by.get(k).units.push(o);
    }
    const far = (q) => (q.side === state.rec.friendly ? 0 : 1);   // (its own side's first)
    return [...by.values()].sort((a, b) => far(a) - far(b) || (a.side + a.name).localeCompare(b.side + b.name));
  }
  const roaming = () => !!state.rec && Plan.roaming();
  const isPicked = (q) => { const l = state.selected ? [state.selected] : state.group; return l.length === q.units.length && q.units.every((o) => l.includes(gkey(o)) || l.includes(o)); };
  // one of them picked out and looked at, or let go of
  function pickRow(q, there) {
    if (isPicked(q)) { clearGroup(); select(null); updateSquads(); return; }
    Tools.unlight(); setGroup(q.units); state.follow = false; if (!there) frameGroup(q.units); updateSquads();
  }
  function tapRow(o) { const q = everyone().find((r) => r.units.includes(o)); if (q) pickRow(q, true); }
  function updateSquads() {
    const free = roaming(), qs = !state.rec ? [] : free ? everyone() : squadrons();
    const key = (free ? 'all|' : '') + (state.rec ? state.rec.friendly : '') + '|' + state.look + '|' + qs.map((q) => q.side + q.name + q.units.length).join('|');   // (their colours: the side it's seen from, and the look)
    squadsList = qs;   // (always: a plan's edit makes its units anew, though the names are the same)
    if (key !== squadsKey) {
      squadsKey = key;
      squadsEl.hidden = !qs.length;
      squadsEl.innerHTML = '<div class="sqtop">' + (free ? 'SQUADRONS AND UNITS' : 'SQUADRONS · TAB') + '</div>' + qs.map((q, i) => '<button data-i="' + i + '" title="Pick ' + esc(q.name) + ' and follow the middle of them (again to let go)"><i></i><span></span><small>' + q.units.length + '</small></button>').join('');
      qs.forEach((q, i) => { const b = squadsEl.querySelector('[data-i="' + i + '"]'); b.querySelector('span').textContent = q.name; b.querySelector('i').style.background = sideColor(q.units[0]); });
      document.body.style.setProperty('--squads-h', (squadsEl.hidden ? 0 : squadsEl.offsetHeight + 10) + 'px');
    }
    const cur = groupSquad(), side = cur && (state.group[0].lives ? lifeAt(state.group[0], state.t) || {} : state.group[0]).side;
    squadsList.forEach((q, i) => {   // the picked one's mark in the colour its units are drawn in
      const b = squadsEl.querySelector('[data-i="' + i + '"]'), on = free ? isPicked(q) : q.name === cur && q.side === side;
      b.classList.toggle('on', on);
      b.querySelector('i').style.background = on ? COLOR.squad : sideColor(q.units[0]);
    });
  }
  squadsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const q = squadsList[+b.dataset.i]; if (!q) return;
    if (roaming()) { pickRow(q); return; }
    if (b.classList.contains('on')) { clearGroup(); select(null); updateSquads(); return; }
    setGroup(q.units);
    state.follow = true; followAt = 0; followZoom = nearer(); lastCard = -1;
    updateSquads();
  });
  function clearGroup() { if (state.group.length) { state.group = []; groupKeys = new Set(); tickFor = undefined; rosterKey = ''; lastCard = -1; } }
  // Everything drawn inside a box on the screen (add: to the group, or the picked unit)
  function selectBox(x0, y0, x1, y1, add) {
    const inside = shown.filter((s) => groupable(s.o) && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1).map((s) => s.o);
    const base = add ? state.group.map((k) => (k.lives ? lifeAt(k, state.t) : k)).concat(state.selected ? [state.selected] : []) : [];
    if (!inside.length && !add) { clearGroup(); select(null); return; }
    setGroup(base.concat(inside));
  }
  function toggleGroup(o) {
    if (!groupable(o)) return;
    const k = gkey(o), cur = state.group.slice();
    if (state.selected && !cur.includes(gkey(state.selected))) cur.push(gkey(state.selected));
    const i = cur.indexOf(k);
    if (i >= 0) cur.splice(i, 1); else cur.push(k);
    setGroup(cur.map((x) => (x.lives ? lifeAt(x, state.t) : x)).filter(Boolean));
    if (!state.group.length && !state.selected) select(null);
  }
  // room for the lists at the sides, in a window of any size
  const roomy = () => { const w = innerWidth, h = innerHeight; return w <= 900 ? { top: h * 0.2, bottom: h * 0.25, left: w * 0.12, right: w * 0.12 } : { top: 110, bottom: 110, left: 420, right: 280 }; };
  function frameGroup(list = state.group) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const k of list) {
      const o = k.lives ? lifeAt(k, state.t) : k, st = o && (knownAt(o, state.t) || (!unseen(o, state.t) && lastState(o)));
      if (!st) continue;
      w = Math.min(w, st.lon); e = Math.max(e, st.lon); s = Math.min(s, st.lat); n = Math.max(n, st.lat);
    }
    if (w > e) return;
    const pad = 1500 / Wire.DEG;   // at least a few km round them
    map.fitBounds([[w - pad, s - pad], [e + pad, n + pad]], { padding: roaming() ? roomy() : narrow() ? NARROW : { top: 110, bottom: 120, left: 300, right: 280 }, duration: 700, maxZoom: roaming() ? 11 : 13, pitch: map.getPitch(), bearing: map.getBearing() });
  }
  // The group's card: what's in it, how it's doing, and what it's done so far
  function groupCard(el) {
    const t = state.t, rec = state.rec, lives = state.group.map((k) => (k.lives ? lifeAt(k, t) : k)).filter(Boolean);
    const up = lives.filter((o) => stateOf(o, t) === 'up').length;
    const lost = killsOf(rec).filter((k) => k.t <= t && groupKeys.has(gkey(k.victim))).length;
    const kills = killsOf(rec).filter((k) => k.t <= t && k.shooter && groupKeys.has(gkey(k.shooter)));
    const air = kills.filter((k) => k.victim.kind === 'air' || k.victim.kind === 'heli').length;
    const types = new Map();
    for (const o of lives) { const n = (shownName(o) || String(o.name).replace(/_/g, ' ')).toUpperCase(); types.set(n, (types.get(n) || 0) + 1); }
    const sides = new Map();
    for (const o of lives) { const c = String(Emblems.short(Emblems.ofSide(o.side)) || o.props.Color || '—').toUpperCase(); sides.set(c, (sides.get(c) || 0) + 1); }
    const fired = [];
    for (const k of state.group) for (const f of rec.fired.get(k) || []) if (f.t <= t) fired.push(f);
    const rows = [['UP', up + ' OF ' + lives.length + (lost ? ' · ' + lost + ' LOST' : '')], ['SIDE', [...sides].map(([c, n]) => c + ' ' + n).join(' · ')]];
    if (kills.length) rows.push(['KILLS', kills.length + (air ? ' · ' + air + ' AIR' : '')]);
    if (fired.length) rows.push(['FIRED', fired.length + ' · ' + fired.filter((f) => f.at <= t).length + ' HIT']);
    const list = [...types].sort((a, b) => b[1] - a[1]);
    el.hidden = false;
    el.innerHTML = '<div class="n"></div>' + rows.map(() => '<div><span class="k"></span><span class="v"></span></div>').join('') +
      '<div class="types"></div><div class="lives"><button class="grpframe" title="Bring them all into view">FRAME</button><button class="grpclear" title="Let go of the group (Esc)">CLEAR</button></div>' +
      (rec.isPlan ? '' : '<div class="k wide">SHIFT , . STEPS THEIR KILLS</div>') +
      (state.follow ? '<div class="lives"><button class="followbtn on" title="Let the camera go (Esc, or drag the map)">STOP FOLLOWING</button></div>' : '<div class="lives"><button class="followbtn" title="Keep the camera on the middle of them (F)">FOLLOW</button></div>');
    const sq = groupSquad();
    el.querySelector('.n').textContent = (sq ? 'SQUADRON ' + sq : 'GROUP') + ' · ' + lives.length;
    const ks = el.querySelectorAll('.k'), vs = el.querySelectorAll('.v');
    rows.forEach((r, i) => { ks[i].textContent = r[0]; vs[i].textContent = r[1]; });
    const ty = el.querySelector('.types');
    for (const [n, c] of list.slice(0, 8)) { const d = document.createElement('div'); d.textContent = (c > 1 ? c + ' × ' : '') + n; ty.appendChild(d); }
    if (list.length > 8) { const d = document.createElement('div'); d.textContent = '+ ' + (list.length - 8) + ' MORE TYPES'; ty.appendChild(d); }
  }

  function select(o, follow) {
    clearGroup();
    state.selected = o;
    state.follow = !!(o && follow && knownAt(o, state.t));
    // From the whole map, close in on it too
    followZoom = state.follow ? nearer() : null;
    followAt = 0;
    if (o && follow && !state.follow) {
      const s = unseen(o, state.t) ? knownAt(o, state.t) : lastState(o);
      if (s) map.easeTo({ center: [s.lon, s.lat], duration: 600 });
    }
    lastCard = -1;
  }

  // ---------- camera ----------
  const narrow = () => innerWidth <= 720, NARROW = { top: 110, bottom: 140, left: 70, right: 30 };   // a phone's (as app.css has it)
  function frame(animate) {
    if (!state.rec) return;
    map.fitBounds(state.rec.bounds, { padding: window.EMBED ? { top: innerHeight * 0.12, bottom: innerHeight * 0.2, left: innerWidth * 0.05, right: innerWidth * 0.05 } : narrow() ? NARROW : { top: 90, bottom: 120, left: 60, right: 280 }, pitch: state.tilt && !look.flat ? look.pitch : 0, bearing: look.bearing || 0, duration: animate ? 800 : 0, maxZoom: 13 });
  }

  // ---------- the loop ----------
  let lastNow = performance.now(), lastCard = -1, lastUi = 0;
  // aar.perf = {} in the console times each part of a frame: total ms, count, worst
  function timed(k, f) {
    const p = window.aar && window.aar.perf;
    if (!p) return f();
    const a = performance.now(), r = f(), d = performance.now() - a, e = p[k] || (p[k] = [0, 0, 0]);
    e[0] += d; e[1]++; if (d > e[2]) e[2] = d;
    return r;
  }
  // Bloom, as in the Briefing Theatre: the units copied at a quarter of the size into a
  // canvas that CSS blurs and adds over them (taken in draw(), before the labels).
  // Nothing to copy in a look without it
  function bloom() {
    const on = (look.fx.bloom || 0) > 0, bw = Math.ceil(innerWidth / 4), bh = Math.ceil(innerHeight / 4);
    if (!on) { if (bcv.width > 1) bcv.width = bcv.height = 1; return; }
    if (bcv.width !== bw || bcv.height !== bh) { bcv.width = bw; bcv.height = bh; }
    bctx.clearRect(0, 0, bw, bh);
    bctx.drawImage(cv, 0, 0, bw, bh);
  }
  // The ground, the units and the rest over the map, with the camera as it is now
  let drawnCam = '', mapCam = '', mapDrewAt = -1e9;
  function camKey() { const c = map.getCenter(); return c.lng + ',' + c.lat + ',' + map.getZoom() + ',' + map.getBearing() + ',' + map.getPitch(); }
  function drawOverlays() {
    drawnCam = camKey(); drawnT = state.t;
    timed('ground', drawGround);
    timed('draw', draw);
    if (Opening.on()) timed('opening', Opening.over); else Opening.drawTitle();
  }
  // In MapLibre's own frame, whenever its camera is somewhere we haven't drawn, or the
  // recording has played on: the picture and everything over it move together. (Between
  // notches of the wheel, and for a moment after the last, it draws with its camera still)
  map.on('render', () => {
    mapDrewAt = performance.now(); mapCam = camKey();
    if (mapCam !== drawnCam || state.t !== drawnT) drawOverlays();
  });
  // With nothing moving (paused, the camera still, no hand on the mouse or keys) the
  // picture is the same frame after frame, so it's drawn five times a second, not at
  // the screen's own rate: that still picks up anything that arrives by itself (the
  // heights, a font). Any input, a change of time, lightning, or a video being taken: every frame
  const IDLE = 200;
  let awake = 0, drawnAt = -1e9, drawnT = NaN, drawnRec = null, drawnLift = 0;
  const lift = () => (map.getCenterElevation ? map.getCenterElevation() : 0);   // (the camera's height, which camKey leaves out)
  for (const e of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'wheel', 'keydown', 'keyup', 'click', 'input', 'change', 'resize', 'drop', 'focus']) addEventListener(e, () => { awake = performance.now() + 500; }, { capture: true, passive: true });
  function still(now) {
    return now > awake && now - drawnAt < IDLE && state.t === drawnT && state.rec === drawnRec && !state.playing && !film && (!Opening.on() || Opening.waiting()) && !Opening.arriving() && !Opening.titled() && mapCam === drawnCam && lift() === drawnLift && !flashing();
  }
  // Played to its end, a replay closes in the look's own way (opening.js), with what each side
  // lost. Not if you'd only just gone there to look at something; CARCOSA has an end of its own
  let closed = null;   // the replay whose closing it is
  let watched = 0;   // seconds it's been playing since you last moved it
  state.closing = store.get('closing', true); state.weather = store.get('weather', true);
  function toggleWeather() { state.weather = !state.weather; store.set('weather', state.weather); map.triggerRepaint(); }
  function toggleClosing() { state.closing = !state.closing; store.set('closing', state.closing); }
  function close(rec) {
    if (!state.closing || watched < 3 || rec.isPlan || look.play || window.EMBED || state.demo || state.touring || scrubbing || Opening.on() || !$('picker').hidden || !$('debrief').hidden) return;
    const R = result(rec), me = film;
    if (R.sides.length) closed = rec, Opening.start({ title: R.title, cover: true, result: R, film: !!film, done: (over) => { closed = null; if (over && me && film === me) stopFilm(); } });   // (a video ends with it)
  }
  // { title, map, long, sides: [{ side, name, badge, col, lost: { air, sea, land }, all, left }], alive: the units still there }: yours first
  function result(rec) {
    const by = new Map(), alive = new Set();
    // with only what your side saw shown, it counts only the losses they'd know of, and what they know is there
    const known = (o, t) => { const q = unseen(o, t); return !q || q.at !== null; };
    for (const o of rec.objects) {
      const k = o.kind === 'air' || o.kind === 'heli' ? 'air' : o.kind === 'sea' ? 'sea' : o.kind === 'ground' || o.kind === 'building' ? 'land' : null;
      if (!k || !o.side) continue;
      let s = by.get(o.side);
      if (!s) by.set(o.side, s = { side: o.side, name: sideName(rec, o.side), badge: Emblems.ofSide(o.side), col: COLOR[o.disp || o.side] || COLOR.neutral, lost: { air: 0, sea: 0, land: 0 }, all: 0, left: 0 });
      if (o.destroyedAt !== null && o.destroyedAt <= rec.end) { if (sawLost(o)) { s.lost[k]++; s.all++; } } else if (o.t1 >= rec.end - 1 && known(o, Math.min(rec.end, o.t1))) { s.left++; alive.add(o); }
    }
    const sides = [...by.values()].filter((s) => s.side !== 'neutral' || s.all).sort((a, b) => SIDE_ORDER.indexOf(a.side) - SIDE_ORDER.indexOf(b.side));
    if (rec.player) sides.sort((a, b) => (b.side === rec.player.side) - (a.side === rec.player.side));
    return { title: String(rec.title || 'REPLAY').toUpperCase().slice(0, 40), map: String((terrainMap && terrainMap.name) || '').toUpperCase(), long: fmtT(rec.end - rec.start), sides: sides.slice(0, 3), alive };
  }
  // One that goes wrong is told in the console, once, and the next goes on: the loop stopping
  // would leave the screen as it was, drawn only when the map moves
  let wrong = '';
  function safely(f) { try { return f(); } catch (e) { const s = String((e && e.stack) || e); if (s !== wrong) { wrong = s; console.error('A frame went wrong:', e); } } }
  function tick(now) { safely(() => beat(now)); requestAnimationFrame(tick); }
  function beat(now) {
    const before = lastNow, dt = Math.min(1, (now - lastNow) / 1000);   // keeps real time on a slow frame, without leaping after a hidden tab
    lastNow = now;
    const rec = state.rec;
    if (rec && state.playing && rec.live && state.live) { liveStep(rec, dt); watched += dt; }
    else if (rec && state.playing) {
      state.t += dt * (look.play && Carcosa.closing(rec, state.t) ? Math.min(1, SPEEDS[state.speedIdx]) : SPEEDS[state.speedIdx]);
      watched += dt;
      if (rec.live) { if (state.t >= rec.end - LAG) goLive(); }   // (caught up)
      else if (state.t >= rec.end) { state.t = rec.end; setPlaying(false); close(rec); }
    }
    if (rec && look.play && !film && !window.EMBED && !scrubbing && !Opening.on() && $('picker').hidden && Carcosa.reopens(rec, state.t)) {   // (a second night: the bill's up first, and the replay waits for it)
      const on = state.playing; setPlaying(false);
      Opening.start({ title: rec.title, scene: 'carcosa.again', cover: true, bill: Carcosa.held(rec), done: () => { if (on && state.rec === rec) setPlaying(true); } });
    }
    if (closed && rec !== closed) Opening.stop();   // (another's been opened under it)
    stepTilt(now);
    Opening.step(now);
    // A picked pilot stays picked through a respawn (and following them goes on to
    // the new aircraft); scrub back and it's their earlier life again.
    if (rec && state.selected && state.selected.pilot) {
      const cur = lifeAt(state.selected.pilot, state.t);
      if (cur !== state.selected) { state.selected = cur; lastCard = -1; followAt = 0; }
    }
    followMode();
    if (rec && state.follow && (state.selected || state.group.length) && !state.gliding && !state.touring && !Opening.on() && !userMoving()) {   // (nor while a briefing's camera looks round at what's new)
      const s = followTarget();
      if (s) {   // a glide onto it over about a quarter of a second, then right with it
        const dt = Math.min(1, (now - (followAt || now)) / 1000), k = followAt ? 1 - Math.exp(-dt / 0.25) : 0.2;
        const c = map.getCenter(), z = map.getZoom(), to = { center: [c.lng + (s.lon - c.lng) * k, c.lat + (s.lat - c.lat) * k] };
        // the camera turns and zooms about the aircraft itself, at its height (as drawn),
        // not the ground under it: so zooming in or out leaves it where it is on screen
        const want = Math.max(s.alt, relief && terrainMap ? Wire.heightAt(relief, terrainMap, s.lon, s.lat) : 0, 0) * heightE();
        if (map.getCenterElevation) to.elevation = map.getCenterElevation() + (want - map.getCenterElevation()) * k;
        if (followZoom !== null) { to.zoom = z + (followZoom - z) * k; if (Math.abs(followZoom - to.zoom) < 0.01) followZoom = null; }
        if (turnBy.bearing || turnBy.pitch) {
          to.bearing = map.getBearing() + turnBy.bearing;
          to.pitch = Math.max(0, Math.min(map.getMaxPitch(), map.getPitch() + turnBy.pitch));
          turnBy = { bearing: 0, pitch: 0 };
          tilt = null;   // a look's tilt glide gives way to your hand
        }
        map.jumpTo(to);
      }
      followAt = now;
    }
    // The map's picture and what's drawn over it must show the same camera. While the
    // map moves (a drag, a zoom, a glide) MapLibre moves its camera in its own frame,
    // after this has run; and a camera moved here (following, a tilt) it only draws in
    // the next frame. Either way the drawing waits for MapLibre's (see 'render' below):
    // here, only with the camera where the map last drew it, and the map not drawing (it
    // hasn't since the last frame: a button held still, say)
    if (camKey() === mapCam && !(map.isMoving() && mapDrewAt >= before) && !still(now)) { drawnAt = now; drawnRec = rec; drawnLift = lift(); safely(drawOverlays); }   // (the panels still have their turn)
    filmFrame(now);
    safely(lookOut);
    if (rec && now - lastUi > 100) {   // the panels change ten times a second at most
      lastUi = now;
      updateSquads(); showBook(); markLive();
      const len = rec.end - rec.start || 1;
      if (!scrubbing) $('scrub').value = Math.round((state.t - rec.start) / len * 1000);
      $('elapsed').textContent = fmtT(state.t - rec.start);
      $('zulu').textContent = zulu(state.t);
      timed('roster', updateRoster); timed('feed', updateFeed); markTicks(); Plan.sync(); if (!$('views').hidden || !viewMarked) markView();
      if (!$('debrief').hidden && Math.floor(state.t) !== debriefAt) updateDebrief();
      const ck = Math.floor(state.t * 4) + (Tools.opts.radar ? 0.5 : 0);
      if (ck !== lastCard) { lastCard = ck; timed('card', updateCard); }
    }
  }
  requestAnimationFrame(tick);

  function setPlaying(p) {
    if (p && state.rec && state.t >= state.rec.end && !state.rec.live) state.t = state.rec.start;
    if (!p) state.live = false;
    state.playing = p && !!state.rec;
    $('play').textContent = state.playing ? '❚❚' : '▶';
  }
  function seek(t) {
    if (!state.rec) return;
    if (state.rec.live && state.playing && t >= state.rec.end - LAG) { watched = 0; if (!state.live) goLive(); return; }
    state.live = false;
    state.t = Math.max(state.rec.start, Math.min(state.rec.end, t)); watched = 0;
    lastCard = -1;
  }
  // ---------- the debrief (Q): every pilot's score up to now ----------
  let debriefAt = null;
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function toggleDebrief() {
    if (!state.rec) return;
    $('debrief').hidden = !$('debrief').hidden;
    if (!$('debrief').hidden) { onlyOpen('debrief'); updateDebrief(); }
    markView();
  }
  // what a side's called: as the recording has it, or BDF and PALA (not the game's colour
  // names). Looked up once: in a long game that doesn't say, it's every object searched
  function sideName(rec, side) {
    const names = rec.sideNames || (rec.sideNames = {});
    if (!names[side]) {
      const o = rec.objects.find((x) => x.side === side && x.props.Coalition);
      names[side] = ((o && o.props.Coalition) || Emblems.short(Emblems.ofSide(side)) || side).toUpperCase();
    }
    return names[side];
  }
  function updateDebrief() {
    const rec = state.rec, t = state.t, el = $('debrief');
    debriefAt = Math.floor(t);
    const air = (o) => o.kind === 'air' || o.kind === 'heli';
    const seen = killsOf(rec), met = (p) => p.lives.some((l) => l.t0 <= t && (!theirs(l, l.t0) || !unseen(l, Math.min(t, l.t1)) || unseen(l, Math.min(t, l.t1)).at !== null));
    const rows = [...rec.pilots.values()].filter((p) => !sighted() || met(p)).map((p) => {
      const ks = seen.filter((k) => k.t <= t && k.shooter && k.shooter.pilot === p && k.victim.pilot !== p);
      const o = lifeAt(p, t), known = !sighted() || !theirs(o, t);   // (what the enemy fired, and lost out of sight, your side can't count)
      const fired = known ? (rec.fired.get(p) || []).filter((f) => f.t <= t) : [];
      return {
        p, o, side: o.side,
        air: ks.filter((k) => air(k.victim)).length, ground: ks.filter((k) => !air(k.victim)).length,
        lost: p.lives.filter((l) => l.destroyedAt !== null && l.destroyedAt <= t && (known || !unseen(l, l.destroyedAt - 0.1))).length,
        fired: fired.length, hit: fired.filter((f) => f.at <= t).length,
      };
    });
    const sides = SIDE_ORDER.filter((s) => rows.some((r) => r.side === s));
    if (rec.player) sides.sort((a, b) => (b === rec.player.side) - (a === rec.player.side));
    const n = (v) => v ? String(v) : '<span class="none">·</span>';
    let html = '<h2>DEBRIEF</h2><div class="when">SO FAR: ' + fmtT(t - rec.start) + ' OF ' + fmtT(rec.end - rec.start) + ' · Q OR ESC TO CLOSE</div>' +
      '<table><tr><th>PILOT</th><th>AIR KILLS</th><th>GROUND KILLS</th><th>LOST</th><th>FIRED</th><th>HIT</th><th>HIT RATE</th></tr>';
    for (const side of sides) {
      const rs = rows.filter((r) => r.side === side).sort((a, b) => (b.air + b.ground) - (a.air + a.ground) || a.lost - b.lost || a.p.name.localeCompare(b.p.name));
      html += '<tr class="side"><td colspan="7">' + esc(sideName(rec, side)) + '</td></tr>';
      for (const r of rs) {
        html += '<tr class="p' + (r.p === rec.you ? ' you' : '') + '" data-n="' + esc(r.p.name) + '" style="color:' + sideColor(r.o) + '"><td>' + esc(r.p.name) + '</td><td>' + n(r.air) + '</td><td>' + n(r.ground) + '</td><td>' + n(r.lost) +
          '</td><td>' + n(r.fired) + '</td><td>' + n(r.hit) + '</td><td>' + (r.fired ? Math.round(r.hit / r.fired * 100) + '%' : n(0)) + '</td></tr>';
      }
    }
    const bs = books();
    if (bs.length) html += '</table><table class="books"><tr><th colspan="3">BOOKMARKS</th></tr>' + bs.map((b, i) => '<tr class="b" data-i="' + i + '"><td>' + fmtT(b.t - rec.start) + '</td><td>' + esc(b.text || 'Bookmark') + '</td><td><button title="Remove this bookmark">×</button></td></tr>').join('');
    el.innerHTML = html + '</table>';
    for (const tr of el.querySelectorAll('tr.b')) tr.onclick = (e) => { const i = +tr.dataset.i; if (e.target.closest('button')) dropBook(i); else seek(books()[i].t); };
    for (const tr of el.querySelectorAll('tr.p')) tr.onclick = () => select(lifeAt(rec.pilots.get(tr.dataset.n), state.t), true);
  }

  // , and . step to the kill before or after now, landing a few seconds ahead of it so
  // it plays out; with Shift, only the selected unit's (or pilot's) kills and losses
  const KILL_LEAD = 4;
  let stepNote = 0;
  function stepKill(dir, onlyPicked) {
    const rec = state.rec;
    if (!rec || !rec.kills.length) return;
    const o = state.selected, p = o && o.pilot;
    const mine = (k) => !onlyPicked ? true : !o && state.group.length ? groupKeys.has(gkey(k.victim)) || (k.shooter && groupKeys.has(gkey(k.shooter))) : !o ? true : p ? (k.victim.pilot === p || (k.shooter && k.shooter.pilot === p)) : (k.victim === o || k.shooter === o);
    const all = killsOf(rec), list = all.filter(mine);
    const now = state.t + KILL_LEAD;
    const k = dir > 0 ? list.find((x) => x.t > now + 0.5) : list.filter((x) => x.t < now - 0.5).pop();
    if (!k) { setStatus(dir > 0 ? 'NO MORE KILLS' + (onlyPicked && o ? ' FOR ' + label(o).toUpperCase() : '') : 'NO KILLS BEFORE THIS'); }
    else {
      seek(k.t - KILL_LEAD);
      const by = k.shooter && sawBy(k) ? ' BY ' + label(k.shooter) : '';
      setStatus('KILL ' + (all.indexOf(k) + 1) + ' OF ' + all.length + ' · ' + label(k.victim).toUpperCase() + by.toUpperCase() + ' · IN ' + KILL_LEAD + ' S');
    }
    clearTimeout(stepNote); stepNote = setTimeout(() => setStatus(), 2500);
  }
  function setSpeed(i) {
    state.speedIdx = Math.max(0, Math.min(SPEEDS.length - 1, i));
    store.set('speedIdx', state.speedIdx);
    const s = SPEEDS[state.speedIdx];
    $('speed').textContent = s + '×';
    markMenus();
  }
  // The speed, look and ground buttons each open a list above them, to pick one straight
  // off (the keys still step through them)
  setSpeed(state.speedIdx);

  // ---------- controls ----------
  let scrubbing = false;
  $('scrub').addEventListener('input', () => {
    scrubbing = true;
    if (state.rec) seek(state.rec.start + (state.rec.end - state.rec.start) * $('scrub').value / 1000);
  });
  $('scrub').addEventListener('change', () => { scrubbing = false; });
  $('play').onclick = () => { if (Plan.active()) Plan.next(); else setPlaying(!state.playing); };   // in a plan: on to the next step
  // The compass by the speed: it points north as the map turns; click it to turn north
  function north() { map.easeTo({ bearing: 0, duration: 700 }); }
  $('north').onclick = north;
  $('livebtn').onclick = goLive;
  map.on('rotate', () => { const n = $('north').firstChild; n.style.transform = 'rotate(' + -map.getBearing() + 'deg)'; });
  // The map grid's letters and numbers, on or off (C, or the A1 button)
  state.gridLabels = store.get('gridLabels', true);
  function toggleGridLabels() {
    state.gridLabels = !state.gridLabels; store.set('gridLabels', state.gridLabels);
  }
  MENUS = [
    { btn: 'speed', list: 'speeds', items: () => SPEEDS.map((v, i) => [i, v + '×']).reverse(), on: () => state.speedIdx, pick: (i) => setSpeed(+i), label: () => SPEEDS[state.speedIdx] + '×' },
    { btn: 'lookbtn', list: 'looks', items: () => Looks.ORDER.flatMap((k, i, o) => [...(!i || Looks.group(k) !== Looks.group(o[i - 1]) ? [...(i ? ['-'] : []), { head: Looks.group(k) }] : []), [k, Looks.get(k).name + (Looks.get(k).flat ? ' · 2D' : '')]]), on: () => state.look,   // the dark looks, a line, the light, a line, Nuclear Option's, each under its name
      pick: (k) => { if (k !== state.look) { changeLook(k); if (state.demo) startDemo(); } }, label: () => look.name },
    { btn: 'groundbtn', list: 'grounds', items: () => GROUNDS.map((g) => [g, GROUND_NAME[g]]), on: () => state.ground, pick: (g) => { if (g !== state.ground) setGround(g); }, label: () => GROUND_NAME[state.ground] },
  ];
  function markMenus() {
    for (const m of MENUS) {
      const b = $(m.btn), l = $(m.list);
      if (b) b.textContent = m.label();
      if (l) for (const c of l.children) c.classList.toggle('on', c.dataset.v === String(m.on()));
    }
  }
  const fillMenu = (m) => { $(m.list).innerHTML = m.items().map((it) => it === '-' ? '<hr>' : it.head ? '<div class="mhead">' + it.head + '</div>' : '<button data-v="' + it[0] + '">' + it[1] + '</button>').join(''); };
  for (const m of MENUS) {
    const l = $(m.list); fillMenu(m);
    l.onclick = (e) => { const b = e.target.closest('button'); if (b) { m.pick(b.dataset.v); l.hidden = true; } };
    $(m.btn).onclick = () => { const open = l.hidden; closeMenus(); l.hidden = !open; };
  }
  function closeMenus() { for (const m of MENUS) $(m.list).hidden = true; $('views').hidden = $('shares').hidden = true; }
  // The lists and panels in the middle of the page, one at a time: this shuts all but the one named
  function onlyOpen(id) {
    closeMenus();
    for (const x of ['picker', 'planpick', 'help', 'debrief']) if (x !== id && $(x)) $(x).hidden = true;
  }
  function menuOpen() { return MENUS.some((m) => !$(m.list).hidden) || !$('views').hidden || !$('shares').hidden; }
  addEventListener('mousedown', (e) => { if (menuOpen() && !e.target.closest('.menuwrap')) closeMenus(); });
  markMenus();

  // ---------- buttons for what the keys do ----------
  function toggleTilt() { if (look.flat) return; state.tilt = !state.tilt; map.easeTo({ pitch: state.tilt ? look.pitch : 0, duration: 600 }); }
  function toggleWeapons() { state.weapons = !state.weapons; store.set('weapons', state.weapons); setStatus(); }
  function toggleLabels() { state.labels = !state.labels; store.set('labels', state.labels); }
  function toggleLocks() { state.locks = !state.locks; store.set('locks', state.locks); }
  function toggleRoster() { $('roster').classList.toggle('off'); }
  function toggleUnits() { state.imperial = !state.imperial; store.set('imperial', state.imperial); lastCard = -1; }
  // Everything hidden but the map: a button to bring it back comes up at first, and as the mouse moves
  let bareTimer = 0;
  function bareUp() { const b = $('barebtn'); if (!document.body.classList.contains('bare')) return; b.classList.add('up'); clearTimeout(bareTimer); bareTimer = setTimeout(() => b.classList.remove('up'), 2500); }
  function toggleBare() { closeMenus(); document.body.classList.toggle('bare'); bareUp(); }
  $('barebtn').onclick = (e) => { e.currentTarget.blur(); toggleBare(); };
  addEventListener('mousemove', bareUp);
  // VIEW, SHARE and the end of LOOK, drop-ups of switches: [key, label, its key, on? (or a
  // value to show), do]. They stay open while you flip them; a click outside closes them.
  const VIEW = [
    ['labels', 'LABELS', 'L', () => state.labels, toggleLabels],
    ['weapons', 'WEAPONS AND FLARES', 'W', () => state.weapons, toggleWeapons],
    ['locks', 'LOCKS', 'K', () => state.locks, toggleLocks],
    ['sight', 'ONLY WHAT MY SIDE SAW', '', () => sightOn(), toggleSight],
    ['grid', 'GRID LETTERS', 'C', () => state.gridLabels, toggleGridLabels],
    ['roster', 'ROSTER', 'R', () => !$('roster').classList.contains('off'), toggleRoster],
    ['tilt', 'TILT', 'T', () => !look.flat && state.tilt, toggleTilt],
    ['exag', 'HEIGHTS', 'V', () => '×' + state.exag, cycleExag],
    ['weather', 'WEATHER', '', () => state.weather, toggleWeather],
    ['closing', 'A CLOSING SCENE AT THE END', '', () => state.closing, toggleClosing],
    ['units', 'UNITS', 'U', () => (state.imperial ? 'FT · KT' : 'M · KM/H'), toggleUnits],
    '-',
    ['frame', 'FRAME THE WHOLE FIGHT', 'Home', null, () => frame(true)],
    ['over', 'PLAN OVER THE REPLAY', '', () => (Plan.active() ? 'OFF' : Plan.over() ? Plan.over().title.toUpperCase().slice(0, 18) : 'OFF'), () => { if (Plan.over() && !Plan.active()) Plan.clearOver(); else Plan.open(); }],
    ['bare', 'HIDE ALL BUT THE MAP', 'H', null, toggleBare],
  ];
  const LOOKX = [
    ['demo', 'LOOKS TAKE TURNS', 'D', () => !!state.demo, toggleDemo],
    ['bdflook', 'BDF PLANS IN', '', () => sideLookName('violet'), () => cycleSideLook('violet')],
    ['palalook', 'PALA PLANS IN', '', () => sideLookName('orange'), () => cycleSideLook('orange')],
    ['sidelook', 'REPLAYS IN THEIR SIDE\'S LOOK', '', () => state.sideLook, toggleSideLook],
  ];
  const SHARE = [
    ['picture', 'SAVE A PICTURE', '', null, () => { picture(); }],
    ['film', 'RECORD A VIDEO', '', () => !!film && !mineNow, () => { closeMenus(); toggleFilm(); }],
    ['filmstep', 'RECORD IT AS YOU STEP THROUGH', '', () => !!film && mineNow, () => { closeMenus(); toggleFilm(true); }],
    ['export', 'EXPORT THE PLAN: FILE, LINK OR EMBED', '', null, () => Plan.export()],
    ['print', 'PRINT THE PLAN, OR SAVE A PDF', '', null, () => Plan.printPlan()],
  ];
  $('looks').insertAdjacentHTML('beforeend', '<hr><div id="lookx"></div>');
  const SWITCHES = [['views', VIEW], ['lookx', LOOKX], ['shares', SHARE]];
  for (const [id, items] of SWITCHES) {
    $(id).innerHTML = items.map((v) => v === '-' ? '<hr>' :
      '<button data-v="' + v[0] + '"' + (v[3] ? '' : ' class="act"') + '><span>' + v[1] + '</span><b></b><kbd>' + v[2] + '</kbd></button>').join('');
    $(id).onclick = (e) => {
      e.stopPropagation();   // (the look switches sit in the LOOK menu, whose own buttons pick a look)
      const b = e.target.closest('button'); if (!b) return;
      const v = items.find((x) => x[0] === b.dataset.v);
      v[4](); markView();
      if (!v[3]) closeMenus();   // an action, not a switch: done with the menu
    };
  }
  $('sharebtn').onclick = () => { const open = $('shares').hidden; closeMenus(); $('shares').hidden = !open; markView(); };
  $('viewbtn').onclick = () => { const open = $('views').hidden; closeMenus(); $('views').hidden = !open; markView(); };
  let viewMarked = false;   // (the debrief icon waits for a recording)
  function markView() {
    viewMarked = !!state.rec;
    for (const [id, items] of SWITCHES) for (const b of $(id).querySelectorAll('button')) {
      const v = items.find((x) => x[0] === b.dataset.v), on = v[3] ? v[3]() : null;
      b.classList.toggle('on', on === true);
      b.classList.toggle('val', typeof on === 'string');
      b.querySelector('b').textContent = typeof on === 'string' ? on : on === true ? 'ON' : on === false ? 'OFF' : '';
      if (v[0] === 'tilt') b.disabled = look.flat;
      if (v[0] === 'picture' || v[0] === 'film') b.disabled = !state.rec;
      if (v[0] === 'film') b.querySelector('span').textContent = Plan.active() ? 'RECORD IT PLAYING BY ITSELF' : 'RECORD A VIDEO';
      if (v[0] === 'filmstep') b.hidden = !Plan.active();
      if (v[0] === 'export' || v[0] === 'print') b.disabled = !Plan.active();
    }
    const d = $('toolrail') && $('toolrail').querySelector('button[data-a=debrief]');
    if (d) { d.classList.toggle('on', !$('debrief').hidden); d.disabled = !state.rec; }
    const bk = $('toolrail') && $('toolrail').querySelector('button[data-a=book]');
    if (bk) bk.disabled = !state.rec || Plan.active();   // (bookmarks are a recording's)
  }
  // kill stepping, either side of play; Shift-click keeps to the selected unit
  $('killprev').onclick = (e) => { stepKill(-1, e.shiftKey); e.currentTarget.blur(); };
  $('killnext').onclick = (e) => { stepKill(1, e.shiftKey); e.currentTarget.blur(); };
  $('helpbtn').onclick = (e) => { toggleHelp(); e.currentTarget.blur(); };
  // The help, a tab for each part of the app, opened at the one in use
  function helpTab(t) {
    for (const b of $('helptabs').children) b.classList.toggle('on', b.dataset.t === t);
    for (const s of $('help').querySelectorAll('section')) s.hidden = s.dataset.t !== t;
  }
  function toggleHelp() {
    closeMenus();
    const h = $('help'); h.hidden = !h.hidden;
    if (!h.hidden) onlyOpen('help');
    if (!h.hidden) helpTab(Tools.tool() ? 'tools' : Plan.active() ? 'plan' : 'replay');
  }
  $('helptabs').onclick = (e) => { const b = e.target.closest('button'); if (b) helpTab(b.dataset.t); };
  $('guidebtn').onclick = () => { $('help').hidden = true; Plan.guide(); };
  // For a bug report: what it runs on and what's gone wrong lately. No names, files or folders
  const VERSION = '2026.12.23', faults = [];
  const fault = (m) => { m = String(m).replace(/(https?|file):\/\/\S+/g, '(address)').replace(/(\b[A-Za-z]:[\\/]|\\\\|\/(home|Users|mnt|media|run)\/).*/s, '(path)')   /* (a path may have spaces: all after it goes) */.slice(0, 200); if (!faults.includes(m)) faults.push(m); if (faults.length > 5) faults.shift(); };
  addEventListener('error', (e) => { if (e.message) fault(e.message + (e.lineno ? ' (' + String(e.filename || '').split(/[\\/]/).pop().split('?')[0] + ':' + e.lineno + ')' : '')); });
  addEventListener('unhandledrejection', (e) => fault((e.reason && e.reason.message) || e.reason));
  $('bugbtn').onclick = async () => {
    if (!listing) await fetchList();   // (a plan opened first: the server hasn't been asked)
    const text = ['After Action ' + VERSION, 'Browser: ' + navigator.userAgent, 'Window: ' + innerWidth + ' x ' + innerHeight + ' at ' + devicePixelRatio,
      'Server: ' + (window.HOSTED ? 'a website' : listing && !listing.offline ? 'yes' : 'no'), 'Game files: ' + (Game.small() ? 'none, built-in maps' : Game.ready() ? 'read' : 'not found'),
      'Showing: ' + (Plan.active() ? 'a plan' : state.rec ? 'a recording' : 'nothing') + (state.rec ? ', ' + state.rec.objects.length + ' objects, map ' + (terrainMap ? terrainMap.name : 'unknown') : ''),
      'Look: ' + state.look + ', ground: ' + state.ground, 'Errors: ' + (faults.length ? '\n  ' + faults.join('\n  ') : 'none seen')].join('\n');
    try { await navigator.clipboard.writeText(text); $('bugbtn').textContent = 'COPIED'; setTimeout(() => { $('bugbtn').textContent = 'COPY DETAILS'; }, 2000); }
    catch (e) { Ask.copy('Copy these details:', text); }
  };

  // The mission and the tools for looking at a fight (tools.js)
  // the marks: once they're in, the list, the title and the card show them
  Emblems.load();
  Emblems.ready(() => { markKicker(); if (state.rec) { buildRoster(); headMark(); lastCard = -1; } });
  // Panels fold down to their heading, at a click on it, and stay so between visits.
  // (The card's drawn again as it plays, so a press on it is enough: a click may never come)
  const FOLDS = { roster: '.rtop', squads: '.sqtop', ckey: 'b', card: '.n', brief: 'h2', planpanel: '#pl-fold' };
  const folded = new Set([].concat(store.get('folded', innerWidth <= 720 || innerHeight <= 460 ? ['roster', 'squads'] : [])));   // (a phone hasn't room for the lists till they're asked for)
  function fold(id, on) {
    if (on) folded.add(id); else folded.delete(id);
    store.set('folded', [...folded]); $(id).classList.toggle('folded', on);
    if (id === 'planpanel') Plan.folded(on);
    if (id === 'squads') { squadsKey = ''; updateSquads(); }   // (the unit list has the room it leaves)
  }
  function readyFolds() {
    for (const [id, head] of Object.entries(FOLDS)) {
      const el = $(id); el.classList.add('folds'); el.classList.toggle('folded', folded.has(id));
      el.addEventListener(id === 'card' ? 'mousedown' : 'click', (e) => { if (!e.button && e.target.closest(head)) fold(id, !folded.has(id)); });
      el.addEventListener('mouseover', (e) => { const h = e.target.closest(head); if (h) h.title = folded.has(id) ? 'Show the rest' : 'Fold this away'; });
    }
  }

  Tools.init({
    map, state, store, closeMenus, shownName, sideColor, fmtAlt, fmtSpd,
    wingPair, select, selectBox, toggleGroup, unitAt, unseen, knownAt, finds,
    unitOf: (k) => (k.lives ? lifeAt(k, state.t) : k), radarOn: (o, t) => sightFor(state.rec).lit(o, t),
    relief: () => (relief && terrainMap ? { heights: relief.heights, w: relief.w, h: relief.h, size: terrainMap.size } : null),
    colorOf: (k, strong) => (!strong && k !== 'sel' && COLOR['ai-' + k]) || COLOR[k],
    say: (m) => { setStatus(m); setTimeout(() => setStatus(), 2500); },
    P: () => Wire.projector(map),
    groundZ: (lon, lat) => (relief && terrainMap ? Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat)) * heightE() : 0),
    unproject: (x, y) => { try { return map.unproject([x, y]); } catch (e) { return null; } },
    gridRef: (p) => (terrainMap ? Wire.gridRef(p[0] * Wire.DEG, p[1] * Wire.DEG) : ''),
  });
  $('filming').onclick = () => stopFilm();
  // the debrief in the icon pane, under the tools
  $('toolrail').insertAdjacentHTML('beforeend', '<hr><button data-a="debrief" title="Debrief: every pilot\'s score so far (Q)"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3.5h14v13H3z"/><path d="M3 7.5h14M8 7.5v9M6 5.5h0M5 10.5h1.5M5 13.5h1.5M10 10.5h5M10 13.5h3.5"/></svg><kbd>Q</kbd></button><button data-a="book" title="Bookmark this moment, with a note (/); Page Up and Page Down step between them"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M5.5 2.5h9v15L10 13.5l-4.5 4z"/></svg><kbd>/</kbd></button>');
  $('toolrail').querySelector('button[data-a=book]').onclick = (e) => { closeMenus(); e.currentTarget.blur(); addBook(); };
  $('toolrail').querySelector('button[data-a=debrief]').onclick = (e) => { closeMenus(); toggleDebrief(); e.currentTarget.blur(); };
  // How a briefing opens (opening.js)
  Opening.init({ big: () => big,
    map, state, look: () => look, relief: () => relief, terrain: () => terrainMap, dpr: () => dpr, E: heightE, P: () => Wire.projector(map), colour: sideColor,
    drawGround: (g) => { g.setTransform(dpr, 0, 0, dpr, 0, 0); if (terrainMap) wireDraw(g, { whole: true, onto: true }); },
    redraw: () => { groundSig = ''; awake = performance.now() + 500; },
    units: () => (state.rec ? state.rec.liveAt(state.t) : []).filter((o) => o.kind !== 'marker').map((o) => {   // each with its height as drawn, and the ground's under it (as in draw())
      const s = ACMI.stateAt(o, state.t), up = FLYING.has(o.kind), g = relief && terrainMap ? Math.max(0, Wire.heightAt(relief, terrainMap, s ? s.lon : 0, s ? s.lat : 0)) : 0;
      if (!s) return null;
      const raised = !!relief && (state.ground !== 'picture' || draped), E = heightE();
      return { o, lon: s.lon, lat: s.lat, base: raised ? g * E : 0, z: raised ? (up ? Math.max(s.alt, g) : g) * E : up ? Math.max(0, s.alt - g) * E : 0 };
    }).filter(Boolean),
  });
  // The look that has to be found (sign.js)
  Sign.init({
    look: () => look, canvas: () => map.getCanvas(), redraw: () => { groundSig = ''; awake = performance.now() + 500; },
    free: () => !!state.rec && !!terrainMap && !film && !state.demo && !Opening.on() && !Plan.presenting() && $('picker').hidden && !loading,
    towns: () => (state.rec && !state.rec.isPlan && relief && terrainMap && window.Towns ? Towns.of(relief, terrainMap).towns : []),
    at: (t) => { const lon = t.x / Wire.DEG, lat = t.z / Wire.DEG, up = relief && terrainMap && (state.ground !== 'picture' || draped), p = Wire.projector(map)(lon, lat, up ? Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat)) * heightE() : 0); return p[2] ? p : null; },
    wear: (k) => { setLook(k); fillMenu(MENUS[1]); markMenus(); }, wornIn: () => { setStatus(); announceLook(); },
  });
  // Planning (plan.js): a mission or a blank map, with units placed by hand
  Plan.init({ updateSquads: () => updateSquads(), tapRow, isFolded: (id) => folded.has(id), recard: () => { lastCard = -1; },
    reachText: fmtReach,
    map, state, store, select, unitAt, closeMenus, onlyOpen, openRec, seek, setPlaying, squadUnits, squadOf, fmtAlt,
    squadColour: () => COLOR.squad, stopFilm, snapFollow, held: () => buttonsDown > 0,
    gridRef: (p) => (terrainMap ? Wire.gridRef(p[0] * Wire.DEG, p[1] * Wire.DEG) : ''),
    sideColour: (side) => {   // as the open recording draws that side
      const f = state.rec && state.rec.friendly;
      return COLOR[!f || side === 'grey' || side === 'neutral' ? (side === 'grey' ? 'neutral' : side) : side === f ? 'blue' : 'red'];
    },
    sizeClass: (name) => { const k = sizeByName(name); return k >= BIG ? 3 : k >= MID ? 2 : 1; },
    P: () => Wire.projector(map),
    groundZ: (lon, lat) => (relief && terrainMap ? Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat)) * heightE() : 0),
    unproject: (x, y) => { try { return map.unproject([x, y]); } catch (e) { return null; } },
    works: () => (relief && relief.works) || [],   // (what stands in the sea: game.js)
    groundAt: (lon, lat) => (relief && terrainMap ? Math.max(0, Wire.heightAt(relief, terrainMap, lon, lat)) : null),
    say: (m) => { setStatus(m); setTimeout(() => setStatus(), 2500); },
    bases: () => (terrainMap && terrainMap.bases) || [],
    loading: () => loading, showPicker,
    closePlan: () => {
      if (backToRec()) return;
      state.rec = null; state.selected = null; state.group = []; tickFor = undefined; squadsKey = ''; squadsEl.hidden = true;
      $('title').textContent = 'NO RECORDING'; $('sub').textContent = ''; $('roster').innerHTML = ''; $('ticks').innerHTML = ''; $('card').hidden = true;
      document.title = 'AFTER ACTION';
      headMark(); followSide();   // nothing open now: your own look and ground again
      showPicker();
    },
  });
  // REPLAY | PLAN: the other one switches, back to what was open there; the one you're in
  // shows its list, to choose another (as O and J do from either)
  $('planbtn').onclick = (e) => { e.currentTarget.blur(); if (Plan.active()) Plan.open(); else Plan.goBack(); };
  $('planfrom').onclick = () => { $('picker').hidden = true; Plan.open(); };
  $('recfind').oninput = sift;
  Lists.keys($('picker').querySelector('.inner'), () => $('recfind'), '#files li[data-row]');
  $('picker').querySelector('.inner').addEventListener('scroll', (e) => { if (e.target.offsetParent) place = e.target.scrollTop; });
  $('recfind').onkeydown = (e) => { if (e.key === 'Escape') $('picker').hidden = true; };
  readyFolds();
  $('tourbtn').onclick = () => Tour.start();
  // the demo: a made-up fight (tools/make_demo.py), so there's something to look at
  $('demobtn').onclick = async () => {
    try {
      const r = await fetch('samples/demo-glass-anvil.zip.acmi');
      if (!r.ok) throw new Error(r.status);
      await openBytes(new Uint8Array(await r.arrayBuffer()), 'demo');
    } catch (e) { setStatus('THE DEMO NEEDS THE SERVER: RUN start.bat (OR start.sh), OR DROP samples/demo-glass-anvil.zip.acmi ON THE PAGE'); }
  };
  markView();
  $('open').onclick = (e) => { e.currentTarget.blur(); if (!Plan.active() || !backToRec()) showPicker(); };
  $('recdir').onclick = pickReplays;
  $('close-picker').onclick = () => { $('picker').hidden = true; };
  $('game-dir').onchange = () => { if (!$('game-dir').files.length) return; chooseGame($('game-dir').files); $('game-dir').value = ''; };   // (so the same folder can be tried again)
  $('file').onchange = async () => {
    const f = $('file').files[0];
    $('file').value = '';   // (so the same file can be opened again)
    if (f) await openFile(f);
  };
  $('recdir-in').onchange = async () => {   // (the folder, in a browser that can't keep one)
    const files = [...$('recdir-in').files], want = wanted; wanted = null; $('recdir-in').value = '';
    if (!files.length) return;
    const n = await Replays.take(files), f = n && want && (await fetchList()).recordings.find((r) => r.id === want && !r.away);
    if (f) openFromServer(f); else { await showPicker(); if (!n) $('files').prepend(Object.assign(document.createElement('li'), { className: 'empty', textContent: 'NO RECORDINGS IN THAT FOLDER' })); }
  };
  $('recdir-in').addEventListener('cancel', () => { wanted = null; });

  // The unit drawn nearest the pointer, within 16 px. A missile or bomb only when no unit
  // is that close, and within 10 px: one leaving its launcher mustn't steal the click.
  // (Gunfire and flares are never picked.) Tools ask with units only. A ship can be clicked
  // anywhere along it, but whatever's on its deck comes first.
  function unitAt(e, weapons = false) {
    const r = map.getCanvas().getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 16, bw = null, bwd = 10;
    for (const s of shown) {
      let d = Math.hypot(s.x - x, s.y - y);
      if (s.bow) { const [bx, by] = s.bow, f = Math.max(-1, Math.min(1, ((x - s.x) * bx + (y - s.y) * by) / (bx * bx + by * by))); d = Math.min(d, Math.hypot(s.x + bx * f - x, s.y + by * f - y) + 8); }
      if (WEAPON.has(s.o.kind)) { if (weapons && (s.o.kind === 'missile' || s.o.kind === 'bomb') && d < bwd) { bwd = d; bw = s.o; } continue; }
      if (d < bd) { bd = d; best = s.o; }
    }
    return best || bw;
  }
  map.getCanvas().addEventListener('click', (e) => {
    const unit = unitAt(e);
    if (Tools.click(e, unit)) return;   // a tool in use takes the click
    if (Plan.click(e, unit)) return;    // planning: placing and picking units
    const best = unit || unitAt(e, true);
    if (!best && !e.shiftKey && Tools.pickAt(e, true)) return;   // an arrow, a line or a zone's edge
    if (best) { Tools.letGo(); select(best, true); }
    else if (Tools.aimAt(e)) return;   // an objective's label or its route
    else { Tools.unlight(); if (!state.follow) select(null); }
  });
  // Where the pointer is, as the game's map would say it ("Da75")
  map.on('mousemove', (e) => {
    const el = $('gridref');
    if (!el) return;
    el.textContent = terrainMap ? Wire.gridRef(e.lngLat.lng * Wire.DEG, e.lngLat.lat * Wire.DEG) : '';
  });
  // A hand over a unit (it can be clicked), a crosshair while a tool is in use; while a
  // button is held, the map's own grabbing hand
  map.getCanvas().addEventListener('mousemove', (e) => {
    const c = map.getCanvas();
    if (e.buttons) { if (c.style.cursor !== 'grabbing') c.style.cursor = Tools.active() && !Plan.cursor(null) ? '' : 'grabbing'; return; }
    const u = unitAt(e);
    c.style.cursor = Plan.cursor(u) || Tools.cursor(e, u) || (unitAt(e, true) || Tools.over(e) || Tools.aimAt(e, true) ? 'pointer' : '');
  });
  map.getCanvas().addEventListener('mouseleave', () => { const el = $('gridref'); if (el) el.textContent = ''; });
  map.on('dragstart', () => { if (state.follow) { state.follow = false; lastCard = -1; } });

  // The arrows are ours (time, or a plan's steps). MapLibre has its own use for them once the
  // map's been clicked, panning and turning it: it keeps only + and -
  if (map.keyboard && map.keyboard.keydown) {
    const its = map.keyboard.keydown.bind(map.keyboard);
    map.keyboard.keydown = (e) => (/^Arrow/.test(e.key) ? undefined : its(e));
  }
  // held with Ctrl, Alt or Cmd: a shortcut of the browser's (but not AltGr, which types [ and ] on many keyboards)
  const withKey = (e) => (e.ctrlKey || e.altKey || e.metaKey) && !(e.getModifierState && e.getModifierState('AltGraph'));
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && (e.target.type !== 'range' || e.target.id === 'sens')) return;
    if (e.target.id === 'scrub' && /^(Home|End|ArrowUp|ArrowDown)$/.test(e.key)) e.preventDefault();   // the timeline, once clicked, has the keys: Home would rewind it as well as framing the fight
    if (window.EMBED && (!Plan.presenting() || /^(BUTTON|SELECT|A)$/.test(e.target.tagName))) return;   // (its buttons have their own)
    if (Plan.presenting()) { Plan.key(e); return; }   // a plan presented as a briefing: its keys only
    if (Tools.key(e)) return;   // the tools' keys, and Esc while one is in use
    if (Plan.key(e)) return;    // planning: Esc stops placing, Delete removes the picked unit
    if (withKey(e)) return;     // Ctrl+L, Ctrl+D, Alt+←: the browser's, not ours
    const k = e.key;
    if (k === ' ') { setPlaying(!state.playing); e.preventDefault(); }
    else if (k === 'ArrowRight') { seek(state.t + (e.shiftKey ? 60 : 10)); e.preventDefault(); }
    else if (k === 'ArrowLeft') { seek(state.t - (e.shiftKey ? 60 : 10)); e.preventDefault(); }
    else if (k === ']') setSpeed(state.speedIdx + 1);
    else if (k === '[') setSpeed(state.speedIdx - 1);
    else if (k === 'Home') { frame(true); e.preventDefault(); }
    else if (k === 'End') { goLive(); e.preventDefault(); }
    else if (k === 'f' || k === 'F') follows();
    else if (k === 'Tab' && state.rec) { nextSquad(e.shiftKey); e.preventDefault(); }
    else if (k === 'Escape') { if (!$('picker').hidden) $('picker').hidden = true; else if (!$('planpick').hidden) ($('pp-close') || { click() { $('planpick').hidden = true; } }).click(); else if (!$('help').hidden) $('help').hidden = true; else if (!$('debrief').hidden) { $('debrief').hidden = true; markView(); } else if (menuOpen()) closeMenus(); else if (state.follow) { state.follow = false; lastCard = -1; } else if (state.selected || !Tools.unlight()) select(null); }
    else if ((k === 't' || k === 'T') && !look.flat) toggleTilt();
    else if (k === 'w' || k === 'W') toggleWeapons();
    else if (k === 'l' || k === 'L') toggleLabels();
    else if (k === 'm' || k === 'M') cycleLook(e.shiftKey);
    else if (k === 'd' || k === 'D') toggleDemo();
    else if (k === 'n' || k === 'N') north();
    else if (k === 'c' || k === 'C') toggleGridLabels();
    else if (k === 'g' || k === 'G') cycleGround();
    else if (k === 'v' || k === 'V') cycleExag();
    else if (k === 'k' || k === 'K') toggleLocks();
    else if (k === 'r' || k === 'R') toggleRoster();
    else if (k === 'u' || k === 'U') toggleUnits();
    else if (k === 'o' || k === 'O') { e.preventDefault(); showPicker(); }
    else if (k === 'j' || k === 'J') { e.preventDefault(); Plan.open(); }   // (or the letter lands in the search)
    else if (k === 'q' || k === 'Q') toggleDebrief();
    else if (k === '/') { addBook(); e.preventDefault(); }
    else if (k === 'PageDown' || k === 'PageUp') { stepBook(k === 'PageDown' ? 1 : -1); e.preventDefault(); }
    else if (k === 'h' || k === 'H') toggleBare();
    else if (k === '.' || k === '>') stepKill(1, e.shiftKey || k === '>');
    else if (k === ',' || k === '<') stepKill(-1, e.shiftKey || k === '<');
    else if (k === '?') toggleHelp();
    markView();
  });

  // drag and drop a file anywhere
  let dragDepth = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop').hidden = !!window.EMBED; });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').hidden = true; } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', async (e) => {
    e.preventDefault(); dragDepth = 0; $('drop').hidden = true;
    if (window.EMBED) return;
    const f = e.dataTransfer.files[0];
    if (f && /\.json$/i.test(f.name)) { await Plan.importFile(f); return; }   // a plan
    if (f) await openFile(f);
  });

  // ---------- picker ----------
  let listing = null, loading = true;   // loading: the game's files are being looked for
  // The game's own file names, read: Tacview-20261220-194759-NuclearOption-Cold Front.zip.acmi
  function recName(f) {
    const m = /^Tacview-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-(?:NuclearOption-)?(.+)$/i.exec(f.name);
    const bare = (s) => s.replace(/(\.(tmp|zip|txt))*\.acmi$|\.(zip|txt)$/i, '') || s;
    const at = m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : new Date(f.modified * 1000);
    const day = at.toLocaleDateString(undefined, Object.assign({ day: 'numeric', month: 'short' }, at.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }));
    const time = at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return { name: bare(m ? m[7] : f.name), at, time, when: day + ', ' + time };
  }
  // Documents\Tacview is shared: DCS and others record there too, as Tacview-<when>-DCS-<mission>.
  // Any file whose name hasn't that shape (renamed, say) counts as Nuclear Option's
  const fromOther = (f) => /^Tacview-\d{8}-\d{6}-(?!NuclearOption\b)/i.test(f.name) && !/NuclearOption/i.test(f.folder || '');
  // The rows to show: what's searched for, whoever's it is; or else all but the other games',
  // which wait behind a row of their own
  let others = false, recRows = [];   // rows: { li, f, n: recName's, other, more: the fold it's in, day: its heading } and the folds and headings, { li, is }
  let lastOpened = null, shownFor = null, place = 0;   // the one opened last, and how far down the list was, for coming back to it
  const unfolded = new Set(), ROWS = '#files li[data-row]';
  function sift() {
    const q = $('recfind').value.trim(); let n = 0;
    for (const r of recRows) if (r.f) { r.li.hidden = q ? !Lists.match(q, r.n.name + (r.f.live ? ' live now' : r.f.unfinished ? ' unfinished' : '') + ' ' + about(r.f).words, Lists.days(r.n.at)) : r.other ? !others : !!r.more && !unfolded.has(r.more); if (!r.li.hidden) n++; }
    for (const r of recRows) if (!r.f) r.li.hidden = r.is === 'found' ? !q : r.is === 'day' ? !recRows.some((x) => x.day === r && !x.li.hidden) && !!q : !!q;
    for (const r of recRows) if (r.is === 'found') r.li.textContent = n ? n + ' OF ' + recRows.filter((x) => x.f).length : 'NOTHING MATCHES THAT';
    for (const r of recRows) if (r.is === 'day') { const k = recRows.filter((x) => x.day === r && (!q || !x.li.hidden)).length; r.li.lastChild.textContent = k + (k === 1 ? ' FLIGHT' : ' FLIGHTS'); }
    $('files').classList.toggle('finding', !!q);
    Lists.reach($('files'), ROWS);
  }
  // What's known of one: said in its row, and to find it by (sides, stars: read once for the lot)
  let recSides = {}, recStars = new Set();
  function about(f) {
    const i = Flights.info(f) || {}, side = i.c || recSides[f.name] || '', m = i.m && Game.mapFor(i.m), map = m ? m.name : /^NuclearOption/i.test(i.m || '') ? '' : i.m || '';
    const long = !i.s ? '' : i.s < 60 ? i.s + ' S' : i.s < 3600 ? Math.round(i.s / 60) + ' MIN' : Math.floor(i.s / 3600) + ' H ' + Math.floor(i.s / 60) % 60;
    const score = i.k === undefined ? '' : i.k + (i.k === 1 ? ' KILL' : ' KILLS') + ' · ' + i.l + ' LOST';
    return { side, map: String(map).toUpperCase(), bits: [String(map).toUpperCase(), long, score].filter(Boolean), words: [map, side && Emblems.short(Emblems.ofSide(side)), recStars.has(f.name) ? 'starred' : ''].filter(Boolean).join(' ') };
  }
  // Those not looked at yet, one after another while the list's up: a fraction of a second each, and
  // only ever once (they're remembered)
  let filling = false;
  async function fillIn() {
    if (filling) return;
    filling = true; let n = 0;
    try {
      for (;;) {
        const r = !$('picker').hidden && recRows.find((x) => x.f && !x.other && !x.f.away && !x.f.live && !Flights.info(x.f));
        if (!r) break;
        const f = r.f; let got = null;
        try {
          const blob = window.HOSTED ? await Replays.file(f) : null;
          const part = blob ? async (a, b) => blob.slice(a, b) : async (a, b) => { const q = await fetch('/api/recording?id=' + encodeURIComponent(f.id), { headers: { Range: 'bytes=' + a + '-' + (b - 1) } }); if (!q.ok) throw new Error(q.status); const all = await q.blob(); return q.status === 206 ? all : all.slice(a, b); };
          got = await Flights.skim({ size: f.size, part });
        } catch (e) { /* cut short, or gone: its row stays as it was */ }
        Flights.note(f, got || { x: 1 });
        if (++n % 10 === 0) Flights.save();
        for (const x of recRows) if (x.paint && (x.f ? x.f.id === f.id : x.key === r.more)) x.paint();
        if ($('recfind').value.trim()) sift();
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally { filling = false; Flights.save(); }
  }
  // The rows again, where they were: one's been starred
  function relist() {
    const box = $('files').closest('.inner'), y = box.scrollTop, recs = listing.recordings;
    $('files').textContent = ''; listRecs($('files'), recs); sift(); box.scrollTop = y;
  }
  // The rows: a heading for each day, newest first, and a mission flown again and again in one day
  // folded into one row, which opens. The other games' at the end, behind a row of their own
  function listRecs(ul, recs) {
    const stars = recStars = Flights.stars(), all = recs.map((f) => ({ f, n: recName(f), other: fromOther(f) })).sort((a, b) => b.n.at - a.n.at);
    recSides = store.get('recSides', {});
    const now = all.filter((r) => r.f.live && !r.other), ours = all.filter((r) => !r.other && !r.f.live), theirs = all.filter((r) => r.other);
    recRows = [];
    const add = (r, cls, click) => { r.li = document.createElement('li'); if (cls) r.li.className = cls; if (click) { r.li.dataset.row = ''; r.li.tabIndex = -1; r.li.setAttribute('role', 'button'); r.li.onclick = click; } ul.appendChild(r.li); recRows.push(r); return r; };
    const two = (r, a, b) => { r.li.innerHTML = '<span></span><small></small>'; r.li.firstChild.textContent = a; r.li.lastChild.textContent = b; };
    // in its player's side's colour, once it's been opened here; unfinished ones hatched
    const rec = (r, cls) => {
      const f = r.f, open = !!state.rec && state.rec.listed === f.id, starred = stars.has(f.name);
      add(r, [cls, r.other && 'other', f.live ? 'live' : f.unfinished && 'unfinished', open && 'open', f.away && 'away'].filter(Boolean).join(' '), () => openFromServer(f));
      r.li.removeAttribute('role');   // (it has a button of its own)
      two(r, r.n.name + (open ? ' · OPEN' : ''), '');
      r.paint = () => {
        const a = about(f); r.li.classList.toggle('sided', !!a.side); if (a.side) r.li.style.setProperty('--row', 'var(--' + a.side + ')');
        r.li.children[1].textContent = [f.live ? '● LIVE NOW' : f.unfinished && 'UNFINISHED', ...a.bits, r.other || starred ? r.n.when : r.n.time].filter(Boolean).join(' · ');
      };
      r.paint();
      if (!r.other && !f.live) {   // (one being played goes by another name once it's over)
        const b = document.createElement('button'); b.className = 'star'; b.tabIndex = -1; b.textContent = starred ? '★' : '☆'; b.title = starred ? 'Take its star off: it goes back to its day' : 'Star it: it stays at the top'; b.setAttribute('aria-pressed', starred); b.setAttribute('aria-label', 'Star ' + r.n.name);
        b.onclick = async (e) => {
          e.stopPropagation(); const on = Flights.star(f); relist();
          const again = recRows.find((x) => x.f && x.f.id === f.id); if (again && !again.li.hidden) again.li.querySelector('.star').focus({ preventScroll: true });
          if (on && Replays.takes && !f.away) { const file = await Replays.file(f); if (file) Replays.keep(f, file, Flights.stars()); }
        };
        r.li.appendChild(b);
      }
      r.li.title = f.name + '\n' + (f.folder ? 'in ' + f.folder + ' · ' : '') + (f.size / 1048576).toFixed(1) + ' MB' + (f.live ? '\nBeing played now: opens a second or two behind it' : f.unfinished ? '\nThe game didn\'t close this one: it plays as far as it goes' : '') + (f.away ? '\nYour browser can\'t remember the folder: choose it again and this opens' : '');
    };
    if (theirs.length && !ours.length && !now.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'No Nuclear Option recordings here yet, only other games\'.'; ul.appendChild(li); }
    add({ is: 'found' }, 'empty');
    for (const r of now) rec(r);   // (one being played now, first)
    const best = ours.filter((r) => stars.has(r.f.name)), byDay = new Map();
    if (best.length) { const top = add({ is: 'day' }, 'day'); two(top, '★ STARRED', ''); for (const r of best) { r.day = top; rec(r); } }
    for (const r of ours) if (!best.includes(r)) { const k = r.n.at.toDateString(); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(r); }
    for (const [k, list] of byDay) {
      const at = list[0].n.at, ago = Lists.since(at), day = add({ is: 'day' }, 'day');
      const date = at.toLocaleDateString(undefined, Object.assign({ weekday: 'short', day: 'numeric', month: 'short' }, at.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }));
      two(day, (ago === 0 ? 'TODAY · ' : ago === 1 ? 'YESTERDAY · ' : '') + date.toUpperCase(), '');
      const done = new Set();
      for (const r of list) {
        if (done.has(r.n.name)) continue;
        done.add(r.n.name);
        const same = list.filter((x) => x.n.name === r.n.name);
        for (const x of same) x.day = day;
        if (same.length < 2) { rec(r); continue; }
        const key = k + '/' + r.n.name, cut = same.filter((x) => x.f.unfinished).length;
        if (same.some((x) => x.f.id === lastOpened)) unfolded.add(key);
        const say = () => { const o = unfolded.has(key), a = about(same[0].f), one = !!a.side && same.every((x) => about(x.f).side === a.side); two(m, (o ? '▾ ' : '▸ ') + r.n.name + ' × ' + same.length, [cut && cut + ' UNFINISHED', a.map, same[same.length - 1].n.time + ' TO ' + same[0].n.time].filter(Boolean).join(' · ')); m.li.setAttribute('aria-expanded', o);
          m.li.classList.toggle('sided', one); if (one) m.li.style.setProperty('--row', 'var(--' + a.side + ')'); };
        const m = add({ is: 'more', key }, 'more', () => { if (!unfolded.delete(key)) unfolded.add(key); say(); sift(); });
        say(); m.paint = say;
        for (const x of same) { x.more = key; rec(x, 'in'); }
      }
    }
    if (theirs.length) {
      const say = () => { b.li.textContent = (others ? '▾ HIDE ' : '▸ SHOW ') + theirs.length + ' FROM OTHER GAMES'; };
      const b = add({ is: 'fold' }, 'fold', () => { others = !others; say(); sift(); });
      b.li.title = 'They play, on a plain grid: the maps and unit names here are Nuclear Option\'s'; say();
      for (const r of theirs) rec(r);
    }
  }
  async function fetchList() {
    try { if (window.HOSTED) return listing = Object.assign(await Replays.list(), { offline: true }); const r = await fetch('/api/recordings'); listing = await r.json(); }
    catch (e) { listing = { folders: [], recordings: [], offline: true }; }
    return listing;
  }
  // On a website, what to say where the recordings would be
  function hostedNote(l) {
    const usual = 'usually Documents\\Tacview, or AppData\\LocalLow\\Shockfront\\NuclearOption';
    if (Replays.takes) return 'Choose your REPLAY FOLDER and your recordings are listed here (' + usual + '). Your browser will ask to "upload" them, which here just means letting this page read them: nothing leaves your computer. It can\'t remember a folder, but the list stays, and so do the flights you open. Or try the DEMO above.';
    if (!Replays.can) return 'Press OPEN A FILE to choose a recording: they\'re ' + usual.replace('usually ', 'usually in ') + '. Or try the DEMO above.';
    if (l.gone) return 'Couldn\'t read the folder ' + l.name + ': it may have been moved or renamed. Choose it again above.';
    if (l.name) return 'No recordings in ' + l.name + ' yet. They\'re ' + usual.replace('usually ', 'usually in ') + ': choose another folder above if yours are elsewhere.';
    return 'Choose your REPLAY FOLDER and your recordings are listed here each time (' + usual + '). OPEN A FILE opens just one, or try the DEMO.';
  }
  let wanted = null;   // the one to open once its folder's been chosen again
  async function pickReplays() {
    if (Replays.takes) { $('recdir-in').click(); return; }
    try { if (await Replays.choose()) showPicker(); }
    catch (e) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'The browser wouldn\'t open that folder: ' + e.message; $('files').prepend(li); }
  }
  async function showPicker(quiet) {   // (quiet, as the page opens: the keys stay the map's, J for a plan among them)
    onlyOpen('picker'); $('picker').hidden = false;
    const ul = $('files'), kept = place;
    if (!recRows.length) ul.innerHTML = '<li class="empty">LOOKING…</li>';
    const l = await fetchList();
    place = kept;
    ul.innerHTML = '';
    $('recdir').hidden = !Replays.can && !Replays.takes;
    if (l.ask) {   // chosen on an earlier visit: the browser asks before the page can read it again
      const li = document.createElement('li'); li.className = 'ask';
      li.innerHTML = '<span></span><small>Pick "Allow on every visit" and this step goes</small>';
      li.firstChild.textContent = 'SHOW THE RECORDINGS IN ' + l.name.toUpperCase();
      li.onclick = async () => { if (await Replays.allow().catch(() => false)) showPicker(); else li.lastChild.textContent = 'The browser said no. Click to be asked again, or choose the folder again above'; };
      ul.appendChild(li);
    } else if (!l.recordings.length) {
      const li = document.createElement('li'); li.className = 'empty';
      li.textContent = window.HOSTED ? hostedNote(l) : l.offline ? 'The recordings list needs the server: start it with start.bat (or start.sh), or use OPEN A FILE above.' : 'No recordings yet. In the game\'s settings, on the TACVIEW tab, turn on auto-start recording, then fly. Or try the DEMO above.';
      ul.appendChild(li);
    }
    listRecs(ul, l.recordings);
    $('recfind').hidden = l.recordings.length < 9; if ($('recfind').hidden) $('recfind').value = '';
    sift();
    // back where it was, the one that's open in view and ready for the arrows
    fillIn();
    const box = ul.closest('.inner'), at = recRows.find((r) => r.f && r.f.id === lastOpened && !r.li.hidden);
    box.scrollTop = place;
    const inView = () => { const a = at.li.getBoundingClientRect(), b = box.getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; };
    if (at && shownFor !== lastOpened && !inView()) at.li.scrollIntoView({ block: 'center' });   // (once: scrolled away from since, it's left there)
    shownFor = lastOpened;
    if (!quiet && !$('picker').hidden && window.matchMedia && matchMedia('(pointer: fine)').matches) {
      if (at && inView()) at.li.focus({ preventScroll: true }); else if (!$('recfind').hidden) { $('recfind').focus({ preventScroll: true }); $('recfind').select(); }
    }
    // the folders searched, folded away: only those that are there (all of them from an older server)
    const fl = $('folders'); fl.textContent = '';
    const there = l.folders.filter((x, i) => x && (!l.exists || l.exists[i]));
    if (there.length) {
      const d = document.createElement('details'), s = document.createElement('summary'), ul = document.createElement('ul');
      s.textContent = 'LOOKING IN ' + there.length + ' FOLDER' + (there.length === 1 ? '' : 'S');
      for (const f of there) { const li = document.createElement('li'); li.textContent = f; ul.appendChild(li); }
      if (l.kept && l.kept.n) { const p = document.createElement('p'); p.textContent = l.kept.n + (l.kept.n === 1 ? ' FLIGHT' : ' FLIGHTS') + ' KEPT IN THIS BROWSER · ' + Math.max(1, Math.round(l.kept.size / 1048576)) + ' MB: they open without the folder'; d.append(p); }
      if (l.name) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'FORGET THIS FOLDER'; b.onclick = async () => { await Replays.forget(); showPicker(); }; ul.appendChild(b); }
      d.append(s, ul); fl.appendChild(d);
    }
  }

  function setStatus(msg) {
    $('status').classList.toggle('said', !!msg);
    const st = [];
    if (msg) st.push(msg);
    else if (state.rec) {
      const inPlan = state.rec.isPlan;   // (there's less room for it there, and the plan's title is the mission's)
      st.push(look.name + ' // ' + look.era + (state.demo ? ' · DEMO: A NEW LOOK EVERY ' + DEMO_EVERY / 1000 + ' S · D TO STOP' : inPlan ? '' : ' · M TO CHANGE'));
      const GW = {}, every = contourStep ? ' · EVERY ' + contourStep + ' M' : '';
      for (const g of GROUNDS) GW[g] = GROUND_NAME[g] + (g === 'wire' ? '' : every) + ' · HEIGHTS ×' + state.exag;
      if (terrainMap && (relief || painted)) st.push(terrainMap.name + ' · ' + GW[state.ground] + (inPlan ? '' : ' · G TO CHANGE'));
      if (Tools.mission()) {
        if (!inPlan) st.push('MISSION: ' + Tools.mission().name.toUpperCase() + ' · B FOR THE BRIEFING');
        const sky = Tools.skyNow(); if (sky) st.push((sky.start ? 'AT THE START: ' : '') + Tools.skyBits(sky.e).filter((b) => !/^CLOUD /.test(b)).join(' · '));   // (a recording doesn't say how it changed)
      }
      else if (otherGame(state.rec)) st.push('RECORDED IN ' + otherGame(state.rec).toUpperCase() + ' · NO MAP FOR IT · GRID 10 KM');
      else if (terrainMap && !relief && !painted && !Game.hasSource()) st.push('NO GROUND YET: PRESS O AND CHOOSE YOUR GAME FOLDER');
      else if (!terrainMap && !Game.ready()) st.push('NO MAPS YET: PRESS O AND CHOOSE YOUR GAME FOLDER · GRID 10 KM');
      else if (!terrainMap) st.push(Game.small() ? 'THIS MAP ISN\'T BUILT IN: PRESS O AND CHOOSE YOUR GAME FOLDER · GRID 10 KM' : 'A MAP YOUR GAME FILES DON\'T HAVE · GRID 10 KM');
      if (state.rec.flat) st.push('FLAT-WORLD RECORDING');
      if (state.rec.kills.some((k) => k.inferred)) st.push('KILLS WORKED OUT: THE FILE HAS NO KILL EVENTS');
      if (state.rec.meta.Theater && !terrainMap && !otherGame(state.rec)) st.push('MAP ' + state.rec.meta.Theater.replace(/^NuclearOption\./, '').toUpperCase());
      // (W is kept between visits, so a stray press would otherwise hide them for good)
      if (!state.weapons) st.push('WEAPONS AND FLARES HIDDEN · W TO SHOW');
      st.push('? FOR KEYS');
    } else st.push('? FOR KEYS');
    $('status').innerHTML = st.map((s) => '<div></div>').join('');
    [...$('status').children].forEach((d, i) => { d.textContent = st[i]; });
    $('status').classList.toggle('idle', !msg);   // (a phone shows only what's news)
    fitRoster(msg); askGround(msg);
  }
  // the roster starts below the status lines, however many there are
  // (a passing message leaves the list where the standing lines put it: it mustn't move under the pointer)
  let rosterTop = 0;
  function fitRoster(msg) { if (!$('bar').offsetHeight) return; const s = $('status'); let top = Math.max(64, s.offsetTop + s.offsetHeight + 8); if (typeof msg === 'string' && msg) top = Math.max(top, rosterTop); else rosterTop = top; $('roster').style.top = top + 'px'; $('roster').style.maxHeight = 'max(80px, calc(' + ($('bar').offsetTop - top - 20) + 'px - var(--squads-h, 0px)))'; }
  addEventListener('resize', fitRoster);

  async function boot() {
    styleScreen();
    if (window.EMBED) { loading = false; await Embed.start({ map, unitAt, tapSquad, squads: () => squadrons().length, shownName, ground: () => state.ground, setGround }); return; }
    setStatus('LOOKING FOR YOUR GAME…'); Loading.step('game', 'LOOKING FOR YOUR GAME');
    try { await Game.init((m) => { setStatus(m); const [what, ...of] = m.split(' · '); Loading.step('game', what, of.join(' · ')); }); } catch (e) { console.error(e); }
    Loading.done('game');
    loading = false;
    gameNote();
    setStatus();
    const asked = new URLSearchParams(location.search).get('id'), want = asked || store.get('last', null);
    if (await Plan.fromLink()) return;   // the address has a plan in it
    if (Plan.gameReady()) return;   // PLAN was pressed while the files were read
    if (state.rec || Plan.active()) return;   // (or a file dropped)
    // a plan open when the page was last closed: back to it
    if (!asked && await Plan.resume()) return;
    Loading.step('list', 'FINDING YOUR RECORDINGS');
    const l = await fetchList().finally(() => setTimeout(() => Loading.done('list'), 0));   // (done once the one to open has begun)
    // (by its name as well: links from before 2026.12.23 numbered the folders)
    const f = (want && (l.recordings.find((r) => r.id === want) || l.recordings.find((r) => r.name === String(want).replace(/^\d+\//, '')))) || null;
    if (f && !f.away) await openFromServer(f);
    else showPicker(true);
  }

  window.aar = { state, map, setLook, close: () => { watched = 9; close(state.rec); }, ground: () => ({ relief, terrainMap, look, draped }) };   // for poking at from the console
})();
