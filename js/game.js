/*
 * Race state and rules. No DOM code here.
 *
 * Rules (classic paper-and-pencil RaceTrack):
 *  - Each turn a car repeats its last move (its velocity) and may change it
 *    by at most one square horizontally and/or vertically: 9 choices.
 *  - The whole move must stay on the track, and a car may not end its move
 *    on a square occupied by another car.
 *  - Leaving the track is a crash: the car stops dead, is put back where it
 *    started the move and misses turns, or is out of the race.
 *  - A lap counts when the car crosses the finish line after passing all
 *    checkpoints in order. Ties are broken by how far into the final move the
 *    line was crossed.
 *
 * Optional track features (see engine.js): oil (a moving car can't steer), ice
 * (no diagonal steering), gravel (stops the car, miss 3 turns), boost pads (free push),
 * pillars, and ramps that let a move fly over a chasm.
 *
 * Optional car contact:
 *  - Slipstream: ending a move one or two squares right behind another car
 *    (at speed 2 or more) gives a free tow of +1 speed in that direction.
 *  - Bumping: a car may land on another one. The other car is shoved one
 *    square on (and gains that speed), the bumper loses one square of speed.
 *    A car shoved off the track crashes.
 *  - Damage (a crash rule): three lives; a crash costs one, a bump costs
 *    both cars one.
 *
 * Optional item boxes: rows of boxes across the track at the checkpoints.
 * Driving through one empty-handed gives a random item, used before a move:
 *  nitro (steer by up to 2 this move), oil (drop a slick), mine (drop a mine:
 *  driving over it is a crash), jammer (the nearest rival can't steer next
 *  move), shield (passive: absorbs the next crash) and rocket (fired along the
 *  car's direction of travel; it blows up at a chosen point within one square of
 *  its line, and every car on that point or the 8 around it crashes).
 *
 * Optional moving hazards, placed by a track's ['H', ...] markers. They move
 * between rounds, never during one:
 *  - train: a level crossing, closed on a fixed timetable. Driving into it
 *    while the train passes is a crash, and a car left on it gets hit.
 *  - boulder: rolls back down a stretch of track, against the race, a few
 *    squares a round on a fixed schedule; it flattens whatever it rolls over.
 *  - sheep: a flock wandering a field one square a round, at random.
 * The AI knows the timetables and looks two moves ahead.
 */
(function (root) {
  'use strict';
  const E = root.RTEngine || require('./engine.js');

  const CRASH_RULES = {
    // Penalties are big enough that hitting the wall is never a faster way to
    // brake than braking: tools/check-tracks.js searches every track for the
    // fastest race that uses crashes and checks that it never beats par.
    soft: { label: 'Miss 2 turns', skip: 2, back: true },
    hard: { label: 'Miss 4 turns', skip: 4, back: true },
    out: { label: 'Out of the race', out: true },
    damage: { label: '3 lives (lose one per crash or bump)', skip: 2, back: true, damage: true },
  };
  const LIVES = 3;

  const ITEMS = {
    nitro: { label: 'Nitro', weight: 3, help: 'Steer by up to 2 squares this move.' },
    oil: { label: 'Oil drop', weight: 2, help: 'Leave an oil slick where you are.' },
    mine: { label: 'Mine', weight: 2, help: 'Leave a mine where you are. Driving over it, or within a square of it, is a crash.' },
    jammer: { label: 'Jammer', weight: 1, help: 'The nearest rival can\'t steer on their next move.' },
    shield: { label: 'Shield', weight: 2, help: 'Works by itself: your next crash costs you nothing.' },
    rocket: { label: 'Rocket', weight: 1, help: 'Fire it along your direction of travel and pick where it blows up: every car on that point or next to it crashes.' },
  };
  const ROCKET_RANGE = 30;   // squares, at most
  const BOX_RESPAWN = 3;     // rounds until a box is back
  const OIL_ROUNDS = 12;     // how long a dropped slick lasts
  const MINE_ROUNDS = 20;
  const MINE_R = 1;          // a move passing this close sets a mine off

  // --------------------------------------------------------------- hazards

  const BOULDER_R = 1.1;
  const SHEEP_R = 0.5;

  /** First t in [0,1] where segment a->b comes within r of point c, or null. */
  function segCircle(ax, ay, bx, by, cx, cy, r) {
    const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy;
    const c = fx * fx + fy * fy - r * r;
    if (c <= 0) return 0;
    const a = dx * dx + dy * dy;
    if (!a) return null;
    const b = 2 * (fx * dx + fy * dy);
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    return t >= 0 && t <= 1 ? t : null;
  }

  /** First t in [0,1] where segment a->b enters a band (a feature with len and w), or null. */
  function segBand(f, ax, ay, bx, by) {
    const lx = (x, y) => (x - f.cx) * f.hx + (y - f.cy) * f.hy;
    const ly = (x, y) => -(x - f.cx) * f.hy + (y - f.cy) * f.hx;
    const u0 = lx(ax, ay), v0 = ly(ax, ay), du = lx(bx, by) - u0, dv = ly(bx, by) - v0;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-du, u0 + f.len / 2], [du, f.len / 2 - u0], [-dv, v0 + f.w / 2], [dv, f.w / 2 - v0]]) {
      if (p === 0) { if (q < 0) return null; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    return t0;
  }

  function makeHazard(t, f, rng) {
    const o = f.o;
    if (f.type === 'train') {
      return { type: 'train', f, period: o.period || 10, closed: o.closed || 3, offset: o.offset || 0 };
    }
    if (f.type === 'boulder') {
      const speed = o.speed || 3, len = f.len;
      const m = Math.ceil(len / speed);
      return {
        type: 'boulder', f, speed, len, m, cycle: m + 1 + (o.gap || 3), offset: o.offset || 0,
        lane: Math.max(0, (f.w - 2) / 2 - BOULDER_R - 0.3), top: f.s + len,
      };
    }
    if (f.type === 'sheep') {
      const zone = [];
      const r = f.r;
      const starts = new Set(t.startGrid.map((g) => g.x + ',' + g.y));
      for (let y = Math.floor(f.cy - r); y <= Math.ceil(f.cy + r); y++) {
        for (let x = Math.floor(f.cx - r); x <= Math.ceil(f.cx + r); x++) {
          if (Math.hypot(x - f.cx, y - f.cy) <= r && E.isOnTrack(t, x, y) && !starts.has(x + ',' + y)) zone.push(x + ',' + y);
        }
      }
      const h = { type: 'sheep', f, zone: new Set(zone), flock: [] };
      const free = zone.slice();
      for (let i = 0; i < (o.n || 4) && free.length; i++) {
        const [x, y] = free.splice(Math.floor(rng() * free.length), 1)[0].split(',').map(Number);
        h.flock.push({ x, y, hx: rng() < 0.5 ? 1 : -1 });
      }
      return h;
    }
    return null;
  }

  function trainClosed(h, round) { return ((round + h.offset) % h.period + h.period) % h.period < h.closed; }

  /** Rounds until the crossing next changes (closes if open, opens if closed). */
  function trainChange(h, round) {
    const k = ((round + h.offset) % h.period + h.period) % h.period;
    return k < h.closed ? h.closed - k : h.period - k;
  }

  function boulderAt(t, h, round) {
    const r = round + h.offset;
    const k = ((r % h.cycle) + h.cycle) % h.cycle;
    if (k > h.m) return null;
    const pass = Math.floor(r / h.cycle);
    const lat = (((pass * 7 + 3) % 3) - 1) * h.lane;
    const c = E.centrePoint(t, h.top - Math.min(k * h.speed, h.len));
    return { x: c.x - c.hy * lat, y: c.y + c.hx * lat, k };
  }

  function distToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return { d: Math.hypot(ax + dx * t - px, ay + dy * t - py), t };
  }

  /** The nearest of the 8 grid directions to a velocity (null when standing still). */
  function dir8(vx, vy) {
    if (!vx && !vy) return null;
    const l = Math.hypot(vx, vy);
    return { x: Math.round(vx / l), y: Math.round(vy / l) };
  }

  const AI_LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  const BIG = { doomed: 10000, backwards: 15000, crash: 20000 };

  class Game {
    /**
     * opts: { laps, crashRule, players: [{ name, color, type: 'human'|'easy'|'medium'|'hard' }] }
     */
    constructor(track, solver, opts) {
      this.track = track;
      this.solver = solver;
      this.laps = opts.laps || 1;
      this.crashRule = CRASH_RULES[opts.crashRule] ? opts.crashRule : 'soft';
      this.slipstream = !!opts.slipstream;
      this.bumping = !!opts.bumping;
      this.items = !!opts.items;
      this.rng = opts.rng || Math.random;
      this.oils = [];
      this.mines = [];
      this.events = [];
      // Grid slots are drawn by lot (all slots are the same distance from the
      // finish, but traffic still makes some slightly better).
      const slots = track.startGrid.map((g, i) => i);
      if (opts.grid !== 'fixed') {
        for (let i = slots.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          [slots[i], slots[j]] = [slots[j], slots[i]];
        }
      }
      this.players = opts.players.map((p, i) => {
        const g = track.startGrid[slots[i]];
        return {
          index: i, name: p.name, color: p.color, type: p.type,
          x: g.x, y: g.y, vx: 0, vy: 0, hx: 1, hy: 0,
          trail: [{ x: g.x, y: g.y }],
          lap: 0, nextCp: 1,
          finished: false, finishTime: null, dnf: false,
          skip: 0, crashes: 0, moves: 0, turns: 0,
          lives: LIVES,
          item: null, nitro: false, jammed: false,
        };
      });
      this.boxes = this.items ? this._placeBoxes() : [];
      this.hazards = opts.hazards ? track.hazards.map((f) => makeHazard(track, f, this.rng)).filter(Boolean) : [];
      // Turn order: moving first is a real advantage (you take the free line), so
      // by default who moves first rotates from round to round.
      this.orderRule = opts.order || 'rotate';
      this.turnOrder = this._order();
      this.turnPos = 0;
      this.current = this.turnOrder[0];
      this.round = 1;
      this.over = false;
      this.lapMoves = solver.par === E.INF ? 60 : solver.par + 5;
    }

    get player() { return this.players[this.current]; }

    isActive(p) { return !p.finished && !p.dnf; }

    activePlayers() { return this.players.filter((p) => this.isActive(p)); }

    occupied(x, y, except) { return !!this.carAt(x, y, except); }

    carAt(x, y, except, except2) {
      return this.players.find((p) => p !== except && p !== except2 && this.isActive(p) && p.x === x && p.y === y) || null;
    }

    /** The nine possible moves for a player, annotated for the UI and the AI. */
    options(p = this.player) {
      const out = [];
      const t = this.track;
      const jump = E.isRamp(t, p.x, p.y);
      const k = p.nitro ? 2 : 1;
      const slides = (p.vx || p.vy) && (p.jammed || this.oilAt(p.x, p.y));
      for (let ay = -1; ay <= 1; ay++) {
        for (let ax = -1; ax <= 1; ax++) {
          const vx = p.vx + ax * k, vy = p.vy + ay * k;
          const x = p.x + vx, y = p.y + vy;
          const o = { ax, ay, vx, vy, x, y };
          const other = this.carAt(x, y, p);
          o.occupied = !!other;
          o.locked = !E.accelAllowed(t, p.x, p.y, ax, ay, p.vx, p.vy) || (slides && (ax || ay));
          o.crash = !(E.isOnTrack(t, x, y) && E.segOK(t, p.x, p.y, x, y, jump));
          o.impact = o.crash ? E.exitPoint(t, p.x, p.y, x, y, jump) : null;
          const ex = o.crash ? o.impact.x : x, ey = o.crash ? o.impact.y : y;
          const mine = this._mineOn(p.x, p.y, ex, ey);
          const haz = this.hazards.length ? this._hazardOn(p.x, p.y, ex, ey, this.round) : null;
          if (haz && (!mine || haz.t < mine.t)) { o.crash = true; o.hazard = haz; o.impact = haz.at; }
          else if (mine) { o.crash = true; o.mine = mine.m; o.impact = mine.at; }
          let bvx = vx, bvy = vy; // speed after a bump, before the landing surface acts
          const push = dir8(vx, vy);
          if (other && this.bumping && !o.crash && push) {
            const bx = x + push.x, by = y + push.y;
            if (!this.carAt(bx, by, p, other)) {
              o.occupied = false;
              // shoved off the track, into a hazard or over a mine: the other car crashes
              const offTrack = !(E.isOnTrack(t, bx, by) && E.segOK(t, x, y, bx, by));
              const hit = offTrack ? null
                : (this.hazards.length && this._hazardOn(x, y, bx, by, this.round)) || this._mineOn(x, y, bx, by);
              o.bump = {
                car: other, dx: push.x, dy: push.y, x: bx, y: by, off: offTrack || !!hit,
                impact: offTrack ? E.exitPoint(t, x, y, bx, by) : hit ? hit.at : null,
                mine: hit && hit.m ? hit.m : null,
                hazard: hit && hit.h ? hit.h.type : null,
              };
              bvx -= push.x; bvy -= push.y;
            }
          }
          // velocity after landing (gravel and boost pads change it)
          const lv = o.crash ? { vx, vy } : E.landVelocity(t, x, y, bvx, bvy);
          if (this.slipstream && !o.crash && !o.bump) {
            const d = dir8(lv.vx, lv.vy);
            if (d && Math.hypot(lv.vx, lv.vy) >= 2) {
              const lead = this.carAt(x + d.x, y + d.y, p) || this.carAt(x + 2 * d.x, y + 2 * d.y, p);
              if (lead) { o.tow = lead; lv.vx += d.x; lv.vy += d.y; }
            }
          }
          o.nvx = lv.vx; o.nvy = lv.vy;
          const fin = E.crossLine(this.track.cps[0], p.x, p.y, x, y);
          const forward = !!fin && fin.dir === 1;
          o.finishes = !o.crash && forward && p.nextCp === 0 && p.lap + 1 >= this.laps;
          o.backwards = !!fin && fin.dir === -1;
          // Which lap will the car be on after this move?
          const lapAfter = p.lap + (forward && p.nextCp === 0 ? 1 : 0);
          const table = lapAfter >= this.laps - 1 ? this.solver.final : this.solver.lap;
          const d = table(x, y, lv.vx, lv.vy);
          o.doomed = !o.crash && !o.finishes && d === E.INF;
          if (o.crash) o.cost = BIG.crash + Math.hypot(vx, vy);
          else if (o.finishes) o.cost = fin.t;
          else if (o.backwards) o.cost = BIG.backwards;
          else if (o.doomed) o.cost = BIG.doomed + Math.hypot(vx, vy);
          else o.cost = d + (forward ? 0 : this.lapMoves);
          // a dropped oil slick: the next move is forced, so look one move further
          if (!o.crash && !o.finishes && (lv.vx || lv.vy) && this.oilAt(x, y) && o.cost < BIG.doomed) {
            const fx = x + lv.vx, fy = y + lv.vy;
            const ok = E.isOnTrack(t, fx, fy) && E.segOK(t, x, y, fx, fy, E.isRamp(t, x, y));
            const d2 = ok ? table(fx, fy, lv.vx, lv.vy) : E.INF;
            if (d2 === E.INF) { o.doomed = true; o.cost = BIG.doomed + Math.hypot(vx, vy); }
            else o.cost = Math.max(o.cost, d2 + 1 + (forward ? 0 : this.lapMoves));
          }
          if (o.bump && o.cost < BIG.doomed) {
            if (CRASH_RULES[this.crashRule].damage) o.cost += p.lives <= 1 ? BIG.doomed : o.bump.off ? 0 : 3;
            else if (o.bump.off) o.cost -= 1.5; // worth a little of its own race to put a rival out of it
          }
          if (this.hazards.length && !o.crash && !o.finishes && o.cost < BIG.doomed) {
            if (this._hitBetween(x, y, this.round) || !this._canEscape(x, y, lv.vx, lv.vy, this.round + 1, 3, table)) {
              o.doomed = true;
              o.cost = BIG.doomed + Math.hypot(vx, vy);
            }
          }
          o.surface = o.crash ? 0 : E.surfaceAt(t, x, y);
          if (o.surface === E.SURF.gravel && !o.finishes) o.cost += E.GRAVEL_SKIP;
          out.push(o);
        }
      }
      // Never leave a car without a legal move (e.g. on oil with a car in the way).
      if (!out.some((o) => !o.locked && !o.occupied)) for (const o of out) o.locked = false;
      return out;
    }

    selectable(p = this.player) {
      return this.options(p).filter((o) => !o.occupied && !o.locked);
    }

    /** The move a perfect driver would make (ignores what other cars will do). */
    bestOption(p = this.player) {
      const opts = this.selectable(p);
      let best = null;
      for (const o of opts) if (!best || o.cost < best.cost) best = o;
      return best;
    }

    chooseAI(p = this.player, rng = Math.random) {
      const opts = this.selectable(p);
      if (!opts.length) return null;
      const min = Math.min(...opts.map((o) => o.cost));
      const pick = (list) => list[Math.floor(rng() * list.length)];
      if (min >= BIG.doomed) return opts.find((o) => o.cost === min);

      const level = p.type;
      if (level === 'easy' && rng() < 0.05) {
        const sane = opts.filter((o) => !o.crash && !o.backwards);
        if (sane.length) return pick(sane);
      }
      const temp = level === 'easy' ? 0.7 : level === 'medium' ? 0.35 : 0;
      const window = level === 'easy' ? 2 : level === 'medium' ? 1 : 0;
      if (temp === 0) return pick(opts.filter((o) => o.cost - min < 1e-9));
      const cands = opts.filter((o) => o.cost - min <= window + 1e-9);
      const weights = cands.map((o) => Math.exp(-(o.cost - min) / temp));
      let r = rng() * weights.reduce((a, b) => a + b, 0);
      for (let i = 0; i < cands.length; i++) {
        r -= weights[i];
        if (r <= 0) return cands[i];
      }
      return cands[cands.length - 1];
    }

    /** Apply the current player's move. Returns a description of what happened. */
    move(ax, ay) {
      const p = this.player;
      if (this.over || !this.isActive(p)) throw new Error('Not this player\'s turn');
      if (Math.abs(ax) > 1 || Math.abs(ay) > 1) throw new Error('Illegal acceleration');
      const t = this.track;
      const opt = this.options(p).find((o) => o.ax === ax && o.ay === ay);
      if (opt.occupied) throw new Error('Square occupied');
      const rule = CRASH_RULES[this.crashRule];
      if (opt.locked) throw new Error('Cannot steer like that here');
      const from = { x: p.x, y: p.y };
      const { vx, vy } = opt;           // includes nitro
      const tx = opt.x, ty = opt.y;
      const jump = E.isRamp(t, p.x, p.y);

      const ok = !opt.crash;
      const impact = opt.impact;
      p.nitro = false;
      p.jammed = false;
      const reach = ok ? { x: tx, y: ty } : impact;
      p.turns++;
      p.moves++;
      if (vx || vy) { const l = Math.hypot(vx, vy); p.hx = vx / l; p.hy = vy / l; }

      const ev = { player: p, from, ghost: { x: tx, y: ty }, crash: !ok, impact, laps: [], finished: false };
      if (opt.mine) { ev.mine = opt.mine; this.mines = this.mines.filter((m) => m !== opt.mine); }
      if (opt.hazard) {
        ev.hazard = opt.hazard.h.type;
        if (opt.hazard.sheep) this._scatter(opt.hazard.h, opt.hazard.sheep, from);
      }
      ev.jumped = ok && jump && !E.segOK(t, p.x, p.y, tx, ty, false);
      // A crash makes no progress: the car is put back (or is out), so lines it
      // crossed before the impact don't count and boxes on the way aren't taken.
      if (ok) {
        this._checkpoints(p, from.x, from.y, tx, ty, ev);
        if (this.items) this._collect(p, from, reach, ev);
      }

      if (ok) {
        p.x = tx; p.y = ty; p.vx = opt.nvx; p.vy = opt.nvy;
        p.trail.push({ x: tx, y: ty });
        ev.surface = E.surfaceAt(t, tx, ty);
        if (ev.surface === E.SURF.gravel) p.skip = E.GRAVEL_SKIP;
        if (opt.tow) ev.tow = opt.tow;
        if (opt.bump) ev.bump = this._shove(p, opt.bump);
      } else {
        const base = rule.back ? from : impact;
        const runUp = this._runUp(base, from, impact);
        const land = this._landing(runUp || base, p, runUp || from);
        p.x = land.x; p.y = land.y; p.vx = 0; p.vy = 0;
        p.trail.push({ x: land.x, y: land.y, impact: { x: impact.x, y: impact.y } });
        this._penalize(p, ev);
      }
      ev.to = { x: p.x, y: p.y };
      if (!this.activePlayers().length) this.over = true;
      return ev;
    }

    /** Crash penalty for a car that has already been put back on the track. */
    _penalize(p, ev) {
      const rule = CRASH_RULES[this.crashRule];
      p.crashes++;
      if (p.item === 'shield' && !p.finished) {
        p.item = null;
        ev.shielded = true;
        ev.skip = 0;
        ev.lives = p.lives;
        return;
      }
      if (!p.finished) {
        if (rule.out) p.dnf = true;
        else {
          p.skip = Math.max(p.skip, rule.skip);
          if (rule.damage && --p.lives <= 0) p.dnf = true;
        }
      }
      ev.dnf = p.dnf;
      ev.skip = p.skip;
      ev.lives = p.lives;
    }

    /** Car p has landed on another car: shove it one square on. */
    _shove(p, b) {
      const car = b.car;
      const t = this.track;
      const res = { car, off: b.off, from: { x: car.x, y: car.y } };
      if (b.off) {
        const impact = b.impact || E.exitPoint(t, car.x, car.y, b.x, b.y);
        if (b.mine) { res.mine = b.mine; this.mines = this.mines.filter((m) => m !== b.mine); }
        if (b.hazard) res.into = { train: 'train 🚂', boulder: 'boulder 🪨', sheep: 'sheep 🐑' }[b.hazard];
        const runUp = this._runUp(impact, car, impact);
        const land = this._landing(runUp || impact, car, runUp || res.from);
        car.x = land.x; car.y = land.y; car.vx = 0; car.vy = 0;
        car.trail.push({ x: land.x, y: land.y, impact });
        this._penalize(car, res);
      } else {
        // the shove can carry the car over a checkpoint (or the finish line): count it
        // (its time: after the moves it has made, never before them)
        res.laps = [];
        this._checkpoints(car, car.x, car.y, b.x, b.y, res, car.turns);
        car.x = b.x; car.y = b.y;
        // where it lands acts on it like on a driven car: gravel stops it, a boost pad pushes
        const lv = E.landVelocity(t, b.x, b.y, car.vx + b.dx, car.vy + b.dy);
        car.vx = lv.vx; car.vy = lv.vy;
        res.surface = E.surfaceAt(t, b.x, b.y);
        if (res.surface === E.SURF.gravel && !car.finished) car.skip = Math.max(car.skip, E.GRAVEL_SKIP);
        car.trail.push({ x: b.x, y: b.y });
        if (CRASH_RULES[this.crashRule].damage && !car.finished && --car.lives <= 0) { car.dnf = true; res.dnf = true; }
      }
      if (CRASH_RULES[this.crashRule].damage && !p.finished && --p.lives <= 0) { p.dnf = true; res.selfOut = true; }
      res.to = { x: car.x, y: car.y };
      res.lives = car.lives;
      return res;
    }

    /** Count the lines p crosses from a to b; `base` + the crossing fraction is the finish time. */
    _checkpoints(p, ax, ay, bx, by, ev, base = p.turns - 1) {
      const cps = this.track.cps;
      let lastT = -1;
      for (let guard = 0; guard < cps.length && !p.finished; guard++) {
        const c = E.crossLine(cps[p.nextCp], ax, ay, bx, by);
        if (!c || c.dir !== 1 || c.t < lastT) break;
        lastT = c.t;
        if (p.nextCp === 0) {
          p.lap++;
          ev.laps.push(p.lap);
          if (p.lap >= this.laps) {
            p.finished = true;
            p.finishTime = base + c.t;
            ev.finished = true;
          }
        }
        p.nextCp = (p.nextCp + 1) % cps.length;
      }
    }

    /** Can car p be put down on grid point (x,y)? */
    _freeSpot(x, y, p) {
      return E.isOnTrack(this.track, x, y) && !this.occupied(x, y, p) &&
        !(this.hazards.length && this._blockedAt(x, y, this.round)) &&
        !this.activeMines().some((m) => Math.hypot(m.x - x, m.y - y) <= MINE_R + 1e-9);
    }

    /** Nearest free grid point on the same stretch of track as the impact point (null if none close). */
    /**
     * Nearest free grid point on the same stretch of track as the impact point
     * (null if none close), not across a checkpoint line from `orig`.
     */
    _landingSpot(impact, p, orig = impact) {
      const t = this.track;
      let best = null, bd = Infinity;
      const R = 4;
      for (let y = Math.floor(impact.y) - R; y <= Math.ceil(impact.y) + R; y++) {
        for (let x = Math.floor(impact.x) - R; x <= Math.ceil(impact.x) + R; x++) {
          if (!this._freeSpot(x, y, p)) continue;
          if (t.cps.some((c) => E.crossLine(c, orig.x, orig.y, x, y))) continue;
          const d = Math.hypot(x - impact.x, y - impact.y);
          if (d < bd && E.segOK(t, impact.x, impact.y, x, y)) { bd = d; best = { x, y }; }
        }
      }
      return best;
    }

    /**
     * A car that went into the water between `a` and `impact` starts again
     * at the chasm's run-up line, if `base` (where it would be put back)
     * lies between that line and the water: from there it couldn't build up
     * the speed to jump.
     */
    _runUp(base, a, impact) {
      const t = this.track;
      const l = Math.hypot(impact.x - a.x, impact.y - a.y);
      if (!l) return null;
      // the impact point itself (a jump that lands in the water) or just past it
      let probe = null;
      for (const k of [0, 0.3, 0.6]) {
        const q = { x: impact.x + (impact.x - a.x) / l * k, y: impact.y + (impact.y - a.y) / l * k };
        if (E.chasmAt(t, q.x, q.y)) { probe = q; break; }
      }
      if (!probe) return null;
      let f = null, fd = Infinity;
      for (const g of t.features) {
        if (g.type !== 'chasm' || !g.runUp) continue;
        const d = Math.hypot(g.cx - probe.x, g.cy - probe.y);
        if (d < fd) { fd = d; f = g; }
      }
      if (!f) return null;
      const ahead = (((f.runUp.front - E.arcPosition(t, base.x, base.y)) % t.length) + t.length) % t.length;
      return ahead <= f.runUp.back + 0.5 ? { x: f.runUp.x, y: f.runUp.y } : null;
    }

    /** Where to put car p down near `impact`; `orig` is where it was, so it isn't carried over a line. */
    _landing(impact, p, orig = impact) {
      return this._landingSpot(impact, p, orig) || { x: p.x, y: p.y };
    }

    // ------------------------------------------------------------ items

    _placeBoxes() {
      const t = this.track, boxes = [], seen = new Set();
      for (let j = 1; j < t.cps.length; j++) {
        const c = t.cps[j], half = c.h - 1.6;
        for (let l = -half; l <= half + 1e-9; l += Math.max(2.2, half)) {
          const x = Math.round(c.cx + c.nx * l), y = Math.round(c.cy + c.ny * l);
          const key = x + ',' + y;
          if (seen.has(key) || !E.isOnTrack(t, x, y) || E.surfaceAt(t, x, y)) continue;
          seen.add(key);
          boxes.push({ x, y, back: 0 });
        }
      }
      return boxes;
    }

    boxActive(b) { return b.back <= this.round; }

    oilAt(x, y) {
      return this.oils.some((o) => o.from <= this.round && o.until > this.round && Math.hypot(x - o.x, y - o.y) <= o.r);
    }

    activeMines() { return this.mines.filter((m) => m.from <= this.round && m.until > this.round); }

    /** First armed mine on the way from a to b, if any. */
    _mineOn(ax, ay, bx, by) {
      let best = null;
      for (const m of this.activeMines()) {
        const start = Math.hypot(m.x - ax, m.y - ay);
        if (start < 0.5) continue; // driving off a mine you sit on (your own, just dropped) is safe
        const r = distToSeg(m.x, m.y, ax, ay, bx, by);
        // it goes off when a move comes within MINE_R of it; driving away from right next to it is safe
        if (r.d <= MINE_R + 1e-9 && r.d < start - 1e-9 && (!best || r.t < best.t)) best = { m, t: r.t, at: { x: ax + (bx - ax) * r.t, y: ay + (by - ay) * r.t } };
      }
      return best;
    }

    _collect(p, a, b, ev) {
      for (const box of this.boxes) {
        if (p.item || !this.boxActive(box)) continue;
        if (distToSeg(box.x, box.y, a.x, a.y, b.x, b.y).d > 0.55) continue;
        // the leader has nobody to fire a rocket at
        const lead = this.standings()[0] === p;
        const pool = Object.entries(ITEMS).filter(([k, it]) => it.weight > 0 && !(lead && k === 'rocket'));
        if (!pool.length) continue;
        let r = this.rng() * pool.reduce((s, [, it]) => s + it.weight, 0);
        let item = pool[0][0];
        for (const [k, it] of pool) { r -= it.weight; if (r <= 0) { item = k; break; } }
        p.item = item;
        box.back = this.round + BOX_RESPAWN;
        ev.pickup = item;
      }
    }

    /** The rival a jammer hits: the nearest car ahead, or else the nearest behind. */
    jamTarget(p = this.player) {
      const mine = this.progress(p);
      let best = null, bd = Infinity;
      for (const q of this.activePlayers()) {
        if (q === p) continue;
        const d = this.progress(q) - mine;
        const score = d >= 0 ? d : 1e6 - d;
        if (score < bd) { bd = score; best = q; }
      }
      return best;
    }

    canUseItem(p = this.player) {
      return !!p.item && p.item !== 'shield' && !p.nitro && !this.over && this.isActive(p) &&
        !(p.item === 'jammer' && !this.jamTarget(p)) &&
        !(p.item === 'rocket' && !this.rocketTargets(p).points.length);
    }

    /**
     * Where a rocket fired by p can blow up: it flies from the car along the
     * direction of travel until it would leave the track (at most ROCKET_RANGE),
     * and may go off at any track point within one square of that line, except
     * where the blast would catch the shooter.
     */
    rocketTargets(p = this.player) {
      const t = this.track;
      const l = Math.hypot(p.vx, p.vy);
      if (!l) return { from: { x: p.x, y: p.y }, to: { x: p.x, y: p.y }, points: [] };
      const dx = p.vx / l, dy = p.vy / l;
      let len = 0;
      for (let s = 0.1; s <= ROCKET_RANGE; s += 0.1) {
        if (!E.onTrackF(t, p.x + dx * s, p.y + dy * s)) break;
        len = s;
      }
      const to = { x: p.x + dx * len, y: p.y + dy * len };
      const points = [];
      const x0 = Math.floor(Math.min(p.x, to.x)) - 1, x1 = Math.ceil(Math.max(p.x, to.x)) + 1;
      const y0 = Math.floor(Math.min(p.y, to.y)) - 1, y1 = Math.ceil(Math.max(p.y, to.y)) + 1;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!E.isOnTrack(t, x, y)) continue;
          if (Math.abs(x - p.x) <= 1 && Math.abs(y - p.y) <= 1) continue; // would hit the shooter
          if (distToSeg(x, y, p.x, p.y, to.x, to.y).d <= 1 + 1e-9) points.push({ x, y });
        }
      }
      return { from: { x: p.x, y: p.y }, to, points };
    }

    /** Cars a rocket blowing up at (x,y) would hit. */
    rocketVictims(x, y, except) {
      return this.activePlayers().filter((q) => q !== except && Math.abs(q.x - x) <= 1 && Math.abs(q.y - y) <= 1);
    }

    /** Use the current player's item (before their move). A rocket needs its target point. */
    useItem(target) {
      const p = this.player;
      if (!this.canUseItem(p)) return null;
      const item = p.item;
      if (item === 'rocket') {
        if (!target || !this.rocketTargets(p).points.some((q) => q.x === target.x && q.y === target.y)) return null;
      }
      p.item = null;
      const ev = { player: p, item };
      if (item === 'rocket') {
        ev.target = { x: target.x, y: target.y };
        ev.from = { x: p.x, y: p.y };
        ev.hits = this.rocketVictims(target.x, target.y, p).map((q) => {
          const hit = { car: q };
          q.vx = 0; q.vy = 0;
          q.trail.push({ x: q.x, y: q.y, impact: { x: q.x, y: q.y } });
          this._penalize(q, hit);
          return hit;
        });
        // mines caught in the blast go off too
        this.mines = this.mines.filter((m) => !(Math.abs(m.x - target.x) <= 1.5 && Math.abs(m.y - target.y) <= 1.5));
        if (!this.activePlayers().length) this.over = true;
      }
      if (item === 'nitro') p.nitro = true;
      else if (item === 'oil') this.oils.push({ x: p.x, y: p.y, r: 1.3, from: this.round + 1, until: this.round + 1 + OIL_ROUNDS });
      else if (item === 'mine') this.mines.push({ x: p.x, y: p.y, from: this.round + 1, until: this.round + 1 + MINE_ROUNDS, owner: p });
      else if (item === 'jammer') { ev.target = this.jamTarget(p); ev.target.jammed = true; }
      return ev;
    }

    /** Should a computer driver use its item now? Uses it and returns the event if so. */
    aiUseItem(p = this.player) {
      if (!this.canUseItem(p)) return null;
      const item = p.item;
      let go = false;
      if (item === 'nitro') {
        const plain = this.selectable(p);
        p.nitro = true;
        const boosted = this.selectable(p);
        p.nitro = false;
        const best = (l) => Math.min(...l.map((o) => o.cost));
        go = boosted.length && best(boosted) < best(plain) - 0.5;
      } else if (item === 'jammer') go = true;
      else if (item === 'rocket') {
        // fire at the point that catches the most rivals, the ones ahead counting double
        const me = this.progress(p);
        let best = null, bs = 0;
        for (const q of this.rocketTargets(p).points) {
          const sc = this.rocketVictims(q.x, q.y, p).reduce((s, v) => s + (this.progress(v) > me ? 2 : 1) - (v.item === 'shield' ? 0.8 : 0), 0);
          if (sc > bs) { bs = sc; best = q; }
        }
        return best && bs >= 1 ? this.useItem(best) : null;
      } else {
        // drop oil or a mine when a rival is close behind
        const me = this.progress(p);
        go = this.activePlayers().some((q) => q !== p && me - this.progress(q) > 1 && me - this.progress(q) < 25);
        if (p.type === 'easy') go = go || this.rng() < 0.2;
      }
      return go ? this.useItem() : null;
    }

    /**
     * Pass the turn on. Players who must sit out a turn lose it here.
     * Returns the list of players who missed a turn.
     */
    advance() {
      const skipped = [];
      if (this.over) return skipped;
      const n = this.players.length;
      for (let guard = 0; guard < n * 10; guard++) {
        if (++this.turnPos >= this.turnOrder.length) {
          this.round++;
          if (this.hazards.length) this._hazardsMove();
          this.turnOrder = this._order();
          this.turnPos = 0;
        }
        this.current = this.turnOrder[this.turnPos];
        const p = this.player;
        if (!this.isActive(p)) continue;
        if (p.skip > 0) {
          p.skip--;
          p.turns++;
          skipped.push(p);
          continue;
        }
        return skipped;
      }
      this.over = true;
      return skipped;
    }

    // ---------------------------------------------------------- hazards

    /** First hazard on the way from a to b during a round, or null. */
    _hazardOn(ax, ay, bx, by, round) {
      let best = null;
      const take = (tt, h, extra) => {
        if (tt == null || (best && best.t <= tt)) return;
        best = Object.assign({ t: tt, h, at: { x: ax + (bx - ax) * tt, y: ay + (by - ay) * tt } }, extra);
      };
      for (const h of this.hazards) {
        if (h.type === 'train') { if (trainClosed(h, round)) take(segBand(h.f, ax, ay, bx, by), h); }
        else if (h.type === 'boulder') {
          const b = boulderAt(this.track, h, round);
          if (b) take(segCircle(ax, ay, bx, by, b.x, b.y, BOULDER_R), h);
        } else if (h.type === 'sheep') {
          for (const s of h.flock) take(segCircle(ax, ay, bx, by, s.x, s.y, SHEEP_R), h, { sheep: s });
        }
      }
      return best;
    }

    /** Is grid point (x,y) inside a hazard during a round? */
    _blockedAt(x, y, round) {
      for (const h of this.hazards) {
        if (h.type === 'train') { if (trainClosed(h, round) && E.inShape(h.f, x, y)) return true; }
        else if (h.type === 'boulder') {
          const b = boulderAt(this.track, h, round);
          if (b && Math.hypot(x - b.x, y - b.y) <= BOULDER_R) return true;
        } else if (h.type === 'sheep' && h.flock.some((s) => s.x === x && s.y === y)) return true;
      }
      return false;
    }

    /** Would a car standing at (x,y) be hit when round r turns into r + 1? */
    _hitBetween(x, y, round) {
      for (const h of this.hazards) {
        if (h.type === 'train') { if (trainClosed(h, round + 1) && E.inShape(h.f, x, y)) return h; }
        else if (h.type === 'boulder') {
          const a = boulderAt(this.track, h, round), b = boulderAt(this.track, h, round + 1);
          if (!b) continue;
          const s = a || b;
          if (segCircle(s.x, s.y, b.x, b.y, x, y, BOULDER_R) != null) return h;
        }
      }
      return null;
    }

    /** Can a car at (x,y) with this velocity, moving in round r, keep clear of the hazards for `depth` moves? */
    _canEscape(x, y, vx, vy, round, depth, table) {
      const t = this.track;
      const jump = E.isRamp(t, x, y);
      for (let ay = -1; ay <= 1; ay++) {
        for (let ax = -1; ax <= 1; ax++) {
          if (!E.accelAllowed(t, x, y, ax, ay, vx, vy)) continue;
          const nvx = vx + ax, nvy = vy + ay, nx = x + nvx, ny = y + nvy;
          if (!E.isOnTrack(t, nx, ny) || !E.segOK(t, x, y, nx, ny, jump)) continue;
          if (this._hazardOn(x, y, nx, ny, round)) continue;
          const lv = E.landVelocity(t, nx, ny, nvx, nvy);
          if (table(nx, ny, lv.vx, lv.vy) === E.INF) continue;
          if (this._hitBetween(nx, ny, round)) continue;
          if (depth > 1 && !this._canEscape(nx, ny, lv.vx, lv.vy, round + 1, depth - 1, table)) continue;
          return true;
        }
      }
      return false;
    }

    /** A sheep that was hit hops to a free square of its field, away from the car. */
    _scatter(h, s, from) {
      const spots = [...h.zone].map((k) => k.split(',').map(Number))
        .filter(([x, y]) => !this.occupied(x, y) && !h.flock.some((o) => o !== s && o.x === x && o.y === y) &&
          Math.hypot(x - s.x, y - s.y) >= 2 && Math.hypot(x - from.x, y - from.y) >= 2);
      if (!spots.length) return;
      const [x, y] = spots[Math.floor(this.rng() * spots.length)];
      s.hx = x >= s.x ? 1 : -1;
      s.x = x; s.y = y;
    }

    /** Free grid point nearest to (x,y), clear of cars and hazards. */
    _nearestFree(x, y, p) {
      // prefer a spot on the same stretch of road; search further only if there is none
      const near = this._landingSpot({ x, y }, p);
      if (near) return near;
      const t = this.track;
      let best = null, bd = Infinity;
      for (let k = 0; k < t.px.length; k++) {
        const gx = t.px[k], gy = t.py[k];
        const d = Math.hypot(gx - x, gy - y);
        if (d >= bd || !this._freeSpot(gx, gy, p)) continue;
        bd = d; best = { x: gx, y: gy };
      }
      return best || { x, y };
    }

    /** Between rounds: sheep wander, trains arrive, boulders roll over cars. */
    _hazardsMove() {
      const r = this.round;
      for (const h of this.hazards) {
        if (h.type !== 'sheep') continue;
        for (const s of h.flock) {
          if (this.rng() < 0.4) continue;
          const dx = Math.floor(this.rng() * 3) - 1, dy = Math.floor(this.rng() * 3) - 1;
          const x = s.x + dx, y = s.y + dy;
          if (!h.zone.has(x + ',' + y) || this.occupied(x, y) || h.flock.some((o) => o.x === x && o.y === y)) continue;
          if (dx) s.hx = dx;
          s.x = x; s.y = y;
        }
      }
      for (const p of this.activePlayers()) {
        const h = this._hitBetween(p.x, p.y, r - 1);
        if (!h) continue;
        const ev = { player: p, hazard: h.type, between: true, from: { x: p.x, y: p.y } };
        const land = this._nearestFree(p.x, p.y, p);
        ev.laps = [];
        this._checkpoints(p, p.x, p.y, land.x, land.y, ev, p.turns);
        p.x = land.x; p.y = land.y; p.vx = 0; p.vy = 0;
        p.trail.push({ x: land.x, y: land.y, impact: ev.from });
        this._penalize(p, ev);
        ev.to = { x: p.x, y: p.y };
        this.events.push(ev);
      }
      if (!this.activePlayers().length) this.over = true;
    }

    /** Hazard events since the last call (cars hit between rounds). */
    takeEvents() { const e = this.events; this.events = []; return e; }

    /** Hazard state for drawing. */
    hazardView() {
      const r = this.round;
      return this.hazards.map((h) => {
        if (h.type === 'train') return { h, closed: trainClosed(h, r), change: trainChange(h, r) };
        if (h.type === 'boulder') return { h, at: boulderAt(this.track, h, r), next: boulderAt(this.track, h, r + 1) };
        return { h };
      });
    }

    /** The order in which the players move this round (indices). */
    _order() {
      const idx = this.players.map((p, i) => i);
      if (this.orderRule === 'fixed') return idx;
      if (this.orderRule === 'behind') {
        // the car furthest back moves first
        return idx.sort((a, b) => this.progress(this.players[a]) - this.progress(this.players[b]) || a - b);
      }
      // rotate over the cars still racing, so moving first stays fair once some are out
      const act = idx.filter((i) => this.isActive(this.players[i]));
      const rest = idx.filter((i) => !this.isActive(this.players[i]));
      if (!act.length) return idx;
      const k = (this.round - 1) % act.length;
      return act.slice(k).concat(act.slice(0, k), rest);
    }

    /** How far round the race a player is, for live standings. */
    progress(p) {
      const t = this.track;
      let s = E.arcPosition(t, p.x, p.y);
      if (p.nextCp === 1 && s > t.length / 2) s -= t.length;
      if (p.nextCp === 0 && s < t.length / 2) s += t.length;
      return p.lap * t.length + s;
    }

    standings() {
      return this.players.slice().sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.finished) return a.finishTime - b.finishTime;
        if (a.dnf !== b.dnf) return a.dnf ? 1 : -1;
        return this.progress(b) - this.progress(a);
      });
    }
  }

  const API = { Game, CRASH_RULES, AI_LEVELS, LIVES, ITEMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RTGame = API;
})(typeof window !== 'undefined' ? window : globalThis);
