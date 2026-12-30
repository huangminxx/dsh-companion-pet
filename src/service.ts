import { existsSync } from 'node:fs'
import { affinityView, tryFeed, tryPet, AFFINITY_MAX } from './affinity.js'
import { emptyProjectionRuntime, parseLegacyActivityStatus, projectAssistantStreamFrame, projectOfficialEvent, type ProjectionRuntime } from './event-projection.js'
import { clampDisplay, PET_NAME_MAX_LENGTH, type PetLedger, type PetPersist } from './persist.js'
import type { PetRegistry } from './registry.js'
import { PetStateMachine } from './state.js'
import { MAX_TREATS, onTurnCompleted, spendTreat } from './treats.js'
import type {
  ActivityPhase, PetActivityInput, PetAffinityView, PetDisplayConfig, PetInteractResult,
  PetSessionBubble, PetShellStatus, PetStateView,
} from './types.js'
import { isActivityPhase } from './types.js'

export const MAX_SESSION_BUBBLES = 12
export const MAX_PANEL_ACTIONS = 8
const MAX_BUBBLE_TEXT = 120
export const MAX_THINKING_CHARS = 4000
/** Keep the thinking bubble visible briefly after a very fast thinking phase ends. */
export const THINKING_LINGER_MS = 3000

function reasoningFromStream(stream: unknown): string {
  if (!Array.isArray(stream)) return ''
  let out = ''
  for (const rec of stream as any[]) {
    if (rec?.type === 'reasoning-chunks' && Array.isArray(rec.texts)) out += rec.texts.join('')
    else if (rec?.type === 'chunk' && rec.chunk?.type === 'reasoning-delta' && typeof rec.chunk.text === 'string') out += rec.chunk.text
  }
  return out
}

interface SessionActivity {
  sessionId: string
  machine: PetStateMachine
  runtime: ProjectionRuntime
  lastInput?: PetActivityInput
  whisper?: string
  thinking: string
  thinkingAt?: number
  updatedAt: number
}

export interface PetServiceConfig {
  enabled?: boolean
  visible?: boolean
  size?: number
  right?: number
  bottom?: number
  bubbleScale?: number
  petId?: string
  surface?: PetDisplayConfig['surface']
  opacity?: number
}

export interface PanelAction {
  id: string
  label: string
  onSelect?: () => void
}

export interface PetServiceOptions {
  registry: PetRegistry
  ledger: PetLedger
  config?: PetServiceConfig
  now?: () => number
  /** Optional lookup for the title service (ctx.get('sessionTitle')) of the Host. */
  getSessionTitle?: (session: any) => string | undefined
}

export class PetService {
  readonly registry: PetRegistry
  readonly ledger: PetLedger
  readonly diagnostics: string[] = []
  enabled: boolean
  private persist: PetPersist
  private readonly now: () => number
  private readonly machine = new PetStateMachine({}, () => this.now())
  private readonly sessionActivity = new Map<string, SessionActivity>()
  private readonly sessionTitles = new Map<string, string>()
  private displaySessionId: string | undefined
  private shellStatus: PetShellStatus | undefined
  private readonly panelActions: PanelAction[] = []
  private announcement: { text: string; until?: number } | undefined
  private turnCounter = 0
  private readonly getSessionTitle: ((session: any) => string | undefined) | undefined

  constructor(opts: PetServiceOptions) {
    this.registry = opts.registry
    this.ledger = opts.ledger
    this.now = opts.now ?? Date.now
    this.getSessionTitle = opts.getSessionTitle
    this.enabled = opts.config?.enabled !== false
    const existed = existsSync(this.ledger.file)
    this.persist = this.ledger.read()
    if (!existed) {
      this.persist.display = clampDisplay({
        visible: opts.config?.visible ?? this.persist.display.visible,
        size: opts.config?.size ?? this.persist.display.size,
        right: opts.config?.right ?? this.persist.display.right,
        bottom: opts.config?.bottom ?? this.persist.display.bottom,
        bubbleScale: opts.config?.bubbleScale ?? this.persist.display.bubbleScale,
        surface: opts.config?.surface ?? this.persist.display.surface,
        opacity: opts.config?.opacity ?? this.persist.display.opacity,
      })
      if (opts.config?.petId) this.persist.petId = opts.config.petId
    }
  }

  private save(): void {
    try { this.ledger.write(this.persist) } catch (err) { this.diagnostics.push(`persist write failed: ${String(err)}`) }
  }

  /** Called by the desktop shell supervisor; surfaced in state.shell. */
  setShellStatus(status: PetShellStatus | undefined): void {
    this.shellStatus = status ? { ...status } : undefined
  }

  private currentPet() {
    return this.registry.get(this.persist.petId) ?? this.registry.list()[0]
  }

  pets() { return this.registry.list() }

  state(currentSessionId?: string): PetStateView {
    const now = this.now()
    const chosenId = currentSessionId && this.sessionActivity.has(currentSessionId)
      ? currentSessionId
      : this.displaySessionId && this.sessionActivity.has(this.displaySessionId)
        ? this.displaySessionId
        : undefined
    const snap = chosenId
      ? this.sessionActivity.get(chosenId)!.machine.render()
      : this.machine.render()
    const chosenActivity = chosenId ? this.sessionActivity.get(chosenId) : undefined
    const pet = this.currentPet()
    const petId = pet?.id ?? this.persist.petId
    const sessions: PetSessionBubble[] = []
    for (const [id, a] of this.sessionActivity) {
      const s = a.machine.render()
      const showThinking = !!a.thinking
        && (s.phase === 'thinking' || (a.thinkingAt !== undefined && now - a.thinkingAt < THINKING_LINGER_MS))
      // Only sessions that are actually live right now count: a non-idle
      // animation, a visible bubble, or lingering thinking. Settled done/failed
      // and idle sessions (which keep sessionActive=true until disposed) must
      // not leave a permanent "+N" badge.
      if (s.animation === 'idle' && s.bubble === undefined && !showThinking) continue
      sessions.push({
        sessionId: id,
        animation: s.animation,
        bubble: (s.bubble ?? '').slice(0, MAX_BUBBLE_TEXT),
        phase: s.phase,
        ...(a.whisper ? { whisper: a.whisper } : {}),
        ...(showThinking ? { thinking: a.thinking.slice(-MAX_THINKING_CHARS) } : {}),
        ...(this.sessionTitles.get(id) ? { sessionTitle: this.sessionTitles.get(id) } : {}),
      })
      if (sessions.length >= MAX_SESSION_BUBBLES) break
    }
    const showChosenThinking = !!chosenActivity?.thinking
      && (snap.phase === 'thinking' || (chosenActivity.thinkingAt !== undefined && now - chosenActivity.thinkingAt < THINKING_LINGER_MS))
    const view: PetStateView = {
      animation: snap.animation,
      phase: snap.phase,
      ...(chosenId ? { sessionId: chosenId } : {}),
      ...(snap.bubble === undefined ? {} : { bubble: snap.bubble.slice(0, MAX_BUBBLE_TEXT) }),
      ...(showChosenThinking ? { thinking: chosenActivity.thinking.slice(-MAX_THINKING_CHARS) } : {}),
      ...(chosenId && this.sessionTitles.get(chosenId) ? { sessionTitle: this.sessionTitles.get(chosenId) } : {}),
      sessionActive: snap.sessionActive,
      ...(sessions.length > 0 ? { sessions } : {}),
      ...(this.shellStatus ? { shell: { ...this.shellStatus } } : {}),
      affinity: affinityView(this.persist.affinity, now),
      display: { ...this.persist.display },
      pet: { id: petId, displayName: pet?.displayName ?? petId, description: pet?.description ?? '' },
      name: this.persist.names[petId] ?? pet?.displayName ?? petId,
      ...(this.persist.skins[petId] ? { skin: this.persist.skins[petId] } : {}),
      treats: { stocked: this.persist.treats.treats, max: MAX_TREATS },
      statusBubbles: 'on',
      panelActions: this.panelActions.map((p) => ({ id: p.id, label: p.label })),
      ...(this.announcement && (this.announcement.until === undefined || now < this.announcement.until)
        ? { announcement: this.announcement } : {}),
      enabled: this.enabled,
    }
    return view
  }

  private getActivity(sessionId: string): SessionActivity {
    let a = this.sessionActivity.get(sessionId)
    if (!a) {
      a = { sessionId, machine: new PetStateMachine({}, () => this.now()), runtime: emptyProjectionRuntime(), thinking: '', updatedAt: this.now() }
      this.sessionActivity.set(sessionId, a)
    }
    return a
  }

  applyActivity(sessionId: string, input: PetActivityInput, whisper?: string): void {
    if (!this.enabled) return
    const a = this.getActivity(sessionId)
    a.lastInput = input
    a.updatedAt = this.now()
    a.machine.onActivityStatus(input)
    a.machine.onSessionActive()
    if (whisper !== undefined) a.whisper = whisper
    // LRU: re-insert so the most recent is at the end.
    this.sessionActivity.delete(sessionId)
    this.sessionActivity.set(sessionId, a)
    while (this.sessionActivity.size > MAX_SESSION_BUBBLES) {
      const oldest = this.sessionActivity.keys().next().value
      if (oldest === undefined) break
      this.sessionActivity.delete(oldest)
    }
    this.displaySessionId = sessionId
    this.machine.onActivityStatus(input)
    this.machine.onSessionActive()
    if (input.phase === 'done') this.recordTurn()
  }

  private recordTurn(): void {
    this.turnCounter += 1
    this.persist.affinity.turns += 1
    this.persist.affinity.points = Math.min(AFFINITY_MAX, this.persist.affinity.points + 1)
    onTurnCompleted(this.persist.treats, this.now())
    this.save()
  }

  onSessionEvent(session: any, event: any): void {
    if (!this.enabled || !event || typeof event.type !== 'string') return
    const sessionId = session?.id ?? session?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) return
    if (session?.header?.origin === 'subagent') return
    if (event.type === 'session/title' && typeof event.data?.title === 'string' && event.data.title) {
      this.sessionTitles.set(sessionId, event.data.title)
    } else if (this.getSessionTitle) {
      try {
        const title = this.getSessionTitle(session)
        if (typeof title === 'string' && title) this.sessionTitles.set(sessionId, title)
      } catch { /* optional lookup */ }
    }
    if (event.type === 'activity/status') {
      const input = parseLegacyActivityStatus(event.data)
      if (input) this.applyActivity(sessionId, input)
      return
    }
    const a = this.getActivity(sessionId)
    if (event.type === 'turn/start') { a.thinking = ''; a.thinkingAt = undefined }
    if ((event.type === 'assistant/attempt' || event.type === 'assistant/message') && event.data?.stream) {
      const streamReasoning = reasoningFromStream(event.data.stream)
      if (streamReasoning) { a.thinking = streamReasoning.slice(-MAX_THINKING_CHARS); a.thinkingAt = this.now() }
    }
    const input = projectOfficialEvent(event, a.runtime)
    if (input) this.applyActivity(sessionId, input)
  }

  onAssistantStream(payload: any): void {
    if (!this.enabled) return
    if (payload?.agent?.session?.header?.origin === 'subagent') return
    const sessionId = payload?.agent?.session?.id ?? payload?.agent?.sessionId ?? payload?.agent?.id
    if (typeof sessionId !== 'string') return
    const frame = payload?.frame
    const a = this.getActivity(sessionId)
    if (frame?.type === 'start') a.thinking = ''
    if (frame?.type === 'chunk' && frame.chunk?.type === 'reasoning-delta' && typeof frame.chunk.text === 'string') {
      a.thinking = (a.thinking + frame.chunk.text).slice(-MAX_THINKING_CHARS)
      a.thinkingAt = this.now()
    }
    const input = projectAssistantStreamFrame(frame)
    if (input) this.applyActivity(sessionId, input)
  }

  onSessionDisposed(session: any): void {
    const id = typeof session === 'string' ? session : (session?.id ?? session?.sessionId)
    if (typeof id !== 'string') return
    this.sessionActivity.delete(id)
    this.sessionTitles.delete(id)
    if (this.displaySessionId === id) {
      const last = [...this.sessionActivity.keys()].pop()
      if (last) {
        this.displaySessionId = last
        const a = this.sessionActivity.get(last)!
        if (a.lastInput) this.machine.onActivityStatus(a.lastInput)
        this.machine.onSessionActive()
      } else {
        this.displaySessionId = undefined
        this.machine.onSessionDisposed()
      }
    }
  }

  interact(kind: 'pet' | 'feed'): PetInteractResult {
    const now = this.now()
    if (kind !== 'pet' && kind !== 'feed') {
      return { ok: false, kind: 'pet', accepted: false, points: this.persist.affinity.points, affinity: affinityView(this.persist.affinity, now), treats: { stocked: this.persist.treats.treats, max: MAX_TREATS }, error: 'bad-request' }
    }
    if (kind === 'feed' && this.persist.treats.treats <= 0) {
      this.persist.affinity.feedRejects += 1
      this.save()
      return { ok: false, kind, accepted: false, points: this.persist.affinity.points, affinity: affinityView(this.persist.affinity, now), treats: { stocked: this.persist.treats.treats, max: MAX_TREATS }, error: 'no-treats' }
    }
    const verdict = kind === 'pet' ? tryPet(this.persist.affinity, now) : tryFeed(this.persist.affinity, now)
    if (verdict === 'cooldown') {
      this.save()
      return { ok: false, kind, accepted: false, points: this.persist.affinity.points, affinity: affinityView(this.persist.affinity, now), treats: { stocked: this.persist.treats.treats, max: MAX_TREATS }, error: 'cooldown', message: '还在冷却中～' }
    }
    if (kind === 'feed') spendTreat(this.persist.treats)
    this.save()
    return { ok: true, kind, accepted: true, points: this.persist.affinity.points, affinity: affinityView(this.persist.affinity, now), treats: { stocked: this.persist.treats.treats, max: MAX_TREATS }, message: kind === 'pet' ? '摸摸头～' : '小鱼干真香～' }
  }

  setVisible(visible: boolean): { ok: true; display: PetDisplayConfig } {
    this.persist.display.visible = !!visible
    this.save()
    return { ok: true, display: { ...this.persist.display } }
  }

  setConfig(patch: Partial<PetDisplayConfig>): { ok: true; display: PetDisplayConfig } {
    this.persist.display = clampDisplay({ ...this.persist.display, ...patch }, this.persist.display)
    this.save()
    return { ok: true, display: { ...this.persist.display } }
  }

  setName(name: string): { ok: boolean; name?: string; error?: string } {
    const cleaned = typeof name === 'string' ? name.trim().slice(0, PET_NAME_MAX_LENGTH) : ''
    if (!cleaned) return { ok: false, error: 'empty-name' }
    const petId = this.currentPet()?.id ?? this.persist.petId
    this.persist.names[petId] = cleaned
    this.save()
    return { ok: true, name: cleaned }
  }

  setPetId(petId: string): { ok: boolean; petId?: string; error?: string } {
    if (!this.registry.get(petId)) return { ok: false, error: 'unknown-pet' }
    this.persist.petId = petId
    this.save()
    return { ok: true, petId }
  }

  setSkin(skin?: string): { ok: boolean; skin?: string } {
    const petId = this.currentPet()?.id ?? this.persist.petId
    if (skin) this.persist.skins[petId] = skin
    else delete this.persist.skins[petId]
    this.save()
    return { ok: true, skin }
  }

  registerPanelAction(action: PanelAction): () => void {
    if (this.panelActions.length >= MAX_PANEL_ACTIONS) return () => {}
    this.panelActions.push(action)
    return () => {
      const i = this.panelActions.indexOf(action)
      if (i >= 0) this.panelActions.splice(i, 1)
    }
  }

  panelAction(id: string): { ok: boolean; error?: string } {
    const a = this.panelActions.find((p) => p.id === id)
    if (!a) return { ok: false, error: 'unknown-action' }
    try { a.onSelect?.() } catch { /* ignore */ }
    return { ok: true }
  }

  announce(text: string, opts: { until?: number } = {}): void {
    this.announcement = { text, ...(opts.until === undefined ? {} : { until: opts.until }) }
  }

  diagnosticsView(): { ok: true; diagnostics: unknown[]; registry: string[] } {
    return {
      ok: true,
      diagnostics: this.registry.diagnostics,
      registry: this.registry.list().map((d) => d.id),
    }
  }

  dispose(): void {
    this.sessionActivity.clear()
  }
}
