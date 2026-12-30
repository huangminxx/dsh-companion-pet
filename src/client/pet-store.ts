import type { PetDefinitionView, PetStateView } from '../types.js'
import { apiUrl } from './urls.js'

export interface PetFeedback {
  text: string
  until: number
}

export interface PetStoreSnapshot {
  status: 'loading' | 'ready' | 'error'
  state: PetStateView | null
  pets: PetDefinitionView[]
  feedback: PetFeedback | null
}

export const POLL_MS = 2000
export const FEEDBACK_MS = 2600

type Listener = () => void

function emptySnapshot(): PetStoreSnapshot {
  return { status: 'loading', state: null, pets: [], feedback: null }
}

/**
 * Polls /api/companion-pet/state every 2s with a monotonic sequence guard and
 * visibility-aware scheduling. Missing the network keeps the last snapshot.
 */
export class PetStore {
  private snapshot: PetStoreSnapshot = emptySnapshot()
  private listeners = new Set<Listener>()
  private seq = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private started = false
  private readonly fetchImpl: typeof fetch
  private readonly doc: Document | undefined

  constructor(opts: { fetchImpl?: typeof fetch; doc?: Document } = {}) {
    this.fetchImpl = opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : (undefined as unknown as typeof fetch))
    this.doc = opts.doc ?? (typeof document !== 'undefined' ? document : undefined)
  }

  getSnapshot = (): PetStoreSnapshot => this.snapshot
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(next: Partial<PetStoreSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...next }
    for (const l of this.listeners) l()
  }

  start(): void {
    if (this.started) return
    this.started = true
    void this.loadPets()
    this.schedule()
    this.doc?.addEventListener('visibilitychange', this.onVisibility)
  }

  stop(): void {
    this.started = false
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.doc?.removeEventListener('visibilitychange', this.onVisibility)
  }

  private onVisibility = (): void => {
    if (!this.started) return
    if (this.doc?.visibilityState === 'visible') { void this.poll(); this.schedule() }
    else if (this.timer !== null) { clearTimeout(this.timer); this.timer = null }
  }

  private schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.poll().finally(() => this.schedule()) }, POLL_MS)
  }

  async loadPets(): Promise<void> {
    try {
      const res = await this.fetchImpl(apiUrl('api/companion-pet/pets'), { cache: 'no-store' })
      if (res.ok) {
        const pets = await res.json() as PetDefinitionView[]
        this.emit({ pets })
      }
    } catch { /* keep previous */ }
  }

  async poll(): Promise<void> {
    const seq = ++this.seq
    try {
      const res = await this.fetchImpl(apiUrl('api/companion-pet/state'), { cache: 'no-store' })
      if (!res.ok) throw new Error(`http ${res.status}`)
      const state = await res.json() as PetStateView
      if (seq !== this.seq) return
      this.emit({ state, status: 'ready' })
    } catch {
      if (seq !== this.seq) return
      if (this.snapshot.state) this.emit({})
      else this.emit({ status: 'error' })
    }
  }

  showFeedback(text: string): void {
    const until = Date.now() + FEEDBACK_MS
    this.emit({ feedback: { text, until } })
    setTimeout(() => {
      if (this.snapshot.feedback?.until === until) this.emit({ feedback: null })
    }, FEEDBACK_MS)
  }

  async post(path: string, body: unknown): Promise<any> {
    try {
      const res = await this.fetchImpl(apiUrl(path), {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      })
      return await res.json()
    } catch { return { ok: false } }
  }

  async interact(kind: 'pet' | 'feed'): Promise<any> {
    const r = await this.post('api/companion-pet/interact', { kind })
    this.showFeedback(r?.message ?? (r?.accepted ? '' : r?.error ?? ''))
    void this.poll()
    return r
  }
}

export const petStore = new PetStore()
