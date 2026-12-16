'use strict';
const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('shiguang', {
    settings: () => ipcRenderer.invoke('desktop:settings'),
    notices: snapshot => ipcRenderer.send('desktop:notices', snapshot),
    openChat: platform => ipcRenderer.invoke('desktop:open-chat', platform),
    dshRemote: (port, open) => ipcRenderer.invoke('desktop:dsh-remote', port, open),
    remoteModule: (name, port) => ipcRenderer.invoke('desktop:remote-module', name, port),
    checkUpdate: () => ipcRenderer.invoke('desktop:check-update'),
    installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
    onDownload: callback => ipcRenderer.on('desktop:download', (_, status) => callback(status)),
    chooseSpace: domain => ipcRenderer.invoke('desktop:space', domain),
    autoStart: enabled => ipcRenderer.invoke('desktop:startup', Boolean(enabled)),
    onOpen: callback => ipcRenderer.on('desktop:open', (_, view) => callback(view)),
    report: state => ipcRenderer.send('desktop:status', state)
  });
}
