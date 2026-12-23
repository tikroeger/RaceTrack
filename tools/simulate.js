#!/usr/bin/env node
/*
 * Races computer drivers against each other on every track, to check that
 * races always end and that the difficulty levels behave sensibly.
 *
 * Usage: node tools/simulate.js [races per track] [laps] [extras]
 *   extras: comma-separated, e.g. slipstream,bumping,damage,items,hazards,plain
 */
'use strict';
const E = require('../js/engine.js');
const { Game } = require('../js/game.js');
const { TRACKS } = require('../js/tracks.js');

const races = Number(process.argv[2] || 5);
const laps = Number(process.argv[3] || 1);
const extras = new Set((process.argv[4] || '').split(',').filter(Boolean));
const levels = ['hard', 'medium', 'easy', 'easy'];
const stats = { pickups: 0, mines: 0, shields: 0, hazardCrash: {}, hazardHit: {} };

for (const def of TRACKS) {
  const track = E.buildTrack(def, { features: !extras.has('plain') });
  const solver = E.solve(track);
  const sum = {}, crashes = {}, wins = {};
  for (const l of levels) { sum[l] = 0; crashes[l] = 0; wins[l] = 0; }
  for (let r = 0; r < races; r++) {
    const g = new Game(track, solver, {
      laps, crashRule: extras.has('damage') ? 'damage' : 'soft',
      slipstream: extras.has('slipstream'), bumping: extras.has('bumping'), items: extras.has('items'), hazards: extras.has('hazards'),
      players: levels.map((type, i) => ({ name: type + i, color: '#000', type })),
    });
    let steps = 0;
    while (!g.over) {
      if (++steps > 5000) throw new Error(def.id + ': race did not finish');
      g.aiUseItem();
      const o = g.chooseAI();
      const ev = g.move(o.ax, o.ay);
      if (ev.pickup) stats.pickups++;
      if (ev.mine) stats.mines++;
      if (ev.shielded) stats.shields++;
      if (ev.hazard) stats.hazardCrash[ev.hazard + ':' + ev.player.type] = (stats.hazardCrash[ev.hazard + ':' + ev.player.type] || 0) + 1;
      g.advance();
      for (const e of g.takeEvents()) stats.hazardHit[e.hazard + ':' + e.player.type] = (stats.hazardHit[e.hazard + ':' + e.player.type] || 0) + 1;
    }
    const st = g.standings();
    wins[st[0].type]++;
    for (const p of g.players) { sum[p.type] += p.finished ? p.finishTime : 2 * laps * solver.par; crashes[p.type] += p.crashes; }
  }
  const avg = (l) => (sum[l] / races / (l === 'easy' ? 2 : 1)).toFixed(1);
  const cr = (l) => (crashes[l] / races / (l === 'easy' ? 2 : 1)).toFixed(1);
  console.log(
    `${def.id.padEnd(11)} par ${String(solver.par).padStart(3)}/lap | ` +
    levels.filter((l, i) => levels.indexOf(l) === i)
      .map((l) => `${l} ${avg(l)} (${cr(l)} crashes, ${wins[l]} wins)`).join(' | ')
  );
}
if (extras.has('items')) console.log('items:', JSON.stringify(stats));
if (extras.has('hazards')) console.log('hazards:', JSON.stringify({ crash: stats.hazardCrash, hit: stats.hazardHit }));
