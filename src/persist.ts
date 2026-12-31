import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { PetDisplayConfig } from './types.js'

export const DISPLAY_SIZE_MIN = 32
export const DISPLAY_SIZE_MAX = 1024
export const DISPLAY_INSET_MAX = 10000
export const BUBBLE_SCALE_MIN = 0.5
export const BUBBLE_SCALE_MAX = 2
export const PET_NAME_MAX_LENGTH = 32
export const SHELL_OPACITY_MIN = 0.3
export const SHELL_OPACITY_MAX = 1
export const DISPLAY_POSITION_LIMIT = 100000

export const DEFAULT_DISPLAY: PetDisplayConfig = {
  visible: true, size: 160, right: 24, bottom: 120, bubbleScale: 1,
  // Desktop overlay is opt-in: stay inline (and download nothing) until the
  // user explicitly picks 'desktop' or 'both'.
  surface: 'inline', position: null, opacity: 1, hideOnFullscreen: false,
}

export interface PetAffinityRecord {
  points: number
  lastPetAt: number
  lastFeedAt: number
  pets: number
  feeds: number
  petRejects: number
  feedRejects: number
  turns: number
}

export interface PetTreatsRecord {
  treats: number
  lastTreatGrantAt: number
  turnsAtLastTreatGrant: number
}

export interface PetPersist {
  petId: string
  names: Record<string, string>
  skins: Record<string, string>
  affinity: PetAffinityRecord
  treats: PetTreatsRecord
  display: PetDisplayConfig
  gameplay: Record<string, unknown>
}

export function defaultPersist(): PetPersist {
  return {
    petId: 'codex',
    names: {},
    skins: {},
    affinity: { points: 0, lastPetAt: 0, lastFeedAt: 0, pets: 0, feeds: 0, petRejects: 0, feedRejects: 0, turns: 0 },
    treats: { treats: 0, lastTreatGrantAt: 0, turnsAtLastTreatGrant: 0 },
    display: { ...DEFAULT_DISPLAY },
    gameplay: {},
  }
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

const SURFACES = ['desktop', 'inline', 'both'] as const

function clampSurface(value: unknown, fallback: PetDisplayConfig['surface']): NonNullable<PetDisplayConfig['surface']> {
  // Legacy persisted value: 'auto' used to enable the desktop shell on DSH
  // Desktop automatically. It now means inline, so the Electron runtime is
  // only downloaded after an explicit opt-in.
  if (value === 'auto') return 'inline'
  if (typeof value === 'string' && (SURFACES as readonly string[]).includes(value)) {
    return value as NonNullable<PetDisplayConfig['surface']>
  }
  return fallback && fallback !== 'auto' ? fallback : 'inline'
}

function clampPosition(value: unknown, fallback: PetDisplayConfig['position']): { x: number; y: number } | null {
  if (value === undefined) return fallback ?? null
  if (value === null) return null
  if (typeof value !== 'object' || Array.isArray(value)) return fallback ?? null
  const v = value as Record<string, unknown>
  const x = num(v.x, NaN)
  const y = num(v.y, NaN)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return fallback ?? null
  const lim = DISPLAY_POSITION_LIMIT
  return { x: clamp(Math.round(x), -lim, lim), y: clamp(Math.round(y), -lim, lim) }
}

export function clampDisplay(input: Partial<PetDisplayConfig> | undefined, base: PetDisplayConfig = DEFAULT_DISPLAY): PetDisplayConfig {
  const d = input ?? {}
  return {
    visible: typeof d.visible === 'boolean' ? d.visible : base.visible,
    size: clamp(Math.round(num(d.size, base.size)), DISPLAY_SIZE_MIN, DISPLAY_SIZE_MAX),
    right: clamp(Math.round(num(d.right, base.right)), 0, DISPLAY_INSET_MAX),
    bottom: clamp(Math.round(num(d.bottom, base.bottom)), 0, DISPLAY_INSET_MAX),
    bubbleScale: clamp(num(d.bubbleScale, base.bubbleScale), BUBBLE_SCALE_MIN, BUBBLE_SCALE_MAX),
    surface: clampSurface(d.surface, base.surface),
    position: clampPosition(d.position, base.position),
    opacity: clamp(num(d.opacity, base.opacity ?? 1), SHELL_OPACITY_MIN, SHELL_OPACITY_MAX),
    hideOnFullscreen: typeof d.hideOnFullscreen === 'boolean' ? d.hideOnFullscreen : (base.hideOnFullscreen ?? false),
  }
}

export interface NormalizeResult {
  value: PetPersist
  diagnostics: string[]
}

/** Normalize arbitrary persisted JSON back into a safe PetPersist. Never throws. */
export function normalizePersist(raw: unknown): NormalizeResult {
  const diagnostics: string[] = []
  const value = defaultPersist()
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    diagnostics.push('companion-pet.json is not an object; using defaults')
    return { value, diagnostics }
  }
  const r = raw as Record<string, unknown>
  if (typeof r.petId === 'string' && r.petId.length > 0) value.petId = r.petId
  if (r.names && typeof r.names === 'object' && !Array.isArray(r.names)) {
    for (const [k, v] of Object.entries(r.names as Record<string, unknown>)) {
      if (typeof v === 'string' && v.length > 0) value.names[k] = v.slice(0, PET_NAME_MAX_LENGTH)
    }
  }
  if (typeof r.name === 'string' && r.name.length > 0) {
    // Old flat name migrates to the current pet's map entry.
    value.names[value.petId] = r.name.slice(0, PET_NAME_MAX_LENGTH)
    diagnostics.push('migrated flat name to names map')
  }
  if (r.skins && typeof r.skins === 'object' && !Array.isArray(r.skins)) {
    for (const [k, v] of Object.entries(r.skins as Record<string, unknown>)) if (typeof v === 'string') value.skins[k] = v
  }
  const a = r.affinity
  if (a && typeof a === 'object' && !Array.isArray(a)) {
    const ar = a as Record<string, unknown>
    value.affinity = {
      points: clamp(Math.floor(num(ar.points, 0)), 0, 999_999_999),
      lastPetAt: num(ar.lastPetAt, 0), lastFeedAt: num(ar.lastFeedAt, 0),
      pets: num(ar.pets, 0), feeds: num(ar.feeds, 0),
      petRejects: num(ar.petRejects, 0), feedRejects: num(ar.feedRejects, 0),
      turns: num(ar.turns, 0),
    }
  }
  const t = r.treats
  if (t && typeof t === 'object' && !Array.isArray(t)) {
    const tr = t as Record<string, unknown>
    value.treats = {
      treats: clamp(Math.floor(num(tr.treats, 0)), 0, 20),
      lastTreatGrantAt: num(tr.lastTreatGrantAt, 0),
      turnsAtLastTreatGrant: num(tr.turnsAtLastTreatGrant, 0),
    }
  }
  if (r.display && typeof r.display === 'object' && !Array.isArray(r.display)) {
    const rawDisplay = r.display as Partial<PetDisplayConfig>
    value.display = clampDisplay(rawDisplay)
    if (rawDisplay.surface === 'auto') {
      diagnostics.push("migrated legacy surface 'auto' to 'inline' (desktop overlay is now opt-in)")
    }
  }
  if (r.gameplay && typeof r.gameplay === 'object' && !Array.isArray(r.gameplay)) value.gameplay = r.gameplay as Record<string, unknown>
  return { value, diagnostics }
}

export function getDshHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

export class PetLedger {
  readonly home: string
  readonly file: string

  constructor(home: string = getDshHome()) {
    this.home = home
    this.file = path.join(home, 'companion-pet.json')
  }

  read(): PetPersist {
    try {
      const text = readFileSync(this.file, 'utf8')
      const parsed: unknown = JSON.parse(text)
      return normalizePersist(parsed).value
    } catch {
      return defaultPersist()
    }
  }

  write(value: PetPersist): void {
    mkdirSync(this.home, { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
    renameSync(tmp, this.file)
  }
}
