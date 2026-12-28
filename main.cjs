const { app, BrowserWindow, ipcMain, net, powerSaveBlocker, protocol } = require('electron');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// Web Bluetooth is still behind this switch on Linux.
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const APP_DIR = path.join(__dirname, 'app');
const MODULES_DIR = path.join(__dirname, 'node_modules');

function serve(request) {
  const { pathname } = new URL(request.url);
  const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const [root, rest] = relative.startsWith('/lib/') ? [MODULES_DIR, relative.slice(5)] : [APP_DIR, relative];
  const file = path.join(root, rest);
  if (!file.startsWith(root + path.sep)) return new Response('Not found', { status: 404 });
  if (relative !== '/index.html') return net.fetch(pathToFileURL(file).toString());

  const html = readFileSync(file, 'utf8');
  const inline = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
  const hash = createHash('sha256').update(inline).digest('base64');
  return new Response(html, { headers: {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': `default-src 'self'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:`,
  } });
}

function createWindow(options = {}) {
  const win = new BrowserWindow({
    width: 1440, height: 860, minWidth: 900, minHeight: 600,
    title: 'Longwater', backgroundColor: '#0c2a33', autoHideMenuBar: true,
    ...options,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), ...options.webPreferences },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  // Chromium reports nearby monitors here repeatedly until one is chosen.
  let choose = null;
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    choose = callback;
    win.webContents.send('bluetooth-devices', devices.map(({ deviceId, deviceName }) => ({ deviceId, deviceName })));
  });
  ipcMain.removeAllListeners('bluetooth-choose');
  ipcMain.on('bluetooth-choose', (_event, deviceId) => { choose?.(deviceId || ''); choose = null; });

  win.loadURL('app://longwater/');
  return win;
}

let blocker = null;
ipcMain.on('keep-awake', (_event, on) => {
  if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
  if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
});

app.whenReady().then(() => {
  protocol.handle('app', serve);
  if (!process.env.LONGWATER_SMOKE) createWindow();
});
app.on('window-all-closed', () => app.quit());

module.exports = { createWindow };
