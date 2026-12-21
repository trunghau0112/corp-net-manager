const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lanHrAgent', {
  getHardwareInfo: () => ipcRenderer.invoke('get-hardware-info'),
  getConfig: () => ipcRenderer.invoke('get-config'),
  makeQrDataUrl: (text) => ipcRenderer.invoke('make-qr-dataurl', text),
  openWorkspace: (token) => ipcRenderer.invoke('open-workspace', token),
  getDesktopSource: () => ipcRenderer.invoke('get-desktop-source'),
  askRemoteConsent: (info) => ipcRenderer.invoke('ask-remote-consent', info),
  execRemoteInput: (input) => ipcRenderer.invoke('exec-remote-input', input),
  onResetToLogin: (cb) => ipcRenderer.on('reset-to-login', () => cb()),
});
