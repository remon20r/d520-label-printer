const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('picker', {
  onDevices: (fn) => ipcRenderer.on('devices', (_e, list) => fn(list)),
  choose: (id) => ipcRenderer.send('choose-device', id),
  cancel: () => ipcRenderer.send('cancel-device')
});
