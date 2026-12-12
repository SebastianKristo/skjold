const { contextBridge, ipcRenderer } = require('electron');

// Det Mac-appen gir web-appen (window.margDesktop)
contextBridge.exposeInMainWorld('margDesktop', {
  setDockIcon: dataUrl => ipcRenderer.send('dock-icon', dataUrl),
  // Temaet (system, light, dark): vibrancy i sidestolpen og systemmenyene følger det
  setTheme: t => ipcRenderer.send('tema', t),
  // Skriver ut (pdf: false) eller lagrer som PDF (pdf: true). html er hele utskriften.
  print: opts => ipcRenderer.invoke('skriv-ut', opts),
  // Valg i appmenyen (ny-side, ny-fane, lukk-fane, ny-chat, sok, palett, skriv-ut, pdf, innstillinger, sidepanel, hjem,
  // kalender, innboks, sidekart, tilbake, frem, neste-fane, forrige-fane, hjelp, ki)
  onMenu: f => { const h = (_e, a) => f(a); ipcRenderer.on('meny', h); return () => ipcRenderer.removeListener('meny', h); },
  // «Logg inn med Skjold»: adressen nettleseren sender engangskoden til (127.0.0.1), og svaret når det kommer.
  ssoRetur: () => ipcRenderer.invoke('sso-retur'),
  onSsoRetur: f => { const h = (_e, a) => f(a); ipcRenderer.on('sso-retur', h); return () => ipcRenderer.removeListener('sso-retur', h); },
  // skjoldnotat://… fra systemet (electron/main.cjs). Har appen nettopp startet med en adresse, kommer den med en gang.
  onAppUrl: f => { const h = (_e, u) => f(u); ipcRenderer.on('app-url', h); ipcRenderer.invoke('app-url-ventende').then(u => u && f(u)).catch(() => {}); return () => ipcRenderer.removeListener('app-url', h); }
});

// I fullskjerm er trafikklysene borte, så fanelinjen trenger ikke plass til dem (styles.css)
ipcRenderer.on('fullskjerm', (_e, on) => { document.documentElement.toggleAttribute('data-fullskjerm', !!on); });

// Mac: sidestolpen er gjennomsiktig over vibrancy (styles.css → data-vibrancy)
if (process.platform === 'darwin') {
  const merk = () => document.documentElement?.setAttribute('data-vibrancy', '');
  merk(); window.addEventListener('DOMContentLoaded', merk);
}
