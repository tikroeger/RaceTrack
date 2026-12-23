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
        };
      });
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
      for (let ay = -1; ay <= 1; ay++) {
        for (let ax = -1; ax <= 1; ax++) {
          const vx = p.vx + ax, vy = p.vy + ay;
          const x = p.x + vx, y = p.y + vy;
          const o = { ax, ay, vx, vy, x, y };
          const other = this.carAt(x, y, p);
          o.occupied = !!other;
          o.locked = !E.accelAllowed(t, p.x, p.y, ax, ay, p.vx, p.vy);
          o.crash = !(E.isOnTrack(t, x, y) && E.segOK(t, p.x, p.y, x, y, jump));
          o.impact = o.crash ? E.exitPoint(t, p.x, p.y, x, y, jump) : null;
          // velocity after landing (gravel and boost pads change it)
          const lv = o.crash ? { vx, vy } : E.landVelocity(t, x, y, vx, vy);
          if (other && this.bumping && !o.crash) {
            const d = dir8(vx, vy);
            const bx = x + d.x, by = y + d.y;
            if (!this.carAt(bx, by, p, other)) {
              o.occupied = false;
              o.bump = { car: other, dx: d.x, dy: d.y, x: bx, y: by, off: !(E.isOnTrack(t, bx, by) && E.segOK(t, x, y, bx, by)) };
              lv.vx -= d.x; lv.vy -= d.y;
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
      const vx = p.vx + ax, vy = p.vy + ay;
      const tx = p.x + vx, ty = p.y + vy;
      const jump = E.isRamp(t, p.x, p.y);

      const ok = !opt.crash;
      const impact = opt.impact;
      const reach = ok ? { x: tx, y: ty } : impact;
      p.turns++;
      p.moves++;
      if (vx || vy) { const l = Math.hypot(vx, vy); p.hx = vx / l; p.hy = vy / l; }

      const ev = { player: p, from, ghost: { x: tx, y: ty }, crash: !ok, impact, laps: [], finished: false };
      ev.jumped = ok && jump && !E.segOK(t, p.x, p.y, tx, ty, false);
      this._checkpoints(p, from.x, from.y, reach.x, reach.y, ev);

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

  const API = { Game, CRASH_RULES, AI_LEVELS, LIVES };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RTGame = API;
})(typeof window !== 'undefined' ? window : globalThis);
