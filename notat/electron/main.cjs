const { app, BrowserWindow, shell, ipcMain, nativeImage } = require('electron');
const path = require('path');

// Appen het tidligere «Marg». Behold samme datamappe, så lokale notater og innlogging
// følger med når en eksisterende installasjon oppdateres.
app.setPath('userData', path.join(app.getPath('appData'), 'Marg'));

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 600,
    backgroundColor: '#0b0b0c', titleBarStyle: 'hiddenInset', title: 'Skjold Notat',
    webPreferences: { contextIsolation: true, preload: path.join(__dirname, 'preload.cjs') }
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  // Egne sider (nytt vindu, utskrift) åpnes i appen; alt annet i nettleseren
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('file:') || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { width: 1100, height: 780, backgroundColor: '#0b0b0c', titleBarStyle: 'hiddenInset' } };
    shell.openExternal(url); return { action: 'deny' };
  });
}

// Appikonet brukeren velger i Innstillinger → Utseende
ipcMain.on('dock-icon', (_e, dataUrl) => { if (app.dock) app.dock.setIcon(nativeImage.createFromDataURL(dataUrl)); });

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
