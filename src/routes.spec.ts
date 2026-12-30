import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PetRegistry } from './registry.js'
import { isValidAssetRelative, resolveAsset } from './routes.js'

const registry = new PetRegistry({ scanExternal: false })
const service = { registry } as unknown as Parameters<typeof resolveAsset>[0]

describe('asset route resolution', () => {
  it('serves a real codex spritesheet', () => {
    const url = '/companion-pet-assets/codex-pets/spritesheets/codex-spritesheet-v6.91d39be3b9.webp'
    const r = resolveAsset(service, url)
    expect(r?.contentType).toBe('image/webp')
    expect(basename(r!.file)).toBe('codex-spritesheet-v6.91d39be3b9.webp')
  })

  it('rejects traversal, encoded traversal, absolute paths and unknown extensions', () => {
    expect(isValidAssetRelative('../package.json')).toBe(false)
    expect(isValidAssetRelative('codex-pets/../package.json')).toBe(false)
    expect(resolveAsset(service, '/companion-pet-assets/codex-pets/..%2F..%2Fpackage.json')).toBeUndefined()
    expect(resolveAsset(service, '/companion-pet-assets/%2Fetc%2Fpasswd')).toBeUndefined()
    expect(resolveAsset(service, '/companion-pet-assets/codex-pets/spritesheets/codex-spritesheet-v6.91d39be3b9.exe')).toBeUndefined()
    expect(resolveAsset(service, '/companion-pet-assets/codex-pets/spritesheets/')).toBeUndefined()
    expect(resolveAsset(service, '/companion-pet-assets/nope/x.webp')).toBeUndefined()
  })

  it('returns a directory-unsafe path undefined', () => {
    expect(resolveAsset(service, '/companion-pet-assets/codex-pets/spritesheets')).toBeUndefined()
  })
})
