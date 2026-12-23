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
 * (no diagonal steering), gravel (stops the car, miss a turn), boost pads (free push),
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
 *  move) and shield (passive: absorbs the next crash).
 */
(function (root) {
  'use strict';
  const E = root.RTEngine || require('./engine.js');

  const CRASH_RULES = {
    // Penalties are big enough that hitting the wall is never a useful way to
    // brake (checked with an exhaustive search over every track).
    soft: { label: 'Back to the start of the move, miss 2 turns', skip: 2, back: true },
    hard: { label: 'Back to the start of the move, miss 4 turns', skip: 4, back: true },
    out: { label: 'Out of the race', out: true },
    damage: { label: '3 lives: lose one per crash or bump', skip: 1, back: true, damage: true },
  };
  const LIVES = 3;

  const ITEMS = {
    nitro: { label: 'Nitro', weight: 3, help: 'Steer by up to 2 squares this move.' },
    oil: { label: 'Oil drop', weight: 2, help: 'Leave an oil slick where you are.' },
    mine: { label: 'Mine', weight: 2, help: 'Leave a mine where you are. Driving over it is a crash.' },
    jammer: { label: 'Jammer', weight: 1, help: 'The nearest rival can\'t steer on their next move.' },
    shield: { label: 'Shield', weight: 2, help: 'Works by itself: your next crash costs you nothing.' },
  };
  const BOX_RESPAWN = 3;     // rounds until a box is back
  const OIL_ROUNDS = 12;     // how long a dropped slick lasts
  const MINE_ROUNDS = 20;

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
      this.players = opts.players.map((p, i) => {
        const g = track.startGrid[i];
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
      this.current = 0;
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
          const mine = this._mineOn(p.x, p.y, o.crash ? o.impact.x : x, o.crash ? o.impact.y : y);
          if (mine) { o.crash = true; o.mine = mine.m; o.impact = mine.at; }
          // velocity after landing (gravel and boost pads change it)
          const lv = o.crash ? { vx, vy } : E.landVelocity(t, x, y, vx, vy);
          const push = dir8(vx, vy);
          if (other && this.bumping && !o.crash && push) {
            const bx = x + push.x, by = y + push.y;
            if (!this.carAt(bx, by, p, other)) {
              o.occupied = false;
              o.bump = { car: other, dx: push.x, dy: push.y, x: bx, y: by, off: !(E.isOnTrack(t, bx, by) && E.segOK(t, x, y, bx, by)) };
              lv.vx -= push.x; lv.vy -= push.y;
            }
          }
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
            else o.cost -= o.bump.off ? 3 : 0.5;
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
      ev.jumped = ok && jump && !E.segOK(t, p.x, p.y, tx, ty, false);
      this._checkpoints(p, from.x, from.y, reach.x, reach.y, ev);
      if (this.items) this._collect(p, from, reach, ev);

      if (ok) {
        p.x = tx; p.y = ty; p.vx = opt.nvx; p.vy = opt.nvy;
        p.trail.push({ x: tx, y: ty });
        ev.surface = E.surfaceAt(t, tx, ty);
        if (ev.surface === E.SURF.gravel) p.skip = E.GRAVEL_SKIP;
        if (opt.tow) ev.tow = opt.tow;
        if (opt.bump) ev.bump = this._shove(p, opt.bump);
      } else {
        const land = this._landing(rule.back ? from : impact, p);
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
          p.skip = rule.skip;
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
        const impact = E.exitPoint(t, car.x, car.y, b.x, b.y);
        const land = this._landing(impact, car);
        car.x = land.x; car.y = land.y; car.vx = 0; car.vy = 0;
        car.trail.push({ x: land.x, y: land.y, impact });
        this._penalize(car, res);
      } else {
        car.x = b.x; car.y = b.y; car.vx += b.dx; car.vy += b.dy;
        car.trail.push({ x: b.x, y: b.y });
        if (CRASH_RULES[this.crashRule].damage && --car.lives <= 0) { car.dnf = true; res.dnf = true; }
      }
      if (CRASH_RULES[this.crashRule].damage && !p.finished && --p.lives <= 0) { p.dnf = true; res.selfOut = true; }
      res.to = { x: car.x, y: car.y };
      res.lives = car.lives;
      return res;
    }

    _checkpoints(p, ax, ay, bx, by, ev) {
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
            p.finishTime = p.turns - 1 + c.t;
            ev.finished = true;
          }
        }
        p.nextCp = (p.nextCp + 1) % cps.length;
      }
    }

    /** Nearest free grid point on the same stretch of track as the impact point. */
    _landing(impact, p) {
      const t = this.track;
      let best = null, bd = Infinity;
      const R = 4;
      for (let y = Math.floor(impact.y) - R; y <= Math.ceil(impact.y) + R; y++) {
        for (let x = Math.floor(impact.x) - R; x <= Math.ceil(impact.x) + R; x++) {
          if (!E.isOnTrack(t, x, y) || this.occupied(x, y, p)) continue;
          const d = Math.hypot(x - impact.x, y - impact.y);
          if (d < bd && E.segOK(t, impact.x, impact.y, x, y)) { bd = d; best = { x, y }; }
        }
      }
      return best || { x: p.x, y: p.y };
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
        const r = distToSeg(m.x, m.y, ax, ay, bx, by);
        if (r.d <= 0.5 && (!best || r.t < best.t)) best = { m, t: r.t, at: { x: ax + (bx - ax) * r.t, y: ay + (by - ay) * r.t } };
      }
      return best;
    }

    _collect(p, a, b, ev) {
      for (const box of this.boxes) {
        if (p.item || !this.boxActive(box)) continue;
        if (distToSeg(box.x, box.y, a.x, a.y, b.x, b.y).d > 0.55) continue;
        let r = this.rng() * Object.values(ITEMS).reduce((s, it) => s + it.weight, 0);
        let item = 'nitro';
        for (const [k, it] of Object.entries(ITEMS)) { r -= it.weight; if (r <= 0) { item = k; break; } }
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
        !(p.item === 'jammer' && !this.jamTarget(p));
    }

    /** Use the current player's item (before their move). */
    useItem() {
      const p = this.player;
      if (!this.canUseItem(p)) return null;
      const item = p.item;
      p.item = null;
      const ev = { player: p, item };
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
      else {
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
        this.current = (this.current + 1) % n;
        if (this.current === 0) this.round++;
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
