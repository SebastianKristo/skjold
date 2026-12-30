const {contextBridge,ipcRenderer} = require('electron')
if (location.protocol === 'file:' && process.isMainFrame) {
  contextBridge.exposeInMainWorld('media', {
    saved: () => ipcRenderer.invoke('saved'),
    connect: value => ipcRenderer.invoke('connect',value)
  })
}
