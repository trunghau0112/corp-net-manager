const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lanHrAgent', {
  getHardwareInfo: () => ipcRenderer.invoke('get-hardware-info'),
  getConfig: () => ipcRenderer.invoke('get-config'),
  makeQrDataUrl: (text) => ipcRenderer.invoke('make-qr-dataurl', text),
  openWorkspace: (token) => ipcRenderer.invoke('open-workspace', token),
  getDesktopSource: () => ipcRenderer.invoke('get-desktop-source'),
  askRemoteConsent: (info) => ipcRenderer.invoke('ask-remote-consent', info),
  execRemoteInput: (input) => ipcRenderer.invoke('exec-remote-input', input),
  showOsNotification: (info) => ipcRenderer.invoke('show-os-notification', info),
  verifyExitPin: (pin) => ipcRenderer.invoke('verify-exit-pin', pin),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkForUpdate: () => ipcRenderer.invoke('check-for-update'),
  onResetToLogin: (cb) => ipcRenderer.on('reset-to-login', () => cb()),
});
