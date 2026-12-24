/*
 * Track definitions.
 *
 * Each track is drawn like a turtle, starting on the start/finish line
 * heading right (east):
 *   ['S', length, endWidth?]            straight
 *   ['R', degrees, radius, endWidth?]   right-hand bend (clockwise on screen)
 *   ['L', degrees, radius, endWidth?]   left-hand bend
 * Widths are full track widths in grid units and blend smoothly to the
 * optional end width. The path should end where it started; small gaps are
 * spread out automatically. Run `node tools/check-tracks.js` after editing.
 *
 * Track features (optional in the race rules) are placed at the current
 * turtle position:
 *   ['F', type, { fwd, lat, r }]        a disc (fwd/lat offsets: ahead / to the right)
 *   ['F', type, { fwd, lat, len, w }]   a band across the road (w defaults to full width)
 * Types: oil, ice, gravel, boost (pushes along the road, or opts.dir = [dx, dy]),
 *        pillar (solid), ramp + chasm (a gap that can only be jumped from the ramp).
 *
 * Moving hazards (also optional) are placed the same way, with 'H':
 *   ['H', 'train', { len, period, closed, offset }]   a level crossing, closed for
 *        `closed` rounds out of every `period`; crossings with the same timetable on
 *        one line share a train
 *   ['H', 'boulder', { len, speed, gap, offset }]     rolls back down the next `len`
 *        squares of road at `speed` a round, then waits `gap` rounds
 *   ['H', 'sheep', { r, n, fwd, lat }]                n sheep wandering a field of radius r
 */
(function (root) {
  'use strict';

  function repeat(n, cmds) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(...cmds);
    return out;
  }

  const TRACKS = [
    {
      id: 'oval',
      theme: 'park',
      name: 'Sunday Oval',
      difficulty: 1,
      blurb: 'Two long straights and two wide bends. Learn to brake before the turn.',
      width: 9,
      path: [['S', 36], ['R', 180, 12], ['S', 36], ['R', 180, 12]],
    },
    {
      id: 'kidney',
      theme: 'park',
      name: 'Kidney Bean',
      difficulty: 1,
      blurb: 'A roomy loop with a cheeky inward kink on the back straight.',
      width: 8,
      path: [
        ['S', 30], ['R', 90, 9], ['S', 8], ['R', 90, 9],
        ['S', 6], ['R', 40, 7], ['L', 80, 7], ['R', 40, 7], ['S', 6],
        ['R', 90, 9], ['S', 8], ['R', 90, 9],
      ],
    },
    {
      id: 'riverside',
      theme: 'park', water: 'river',
      name: 'Riverside GP',
      difficulty: 2,
      blurb: 'A proper circuit: tight hairpin, a quick chicane and a long back straight.',
      width: 6,
      path: [
        ['S', 28], ['R', 90, 6], ['S', 6], ['R', 90, 5], ['S', 6],
        ['L', 180, 4], ['S', 8], ['R', 90, 6], ['S', 4], ['R', 90, 6],
        ['S', 19], ['R', 30, 5], ['L', 60, 5], ['R', 30, 5], ['S', 2],
        ['R', 90, 8], ['S', 25], ['R', 90, 8],
      ],
    },
    {
      id: 'serpentine',
      theme: 'forest',
      name: 'Serpentine',
      difficulty: 2,
      blurb: 'Snake through three switchbacks, then let it fly on the sweeping return.',
      width: 5.5,
      path: [
        ['S', 12], ['R', 90, 4], ['S', 8], ['L', 180, 4.5], ['S', 8], ['R', 180, 4.5], ['S', 8],
        ['L', 90, 4], ['S', 6], ['R', 90, 6], ['S', 8], ['R', 90, 6],
        ['S', 12], ['L', 30, 10], ['R', 60, 10], ['L', 30, 10], ['S', 12],
        ['R', 90, 8], ['S', 20], ['R', 90, 8],
      ],
    },
    {
      id: 'needle',
      theme: 'park',
      name: "Needle's Eye",
      difficulty: 3,
      blurb: 'Fast and wide until it is not: two squeezes barely three squares across.',
      width: 5,
      path: [
        ['S', 30], ['R', 60, 10], ['S', 8, 3], ['R', 120, 6, 3], ['S', 6, 5],
        ['L', 90, 5], ['S', 4], ['R', 90, 5], ['S', 6], ['S', 8, 3.2], ['S', 6, 5],
        ['R', 90, 6], ['S', 24], ['R', 90, 5],
      ],
    },
    {
      id: 'alpine',
      theme: 'snow',
      name: 'Alpine Pass',
      difficulty: 3,
      blurb: 'Three stacked hairpins down the mountain, then a long climb back up.',
      width: 4.5,
      path: [
        ['S', 18], ['R', 90, 5], ['S', 3], ['R', 90, 3], ['S', 10],
        ['L', 180, 3.5], ['S', 10], ['R', 180, 3.5], ['S', 10],
        ['L', 90, 3], ['S', 4], ['L', 90, 4], ['S', 16], ['L', 90, 4],
        ['S', 36], ['L', 90, 4], ['S', 27], ['L', 180, 4],
      ],
    },
    {
      id: 'teeth',
      theme: 'canyon',
      name: "Devil's Teeth",
      difficulty: 4,
      blurb: 'A narrow meander of square bends. Patience wins; speed puts you in the wall.',
      width: 3.5,
      path: [
        ['S', 6],
        ...repeat(3, [
          ['R', 90, 2.5], ['S', 4], ['L', 90, 2.5], ['S', 2],
          ['L', 90, 2.5], ['S', 4], ['R', 90, 2.5], ['S', 2],
        ]),
        ['S', 4], ['R', 90, 4], ['S', 20], ['R', 90, 4],
        ['S', 10], ['R', 90, 3], ['S', 4], ['L', 180, 3], ['S', 4], ['R', 90, 3],
        ['S', 8], ['R', 90, 3], ['S', 4], ['L', 180, 3], ['S', 4], ['R', 90, 3],
        ['S', 10], ['R', 90, 4], ['S', 20], ['R', 90, 4],
      ],
    },

    // ---------------------------------------------------- tracks with features
    {
      id: 'harbour',
      theme: 'harbour',
      name: 'Harbour Slick',
      difficulty: 2,
      blurb: 'Boost pads along the quay, and oil spilt right where you want to brake.',
      width: 6,
      path: [
        ['S', 6], ['F', 'boost', { len: 2, fwd: 2 }], ['S', 24],
        ['F', 'oil', { r: 1.8, lat: -1.4, fwd: -1 }],
        ['R', 90, 6], ['S', 8], ['R', 90, 6], ['S', 4],
        ['F', 'oil', { r: 1.6, lat: 1.2, fwd: 3 }],
        ['L', 90, 5], ['S', 6], ['R', 90, 5],
        ['S', 6], ['F', 'boost', { len: 2, w: 3, lat: -1.4 }], ['S', 10],
        ['R', 90, 6], ['S', 8], ['F', 'boost', { len: 2 }], ['S', 14], ['R', 90, 6],
      ],
    },
    {
      id: 'frozen',
      theme: 'snow',
      name: 'Frozen Lake',
      difficulty: 3,
      blurb: 'The big bend is sheet ice: no diagonal steering. Gravel traps catch the brave.',
      width: 5.5,
      path: [
        ['S', 20], ['F', 'ice', { r: 11, lat: 8 }], ['R', 180, 8], ['S', 8],
        ['F', 'gravel', { r: 2.3, fwd: 6, lat: -4.5 }],
        ['L', 180, 4.5], ['S', 16],
        ['F', 'gravel', { r: 2.4, fwd: 7, lat: -1 }],
        ['R', 90, 5], ['S', 4], ['R', 90, 5],
        ['S', 18], ['F', 'ice', { len: 9, fwd: 4.5 }], ['S', 10],
        ['R', 90, 7], ['S', 25], ['R', 90, 7],
      ],
    },
    {
      id: 'bridge',
      theme: 'forest',
      name: 'Bridge Out',
      difficulty: 3,
      blurb: 'The bridge is down: hit the ramp fast enough to fly the gap, then slalom the tyre stacks.',
      width: 5,
      path: [
        ['S', 30], ['R', 90, 6],
        ['S', 8], ['F', 'ramp', { len: 6, fwd: 3 }], ['F', 'chasm', { len: 3, fwd: 7.5 }], ['S', 14],
        ['R', 90, 6],
        ['S', 4], ['F', 'pillar', { r: 1, lat: 1.3 }],
        ['S', 6], ['F', 'pillar', { r: 1, lat: -1.3 }],
        ['S', 6], ['F', 'pillar', { r: 1, lat: 1.3 }],
        ['S', 14], ['R', 90, 6], ['S', 22], ['R', 90, 6],
      ],
    },
    {
      id: 'pinball',
      theme: 'fun',
      name: 'Pinball Park',
      difficulty: 2,
      blurb: 'A wide arena full of bumpers. Pick a lane, grab a boost, mind the posts.',
      width: 11,
      path: [
        ['S', 5], ['F', 'boost', { len: 2, w: 4, lat: -3 }], ['S', 5],
        ['F', 'pillar', { r: 1.6 }], ['S', 10],
        ['R', 90, 8], ['S', 5],
        ['F', 'pillar', { r: 1.2, lat: 2.6 }], ['F', 'pillar', { r: 1.2, lat: -2.6 }], ['S', 5],
        ['R', 90, 8], ['S', 5], ['F', 'boost', { len: 2, w: 4, lat: 3 }], ['S', 5],
        ['F', 'pillar', { r: 2 }], ['S', 10],
        ['R', 90, 8], ['S', 5], ['F', 'oil', { r: 1.8, lat: -2.5 }], ['S', 5], ['R', 90, 8],
      ],
    },

    // ------------------------------------------- tracks with moving hazards
    {
      id: 'meadow',
      theme: 'meadow',
      name: 'Sheep Meadow',
      difficulty: 1,
      blurb: 'A gentle country loop, if the sheep would only stay off the road.',
      width: 8,
      path: [
        ['S', 24], ['R', 90, 8], ['H', 'sheep', { r: 4.5, n: 3, lat: 1 }], ['R', 90, 8],
        ['S', 8], ['H', 'sheep', { r: 5, n: 5 }], ['S', 16], ['R', 180, 8],
      ],
    },
    {
      id: 'crossing',
      theme: 'farm',
      name: 'Level Crossing',
      difficulty: 2,
      blurb: 'The railway cuts the track twice. Watch the lights: the train waits for nobody.',
      width: 6,
      path: [
        ['S', 14], ['H', 'train', { len: 3, period: 10, closed: 3, offset: 5 }], ['S', 16],
        ['R', 90, 6], ['S', 10], ['R', 90, 6],
        ['S', 16], ['H', 'train', { len: 3, period: 10, closed: 3, offset: 5 }], ['S', 14],
        ['R', 90, 6], ['S', 10], ['R', 90, 6],
      ],
    },
    {
      id: 'rockfall',
      theme: 'mountain',
      name: 'Rockfall Pass',
      difficulty: 3,
      blurb: 'A narrow mountain road where boulders roll down at you. Read their line and dodge.',
      width: 5.5,
      path: [
        ['S', 6], ['H', 'boulder', { len: 26, speed: 3, gap: 4 }], ['S', 28],
        ['R', 90, 6], ['S', 6], ['R', 90, 6],
        ['S', 6], ['H', 'boulder', { len: 16, speed: 2, gap: 5, offset: 4 }], ['S', 16], ['S', 12],
        ['R', 90, 6], ['S', 6], ['R', 90, 6],
      ],
    },
  ];

  const DIFFICULTY = { 1: 'Easy', 2: 'Medium', 3: 'Hard', 4: 'Expert' };

  const API = { TRACKS, DIFFICULTY };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RTTracks = API;
})(typeof window !== 'undefined' ? window : globalThis);
