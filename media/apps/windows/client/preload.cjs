const {contextBridge,ipcRenderer} = require('electron')
if (location.protocol === 'file:' && process.isMainFrame) {
  contextBridge.exposeInMainWorld('media', {
    saved: () => ipcRenderer.invoke('saved'),
    connect: value => ipcRenderer.invoke('connect',value)
  })
}

if (process.isMainFrame && ['http:', 'https:'].includes(location.protocol)) {
  contextBridge.exposeInMainWorld('mediaDesktop', { choose: () => ipcRenderer.invoke('choose') })
}
