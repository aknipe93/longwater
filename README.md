# Longwater

Row a single scull down a 3D river, driven live by a Concept2 PM5 over Bluetooth.

![Rowing past trees in Willow Reach, with split, rate and power along the bottom](docs/willow-reach.jpg)

## Play

```bash
npm start
```

1. Wake the PM5. From its main menu choose **Connect** (older firmware: **More Options**, then **Turn Wireless On**).
2. Click **Connect PM5** and pick your monitor. Close ErgData or any other app that is already connected to it.
3. Choose a distance or time, a course, where to start and who to row alongside, then **Start rowing**. The clock starts on your first stroke.

You do not need to set a workout on the monitor; *Just Row* is fine. **Use demo rower** tries the game without the machine.

| Key | Action |
| --- | --- |
| C | Next camera: chase, side, facing the rower's way, drone, bow, towards the left bank (best for Boathouse Row) |
| M | Sound on or off |
| F | Full screen |
| ↑ ↓ | Demo rower effort |
| Esc | End the row |

Finished distance and timed rows set your best, which you can then race. History stays on this computer.

## Courses

- **Longwater:** an endless invented river through five regions.
- **Schuylkill River, Philadelphia:** about 7 km from Falls Bridge, under the Strawberry Mansion, Columbia and Girard Avenue bridges, past Boathouse Row at dusk, then the Water Works and the Art Museum. At the end you turn and row back. **Boathouse Row** starts you about 200 m above it.

![Rowing past the lit gables of Boathouse Row, with the Art Museum and Center City ahead](docs/boathouse-row.jpg)

The river's shape, the bridges' positions and each boathouse's place and footprint come from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the ODbL. Building designs, colours and heights are approximations, and Fairmount Dam is left out so you can row on past it.

## Log your meters

**Export row** on the summary screen, or **Export all rows** in the menu, saves a CSV with the date, distance, time, pace, stroke rate, heart rate and drag factor.

The Concept2 Logbook has no file upload, so type those details into its [Log page](https://log.concept2.com). To avoid typing, log the row from the PM5 itself with ErgData or a USB stick and Concept2 Utility. Use one method per row, or the meters may count twice.

### Automatic upload (off by default)

Longwater can also send rows to the Logbook as you finish them. This is behind a feature flag, `LONGWATER_LOGBOOK`, until Concept2 approves it. Concept2 requires apps that upload to start on their **test server**, which is separate from your real Logbook and is sometimes wiped.

1. Create an account on [log-dev.concept2.com](https://log-dev.concept2.com) and register an app at [log-dev.concept2.com/developers/keys](https://log-dev.concept2.com/developers/keys). Use `http://localhost:47823/callback` as its redirect address.
2. Start the game with `LONGWATER_LOGBOOK=test npm start`. In the menu, under **Concept2 Logbook**, choose **Set up** and enter the client ID, client secret and your weight class. Your browser opens so you can sign in.
3. Row. When it works, email ranking@concept2.com and ask for approval to use the live Logbook.
4. Once approved, register the app at [log.concept2.com/developers/keys](https://log.concept2.com/developers/keys), start the game with the command below, and set up again with the live ID and secret.

```bash
LONGWATER_LOGBOOK=live npm start
```

- Rows of 100 m or more are sent, including ones you end early. Demo rows never are.
- If sending fails, the row is saved and tried again the next time you finish a row, start the game or press **Send now**.
- Do not also sync the same row from ErgData or a USB stick. Concept2 only spots a duplicate when date, time and distance all match.
- The client secret and sign-in are encrypted with your system keyring, outside this folder. Never commit them.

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
| `app/js/export.js` | CSV export |
| `logbook.cjs` | Concept2 Logbook sign-in, saved rows and upload (behind the flag) |
| `app/js/course.js` | The list of courses and the one in use |
| `app/js/longwater.js` | The invented river; edit `REGIONS` to restyle or add one |
| `app/js/schuylkill.js`, `schuylkill-data.js` | The Schuylkill: landmarks, light and map data |
| `app/js/landmarks.js` | Bridges, boathouses, museum and skyline |
| `app/js/world.js`, `boat.js`, `markers.js` | 3D scenery, boat and rower, buoys and boards |

Tests: `npm test`. App checks: `npm run smoke -- race` (also `regions`, `bluetooth`, `logbook`, `export`, `schuylkill`); screenshots go to `screenshots/`. Retake the pictures above with `npm run smoke -- readme`.
