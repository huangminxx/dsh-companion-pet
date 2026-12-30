'use strict';
(() => {
  const api = window.petShell
  const $ = (id) => document.getElementById(id)
  const rootEl = $('root')
  const petEl = $('pet')
  const thinkEl = $('think')
  const thinkTitleEl = $('think-title')
  const thinkBodyEl = $('think-body')
  const thinkTextEl = $('think-text')
  const bubbleEl = $('bubble')
  const feedbackEl = $('feedback')
  const approvalEl = $('approval')
  const approveBtn = $('approve')
  const denyBtn = $('deny')

  const LOOK_IDLE_MS = 2000
  const WAITING_BLINK_INTERVAL_MS = 5000
  const FEEDBACK_MS = 2600

  const state = {
    pets: [],
    def: null,
    snapshot: null,
    paused: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    hovered: false,
    look: null,
    lookTimer: null,
    frozen: false,
    timer: null,
    plan: null,
    planKey: '',
    ignoreMouse: true,
    pointer: null,
    shownSent: false,
    windowSize: '',
    feedbackText: '',
    feedbackTimer: null,
    interactions: new Map(),
    interactionSeq: 0,
    cell: null,
    sheet: null,
    approvals: [],
    styleKey: '',
  }

  function logError(message) {
    try { api.log('error', String(message)) } catch { /* ignore */ }
  }
  window.addEventListener('error', (event) => logError(`${event.message} @${event.filename}:${event.lineno}`))
  window.addEventListener('unhandledrejection', (event) => logError(`unhandled rejection: ${String(event.reason)}`))
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', (event) => {
    state.paused = event.matches
    if (state.paused) clearLook()
    setPlan()
  })

  // ------------------------------------------------------------------ plan
  function animFrames(def, animation) {
    const a = def?.animations?.[animation]
    if (!a || !a.frameCount) return []
    const out = []
    for (let i = 0; i < a.frameCount; i += 1) {
      out.push({ row: a.row, col: i, dur: a.durationsMs?.[i] ?? a.durationsMs?.[a.durationsMs.length - 1] ?? 100 })
    }
    return out
  }
  function idleFrames(def) {
    return animFrames(def, 'idle').map((frame, index) => ({
      ...frame,
      dur: def.idleSlowDurationsMs?.[index] ?? frame.dur,
    }))
  }
  function buildWaitingBlinkPlan(def) {
    const anim = animFrames(def, 'waiting')
    const blinkIdx = new Set((def.waitingBlinkFrames ?? []).filter((i) => i >= 0 && i < anim.length))
    if (blinkIdx.size === 0) return null
    const blink = anim.filter((_, i) => blinkIdx.has(i))
    const open = anim.filter((_, i) => !blinkIdx.has(i))
    if (open.length === 0 || blink.length === 0) return null
    const openMs = open.reduce((sum, frame) => sum + frame.dur, 0)
    const blinkMs = blink.reduce((sum, frame) => sum + frame.dur, 0)
    const repeats = Math.max(1, Math.round(Math.max(0, WAITING_BLINK_INTERVAL_MS - blinkMs) / Math.max(1, openMs)))
    const frames = []
    for (let r = 0; r < repeats; r += 1) frames.push(...open)
    frames.push(...blink)
    return { frames, loopStart: 0 }
  }
  function buildPlan(def, animation, paused) {
    const anim = animFrames(def, animation)
    const idle = idleFrames(def)
    if (paused) return { frames: anim.length > 0 ? [anim[0]] : [], loopStart: null }
    if (animation === 'idle') return { frames: idle, loopStart: 0 }
    if (animation === 'waiting') {
      const waitingPlan = buildWaitingBlinkPlan(def)
      if (waitingPlan) return waitingPlan
    }
    return { frames: [...anim, ...anim, ...anim, ...idle], loopStart: anim.length * 3 }
  }
  function backgroundPosition(def, row, col) {
    const x = def.columns > 1 ? (col / (def.columns - 1)) * 100 : 0
    const y = def.atlasRows > 1 ? (row / (def.atlasRows - 1)) * 100 : 0
    return `${x}% ${y}%`
  }
  function pickLook(def, dx, dy) {
    if (!def?.look) return null
    if (Math.hypot(dx, dy) <= 1) return null
    let dir = Math.round(Math.atan2(dx, -dy) * 180 / Math.PI / 22.5)
    dir = ((dir % 16) + 16) % 16
    return { row: def.look.rows[0] + Math.floor(dir / 8), col: dir % 8, dir }
  }

  function effectiveAnimation() {
    if (state.hovered && state.def) return 'jumping'
    return state.snapshot?.animation ?? 'idle'
  }
  function lookActive() {
    const def = state.def
    return !!def?.look && !!state.look && !state.paused && def.look.activeStates.includes(effectiveAnimation())
  }
  function paint(row, col) {
    if (!state.def) return
    petEl.style.backgroundPosition = backgroundPosition(state.def, row, col)
    if (!state.cell || state.cell.row !== row || state.cell.col !== col) {
      state.cell = { row, col }
      applyContentTop()
    }
  }
  function loadSheet(def) {
    const sheet = { id: def.id, image: new Image(), canvas: null, ctx: null, tops: new Map() }
    state.sheet = sheet
    sheet.image.onload = () => {
      if (state.sheet !== sheet) return
      const canvas = document.createElement('canvas')
      canvas.width = sheet.image.naturalWidth
      canvas.height = sheet.image.naturalHeight
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      ctx.drawImage(sheet.image, 0, 0)
      sheet.canvas = canvas
      sheet.ctx = ctx
      applyContentTop()
    }
    sheet.image.onerror = () => logError(`sprite sheet failed to load: ${def.spritesheetUrl}`)
    sheet.image.src = def.spritesheetUrl
  }
  function contentTopRatio(row, col) {
    const def = state.def
    const sheet = state.sheet
    if (!def || !sheet || !sheet.ctx) return 0
    const key = `${row}/${col}`
    if (sheet.tops.has(key)) return sheet.tops.get(key)
    const cellW = def.cell.width
    const cellH = def.cell.height
    const left = col * cellW
    const top = row * cellH
    let ratio = 0
    try {
      const image = sheet.ctx.getImageData(left, top, cellW, cellH)
      for (let y = 0; y < cellH; y += 1) {
        let found = false
        for (let x = 0; x < cellW; x += 1) {
          if (image.data[(y * cellW + x) * 4 + 3] > 16) { found = true; break }
        }
        if (found) { ratio = y / cellH; break }
      }
    } catch {
      ratio = 0
    }
    sheet.tops.set(key, ratio)
    return ratio
  }
  function applyContentTop() {
    const size = state.snapshot?.display?.size ?? 160
    if (!state.cell) return
    const ratio = contentTopRatio(state.cell.row, state.cell.col)
    thinkEl.style.marginBottom = `${(2 - ratio * size - 6).toFixed(2)}px`
  }
  function clearTimer() {
    if (state.timer !== null) { clearTimeout(state.timer); state.timer = null }
  }
  function setPlan() {
    const def = state.def
    if (!def) return
    if (lookActive()) {
      clearTimer()
      state.planKey = ''
      paint(state.look.row, state.look.col)
      return
    }
    const animation = effectiveAnimation()
    const key = `${animation}|${state.paused ? 1 : 0}|${def.id}`
    if (key === state.planKey && state.plan) return
    clearTimer()
    state.planKey = key
    const plan = buildPlan(def, animation, state.paused)
    state.plan = plan
    if (plan.frames.length === 0) return
    const step = (index) => {
      const frame = plan.frames[index]
      if (!frame) return
      paint(frame.row, frame.col)
      const next = index + 1 < plan.frames.length ? index + 1 : plan.loopStart
      if (next !== null && next !== undefined) {
        state.timer = setTimeout(() => step(next), frame.dur)
      }
    }
    step(0)
  }

  // ---------------------------------------------------------------- layout
  function applyDisplay(display) {
    if (!display) return
    rootEl.style.opacity = String(display.opacity ?? 1)
  }
  function syncPet() {
    const def = state.def
    if (!def) return
    const size = state.snapshot?.display?.size ?? 160
    const width = Math.round(size * def.cell.width / def.cell.height)
    const styleKey = `${def.id}|${size}|${def.spritesheetUrl}`
    if (styleKey !== state.styleKey) {
      state.styleKey = styleKey
      petEl.style.width = `${width}px`
      petEl.style.height = `${size}px`
      petEl.style.backgroundImage = `url("${def.spritesheetUrl}")`
      petEl.style.backgroundSize = `${def.columns * 100}% ${def.atlasRows * 100}%`
      if (!state.sheet || state.sheet.id !== def.id) loadSheet(def)
    }
    applyContentTop()
    const windowWidth = Math.max(width + 40, 320)
    const windowHeight = size + 170 + 56
    const key = `${windowWidth}x${windowHeight}`
    if (key !== state.windowSize) {
      state.windowSize = key
      api.windowSize(windowWidth, windowHeight)
    }
  }
  function renderApprovals() {
    const first = state.approvals[0]
    if (!first) {
      approvalEl.hidden = true
      approvalEl.title = ''
      return
    }
    const title = [first.toolName, first.reason].filter(Boolean).join(' — ')
    approvalEl.hidden = false
    approvalEl.title = title
    const more = state.approvals.length > 1 ? `（还有 ${state.approvals.length - 1} 个待处理）` : ''
    approveBtn.title = title + more
    denyBtn.title = title + more
  }
  function answerApproval(outcome) {
    const first = state.approvals[0]
    if (!first) return
    api.answerApproval(first.id, outcome)
    state.approvals = state.approvals.filter((approval) => approval.id !== first.id)
    renderApprovals()
  }
  approveBtn.addEventListener('click', () => answerApproval('allowed-once'))
  denyBtn.addEventListener('click', () => answerApproval('rejected'))

  function applyBubbleText() {
    const snapshot = state.snapshot
    const feedbackActive = feedbackEl.hidden === false
    if (feedbackActive) {
      thinkEl.hidden = true
      bubbleEl.hidden = true
      return
    }
    const thinking = (snapshot?.thinking ?? '').trim()
    if (thinking) {
      thinkEl.hidden = false
      bubbleEl.hidden = true
      thinkTitleEl.textContent = snapshot?.sessionTitle || '新会话'
      thinkTitleEl.title = snapshot?.sessionTitle || ''
      thinkTextEl.textContent = thinking
      thinkBodyEl.scrollTop = thinkBodyEl.scrollHeight
      return
    }
    thinkEl.hidden = true
    const bubble = snapshot?.bubble ?? ''
    if (bubble) {
      bubbleEl.hidden = false
      bubbleEl.textContent = bubble
      const size = snapshot?.display?.size ?? 160
      const scale = snapshot?.display?.bubbleScale ?? 1
      bubbleEl.style.fontSize = `${Math.max(10, Math.min(24, 12 * (size / 160) * scale))}px`
    } else {
      bubbleEl.hidden = true
    }
  }
  function setFeedback(text) {
    if (!text) return
    state.feedbackText = text
    feedbackEl.textContent = text
    feedbackEl.hidden = false
    if (state.feedbackTimer !== null) clearTimeout(state.feedbackTimer)
    state.feedbackTimer = setTimeout(() => {
      state.feedbackTimer = null
      feedbackEl.hidden = true
      applyBubbleText()
    }, FEEDBACK_MS)
    applyBubbleText()
  }

  // ---------------------------------------------------------------- state
  function petFor(id) {
    return state.pets.find((pet) => pet.id === id) ?? state.pets[0] ?? null
  }
  function applySnapshot(snapshot) {
    if (!snapshot) return
    const previousId = state.def?.id
    state.snapshot = snapshot
    state.def = petFor(snapshot.pet?.id)
    if (state.def?.id !== previousId) {
      state.look = null
      state.planKey = ''
    }
    applyDisplay(snapshot.display)
    syncPet()
    applyBubbleText()
    setPlan()
    if (!state.shownSent && state.def) {
      state.shownSent = true
      requestAnimationFrame(() => api.shown())
    }
  }
  function onHostMessage(message) {
    if (!message || typeof message !== 'object') return
    if (message.type === 'hello') {
      state.pets = Array.isArray(message.pets) ? message.pets : []
      applySnapshot(message.state)
    } else if (message.type === 'state') {
      applySnapshot(message.state)
    } else if (message.type === 'interact-result') {
      const kind = state.interactions.get(message.id)
      state.interactions.delete(message.id)
      if (message.message) setFeedback(message.message)
      else if (!message.ok && message.error === 'no-treats' && kind === 'feed') setFeedback('没有小鱼干了')
    } else if (message.type === 'approvals') {
      state.approvals = Array.isArray(message.approvals) ? message.approvals : []
      renderApprovals()
    }
  }

  // --------------------------------------------------------------- pointer
  function insideRect(rect, x, y) {
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  }
  function insidePetPoint(x, y) {
    return insideRect(petEl.getBoundingClientRect(), x, y)
  }
  function insidePet(event) {
    return insidePetPoint(event.clientX, event.clientY)
  }
  function insideApprovalPoint(x, y) {
    if (approvalEl.hidden) return false
    return insideRect(approvalEl.getBoundingClientRect(), x, y)
  }
  function insideApproval(event) {
    return insideApprovalPoint(event.clientX, event.clientY)
  }
  function setHovered(value) {
    if (state.hovered === value) return
    state.hovered = value
    setPlan()
  }
  function setIgnoreMouse(ignore) {
    if (state.ignoreMouse === ignore) return
    state.ignoreMouse = ignore
    api.setIgnoreMouse(ignore)
  }
  function clearLook() {
    if (state.lookTimer !== null) { clearTimeout(state.lookTimer); state.lookTimer = null }
    if (state.look !== null) {
      state.look = null
      setPlan()
    }
  }
  function updateLookAt(clientX, clientY) {
    if (!state.def) return
    const rect = petEl.getBoundingClientRect()
    const look = pickLook(state.def, clientX - (rect.left + rect.width / 2), clientY - (rect.top + rect.height / 2))
    state.look = look
    if (state.lookTimer !== null) clearTimeout(state.lookTimer)
    state.lookTimer = setTimeout(() => {
      state.lookTimer = null
      state.look = null
      setPlan()
    }, LOOK_IDLE_MS)
    if (lookActive()) {
      clearTimer()
      state.planKey = ''
      paint(look.row, look.col)
    }
  }
  function updateLook(event) {
    updateLookAt(event.clientX, event.clientY)
  }
  function interact(kind) {
    const id = `${Date.now()}-${++state.interactionSeq}`
    state.interactions.set(id, kind)
    api.interact(id, kind)
  }
  function endPointer(event, cancelled) {
    const pointer = state.pointer
    state.pointer = null
    if (!pointer) return
    try { document.documentElement.releasePointerCapture(pointer.id) } catch { /* ignore */ }
    if (pointer.dragging) {
      api.dragEnd()
      const inPet = !cancelled && insidePet(event)
      setHovered(inPet)
      setIgnoreMouse(!(inPet || insideApproval(event)))
    } else if (!cancelled) {
      interact('pet')
    }
  }

  window.addEventListener('mousemove', (event) => {
    if (!state.def) return
    updateLook(event)
    if (state.pointer?.dragging) return
    const inPet = insidePet(event)
    setHovered(inPet)
    setIgnoreMouse(!(inPet || insideApproval(event)))
  })
  document.documentElement.addEventListener('mouseleave', () => {
    if (state.pointer?.dragging) return
    setHovered(false)
    setIgnoreMouse(true)
  })
  window.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !state.def || !insidePet(event)) return
    state.pointer = { id: event.pointerId, startX: event.screenX, startY: event.screenY, dragging: false }
    try { document.documentElement.setPointerCapture(event.pointerId) } catch { /* ignore */ }
    event.preventDefault()
  })
  window.addEventListener('pointermove', (event) => {
    const pointer = state.pointer
    if (!pointer) return
    const dx = event.screenX - pointer.startX
    const dy = event.screenY - pointer.startY
    if (!pointer.dragging && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      pointer.dragging = true
      api.dragStart(event.screenX, event.screenY)
    }
    if (pointer.dragging) {
      setIgnoreMouse(false)
      api.dragMove(event.screenX, event.screenY)
    }
  })
  window.addEventListener('pointerup', (event) => endPointer(event, false))
  window.addEventListener('pointercancel', (event) => endPointer(event, true))

  api.onMessage(onHostMessage)
  api.onCursor((point) => {
    if (!point || state.pointer?.dragging) return
    const x = Number(point.clientX)
    const y = Number(point.clientY)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    updateLookAt(x, y)
    const inPet = insidePetPoint(x, y)
    setHovered(inPet)
    setIgnoreMouse(!(inPet || insideApprovalPoint(x, y)))
  })
  api.pageReady()
})()
