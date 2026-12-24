# RaceTrack

The classic pencil-and-paper racing game, in the browser. Steer a car round a
track drawn on squared paper, where all that matters is momentum.

- **1–4 players**: any mix of humans (hot-seat on one device) and computer drivers
- **English and German**: the page starts in the language the browser asks for, and the button in the header switches
- **Party mode on a big screen**: an option numbers the nine move choices like a number pad, so everyone can call out a move and one person taps it (the number keys work too). With the side panel folded away, the item button stays on the board
- **Computer drivers** at three levels. *Hard* drives the mathematically fastest line.
- **14 tracks** from Easy to Expert, 1–3 laps, with a par (perfect-lap move count) and a local best time for each
- **Scenery** for each track: parkland, forest, snow, desert, farmland, a harbour and rivers, with kerbs on the corners. It is only decoration and never on the road
- Optional **track features**: oil, ice, gravel traps, boost pads, tyre stacks and a broken bridge to jump
- Optional **car contact**: slipstream tows, bumping other cars, and a 3-lives crash rule
- Optional **item boxes**: nitro, oil drops, mines, jammers, shields and rockets, on every track
- Optional **moving hazards**: level-crossing trains, rolling boulders and wandering sheep
- Optional **driving aids**: mark moves that crash, or moves you can no longer recover from, plus a hint button
- Mouse, touch, on-screen pad or keyboard (`Q W E / A S D / Z X C` or the number pad, `H` for a hint)
- On phones the board keeps squares big enough to tap, and pans to follow the car whose turn it is
- Fold the side panel away (button on the board, or `P`) for a bigger track

## Rules

1. Each turn your car repeats its last move. That point is the *ghost point*.
2. You may land on the ghost point or any of the 8 grid points around it.
3. The whole move must stay on the track. Leaving it is a crash: you're stopped and
   sent back to where the move began, and you miss 2 turns. The other race rules
   are 4 turns, or out of the race.
4. You can't end a move on another car.
5. Cross the chequered line after a full lap. Fewest moves wins. A time like 31.4 means
   the line was crossed 40% of the way into move 32.
6. Grid positions are drawn by lot, and who moves first rotates every round. (Moving
   first is worth a lot: you take the free line. Bot races showed the first mover
   winning more than twice as often as the last.) With two cars this means each
   car sometimes moves twice in a row, so there it is an option (on by default);
   switched off, the cars simply take turns and player 1 always moves first
   (57% wins for the first mover between equal bots, against 51% rotating).

## Track features (optional)

| Feature | Effect |
| --- | --- |
| Boost pad | Landing on it adds one square of speed in its direction |
| Oil | A car that lands on it while moving can't steer on its next move |
| Ice | No diagonal steering: change speed along one axis only |
| Gravel | Stops the car dead and costs 3 turns, so it is never a shortcut, but it beats the wall |
| Tyre stack | Solid obstacle |
| Ramp + water | A move that starts on the ramp may fly over the water. Fall short and you restart at the dashed run-up line, where there's room to build up speed |

The solver models all of them, so the computer drivers, hints and par stay exact.

## Car contact (optional)

- **Slipstream:** end a move one or two squares right behind another car, at speed 2+, for a free +1 speed tow.
- **Bumping:** you may land on another car. It's shoved one square onwards and gains that speed; you lose one.
  A car shoved off the track crashes.
- **3 lives** (crash rule): a crash costs a life and two turns; a bump costs both cars a life.

## Item boxes (optional)

Rows of **?** boxes sit across the track at each checkpoint and come back 3 rounds after
being taken. Drive through one with empty hands to get an item, and use it before your
move with `U`:

| Item | Effect |
| --- | --- |
| ⚡ Nitro | This move you can steer by up to 2 squares each way |
| 🛢️ Oil drop | Leaves an oil slick where you are (12 rounds) |
| 💣 Mine | Left where you are; any car that drives over it, or passes within a square of it, crashes (20 rounds) |
| 📡 Jammer | The nearest rival ahead (or behind) can't steer on their next move |
| 🛡️ Shield | Passive: your next crash costs no turns or lives |
| 🚀 Rocket | Fires along your direction of travel; pick a point within one square of its line to blow it up, and every car on that point or the 8 around it crashes |

Computer drivers use items too, and steer round mines and slicks.

## Moving hazards (optional)

Three tracks have things that move. They move between rounds, never during
one, so what you see while you plan is what you get.

| Hazard | Track | Effect |
| --- | --- | --- |
| 🚂 Train | Level Crossing | The crossing closes on a timetable; a badge counts the rounds, and red lights mean it closes next round. Driving into the train is a crash; a car left on the crossing gets hit |
| 🪨 Boulder | Rockfall Pass | Rolls back down the road a few squares a round, on a fixed schedule. A dashed ring shows where it will be next round. It flattens what it rolls over |
| 🐑 Sheep | Sheep Meadow | Wander one square a round at random. Driving into one is a crash |

The solver can't know where the hazards will be, so the computer drivers use
the timetables and look three moves ahead. With the hazards switched off these
are ordinary tracks, and their records are kept apart.

## Playing / hosting

It's a static site with no build step and no dependencies. Open `index.html`, or
serve the folder:

```sh
python3 -m http.server
```

To publish it with GitHub Pages: *Settings → Pages → Deploy from a branch →
`main` / root*.

## How it works

| File | What |
| --- | --- |
| `js/tracks.js` | Track definitions, drawn turtle-style (`['S', len]`, `['R', deg, radius]`, …) |
| `js/engine.js` | Builds track geometry, checks moves, and the solver |
| `js/game.js` | Rules, turns, crashes, laps and computer drivers (no DOM) |
| `js/render.js` | Canvas drawing |
| `js/scenery.js` | The ground, kerbs and doodled scenery around the road, themed per track |
| `js/ui.js` | Screens, input and the turn loop |
| `js/i18n.js` | Languages: the German text, keyed by the English, and picking the browser's language |

The solver runs a backwards breadth-first search over every
(position, velocity) state of a track. That gives the exact number of moves
to the finish from anywhere. It drives the AI, the hint, the "can't recover"
warnings and each track's par. It takes a few tens of milliseconds per track.

### Adding a track

Add an entry to `js/tracks.js`. Every track starts on the finish line heading
right. Features are placed inline in the path, e.g. `['F', 'oil', { r: 1.6, lat: 1 }]`,
and moving hazards the same way, e.g. `['H', 'train', { len: 3, period: 10, closed: 3 }]`
(see the comment at the top of the file). Then check it:

```sh
node tools/check-tracks.js --svg /tmp/tracks   # closes? no shortcuts? solvable? par?
node tools/simulate.js 20 2                    # computer drivers race each other
```
