/* What a side could see: MY SIDE'S VIEW, for a replay or a game still being played.
 *
 * The recording has everything in it and doesn't say who has spotted what, so this is worked
 * out again the way the game does it (0.35), from where everyone was and the game's own figures
 * for each unit (sight-table.js):
 *  - radars find aircraft and weapons, by how big they are on radar and how much clutter the
 *    ground makes; never vehicles, ships or buildings
 *  - eyes find anything near enough to be seen, by how big it is
 *  - either needs a clear line over the ground
 *  - a missile after one of your aircraft is noticed near it, and some aircraft can tell where
 *    a radar that's on them is
 *  - whatever one of a side finds, all of it knows, for 4 seconds; after that, only where it was
 * It's an estimate: jamming, power, trees and houses, and what a jet carries under its wings
 * (which shows on radar) aren't in the recording.
 *
 * Worked out for a moment every STEP seconds, a few at a time (work), and each on its own: so
 * those by where you are in the recording come first.
 *
 * window.Sight = { make(rec, side, ground) -> S, row(name), sweep }
 *   ground: null, or { heights, w, h, size: [metres across, down] } (row by row from the north-west)
 *   S.work(t, ms) -> how much is done, 0 to 1;  S.ready(t);  S.grow() once a live one's longer
 *   S.of(o, t) -> null: known, and where it is (or it's not hidden from anyone); else
 *     { at: when it was last seen, or null: never yet };  S.since(o, t) -> seen without a break since
 *   sweep(ground, x, y, z, azimuths, steps, pace, above) -> what's in its line of sight, for drawing
 *   S.from(o, t, list) -> { sees, by }: what one unit finds of these, and which of them find it
 */
(function () {
  'use strict';
  const SLACK = 12;   // metres the ground can be over a line without blocking it, on the smallest maps
  const DEG = 111319.49, STEP = 2, KEPT = 4, EARTH = 12742000;   // (the last: twice its radius)
  const FOUND = new Set(['air', 'heli', 'ground', 'sea', 'building', 'missile', 'bomb']), FLIES = new Set(['air', 'heli', 'missile', 'bomb']);
  const NEAR = 15000;   // metres: no eyes in the game reach further
  const WARNED = 5000;   // metres: how near a missile is noticed by what it's after
  const BURNS = 5, FLARE = 4000;   // a missile's motor, seen from further off while it burns: seconds, metres
  // one the table hasn't got (from a mod, say), by its kind: as something ordinary of the sort
  const ANY = {
    air: [0.1, 3000, 4, 8, [[[10000, 1, 2000], 0]]], heli: [0.03, 2500, 4, 8, [[[10000, 1.5, 2000], 0]]], ground: [1, 5500, 3, 4, [[[4000, 1, 250], 0]]],
    sea: [1, 15000, 20, 50, [[[9000, 1, 500], 0]]], building: [1, 8000, 10, 20, []], missile: [0.02, 2000, 0.3, 1.5, []], bomb: [0.1, 2500, 0.3, 1.2, []],
  };
  const SAME = { l7: 'linebreaker_ifv' };   // known by another name in older files
  const row = (name) => { const k = String(name).toLowerCase(); return (window.SIGHT_TABLE || {})[SAME[k] || k] || null; };

  function make(rec, side, ground) {
    const seen = new Map();   // what isn't theirs -> { i0: the first moment it's there for, a: a byte for each since, 1 if they had it }
    let done = new Uint8Array(0), left = 0, version = 0, mine = [], theirs = [];
    const count = () => Math.floor((rec.end - rec.start) / STEP) + 1;
    const sideOf = (o, t) => (o.turns ? ACMI.sideAt(o, t) : o.side), known = new Map();   // known: what's worked out about each, once
    function about(o) {
      const u = row(o.name) || ANY[o.kind], e = { o, u, flies: FLIES.has(o.kind), x: 0, y: 0, z: 0, up: 0, spd: 0, hdg: 0, pitch: 0, by: null, eyes: 0, radar: 0, at: -1, on: false, put: false };
      for (const [a, b] of u[4]) { if (a) e.eyes = Math.max(e.eyes, a[0]); if (b) e.radar = Math.max(e.radar, b[0]); }
      known.set(o, e); return e;
    }
    function grow() {
      mine = []; theirs = [];   // (gone over again: a base changes hands, and a weapon's side can come late)
      for (const o of rec.objects) {
        if (!FOUND.has(o.kind) || o.planTok) continue;
        const e = known.get(o) || about(o);
        if ((o.side === side || o.turns) && (e.eyes || e.radar)) mine.push(e);
        if ((o.side !== side && o.side !== 'neutral') || o.turns) theirs.push(e);
      }
      const n = count();
      if (n > done.length) { const d = new Uint8Array(n + (rec.live ? 900 : 0)); d.set(done); done = d; }
      left = 0; for (let i = 0; i < n; i++) if (!done[i]) left++;
    }

    // ---------- over the ground ----------
    // How high the ground gets in each square of BLOCK by BLOCK of its points, so a line well
    // over all of one can step across it
    const g = ground && ground.heights ? ground : null, BLOCK = 16;
    let tops = null, tw = 0, th = 0;
    if (g) {
      tw = Math.ceil(g.w / BLOCK); th = Math.ceil(g.h / BLOCK); tops = new Float32Array(tw * th);
      // (a point more each way: heights are read between one and the next)
      for (let r = 0; r < th; r++) for (let c = 0; c < tw; c++) {
        let m = 0;
        for (let y = Math.max(0, r * BLOCK - 1); y <= Math.min(g.h - 1, (r + 1) * BLOCK); y++) for (let x = Math.max(0, c * BLOCK - 1); x <= Math.min(g.w - 1, (c + 1) * BLOCK); x++) m = Math.max(m, g.heights[y * g.w + x]);
        tops[r * tw + c] = m;
      }
    }
    const high = (c, r) => {   // the ground at a point of the grid, between its four neighbours
      const c0 = Math.max(0, Math.min(g.w - 2, Math.floor(c))), r0 = Math.max(0, Math.min(g.h - 2, Math.floor(r))), i = r0 * g.w + c0, H = g.heights;
      const fc = Math.max(0, Math.min(1, c - c0)), fr = Math.max(0, Math.min(1, r - r0)), a = H[i] + (H[i + 1] - H[i]) * fc;
      return a + (H[i + g.w] + (H[i + g.w + 1] - H[i + g.w]) * fc - a) * fr;
    };
    const under = (x, y) => (g ? Math.max(0, high((x + g.size[0] / 2) / g.size[0] * g.w - 0.5, (g.size[1] / 2 - y) / g.size[1] * g.h - 0.5)) : 0);
    // Whether one can be seen from another. The points are up to 300 m apart, so the ground by
    // either end isn't known well enough to block it
    function clear(a, b) {
      if (!g) return true;
      const za = a.z + (a.flies ? 0 : a.u[2] * 0.9), zb = b.z + b.u[2] * 0.4, kx = g.w / g.size[0], ky = g.h / g.size[1];
      const c0 = (a.x + g.size[0] / 2) * kx - 0.5, r0 = (g.size[1] / 2 - a.y) * ky - 0.5, dc = (b.x - a.x) * kx, dr = (a.y - b.y) * ky, n = Math.hypot(dc, dr);
      if (n < 3) return true;
      const slack = SLACK * Math.min(1, (1 / kx) / 320), end = 1 - 1.5 / n;
      for (let f = 1.5 / n; f < end;) {
        const c = c0 + dc * f, r = r0 + dr * f, z = za + (zb - za) * f;
        if (c < 0 || r < 0 || c >= g.w || r >= g.h) { f += 1 / n; continue; }   // (open sea past the edge)
        const bc = c >> 4, br = r >> 4, top = tops[br * tw + bc];
        // out of this square: at the nearer of the two edges it's heading for
        const fx = dc > 0 ? ((bc + 1) * BLOCK - c0) / dc : dc < 0 ? (bc * BLOCK - c0) / dc : 2, fy = dr > 0 ? ((br + 1) * BLOCK - r0) / dr : dr < 0 ? (br * BLOCK - r0) / dr : 2;
        const out = Math.min(end, Math.max(f, Math.min(fx, fy)));
        if (Math.min(z, za + (zb - za) * out) + slack >= top) { f = out + 0.01 / n; continue; }
        if (high(c, r) > z + slack) return false;
        f += 1 / n;
      }
      return true;
    }

    // ---------- a moment ----------
    function place(e, t) {
      const o = e.o;
      if (t < o.t0 || t > o.t1 || (o.destroyedAt !== null && o.destroyedAt <= t)) return false;
      if (o.kind === 'building' && e.put) return true;
      const s = ACMI.stateAt(o, t);
      if (!s) return false;
      e.x = s.lon * DEG; e.y = s.lat * DEG; e.hdg = s.hdg || 0; e.pitch = s.pitch || 0; e.spd = s.spd || 0;
      const low = under(e.x, e.y);
      if (e.flies) { e.z = Math.max(s.alt || 0, low); const agl = ACMI.valueAt(o, 'AGL', t); e.up = Math.max(0.5, agl !== null && agl !== '' ? +agl : e.z - low); }
      else { e.z = Math.max(0, g ? low : s.alt || 0); e.up = 0.5; }
      e.put = true;
      return true;
    }
    const lit = (e, t) => { const m = ACMI.valueAt(e.o, 'RadarMode', t); return m === null || m === '' || +m > 0; };   // (its radar on; those that don't say are)
    const horizon = (a, b, flat) => Math.sqrt(EARTH * Math.max(0, a.z + (a.flies ? 0 : a.u[2] * 0.9))) + Math.sqrt(EARTH * Math.max(0, b.z)) >= flat;
    function inCone(a, b, cone, dx, dy, dz, d) {
      if (!(cone > 0) || cone >= 180) return true;
      const h = a.hdg * Math.PI / 180, p = a.pitch * Math.PI / 180, cp = Math.cos(p);
      return (dx * Math.sin(h) * cp + dy * Math.cos(h) * cp + dz * Math.sin(p)) / d >= Math.cos(cone * Math.PI / 180);
    }
    // One looking for another: 0 no, 1 by eye, 2 by radar
    function finds(a, b, t) {
      const dx = b.x - a.x, dy = b.y - a.y, far = Math.max(a.eyes, b.flies && a.on ? a.radar * 2 : 0);
      if (dx > far || dx < -far || dy > far || dy < -far) return 0;
      const dz = b.z - a.z, flat = Math.hypot(dx, dy), d = Math.max(1, Math.hypot(flat, dz)), u = b.u;
      if (d > far) return 0;
      let how = 0;
      for (const [eye, radar] of a.u[4]) {
        if (eye && d <= eye[0] && b.spd <= eye[2] && d <= (u[1] + (b.o.kind === 'missile' && t - b.o.t0 < BURNS ? FLARE : 0)) * eye[1]) { how = 1; break; }
        if (!radar || !b.flies || !a.on || d > radar[0] * 2) continue;
        let clutter = 2 * u[3] * u[3] / (b.up * b.up);
        const sees = Math.sqrt(EARTH * Math.max(0, a.z));
        if (flat < sees && b.z < a.z * (1 - flat / sees)) clutter += Math.min(d, 1000) * (a.z - b.z) / (d * b.up);   // looking down on it
        if (Math.min(radar[0] / d * Math.pow(u[0], 0.25), radar[1]) - clutter * radar[3] < radar[2]) continue;
        if (!horizon(a, b, flat) || !inCone(a, b, radar[5], dx, dy, dz, d)) continue;
        how = 2; break;
      }
      return how && clear(a, b) ? how : 0;
    }
    // a radar of theirs, sweeping one of ours that can tell where it is
    function swept(a, b) {
      if (!b.radar || !b.on || (a.u[5] === 1 && b.flies)) return false;
      const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, flat = Math.hypot(dx, dy), d = Math.max(1, Math.hypot(flat, dz));
      return b.u[4].some(([, r]) => r && d <= r[0] * 2 && inCone(b, a, r[5], dx, dy, dz, d)) && horizon(b, a, flat) && clear(b, a);
    }
    function moment(i) {
      const t = rec.start + i * STEP, ears = [], radars = [], near = new Map(), held = new Set();
      for (const e of mine) {
        if (t < e.o.t0 || t > e.o.t1 || (e.o.turns && ACMI.sideAt(e.o, t) !== side) || !place(e, t)) continue;
        e.on = !!e.radar && lit(e, t); e.at = i;
        if (e.on) radars.push(e);
        if (e.eyes) { const k = Math.floor(e.x / NEAR) * 4096 + Math.floor(e.y / NEAR), l = near.get(k); if (l) l.push(e); else near.set(k, [e]); }
        if (e.u[5]) ears.push(e);
        if (e.o.locks) for (const id of ACMI.locksAt(e.o, t)) held.add(id);
      }
      for (const b of theirs) {
        if (t < b.o.t0 || t > b.o.t1) continue;
        let r = seen.get(b.o);
        if (b.o.kind === 'building' && r && r.first < i) continue;   // (it isn't going anywhere)
        if ((b.o.turns && (ACMI.sideAt(b.o, t) === side || ACMI.sideAt(b.o, t) === 'neutral')) || !place(b, t)) continue;
        let got = !!b.by && b.by.at === i && !!finds(b.by, b, t);   // whoever had it last most likely still does
        const look = (l) => { for (const a of l) if (a !== b.by && finds(a, b, t)) { b.by = a; return true; } return false; };
        if (!got) {   // eyes reach no further than the squares round it; radars do, but only find what flies
          const cx = Math.floor(b.x / NEAR), cy = Math.floor(b.y / NEAR);
          for (let x = cx - 1; x <= cx + 1 && !got; x++) for (let y = cy - 1; y <= cy + 1 && !got; y++) { const l = near.get(x * 4096 + y); if (l) got = look(l); }
          if (!got && b.flies) got = look(radars);
        }
        if (!got && b.o.kind === 'missile') {
          const at = rec.byId.get(ACMI.valueAt(b.o, 'LockedTarget', t));
          if (at && (at.kind === 'air' || at.kind === 'heli') && sideOf(at, t) === side) { const s = ACMI.stateAt(at, t); if (s && Math.hypot(s.lon * DEG - b.x, s.lat * DEG - b.y, s.alt - b.z) <= WARNED) got = true; }
        }
        if (!got && b.radar && ears.length) { b.on = lit(b, t); got = ears.some((a) => swept(a, b)); }
        if (!got && !r) got = held.has(b.o.id);   // nothing can be locked that they don't know of, however they came to
        if (!got) continue;
        if (!r) seen.set(b.o, r = { i0: Math.max(0, Math.floor((b.o.t0 - rec.start) / STEP)), a: new Uint8Array(8), first: Infinity, i: -1, v: -1, last: -1 });
        const k = i - r.i0;
        if (k >= r.a.length) { const a = new Uint8Array(Math.max(k + 1, r.a.length * 2)); a.set(r.a); r.a = a; }
        r.a[k] = 1; r.first = Math.min(r.first, i);
      }
      done[i] = 1; left--;
    }

    const index = (t) => Math.max(0, Math.min(count() - 1, Math.floor((t - rec.start) / STEP)));
    const clock = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
    let back = -1, on = 0, aim = -1;   // where the work's got to: back from where you are, then on from it
    function work(t, ms) {
      if (left <= 0) return 1;
      const n = count(), i = index(t), until = clock() + ms;
      if (i !== aim) { aim = back = i; on = i + 1; }
      do {
        while (back >= 0 && done[back]) back--;
        if (back >= 0) { moment(back--); continue; }
        while (on < n && done[on]) on++;
        if (on >= n) break;
        moment(on++);
      } while (left > 0 && clock() < until);
      version++;
      return 1 - Math.max(0, left) / n;
    }
    // the last moment they had it, up to this one (-1: not yet)
    function last(o, i) {
      const r = seen.get(o);
      if (!r) return -1;
      if (r.i === i && r.v === version) return r.last;
      let k = Math.min(i - r.i0, r.a.length - 1);
      const stop = r.v === version && r.i < i ? r.i - r.i0 : -1;   // (moving on: what it was is as far back as there's to look)
      while (k > stop && !r.a[k]) k--;
      r.last = k > stop ? k + r.i0 : stop >= 0 ? r.last : -1;
      r.i = i; r.v = version;
      return r.last;
    }
    function of(o, t) {
      const s = sideOf(o, t);
      if (s === side || s === 'neutral' || !FOUND.has(o.kind)) return null;
      const n = last(o, index(t));
      if (n < 0) return { at: null };
      const at = Math.max(rec.start + n * STEP, o.t0);
      return o.kind === 'building' || t - at < KEPT ? null : { at: at + KEPT };   // (where it is is known for that long after)
    }
    function since(o, t) {
      const r = seen.get(o); if (!r) return t;
      let k = last(o, index(t)) - r.i0, miss = 0, from = k;
      while (k >= 0 && miss < 2) { if (r.a[k]) { from = k; miss = 0; } else miss++; k--; }
      return rec.start + (from + r.i0) * STEP;
    }
    // What one unit finds of these, right now, and which of them find it: [{ o, how }], how as in finds()
    function from(o, t, list) {
      const e = known.get(o) || (FOUND.has(o.kind) ? about(o) : null), sees = [], by = [], s = sideOf(o, t);
      if (!e || !place(e, t)) return { sees, by };
      e.on = !!e.radar && lit(e, t);
      for (const x of list) {
        const q = sideOf(x, t);
        if (x === o || q === s || q === 'neutral' || !FOUND.has(x.kind)) continue;
        const b = known.get(x) || about(x);
        if (!place(b, t)) continue;
        b.on = !!b.radar && lit(b, t);
        const how = finds(e, b, t), back = finds(b, e, t);
        if (how) sees.push({ o: x, how });
        if (back) by.push({ o: x, how: back });
      }
      return { sees, by };
    }
    grow();
    return { rec, side, ground, work, grow, of, since, from, lit: (o, t) => lit({ o }, t), ready: (t) => !!done[index(t)], left: () => left, seen };
  }
  // Which of the ground round a point something there can see over the hills and the horizon, by the
  // same rules: out along each azimuth (radians), whether one flying `above` metres up is in sight at
  // the middle of each `pace` metres. A byte for each, one azimuth after another. In metres
  function sweep(g, x, y, z, azimuths, steps, pace, above) {
    const out = new Uint8Array(azimuths.length * steps), own = Math.sqrt(EARTH * Math.max(0, z));
    if (!g) return out.fill(1);
    const kx = g.w / g.size[0], ky = g.h / g.size[1], H = g.heights, w = g.w, h = g.h, near = 1.5 / kx, slack = SLACK * Math.min(1, (1 / kx) / 320);
    const c0 = (x + g.size[0] / 2) * kx - 0.5, r0 = (g.size[1] / 2 - y) * ky - 0.5;
    for (let a = 0, i = 0; a < azimuths.length; a++) {
      const dc = Math.sin(azimuths[a]) * kx, dr = -Math.cos(azimuths[a]) * ky;
      let steep = -Infinity;   // the steepest look up any of the ground so far needs
      for (let k = 0; k < steps; k++, i++) {
        const d = (k + 0.5) * pace, c = c0 + dc * d, r = r0 + dr * d;
        let up = 0;
        if (c >= 0 && r >= 0 && c < w - 1 && r < h - 1) {   // (past the edge it's open sea)
          const ci = c | 0, ri = r | 0, n = ri * w + ci, fc = c - ci, t = H[n] + (H[n + 1] - H[n]) * fc;
          up = Math.max(0, t + (H[n + w] + (H[n + w + 1] - H[n + w]) * fc - t) * (r - ri));
        }
        if ((up + above - z) / d >= steep && d <= own + Math.sqrt(EARTH * (up + above))) out[i] = 1;
        if (d > near) { const s = (up - slack - z) / d; if (s > steep) steep = s; }
      }
    }
    return out;
  }
  window.Sight = { make, row, sweep, STEP };
})();
