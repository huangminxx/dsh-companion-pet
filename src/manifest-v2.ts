import type { ActivityPhase, PetAnimation, PetDiagnostic } from './types.js'
import { ACTIVITY_PHASES, PET_ANIMATIONS } from './types.js'

export interface PetManifestV2Sprite2d {
  spritesheetPath: string
  cell?: { width: number; height: number }
  columns?: number
  spriteVersionNumber?: number
  frames?: number[]
  tracks?: Record<string, { durations?: number[]; loop?: boolean; fallback?: string }>
}

export interface PetManifestV2 {
  petManifestVersion: 2
  id: string
  displayName: string
  description?: string
  license: string
  renderer: 'sprite2d' | 'live2d' | 'frames2d'
  sprite2d?: PetManifestV2Sprite2d
  sequences?: Partial<Record<ActivityPhase, PetAnimation[]>>
  remarks?: Record<string, unknown>
  [key: string]: unknown
}

export interface ManifestValidationResult {
  ok: boolean
  value?: PetManifestV2
  diagnostics: PetDiagnostic[]
}

const ALLOWED_TOP = new Set([
  '$schema', 'petManifestVersion', 'id', 'displayName', 'description', 'version', 'author',
  'license', 'homepage', 'renderer', 'sprite2d', 'live2d', 'frames2d', 'sequences', 'remarks', 'gameplay',
])

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function validatePetManifestV2(input: unknown): ManifestValidationResult {
  const diagnostics: PetDiagnostic[] = []
  const fail = (code: string, message: string): ManifestValidationResult => {
    diagnostics.push({ level: 'error', code, message })
    return { ok: false, diagnostics }
  }
  if (!isRecord(input)) return fail('manifest-not-object', 'manifest must be a JSON object')
  for (const key of Object.keys(input)) {
    if (!ALLOWED_TOP.has(key)) return fail('manifest-unknown-field', `unknown field: ${key}`)
  }
  if (input.petManifestVersion !== 2) return fail('manifest-version', 'petManifestVersion must be 2')
  if (typeof input.id !== 'string' || !ID_RE.test(input.id)) return fail('manifest-id', 'id must be kebab-case')
  if (typeof input.displayName !== 'string' || input.displayName.length === 0) return fail('manifest-displayName', 'displayName is required')
  if (typeof input.license !== 'string' || input.license.length === 0) return fail('manifest-license', 'license is required')
  if (input.renderer !== 'sprite2d' && input.renderer !== 'live2d' && input.renderer !== 'frames2d') {
    return fail('manifest-renderer', `unknown renderer: ${String(input.renderer)}`)
  }
  if (input.renderer !== 'sprite2d') {
    return fail('manifest-renderer-unsupported', `renderer ${String(input.renderer)} is not implemented in v1`)
  }
  if (!isRecord(input.sprite2d)) return fail('manifest-sprite2d', 'sprite2d block is required for renderer sprite2d')
  const s = input.sprite2d
  if (typeof s.spritesheetPath !== 'string' || s.spritesheetPath.length === 0) {
    return fail('manifest-spritesheet', 'sprite2d.spritesheetPath is required')
  }
  if (s.columns !== undefined && (typeof s.columns !== 'number' || !Number.isInteger(s.columns) || s.columns < 1 || s.columns > 32)) {
    return fail('manifest-columns', 'sprite2d.columns must be an integer 1..32')
  }
  if (s.frames !== undefined) {
    if (!Array.isArray(s.frames) || (s.frames.length !== 9 && s.frames.length !== 11)
      || s.frames.some((n: unknown) => typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > (typeof s.columns === 'number' ? s.columns : 8))) {
      return fail('manifest-frames', 'sprite2d.frames must be 9 or 11 integers in 1..columns')
    }
  }

  const value = { ...(input as PetManifestV2) }

  // sequences/remarks are warn-and-drop.
  if (input.sequences !== undefined) {
    if (!isRecord(input.sequences)) {
      diagnostics.push({ level: 'warn', code: 'manifest-sequences-dropped', message: 'sequences is not an object; dropped' })
      delete value.sequences
    } else {
      const cleaned: Partial<Record<ActivityPhase, PetAnimation[]>> = {}
      for (const [phase, seq] of Object.entries(input.sequences)) {
        if (!(ACTIVITY_PHASES as readonly string[]).includes(phase) || !Array.isArray(seq) || seq.length < 5
          || seq.some((a) => !(PET_ANIMATIONS as readonly string[]).includes(a))) {
          diagnostics.push({ level: 'warn', code: 'manifest-sequence-dropped', message: `sequence for ${phase} dropped` })
          continue
        }
        cleaned[phase as ActivityPhase] = seq as PetAnimation[]
      }
      value.sequences = cleaned
    }
  }
  return { ok: true, value, diagnostics }
}

export const ALLOWED_MANIFEST_V2_KEYS = [...ALLOWED_TOP]
