const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  onBluetoothDevices: (handler) => ipcRenderer.on('bluetooth-devices', (_event, devices) => handler(devices)),
  chooseBluetoothDevice: (id) => ipcRenderer.send('bluetooth-choose', id),
  exportCsv: (name, text) => ipcRenderer.invoke('export-csv', { name, text }),
  logbook: (action, argument) => ipcRenderer.invoke(`logbook-${action}`, argument),
  keepAwake: (on) => ipcRenderer.send('keep-awake', on),
});
