import * as THREE from 'three';
import { PM5, emptyTelemetry } from './pm5.js';
import { Simulator, paceToWatts } from './simulator.js';
import { DistanceFollower, Session, formatPace, formatTime } from './session.js';
import { COURSES, course, lerp, place, setCourse } from './course.js';
import { World } from './world.js';
import { Boat, Puddles, StrokeAnimator } from './boat.js';
import { Markers, goalName } from './markers.js';
import { Sound } from './audio.js';
import { localDay, toCsv } from './export.js';

const $ = (id) => document.getElementById(id);
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

const GOALS = [null, ...[500, 1000, 2000, 5000, 10000].map((value) => ({ type: 'distance', value })), ...[20, 30].map((m) => ({ type: 'time', value: m * 60 }))];
const goalKey = (goal) => goal ? `${goal.type}-${goal.value}` : 'open';
const RIVAL_LANE = 6.8;

// ---------- 3D ----------
await document.fonts.load('600 92px Barlow');
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.2, 3200);
const world = new World(scene), boat = new Boat(), rivalBoat = new Boat({ hull: 0x9fdbe3, accent: 0x2f8fa0, shirt: 0x2f8fa0, ghost: true });
const puddles = new Puddles(scene), stroke = new StrokeAnimator(), rivalStroke = new StrokeAnimator(), sound = new Sound();
scene.add(boat, rivalBoat);

let ratioIndex = 0;
const ratios = [Math.min(devicePixelRatio, 1.5), 1, 0.8, 0.65].filter((r, i, a) => i === 0 || r < a[0]);
function resize() {
  renderer.setPixelRatio(ratios[ratioIndex]); renderer.setSize(innerWidth, innerHeight, false);
  // Compose the picture in the area above the readouts, so they never cover the boat.
  const hud = document.body.dataset.screen === 'row' ? $('readouts').offsetHeight : 0, clear = innerHeight - hud;
  camera.aspect = innerWidth / clear; camera.setViewOffset(innerWidth, clear, 0, 0, innerWidth, innerHeight);
}
addEventListener('resize', resize); resize();

// ---------- State ----------
let source = null, session = null, markers = null, follower = new DistanceFollower();
let start = 0, cameraIndex = 0, rivalPosition = 0, region = null, finishedAt = null, lastRow = null, clock = 0, packetAt = 0;
const settings = { goal: 3, course: 0, region: 0, pace: 130, rival: 'pace', ...load('longwater.settings', {}) };
const screen = () => document.body.dataset.screen;
const show = (name) => { document.body.dataset.screen = name; resize(); };
const telemetry = () => source?.telemetry ?? emptyTelemetry();
const bests = () => load('longwater.bests', {});

stroke.onCatch = () => sound.splash(Math.min(0.9, 0.3 + telemetry().watts / 500));
stroke.onFinish = () => { if (follower.velocity > 0.5) boat.bladePositions().forEach((p) => puddles.drop(p)); };

// ---------- Rower connection ----------
function use(next) {
  if (source && source !== next) { const old = source; source = null; old.close(); }
  source = next;
  next.addEventListener('packet', ({ detail }) => {
    if (source !== next) return;
    if (detail === '0031') {
      packetAt = performance.now();
      if (session && !session.finished && screen() === 'row') {
        session.update(next.telemetry);
        follower.report(session.distance);
      }
    }
    if (detail === '003D') drawCurve(next.telemetry.forceCurve);
  });
  next.addEventListener('status', () => { if (source === next) refreshRower(); });
}

function refreshRower() {
  const status = source?.status ?? 'disconnected', ready = status === 'connected';
  $('rower-status').textContent = {
    disconnected: 'Not connected', searching: 'Searching for a PM5…', connecting: `Connecting to ${source?.name}…`,
    connected: source instanceof Simulator ? 'Demo rower ready' : `${source?.name} connected`, reconnecting: `Reconnecting to ${source?.name}…`,
  }[status];
  $('connect').hidden = status !== 'disconnected' && !(source instanceof Simulator);
  $('demo').hidden = status !== 'disconnected';
  $('disconnect').hidden = !ready && status !== 'reconnecting';
  $('picker').hidden = status !== 'searching';
  $('start').disabled = !ready; $('start-hint').hidden = ready;
}

$('connect').onclick = async () => {
  sound.start(); $('devices').replaceChildren();
  const pm5 = new PM5(); use(pm5);
  try { await pm5.connect(); } catch (error) {
    if (source !== pm5) return;
    source = null; refreshRower();
    console.warn('PM5 connection:', error.name, error.message);
    // NotFoundError is both "search stopped" and "no Bluetooth adapter".
    const available = await navigator.bluetooth.getAvailability().catch(() => false);
    if (source) return;
    if (!available) $('rower-status').textContent = 'Bluetooth is off. Turn it on, then try again.';
    else if (error.name !== 'NotFoundError') $('rower-status').textContent = `Could not connect: ${error.message}`;
  }
};
$('cancel-search').onclick = () => desktop.chooseBluetoothDevice('');
desktop.onBluetoothDevices((devices) => {
  $('devices').replaceChildren(...devices.map(({ deviceId, deviceName }) => {
    const li = document.createElement('li'), button = document.createElement('button');
    button.textContent = `Connect to ${deviceName || 'PM5'}`; button.onclick = () => desktop.chooseBluetoothDevice(deviceId);
    li.append(button); return li;
  }));
});
$('demo').onclick = () => { sound.start(); const demo = new Simulator(); use(demo); demo.start(); };
$('disconnect').onclick = () => { const old = source; source = null; old?.close(); refreshRower(); };

// ---------- Menu ----------
function radios(id, name, labels, selected, onChange) {
  $(id).append(...labels.map((text, i) => {
    const label = document.createElement('label'), input = document.createElement('input'), span = document.createElement('span');
    Object.assign(input, { type: 'radio', name, value: i, checked: i === selected }); span.textContent = text;
    input.onchange = () => onChange(i); label.append(input, span); return label;
  }));
}
radios('goals', 'goal', GOALS.map(goalName), settings.goal, (i) => { settings.goal = i; refreshMenu(); });
function chooseCourse(index, region = 0) {
  setCourse(index); settings.course = COURSES.indexOf(course); settings.region = course.starts[region] ? region : 0;
  $('regions').querySelectorAll('label').forEach((label) => label.remove());
  radios('regions', 'region', course.starts.map((r) => r.name), settings.region, (i) => { settings.region = i; goToStart(); refreshMenu(); });
  $('course-credit').textContent = course.credit;
  world.reset(); goToStart(); refreshMenu();
}
const goToStart = () => { start = course.starts[settings.region].s; };
radios('courses', 'course', COURSES.map((c) => c.name), settings.course, (i) => chooseCourse(i));
document.querySelectorAll('[name=rival]').forEach((input) => { input.onchange = () => { settings.rival = input.value; refreshMenu(); }; });
const changePace = (by) => { settings.pace = Math.min(200, Math.max(80, settings.pace + by)); refreshMenu(); };
$('pace-slower').onclick = () => changePace(1); $('pace-faster').onclick = () => changePace(-1);

function refreshMenu() {
  $('export-status').textContent = '';
  const goal = GOALS[settings.goal], best = goal && bests()[goalKey(goal)];
  if (settings.rival === 'best' && !best) settings.rival = 'pace';
  const option = document.querySelector('[name=rival][value=best]');
  option.disabled = !best;
  $('best-label').textContent = best ? `Your best, ${formatPace(best.pace)}` : 'Your best (none yet)';
  document.querySelector(`[name=rival][value=${settings.rival}]`).checked = true;
  $('pace-control').hidden = settings.rival !== 'pace'; $('pace-value').textContent = formatTime(settings.pace);
  save('longwater.settings', settings);
  const rows = load('longwater.rows', []).slice(0, 5);
  $('history').hidden = !rows.length;
  $('history-rows').replaceChildren(...rows.map((row) => {
    const tr = document.createElement('tr');
    tr.append(...[new Date(row.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), `${Math.floor(row.distance + 1e-6).toLocaleString('en')} m`, formatTime(row.elapsed, 1), formatPace(row.pace)]
      .map((text) => { const td = document.createElement('td'); td.textContent = text; return td; }));
    return tr;
  }));
}

// ---------- Export ----------
async function exportRows(rows, name, status) {
  const { file, error } = await desktop.exportCsv(name, toCsv(rows));
  $(status).textContent = error ? `Could not save the file: ${error}` : file ? `Saved to ${file}` : '';
}
$('export-all').onclick = () => exportRows(load('longwater.rows', []), `longwater-rows-${localDay(Date.now())}.csv`, 'export-status');
$('export-row').onclick = () => exportRows([lastRow], `longwater-row-${localDay(lastRow.date)}.csv`, 'summary-export');

// ---------- Concept2 Logbook (feature flag, see main.cjs) ----------
let signingIn = false;
function showLogbook(book) {
  $('logbook').hidden = !book.enabled;
  if (!book.enabled) return;
  const place = book.server === 'test' ? 'Concept2’s test server' : 'your Logbook';
  const waiting = book.waiting ? `${book.waiting} ${book.waiting === 1 ? 'row' : 'rows'} waiting to send. ` : '';
  $('logbook-status').textContent = signingIn ? 'Finish signing in using your browser.'
    : waiting + (book.error || (book.signedIn ? `Signed in. Rows go to ${place} when you finish.` : book.configured ? 'Signed out. Rows are not being sent.' : 'Not set up. Rows stay on this computer.'));
  $('logbook-sign-in').hidden = signingIn || !book.configured || book.signedIn;
  $('logbook-send').hidden = signingIn || !book.signedIn || !book.waiting;
  $('logbook-sign-out').hidden = signingIn || !book.signedIn;
  $('logbook-setup').textContent = signingIn ? 'Cancel' : book.configured ? 'Change setup' : 'Set up';
  $('logbook-redirect').textContent = book.redirectUri;
  $('logbook-portal').textContent = `${book.server === 'test' ? 'log-dev' : 'log'}.concept2.com/developers/keys`;
  $('logbook-id').placeholder = $('logbook-secret').placeholder = book.configured ? 'Saved. Leave blank to keep.' : '';
  if (!$('logbook-dialog').open) $('logbook-weight').value = book.weightClass;
}
const refreshLogbook = async (action = 'status') => showLogbook(await desktop.logbook(action));
async function signIn() {
  signingIn = true; refreshLogbook();
  const book = await desktop.logbook('sign-in');
  signingIn = false; showLogbook(book);
}
$('logbook-sign-in').onclick = signIn;
$('logbook-send').onclick = () => refreshLogbook('flush');
$('logbook-sign-out').onclick = () => refreshLogbook('sign-out');
$('logbook-setup').onclick = () => { if (signingIn) desktop.logbook('cancel-sign-in'); else { $('logbook-error').textContent = ''; $('logbook-dialog').showModal(); } };
$('logbook-cancel').onclick = () => $('logbook-dialog').close();
$('logbook-dialog').onclose = () => { $('logbook-id').value = $('logbook-secret').value = ''; };
$('logbook-form').onsubmit = async (event) => {
  event.preventDefault();
  const book = await desktop.logbook('configure', { clientId: $('logbook-id').value, clientSecret: $('logbook-secret').value, weightClass: $('logbook-weight').value });
  if (book.error) { $('logbook-error').textContent = book.error; return; }
  $('logbook-dialog').close();
  if (book.signedIn) showLogbook(book); else signIn();
};

async function sendToLogbook(row) {
  const finishedSession = session, say = (text) => { if (session === finishedSession) $('summary-logbook').textContent = text; };
  if (!(await desktop.logbook('status')).signedIn) return;
  say('Sending to your Concept2 Logbook…');
  const book = await desktop.logbook('upload', row);
  say({
    sent: book.server === 'test' ? 'Sent to Concept2’s test server. It is not in your real Logbook.' : 'Sent to your Concept2 Logbook.',
    short: 'Under 100 m, so not sent to your Logbook.',
    waiting: `Not sent yet. It is saved and will be tried again. ${book.error}`,
  }[book.outcome] ?? book.error);
}

// ---------- A row ----------
function begin() {
  const goal = GOALS[settings.goal];
  const rival = settings.rival === 'pace' ? { type: 'pace', pace: settings.pace } : settings.rival === 'best' ? { type: 'best', samples: bests()[goalKey(goal)].samples } : null;
  session = new Session(goal, rival); follower = new DistanceFollower();
  goToStart(); rivalPosition = 0; region = null; finishedAt = null;
  markers?.dispose(); markers = new Markers(start, goal, !!rival); scene.add(markers);
  $('track').hidden = !goal; $('track-rival').hidden = !rival;
  $('demo-keys').hidden = !(source instanceof Simulator);
  desktop.keepAwake(true); show('row'); document.activeElement?.blur();
}

function finish() {
  $('end').close(); desktop.keepAwake(false);
  if (!session?.started) { toMenu(); return; }
  const demo = source instanceof Simulator, { goal, elapsed, distance, averagePace: pace, averageRate: rate, finished } = session;
  const gap = session.rival && distance - session.rivalDistance();
  const notes = [];
  const row = { date: session.endedAt, goal: goalKey(goal), elapsed, distance, pace, rate, heartRate: session.averageHeartRate, dragFactor: telemetry().dragFactor };
  if (session.rival) notes.push(`${Math.abs(Math.round(gap))} m ${gap >= 0 ? 'ahead of' : 'behind'} ${session.rival.type === 'best' ? 'your previous best' : 'the pace boat'}.`);
  if (demo) notes.push('Demo rows are not saved.');
  else {
    save('longwater.rows', [row, ...load('longwater.rows', [])].slice(0, 200));
    const all = bests(), key = goalKey(goal);
    if (goal && finished && (!all[key] || pace < all[key].pace)) {
      if (all[key]) notes.unshift('New best.');
      save('longwater.bests', { ...all, [key]: { pace, samples: session.samples } });
    }
  }
  $('summary-export').textContent = $('summary-logbook').textContent = ''; $('export-row').hidden = demo;
  if (!demo) sendToLogbook({ ...row, endedAt: row.date, goalType: goal?.type ?? null, finished });
  const timed = goal?.type === 'distance' && finished;
  $('summary-title').textContent = goal ? `${goalName(goal)}${finished ? '' : ', ended early'}` : 'Row complete';
  $('summary-main').textContent = timed ? formatTime(elapsed, 1) : `${Math.floor(distance + 1e-6).toLocaleString('en')} m`;
  const stats = [timed ? ['Distance', `${Math.floor(distance + 1e-6).toLocaleString('en')} m`] : ['Time', formatTime(elapsed, 1)], ['Average split', formatPace(pace)], ['Average rate', `${rate.toFixed(0)} spm`], ['Average power', `${paceToWatts(pace).toFixed(0)} W`]];
  $('summary-stats').replaceChildren(...stats.map(([k, v]) => { const div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; div.append(dt, dd); return div; }));
  $('summary-note').textContent = notes.join(' ');
  lastRow = row; show('summary');
}

function toMenu() {
  session = null; lastRow = null; markers?.dispose(); markers = null; follower = new DistanceFollower(); goToStart();
  refreshMenu(); refreshRower(); refreshLogbook(); show('menu');
}
$('start').onclick = begin; $('to-menu').onclick = toMenu; $('finish').onclick = finish; $('keep').onclick = () => $('end').close();
$('again').onclick = () => { if (source?.status === 'connected') begin(); else toMenu(); };

addEventListener('keydown', (event) => {
  if (screen() !== 'row' || $('end').open) return;
  const demo = source instanceof Simulator;
  if (event.key === 'Escape') { event.preventDefault(); if (session.started) $('end').showModal(); else { desktop.keepAwake(false); toMenu(); } }
  else if (event.key === 'c') cameraIndex = (cameraIndex + 1) % cameras.length;
  else if (event.key === 'm') sound.toggle();
  else if (event.key === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
  else if (demo && event.key === 'ArrowUp') source.harder(1);
  else if (demo && event.key === 'ArrowDown') source.harder(-1);
});

// ---------- HUD ----------
function drawCurve(curve) {
  const canvas = $('curve'), c = canvas.getContext('2d'), { width: w, height: h } = canvas;
  c.clearRect(0, 0, w, h);
  if (curve.length < 2) return;
  const peak = Math.max(400, ...curve);
  c.beginPath(); c.moveTo(0, h);
  curve.forEach((f, i) => c.lineTo((i / (curve.length - 1)) * w, h - (f / peak) * (h - 8)));
  c.lineTo(w, h); c.closePath(); c.fillStyle = '#ff6a2b'; c.fill();
}

const setText = (id, text) => { const node = $(id); if (node.textContent !== text) node.textContent = text; };
function updateHud(t) {
  const { goal } = session, toGo = goal?.type === 'distance', live = t.rowing && performance.now() - packetAt < 3000;
  setText('r-pace', formatPace(live ? t.pace : 0)); setText('r-rate', String(live ? t.rate : 0)); setText('r-watts', String(live ? t.watts : 0));
  $('hr').hidden = !t.heartRate; setText('r-heart', String(t.heartRate ?? ''));
  setText('r-distance', Math.floor(toGo ? goal.value - session.distance : session.distance).toLocaleString('en')); setText('r-distance-label', toGo ? 'metres to go' : 'metres');
  const countdown = goal?.type === 'time';
  setText('r-time', formatTime(countdown ? Math.ceil(goal.value - session.elapsed) : session.elapsed)); setText('r-time-label', countdown ? 'time left' : 'time');
  const gap = session.rival ? session.distance - session.rivalDistance() : 0;
  setText('gap', session.rival && session.started ? `${Math.abs(gap).toFixed(0)} m ${gap >= 0 ? 'ahead' : 'behind'}` : ''); $('gap').classList.toggle('behind', gap < 0);
  if (goal) {
    $('track-fill').style.width = $('track-you').style.left = `${session.progress * 100}%`;
    const rivalAt = session.rival ? (toGo ? session.rivalDistance() / goal.value : session.rivalDistance() / Math.max(1, (session.distance / Math.max(1, session.elapsed)) * goal.value)) : 0;
    $('track-rival').style.left = `${Math.min(1, rivalAt) * 100}%`;
  }
  setText('notice', source?.status === 'reconnecting' ? `Lost ${source.name}. Reconnecting…` : source?.status !== 'connected' ? 'The PM5 is disconnected. Press Esc to end this row.' : session.started ? '' : 'Take a stroke to start');
}

function announceRegion(q) {
  const name = course.nameAt(q);
  if (name === region) return;
  region = name; $('region-toast').textContent = name; $('region-toast').classList.add('show');
  clearTimeout(announceRegion.timer); announceRegion.timer = setTimeout(() => $('region-toast').classList.remove('show'), 4000);
}

// ---------- Cameras: position and look-at in the boat's frame (-z is ahead) ----------
const cameras = [
  { eye: [2.6, 2.7, 8.6], look: [1.5, 0.7, -7] },
  { eye: [6.4, 1.5, -1.2], look: [0, 0.6, -0.4] },
  { eye: [-0.5, 1.15, -4.9], look: [0.6, 0.75, 1.5] },
  { eye: [1, 13, 13], look: [1, 0, -6] },
  { eye: [0, 1.12, -0.9], look: [0, 0.95, -30] },
  { eye: [7.5, 2.6, 4.5], look: [-9, 2.6, -5] },
];
const eye = new THREE.Vector3(), look = new THREE.Vector3(), smoothEye = new THREE.Vector3(), smoothLook = new THREE.Vector3();
let snap = true, cameraKey = '';

function frame(dt) {
  clock += dt;
  const t = telemetry(), mode = screen();
  follower.update(dt);
  const travelled = follower.position, s = start + travelled, here = place(s);
  stroke.update(dt, t);
  if (mode !== 'menu') sound.speed(follower.velocity); else sound.speed(0);

  const surge = (stroke.x - 0.5) * 0.16 * Math.min(1, follower.velocity / 3); // the hull checks and runs with the crew's weight
  boat.position.set(here.x, 0.015 * Math.sin(clock * 1.9) - 0.01 * stroke.x, here.z); boat.rotation.set(0.004 * Math.sin(clock * 1.3), here.heading, 0.012 * Math.sin(clock * 1.1));
  boat.translateZ(-surge); boat.pose(stroke.x, stroke.driving, dt);
  boat.wake.material.uniforms.strength.value = Math.min(0.5, follower.velocity * 0.11); boat.wake.material.uniforms.time.value = clock;

  rivalBoat.visible = !!session?.rival && mode !== 'menu';
  if (rivalBoat.visible) {
    // Between packets, let the rival's clock run on so it glides rather than steps.
    const age = session.started && !session.finished && follower.velocity > 0.3 ? Math.min(0.5, (performance.now() - packetAt) / 1000) : 0;
    const target = session.rivalDistance(session.elapsed + age), before = rivalPosition;
    rivalPosition = Math.abs(target - rivalPosition) > 30 ? target : Math.max(rivalPosition, lerp(rivalPosition, target, Math.min(1, dt * 4)));
    const r = place(start + rivalPosition, RIVAL_LANE), moving = rivalPosition - before > 0.001, cycle = clock % 2.4;
    rivalBoat.position.set(r.x, 0.012 * Math.sin(clock * 1.7 + 2), r.z); rivalBoat.rotation.y = r.heading;
    if (moving) rivalStroke.update(dt, { strokeState: cycle < 0.85 ? 2 : 4, rate: 25, driveTime: 0.85, recoveryTime: 1.55, rowing: true });
    rivalBoat.pose(rivalStroke.x, rivalStroke.driving, dt);
  }
  puddles.update(dt); markers?.update(travelled, clock);

  const orbit = mode !== 'row';
  if (orbit) {
    const a = 0.7 + Math.sin(clock * 0.06) * 0.5, shift = mode === 'menu' ? -2.6 : -1.5;
    eye.set(Math.sin(a) * 9.5, 2.3, Math.cos(a) * 9.5); look.set(shift * Math.cos(a), 1.3, -shift * -Math.sin(a));
  } else { eye.fromArray(cameras[cameraIndex].eye); look.fromArray(cameras[cameraIndex].look); }
  const key = `${mode}${orbit ? '' : cameraIndex}${start}`;
  if (key !== cameraKey) { cameraKey = key; snap = true; }
  if (snap) { smoothEye.copy(eye); smoothLook.copy(look); snap = false; }
  else { smoothEye.lerp(eye, Math.min(1, dt * 3)); smoothLook.lerp(look, Math.min(1, dt * 3)); }
  const cos = Math.cos(here.heading), sin = Math.sin(here.heading);
  const toWorld = (v) => new THREE.Vector3(here.x + v.x * cos + v.z * sin, v.y, here.z - v.x * sin + v.z * cos);
  camera.position.copy(toWorld(smoothEye)); camera.lookAt(toWorld(smoothLook));

  world.update(dt, here.q, camera);
  if (mode === 'row') {
    updateHud(t); announceRegion(here.q);
    if (session.finished) { finishedAt ??= clock; if (clock - finishedAt > 2.5) finish(); }
  }
  renderer.render(scene, camera);
}

// Step quality down, never up, if the graphics cannot hold roughly 40 fps.
let previous = performance.now(), slow = 0, counted = 0;
export const stats = { fps: 0 };
renderer.setAnimationLoop((now) => {
  const ms = now - previous; previous = now;
  if (ms < 250) {
    slow += ms;
    if (++counted === 90) {
      const average = slow / counted; stats.fps = 1000 / average; slow = counted = 0;
      if (average > 25 && !document.hidden) {
        if (!world.halfRateReflections) world.halfRateReflections = true;
        else if (ratioIndex < ratios.length - 1) { ratioIndex++; resize(); }
      }
    }
  }
  frame(Math.min(ms / 1000, 0.1));
});

chooseCourse(settings.course, settings.region); refreshRower(); refreshLogbook();
// Handle used by scripts/smoke.cjs.
window.longwater = { use, get source() { return source; }, get session() { return session; }, stats, renderer, setCamera: (i) => { cameraIndex = i; }, get quality() { return { ratio: ratios[ratioIndex], halfRate: world.halfRateReflections, buildMs: Math.round(world.buildMs), triangles: renderer.info.render.triangles }; } };
