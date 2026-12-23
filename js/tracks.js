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
      name: 'Sunday Oval',
      difficulty: 1,
      blurb: 'Two long straights and two wide bends. Learn to brake before the turn.',
      width: 9,
      path: [['S', 36], ['R', 180, 12], ['S', 36], ['R', 180, 12]],
    },
    {
      id: 'kidney',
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
  ];

  const DIFFICULTY = { 1: 'Easy', 2: 'Medium', 3: 'Hard', 4: 'Expert' };

  const API = { TRACKS, DIFFICULTY };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RTTracks = API;
})(typeof window !== 'undefined' ? window : globalThis);
