// RM Photography Printer - desktop app (Windows + Mac).
// Loads the same index.html as the website and answers the page's Bluetooth
// requests: a D520-looking printer is picked right away, otherwise a small
// chooser window lists what is nearby.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');

let win = null;
let chooser = null;
let pending = null;      // callback from select-bluetooth-device
let seen = [];           // devices found during the current request
let chooserTimer = null;

const PRINTER_NAME = /^(D5|D4|D520|Phomemo|PM)/i;

function finish(id) {
  if (chooserTimer) { clearTimeout(chooserTimer); chooserTimer = null; }
  const cb = pending; pending = null; seen = [];
  if (chooser && !chooser.isDestroyed()) chooser.close();
  chooser = null;
  if (cb) cb(id || '');
}

function showChooser() {
  if (chooser && !chooser.isDestroyed()) { sendList(); return; }
  chooser = new BrowserWindow({
    width: 380, height: 460, parent: win, modal: true, resizable: false,
    title: 'Choose your printer', backgroundColor: '#0b0b0d', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'chooser-preload.js') }
  });
  chooser.loadFile(path.join(__dirname, 'chooser.html'));
  chooser.webContents.once('did-finish-load', sendList);
  chooser.on('closed', () => { chooser = null; if (pending) finish(''); });
}

function sendList() {
  if (chooser && !chooser.isDestroyed()) chooser.webContents.send('devices', seen);
}

ipcMain.on('choose-device', (_e, id) => finish(id));
ipcMain.on('cancel-device', () => finish(''));

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 860, minWidth: 380, minHeight: 600,
    title: 'RM Photography Printer', backgroundColor: '#0b0b0d', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true }
  });

  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    if (pending && pending !== callback) { const old = pending; pending = null; old(''); }
    pending = callback;
    for (const d of devices) {
      if (!seen.find(s => s.deviceId === d.deviceId)) seen.push({ deviceId: d.deviceId, deviceName: d.deviceName || '' });
    }
    const printer = seen.find(d => PRINTER_NAME.test(d.deviceName));
    if (printer) { finish(printer.deviceId); return; }
    // Give the scan a moment to find the printer before showing the list.
    if (!chooserTimer && !chooser) chooserTimer = setTimeout(() => { chooserTimer = null; if (pending) showChooser(); }, 2500);
    sendList();
  });

  // Windows sometimes asks to pair; accept "just works" pairing.
  win.webContents.session.setBluetoothPairingHandler((details, callback) => {
    callback({ confirmed: true });
  });
  win.webContents.session.setPermissionCheckHandler(() => true);
  win.webContents.session.setDevicePermissionHandler(() => true);

  // Links that leave the app open in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });

  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
