import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { defaultCodexPetsDir, loadCodexPets, verifyCodexPets } from './codex-pets.js'
import { buildFramePlan, codexBackgroundPosition, pickLookFrame, scaledCellSize } from './client/spritesheet.js'

const D = defaultCodexPetsDir()
const defs = loadCodexPets(D).definitions

function webpSize(file: string): { width: number; height: number } {
  const b = readFileSync(file).subarray(0, 32)
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  }
  if (b.subarray(12, 16).toString() === 'VP8X') {
    return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
  }
  if (b.subarray(12, 16).toString() === 'VP8L') {
    const x = b.readUInt32LE(21)
    return { width: (x & 0x3fff) + 1, height: ((x >> 14) & 0x3fff) + 1 }
  }
  throw new Error('unknown webp chunk')
}

describe('codex-pets assets', () => {
  it('loads ten built-ins in selector order (Dounai last)', () => {
    expect(defs.map((d) => d.id)).toEqual([
      'codex', 'dewey', 'fireball', 'hoots', 'rocky', 'seedy', 'stacky', 'bsod', 'null-signal', 'dounai',
    ])
    expect(defs.every((d) => d.builtin)).toBe(true)
    expect(defs[0]!.displayName).toBe('Codex')
    expect(defs[0]!.description).toBe('The original Codex companion.')
    expect(defs[9]!.displayName).toBe('Dounai')
    expect(defs[9]!.description).toBe('A fluffy cream cloud with a plumelike tail.')
    // Dounai uses the designer's V1.4+ head-turn look frames (rows 9-10);
    // all ten built-ins now expose look frames.
    expect(defs[9]!.look).toEqual({ rows: [9, 10], activeStates: ['idle', 'running', 'waving'] })
    expect(defs.every((d) => d.look !== undefined)).toBe(true)
  })

  it('all 20 hashes and sizes match (verifyCodexPets is clean)', () => {
    expect(verifyCodexPets(D)).toEqual([])
    const json = JSON.parse(readFileSync(path.join(D, 'codex-pets.json'), 'utf8'))
    for (const p of json.pets) {
      expect(createHash('sha256').update(readFileSync(path.join(D, p.spritesheet))).digest('hex')).toBe(p.spritesheetSha256)
      expect(createHash('sha256').update(readFileSync(path.join(D, p.preview))).digest('hex')).toBe(p.previewSha256)
    }
  })

  it('atlas geometry is 1536x2288 and previews are 1536x208', () => {
    for (const d of defs) {
      const sheet = webpSize(path.join(D, 'spritesheets', path.basename(d.spritesheetUrl)))
      expect(sheet).toEqual({ width: 1536, height: 2288 })
      expect(d.cell).toEqual({ width: 192, height: 208 })
      expect(d.columns).toBe(8)
      expect(d.atlasRows).toBe(11)
      expect(d.frames).toEqual([6, 8, 8, 4, 5, 8, 6, 6, 6, 8, 8])
    }
  })

  it('codex v2 durations match the 15.4 table exactly', () => {
    const c = defs[0]!
    expect(c.animations.idle.durationsMs).toEqual([280, 110, 110, 140, 140, 320])
    expect(c.animations['running-right'].durationsMs).toEqual([120, 120, 120, 120, 120, 120, 120, 220])
    expect(c.animations.waving.durationsMs).toEqual([140, 140, 140, 280])
    expect(c.animations.jumping.durationsMs).toEqual([140, 140, 140, 140, 280])
    expect(c.animations.failed.durationsMs).toEqual([140, 140, 140, 140, 140, 140, 140, 240])
    expect(c.animations.waiting.durationsMs).toEqual([150, 150, 150, 150, 150, 260])
    expect(c.animations.running.durationsMs).toEqual([120, 120, 120, 120, 120, 220])
    expect(c.animations.review.durationsMs).toEqual([150, 150, 150, 150, 150, 280])
    expect(c.idleSlowDurationsMs).toEqual([1680, 660, 660, 840, 840, 1920])
    // Dounai's idle blink (frames 1,2) uses a halved closed-eye duration (product tweak).
    const dounai = defs[9]!
    expect(dounai.idleSlowDurationsMs).toEqual([1680, 330, 330, 840, 840, 1920])
    expect(buildFramePlan(dounai, 'idle', false, false).frames.map((f) => f.dur)).toEqual(dounai.idleSlowDurationsMs)
  })

  it('applies per-pet animation duration overrides (Dounai V1.7 walking cadence)', () => {
    const dounai = defs[9]!
    expect(dounai.animations['running-right'].durationsMs).toEqual([160, 140, 130, 120, 120, 160, 150, 140])
    expect(dounai.animations['running-left'].durationsMs).toEqual([160, 140, 130, 120, 120, 160, 150, 140])
    // Other animations and pets keep the global Codex v2 defaults.
    expect(dounai.animations.waiting.durationsMs).toEqual([150, 150, 150, 150, 150, 260])
    expect(defs[0]!.animations['running-right'].durationsMs).toEqual([120, 120, 120, 120, 120, 120, 120, 220])
  })

  it('buildFramePlan implements idleSlow / 3x+idleSlow / loop / paused', () => {
    const c = defs[0]!
    expect(buildFramePlan(c, 'idle', false, false).frames.map((f) => f.dur)).toEqual(c.idleSlowDurationsMs)
    expect(buildFramePlan(c, 'idle', false, false).loopStart).toBe(0)
    const j = buildFramePlan(c, 'jumping', false, false)
    expect(j.frames.length).toBe(5 * 3 + 6)
    expect(j.loopStart).toBe(15)
    expect(j.frames.slice(0, 5).map((f) => f.dur)).toEqual([140, 140, 140, 140, 280])
    expect(j.frames.slice(15).map((f) => f.dur)).toEqual(c.idleSlowDurationsMs)
    expect(buildFramePlan(c, 'jumping', false, true).frames.length).toBe(5)
    expect(buildFramePlan(c, 'jumping', false, true).loopStart).toBe(0)
    expect(buildFramePlan(c, 'jumping', true, false).frames.length).toBe(1)
    expect(buildFramePlan(c, 'jumping', true, false).loopStart).toBeNull()
  })

  it('look formula and scaled cell math', () => {
    expect(pickLookFrame(0, -10)).toEqual({ dir: 0, row: 9, col: 0 })
    expect(pickLookFrame(10, 0)).toEqual({ dir: 4, row: 9, col: 4 })
    expect(pickLookFrame(0, 10)).toEqual({ dir: 8, row: 10, col: 0 })
    expect(pickLookFrame(-10, 0)).toEqual({ dir: 12, row: 10, col: 4 })
    expect(pickLookFrame(0, 0)).toBeNull()
    expect(scaledCellSize(192, 208, 160)).toEqual({ w: 148, h: 160 })
    expect(codexBackgroundPosition(4, 9, 8, 11)).toBe('57.14285714285714% 90%')
  })

  it('waiting with blink frames loops in place and blinks occasionally', () => {
    const dounai = defs[9]!
    expect(dounai.waitingBlinkFrames).toEqual([2, 3])
    const plan = buildFramePlan(dounai, 'waiting', false, false)
    expect(plan.loopStart).toBe(0)
    expect(plan.frames.every((f) => f.row === 6)).toBe(true)
    const cols = plan.frames.map((f) => f.col)
    const firstBlink = cols.indexOf(2)
    expect(firstBlink).toBeGreaterThan(0)
    expect(cols[firstBlink + 1]).toBe(3)
    const cycleMs = plan.frames.reduce((sum, f) => sum + f.dur, 0)
    expect(cycleMs).toBeGreaterThan(4000)
    expect(cycleMs).toBeLessThan(7000)
    // Pets without waiting blink frames keep the standard 3x + idleSlow plan.
    const hoots = defs[3]!
    expect(hoots.waitingBlinkFrames).toBeUndefined()
    expect(buildFramePlan(hoots, 'waiting', false, false).loopStart).toBe(6 * 3)
  })

  it('waiting frames keep only the curled front tail (duplicate upright tail removed)', async () => {
    const sheet = path.join(D, 'spritesheets', path.basename(defs[9]!.spritesheetUrl))
    const { data, info } = await sharp(sheet).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const CW = 192, CH = 208, row = 6
    for (let col = 0; col < 6; col += 1) {
      let upright = 0
      for (let y = 0; y <= 77; y += 1) {
        for (let x = 124; x < CW; x += 1) {
          if (data[((row * CH + y) * info.width + col * CW + x) * 4 + 3] > 16) upright += 1
        }
      }
      expect(upright).toBe(0)
      let curl = 0
      for (let y = 150; y < 200; y += 1) {
        for (let x = 100; x < 180; x += 1) {
          if (data[((row * CH + y) * info.width + col * CW + x) * 4 + 3] > 16) curl += 1
        }
      }
      expect(curl).toBeGreaterThan(100)
    }
  })
})
