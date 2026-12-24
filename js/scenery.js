/*
 * Scenery: the ground around the road, kerbs on the corners, and doodled
 * trees, rocks, fields, water and a grandstand. Purely decorative: nothing
 * here changes the rules, and nothing is ever drawn on the road.
 *
 * Everything is placed by hashing grid positions, so a track looks the same
 * on every visit and every screen size (only how much of it shows changes).
 */
(function (root) {
  'use strict';

  const INK = '#2b2a33';
  const LEAVES = ['#9cc17a', '#8bb86c', '#a8cb8a', '#94bd77'];

  // kind, chance per tile, smallest and largest radius
  const THEMES = {
    park: {
      ground: '#e3e9d0', hatch: 'rgba(110, 135, 85, 0.17)',
      objects: [['tree', 0.16, 0.7, 1.25], ['bush', 0.07, 0.35, 0.6]],
      deco: [['tuft', 0.3]], grandstand: true,
    },
    meadow: {
      ground: '#dfeac4', hatch: 'rgba(110, 140, 80, 0.15)',
      objects: [['tree', 0.05, 0.8, 1.3], ['bush', 0.05, 0.35, 0.6]],
      deco: [['flower', 0.32], ['tuft', 0.3]],
    },
    forest: {
      ground: '#d8e4c6', hatch: 'rgba(95, 125, 75, 0.17)',
      objects: [['pine', 0.2, 0.6, 1.0], ['tree', 0.2, 0.7, 1.2], ['bush', 0.05, 0.35, 0.55]],
      deco: [['tuft', 0.25]],
    },
    snow: {
      ground: '#e2e9ef', hatch: 'rgba(105, 135, 170, 0.15)',
      objects: [['pine', 0.15, 0.55, 0.95, true], ['rock', 0.05, 0.45, 0.9]],
      deco: [['drift', 0.07]],
    },
    canyon: {
      ground: '#f0dfc2', hatch: 'rgba(170, 120, 60, 0.16)',
      objects: [['rock', 0.1, 0.5, 1.2], ['cactus', 0.07, 0.35, 0.55]],
      deco: [['pebble', 0.25]], rock: '#d6ae84',
    },
    mountain: {
      ground: '#e4e3d5', hatch: 'rgba(120, 115, 95, 0.16)',
      objects: [['rock', 0.1, 0.35, 0.75], ['pine', 0.14, 0.55, 0.95]], // small rocks: the boulders on the road are the big ones
      deco: [['pebble', 0.25]],
    },
    harbour: {
      ground: '#e6e2d8', hatch: 'rgba(120, 110, 95, 0.13)',
      objects: [['crates', 0.07, 1.1, 1.3], ['bush', 0.02, 0.35, 0.5]],
      deco: [['pebble', 0.08]], water: 'sea',
    },
    farm: {
      ground: '#e4e8cd', hatch: 'rgba(120, 130, 80, 0.12)',
      objects: [['tree', 0.05, 0.7, 1.2], ['bale', 0.05, 0.4, 0.5]],
      deco: [['tuft', 0.2]], fields: true,
    },
    fun: {
      ground: '#e4ead2', hatch: 'rgba(110, 135, 85, 0.15)',
      objects: [['tree', 0.1, 0.7, 1.15], ['bed', 0.06, 0.8, 1.2], ['bush', 0.05, 0.35, 0.55]],
      deco: [['flower', 0.12], ['tuft', 0.2]], grandstand: true,
    },
  };

  function theme(t) {
    const th = THEMES[(t.def && t.def.theme) || 'park'] || THEMES.park;
    const water = (t.def && t.def.water) || th.water || null;
    return Object.assign({}, th, { water });
  }

  // ------------------------------------------------------------ randomness

  function seedOf(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h | 0;
  }
  function hash(a, b, c, d) {
    let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041) + Math.imul(d | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5 | 0;
      return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
    };
  }
  /** Smooth value noise in [0, 1]: groves and clearings rather than an even sprinkle. */
  function noise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, seed, 7), b = hash(ix + 1, iy, seed, 7);
    const c = hash(ix, iy + 1, seed, 7), d = hash(ix + 1, iy + 1, seed, 7);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  // ------------------------------------------------- distance from the road

  /** Distance from every half square to the nearest road (tyre stacks count as road). */
  function edgeField(t) {
    if (t._edge) return t._edge;
    const E = root.RTEngine, RES = E ? E.RES : 8;
    const S = 2, FW = t.W * S + 1, FH = t.H * S + 1;
    const d = new Float32Array(FW * FH);
    const pillars = (t.allFeatures || []).filter((f) => f.type === 'pillar');
    for (let y = 0; y < FH; y++) {
      for (let x = 0; x < FW; x++) {
        const gx = x / S, gy = y / S;
        const bx = Math.min(t.BW - 1, Math.round(gx * RES)), by = Math.min(t.BH - 1, Math.round(gy * RES));
        const road = t.bm[by * t.BW + bx] !== 0 || pillars.some((f) => Math.hypot(gx - f.cx, gy - f.cy) <= f.r);
        d[y * FW + x] = road ? 0 : 1e9;
      }
    }
    const D = Math.SQRT2;
    const relax = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; };
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const i = y * FW + x;
      if (x > 0) relax(i, i - 1, 1);
      if (y > 0) {
        relax(i, i - FW, 1);
        if (x > 0) relax(i, i - FW - 1, D);
        if (x < FW - 1) relax(i, i - FW + 1, D);
      }
    }
    for (let y = FH - 1; y >= 0; y--) for (let x = FW - 1; x >= 0; x--) {
      const i = y * FW + x;
      if (x < FW - 1) relax(i, i + 1, 1);
      if (y < FH - 1) {
        relax(i, i + FW, 1);
        if (x < FW - 1) relax(i, i + FW + 1, D);
        if (x > 0) relax(i, i + FW - 1, D);
      }
    }
    for (let i = 0; i < d.length; i++) d[i] /= S;
    t._edge = { S, FW, FH, d };
    return t._edge;
  }

  function roadDist(t, x, y) {
    const F = edgeField(t);
    const cx = Math.max(0, Math.min(t.W, x)), cy = Math.max(0, Math.min(t.H, y));
    const v = F.d[Math.round(cy * F.S) * F.FW + Math.round(cx * F.S)];
    return v + Math.hypot(x - cx, y - cy);
  }

  function roadBox(t) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < t.n; i++) {
      x0 = Math.min(x0, t.cx[i] - t.cr[i]); x1 = Math.max(x1, t.cx[i] + t.cr[i]);
      y0 = Math.min(y0, t.cy[i] - t.cr[i]); y1 = Math.max(y1, t.cy[i] + t.cr[i]);
    }
    return { x0, y0, x1, y1 };
  }

  // ------------------------------------------------------------ the layout

  /**
   * Work out the water, the grandstand and the places to keep clear, for the
   * part of the board in view = { x0, y0, x1, y1 } (grid units).
   */
  function plan(t, view, th) {
    const keep = []; // places scenery stays off
    const rb = roadBox(t);
    const out = { keep, rivers: [], sea: null, stand: null };

    // the river under the broken bridge carries on off the road
    for (const f of t.allFeatures || []) {
      if (f.type !== 'chasm') continue;
      const nx = -f.hy, ny = f.hx;
      for (const side of [-1, 1]) {
        let clear = true;
        for (let s = f.w / 2 + 1; s < f.w / 2 + 40 && clear; s += 0.5) {
          const x = f.cx + nx * side * s, y = f.cy + ny * side * s;
          if (x < -60 || y < -60 || x > t.W + 60 || y > t.H + 60) break;
          if (x >= 0 && y >= 0 && x <= t.W && y <= t.H && roadDist(t, x, y) < 0.3) clear = false;
        }
        if (!clear) continue;
        const pts = [];
        const L = t.W + t.H + 20;
        for (let s = f.w / 2 - 1; s < L; s += 0.5) {
          const bend = Math.sin(s * 0.18 + f.cx) * 1.6 * Math.min(1, Math.max(0, s - f.w / 2) / 10);
          pts.push({ x: f.cx + nx * side * s + f.hx * bend, y: f.cy + ny * side * s + f.hy * bend, h: f.len / 2 + Math.min(1, s / 30) * 0.8 });
        }
        out.rivers.push(pts);
        for (let i = 0; i < pts.length; i += 4) keep.push({ x: pts[i].x, y: pts[i].y, r: pts[i].h + 0.6 });
      }
    }

    // a river or the sea along the side of the board with the most room
    if (th.water) {
      const gaps = [['left', rb.x0 - view.x0], ['right', view.x1 - rb.x1], ['top', rb.y0 - view.y0], ['bottom', view.y1 - rb.y1]];
      gaps.sort((a, b) => b[1] - a[1] || (a[0] === 'bottom' ? -1 : 0));
      const side = gaps[0][0];
      const horiz = side === 'top' || side === 'bottom';
      const dir = side === 'left' || side === 'top' ? -1 : 1;
      const edge = side === 'left' ? rb.x0 : side === 'right' ? rb.x1 : side === 'top' ? rb.y0 : rb.y1;
      const a0 = (horiz ? view.x0 : view.y0) - 2, a1 = (horiz ? view.x1 : view.y1) + 2;
      if (th.water === 'sea') {
        const quay = edge + dir * 2.6;
        out.sea = { horiz, dir, quay, a0, a1, far: dir > 0 ? (horiz ? view.y1 : view.x1) + 2 : (horiz ? view.y0 : view.x0) - 2 };
      } else {
        const pts = [];
        for (let a = a0; a <= a1; a += 0.5) {
          const c = edge + dir * (4.2 + Math.sin(a * 0.15) * 0.9);
          pts.push(horiz ? { x: a, y: c, h: 1.7 } : { x: c, y: a, h: 1.7 });
        }
        out.rivers.push(pts);
      }
      out.water = { horiz, dir, edge };
      keep.push({ half: true, horiz, dir, v: edge + dir * 1.6 });
    }

    // railway lines, level-crossing signals and falling-rock signs
    for (const f of t.hazards || []) {
      if (f.type === 'train') {
        const rx = -f.hy, ry = f.hx, L = t.W + t.H;
        keep.push({ ax: f.cx - rx * L, ay: f.cy - ry * L, bx: f.cx + rx * L, by: f.cy + ry * L, r: 1.7 });
        keep.push({ x: f.cx, y: f.cy, r: f.w / 2 + f.len + 3 });
      } else if (f.type === 'boulder' && root.RTEngine) {
        const half = (f.w - 2) / 2;
        for (const s of [f.s + f.len, f.s]) {
          const c = root.RTEngine.centrePoint(t, s);
          keep.push({ x: c.x - c.hy * (half + 1.3), y: c.y + c.hx * (half + 1.3), r: 1.5 });
        }
      } else if (f.type === 'sheep') {
        keep.push({ x: f.cx, y: f.cy, r: (f.r || 4) + 1.5 });
      }
    }

    // a grandstand beside the start straight
    if (th.grandstand) {
      const f = t.cps[0], r0 = t.cr[f.k];
      for (const len of [10, 7]) {
        for (const side of [1, -1]) {
          const depth = 2.4, off = r0 + 1.1 + depth / 2;
          const x = f.cx + 1.5 + len / 2, y = f.cy + side * off;
          const box = { x0: x - len / 2, y0: y - depth / 2, x1: x + len / 2, y1: y + depth / 2 };
          if (box.x0 < 0 || box.y0 < 0 || box.x1 > t.W || box.y1 > t.H) continue;
          let ok = true;
          for (let i = 0; i <= 8 && ok; i++) for (let j = 0; j <= 3 && ok; j++) {
            const px = box.x0 + (len * i) / 8, py = box.y0 + (depth * j) / 3;
            if (roadDist(t, px, py) < 0.8 || kept(keep, px, py, 0)) ok = false;
          }
          if (ok) { out.stand = Object.assign(box, { side }); break; }
        }
        if (out.stand) break;
      }
      if (out.stand) keep.push({ rect: true, x0: out.stand.x0 - 0.6, y0: out.stand.y0 - 0.6, x1: out.stand.x1 + 0.6, y1: out.stand.y1 + 0.6 });
    }
    return out;
  }

  function kept(keep, x, y, r) {
    for (const k of keep) {
      if (k.half) {
        const c = k.horiz ? y : x;
        if (k.dir * (c - k.v) > -r) return true;
      } else if (k.rect) {
        if (x > k.x0 - r && x < k.x1 + r && y > k.y0 - r && y < k.y1 + r) return true;
      } else if (k.ax != null) {
        const dx = k.bx - k.ax, dy = k.by - k.ay, l2 = dx * dx + dy * dy;
        const u = Math.max(0, Math.min(1, ((x - k.ax) * dx + (y - k.ay) * dy) / l2));
        if (Math.hypot(x - k.ax - dx * u, y - k.ay - dy * u) < k.r + r) return true;
      } else if (Math.hypot(x - k.x, y - k.y) < k.r + r) return true;
    }
    return false;
  }

  /** Things scattered on a jittered grid of tiles, so groves can overlap but nothing piles up. */
  function scatter(t, view, list, tile, clear, keep, seed, salt) {
    const out = [];
    if (!list || !list.length) return out;
    for (let j = Math.floor(view.y0 / tile) - 1; j <= Math.ceil(view.y1 / tile); j++) {
      for (let i = Math.floor(view.x0 / tile) - 1; i <= Math.ceil(view.x1 / tile); i++) {
        const x = (i + hash(i, j, seed, salt + 1)) * tile, y = (j + hash(i, j, seed, salt + 2)) * tile;
        const grove = noise(x / 7, y / 7, seed + salt);
        let roll = hash(i, j, seed, salt + 3);
        for (const [kind, p, r0 = 0.1, r1 = 0.1, flag] of list) {
          const chance = p * (0.25 + 1.6 * grove * grove);
          if (roll >= chance) { roll -= chance; continue; }
          const r = r0 + (r1 - r0) * hash(i, j, seed, salt + 4);
          if (roadDist(t, x, y) < r + clear || kept(keep, x, y, r)) break;
          out.push({ kind, x, y, r, flag, seed: Math.floor(hash(i, j, seed, salt + 5) * 1e9) });
          break;
        }
      }
    }
    return out;
  }

  // ------------------------------------------------------------- the ground

  /** Fields, water and small things on the ground. g is in grid units; the road gets cut out later. */
  function drawGround(g, t, view, th, px, thumb) {
    const seed = seedOf(t.id || 'track');
    const lay = plan(t, view, th);

    if (th.fields && !thumb) {
      const crops = ['#e9e1ae', '#d5e2ae', '#cddba6', '#e6d2a6', '#dde6b8'];
      const FWd = 9, FHt = 6.5;
      for (let j = Math.floor(view.y0 / FHt) - 1; j <= Math.ceil(view.y1 / FHt); j++) {
        const shift = hash(j, 0, seed, 31) * FWd;
        for (let i = Math.floor((view.x0 - shift) / FWd) - 1; i <= Math.ceil((view.x1 - shift) / FWd); i++) {
          const h = hash(i, j, seed, 32);
          if (h < 0.18) continue; // plain meadow
          const x0 = i * FWd + shift + 0.35, y0 = j * FHt + 0.35, w = FWd - 0.7, hh = FHt - 0.7;
          g.fillStyle = crops[Math.floor(h * crops.length)];
          g.fillRect(x0, y0, w, hh);
          g.strokeStyle = 'rgba(110, 100, 50, 0.22)';
          g.lineWidth = 1.2 * px;
          g.beginPath();
          if (hash(i, j, seed, 33) < 0.5) for (let x = x0 + 0.3; x < x0 + w; x += 0.5) { g.moveTo(x, y0 + 0.2); g.lineTo(x, y0 + hh - 0.2); }
          else for (let y = y0 + 0.3; y < y0 + hh; y += 0.5) { g.moveTo(x0 + 0.2, y); g.lineTo(x0 + w - 0.2, y); }
          g.stroke();
        }
      }
    }

    if (lay.sea) {
      const s = lay.sea;
      g.beginPath();
      if (s.horiz) g.rect(s.a0, Math.min(s.quay, s.far), s.a1 - s.a0, Math.abs(s.far - s.quay));
      else g.rect(Math.min(s.quay, s.far), s.a0, Math.abs(s.far - s.quay), s.a1 - s.a0);
      g.fillStyle = '#86b7e6';
      g.fill();
      if (!thumb) {
        g.strokeStyle = 'rgba(255, 255, 255, 0.7)';
        g.lineWidth = 1.5 * px;
        const r = rng(seed + 5);
        const span = Math.abs(s.far - s.quay);
        const n = Math.round((s.a1 - s.a0) * span / 6);
        for (let i = 0; i < n; i++) {
          const a = s.a0 + r() * (s.a1 - s.a0), b = s.quay + s.dir * (0.8 + r() * span);
          const [x, y] = s.horiz ? [a, b] : [b, a];
          g.beginPath();
          g.moveTo(x - 0.4, y); g.quadraticCurveTo(x - 0.2, y - 0.18, x, y); g.quadraticCurveTo(x + 0.2, y + 0.18, x + 0.4, y);
          g.stroke();
        }
        // the quay wall, with bollards
        g.strokeStyle = INK;
        g.lineWidth = 2.5 * px;
        g.beginPath();
        if (s.horiz) { g.moveTo(s.a0, s.quay); g.lineTo(s.a1, s.quay); } else { g.moveTo(s.quay, s.a0); g.lineTo(s.quay, s.a1); }
        g.stroke();
        g.fillStyle = '#4a4a55';
        for (let a = Math.ceil(s.a0 / 3) * 3; a < s.a1; a += 3) {
          const b = s.quay - s.dir * 0.4;
          const [x, y] = s.horiz ? [a, b] : [b, a];
          g.beginPath(); g.arc(x, y, 0.2, 0, Math.PI * 2); g.fill();
        }
      }
    }

    for (const pts of lay.rivers) {
      const left = [], right = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = b.x - a.x, dy = b.y - a.y;
        const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const p = pts[i];
        left.push([p.x - dy * p.h, p.y + dx * p.h]);
        right.push([p.x + dy * p.h, p.y - dx * p.h]);
      }
      g.beginPath();
      for (const [x, y] of left) g.lineTo(x, y);
      for (let i = right.length - 1; i >= 0; i--) g.lineTo(right[i][0], right[i][1]);
      g.closePath();
      g.fillStyle = '#5b97d9';
      g.fill();
      if (thumb) continue;
      g.strokeStyle = 'rgba(47, 111, 184, 0.75)';
      g.lineWidth = 2 * px;
      for (const side of [left, right]) {
        g.beginPath();
        for (const [x, y] of side) g.lineTo(x, y);
        g.stroke();
      }
      g.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      g.lineWidth = 1.5 * px;
      for (let i = 6; i < pts.length - 2; i += 7) {
        const p = pts[i], q = pts[i + 2], k = (hash(i, 0, seed, 41) - 0.5) * p.h;
        const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
        g.beginPath();
        g.moveTo(p.x - (dy / l) * k, p.y + (dx / l) * k);
        g.lineTo(q.x - (dy / l) * k, q.y + (dx / l) * k);
        g.stroke();
      }
    }

    if (thumb) return lay;
    for (const o of scatter(t, view, th.deco, 1.15, 0.6, lay.keep, seed, 100)) drawDeco(g, o, px);
    return lay;
  }

  function drawDeco(g, o, px) {
    const r = rng(o.seed);
    if (o.kind === 'tuft') {
      g.strokeStyle = 'rgba(90, 120, 65, 0.5)';
      g.lineWidth = 1.3 * px;
      g.beginPath();
      for (const a of [-0.5, 0, 0.5]) { g.moveTo(o.x + a * 0.25, o.y); g.lineTo(o.x + a * 0.45, o.y - 0.32 - r() * 0.1); }
      g.stroke();
    } else if (o.kind === 'flower') {
      const cols = ['#ff8fab', '#ffd166', '#ffffff', '#c39bff', '#ff9f68'];
      for (let i = 0; i < 4; i++) {
        const x = o.x + (r() - 0.5) * 0.9, y = o.y + (r() - 0.5) * 0.9;
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.beginPath(); g.arc(x, y, 0.1, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(80, 110, 50, 0.4)';
        g.beginPath(); g.arc(x, y, 0.035, 0, Math.PI * 2); g.fill();
      }
    } else if (o.kind === 'pebble') {
      for (let i = 0; i < 3; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(120, 105, 85, 0.45)' : 'rgba(150, 135, 110, 0.4)';
        g.beginPath(); g.arc(o.x + (r() - 0.5) * 0.7, o.y + (r() - 0.5) * 0.7, 0.06 + r() * 0.06, 0, Math.PI * 2); g.fill();
      }
    } else if (o.kind === 'drift') {
      g.fillStyle = 'rgba(255, 255, 255, 0.75)';
      g.strokeStyle = 'rgba(120, 150, 185, 0.35)';
      g.lineWidth = 1.2 * px;
      g.beginPath(); g.ellipse(o.x, o.y, 0.7 + r() * 0.6, 0.3 + r() * 0.2, (r() - 0.5) * 0.6, 0, Math.PI * 2);
      g.fill(); g.stroke();
    }
  }

  // ----------------------------------------------------------------- kerbs

  /**
   * Red-and-white kerbs on the inside of every corner and on the outside of
   * its exit, just beyond the road's edge line (never on the road itself).
   * gap: the width of that edge line, in grid units.
   */
  function drawKerbs(g, t, px, gap) {
    const n = t.n, cx = t.cx, cy = t.cy;
    const head = new Float64Array(n), k = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      head[i] = Math.atan2(cy[j] - cy[i], cx[j] - cx[i]);
    }
    for (let i = 0; i < n; i++) {
      let d = head[i] - head[(i - 1 + n) % n];
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const l = Math.hypot(cx[i] - cx[(i - 1 + n) % n], cy[i] - cy[(i - 1 + n) % n]) || 0.25;
      k[i] = d / l;
    }
    // smooth over about a square, then find the corners (radius under 12.5)
    const ks = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let d = -3; d <= 3; d++) s += k[(i + d + n) % n];
      ks[i] = s / 7;
    }
    const corner = (i) => Math.abs(ks[(i + n) % n]) > 1 / 12.5;
    let start = 0;
    while (start < n && corner(start)) start++;
    if (start === n) start = 0; // a track that is all corner
    const runs = [];
    for (let m = 0; m < n; m++) {
      const i = (start + m) % n;
      if (!corner(i)) continue;
      let e = m;
      while (e + 1 < n && corner(start + e + 1)) e++;
      let sum = 0;
      for (let q = m; q <= e; q++) sum += ks[(start + q) % n];
      runs.push({ a: start + m, b: start + e, sign: Math.sign(sum) });
      m = e;
    }

    const band = (a, b, sideOf) => {
      const pts = [];
      for (let q = a; q <= b; q++) {
        const i = ((q % n) + n) % n, i0 = (i - 1 + n) % n, i1 = (i + 1) % n;
        let tx = cx[i1] - cx[i0], ty = cy[i1] - cy[i0];
        const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        const side = sideOf(q);
        const nx = -ty * side, ny = tx * side;
        const R = Math.abs(ks[i]) > 1e-6 && Math.sign(ks[i]) === side ? 1 / Math.abs(ks[i]) : Infinity;
        const o0 = t.cr[i] + gap, o1 = Math.min(o0 + 0.42, R - 0.08);
        if (o1 <= o0 + 0.1) { pts.push(null); continue; }
        pts.push({ ax: cx[i] + nx * o0, ay: cy[i] + ny * o0, bx: cx[i] + nx * o1, by: cy[i] + ny * o1 });
      }
      // stripes about 0.8 squares long, measured along the outer edge of the kerb
      let s = 0, last = null, poly = [], stripe = -1;
      const flush = () => {
        if (poly.length < 2) { poly = []; return; }
        g.beginPath();
        for (const p of poly) g.lineTo(p.ax, p.ay);
        for (let i = poly.length - 1; i >= 0; i--) g.lineTo(poly[i].bx, poly[i].by);
        g.closePath();
        g.fillStyle = stripe % 2 ? '#ffffff' : '#e5484d';
        g.fill();
        poly = [];
      };
      const outline = [];
      for (const p of pts) {
        if (!p) { flush(); last = null; outline.push(null); continue; }
        if (last) s += Math.hypot(p.bx - last.bx, p.by - last.by);
        const st = Math.floor(s / 0.8);
        if (st !== stripe && poly.length) { poly.push(p); flush(); }
        stripe = st;
        poly.push(p);
        last = p;
        outline.push(p);
      }
      flush();
      g.strokeStyle = 'rgba(43, 42, 51, 0.55)';
      g.lineWidth = 1.2 * px;
      g.beginPath();
      let pen = false;
      for (const p of outline) {
        if (!p) { pen = false; continue; }
        if (!pen) g.moveTo(p.bx, p.by); else g.lineTo(p.bx, p.by);
        pen = true;
      }
      g.stroke();
    };

    const EXT = 6; // 1.5 squares before and after the corner
    for (const r of runs) {
      if (r.b - r.a < 4) continue;
      band(r.a - EXT, r.b + EXT, () => r.sign);
      const exit = Math.round(r.a + (r.b - r.a) * 0.6);
      band(exit, r.b + EXT * 2, () => -r.sign);
    }
  }

  // ---------------------------------------------------------- the objects

  function blob(g, x, y, r, rand, bumps = 8) {
    g.beginPath();
    const pts = [];
    for (let i = 0; i < bumps; i++) {
      const a = (i / bumps) * Math.PI * 2 + rand() * 0.3;
      pts.push([a, r * (0.9 + rand() * 0.12)]);
    }
    for (let i = 0; i <= bumps; i++) {
      const [a, rr] = pts[i % bumps], [b, r2] = pts[(i + 1) % bumps];
      const m = a + (((b - a + Math.PI * 4) % (Math.PI * 2)) / 2);
      const mx = x + Math.cos(m) * Math.min(rr, r2) * 0.88, my = y + Math.sin(m) * Math.min(rr, r2) * 0.88;
      const ax = x + Math.cos(a) * rr * 1.06, ay = y + Math.sin(a) * rr * 1.06;
      if (i === 0) g.moveTo(mx, my);
      else g.quadraticCurveTo(ax, ay, mx, my);
    }
    g.closePath();
  }

  function shadow(g, x, y, r) {
    g.fillStyle = 'rgba(55, 65, 40, 0.16)';
    g.beginPath(); g.ellipse(x + r * 0.22, y + r * 0.3, r * 0.95, r * 0.85, 0, 0, Math.PI * 2); g.fill();
  }

  function drawObject(g, o, px, th) {
    const r = rng(o.seed), x = o.x, y = o.y, R = o.r;
    g.lineJoin = 'round';
    if (o.kind === 'tree') {
      shadow(g, x, y, R);
      blob(g, x, y, R, r, 7 + Math.floor(r() * 3));
      g.fillStyle = LEAVES[Math.floor(r() * LEAVES.length)];
      g.fill();
      g.strokeStyle = 'rgba(43, 42, 51, 0.7)';
      g.lineWidth = 1.3 * px;
      g.stroke();
      blob(g, x - R * 0.25, y - R * 0.28, R * 0.45, r, 6);
      g.fillStyle = 'rgba(255, 255, 255, 0.2)';
      g.fill();
    } else if (o.kind === 'pine') {
      shadow(g, x, y, R);
      const spikes = 9 + Math.floor(r() * 3), rot = r() * 6;
      const star = (rr, inner) => {
        g.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const a = rot + (i / (spikes * 2)) * Math.PI * 2, q = i % 2 ? rr * inner : rr;
          g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
        }
        g.closePath();
      };
      star(R, 0.68);
      g.fillStyle = o.flag ? '#6c9a7a' : '#5f9160';
      g.fill();
      g.strokeStyle = 'rgba(43, 42, 51, 0.7)';
      g.lineWidth = 1.2 * px;
      g.stroke();
      star(R * 0.6, 0.65);
      g.fillStyle = o.flag ? 'rgba(255, 255, 255, 0.85)' : '#7aab70';
      g.fill();
      g.fillStyle = '#7a5a3a';
      g.beginPath(); g.arc(x, y, R * 0.1, 0, Math.PI * 2); g.fill();
    } else if (o.kind === 'bush') {
      shadow(g, x, y, R);
      g.fillStyle = '#a3c585';
      g.strokeStyle = 'rgba(43, 42, 51, 0.6)';
      g.lineWidth = 1.1 * px;
      for (let i = 0; i < 3; i++) {
        const a = r() * 6.3, d = R * 0.45;
        g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, R * 0.6, 0, Math.PI * 2);
        g.fill(); g.stroke();
      }
    } else if (o.kind === 'rock') {
      shadow(g, x, y, R * 0.9);
      const n = 7, pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r() * 0.5, q = R * (0.7 + r() * 0.3);
        pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q * 0.85]);
      }
      g.beginPath(); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath();
      g.fillStyle = th.rock || '#c4c0b5';
      g.fill();
      g.strokeStyle = 'rgba(43, 42, 51, 0.75)';
      g.lineWidth = 1.3 * px;
      g.stroke();
      g.beginPath();
      g.moveTo(pts[3][0], pts[3][1]);
      g.lineTo(x - R * 0.1, y - R * 0.1);
      g.lineTo(pts[0][0], pts[0][1]);
      for (let i = n - 1; i > 3; i--) g.lineTo(pts[i][0], pts[i][1]);
      g.closePath();
      g.fillStyle = 'rgba(255, 255, 255, 0.28)';
      g.fill();
    } else if (o.kind === 'cactus') {
      shadow(g, x, y, R);
      g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2);
      g.fillStyle = '#86b06f'; g.fill();
      g.strokeStyle = 'rgba(43, 42, 51, 0.7)'; g.lineWidth = 1.2 * px; g.stroke();
      g.strokeStyle = 'rgba(50, 90, 45, 0.6)';
      g.beginPath();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * R * 0.85, y + Math.sin(a) * R * 0.85); }
      g.stroke();
      g.fillStyle = '#ff8fab';
      g.beginPath(); g.arc(x, y, R * 0.18, 0, Math.PI * 2); g.fill();
    } else if (o.kind === 'bale') {
      shadow(g, x, y, R);
      g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2);
      g.fillStyle = '#e8c66a'; g.fill();
      g.strokeStyle = 'rgba(140, 100, 30, 0.8)'; g.lineWidth = 1.2 * px; g.stroke();
      g.beginPath();
      for (let a = 0; a < Math.PI * 5; a += 0.3) { const q = (a / (Math.PI * 5)) * R * 0.8; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
      g.stroke();
    } else if (o.kind === 'bed') {
      g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2);
      g.fillStyle = '#b98b5e'; g.fill();
      g.strokeStyle = 'rgba(43, 42, 51, 0.6)'; g.lineWidth = 1.2 * px; g.stroke();
      const cols = ['#ff8fab', '#ffd166', '#ffffff', '#c39bff', '#ff6b6b'];
      for (let i = 0; i < 14; i++) {
        const a = r() * 6.3, d = Math.sqrt(r()) * R * 0.8;
        g.fillStyle = cols[i % cols.length];
        g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.13, 0, Math.PI * 2); g.fill();
      }
    } else if (o.kind === 'crates') {
      const cols = ['#d9534f', '#3f7cc4', '#2a9d8f', '#e9a23b'];
      const along = r() < 0.5, cnt = 1 + Math.floor(r() * 3);
      for (let i = 0; i < cnt; i++) {
        const w = along ? 2 : 0.8, h = along ? 0.8 : 2;
        const bx = x - (along ? 1 : 0.4 * cnt) + (along ? 0 : i * 0.85), by = y - (along ? 0.4 * cnt : 1) + (along ? i * 0.85 : 0);
        g.fillStyle = 'rgba(55, 65, 40, 0.16)';
        g.fillRect(bx + 0.15, by + 0.2, w, h);
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.fillRect(bx, by, w, h);
        g.strokeStyle = 'rgba(43, 42, 51, 0.7)'; g.lineWidth = 1.2 * px;
        g.strokeRect(bx, by, w, h);
        g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        g.beginPath();
        for (let s = 0.25; s < (along ? w : h); s += 0.25) {
          if (along) { g.moveTo(bx + s, by + 0.1); g.lineTo(bx + s, by + h - 0.1); } else { g.moveTo(bx + 0.1, by + s); g.lineTo(bx + w - 0.1, by + s); }
        }
        g.stroke();
      }
    }
  }

  function drawStand(g, s, px, seed) {
    const r = rng(seed + 9);
    const w = s.x1 - s.x0, h = s.y1 - s.y0;
    g.fillStyle = 'rgba(55, 65, 40, 0.16)';
    g.fillRect(s.x0 + 0.25, s.y0 + 0.3, w, h);
    g.fillStyle = '#d9d6cc';
    g.fillRect(s.x0, s.y0, w, h);
    // roof at the back, away from the road
    const roofY = s.side > 0 ? s.y1 - 0.6 : s.y0;
    g.fillStyle = '#5b5b66';
    g.fillRect(s.x0, roofY, w, 0.6);
    g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    g.lineWidth = 1.2 * px;
    g.beginPath();
    for (let x = s.x0 + 0.5; x < s.x1; x += 0.5) { g.moveTo(x, roofY + 0.08); g.lineTo(x, roofY + 0.52); }
    g.stroke();
    // the crowd: three rows of heads
    const cols = ['#e63946', '#1d6fd8', '#f4a261', '#2a9d8f', '#ffd166', '#8e44ad', '#ffffff', '#2b2a33'];
    for (let row = 0; row < 3; row++) {
      const y = s.side > 0 ? s.y0 + 0.35 + row * 0.5 : s.y1 - 0.35 - row * 0.5;
      for (let x = s.x0 + 0.3; x < s.x1 - 0.2; x += 0.34) {
        if (r() < 0.15) continue;
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.beginPath(); g.arc(x + (r() - 0.5) * 0.08, y, 0.13, 0, Math.PI * 2); g.fill();
      }
    }
    g.strokeStyle = INK;
    g.lineWidth = 1.8 * px;
    g.strokeRect(s.x0, s.y0, w, h);
  }

  /** Trees, rocks, crates and the grandstand, back to front. */
  function drawObjects(g, t, view, th, lay, px) {
    const seed = seedOf(t.id || 'track');
    const objs = scatter(t, view, th.objects, 2.4, 0.9, lay.keep, seed, 0);
    objs.sort((a, b) => a.y - b.y);
    if (lay.stand) drawStand(g, lay.stand, px, seed);
    for (const o of objs) drawObject(g, o, px, th);
  }

  const API = { THEMES, theme, drawGround, drawKerbs, drawObjects, roadDist };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RTScenery = API;
})(typeof window !== 'undefined' ? window : this);
