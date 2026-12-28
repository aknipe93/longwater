// Drives the real app and saves screenshots. Parts are independent and can run side by side:
//   npm run smoke -- regions | race | bluetooth
// `readme` retakes the pictures in docs/ that the README shows.
process.env.LONGWATER_SMOKE = '1';
const { app } = require('electron');
const { mkdirSync, mkdtempSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
app.setPath('userData', mkdtempSync(path.join(os.tmpdir(), 'longwater-smoke-'))); // never touch real history
const { createWindow } = require('../main.cjs');

const part = process.argv.find((a) => ['regions', 'race', 'bluetooth', 'readme'].includes(a));
const out = path.join(__dirname, '..', 'screenshots'); mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let errors = 0;

app.whenReady().then(async () => {
  const win = createWindow({ show: false, width: 1440, height: 860, webPreferences: { offscreen: true, backgroundThrottling: false } });
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') { errors += e.level === 'error'; console.log(`[${e.level}] ${e.message}`); } });
  const run = (code) => win.webContents.executeJavaScript(code, true);
  const shot = async (name) => writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  const click = (id) => run(`document.getElementById('${id}').click()`);
  const pick = (name, i) => run(`document.querySelectorAll('[name=${name}]')[${i}].click()`);
  const speedUp = (seconds) => run(`for (let i = 0; i < ${seconds * 10}; i++) longwater.source.step(0.1)`);
  const text = (id) => run(`document.getElementById('${id}').textContent`);
  const until = async (code, seconds) => { for (let i = 0; i < seconds * 5; i++) { if (await run(code)) return true; await wait(200); } return false; };
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  if (!(await until('!!window.longwater', 15))) throw new Error('The app did not start');
  await wait(1500);
  let ok = true;

  if (part === 'regions') {
    await click('demo');
    for (let region = 0; region < 5; region++) {
      await pick('region', region); await pick('goal', 2); await click('start'); await run(`longwater.setCamera(${region})`);
      await wait(600); await speedUp(12); await wait(3500); await shot(`region-${region}`);
      await run(`document.getElementById('finish').click(); document.getElementById('to-menu').click()`);
    }
  } else if (part === 'race') {
    await shot('menu'); await click('demo'); await pick('goal', 1); await click('start');
    await wait(6000); await shot('race-start');
    console.log('fps', await run('longwater.stats.fps.toFixed(0)'), JSON.stringify(await run('longwater.quality')));
    await speedUp(108); await wait(4500); await shot('race-finish');
    ok = await until(`document.body.dataset.screen === 'summary'`, 25);
    await wait(500); await shot('summary');
    const s = await run('({ finished: longwater.session.finished, distance: longwater.session.distance, elapsed: longwater.session.elapsed })');
    console.log(JSON.stringify(s)); ok &&= s.finished && s.distance === 500;
    // Demo rows must not be stored.
    ok &&= await run(`localStorage.getItem('longwater.rows') === null`);
  } else if (part === 'readme') {
    const docs = path.join(__dirname, '..', 'docs'); mkdirSync(docs, { recursive: true });
    const photo = async (name) => writeFileSync(path.join(docs, `${name}.jpg`), (await win.webContents.capturePage()).toJPEG(85));
    await click('demo'); await wait(500); await photo('menu');
    await run(`document.getElementById('region-toast').style.display = 'none'`);
    for (const [region, name, camera] of [[0, 'willow-reach', 0], [1, 'pinefall-fjord', 0], [2, 'ember-valley', 0], [3, 'redwall-canyon', 0], [4, 'northlight', 0], [2, 'side-view', 1]]) {
      await pick('region', region); await pick('goal', 3); await click('start'); await run(`longwater.setCamera(${camera})`);
      await wait(600); await speedUp(30); await wait(4500); await photo(name);
      await run(`document.getElementById('finish').click(); document.getElementById('to-menu').click()`);
    }
  } else if (part === 'bluetooth') {
    console.log('adapter available:', await run('navigator.bluetooth.getAvailability()'));
    await click('connect'); await wait(6000);
    console.log('button:', await text('rower-status'), '| PM5s found:', await run(`document.querySelectorAll('#devices li').length`));
    await shot('searching'); ok = (await text('rower-status')).startsWith('Searching');
    await click('cancel-search'); await wait(500);
    console.log('after stop:', await text('rower-status')); ok &&= (await text('rower-status')) === 'Not connected';
    // Prove the radio path works by counting any nearby Bluetooth LE devices.
    await run(`window.seen = 0; desktop.onBluetoothDevices((d) => { seen = Math.max(seen, d.length); }); navigator.bluetooth.requestDevice({ acceptAllDevices: true }).catch(() => {}); 0`);
    await wait(8000); console.log('any nearby devices:', await run('seen')); await run(`desktop.chooseBluetoothDevice('')`);
  } else { console.log('Choose a part: regions, race, bluetooth or readme'); ok = false; }
  console.log(part, ok && !errors ? 'PASS' : 'FAIL', 'errors', errors);
  app.exit(ok && !errors ? 0 : 1);
}).catch((error) => { console.error(error); app.exit(1); });
