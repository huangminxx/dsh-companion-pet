import type { PetAnimation, PetAnimationDef, PetDefinitionView } from '../types.js'

export interface ScaledCell { w: number; h: number }

/** display.size is the pet height; width follows the cell aspect ratio. */
export function scaledCellSize(cellWidth: number, cellHeight: number, size: number): ScaledCell {
  const scale = size / cellHeight
  return { w: Math.max(1, Math.round(cellWidth * scale)), h: Math.max(1, Math.round(cellHeight * scale)) }
}

export interface FramePosition { x: number; y: number }

/** Pixel (negative background-position) coordinates for one cell. */
export function framePosition(cellWidth: number, cellHeight: number, size: number, row: number, col: number): FramePosition {
  const { w, h } = scaledCellSize(cellWidth, cellHeight, size)
  return { x: -col * w, y: -row * h }
}

/** Pixel background-size for the full atlas. */
export function atlasSize(cellWidth: number, cellHeight: number, size: number, columns: number, atlasRows: number): ScaledCell {
  const { w, h } = scaledCellSize(cellWidth, cellHeight, size)
  return { w: w * columns, h: h * atlasRows }
}

/** Codex original percentage formula: col/(columns-1)*100%, row/(rows-1)*100%. */
export function codexBackgroundPosition(col: number, row: number, columns: number, rows: number): string {
  const x = columns <= 1 ? 0 : (col / (columns - 1)) * 100
  const y = rows <= 1 ? 0 : (row / (rows - 1)) * 100
  return `${x}% ${y}%`
}

/** Truncate/pad a duration array to exactly `count` entries, cycling valid values. */
export function trimTrack(durations: readonly number[], count: number): number[] {
  const valid = durations.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
  if (valid.length === 0) return []
  const out: number[] = []
  for (let i = 0; i < count; i += 1) out.push(valid[i % valid.length] as number)
  return out
}

export interface LookFrame { dir: number; row: number; col: number }

export function pickLookFrame(dx: number, dy: number): LookFrame | null {
  if (Math.hypot(dx, dy) <= 1) return null
  const angle = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360
  const dir = Math.round(angle / 22.5) % 16
  return { dir, row: 9 + Math.floor(dir / 8), col: dir % 8 }
}

export const LOOK_ACTIVE_STATES: readonly PetAnimation[] = ['idle', 'running', 'waving']

export interface SpriteFrame { row: number; col: number; dur: number }
export interface FramePlan { frames: SpriteFrame[]; loopStart: number | null }

export function animFrames(def: PetDefinitionView, animation: PetAnimation): SpriteFrame[] {
  const a: PetAnimationDef | undefined = def.animations[animation]
  if (!a) return []
  const out: SpriteFrame[] = []
  for (let i = 0; i < a.frameCount; i += 1) {
    out.push({ row: a.row, col: i, dur: a.durationsMs[i] ?? a.durationsMs[a.durationsMs.length - 1] ?? 100 })
  }
  return out
}

/** Average gap between blinks while the pet waits (open-eye frames loop in between). */
export const WAITING_BLINK_INTERVAL_MS = 5000

/**
 * Waiting-state plan for pets whose waiting animation has closed-eye frames:
 * stay in the waiting pose, loop the open-eye frames and play the blink frames
 * roughly every WAITING_BLINK_INTERVAL_MS instead of falling back to idle.
 */
export function buildWaitingBlinkPlan(def: PetDefinitionView): FramePlan | null {
  const anim = animFrames(def, 'waiting')
  const blinkIdx = new Set((def.waitingBlinkFrames ?? []).filter((i) => i >= 0 && i < anim.length))
  if (blinkIdx.size === 0) return null
  const blink = anim.filter((_, i) => blinkIdx.has(i))
  const open = anim.filter((_, i) => !blinkIdx.has(i))
  if (open.length === 0 || blink.length === 0) return null
  const openMs = open.reduce((sum, f) => sum + f.dur, 0)
  const blinkMs = blink.reduce((sum, f) => sum + f.dur, 0)
  const repeats = Math.max(1, Math.round(Math.max(0, WAITING_BLINK_INTERVAL_MS - blinkMs) / Math.max(1, openMs)))
  const frames: SpriteFrame[] = []
  for (let r = 0; r < repeats; r += 1) frames.push(...open)
  frames.push(...blink)
  return { frames, loopStart: 0 }
}

/**
 * Codex v2 `b()` playback plan:
 *  - paused: [anim[0]], no loop
 *  - state idle: idleSlow looped
 *  - state waiting: occasional-blink loop when the pet has waiting blink frames
 *  - loop=true: the animation looped
 *  - otherwise: anim x3 then idleSlow looped
 */
export function buildFramePlan(def: PetDefinitionView, state: PetAnimation, paused: boolean, loop: boolean): FramePlan {
  const anim = animFrames(def, state)
  const idle = animFrames(def, 'idle').map((f, i) => ({ ...f, dur: def.idleSlowDurationsMs[i] ?? f.dur }))
  if (paused) return { frames: anim.length > 0 ? [anim[0] as SpriteFrame] : [], loopStart: null }
  if (state === 'idle') return { frames: idle, loopStart: 0 }
  if (state === 'waiting') {
    const waitingPlan = buildWaitingBlinkPlan(def)
    if (waitingPlan !== null) return waitingPlan
  }
  if (loop) return { frames: anim, loopStart: 0 }
  return { frames: [...anim, ...anim, ...anim, ...idle], loopStart: anim.length * 3 }
}
