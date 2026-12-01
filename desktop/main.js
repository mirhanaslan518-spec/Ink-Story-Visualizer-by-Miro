// Ink Story Visualizer: Windows (and Mac / Linux) desktop shell.
// It shows the exact same app as the website, in its own window. It adds no features and
// reads no files by itself: files are opened from inside the page, the same as in Chrome.
const { app, BrowserWindow, Menu, dialog, net, protocol, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { resolveRequest } = require('./serve');

// The page is served from app://ink/ (a "secure" address with a fixed name), so the browser features the
// app relies on (file picker, saved layouts) work, and saved layouts stay put between runs.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const ORIGIN = 'app://ink/';
const webRoot = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'dist');

// only one copy of the app at a time
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 600,
    title: 'Ink Story Visualizer by Miro',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#dcdce1',
    autoHideMenuBar: true, // press Alt to show the menu
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });

  win.loadURL(ORIGIN);

  // links to other sites open in the normal browser; the app itself never navigates away
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(ORIGIN)) return;
    event.preventDefault();
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); // e.g. the contact e-mail link
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  if (!fs.existsSync(path.join(webRoot, 'index.html'))) {
    dialog.showErrorBox('Ink Story Visualizer', `The app files were not found:\n${webRoot}\n\nRun "npm run build" first.`);
    return app.quit();
  }

  protocol.handle('app', (request) => {
    const file = resolveRequest(webRoot, request.url);
    if (!file) return new Response('Not allowed', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // the page may use the file-access feature, nothing else
  const allowed = (permission, url) => permission === 'fileSystem' && String(url).startsWith(ORIGIN);
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => callback(allowed(permission, wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin) => allowed(permission, requestingOrigin));

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'quit' }] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
  ]));

  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
