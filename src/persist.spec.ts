import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { clampDisplay, defaultPersist, normalizePersist, PetLedger, getDshHome } from './persist.js'

describe('persist', () => {
  it('missing file -> defaults; roundtrip works; corrupt json -> defaults', () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'cp-persist-'))
    const ledger = new PetLedger(home)
    expect(ledger.read()).toEqual(defaultPersist())
    const p = defaultPersist()
    p.petId = 'dewey'
    ledger.write(p)
    expect(ledger.read().petId).toBe('dewey')
    writeFileSync(ledger.file, '{bad json')
    expect(ledger.read()).toEqual(defaultPersist())
  })

  it('clamps display and migrates flat name', () => {
    const r = normalizePersist({ display: { size: 9999, right: -5, bubbleScale: 99 }, name: '小鲸' })
    expect(r.value.display.size).toBe(1024)
    expect(r.value.display.right).toBe(0)
    expect(r.value.display.bubbleScale).toBe(2)
    expect(r.value.names[r.value.petId]).toBe('小鲸')
    expect(r.diagnostics.length).toBeGreaterThan(0)
  })

  it('clampDisplay roundtrips and getDshHome prefers env', () => {
    expect(clampDisplay({ size: 160 })).toMatchObject({ size: 160, surface: 'inline', position: null, opacity: 1, hideOnFullscreen: false })
    expect(getDshHome({ DSH_HOME: '/x' } as any)).toBe('/x')
  })

  it('migrates legacy surface auto to inline (desktop overlay is opt-in)', () => {
    expect(clampDisplay({ surface: 'auto' })).toMatchObject({ surface: 'inline' })
    const r = normalizePersist({ display: { surface: 'auto' } })
    expect(r.value.display.surface).toBe('inline')
    expect(r.diagnostics.some((d) => d.includes("surface 'auto'"))).toBe(true)
  })

  it('clamps desktop shell display fields', () => {
    const d = clampDisplay({
      surface: 'desktop', position: { x: 12.6, y: -4.4 }, opacity: 0.1, hideOnFullscreen: true,
    })
    expect(d.surface).toBe('desktop')
    expect(d.position).toEqual({ x: 13, y: -4 })
    expect(d.opacity).toBe(0.3)
    expect(d.hideOnFullscreen).toBe(true)
    expect(clampDisplay({ surface: 'nonsense', position: { x: 1, y: NaN }, opacity: 5 }))
      .toMatchObject({ surface: 'inline', position: null, opacity: 1 })
    expect(clampDisplay({ surface: 'both', position: null, opacity: 0.8 })).toMatchObject({ surface: 'both', position: null, opacity: 0.8 })
  })
})
