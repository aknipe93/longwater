const { app, BrowserWindow, dialog, ipcMain, net, powerSaveBlocker, protocol, safeStorage, shell } = require('electron');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Logbook } = require('./logbook.cjs');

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

// Encrypts with the desktop keyring. Electron's 'basic_text' fallback is not real protection, so refuse it.
const keyring = {
  available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
  encrypt: (text) => safeStorage.encryptString(text).toString('base64'),
  decrypt: (text) => safeStorage.decryptString(Buffer.from(text, 'base64')),
};

// Feature flag: Logbook upload is off unless LONGWATER_LOGBOOK is 'test' or 'live'. While off, nothing is read or sent.
function connectLogbook(server = process.env.LONGWATER_LOGBOOK, options = {}) {
  if (server !== 'test' && server !== 'live') {
    ipcMain.handle('logbook-status', () => ({ enabled: false }));
    return null;
  }
  const logbook = new Logbook({
    server, file: path.join(app.getPath('userData'), `logbook-${server}.json`), crypt: keyring,
    openExternal: (url) => shell.openExternal(url), ...options,
  });
  const actions = {
    status: () => {}, configure: (setup) => logbook.configure(setup), 'sign-in': () => logbook.signIn(),
    'cancel-sign-in': () => logbook.cancelSignIn(), 'sign-out': () => logbook.signOut(), flush: () => logbook.flush(), upload: (row) => logbook.upload(row),
  };
  for (const [name, action] of Object.entries(actions)) {
    ipcMain.handle(`logbook-${name}`, async (_event, argument) => {
      try { const result = await action(argument); return { enabled: true, ...logbook.status(), ...result }; } catch (error) { return { enabled: true, ...logbook.status(), error: error.message }; }
    });
  }
  return logbook;
}

// The person picks where the file goes. Returns its path, or null if they cancelled.
function connectExport(choosePath = async (name) => {
  const { canceled, filePath } = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: 'CSV', extensions: ['csv'] }] });
  return canceled ? null : filePath;
}) {
  ipcMain.handle('export-csv', async (_event, { name, text }) => {
    try {
      const file = await choosePath(path.basename(name));
      if (file) writeFileSync(file, text);
      return { file };
    } catch (error) { return { error: error.message }; }
  });
}

app.whenReady().then(() => {
  protocol.handle('app', serve);
  if (process.env.LONGWATER_SMOKE) return; // scripts/smoke.cjs sets up its own
  connectExport();
  connectLogbook()?.flush();
  createWindow();
});
app.on('window-all-closed', () => app.quit());

module.exports = { connectExport, connectLogbook, createWindow, keyring };
