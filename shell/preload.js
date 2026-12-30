'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('petShell', {
  onMessage: (callback) => {
    ipcRenderer.on('shell:from-host', (_event, message) => callback(message))
  },
  onCursor: (callback) => {
    ipcRenderer.on('shell:cursor', (_event, point) => callback(point))
  },
  pageReady: () => ipcRenderer.send('shell:page-ready'),
  shown: () => ipcRenderer.send('shell:shown'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('shell:ignore-mouse', !!ignore),
  windowSize: (width, height) => ipcRenderer.send('shell:window-size', { width, height }),
  dragStart: (x, y) => ipcRenderer.send('shell:drag-start', { x, y }),
  dragMove: (x, y) => ipcRenderer.send('shell:drag-move', { x, y }),
  dragEnd: () => ipcRenderer.send('shell:drag-end'),
  interact: (id, kind) => ipcRenderer.send('shell:interact', { id, kind }),
  answerApproval: (id, outcome) => ipcRenderer.send('shell:answer-approval', { id, outcome }),
  log: (level, message) => ipcRenderer.send('shell:log', { level, message }),
})
