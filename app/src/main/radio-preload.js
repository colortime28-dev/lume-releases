/* Lume · мост для мини-плеера Lume Радио */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lumeRadio', {
  setMini: (on) => ipcRenderer.send('radio:set-mini', !!on),
  getMini: () => ipcRenderer.invoke('radio:mini-state').then((res) => !!(res && res.mini)).catch(() => false),
  onMini: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('radio:mini', (_event, on) => callback(!!on));
  },
});
