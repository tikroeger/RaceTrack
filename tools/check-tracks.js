#!/usr/bin/env node
/*
 * Validates every track in js/tracks.js:
 *   - the turtle path closes (position, heading, width)
 *   - separate parts of the track never touch (no shortcuts across the grass)
 *   - there are four start positions
 *   - the solver finds a way round, and how many moves a perfect lap takes
 *   - all four start slots are equally far from the finish
 *   - crashing on purpose (an instant stop) never makes a lap faster than par,
 *     under any crash rule
 *
 * Usage: node tools/check-tracks.js [--svg <dir>]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const E = require('../js/engine.js');
const { TRACKS, DIFFICULTY } = require('../js/tracks.js');
const { Game, CRASH_RULES } = require('../js/game.js');

const svgDir = process.argv.includes('--svg') ? process.argv[process.argv.indexOf('--svg') + 1] : null;
let failed = false;

function minGap(t) {
  let worst = Infinity, where = null;
  for (let i = 0; i < t.n; i += 2) {
    for (let j = i + 2; j < t.n; j += 2) {
      let arc = Math.abs(t.cs[i] - t.cs[j]);
      arc = Math.min(arc, t.length - arc);
      if (arc <= 3 * (t.cr[i] + t.cr[j]) + 4) continue;
      const gap = Math.hypot(t.cx[i] - t.cx[j], t.cy[i] - t.cy[j]) - t.cr[i] - t.cr[j];
      if (gap < worst) { worst = gap; where = [t.cx[i], t.cy[i], t.cx[j], t.cy[j]]; }
    }
  }
  return { gap: worst, where };
}

/**
 * The fastest lap from pole that may crash on purpose: a crash costs the move
 * plus the turns sat out, and the car starts again at rest (where the move
 * began, or at a chasm's run-up line). Forward search with the game's own
 * move rules; returns the fewest moves, for each crash rule that has a skip.
 */
function crashBrake(t, sol) {
  const VM = 12, VD = 25, NV = VD * VD;
  const g = new Game(t, sol, { players: [{ name: 'a', type: 'human' }] });
  const p = g.players[0];
  const rules = Object.entries(CRASH_RULES).filter(([, r]) => r.skip != null);
  const best = Object.fromEntries(rules.map(([k]) => [k, Infinity]));
  const F = new Int32Array(t.px.length * NV).fill(1 << 30);
  const key = (x, y, vx, vy) => E.pointIndex(t, x, y) * NV + (vy + VM) * VD + (vx + VM);
  const st = t.startGrid[0], s0 = key(st.x, st.y, 0, 0);
  F[s0] = 0;
  const buckets = [[s0]];
  for (let d = 0; d < buckets.length && d <= sol.par; d++) {
    for (const s of buckets[d] || []) {
      if (F[s] !== d) continue;
      const pi = (s / NV) | 0, rem = s - pi * NV;
      const x = t.px[pi], y = t.py[pi], vy = ((rem / VD) | 0) - VM, vx = (rem % VD) - VM;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      for (const o of g.options(p)) {
        if (o.locked) continue;
        if (o.crash) {
          const at = g._runUp({ x, y }, { x, y }, o.impact) || { x, y };
          const rest = sol.final(at.x, at.y, 0, 0);
          for (const [k, r] of rules) best[k] = Math.min(best[k], d + 1 + r.skip + rest);
          continue;
        }
        if (E.crossLine(t.cps[0], x, y, o.x, o.y) || Math.abs(o.nvx) > VM || Math.abs(o.nvy) > VM) continue;
        const nd = d + 1 + (o.surface === E.SURF.gravel ? E.GRAVEL_SKIP : 0), s2 = key(o.x, o.y, o.nvx, o.nvy);
        if (nd < F[s2]) { F[s2] = nd; (buckets[nd] ||= []).push(s2); }
      }
    }
  }
  return best;
}

function svg(t, sol) {
  const S = 10;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${t.W * S}" height="${t.H * S}" viewBox="0 0 ${t.W * S} ${t.H * S}">`];
  out.push(`<rect width="100%" height="100%" fill="#dfe8d3"/>`);
  for (let i = 0; i < t.n; i++) {
    const j = (i + 1) % t.n;
    out.push(`<line x1="${t.cx[i] * S}" y1="${t.cy[i] * S}" x2="${t.cx[j] * S}" y2="${t.cy[j] * S}" stroke="#fff" stroke-width="${t.cr[i] * 2 * S}" stroke-linecap="round"/>`);
  }
  const FC = { oil: '#222', ice: '#9cd3f0', gravel: '#d8b26a', boost: '#3ccf6e', pillar: '#777', ramp: '#f2a33a', chasm: '#2a6fdb' };
  for (const f of t.features) {
    const c = FC[f.type] || '#f0f';
    if (f.len == null) out.push(`<circle cx="${f.cx * S}" cy="${f.cy * S}" r="${f.r * S}" fill="${c}" fill-opacity="0.55"/>`);
    else {
      const ang = Math.atan2(f.hy, f.hx) * 180 / Math.PI;
      out.push(`<rect x="${-f.len / 2 * S}" y="${-f.w / 2 * S}" width="${f.len * S}" height="${f.w * S}" fill="${c}" fill-opacity="0.55" transform="translate(${f.cx * S} ${f.cy * S}) rotate(${ang})"/>`);
    }
  }
  const SC = ['#88a', '#000', '#b8860b', '#39f', '#0a0', '#f80'];
  for (let i = 0; i < t.px.length; i++) out.push(`<circle cx="${t.px[i] * S}" cy="${t.py[i] * S}" r="${t.surf[i] ? 2 : 1}" fill="${SC[t.surf[i]]}"/>`);
  t.cps.forEach((c, k) => {
    out.push(`<line x1="${(c.cx - c.nx * c.h) * S}" y1="${(c.cy - c.ny * c.h) * S}" x2="${(c.cx + c.nx * c.h) * S}" y2="${(c.cy + c.ny * c.h) * S}" stroke="${k ? '#c80' : '#000'}" stroke-width="2"/>`);
  });
  for (const g of t.startGrid) out.push(`<circle cx="${g.x * S}" cy="${g.y * S}" r="4" fill="#e33"/>`);
  out.push(`<text x="10" y="20" font-size="16" font-family="sans-serif">${t.name} — par ${sol.par}</text>`);
  out.push('</svg>');
  return out.join('\n');
}

for (const def of TRACKS) {
  const t0 = Date.now();
  const t = E.buildTrack(def);
  const t1 = Date.now();
  const sol = E.solve(t);
  const t2 = Date.now();
  let plainPar = null;
  if (t.hasFeatures) {
    const plain = E.buildTrack(def, { features: false });
    plainPar = E.solve(plain).par;
  }
  const g = minGap(t);
  const problems = [];
  if (t.closureError > 6) problems.push(`path does not close (off by ${t.closureError.toFixed(2)})`);
  if (t.turnError > 0.5) problems.push(`heading does not close (off by ${t.turnError.toFixed(1)}°)`);
  if (t.widthError > 0.01) problems.push(`width does not return to ${def.width}`);
  const slotDist = new Set(t.startGrid.map((p) => sol.final(p.x, p.y, 0, 0)));
  if (slotDist.size > 1) problems.push(`start slots are unfair: ${[...slotDist].join('/')} moves`);
  if (g.gap < 1) problems.push(`track sections too close (gap ${g.gap.toFixed(2)} near ${g.where.map((v) => v.toFixed(1)).join(',')})`);
  if (t.startGrid.length < 4) problems.push(`only ${t.startGrid.length} start positions`);
  if (sol.par === E.INF) problems.push('no way round the track');
  if (plainPar === E.INF) problems.push('no way round the track without features');
  for (const g of t.startGrid) if (t.surf[E.pointIndex(t, g.x, g.y)]) problems.push('a start position is on a track feature');
  const crash = sol.par < E.INF ? crashBrake(t, sol) : {};
  for (const [rule, moves] of Object.entries(crash)) {
    if (moves < sol.par) problems.push(`crashing on purpose beats par under the ${rule} rule (${moves} < ${sol.par})`);
  }
  if (problems.length) failed = true;
  console.log(
    `${problems.length ? 'FAIL' : 'ok  '} ${def.id.padEnd(11)} ${DIFFICULTY[def.difficulty].padEnd(7)} ` +
    `${t.W}x${t.H} len ${t.length.toFixed(0).padStart(3)} pts ${String(t.px.length).padStart(5)} ` +
    `par ${String(sol.par).padStart(3)}${plainPar != null ? ' (plain ' + plainPar + ')' : ''} gap ${g.gap === Infinity ? '-' : g.gap.toFixed(1)} ` +
    `closure ${t.closureError.toFixed(2)} crash-brake ${Math.min(...Object.values(crash)) - sol.par >= 0 ? '+' : ''}${Math.min(...Object.values(crash)) - sol.par} build ${t1 - t0}ms solve ${t2 - t1}ms`
  );
  for (const p of problems) console.log('     - ' + p);
  if (svgDir) {
    fs.mkdirSync(svgDir, { recursive: true });
    fs.writeFileSync(path.join(svgDir, def.id + '.svg'), svg(t, sol));
  }
}
process.exit(failed ? 1 : 0);
