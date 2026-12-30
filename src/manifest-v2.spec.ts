import { describe, expect, it } from 'vitest'
import { validatePetManifestV2 } from './manifest-v2.js'

const good = {
  petManifestVersion: 2,
  id: 'whale-girl',
  displayName: 'Whale girl',
  license: 'MIT',
  renderer: 'sprite2d',
  sprite2d: { spritesheetPath: 'spritesheet.webp', frames: [6, 8, 8, 4, 5, 8, 6, 6, 6] },
}

describe('manifest-v2', () => {
  it('accepts a valid v2 manifest', () => {
    expect(validatePetManifestV2(good).ok).toBe(true)
  })

  it('rejects unknown fields and bad ids', () => {
    expect(validatePetManifestV2({ ...good, unknown: 1 }).ok).toBe(false)
    expect(validatePetManifestV2({ ...good, id: 'Bad ID' }).ok).toBe(false)
    expect(validatePetManifestV2({ ...good, license: undefined }).ok).toBe(false)
    expect(validatePetManifestV2({ ...good, renderer: 'weird' }).ok).toBe(false)
  })

  it('warn-and-drops bad sequences but keeps the pet', () => {
    const r = validatePetManifestV2({ ...good, sequences: { thinking: ['running', 'running'] } })
    expect(r.ok).toBe(true)
    expect(r.value!.sequences?.thinking).toBeUndefined()
    expect(r.diagnostics.some((d) => d.level === 'warn')).toBe(true)
  })
})
