# Longwater

Row a single scull down a 3D river, driven live by a Concept2 PM5 over Bluetooth.

![Rowing past trees in Willow Reach, with split, rate and power along the bottom](docs/willow-reach.jpg)

## Play

```bash
npm start
```

1. Wake the PM5. From its main menu choose **Connect** (older firmware: **More Options**, then **Turn Wireless On**).
2. Click **Connect PM5** and pick your monitor. Close ErgData or any other app that is already connected to it.
3. Choose a distance or time, a starting region and who to row alongside, then **Start rowing**. The clock starts on your first stroke.

You do not need to set a workout on the monitor; *Just Row* is fine. **Use demo rower** tries the game without the machine.

| Key | Action |
| --- | --- |
| C | Next camera: chase, side, facing the rower's way, drone, bow |
| M | Sound on or off |
| F | Full screen |
| ↑ ↓ | Demo rower effort |
| Esc | End the row |

Finished distance and timed rows set your best, which you can then race. History stays on this computer.

## Screenshots

Taken with the demo rower.

| | |
| --- | --- |
| ![Pinefall Fjord](docs/pinefall-fjord.jpg) Pinefall Fjord | ![Ember Valley](docs/ember-valley.jpg) Ember Valley |
| ![Redwall Canyon](docs/redwall-canyon.jpg) Redwall Canyon | ![Northlight](docs/northlight.jpg) Northlight |
| ![Side camera](docs/side-view.jpg) Side camera | ![Menu](docs/menu.jpg) Menu |

## Notes

- PM5 only. PM3 and PM4 monitors have no Bluetooth.
- Needs Node 20 or later and `npm install` on a new machine.
- `npm start` passes `--no-sandbox` because Ubuntu 24.04 blocks Electron's sandbox by default. The app only loads its own local files.

## Code

| File | Role |
| --- | --- |
| `app/js/pm5.js` | Bluetooth connection and packet decoding |
| `app/js/simulator.js` | Demo rower; emits the same packets as a PM5 |
| `app/js/session.js` | Timing, finish, rivals, motion smoothing |
| `app/js/course.js` | River shape and the five regions; edit `REGIONS` to restyle or add one |
| `app/js/world.js`, `boat.js`, `markers.js` | 3D scenery, boat and rower, buoys and boards |

Tests: `npm test`. App checks: `npm run smoke -- race` (also `regions`, `bluetooth`); screenshots go to `screenshots/`. Retake the pictures above with `npm run smoke -- readme`.
