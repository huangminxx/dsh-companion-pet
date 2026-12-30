import { describe, expect, it, vi } from 'vitest'
import { PetStore } from './pet-store.js'
import type { PetStateView } from '../types.js'

function state(animation: PetStateView['animation']): PetStateView {
  return {
    animation, phase: 'idle', sessionActive: false,
    affinity: { points: 0, rank: '幼鲸', rankIndex: 0, nextThreshold: 10, petCooldown: false, feedCooldown: false },
    display: { visible: true, size: 160, right: 24, bottom: 120, bubbleScale: 1 },
    pet: { id: 'codex', displayName: 'Codex', description: '' },
    name: 'Codex', treats: { stocked: 0, max: 20 }, enabled: true,
  }
}

describe('pet-store', () => {
  it('poll sets a ready snapshot and ignores stale responses', async () => {
    let release: (() => void) | undefined
    const first = new Promise<void>((r) => { release = r })
    let call = 0
    const fetchImpl = vi.fn(async () => {
      call += 1
      if (call === 1) { await first; return { ok: true, json: async () => state('running') } as any }
      return { ok: true, json: async () => state('idle') } as any
    })
    const store = new PetStore({ fetchImpl: fetchImpl as any })
    const p1 = store.poll()
    const p2 = store.poll()
    await p2
    release?.()
    await p1
    expect(store.getSnapshot().state?.animation).toBe('idle')
    expect(store.getSnapshot().status).toBe('ready')
  })

  it('failed poll keeps last snapshot', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => state('idle') }) as any)
    const store = new PetStore({ fetchImpl: fetchImpl as any })
    await store.poll()
    fetchImpl.mockRejectedValueOnce(new Error('x'))
    await store.poll()
    expect(store.getSnapshot().state?.animation).toBe('idle')
  })
})
