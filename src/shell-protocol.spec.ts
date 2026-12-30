import { describe, expect, it } from 'vitest'
import { encodeShellLine, MAX_SHELL_LINE_BYTES, ShellLineDecoder, shellDisplayOf, shellStateOf } from './shell-protocol.js'
import type { PetStateView } from './types.js'

describe('shell protocol', () => {
  it('encodes a single JSON line and decodes split/chunked/CRLF input', () => {
    const messages: string[] = []
    const errors: string[] = []
    const decoder = new ShellLineDecoder((line) => messages.push(line), { onError: (message) => errors.push(message) })
    const line = encodeShellLine({ type: 'ping', t: 42 })
    expect(line.endsWith('\n')).toBe(true)
    expect(JSON.parse(line)).toEqual({ type: 'ping', t: 42 })
    decoder.push(line.slice(0, 5))
    decoder.push(line.slice(5) + '\r\n\n' + '{"type":"pong","t":1}\n')
    expect(messages).toEqual([JSON.stringify({ type: 'ping', t: 42 }), '{"type":"pong","t":1}'])
    expect(errors).toEqual([])
  })

  it('drops oversized and unterminated oversized lines', () => {
    const messages: string[] = []
    const errors: string[] = []
    const decoder = new ShellLineDecoder((line) => messages.push(line), { maxBytes: 20, onError: (message) => errors.push(message) })
    decoder.push(`${'x'.repeat(30)}\n`)
    decoder.push('{"type":"pong"}\n')
    expect(messages).toEqual(['{"type":"pong"}'])
    expect(errors.length).toBe(1)
    decoder.push('123456789012345678901234567890')
    expect(errors.length).toBe(2)
    expect(MAX_SHELL_LINE_BYTES).toBe(64 * 1024)
  })

  it('strips multi-session chatter from the shell state and normalizes display fields', () => {
    const state = {
      animation: 'idle', phase: 'idle', sessionActive: false,
      sessions: [{ sessionId: 's', animation: 'idle', bubble: '', phase: 'idle' }],
      panelActions: [{ id: 'p', label: 'P' }],
      affinity: { points: 0, rank: 'x', rankIndex: 0, nextThreshold: 1, petCooldown: false, feedCooldown: false },
      display: { visible: true, size: 160, right: 24, bottom: 120, bubbleScale: 1, surface: 'desktop', position: null, opacity: 0.7 },
      pet: { id: 'codex', displayName: 'Codex', description: '' },
      name: 'Codex', treats: { stocked: 0, max: 20 }, enabled: true,
    } as PetStateView
    const shellState = shellStateOf(state)
    expect('sessions' in shellState).toBe(false)
    expect('panelActions' in shellState).toBe(false)
    expect(shellState.display.surface).toBe('desktop')
    expect(shellDisplayOf(state.display)).toEqual({
      visible: true, size: 160, opacity: 0.7, position: null, hideOnFullscreen: false, surface: 'desktop',
    })
  })
})
