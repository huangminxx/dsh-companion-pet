import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { defaultCodexPetsDir, loadCodexPets } from './codex-pets.js'
import { validatePetManifestV2 } from './manifest-v2.js'
import type {
  ActivityPhase, PetAnimation, PetAnimationDef, PetDefinitionView, PetDiagnostic, PetTrackDef,
} from './types.js'
import { ACTIVITY_PHASES, PET_ANIMATIONS } from './types.js'

export const DEFAULT_FRAME_COUNTS = [6, 8, 8, 4, 5, 8, 6, 6, 6]

export const DEFAULT_TRACK_PATTERNS: Record<PetAnimation, { durations: number[]; loop: boolean; fallback?: PetAnimation }> = {
  idle: { durations: [500, 500, 600, 500, 500, 600], loop: true },
  'running-right': { durations: [300, 300, 300, 300, 300, 300, 300, 400], loop: true },
  'running-left': { durations: [300, 300, 300, 300, 300, 300, 300, 400], loop: true },
  waving: { durations: [450, 450, 450, 450], loop: true },
  jumping: { durations: [400, 400, 400, 450, 450], loop: false, fallback: 'idle' },
  failed: { durations: [550, 550, 550, 600, 650, 700, 550, 550], loop: false, fallback: 'idle' },
  waiting: { durations: [550, 550, 600, 550, 550, 600], loop: true },
  running: { durations: [330, 330, 330, 330, 330, 400], loop: true },
  review: { durations: [650, 650, 650, 650, 650, 650], loop: true },
}

const ANIMATION_ROW: Record<PetAnimation, number> = {
  idle: 0, 'running-right': 1, 'running-left': 2, waving: 3, jumping: 4,
  failed: 5, waiting: 6, running: 7, review: 8,
}

export function normalizeDurations(durations: readonly number[] | undefined, count: number): number[] {
  const usable = (durations ?? []).filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
  if (usable.length === 0) return []
  const out: number[] = []
  for (let i = 0; i < count; i += 1) out.push(usable[i % usable.length] as number)
  return out
}

function defaultAnimations(frames: number[]): Record<PetAnimation, PetAnimationDef> {
  const out = {} as Record<PetAnimation, PetAnimationDef>
  for (const anim of PET_ANIMATIONS) {
    const row = ANIMATION_ROW[anim]
    const frameCount = Math.max(1, Math.min(frames[row] ?? DEFAULT_FRAME_COUNTS[row] ?? 1, 8))
    out[anim] = {
      row,
      frameCount,
      durationsMs: normalizeDurations(DEFAULT_TRACK_PATTERNS[anim].durations, frameCount),
    }
  }
  return out
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : undefined
}

interface ParsedManifest {
  definition?: Omit<PetDefinitionView, 'spritesheetUrl' | 'previewUrl' | 'builtin'>
  spritesheetRelative?: string
  diagnostics: PetDiagnostic[]
}

/** Parse a v1 / v2 pet.json at `manifestPath` (strict v2, lenient v1). */
export function parsePetManifest(manifestPath: string): ParsedManifest {
  const diagnostics: PetDiagnostic[] = []
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (err) {
    return { diagnostics: [{ level: 'error', code: 'manifest-unreadable', message: String(err), path: manifestPath }] }
  }
  const dir = path.dirname(manifestPath)
  const rec = asRecord(raw)
  if (!rec) return { diagnostics: [{ level: 'error', code: 'manifest-not-object', message: 'manifest is not an object', path: manifestPath }] }
  let id: string
  let displayName: string
  let description = ''
  let frames: number[]
  let animations: Record<PetAnimation, PetAnimationDef>
  let columns = 8
  let atlasRows = 9
  let cell = { width: 192, height: 208 }
  let spritesheetPath: string

  if (rec.petManifestVersion === 2) {
    const result = validatePetManifestV2(rec)
    diagnostics.push(...result.diagnostics)
    if (!result.ok || !result.value) return { diagnostics }
    const v = result.value
    id = v.id
    displayName = v.displayName
    description = v.description ?? ''
    const s = v.sprite2d!
    spritesheetPath = s.spritesheetPath
    columns = s.columns ?? 8
    atlasRows = s.spriteVersionNumber === 2 ? 11 : 9
    cell = s.cell ?? { width: 192, height: 208 }
    frames = s.frames ?? DEFAULT_FRAME_COUNTS
    animations = defaultAnimations(frames)
    if (s.tracks) {
      for (const anim of PET_ANIMATIONS) {
        const t = asRecord(s.tracks[anim])
        if (!t) continue
        const count = Math.max(1, Math.min(frames[ANIMATION_ROW[anim]] ?? DEFAULT_FRAME_COUNTS[ANIMATION_ROW[anim]] ?? 1, 32))
        const d = Array.isArray(t.durations) ? (t.durations as number[]) : undefined
        const normalized = normalizeDurations(d, count)
        if (normalized.length > 0) animations[anim].durationsMs = normalized
      }
    }
  } else {
    // v1: flat manifest, lenient.
    if (typeof rec.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(rec.id)) {
      diagnostics.push({ level: 'error', code: 'manifest-id', message: 'invalid id', path: manifestPath })
      return { diagnostics }
    }
    if (typeof rec.displayName !== 'string') {
      diagnostics.push({ level: 'error', code: 'manifest-displayName', message: 'missing displayName', path: manifestPath })
      return { diagnostics }
    }
    id = rec.id
    displayName = rec.displayName
    description = typeof rec.description === 'string' ? rec.description : ''
    if (typeof rec.spritesheetPath !== 'string') {
      diagnostics.push({ level: 'error', code: 'manifest-spritesheet', message: 'missing spritesheetPath', path: manifestPath })
      return { diagnostics }
    }
    spritesheetPath = rec.spritesheetPath
    if (typeof rec.columns === 'number') columns = rec.columns
    if (rec.spriteVersionNumber === 2) atlasRows = 11
    const c = asRecord(rec.cell)
    if (c && typeof c.width === 'number' && typeof c.height === 'number') cell = { width: c.width, height: c.height }
    frames = Array.isArray(rec.frames) ? rec.frames as number[] : (atlasRows === 11 ? [...DEFAULT_FRAME_COUNTS, 8, 8] : DEFAULT_FRAME_COUNTS)
    animations = defaultAnimations(frames)
  }

  const sheet = path.resolve(dir, spritesheetPath)
  if (!existsSync(sheet)) {
    diagnostics.push({ level: 'warn', code: 'manifest-spritesheet-missing', message: `spritesheet not found: ${sheet}`, path: sheet })
  }
  return {
    definition: { id, displayName, description, renderer: 'sprite2d', cell, columns, atlasRows, frames, animations, idleSlowDurationsMs: animations.idle.durationsMs },
    spritesheetRelative: spritesheetPath,
    diagnostics,
  }
}

export interface PetRegistryOptions {
  codexPetsDir?: string
  dshHome?: string
  scanExternal?: boolean
}

export class PetRegistry {
  readonly definitions: PetDefinitionView[] = []
  readonly diagnostics: PetDiagnostic[] = []
  /** petId -> absolute directory containing its pet.json (user pets only). */
  private readonly userDirs = new Map<string, string>()
  assetsDir: string

  constructor(opts: PetRegistryOptions = {}) {
    this.assetsDir = opts.codexPetsDir ?? defaultCodexPetsDir()
    const loaded = loadCodexPets(this.assetsDir)
    this.diagnostics.push(...loaded.diagnostics)
    this.definitions.push(...loaded.definitions)
    if (opts.scanExternal !== false && opts.dshHome) {
      this.scanUserPets(path.join(opts.dshHome, 'pets'))
    }
  }

  private scanUserPets(petsDir: string): void {
    let names: string[]
    try {
      names = readdirSync(petsDir)
    } catch {
      return
    }
    for (const name of names) {
      const file = path.join(petsDir, name, 'pet.json')
      try {
        if (!statSync(file).isFile()) continue
      } catch { continue }
      const parsed = parsePetManifest(file)
      this.diagnostics.push(...parsed.diagnostics)
      if (!parsed.definition) continue
      const def = parsed.definition
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(def.id)) continue
      const rel = (parsed.spritesheetRelative ?? 'spritesheet.webp').split(path.sep).join('/')
      this.definitions.push({
        ...def,
        spritesheetUrl: `/companion-pet-assets/${def.id}/${rel}`,
        builtin: false,
      })
      this.userDirs.set(def.id, path.dirname(file))
    }
  }

  list(): PetDefinitionView[] { return this.definitions }
  get(id: string): PetDefinitionView | undefined { return this.definitions.find((d) => d.id === id) }
  get default(): PetDefinitionView | undefined { return this.definitions.find((d) => d.builtin) ?? this.definitions[0] }
  userDirOf(id: string): string | undefined { return this.userDirs.get(id) }
}

export function buildSequenceMap(raw: unknown): Partial<Record<ActivityPhase, PetAnimation[]>> | undefined {
  const rec = asRecord(raw)
  if (!rec) return undefined
  const out: Partial<Record<ActivityPhase, PetAnimation[]>> = {}
  for (const [k, v] of Object.entries(rec)) {
    if (!(ACTIVITY_PHASES as readonly string[]).includes(k) || !Array.isArray(v) || v.length < 5) continue
    if (v.some((a) => !(PET_ANIMATIONS as readonly string[]).includes(String(a)))) continue
    out[k as ActivityPhase] = v as PetAnimation[]
  }
  return out
}

export type { PetTrackDef }
