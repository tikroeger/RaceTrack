/*
 * Canvas drawing: graph paper, the track, trails, cars and move choices.
 */
(function (root) {
  'use strict';

  const COLORS = {
    paper: '#fbf8f0',
    grid: 'rgba(84, 132, 186, 0.22)',
    gridOff: 'rgba(84, 132, 186, 0.10)',
    grass: '#e6e9d8',
    hatch: 'rgba(120, 135, 95, 0.18)',
    ink: '#2b2a33',
    crash: '#d62828',
    doomed: '#e09f00',
  };

  /** Draw each centre-line segment as a round-capped stroke (the track's exact shape). */
  function strokeTrack(ctx, t, extra) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let i = 0;
    while (i < t.n) {
      const r = t.cr[i];
      ctx.beginPath();
      ctx.moveTo(t.cx[i], t.cy[i]);
      let j = i;
      while (j < t.n && Math.abs(t.cr[j] - r) < 0.01) {
        const k = (j + 1) % t.n;
        ctx.lineTo(t.cx[k], t.cy[k]);
        j++;
      }
      ctx.lineWidth = 2 * r + extra;
      ctx.stroke();
      i = j;
    }
  }

  function shapePath(ctx, f, grow = 0) {
    ctx.beginPath();
    if (f.len == null) { ctx.arc(f.cx, f.cy, f.r + grow, 0, Math.PI * 2); return; }
    ctx.save();
    ctx.translate(f.cx, f.cy);
    ctx.transform(f.hx, f.hy, -f.hy, f.hx, 0, 0);
    ctx.rect(-f.len / 2 - grow, -f.w / 2 - grow, f.len + 2 * grow, f.w + 2 * grow);
    ctx.restore();
  }

  /** Repeatable pseudo-random numbers so features look the same every time. */
  function rng(seed) {
    let s = Math.floor(seed * 9973) % 2147483647 || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  /** Surfaces on the road: drawn under the grid lines, clipped to the track. */
  function drawSurfaces(ctx, t, px, w, h, setT) {
    const fs = t.features.filter((f) => !['pillar', 'chasm'].includes(f.type));
    if (!fs.length) return;
    const L = layer(w, h);
    const g = L.getContext('2d');
    setT(g);
    for (const f of fs) {
      const r = rng(f.cx * 31 + f.cy);
      g.save();
      shapePath(g, f);
      g.clip();
      if (f.type === 'oil') {
        const R = f.r || 1;
        g.beginPath();
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * Math.PI * 2, rr = R * (0.72 + 0.22 * Math.sin(a * 3 + f.cx) * Math.cos(a * 2 + f.cy));
          g.lineTo(f.cx + Math.cos(a) * rr, f.cy + Math.sin(a) * rr);
        }
        const grad = g.createRadialGradient(f.cx - R * 0.3, f.cy - R * 0.3, R * 0.1, f.cx, f.cy, R);
        grad.addColorStop(0, 'rgba(110, 90, 150, 0.55)');
        grad.addColorStop(0.5, 'rgba(40, 36, 56, 0.6)');
        grad.addColorStop(1, 'rgba(20, 18, 30, 0.7)');
        g.fillStyle = grad;
        g.fill();
        g.lineWidth = 2 * px;
        for (const [c, k] of [['rgba(255, 120, 200, 0.5)', 0.45], ['rgba(110, 220, 255, 0.5)', 0.3]]) {
          g.strokeStyle = c;
          g.beginPath(); g.arc(f.cx - R * 0.15, f.cy - R * 0.1, R * k, 3.4, 5.4); g.stroke();
        }
      } else if (f.type === 'ice') {
        shapePath(g, f);
        g.fillStyle = 'rgba(178, 226, 250, 0.8)';
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.lineWidth = 1.5 * px;
        const [x0, y0, x1, y1] = box(f);
        for (let i = 0; i < 26; i++) {
          const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), l = 0.6 + r();
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y - l * 0.4); g.stroke();
        }
      } else if (f.type === 'gravel') {
        shapePath(g, f);
        g.fillStyle = '#ecd6a2';
        g.fill();
        g.fillStyle = 'rgba(120, 90, 40, 0.55)';
        const [x0, y0, x1, y1] = box(f);
        const n = Math.round((x1 - x0) * (y1 - y0) * 9);
        for (let i = 0; i < n; i++) g.fillRect(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), 1.6 * px, 1.6 * px);
      } else if (f.type === 'boost') {
        shapePath(g, f);
        g.fillStyle = 'rgba(120, 230, 150, 0.75)';
        g.fill();
        drawChevrons(g, f, '#13863f', px);
      } else if (f.type === 'ramp') {
        shapePath(g, f);
        g.fillStyle = '#ffe1b0';
        g.fill();
        g.strokeStyle = 'rgba(230, 120, 20, 0.85)';
        g.lineWidth = 3 * px;
        const [x0, y0, x1, y1] = box(f);
        for (let d = x0 - (y1 - y0); d < x1; d += 0.7) { g.beginPath(); g.moveTo(d, y1); g.lineTo(d + (y1 - y0), y0); g.stroke(); }
        drawChevrons(g, f, '#b45309', px);
      }
      g.restore();
    }
    // keep surfaces on the road only
    g.globalCompositeOperation = 'destination-in';
    g.strokeStyle = '#000';
    strokeTrack(g, t, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(L, 0, 0);
    setT(ctx);
  }

  function box(f) {
    const e = f.len == null ? f.r : Math.hypot(f.len, f.w) / 2;
    return [f.cx - e, f.cy - e, f.cx + e, f.cy + e];
  }

  function drawChevrons(g, f, color, px) {
    const dx = f.dx != null ? f.dx : f.hx, dy = f.dy != null ? f.dy : f.hy;
    const l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
    const span = f.len == null ? f.r * 0.6 : Math.min(f.w / 2 - 0.4, 2.5);
    g.strokeStyle = color;
    g.lineWidth = 2.5 * px;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (let k = -1; k <= 1; k += 2) {
      for (let s = -span; s <= span + 1e-9; s += Math.max(1, span)) {
        const bx = f.cx + nx * s + ux * k * 0.35, by = f.cy + ny * s + uy * k * 0.35;
        g.beginPath();
        g.moveTo(bx - ux * 0.3 + nx * 0.35, by - uy * 0.3 + ny * 0.35);
        g.lineTo(bx + ux * 0.15, by + uy * 0.15);
        g.lineTo(bx - ux * 0.3 - nx * 0.35, by - uy * 0.3 - ny * 0.35);
        g.stroke();
      }
    }
  }

  /** Solid things: water in the broken bridge, tyre stacks. Drawn over the grid. */
  function drawObstacles(ctx, t, px) {
    for (const f of t.features) {
      if (f.type === 'chasm') {
        ctx.save();
        shapePath(ctx, f);
        ctx.clip();
        ctx.fillStyle = '#4b8fd6';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.5 * px;
        const [x0, y0, x1, y1] = box(f);
        for (let y = y0; y < y1; y += 0.8) {
          ctx.beginPath();
          for (let x = x0; x <= x1; x += 0.25) ctx.lineTo(x, y + Math.sin(x * 3 + y) * 0.12);
          ctx.stroke();
        }
        ctx.restore();
        // broken bridge ends
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = 2.5 * px;
        for (const side of [-1, 1]) {
          const ex = f.cx + f.hx * side * f.len / 2, ey = f.cy + f.hy * side * f.len / 2;
          const nx = -f.hy, ny = f.hx;
          ctx.beginPath();
          const n = 8;
          for (let i = 0; i <= n; i++) {
            const s = -f.w / 2 + (f.w * i) / n, j = (i % 2 ? 0.18 : -0.05) * side;
            ctx.lineTo(ex + nx * s + f.hx * j, ey + ny * s + f.hy * j);
          }
          ctx.stroke();
        }
        // run-up line: where a car that fell in starts again
        const r = f.runUp;
        if (r) {
          const nx = -r.hy, ny = r.hx, half = (f.w - 2) / 2;
          ctx.strokeStyle = '#2f6fb8';
          ctx.lineWidth = 3 * px;
          ctx.setLineDash([5 * px, 4 * px]);
          ctx.beginPath();
          ctx.moveTo(r.cx + nx * half, r.cy + ny * half);
          ctx.lineTo(r.cx - nx * half, r.cy - ny * half);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (f.type === 'pillar') {
        const rr = f.r;
        ctx.beginPath(); ctx.arc(f.cx, f.cy, rr, 0, Math.PI * 2);
        ctx.fillStyle = '#3a3a42'; ctx.fill();
        ctx.lineWidth = 2 * px; ctx.strokeStyle = COLORS.ink; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5 * px;
        for (const k of [0.68, 0.36]) { ctx.beginPath(); ctx.arc(f.cx, f.cy, rr * k, 0, Math.PI * 2); ctx.stroke(); }
        ctx.fillStyle = '#e63946';
        ctx.beginPath(); ctx.arc(f.cx, f.cy, rr * 0.16, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  /** Static scenery for moving hazards: railway lines and falling-rock signs. */
  function drawHazardScenery(ctx, t, px, thumb) {
    const E = root.RTEngine;
    for (const f of t.hazards) {
      if (f.type === 'train') {
        const nx = -f.hy, ny = f.hx, L = t.W + t.H;
        ctx.save();
        ctx.translate(f.cx, f.cy);
        ctx.transform(nx, ny, f.hx, f.hy, 0, 0); // local x: along the railway, y: along the road
        if (!thumb) {
          ctx.fillStyle = '#9a7b5c';
          for (let s = -L; s <= L; s += 0.5) ctx.fillRect(s - 0.09, -0.95, 0.18, 1.9);
        }
        ctx.fillStyle = '#5b5b66';
        for (const g of [-0.6, 0.6]) ctx.fillRect(-L, g - (thumb ? 0.15 : 0.06), 2 * L, thumb ? 0.3 : 0.12);
        ctx.restore();
      } else if (f.type === 'boulder' && E) {
        const half = (f.w - 2) / 2;
        for (const s of [f.s + f.len, f.s]) {
          const c = E.centrePoint(t, s);
          const x = c.x - c.hy * (half + 1.3), y = c.y + c.hx * (half + 1.3);
          const k = thumb ? 1.6 : 1;
          ctx.beginPath();
          ctx.moveTo(x, y - 0.6 * k); ctx.lineTo(x + 0.62 * k, y + 0.45 * k); ctx.lineTo(x - 0.62 * k, y + 0.45 * k); ctx.closePath();
          ctx.fillStyle = '#ffd43b'; ctx.fill();
          ctx.lineWidth = 2 * px; ctx.strokeStyle = '#2b2a33'; ctx.stroke();
          if (!thumb) {
            ctx.fillStyle = '#2b2a33';
            for (const [dx, dy, r] of [[-0.15, 0.22, 0.12], [0.12, 0.25, 0.1], [0, 0.02, 0.11]]) {
              ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
      }
    }
  }

  function layer(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /**
   * Draw the static board (paper, grid, track, start line) into a canvas of
   * pixel size w x h, using `scale` pixels per grid unit and an offset.
   */
  function drawBoard(canvas, t, scale, ox, oy, opts = {}) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const px = 1 / scale; // one pixel in grid units
    const setT = (c) => c.setTransform(scale, 0, 0, scale, ox, oy);

    // the part of the board in view, in grid units (the canvas may be bigger than the track)
    const view = { x0: -ox / scale, y0: -oy / scale, x1: (w - ox) / scale, y1: (h - oy) / scale };
    const S = root.RTScenery;
    const th = S ? S.theme(t) : { ground: COLORS.grass, hatch: COLORS.hatch };
    const ring = (opts.thumb ? 2.5 : 3.2) * px; // the road's edge line, each side

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, w, h);
    setT(ctx);

    // Ground: everything that is not track, with a light hatching and the scenery's fields and water.
    const grass = layer(w, h);
    const g = grass.getContext('2d');
    g.fillStyle = th.ground;
    g.fillRect(0, 0, w, h);
    if (!opts.thumb) {
      g.strokeStyle = th.hatch;
      g.lineWidth = 1;
      const step = Math.max(6, scale * 0.7);
      g.beginPath();
      for (let d = -h; d < w; d += step) { g.moveTo(d, h); g.lineTo(d + h, 0); }
      g.stroke();
    }
    setT(g);
    const lay = S ? S.drawGround(g, t, view, th, px, opts.thumb) : null;
    g.globalCompositeOperation = 'destination-out';
    g.strokeStyle = '#000';
    strokeTrack(g, t, 0);

    drawSurfaces(ctx, t, px, w, h, setT);

    // Grid lines: graph paper on the track, fainter on the grass.
    if (!opts.thumb) {
      ctx.lineWidth = px;
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath();
      const gx0 = Math.floor(view.x0), gx1 = Math.ceil(view.x1), gy0 = Math.floor(view.y0), gy1 = Math.ceil(view.y1);
      for (let x = gx0; x <= gx1; x++) { ctx.moveTo(x, gy0); ctx.lineTo(x, gy1); }
      for (let y = gy0; y <= gy1; y++) { ctx.moveTo(gx0, y); ctx.lineTo(gx1, y); }
      ctx.stroke();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = opts.thumb ? 1 : 0.88;
    ctx.drawImage(grass, 0, 0);
    ctx.globalAlpha = 1;

    // Scenery and kerbs: never on the road or its edge line.
    if (S && !opts.thumb) {
      const sc = layer(w, h);
      const s = sc.getContext('2d');
      setT(s);
      S.drawObjects(s, t, view, th, lay, px);
      S.drawKerbs(s, t, px, ring);
      s.globalCompositeOperation = 'destination-out';
      s.strokeStyle = '#000';
      strokeTrack(s, t, ring * 2);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(sc, 0, 0);
    }

    // Edge line: a ring just outside the track.
    const border = layer(w, h);
    const b = border.getContext('2d');
    setT(b);
    b.strokeStyle = COLORS.ink;
    strokeTrack(b, t, ring * 2);
    b.globalCompositeOperation = 'destination-out';
    strokeTrack(b, t, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(border, 0, 0);

    setT(ctx);
    drawObstacles(ctx, t, px);
    drawHazardScenery(ctx, t, px, opts.thumb);

    // Chequered start/finish line.
    const f = t.cps[0];
    const half = t.cr[0];
    const sq = 0.5;
    const cells = Math.round((2 * half) / sq);
    const size = (2 * half) / cells;
    ctx.save();
    ctx.translate(f.cx, f.cy);
    ctx.transform(f.tx, f.ty, f.nx, f.ny, 0, 0);
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < cells; i++) {
        ctx.fillStyle = (i + row) % 2 ? '#ffffff' : COLORS.ink;
        ctx.fillRect(-size + row * size, -half + i * size, size, size);
      }
    }
    ctx.restore();

    // Direction chevrons just after the line.
    if (!opts.thumb) {
      ctx.strokeStyle = 'rgba(43, 42, 51, 0.35)';
      ctx.lineWidth = 2 * px;
      for (const off of [-half * 0.55, half * 0.55]) {
        const bx = f.cx + f.tx * 4.5 + f.nx * off, by = f.cy + f.ty * 4.5 + f.ny * off;
        ctx.beginPath();
        ctx.moveTo(bx - f.tx * 0.5 + f.nx * 0.45, by - f.ty * 0.5 + f.ny * 0.45);
        ctx.lineTo(bx + f.tx * 0.2, by + f.ty * 0.2);
        ctx.lineTo(bx - f.tx * 0.5 - f.nx * 0.45, by - f.ty * 0.5 - f.ny * 0.45);
        ctx.stroke();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Small preview of a track for the track picker. */
  function drawThumb(canvas, t) {
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth || 220, ch = canvas.clientHeight || 140;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    const scale = Math.min(canvas.width / t.W, canvas.height / t.H);
    const ox = (canvas.width - t.W * scale) / 2, oy = (canvas.height - t.H * scale) / 2;
    drawBoard(canvas, t, scale, ox, oy, { thumb: true });
  }

  function drawCar(ctx, x, y, hx, hy, color, px, active) {
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(hx, hy, -hy, hx, 0, 0);
    if (active) {
      ctx.beginPath();
      ctx.arc(0, 0, 0.78, 0, Math.PI * 2);
      ctx.fillStyle = color + '2e';
      ctx.fill();
    }
    const L = 0.62, Wd = 0.34;
    ctx.fillStyle = COLORS.ink;
    for (const sx of [-0.36, 0.3]) for (const sy of [-1, 1]) {
      ctx.fillRect(sx - 0.1, sy * Wd - 0.07, 0.2, 0.14);
    }
    ctx.beginPath();
    roundRect(ctx, -L / 1.6, -Wd, L * 1.6, Wd * 2, 0.16);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = COLORS.ink;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    roundRect(ctx, 0.05, -Wd * 0.62, 0.17, Wd * 1.24, 0.05);
    ctx.fill();
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawCross(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s);
    ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s);
    ctx.stroke();
  }

  function drawBurst(ctx, x, y, s, px) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? s * 0.45 : s;
      const a = (i / 16) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffd23f';
    ctx.fill();
    ctx.strokeStyle = COLORS.crash;
    ctx.lineWidth = 1.5 * px;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * The number of a move choice (ax, ay in -1..1; nitro doubles the step but
   * keeps the nine choices), laid out like a number pad: 7 8 9 on top,
   * 5 keeps the speed, 1 2 3 at the bottom.
   */
  function moveLabel(ax, ay) {
    return String((1 - ay) * 3 + ax + 2);
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.track = null;
      this.board = null;
    }

    setTrack(track) {
      this.track = track;
      this.resize();
    }

    resize() {
      const t = this.track;
      if (!t) return;
      const parent = this.canvas.parentElement;
      let dpr = window.devicePixelRatio || 1;
      // measure the free space without the old canvas propping its container open
      this.canvas.style.width = '0px';
      this.canvas.style.height = '0px';
      const cw = parent.clientWidth, ch = parent.clientHeight;
      // minCell (set on small screens) keeps the dots big enough to tap; the board then pans.
      const cell = Math.max(4, this.minCell || 0, Math.min(cw / t.W, ch / t.H));
      // the canvas fills its frame: the track sits in the middle, scenery all round
      const w = Math.floor(Math.max(cw, t.W * cell)), h = Math.floor(Math.max(ch, t.H * cell));
      this.ox = Math.round((w - t.W * cell) / 2);
      this.oy = Math.round((h - t.H * cell) / 2);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      const big = w * h * dpr * dpr > 16e6;
      const k = big ? Math.sqrt(16e6 / (w * h)) : dpr;
      this.canvas.width = Math.round(w * k);
      this.canvas.height = Math.round(h * k);
      dpr = k;
      this.dpr = dpr;
      this.cell = cell;
      this.scale = cell * dpr;
      this.board = layer(this.canvas.width, this.canvas.height);
      drawBoard(this.board, t, this.scale, this.ox * dpr, this.oy * dpr);
    }

    /** Grid point under a mouse position (CSS pixels relative to the canvas). */
    toGrid(mx, my) {
      return { x: (mx - this.ox) / this.cell, y: (my - this.oy) / this.cell };
    }

    /**
     * view: { game, options, hover, hint, assist, anim: {player, from, impact, to, f} }
     */
    draw(view) {
      const ctx = this.ctx, t = this.track;
      if (!t || !this.board) return;
      const px = 1 / this.scale;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.board, 0, 0);
      ctx.setTransform(this.scale, 0, 0, this.scale, this.ox * this.dpr, this.oy * this.dpr);
      const game = view.game;
      if (!game) return;
      const anim = view.anim;

      this.drawItems(game, px);
      if (game.hazards.length) this.drawHazards(game, px, false);

      // Trails
      for (const p of game.players) {
        const moving = anim && (anim.player === p || (anim.bump && anim.bump.car === p));
        const trail = moving ? p.trail.slice(0, -1) : p.trail;
        this.drawTrail(p, trail, px);
      }

      const cur = game.player;
      if (game.hazards.length) this.drawHazards(game, px, true);

      // Cars
      for (const p of game.players) {
        let x = p.x, y = p.y, hx = p.hx, hy = p.hy;
        if (anim && anim.player === p) {
          const pos = this.animPos(anim, p, px);
          x = pos.x; y = pos.y;
        } else if (anim && anim.bump && anim.bump.car === p) {
          // the shoved car moves once the bumper arrives
          const b = anim.bump, g = Math.max(0, (anim.f - 0.75) / 0.25);
          x = b.from.x + (b.to.x - b.from.x) * g; y = b.from.y + (b.to.y - b.from.y) * g;
          if (g > 0 && g < 1) drawBurst(ctx, b.from.x, b.from.y, 0.25 + 0.2 * g, px);
        }
        if (p.dnf) {
          ctx.globalAlpha = 0.45;
          drawCar(ctx, x, y, hx, hy, '#8b8b8b', px, false);
          ctx.globalAlpha = 1;
          continue;
        }
        if (p.finished && !(anim && anim.player === p)) ctx.globalAlpha = 0.55;
        drawCar(ctx, x, y, hx, hy, p.color, px, p === cur && !game.over && !p.finished);
        ctx.globalAlpha = 1;
        if (p.item === 'shield' && !p.finished) {
          ctx.strokeStyle = 'rgba(40, 170, 230, 0.85)';
          ctx.lineWidth = 2 * px;
          ctx.beginPath(); ctx.arc(x, y, 0.6, 0, Math.PI * 2); ctx.stroke();
        }
        if (p.jammed) {
          ctx.strokeStyle = '#d62828';
          ctx.lineWidth = 2 * px;
          ctx.beginPath();
          for (let i = 0; i <= 6; i++) ctx.lineTo(x - 0.45 + i * 0.15, y - 0.75 + (i % 2 ? -0.12 : 0.12));
          ctx.stroke();
        }
      }

      // Move choices for the current human player, on top of the cars so bump targets stay visible
      if (view.rocket && !anim && !game.over) this.drawRocketAim(game, view, px);
      else if (view.options && !anim && !game.over) this.drawOptions(cur, view, px);
      if (view.blast) this.drawBlast(view.blast, px);

    }

    /** Numbers by the move choices, so others can call out a move (big enough to read across a room). */
    drawLabels(view, px) {
      const ctx = this.ctx;
      const size = Math.min(0.62, Math.max(0.5, 12 * this.dpr * px));
      ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (const o of view.options) {
        if (o.locked || o.occupied) continue;
        const label = moveLabel(o.ax, o.ay);
        // top right of the dot; a bump target has its burst there, so top left
        const lx = o.bump ? o.x - 0.62 : o.x + 0.36, ly = o.y - (o.bump ? 0.62 : 0.38);
        ctx.lineWidth = 3.5 * this.dpr * px;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.strokeText(label, lx, ly);
        ctx.fillStyle = o.crash && view.assist >= 1 ? COLORS.crash : COLORS.ink;
        ctx.fillText(label, lx, ly);
      }
    }

    /** Moving hazards: warnings under the trails (top = false), the things themselves above them. */
    drawHazards(game, px, top) {
      const ctx = this.ctx, t = this.track;
      const views = game.hazardView();
      const drawnTrains = new Set();
      for (const v of views) {
        const h = v.h, f = h.f;
        if (h.type === 'train') {
          const half = (f.w - 2) / 2;
          const nx = -f.hy, ny = f.hx;
          const soon = !v.closed && v.change === 1;
          if (!top) {
            if (soon) {
              // closing next round: the danger zone glows
              ctx.save();
              ctx.translate(f.cx, f.cy);
              ctx.transform(f.hx, f.hy, nx, ny, 0, 0);
              ctx.fillStyle = 'rgba(214, 40, 40, 0.16)';
              ctx.fillRect(-f.len / 2, -half - 0.5, f.len, 2 * half + 1);
              ctx.restore();
            }
            continue;
          }
          // signal posts on both sides, on the approach
          for (const side of [-1, 1]) {
            const sx = f.cx - f.hx * (f.len / 2 + 0.7) + nx * side * (half + 0.9);
            const sy = f.cy - f.hy * (f.len / 2 + 0.7) + ny * side * (half + 0.9);
            ctx.fillStyle = '#2b2a33';
            ctx.beginPath(); roundRect(ctx, sx - 0.28, sy - 0.48, 0.56, 0.96, 0.12); ctx.fill();
            const red = v.closed || soon;
            for (const [i, on] of [[0, red], [1, v.closed]]) {
              ctx.beginPath(); ctx.arc(sx, sy - 0.22 + i * 0.44, 0.16, 0, Math.PI * 2);
              ctx.fillStyle = on ? '#ff3b3b' : '#4a4a55'; ctx.fill();
            }
            if (side === 1 && (v.closed || v.change <= 3)) {
              const label = v.closed ? `🚂 ${v.change}` : `${v.change}`;
              const bx = sx + nx * 1.1, by = sy + ny * 1.1;
              ctx.fillStyle = v.closed ? '#d62828' : soon ? '#e8590c' : '#fff';
              ctx.strokeStyle = '#2b2a33'; ctx.lineWidth = 1.5 * px;
              ctx.beginPath(); roundRect(ctx, bx - (v.closed ? 0.9 : 0.45), by - 0.42, v.closed ? 1.8 : 0.9, 0.84, 0.3); ctx.fill(); ctx.stroke();
              ctx.fillStyle = v.closed || soon ? '#fff' : '#2b2a33';
              ctx.font = 'bold 0.6px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText(label, bx, by + 0.03);
            }
          }
          if (!v.closed || drawnTrains.has(h)) continue;
          // one train along all closed crossings on the same line
          let lo = -half - 4, hi = half + 4;
          for (const w of views) {
            const g = w.h;
            if (g === h || g.type !== 'train' || !w.closed) continue;
            const dx = g.f.cx - f.cx, dy = g.f.cy - f.cy;
            if (Math.abs(dx * f.hx + dy * f.hy) > 0.5) continue;
            const along = dx * nx + dy * ny, gh = (g.f.w - 2) / 2 + 4;
            lo = Math.min(lo, along - gh); hi = Math.max(hi, along + gh);
            drawnTrains.add(g);
          }
          drawnTrains.add(h);
          ctx.save();
          ctx.translate(f.cx, f.cy);
          ctx.transform(nx, ny, f.hx, f.hy, 0, 0);
          const carLen = 4, gap = 0.35;
          for (let s = hi, i = 0; s - carLen >= lo - carLen; s -= carLen + gap, i++) {
            const x0 = Math.max(lo, s - carLen);
            ctx.fillStyle = i === 0 ? '#c0392b' : '#2f6f4f';
            ctx.strokeStyle = '#1d1c24'; ctx.lineWidth = 2 * px;
            ctx.beginPath(); roundRect(ctx, x0, -0.85, s - x0, 1.7, i === 0 ? 0.5 : 0.18); ctx.fill(); ctx.stroke();
            if (i === 0) {
              ctx.fillStyle = '#ffe066';
              ctx.beginPath(); ctx.arc(s - 0.35, -0.45, 0.15, 0, Math.PI * 2); ctx.arc(s - 0.35, 0.45, 0.15, 0, Math.PI * 2); ctx.fill();
            } else {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
              for (let wx = x0 + 0.4; wx < s - 0.5; wx += 0.9) ctx.fillRect(wx, -0.45, 0.5, 0.9);
            }
          }
          ctx.restore();
        } else if (h.type === 'boulder') {
          if (!top) {
            if (v.next) {
              // where it will be next round
              ctx.setLineDash([3 * px, 3 * px]);
              ctx.strokeStyle = 'rgba(120, 90, 60, 0.8)'; ctx.lineWidth = 2 * px;
              ctx.beginPath(); ctx.arc(v.next.x, v.next.y, 1.1, 0, Math.PI * 2); ctx.stroke();
              ctx.setLineDash([]);
              if (v.at) {
                ctx.strokeStyle = 'rgba(120, 90, 60, 0.5)'; ctx.lineWidth = 3 * px;
                ctx.beginPath(); ctx.moveTo(v.at.x, v.at.y); ctx.lineTo(v.next.x, v.next.y); ctx.stroke();
              }
            }
            continue;
          }
          if (!v.at) continue;
          const { x, y } = v.at;
          const grad = ctx.createRadialGradient(x - 0.35, y - 0.35, 0.1, x, y, 1.1);
          grad.addColorStop(0, '#b9b2a8'); grad.addColorStop(1, '#6d655c');
          ctx.beginPath();
          for (let i = 0; i <= 12; i++) {
            const a = (i / 12) * Math.PI * 2, r = 1.1 * (0.9 + 0.1 * Math.sin(i * 2.3 + f.cx));
            ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          }
          ctx.fillStyle = grad; ctx.fill();
          ctx.strokeStyle = '#3b352f'; ctx.lineWidth = 2 * px; ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x - 0.4, y + 0.1); ctx.lineTo(x - 0.05, y - 0.15); ctx.lineTo(x + 0.3, y + 0.25);
          ctx.moveTo(x + 0.1, y - 0.6); ctx.lineTo(x + 0.25, y - 0.3);
          ctx.lineWidth = 1.5 * px; ctx.stroke();
        } else if (h.type === 'sheep' && top) {
          for (const s of h.flock) {
            // legs, a fleece of puffs, then the head
            ctx.strokeStyle = '#2b2a33'; ctx.lineWidth = 2 * px;
            ctx.beginPath();
            for (const lx of [-0.2, 0.2]) { ctx.moveTo(s.x + lx, s.y + 0.15); ctx.lineTo(s.x + lx, s.y + 0.42); }
            ctx.stroke();
            ctx.fillStyle = '#fbfaf6'; ctx.strokeStyle = '#6f6a5f'; ctx.lineWidth = 1.2 * px;
            for (const [dx, dy] of [[-0.2, -0.12], [0.08, -0.18], [0.24, -0.02], [-0.24, 0.12], [0.04, 0.14]]) {
              ctx.beginPath(); ctx.arc(s.x + dx, s.y + dy, 0.21, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            }
            ctx.beginPath(); ctx.arc(s.x, s.y - 0.01, 0.26, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#2b2a33';
            ctx.beginPath(); ctx.ellipse(s.x + s.hx * 0.44, s.y - 0.1, 0.17, 0.13, 0, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    /** Aiming a rocket: its line, the points it can go off at, and the blast around the hovered one. */
    drawRocketAim(game, view, px) {
      const ctx = this.ctx, r = view.rocket;
      ctx.strokeStyle = 'rgba(232, 89, 12, 0.8)';
      ctx.lineWidth = 2 * px;
      ctx.setLineDash([5 * px, 4 * px]);
      ctx.beginPath(); ctx.moveTo(r.from.x, r.from.y); ctx.lineTo(r.to.x, r.to.y); ctx.stroke();
      ctx.setLineDash([]);
      const h = view.rocketHover;
      if (h) {
        ctx.fillStyle = 'rgba(214, 40, 40, 0.18)';
        ctx.strokeStyle = 'rgba(214, 40, 40, 0.75)';
        ctx.lineWidth = 2 * px;
        ctx.beginPath(); roundRect(ctx, h.x - 1.4, h.y - 1.4, 2.8, 2.8, 0.4); ctx.fill(); ctx.stroke();
        for (const v of game.rocketVictims(h.x, h.y, game.player)) {
          ctx.strokeStyle = '#d62828'; ctx.lineWidth = 3 * px;
          ctx.beginPath(); ctx.arc(v.x, v.y, 0.62, 0, Math.PI * 2); ctx.stroke();
        }
      }
      for (const q of r.points) {
        const on = h && h.x === q.x && h.y === q.y;
        ctx.beginPath(); ctx.arc(q.x, q.y, on ? 0.26 : 0.16, 0, Math.PI * 2);
        ctx.fillStyle = on ? '#e8590c' : '#fff';
        ctx.fill();
        ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 1.5 * px; ctx.stroke();
      }
    }

    /** The rocket in flight, then the explosion. */
    drawBlast(b, px) {
      const ctx = this.ctx;
      const fly = 0.35;
      if (b.f < fly) {
        const g = b.f / fly;
        const x = b.from.x + (b.x - b.from.x) * g, y = b.from.y + (b.y - b.from.y) * g;
        ctx.strokeStyle = 'rgba(120, 120, 120, 0.5)'; ctx.lineWidth = 3 * px;
        ctx.beginPath(); ctx.moveTo(b.from.x, b.from.y); ctx.lineTo(x, y); ctx.stroke();
        ctx.fillStyle = '#e8590c';
        ctx.beginPath(); ctx.arc(x, y, 0.22, 0, Math.PI * 2); ctx.fill();
        return;
      }
      const g = (b.f - fly) / (1 - fly);
      ctx.globalAlpha = 1 - g * 0.8;
      ctx.fillStyle = 'rgba(255, 150, 40, 0.35)';
      ctx.beginPath(); roundRect(ctx, b.x - 1.4, b.y - 1.4, 2.8, 2.8, 0.4); ctx.fill();
      drawBurst(ctx, b.x, b.y, 0.6 + 1.2 * g, px);
      ctx.globalAlpha = 1;
    }

    drawItems(game, px) {
      const ctx = this.ctx;
      if (!game.items) return;
      // dropped oil slicks
      for (const o of game.oils) {
        if (o.until <= game.round) continue;
        ctx.globalAlpha = o.from > game.round ? 0.45 : 0.85;
        ctx.beginPath();
        for (let i = 0; i <= 20; i++) {
          const a = (i / 20) * Math.PI * 2, rr = o.r * (0.8 + 0.18 * Math.sin(a * 3 + o.x));
          ctx.lineTo(o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr);
        }
        ctx.fillStyle = 'rgba(35, 30, 50, 0.7)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 120, 200, 0.6)';
        ctx.lineWidth = 1.5 * px;
        ctx.beginPath(); ctx.arc(o.x - 0.2, o.y - 0.2, o.r * 0.45, 3.4, 5.4); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // mines (faint until armed)
      for (const m of game.mines) {
        if (m.until <= game.round) continue;
        ctx.globalAlpha = m.from > game.round ? 0.45 : 1;
        // blast zone: a move passing within it sets the mine off
        ctx.beginPath(); ctx.arc(m.x, m.y, 1, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(214, 40, 40, 0.1)'; ctx.fill();
        ctx.setLineDash([3 * px, 3 * px]);
        ctx.strokeStyle = 'rgba(214, 40, 40, 0.55)'; ctx.lineWidth = 1.5 * px; ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#2b2a33';
        ctx.lineWidth = 2 * px;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x + Math.cos(a) * 0.38, m.y + Math.sin(a) * 0.38); ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(m.x, m.y, 0.24, 0, Math.PI * 2);
        ctx.fillStyle = '#2b2a33'; ctx.fill();
        ctx.beginPath(); ctx.arc(m.x, m.y, 0.09, 0, Math.PI * 2);
        ctx.fillStyle = '#ff3b3b'; ctx.fill();
        ctx.globalAlpha = 1;
      }
      // item boxes
      for (const b of game.boxes) {
        const on = game.boxActive(b);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.PI / 12);
        ctx.beginPath();
        roundRect(ctx, -0.32, -0.32, 0.64, 0.64, 0.1);
        if (on) {
          ctx.fillStyle = '#ffc93c';
          ctx.fill();
          ctx.lineWidth = 1.5 * px;
          ctx.strokeStyle = '#a86b00';
          ctx.stroke();
          ctx.fillStyle = '#5a3a00';
          ctx.font = `bold ${0.5}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', 0, 0.03);
        } else {
          ctx.setLineDash([2 * px, 2 * px]);
          ctx.lineWidth = 1 * px;
          ctx.strokeStyle = 'rgba(168, 107, 0, 0.5)';
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    }

    drawTrail(p, trail, px) {
      const ctx = this.ctx;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], b = trail[i];
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2 * px;
        ctx.setLineDash([]);
        if (b.impact) {
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.impact.x, b.impact.y); ctx.stroke();
          ctx.setLineDash([3 * px, 3 * px]);
          ctx.beginPath(); ctx.moveTo(b.impact.x, b.impact.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          drawBurst(ctx, b.impact.x, b.impact.y, 0.42, px);
        } else {
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = p.color;
      for (const q of trail) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2.6 * px, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    animPos(anim, p, px) {
      const ctx = this.ctx;
      const f = anim.f;
      const a = anim.from, mid = anim.impact, b = anim.to;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2 * px;
      ctx.globalAlpha = 0.85;
      let pos;
      if (!mid) {
        pos = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(pos.x, pos.y); ctx.stroke();
      } else if (f < 0.7) {
        const g = f / 0.7;
        pos = { x: a.x + (mid.x - a.x) * g, y: a.y + (mid.y - a.y) * g };
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(pos.x, pos.y); ctx.stroke();
      } else {
        const g = (f - 0.7) / 0.3;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mid.x, mid.y); ctx.stroke();
        pos = { x: mid.x + (b.x - mid.x) * g, y: mid.y + (b.y - mid.y) * g };
        ctx.globalAlpha = 1;
        drawBurst(ctx, mid.x, mid.y, 0.3 + 0.25 * g, px);
      }
      ctx.globalAlpha = 1;
      return pos;
    }

    drawOptions(p, view, px) {
      const ctx = this.ctx;
      const gx = p.x + p.vx, gy = p.y + p.vy;
      // momentum line: where the car goes if it does not change its speed
      if (p.vx || p.vy) {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.5 * px;
        ctx.setLineDash([4 * px, 4 * px]);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(gx, gy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      // the box of reachable squares (5x5 with nitro)
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1 * px;
      const reach = p.nitro ? 2.5 : 1.5;
      ctx.strokeRect(gx - reach, gy - reach, reach * 2, reach * 2);
      ctx.globalAlpha = 1;

      const hover = view.hover;
      if (hover) {
        const o = hover;
        ctx.lineWidth = 2.5 * px;
        ctx.strokeStyle = o.crash && view.assist >= 1 ? COLORS.crash : p.color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        const end = o.crash && view.assist >= 1 ? o.impact : o;
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        if (o.crash && view.assist >= 1) drawBurst(ctx, o.impact.x, o.impact.y, 0.35, px);
      }

      for (const o of view.options) {
        const isHover = hover && hover.ax === o.ax && hover.ay === o.ay;
        const r = isHover ? 0.34 : 0.26;
        if (o.locked) {
          ctx.fillStyle = 'rgba(43,42,51,0.25)';
          ctx.beginPath(); ctx.arc(o.x, o.y, 0.09, 0, Math.PI * 2); ctx.fill();
          continue;
        }
        if (o.occupied) {
          ctx.strokeStyle = 'rgba(43,42,51,0.35)';
          ctx.lineWidth = 1.5 * px;
          drawCross(ctx, o.x, o.y, 0.14);
          continue;
        }
        if (o.crash && view.assist >= 1) {
          ctx.beginPath();
          ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.crash;
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.8 * px;
          drawCross(ctx, o.x, o.y, r * 0.45);
          continue;
        }
        if (o.bump) {
          ctx.strokeStyle = '#f08c00';
          ctx.lineWidth = 3 * px;
          ctx.setLineDash([3 * px, 2 * px]);
          ctx.beginPath(); ctx.arc(o.x, o.y, 0.62, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          drawBurst(ctx, o.x + 0.45, o.y - 0.45, r * 0.9, px);
          continue;
        }
        if (o.tow) {
          ctx.strokeStyle = '#0a9396';
          ctx.lineWidth = 1.5 * px;
          ctx.setLineDash([2 * px, 2 * px]);
          ctx.beginPath(); ctx.arc(o.x, o.y, r + 0.14, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.arc(o.x, o.y, r, 0, Math.PI * 2);
        const doomed = o.doomed && view.assist >= 2;
        ctx.fillStyle = doomed ? '#ffe6a3' : isHover ? p.color : '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2 * px;
        ctx.strokeStyle = doomed ? COLORS.doomed : p.color;
        ctx.stroke();
      }

      if (view.numbers) this.drawLabels(view, px);

      if (view.hint) {
        const h = view.hint;
        ctx.strokeStyle = '#0a9396';
        ctx.lineWidth = 2.5 * px;
        ctx.setLineDash([3 * px, 3 * px]);
        ctx.beginPath();
        ctx.arc(h.x, h.y, 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  root.RTRender = { Renderer, drawThumb, COLORS, moveLabel };
})(window);
