const { app, BrowserWindow, Menu, shell, ipcMain, nativeImage, nativeTheme, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

// Appen het tidligere «Marg». Behold samme datamappe, så lokale notater og innlogging
// følger med når en eksisterende installasjon oppdateres.
app.setPath('userData', path.join(app.getPath('appData'), 'Marg'));
app.setName('Skjold Notat');

const BG = '#0b0b0c';
const MAC = process.platform === 'darwin';
const INDEX = path.join(__dirname, '..', 'dist', 'index.html');
const isOwn = url => url.startsWith('file:') || url === 'about:blank';

// ---------- Vinduet husker størrelse og plass ----------
const STATE = path.join(app.getPath('userData'), 'vindu.json');
function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    // Bare hvis vinduet fortsatt havner på en skjerm som finnes (ekstern skjerm kan være koblet fra)
    const area = screen.getDisplayMatching(s).workArea;
    const visible = s.x < area.x + area.width - 80 && s.x + s.width > area.x + 80 && s.y >= area.y - 10 && s.y < area.y + area.height - 80;
    return visible ? s : { width: s.width, height: s.height, maximized: s.maximized };
  } catch { return { width: 1280, height: 820 }; }
}
function keepState(win) {
  let t;
  const save = () => {
    if (win.isDestroyed() || win.isFullScreen() || win.isMinimized()) return;
    const b = win.isMaximized() ? win.getNormalBounds() : win.getBounds();
    try { fs.writeFileSync(STATE, JSON.stringify({ ...b, maximized: win.isMaximized() })); } catch { /* skrivebeskyttet */ }
  };
  const later = () => { clearTimeout(t); t = setTimeout(save, 400); };
  win.on('resize', later); win.on('move', later); win.on('close', save);
}

function createWindow(hash) {
  const s = BrowserWindow.getAllWindows().length ? { width: 1100, height: 780 } : readState();
  const win = new BrowserWindow({
    ...s, minWidth: 720, minHeight: 520,
    title: 'Skjold Notat',
    // Skjult tittellinje: trafikklysene sitter øverst i sidestolpen (raden er 44 px høy), midt i høyden.
    // På Mac er sidestolpen gjennomsiktig over vibrancy (styles.css → data-vibrancy); innholdet har egen bakgrunn.
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 },
    ...(MAC ? { vibrancy: 'sidebar', visualEffectState: 'followWindow', backgroundColor: '#00000000' } : { backgroundColor: BG }),
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') }
  });
  if (s.maximized) win.maximize();
  keepState(win);
  win.loadFile(INDEX, hash ? { hash } : undefined);
  // Egne sider (nytt vindu) åpnes i appen; alt annet i nettleseren
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('file:')) { createWindow(url.split('#')[1]); return { action: 'deny' }; }
    if (url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { width: 900, height: 700, backgroundColor: '#ffffff' } };
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Vanlige lenker skal heller ikke bytte ut appen i vinduet
  win.webContents.on('will-navigate', (e, url) => {
    if (isOwn(url)) return;
    e.preventDefault();
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
  });
  // Fullskjerm: trafikklysene forsvinner, så fanelinjen kan bruke plassen
  const fs_ = on => win.webContents.send('fullskjerm', on);
  win.on('enter-full-screen', () => fs_(true)); win.on('leave-full-screen', () => fs_(false));
  return win;
}

// ---------- Menyen (norsk), med vanlige snarveier ----------
// Valgene sendes til appen (preload.cjs → margDesktop.onMenu), som gjør det samme som knappene.
const send = action => () => {
  const w = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  if (w) w.webContents.send('meny', action); else createWindow();
};
function buildMenu() {
  const name = 'Skjold Notat';
  const dev = !app.isPackaged;
  const template = [
    { label: name, submenu: [
      { label: `Om ${name}`, role: 'about' },
      { type: 'separator' },
      { label: 'Innstillinger …', accelerator: 'CmdOrCtrl+,', click: send('innstillinger') },
      { type: 'separator' },
      { label: 'Tjenester', role: 'services' },
      { type: 'separator' },
      { label: `Skjul ${name}`, role: 'hide' },
      { label: 'Skjul andre', role: 'hideOthers' },
      { label: 'Vis alle', role: 'unhide' },
      { type: 'separator' },
      { label: `Avslutt ${name}`, role: 'quit' }
    ] },
    { label: 'Fil', submenu: [
      { label: 'Ny side', accelerator: 'CmdOrCtrl+N', click: send('ny-side') },
      { label: 'Ny fane', accelerator: 'CmdOrCtrl+T', click: send('ny-fane') },
      { label: 'Ny chat', accelerator: 'CmdOrCtrl+Shift+J', click: send('ny-chat') },
      { label: 'Nytt vindu', accelerator: 'CmdOrCtrl+Shift+N', click: () => createWindow() },
      { type: 'separator' },
      { label: 'Skriv ut …', accelerator: 'CmdOrCtrl+P', click: send('skriv-ut') },
      { label: 'Eksporter som PDF …', accelerator: 'CmdOrCtrl+Shift+E', click: send('pdf') },
      { type: 'separator' },
      { label: 'Lukk fane', accelerator: 'CmdOrCtrl+W', click: send('lukk-fane') },
      { label: 'Lukk vindu', accelerator: 'CmdOrCtrl+Shift+W', role: 'close' }
    ] },
    { label: 'Rediger', submenu: [
      { label: 'Angre', role: 'undo' },
      { label: 'Gjør om', role: 'redo' },
      { type: 'separator' },
      { label: 'Klipp ut', role: 'cut' },
      { label: 'Kopier', role: 'copy' },
      { label: 'Lim inn', role: 'paste' },
      { label: 'Lim inn uten formatering', role: 'pasteAndMatchStyle' },
      { label: 'Slett', role: 'delete' },
      { label: 'Merk alt', role: 'selectAll' },
      { type: 'separator' },
      { label: 'Søk …', accelerator: 'CmdOrCtrl+F', click: send('sok') },
      { label: 'Søk eller spør …', accelerator: 'CmdOrCtrl+K', click: send('palett') }
    ] },
    { label: 'Vis', submenu: [
      { label: 'Vis eller skjul sidestolpen', accelerator: 'CmdOrCtrl+\\', click: send('sidepanel') },
      { label: 'Hjem', accelerator: 'CmdOrCtrl+Shift+H', click: send('hjem') },
      { label: 'Kalender', click: send('kalender') },
      { label: 'Innboks', click: send('innboks') },
      { label: 'Sidekart', click: send('sidekart') },
      { type: 'separator' },
      { label: 'Tilbake', accelerator: 'CmdOrCtrl+[', click: send('tilbake') },
      { label: 'Frem', accelerator: 'CmdOrCtrl+]', click: send('frem') },
      { label: 'Neste fane', accelerator: 'Ctrl+Tab', click: send('neste-fane') },
      { label: 'Forrige fane', accelerator: 'Ctrl+Shift+Tab', click: send('forrige-fane') },
      { type: 'separator' },
      { label: 'Faktisk størrelse', role: 'resetZoom' },
      { label: 'Zoom inn', role: 'zoomIn' },
      { label: 'Zoom ut', role: 'zoomOut' },
      { type: 'separator' },
      { label: 'Fullskjerm', role: 'togglefullscreen' },
      ...(dev ? [{ type: 'separator' }, { label: 'Last inn på nytt', role: 'reload' }, { label: 'Utviklerverktøy', role: 'toggleDevTools' }] : [])
    ] },
    { label: 'Vindu', role: 'windowMenu', submenu: [
      { label: 'Minimer', role: 'minimize' },
      { label: 'Zoom', role: 'zoom' },
      { type: 'separator' },
      { label: 'Legg alle fremst', role: 'front' }
    ] },
    { label: 'Hjelp', role: 'help', submenu: [
      { label: 'Hjelp og hurtigtaster', accelerator: 'CmdOrCtrl+/', click: send('hjelp') },
      { label: 'Spør KI', click: send('ki') },
      { type: 'separator' },
      // Fra App Store/TestFlight (process.mas) oppdateres appen der, så lenken til .dmg-en vises bare i den vanlige utgaven.
      ...(process.mas ? [] : [{ label: 'Last ned nyeste Mac-versjon', click: () => shell.openExternal('https://github.com/SebastianKristo/skjold/releases/tag/notat-mac-latest') }]),
      { label: 'Skjold Notat på GitHub', click: () => shell.openExternal('https://github.com/SebastianKristo/skjold/tree/main/notat') }
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- Utskrift og PDF ----------
// Siden tegnes i et skjult vindu fra en midlertidig fil, så KaTeX-stilen og skriftene (file://) lastes som i appen.
ipcMain.handle('skriv-ut', async (e, { html, title, pdf }) => {
  const parent = BrowserWindow.fromWebContents(e.sender);
  const tmp = path.join(app.getPath('temp'), `skjold-notat-utskrift-${Date.now()}.html`);
  const safe = String(title || 'Skjold Notat').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Skjold Notat';
  fs.writeFileSync(tmp, String(html));
  const w = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { sandbox: true, contextIsolation: true } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', ev => ev.preventDefault());
  try {
    await w.loadFile(tmp);
    await w.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => r(1))))');
    if (pdf) {
      const { canceled, filePath } = await dialog.showSaveDialog(parent, {
        title: 'Eksporter som PDF', buttonLabel: 'Lagre', defaultPath: path.join(app.getPath('documents'), safe + '.pdf'),
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      });
      if (canceled || !filePath) return { ok: false };
      const data = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: 'A4' });
      fs.writeFileSync(filePath, data);
      shell.showItemInFolder(filePath);
      return { ok: true, path: filePath };
    }
    return await new Promise(ok => w.webContents.print({ printBackground: true }, (done, reason) => ok({ ok: done, reason })));
  } finally {
    w.destroy();
    fs.rm(tmp, { force: true }, () => {});
  }
});

// ---------- «Logg inn med Skjold»: svaret fra nettleseren ----------
// Innloggingen skjer i standardnettleseren. Etter «Ja, fortsett» sender nettleseren engangskoden hit, til en liten server
// på 127.0.0.1 (som i RFC 8252). Bare denne maskinen når den. Koden alene gir ingenting: appen bytter den mot tokenet
// sammen med hemmeligheten den laget selv (src/native.js).
let returServer = null;
const RETUR_SIDE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Skjold Notat</title>' +
  '<body style="font:16px Sora,-apple-system,system-ui,sans-serif;background:#0b0b0c;color:#f2f2ee;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center">' +
  '<p>Gå tilbake til Skjold Notat. Du kan lukke denne fanen.</p><script>setTimeout(()=>window.close(),800)</script>';
ipcMain.handle('sso-retur', async () => {
  if (!returServer) {
    const s = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (req.method !== 'GET' || u.pathname !== '/innlogget') { res.writeHead(404); return res.end(); }
      const svar = Object.fromEntries(['state', 'kode', 'feil', 'avbrutt'].map(k => [k, u.searchParams.get(k) || '']));
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send('sso-retur', svar);
      const w = BrowserWindow.getAllWindows()[0];
      if (w) { if (w.isMinimized()) w.restore(); w.show(); app.focus({ steal: true }); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      res.end(RETUR_SIDE);
    });
    await new Promise((ok, fail) => { s.once('error', fail); s.listen(0, '127.0.0.1', ok); });
    returServer = s;
  }
  return `http://127.0.0.1:${returServer.address().port}/innlogget`;
});

// skjoldnotat://… åpner appen: svaret fra Skjold Cloud når «Logg inn med Skjold» finner serveren (src/native.js,
// finnViaSkjold). Protokollen er også registrert i Info.plist (package.json → build.protocols).
// Mac sender adressen med open-url. Windows og Linux starter appen på nytt med adressen, og den første kopien får den.
const PROTOKOLL = 'skjoldnotat';
let ventendeUrl = null;
const sendAppUrl = url => {
  if (typeof url !== 'string' || !url.startsWith(PROTOKOLL + '://')) return;
  const vinduer = BrowserWindow.getAllWindows();
  if (!vinduer.length) { ventendeUrl = url; return; }
  for (const w of vinduer) w.webContents.send('app-url', url);
  const w = vinduer[0];
  if (w.isMinimized()) w.restore();
  w.show(); app.focus({ steal: true });
};
if (process.defaultApp && process.argv.length >= 2) app.setAsDefaultProtocolClient(PROTOKOLL, process.execPath, [path.resolve(process.argv[1])]);
else app.setAsDefaultProtocolClient(PROTOKOLL);
app.on('open-url', (e, url) => { e.preventDefault(); sendAppUrl(url); });
if (!MAC) {
  if (!app.requestSingleInstanceLock()) app.quit();
  else app.on('second-instance', (_e, argv) => sendAppUrl(argv.find(a => a.startsWith(PROTOKOLL + '://'))));
}
ipcMain.handle('app-url-ventende', () => { const u = ventendeUrl; ventendeUrl = null; return u; });

// Temaet i appen (Innstillinger → Utseende) styrer også vibrancy og menyene, så sidestolpen får riktig farge
ipcMain.on('tema', (_e, t) => { nativeTheme.themeSource = t === 'light' || t === 'dark' ? t : 'system'; });

// Appikonet brukeren velger i Innstillinger → Utseende
ipcMain.on('dock-icon', (_e, dataUrl) => { if (app.dock) app.dock.setIcon(nativeImage.createFromDataURL(dataUrl)); });

app.whenReady().then(() => {
  app.setAboutPanelOptions({ applicationName: 'Skjold Notat', applicationVersion: app.getVersion(), copyright: 'Skjold Lab' });
  buildMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
