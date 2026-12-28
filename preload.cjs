const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  onBluetoothDevices: (handler) => ipcRenderer.on('bluetooth-devices', (_event, devices) => handler(devices)),
  chooseBluetoothDevice: (id) => ipcRenderer.send('bluetooth-choose', id),
  keepAwake: (on) => ipcRenderer.send('keep-awake', on),
});
