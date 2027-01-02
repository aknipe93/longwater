// Drives the real app and saves screenshots. Parts are independent and can run side by side:
//   npm run smoke -- regions | race | bluetooth | logbook | export | schuylkill
// `readme` retakes the pictures in docs/ that the README shows.
process.env.LONGWATER_SMOKE = '1';
const { app } = require('electron');
const { existsSync, mkdirSync, readFileSync, mkdtempSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
app.setPath('userData', mkdtempSync(path.join(os.tmpdir(), 'longwater-smoke-'))); // never touch real history
const { connectExport, connectLogbook, createWindow, keyring } = require('../main.cjs');

const part = process.argv.find((a) => ['regions', 'race', 'bluetooth', 'readme', 'logbook', 'export', 'schuylkill'].includes(a));
const out = path.join(__dirname, '..', 'screenshots'); mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let errors = 0;

app.whenReady().then(async () => {
  // Checks use a stand-in Logbook on this computer, never Concept2, and never open a browser.
  const fake = await require('../test/fake-logbook.cjs').start();
  connectLogbook(part === 'logbook' ? 'test' : undefined, { baseUrl: fake.url, openExternal: (url) => { fetch(url).catch(() => {}); } });
  const csv = path.join(app.getPath('userData'), 'export.csv');
  connectExport(async (name) => { console.log('suggested name:', name); return csv; });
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
  // A row whose packets come from something other than the demo rower counts as real.
  const row = async (real) => {
    await run(`(async () => { const { Simulator } = await import('/js/simulator.js'), { PacketSource } = await import('/js/pm5.js');
      const sim = new Simulator(), source = ${real} ? new PacketSource() : sim; source.step2 = (n) => { for (let i = 0; i < n; i++) { sim.step(0.1); if (source !== sim) { Object.assign(source.telemetry, sim.telemetry); source.dispatchEvent(new CustomEvent('packet', { detail: '0031' })); } } };
      longwater.use(source); source.setStatus('connected'); })()`);
    await pick('goal', 1); await click('start'); await wait(300); await run('longwater.source.step2(1300)');
    ok = (await until(`document.body.dataset.screen === 'summary'`, 15)) && ok; await wait(800);
    return text('summary-logbook');
  };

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
    await pick('course', 1); await pick('region', 0); await pick('goal', 3); await click('start'); await wait(600); await speedUp(72); await wait(5400); await photo('boathouse-row');
    await run(`document.getElementById('finish').click(); document.getElementById('to-menu').click()`); await pick('course', 0);
    for (const [region, name, camera] of [[0, 'willow-reach', 0], [1, 'pinefall-fjord', 0], [2, 'ember-valley', 0], [3, 'redwall-canyon', 0], [4, 'northlight', 0], [2, 'side-view', 1]]) {
      await pick('region', region); await pick('goal', 3); await click('start'); await run(`longwater.setCamera(${camera})`);
      await wait(600); await speedUp(30); await wait(4500); await photo(name);
      await run(`document.getElementById('finish').click(); document.getElementById('to-menu').click()`);
    }
  } else if (part === 'logbook') {
    console.log('keyring available:', keyring.available());
    const scrollTo = () => run(`document.getElementById('logbook').scrollIntoView({ block: 'end' })`);
    await click('logbook-setup'); await wait(300); await shot('logbook-setup');
    await run(`document.getElementById('logbook-id').value = 'test-id'; document.getElementById('logbook-secret').value = 'test-secret'; document.getElementById('logbook-form').requestSubmit()`);
    await wait(500); ok = (await text('logbook-error')) === 'Choose a weight class.';
    await run(`document.getElementById('logbook-weight').value = 'H'; document.getElementById('logbook-form').requestSubmit()`);
    ok = (await until(`document.getElementById('logbook-status').textContent.startsWith('Signed in')`, 8)) && ok;
    console.log('status:', await text('logbook-status')); await scrollTo(); await wait(200); await shot('logbook-menu');
    console.log('demo row:', JSON.stringify(await row(false)), 'received', fake.results.length); ok &&= fake.results.length === 0;
    await click('to-menu');
    console.log('real row:', await row(true)); await shot('logbook-summary');
    console.log('received:', JSON.stringify(fake.results)); ok &&= fake.results.length === 1 && fake.results[0].distance === 500 && fake.results[0].workout_type === 'FixedDistanceSplits';
  } else if (part === 'schuylkill') {
    await click('demo'); await pick('course', 1); await wait(1200); await shot('schuylkill-menu');
    ok = (await text('course-credit')).includes('OpenStreetMap');
    // [start, seconds rowed, camera, name]
    for (const [region, seconds, camera, name] of [[0, 30, 0, 'approach'], [0, 72, 0, 'row'], [0, 100, 5, 'row-side'], [0, 135, 0, 'row-end'], [0, 215, 0, 'museum'], [1, 8, 0, 'girard'], [3, 4, 0, 'strawberry']]) {
      await pick('region', region); await pick('goal', 3); await click('start'); await run(`longwater.setCamera(${camera})`);
      await wait(400); await speedUp(seconds); await wait(5400); await shot(`schuylkill-${name}`);
      console.log(name, await text('region-toast'), 'fps', await run('longwater.stats.fps.toFixed(0)'), JSON.stringify(await run('longwater.quality')));
      await run(`document.getElementById('finish').click(); document.getElementById('to-menu').click()`);
    }
  } else if (part === 'export') {
    // The Logbook flag is off here, as it is by default.
    ok = await run(`document.getElementById('logbook').hidden`);
    await row(false); ok = (await run(`document.getElementById('export-row').hidden`)) && ok; await click('to-menu');
    await row(true); await click('export-row'); await wait(400); await shot('export-summary');
    console.log(await text('summary-export')); const one = existsSync(csv) ? readFileSync(csv, 'utf8') : ''; console.log(one);
    ok &&= /,RowErg,500,2:06\.0,/.test(one) && (await text('summary-logbook')) === '' && fake.results.length === 0;
    await click('again'); await wait(300); await run('longwater.source.step2(400)'); await click('finish'); await click('to-menu');
    await click('export-all'); await wait(400); await run(`document.getElementById('history').scrollIntoView({ block: 'end' })`); await wait(200); await shot('export-menu');
    const all = readFileSync(csv, 'utf8').trim().split('\r\n'); console.log(all.join('\n')); ok &&= all.length === 3;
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
  } else { console.log('Choose a part: regions, race, bluetooth, logbook, export, schuylkill or readme'); ok = false; }
  console.log(part, ok && !errors ? 'PASS' : 'FAIL', 'errors', errors);
  app.exit(ok && !errors ? 0 : 1);
}).catch((error) => { console.error(error); app.exit(1); });
