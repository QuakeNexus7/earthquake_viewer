const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('kmoni', {
  fetchImage: (url) => ipcRenderer.invoke('kmoni:fetch', url)
});
