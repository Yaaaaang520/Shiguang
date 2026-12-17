'use strict';
const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('shiguangTaskDone', title => {
    if (typeof title === 'string') ipcRenderer.send('dsh:completed', title.slice(0, 120));
  });
}
