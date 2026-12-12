const { contextBridge, ipcRenderer } = require('electron');

// Det Mac-appen gir web-appen (window.margDesktop)
contextBridge.exposeInMainWorld('margDesktop', {
  setDockIcon: dataUrl => ipcRenderer.send('dock-icon', dataUrl),
  // Skriver ut (pdf: false) eller lagrer som PDF (pdf: true). html er hele utskriften.
  print: opts => ipcRenderer.invoke('skriv-ut', opts),
  // Valg i appmenyen (ny-side, sok, palett, skriv-ut, pdf, innstillinger, sidepanel, sidekart, tilbake, frem, ny-fane)
  onMenu: f => { const h = (_e, a) => f(a); ipcRenderer.on('meny', h); return () => ipcRenderer.removeListener('meny', h); },
  // «Logg inn med Skjold»: adressen nettleseren sender engangskoden til (127.0.0.1), og svaret når det kommer.
  ssoRetur: () => ipcRenderer.invoke('sso-retur'),
  onSsoRetur: f => { const h = (_e, a) => f(a); ipcRenderer.on('sso-retur', h); return () => ipcRenderer.removeListener('sso-retur', h); }
});

// I fullskjerm er trafikklysene borte, så fanelinjen trenger ikke plass til dem (styles.css)
ipcRenderer.on('fullskjerm', (_e, on) => { document.documentElement.toggleAttribute('data-fullskjerm', !!on); });
