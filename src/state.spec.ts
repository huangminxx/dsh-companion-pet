import { describe, expect, it } from 'vitest'
import { animationForPhase, PetStateMachine, rowOf, defaultPetStateConfig } from './state.js'
import { ACTIVITY_PHASES } from './types.js'

describe('state', () => {
  it('maps all seven phases to the documented animations', () => {
    expect(Object.fromEntries(ACTIVITY_PHASES.map((p) => [p, animationForPhase(p)]))).toEqual({
      idle: 'idle',
      waiting: 'waiting',
      thinking: 'running',
      tool: 'running-right',
      review: 'review',
      done: 'jumping',
      failed: 'failed',
    })
  })

  it('rowOf uses the fixed 9-row atlas order', () => {
    const rows = ['idle', 'running-right', 'running-left', 'waving', 'jumping', 'failed', 'waiting', 'running', 'review'] as const
    rows.forEach((a, i) => expect(rowOf(a)).toBe(i))
  })

  it('done stays jumping for 2399ms and settles to idle at 2400ms', () => {
    let now = 1000
    const m = new PetStateMachine({}, () => now)
    m.onActivityStatus({ phase: 'done', line: 'x' })
    m.onSessionActive()
    now = 1000 + 2399
    expect(m.render().animation).toBe('jumping')
    now = 1000 + 2400
    expect(m.render().animation).toBe('idle')
    expect(m.render().bubble).toBeUndefined()
  })

  it('failed settles after failureMs', () => {
    let now = 0
    const m = new PetStateMachine({}, () => now)
    m.onActivityStatus({ phase: 'failed' })
    now = defaultPetStateConfig.failureMs - 1
    expect(m.render().animation).toBe('failed')
    now = defaultPetStateConfig.failureMs
    expect(m.render().animation).toBe('idle')
  })

  it('bubble prefers phrase over line and clears after settle', () => {
    const m = new PetStateMachine({}, () => 0)
    m.onActivityStatus({ phase: 'thinking', line: 'line', phrase: 'phrase' })
    expect(m.render().bubble).toBe('phrase')
    m.onActivityStatus({ phase: 'thinking', line: 'line' })
    expect(m.render().bubble).toBe('line')
    m.onActivityStatus({ phase: 'idle', line: 'line' })
    expect(m.render().bubble).toBeUndefined()
  })

  it('onSessionDisposed resets to idle', () => {
    const m = new PetStateMachine({}, () => 0)
    m.onActivityStatus({ phase: 'tool', line: 'x' })
    m.onSessionActive()
    m.onSessionDisposed()
    const r = m.render()
    expect(r.phase).toBe('idle')
    expect(r.animation).toBe('idle')
    expect(r.sessionActive).toBe(false)
  })
})
