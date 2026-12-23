/*
 * RaceTrack engine: track geometry, movement rules and an exact solver.
 *
 * Coordinates are in grid units; cars always sit on integer grid points.
 * A track is a closed centre line (built from turtle-style commands) with a
 * width at every point. The drivable area is the union of the capsules around
 * the centre-line segments; it is rasterised into a fine bitmap so that
 * "does this move stay on the track?" is a fast lookup.
 *
 * Works in the browser (global RTEngine) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  const RES = 8;            // bitmap cells per grid unit
  const STEP = 0.25;        // centre-line sampling step
  const MARGIN = 1.5;       // empty space around the track
  const VMAX = 12;          // solver velocity bound per axis
  const VD = 2 * VMAX + 1;
  const NV = VD * VD;
  const INF = 0xffff;

  // ---------------------------------------------------------------- geometry

  function distToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - px, ey = ay + dy * t - py;
    return Math.sqrt(ex * ex + ey * ey);
  }

  /** Follow the turtle commands of a track definition and return the centre line. */
  function traceCentreLine(def) {
    let x = 0.5, y = 0, th = 0, w = def.width;
    const pts = [{ x, y, w }];
    let turn = 0;
    for (const cmd of def.path) {
      const type = cmd[0];
      let len, dth = 0, w1;
      if (type === 'S') {
        len = cmd[1];
        w1 = cmd[2] != null ? cmd[2] : w;
      } else if (type === 'L' || type === 'R') {
        const ang = (cmd[1] * Math.PI) / 180;
        len = ang * cmd[2];
        dth = type === 'R' ? ang : -ang; // y grows downwards: "right" is clockwise
        w1 = cmd[3] != null ? cmd[3] : w;
      } else {
        throw new Error('Unknown track command ' + type + ' in ' + def.id);
      }
      const n = Math.max(1, Math.round(len / STEP));
      const w0 = w;
      for (let i = 1; i <= n; i++) {
        const h = th + (dth * (i - 0.5)) / n;
        x += (Math.cos(h) * len) / n;
        y += (Math.sin(h) * len) / n;
        // smoothstep width changes so they blend in
        const f = i / n, sf = f * f * (3 - 2 * f);
        pts.push({ x, y, w: w0 + (w1 - w0) * sf });
      }
      th += dth;
      turn += dth;
      w = w1;
    }
    return { pts, turn, endWidth: w };
  }

  function buildTrack(def) {
    const traced = traceCentreLine(def);
    let pts = traced.pts;

    // Close the loop: spread any end-point mismatch along the whole lap.
    const first = pts[0], last = pts[pts.length - 1];
    const errX = last.x - first.x, errY = last.y - first.y;
    const s = [0];
    for (let i = 1; i < pts.length; i++) {
      s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    const total = s[s.length - 1];
    pts = pts.map((p, i) => ({ x: p.x - (errX * s[i]) / total, y: p.y - (errY * s[i]) / total, w: p.w }));
    pts.pop(); // last point duplicates the first

    // Shift by whole units so the start line stays between grid columns.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x - p.w / 2);
      minY = Math.min(minY, p.y - p.w / 2);
      maxX = Math.max(maxX, p.x + p.w / 2);
      maxY = Math.max(maxY, p.y + p.w / 2);
    }
    const sx = Math.ceil(MARGIN - minX), sy = Math.ceil(MARGIN - minY);
    for (const p of pts) { p.x += sx; p.y += sy; }
    const W = Math.ceil(maxX + sx + MARGIN), H = Math.ceil(maxY + sy + MARGIN);

    const n = pts.length;
    const cx = new Float64Array(n), cy = new Float64Array(n), cr = new Float64Array(n), cs = new Float64Array(n);
    for (let i = 0; i < n; i++) { cx[i] = pts[i].x; cy[i] = pts[i].y; }
    // radius of segment i -> i+1
    for (let i = 0; i < n; i++) cr[i] = (pts[i].w + pts[(i + 1) % n].w) / 4;
    for (let i = 1; i < n; i++) cs[i] = cs[i - 1] + Math.hypot(cx[i] - cx[i - 1], cy[i] - cy[i - 1]);
    const length = cs[n - 1] + Math.hypot(cx[0] - cx[n - 1], cy[0] - cy[n - 1]);

    // Rasterise the drivable area.
    const BW = W * RES + 1, BH = H * RES + 1;
    const bm = new Uint8Array(BW * BH);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = cx[i], ay = cy[i], bx = cx[j], by = cy[j], r = cr[i];
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) * RES));
      const x1 = Math.min(BW - 1, Math.ceil((Math.max(ax, bx) + r) * RES));
      const y0 = Math.max(0, Math.floor((Math.min(ay, by) - r) * RES));
      const y1 = Math.min(BH - 1, Math.ceil((Math.max(ay, by) + r) * RES));
      for (let yy = y0; yy <= y1; yy++) {
        const row = yy * BW;
        for (let xx = x0; xx <= x1; xx++) {
          if (bm[row + xx]) continue;
          if (distToSeg(xx / RES, yy / RES, ax, ay, bx, by) <= r) bm[row + xx] = 1;
        }
      }
    }

    // Grid points on the track.
    const GW = W + 1, GH = H + 1;
    const idx = new Int32Array(GW * GH).fill(-1);
    const px = [], py = [];
    for (let y = 0; y <= H; y++) {
      for (let x = 0; x <= W; x++) {
        if (bm[y * RES * BW + x * RES]) {
          idx[y * GW + x] = px.length;
          px.push(x);
          py.push(y);
        }
      }
    }

    const track = {
      def, id: def.id, name: def.name, W, H, GW, GH,
      n, cx, cy, cr, cs, length,
      bm, BW, BH,
      idx, px: Int16Array.from(px), py: Int16Array.from(py),
      closureError: Math.hypot(errX, errY),
      turnError: Math.abs(Math.abs(traced.turn) - 2 * Math.PI) * 180 / Math.PI,
      widthError: Math.abs(traced.endWidth - def.width),
    };

    // Checkpoints: index 0 is the start/finish line, the others must be
    // crossed in order before a lap counts.
    const K = Math.max(3, Math.round(length / 30));
    track.cps = [];
    for (let j = 0; j <= K; j++) {
      const k = j === 0 ? 0 : Math.round((j * n) / (K + 1));
      let tx, ty;
      if (j === 0) { tx = 1; ty = 0; } // every track starts heading right
      else {
        tx = cx[(k + 1) % n] - cx[(k - 1 + n) % n];
        ty = cy[(k + 1) % n] - cy[(k - 1 + n) % n];
        const l = Math.hypot(tx, ty); tx /= l; ty /= l;
      }
      track.cps.push({ cx: cx[k], cy: cy[k], tx, ty, nx: -ty, ny: tx, h: cr[k] + 0.6, k });
    }
    track.startGrid = computeStartGrid(track);
    return track;
  }

  // ------------------------------------------------------------- track tests

  function onTrackF(t, x, y) {
    const bx = Math.round(x * RES), by = Math.round(y * RES);
    if (bx < 0 || by < 0 || bx >= t.BW || by >= t.BH) return false;
    return t.bm[by * t.BW + bx] === 1;
  }

  function pointIndex(t, x, y) {
    if (x < 0 || y < 0 || x > t.W || y > t.H) return -1;
    return t.idx[y * t.GW + x];
  }

  function isOnTrack(t, x, y) { return pointIndex(t, x, y) >= 0; }

  /** True when the straight move from (x0,y0) to (x1,y1) never leaves the track. */
  function segOK(t, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * RES));
    const bm = t.bm, BW = t.BW, BH = t.BH;
    for (let i = 0; i <= steps; i++) {
      const bx = Math.round((x0 + (dx * i) / steps) * RES);
      const by = Math.round((y0 + (dy * i) / steps) * RES);
      if (bx < 0 || by < 0 || bx >= BW || by >= BH || !bm[by * BW + bx]) return false;
    }
    return true;
  }

  /** Last point of the move that is still on the track (where the car hits the wall). */
  function exitPoint(t, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * RES * 2));
    let lx = x0, ly = y0;
    for (let i = 1; i <= steps; i++) {
      const x = x0 + (dx * i) / steps, y = y0 + (dy * i) / steps;
      if (!onTrackF(t, x, y)) break;
      lx = x; ly = y;
    }
    return { x: lx, y: ly };
  }

  /** Does the move cross checkpoint line cp? Returns {dir:+1|-1, t} or null. */
  function crossLine(cp, ax, ay, bx, by) {
    const sa = (ax - cp.cx) * cp.tx + (ay - cp.cy) * cp.ty;
    const sb = (bx - cp.cx) * cp.tx + (by - cp.cy) * cp.ty;
    let dir;
    if (sa <= 0 && sb > 0) dir = 1;
    else if (sa > 0 && sb <= 0) dir = -1;
    else return null;
    const f = sa / (sa - sb);
    const ix = ax + (bx - ax) * f, iy = ay + (by - ay) * f;
    const lat = (ix - cp.cx) * cp.nx + (iy - cp.cy) * cp.ny;
    if (Math.abs(lat) > cp.h) return null;
    return { dir, t: f };
  }

  function computeStartGrid(t) {
    const fin = t.cps[0];
    const r = t.cr[0];
    const cand = [];
    for (let i = 0; i < t.px.length; i++) {
      const x = t.px[i], y = t.py[i];
      const side = (x - fin.cx) * fin.tx + (y - fin.cy) * fin.ty;
      const lat = (x - fin.cx) * fin.nx + (y - fin.cy) * fin.ny;
      if (side > 0 && side <= 6 && Math.abs(lat) <= r - 0.6) cand.push({ x, y, side, lat });
    }
    cand.sort((a, b) => a.side - b.side || Math.abs(a.lat) - Math.abs(b.lat) || a.lat - b.lat);
    const chosen = [];
    for (const c of cand) {
      if (chosen.every((o) => Math.hypot(o.x - c.x, o.y - c.y) >= 1.4)) chosen.push(c);
      if (chosen.length === 4) break;
    }
    return chosen.map((c) => ({ x: c.x, y: c.y }));
  }

  /** Arc-length position of the closest centre-line point (for live standings). */
  function arcPosition(t, x, y) {
    let best = Infinity, bi = 0;
    for (let i = 0; i < t.n; i += 2) {
      const dx = t.cx[i] - x, dy = t.cy[i] - y;
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = i; }
    }
    return t.cs[bi];
  }

  // ------------------------------------------------------------------ solver

  /**
   * Exact "moves until the start/finish line is crossed" for every
   * (position, velocity) state, computed by backwards breadth-first search.
   * Moves that cross the line backwards are not allowed. INF means the car
   * can no longer avoid a crash (or is going faster than VMAX).
   *
   * Two tables are built:
   *   final - crossing the line ends the race, so the speed after it is irrelevant.
   *   lap   - the car must survive the crossing, i.e. the state right after it
   *           must itself be able to come round again (a fixed point).
   */
  function solve(t) {
    const NP = t.px.length;
    const NS = NP * NV;
    const fin = t.cps[0];
    const { px, py, idx, GW, W, H } = t;
    const queue = new Int32Array(NS);

    // Moves that cross the line forwards, as [fromPoint, toPoint, wx, wy, toPointIndex].
    const crossings = [];
    for (let qi = 0; qi < NP; qi++) {
      const qx = px[qi], qy = py[qi];
      const sb = (qx - fin.cx) * fin.tx + (qy - fin.cy) * fin.ty;
      if (sb <= 0 || sb > VMAX + 1) continue;
      for (let wy = -VMAX; wy <= VMAX; wy++) {
        const pyy = qy - wy;
        if (pyy < 0 || pyy > H) continue;
        for (let wx = -VMAX; wx <= VMAX; wx++) {
          const pxx = qx - wx;
          if (pxx < 0 || pxx > W) continue;
          const pi = idx[pyy * GW + pxx];
          if (pi < 0) continue;
          const c = crossLine(fin, pxx, pyy, qx, qy);
          if (!c || c.dir !== 1) continue;
          if (!segOK(t, pxx, pyy, qx, qy)) continue;
          crossings.push(pi, wx, wy, qi);
        }
      }
    }

    function bfs(after) {
      const dist = new Uint16Array(NS).fill(INF);
      let qh = 0, qt = 0;
      for (let k = 0; k < crossings.length; k += 4) {
        const pi = crossings[k], wx = crossings[k + 1], wy = crossings[k + 2], qi = crossings[k + 3];
        if (after && after[qi * NV + (wy + VMAX) * VD + (wx + VMAX)] === INF) continue;
        for (let ay = -1; ay <= 1; ay++) {
          const uy = wy - ay;
          if (uy < -VMAX || uy > VMAX) continue;
          for (let ax = -1; ax <= 1; ax++) {
            const ux = wx - ax;
            if (ux < -VMAX || ux > VMAX) continue;
            const s = pi * NV + (uy + VMAX) * VD + (ux + VMAX);
            if (dist[s] === INF) { dist[s] = 1; queue[qt++] = s; }
          }
        }
      }
      while (qh < qt) {
        const s = queue[qh++];
        const d = dist[s];
        const qi = (s / NV) | 0;
        const rem = s - qi * NV;
        const wy = ((rem / VD) | 0) - VMAX;
        const wx = (rem % VD) - VMAX;
        const qx = px[qi], qy = py[qi];
        const pxx = qx - wx, pyy = qy - wy;
        if (pxx < 0 || pyy < 0 || pxx > W || pyy > H) continue;
        const pi = idx[pyy * GW + pxx];
        if (pi < 0) continue;
        if (wx || wy) {
          if (crossLine(fin, pxx, pyy, qx, qy)) continue;
          if (!segOK(t, pxx, pyy, qx, qy)) continue;
        }
        for (let ay = -1; ay <= 1; ay++) {
          const uy = wy - ay;
          if (uy < -VMAX || uy > VMAX) continue;
          for (let ax = -1; ax <= 1; ax++) {
            const ux = wx - ax;
            if (ux < -VMAX || ux > VMAX) continue;
            const s2 = pi * NV + (uy + VMAX) * VD + (ux + VMAX);
            if (dist[s2] === INF) { dist[s2] = d + 1; queue[qt++] = s2; }
          }
        }
      }
      return { dist, count: qt };
    }

    const final = bfs(null).dist;
    let lap = final, count = -1;
    for (let iter = 0; iter < 20; iter++) {
      const r = bfs(lap);
      if (r.count === count) { lap = r.dist; break; }
      lap = r.dist;
      count = r.count;
    }

    function lookup(table, x, y, vx, vy) {
      if (vx < -VMAX || vx > VMAX || vy < -VMAX || vy > VMAX) return INF;
      const pi = pointIndex(t, x, y);
      if (pi < 0) return INF;
      return table[pi * NV + (vy + VMAX) * VD + (vx + VMAX)];
    }
    const g = t.startGrid[0];
    return {
      final: (x, y, vx, vy) => lookup(final, x, y, vx, vy),
      lap: (x, y, vx, vy) => lookup(lap, x, y, vx, vy),
      par: g ? lookup(final, g.x, g.y, 0, 0) : INF,
      states: NS,
    };
  }

  const API = {
    RES, VMAX, INF,
    buildTrack, solve, segOK, exitPoint, crossLine, isOnTrack, pointIndex, onTrackF, arcPosition,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RTEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);
