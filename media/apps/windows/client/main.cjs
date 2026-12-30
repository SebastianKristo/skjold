const { app, BrowserWindow, Menu, session, net, ipcMain, shell, dialog } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { address, asset } = require('./address.cjs')
const picker = pathToFileURL(path.join(__dirname, 'server.html')).href
let win, prefs, active, media

let attempt = 0
function choose() {
  attempt++
  active = null
  return win.loadURL(picker)
}

async function connect(value) {
  const current = ++attempt
  let origin
  try { origin = address(value) } catch { return 'Bruk en serveradresse uten brukernavn, passord eller sidesti.' }
  const res = await net.fetch(origin + '/api/system/info', { redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (!res.ok || typeof (await res.json()).setupRequired !== 'boolean') return 'Adressen svarte, men ser ikke ut til å være en Media-server.'
  if (current !== attempt || win.webContents.getURL() !== picker) return
  active = origin
  fs.writeFileSync(prefs, origin)
  await win.loadURL(origin + '/')
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId('no.skjold.media')
  prefs = path.join(app.getPath('userData'), 'server.txt')
  media = session.fromPartition('persist:media')
  media.setPermissionRequestHandler((_contents, permission, done) => done(permission === 'fullscreen'))
  media.setPermissionCheckHandler((_contents, permission) => permission === 'fullscreen')
  // Bruk den pakkede klienten. API, bilder og videostrømmer går til brukerens server.
  for (const protocol of ['https', 'http']) {
    media.protocol.handle(protocol, request => {
      const file = asset(request, active)
      if (file) return net.fetch(pathToFileURL(path.join(__dirname, 'web', file)).href)
      return media.fetch(request, { bypassCustomProtocolHandlers: true })
    })
  }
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
    try { return await connect(value) } catch { return 'Fant ikke Media. Kontroller adressen, porten og tilkoblingen.' }
  })
  ipcMain.handle('choose', e => {
    if (active && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame &&
        new URL(e.senderFrame.url).origin === active) return choose()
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
    if (dest.origin === active) return
    event.preventDefault()
    if (dest.protocol !== 'https:' || !active) return
    const source = win.webContents.getURL()
    const result = await dialog.showMessageBox(win, {
      message: 'Fortsett til en annen tjeneste?', detail: dest.origin,
      buttons: ['Avbryt', 'Fortsett i appen', 'Åpne i nettleseren'], cancelId: 0
    })
    if (result.response === 1 && source === win.webContents.getURL()) await win.loadURL(url)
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
    ...(process.platform === 'darwin' ? [{role:'appMenu'}] : []),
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
