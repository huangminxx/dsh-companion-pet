import type { PetDefinitionView, PetDisplayConfig, PetStateView } from './types.js'

/** Line-delimited JSON protocol between the Host supervisor and the desktop shell. */
export const SHELL_PROTOCOL_VERSION = 1
export const MAX_SHELL_LINE_BYTES = 64 * 1024

export type ShellInteractKind = 'pet' | 'feed'

export interface ShellHello {
  type: 'hello'
  protocol: 1
  state: PetStateView
  pets: PetDefinitionView[]
}

export interface ShellStateMessage {
  type: 'state'
  state: PetStateView
}

export interface ShellApproval {
  id: string
  toolName?: string
  reason?: string
}

export interface ShellInteractResult {
  type: 'interact-result'
  id: string
  ok: boolean
  accepted?: boolean
  message?: string
  points?: number
  error?: string
}

export type HostToShell =
  | ShellHello
  | ShellStateMessage
  | ShellInteractResult
  | { type: 'approvals'; approvals: ShellApproval[] }
  | { type: 'ping'; t: number }
  | { type: 'shutdown' }

export type ShellToHost =
  | { type: 'ready'; protocol: 1 }
  | { type: 'pong'; t: number }
  | { type: 'interact'; id: string; kind: ShellInteractKind }
  | { type: 'answer-approval'; id: string; outcome: 'allowed-once' | 'rejected' }
  | { type: 'drag-end'; x: number; y: number }
  | { type: 'set-visible'; visible: boolean }
  | { type: 'log'; level: 'info' | 'warn' | 'error'; message: string }

export function encodeShellLine(message: HostToShell | ShellToHost): string {
  const json = JSON.stringify(message)
  if (Buffer.byteLength(json, 'utf8') > MAX_SHELL_LINE_BYTES) {
    throw new Error('shell message exceeds line limit')
  }
  return `${json}\n`
}

/**
 * Incremental decoder for newline-delimited messages. Emits only complete
 * lines, strips CR, ignores blank lines and drops (without throwing) any line
 * that is too long; bad JSON is reported through `onError` by the caller's
 * parser if it decodes there. This class intentionally does not JSON.parse.
 */
export class ShellLineDecoder {
  private buffer = ''

  constructor(
    private readonly onLine: (line: string) => void,
    private readonly options: { maxBytes?: number; onError?: (message: string) => void } = {},
  ) {}

  push(chunk: string | Buffer): void {
    this.buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
    for (;;) {
      const index = this.buffer.indexOf('\n')
      if (index < 0) break
      let line = this.buffer.slice(0, index)
      this.buffer = this.buffer.slice(index + 1)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      if (line.trim().length === 0) continue
      if (Buffer.byteLength(line, 'utf8') > (this.options.maxBytes ?? MAX_SHELL_LINE_BYTES)) {
        this.options.onError?.('shell line exceeds limit')
        continue
      }
      this.onLine(line)
    }
    if (Buffer.byteLength(this.buffer, 'utf8') > (this.options.maxBytes ?? MAX_SHELL_LINE_BYTES)) {
      this.buffer = ''
      this.options.onError?.('unterminated shell line exceeds limit')
    }
  }

  /** Feed a final non-newline-terminated chunk at stream end (defensive). */
  flush(): void {
    const line = this.buffer
    this.buffer = ''
    if (line.trim().length === 0) return
    if (Buffer.byteLength(line, 'utf8') > (this.options.maxBytes ?? MAX_SHELL_LINE_BYTES)) return
    this.onLine(line.endsWith('\r') ? line.slice(0, -1) : line)
  }
}

/** Build a shell-safe snapshot: drop multi-session chatter the shell does not render. */
export function shellStateOf(state: PetStateView): PetStateView {
  const { sessions: _sessions, panelActions: _panelActions, ...rest } = state
  return rest
}

export interface ShellWindowDisplay {
  visible: boolean
  size: number
  opacity: number
  position: { x: number; y: number } | null
  hideOnFullscreen: boolean
  surface: NonNullable<PetDisplayConfig['surface']>
}

export function shellDisplayOf(display: PetDisplayConfig): ShellWindowDisplay {
  return {
    visible: display.visible,
    size: display.size,
    opacity: display.opacity ?? 1,
    position: display.position ?? null,
    hideOnFullscreen: display.hideOnFullscreen ?? false,
    surface: display.surface ?? 'inline',
  }
}
