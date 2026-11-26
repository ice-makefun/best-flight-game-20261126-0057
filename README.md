# Skylark Courier

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/ice-makefun/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/ice-makefun/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Entered on [make.fun](https://make.fun/bounty/best-flight-game-20261126-0057) — a bush-plane courier game for the "Make the best flight game" bounty.

A bush-plane courier game in a desktop browser. Fly the Skylark over a
patchwork valley — thread gold rings, drop parcels over Alderford and the
farms, and bring her home to the Meadowfield runway before the tank runs
dry. Three sorties, one runway, and a fuel gauge that always has an opinion.

## Play

Serve the game and open it in a desktop browser:

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network requests, no libraries: plain Canvas 2D and ES
modules, with sound synthesised in WebAudio.

## Controls

| Key | Does |
| --- | --- |
| Arrow Up / Down | Pitch nose up / down |
| Arrow Left / Right | Bank left / right (bank turns the plane) |
| W / S (or Shift / Ctrl) | Throttle up / down |
| Space | Flaps in the air (more lift, more drag) · brake on the ground |
| P | Pause |
| M | Mute |
| R | Fly the mission again |
| 1 / 2 / 3 | Pick a mission on the title screen |

You can also click a mission card on the title screen.

## Missions

1. **Ring Run** — thread five rings over the valley, then land at
   Meadowfield. A gentle introduction.
2. **Parcel Hop** — one warm-up ring, a parcel dropped low over Alderford,
   then home. Gusty wind.
3. **Dusk Delivery** — two farm drops at sunset on a tight tank. Watch the
   fuel gauge.

## Scoring

Rings are worth 250 points, parcel drops 400. Landing pays up to 500
points for a gentle touchdown on the centreline, plus a bonus for fuel left
in the tank and for beating the par time. A hard landing damages the
Skylark; a crash ends the sortie. Best scores are kept in localStorage,
one per mission.

## Flying tips

- Speed is lift: below about 26 m/s the wing sinks. Keep the throttle up
  until final approach.
- Bank to turn — the rudder is your bank angle. Gentle banks, early.
- On final, drop the flaps (Space), hold about 35 m/s, and aim for the
  threshold bars. Flare just before the wheels touch.
- The gold arrow at the top of the screen points at your next objective.

## Layout

- `game/index.html` — the page; the canvas and the module entry point.
- `game/src/config.js` — constants, the seeded random source, missions.
- `game/src/input.js` — keyboard and mouse.
- `game/src/audio.js` — synthesised engine, wind and cue sounds.
- `game/src/world.js` — the valley and the projection to the screen.
- `game/src/flight.js` — the flight model.
- `game/src/missions.js` — objectives, progress and scoring.
- `game/src/render.js` — sky, terrain, aircraft, instruments and screens.
- `game/src/shots.js` — deterministic `?shot=` states for screenshots.
- `game/src/main.js` — the loop and the screens.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json`.
- `serve.ts` — a small static server for playing locally.

## Screenshots

The four screenshots in `screenshots/` are real renders of the game's own
code, taken in a headless browser from deterministic `?shot=` URLs (see
`shots.json`): in flight, the title screen, on final approach, and a
mission complete.

## License

MIT — see `LICENSE`.
