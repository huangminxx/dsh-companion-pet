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
    expect(clampDisplay({ size: 160 })).toMatchObject({ size: 160 })
    expect(getDshHome({ DSH_HOME: '/x' } as any)).toBe('/x')
  })
})
