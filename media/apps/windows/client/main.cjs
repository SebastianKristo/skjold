const { app, BrowserWindow, Menu, session, net, ipcMain, shell, dialog } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { address, asset } = require('./address.cjs')
const picker = pathToFileURL(path.join(__dirname, 'server.html')).href
// viaOS: serveren står bak innloggingen i Skjold OS. Da kommer både innloggingssiden og grensesnittet fra serveren.
let win, prefs, active, media, viaOS = false

function choose() {
  active = null
  return win.loadURL(picker)
}

/** Falsk for en frittstående Media-server, sann når Skjold OS ber om innlogging først. Alt annet er ikke Media. */
async function skjoldOS(origin) {
  const ask = (path, headers) => net.fetch(origin + path, { headers, redirect: 'error', signal: AbortSignal.timeout(10000) })
  const res = await ask('/api/system/info')
  if (res.ok && typeof (await res.json()).setupRequired === 'boolean') return false
  if (res.status === 401 && (await ask('/', { accept: 'text/html' })).headers.get('x-skjold-app') === 'media') return true
  throw Error('Ingen Media-server')
}

/**
 * Bruk den pakkede klienten mot en frittstående server. API, bilder og videostrømmer går til brukerens server.
 * Mot Skjold OS går alt rett til serveren: porten der avviser endringer uten Origin, og den faller bort i videresendingen.
 */
function usePackagedClient(on) {
  for (const protocol of ['https', 'http']) {
    if (media.protocol.isProtocolHandled(protocol)) media.protocol.unhandle(protocol)
    if (on) media.protocol.handle(protocol, request => {
      const file = asset(request, active)
      if (file) return net.fetch(pathToFileURL(path.join(__dirname, 'web', file)).href)
      return media.fetch(request, { bypassCustomProtocolHandlers: true })
    })
  }
}

async function connect(value) {
  const origin = address(value)
  const os = await skjoldOS(origin)
  if (win.webContents.getURL() !== picker) return
  active = origin
  viaOS = os
  usePackagedClient(!os)
  fs.writeFileSync(prefs, origin)
  await win.loadURL(origin + '/')
}

app.whenReady().then(async () => {
  app.setAppUserModelId('no.skjold.media')
  prefs = path.join(app.getPath('userData'), 'server.txt')
  media = session.fromPartition('persist:media')
  // Fullskjerm, og «Kopier» på Medias egne sider.
  const allowed = (permission, url) => permission === 'fullscreen' ||
    (permission === 'clipboard-sanitized-write' && !!active && URL.canParse(url) && new URL(url).origin === active)
  media.setPermissionRequestHandler((_contents, permission, done, details) => done(allowed(permission, details.requestingUrl)))
  media.setPermissionCheckHandler((_contents, permission, origin) => allowed(permission, origin))
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 860, minHeight: 590,
    backgroundColor: '#101012', autoHideMenuBar: true, title: 'Skjold Media',
    icon: path.join(__dirname, 'web/icon-192.png'),
    webPreferences: { session: media, sandbox: true, contextIsolation: true,
      nodeIntegration: false, preload: path.join(__dirname, 'preload.cjs') }
  })
  const trusted = e => e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && e.senderFrame.url === picker
  ipcMain.handle('saved', e => trusted(e) && fs.existsSync(prefs) ? fs.readFileSync(prefs, 'utf8') : '')
  ipcMain.handle('connect', async (e, value) => {
    if (!trusted(e)) return
    try { await connect(value) } catch (e) {
      return /ERR_CERT_/.test(e) ? 'Windows stoler ikke på sertifikatet til serveren. Bruk navnet sertifikatet gjelder for, eller installer det.'
        : 'Fant ikke Media. Kontroller adressen, porten og tilkoblingen.'
    }
  })
  const external = async url => {
    const dest = new URL(url)
    if (!['https:', 'http:'].includes(dest.protocol)) return
    const result = await dialog.showMessageBox(win, {message:'Åpne i nettleseren?',detail:dest.origin,buttons:['Avbryt','Åpne']})
    if (result.response === 1) await shell.openExternal(dest.href)
  }
  win.webContents.setWindowOpenHandler(({url}) => { void external(url); return {action:'deny'} })
  // Skjold-innlogging må fullføres i samme økt som startet den.
  win.webContents.on('will-navigate', async (event, url) => {
    const dest = new URL(url)
    const here = win.webContents.getURL()
    // Videre på siden brukeren alt har godtatt, og til Skjold OS på samme maskin for innlogging.
    if (dest.origin === active || dest.origin === new URL(here).origin) return
    if (viaOS && dest.protocol === 'https:' && dest.hostname === new URL(active).hostname) return
    event.preventDefault()
    if (dest.protocol !== 'https:' || !active) return
    const result = await dialog.showMessageBox(win, {
      message: 'Fortsett til en annen tjeneste?', detail: dest.origin,
      buttons: ['Avbryt', 'Fortsett i appen', 'Åpne i nettleseren'], cancelId: 0
    })
    if (result.response === 1 && here === win.webContents.getURL()) await win.loadURL(url)
    if (result.response === 2) await shell.openExternal(url)
  })
  win.webContents.on('page-title-updated', (event, title) => {
    const url = new URL(win.webContents.getURL())
    if (url.protocol === 'https:' && url.origin !== active) {
      event.preventDefault()
      win.setTitle(url.origin + ' — ' + title)
    }
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Media',submenu:[
      {label:'Bytt server …', accelerator:'CmdOrCtrl+Shift+S',click:choose},
      {label:'Last på nytt',accelerator:'CmdOrCtrl+R',click:()=>win.reload()},
      {label:'Fullskjerm',accelerator:'F11',click:()=>win.setFullScreen(!win.isFullScreen())},
      {label:'Avslutt',role:'quit'}]},
    {label:'Rediger',submenu:['undo','redo','cut','copy','paste','selectAll'].map(role=>({role}))}
  ]))
  await choose()
  if (fs.existsSync(prefs)) {
    try { await connect(fs.readFileSync(prefs,'utf8')) } catch { /* Velgeren er tilgjengelig ved frakoblet server. */ }
  }
})
app.on('window-all-closed', () => app.quit())
