'use strict'
const { app, BrowserWindow, ipcMain, screen } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const os = require('node:os')
const net = require('node:net')
const readline = require('node:readline')

const PROTOCOL = 1
const WATCHDOG_MS = 15000
const home = process.env.COMPANION_PET_SHELL_HOME || path.join(os.homedir(), '.dsh')

function log(...args) {
  try { process.stderr.write(`[companion-pet-shell] ${args.map(String).join(' ')}\n`) } catch { /* ignore */ }
}
function sendToHost(message) {
  try {
    if (process.stdout && !process.stdout.destroyed) process.stdout.write(JSON.stringify(message) + '\n')
  } catch (err) {
    log('stdout write failed:', err && err.message)
  }
}

function quitShell(reason) {
  if (quitting) return
  quitting = true
  log('quitting:', reason)
  app.quit()
}

function maybeSendReady() {
  if (readySent || !pageReady || !ipcConnected) return
  readySent = true
  sendToHost({ type: 'ready', protocol: PROTOCOL })
}

let win = null
let pageReady = false
let rendererShown = false
let readySent = false
let hostStateSeen = false
let hostVisible = true
let hostPosition = null
let lastHostPosition = null
let positionInitialized = false
let drag = null
let lastHostAt = Date.now()
let quitting = false
let screenshotTaken = false
let cursorTimer = null
let lastCursorKey = ''
let ipcConnected = false

try { app.setPath('userData', path.join(home, 'companion-pet-shell-data')) } catch { /* ignore */ }
if (process.env.COMPANION_PET_SHELL_NO_GPU === '1') app.disableHardwareAcceleration()

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => { /* keep the first shell */ })
  app.whenReady().then(() => {
    createWindow()
    cursorTimer = setInterval(pollCursor, 100)
    app.on('activate', () => { if (!win) createWindow() })
  })
  app.on('window-all-closed', () => { app.quit() })
  app.on('before-quit', () => { quitting = true; if (cursorTimer) clearInterval(cursorTimer) })
  startProtocol()
}

function rectsIntersect(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

function clampWindowPosition(x, y, width, height) {
  const rect = { x, y, width, height }
  const displays = screen.getAllDisplays()
  let display = displays.find((d) => rectsIntersect(rect, d.workArea))
  if (!display) display = screen.getPrimaryDisplay()
  const area = display.workArea
  const margin = 48
  const minX = area.x - width + margin
  const maxX = area.x + area.width - margin
  const minY = area.y - height + margin
  const maxY = area.y + area.height - margin
  return {
    x: Math.round(Math.min(Math.max(x, Math.min(minX, maxX)), Math.max(minX, maxX))),
    y: Math.round(Math.min(Math.max(y, Math.min(minY, maxY)), Math.max(minY, maxY))),
  }
}

function currentSize() {
  if (!win) return { width: 320, height: 330 }
  const [width, height] = win.getSize()
  return { width, height }
}

function setWindowPosition(x, y) {
  if (!win) return
  const { width, height } = currentSize()
  const clamped = clampWindowPosition(Math.round(x), Math.round(y), width, height)
  try { win.setPosition(clamped.x, clamped.y, false) } catch (err) { log('setPosition failed:', err && err.message) }
}

function defaultPosition(width, height) {
  const area = screen.getPrimaryDisplay().workArea
  return {
    x: area.x + area.width - width - 24,
    y: area.y + area.height - height - 24,
  }
}

function positionWindowDefault() {
  if (!win) return
  const { width, height } = currentSize()
  const point = defaultPosition(width, height)
  try { win.setPosition(point.x, point.y, false) } catch { /* ignore */ }
}

function pollCursor() {
  if (!win || !rendererShown || !win.isVisible()) {
    lastCursorKey = ''
    return
  }
  try {
    const point = screen.getCursorScreenPoint()
    const [windowX, windowY] = win.getPosition()
    const key = `${point.x},${point.y},${windowX},${windowY}`
    if (key === lastCursorKey) return
    lastCursorKey = key
    win.webContents.send('shell:cursor', {
      clientX: point.x - windowX,
      clientY: point.y - windowY,
      screenX: point.x,
      screenY: point.y,
    })
  } catch { /* screen access can fail while displays change */ }
}

function maybeShow() {
  if (!win) return
  const shouldShow = pageReady && rendererShown && hostVisible && hostStateSeen
  if (shouldShow) {
    if (!win.isVisible()) {
      win.setIgnoreMouseEvents(true, { forward: true })
      win.showInactive()
    }
    try { win.setAlwaysOnTop(true, 'screen-saver') } catch { /* ignore */ }
    try { win.setSkipTaskbar(true) } catch { /* ignore */ }
    if (!screenshotTaken && process.env.COMPANION_PET_SHELL_SHOT) {
      screenshotTaken = true
      const shotPath = process.env.COMPANION_PET_SHELL_SHOT
      setTimeout(() => {
        try {
          win.webContents.capturePage().then((image) => {
            try { fs.writeFileSync(shotPath, image.toPNG()) } catch (err) { log('screenshot write failed:', err && err.message) }
          }).catch((err) => log('screenshot failed:', err && err.message))
        } catch (err) { log('screenshot failed:', err && err.message) }
      }, 1500).unref?.()
    }
  } else if (win.isVisible()) {
    win.setIgnoreMouseEvents(true, { forward: true })
    win.hide()
  }
}

function applyHostState(state) {
  if (!state || typeof state !== 'object') return
  const display = state.display
  if (!display) return
  hostStateSeen = true
  const nextPosition = display.position && Number.isFinite(display.position.x) && Number.isFinite(display.position.y)
    ? { x: display.position.x, y: display.position.y }
    : null
  const positionChanged = JSON.stringify(nextPosition) !== JSON.stringify(lastHostPosition)
  hostPosition = nextPosition
  lastHostPosition = nextPosition
  if (display.visible === false) hostVisible = false
  else if (display.visible === true) hostVisible = true
  if (win && !drag && positionInitialized) {
    if (nextPosition && positionChanged) setWindowPosition(nextPosition.x, nextPosition.y)
    else if (!nextPosition && positionChanged) positionWindowDefault()
  }
  maybeShow()
}

function handleHostMessage(message) {
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') return
  lastHostAt = Date.now()
  if (message.type === 'hello' || message.type === 'state') {
    applyHostState(message.state)
    win?.webContents.send('shell:from-host', message)
    return
  }
  if (message.type === 'interact-result' || message.type === 'approvals') {
    win?.webContents.send('shell:from-host', message)
    return
  }
  if (message.type === 'ping') {
    sendToHost({ type: 'pong', t: message.t })
    return
  }
  if (message.type === 'shutdown') {
    quitShell('shutdown from host')
  }
}

function startProtocol() {
  const ipcPath = process.env.COMPANION_PET_SHELL_IPC
  if (!ipcPath) {
    quitShell('missing COMPANION_PET_SHELL_IPC; cannot reach host')
    return
  }
  const socket = net.connect(ipcPath)
  const input = readline.createInterface({ input: socket, crlfDelay: Infinity })
  input.on('line', (line) => {
    if (!line.trim()) return
    if (Buffer.byteLength(line, 'utf8') > 1024 * 1024) return
    let message
    try { message = JSON.parse(line) } catch { log('invalid JSON from host'); return }
    handleHostMessage(message)
  })
  socket.on('connect', () => {
    ipcConnected = true
    log('host IPC connected')
    maybeSendReady()
  })
  socket.on('error', (err) => { log('host IPC error:', err && err.message) })
  socket.on('close', () => {
    ipcConnected = false
    if (!quitting) quitShell('host IPC channel closed')
  })
  const watchdog = setInterval(() => {
    if (Date.now() - lastHostAt > WATCHDOG_MS) {
      quitShell('host watchdog expired')
    }
  }, 3000)
  watchdog.unref?.()
}

function createWindow() {
  const W = 320
  const H = 330
  const point = defaultPosition(W, H)
  win = new BrowserWindow({
    width: W,
    height: H,
    x: point.x,
    y: point.y,
    useContentSize: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: false,
      spellcheck: false,
      devTools: process.env.COMPANION_PET_SHELL_DEV === '1',
    },
  })
  try { win.setAlwaysOnTop(true, 'screen-saver') } catch { /* ignore */ }
  try { win.setSkipTaskbar(true) } catch { /* ignore */ }
  win.setIgnoreMouseEvents(true, { forward: true })
  if (process.platform === 'darwin') {
    try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }) } catch { /* ignore */ }
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('preload-error', (_event, preloadPath, error) => log('preload error:', preloadPath, error && error.message))
  win.webContents.on('did-fail-load', (_event, code, description, url) => log('did-fail-load:', code, description, url))
  win.webContents.on('render-process-gone', (_event, details) => log('render-process-gone:', details.reason, details.exitCode))
  win.webContents.on('console-message', (event) => {
    if (event && typeof event === 'object') log('renderer:', event.message, `${event.sourceId ?? ''}:${event.lineNumber ?? ''}`)
  })
  win.on('closed', () => { win = null; app.quit() })
  // loadFile() goes through Node's url.format(), which emits `file:///C:\...`
  // with backslashes on Windows. Chromium 130+ (Electron 40+) rejects such
  // URLs with ERR_FAILED (-2), so build a proper file URL explicitly.
  win.loadURL(pathToFileURL(path.join(__dirname, 'index.html')).href)
    .catch((err) => log('load failed:', err && err.message))
}

ipcMain.on('shell:page-ready', () => {
  pageReady = true
  maybeSendReady()
})
ipcMain.on('shell:shown', () => {
  rendererShown = true
  maybeShow()
})
ipcMain.on('shell:window-size', (_event, payload) => {
  if (!win || !payload) return
  const width = Math.max(160, Math.min(2000, Math.round(Number(payload.width) || 320)))
  const height = Math.max(120, Math.min(2000, Math.round(Number(payload.height) || 330)))
  win.setSize(width, height, false)
  if (!positionInitialized) {
    positionInitialized = true
    if (hostPosition) setWindowPosition(hostPosition.x, hostPosition.y)
    else positionWindowDefault()
  } else {
    const [x, y] = win.getPosition()
    setWindowPosition(x, y)
  }
})
ipcMain.on('shell:ignore-mouse', (_event, ignore) => {
  if (!win) return
  try { win.setIgnoreMouseEvents(!!ignore, { forward: true }) } catch (err) { log('setIgnoreMouseEvents failed:', err && err.message) }
})
ipcMain.on('shell:drag-start', (_event, payload) => {
  if (!win || !payload) return
  const [x, y] = win.getPosition()
  drag = { startX: Number(payload.x), startY: Number(payload.y), winX: x, winY: y }
  win.setIgnoreMouseEvents(false)
})
ipcMain.on('shell:drag-move', (_event, payload) => {
  if (!win || !drag || !payload) return
  const dx = Number(payload.x) - drag.startX
  const dy = Number(payload.y) - drag.startY
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
  try { win.setPosition(Math.round(drag.winX + dx), Math.round(drag.winY + dy), false) } catch { /* ignore */ }
})
ipcMain.on('shell:drag-end', () => {
  if (!win || !drag) return
  drag = null
  const [x, y] = win.getPosition()
  const { width, height } = currentSize()
  const clamped = clampWindowPosition(x, y, width, height)
  if (clamped.x !== x || clamped.y !== y) {
    try { win.setPosition(clamped.x, clamped.y, false) } catch { /* ignore */ }
  }
  const [finalX, finalY] = win.getPosition()
  sendToHost({ type: 'drag-end', x: finalX, y: finalY })
})
ipcMain.on('shell:interact', (_event, payload) => {
  if (!payload) return
  const kind = payload.kind === 'feed' ? 'feed' : 'pet'
  sendToHost({ type: 'interact', id: String(payload.id), kind })
})
ipcMain.on('shell:answer-approval', (_event, payload) => {
  if (!payload) return
  const outcome = payload.outcome === 'rejected' ? 'rejected' : payload.outcome === 'allowed-once' ? 'allowed-once' : undefined
  if (!outcome) return
  sendToHost({ type: 'answer-approval', id: String(payload.id), outcome })
})
ipcMain.on('shell:log', (_event, payload) => {
  if (!payload) return
  log(String(payload.level), String(payload.message).slice(0, 500))
})
process.on('uncaughtException', (err) => { log('uncaught exception:', err && err.stack ? err.stack : err) })
process.on('unhandledRejection', (err) => { log('unhandled rejection:', err) })
if (process.stdout && typeof process.stdout.on === 'function') {
  process.stdout.on('error', (err) => { log('stdout error:', err && err.message) })
}
