// Build the shipped Dounai atlas from the designer's V1.4 handoff.
//
// The designer's V1.4 look frames (rows 9-10) were generated from
// `frames/idle/idle-00.png`, while the atlas' idle cell (row 0, col 0) was
// composed separately and has cleaner anti-aliased edges. Copying the V1.4
// atlas verbatim therefore makes the body's silhouette fringe differ slightly
// whenever the look frame replaces the idle animation. To keep the body
// pixel-identical to the displayed idle cell (and only the head turning), this
// script keeps the designer's head changes (pixels where a look frame differs
// from `frames/idle/idle-00.png`) and fills every other pixel from the atlas'
// own idle cell. Rows 0-8 are copied byte-for-byte from the V1.4 atlas.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DOCS = path.join(ROOT, 'docs', 'pet10-dounai')
const OUT = path.join(ROOT, 'assets', 'codex-pets')
const CW = 192
const CH = 208
const COLS = 8
const ROWS = 11

async function readRgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

function hash(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

async function main() {
  const atlas = await readRgba(path.join(DOCS, 'dounai-spritesheet-v1.4.png'))
  const framesIdle = await readRgba(path.join(DOCS, 'frames', 'idle', 'idle-00.png'))
  if (atlas.width !== CW * COLS || atlas.height !== CH * ROWS) throw new Error('unexpected atlas size')
  if (framesIdle.width !== CW || framesIdle.height !== CH) throw new Error('unexpected idle frame size')

  const out = Buffer.from(atlas.data)

  // Cell (row 0, col 0) is the idle frame the runtime displays when the
  // pointer rests on the pet's centre.
  function idlePixel(x, y, k) {
    return atlas.data[(y * atlas.width + x) * 4 + k]
  }

  let changedBody = 0
  let changedHead = 0
  for (let dir = 0; dir < 16; dir += 1) {
    const r = 9 + Math.floor(dir / 8)
    const c = dir % 8
    for (let y = 0; y < CH; y += 1) {
      for (let x = 0; x < CW; x += 1) {
        const lookIndex = ((r * CH + y) * atlas.width + c * CW + x) * 4
        const baseIndex = (y * CW + x) * 4
        let differs = false
        for (let k = 0; k < 4; k += 1) {
          if (atlas.data[lookIndex + k] !== framesIdle.data[baseIndex + k]) { differs = true; break }
        }
        const headRegion = y <= 122 && x < 140
        if (differs) {
          changedHead += 1
          // keep the designer's look pixel
        } else {
          // unchanged by design: use the atlas' idle cell so the body stays
          // pixel-identical to the idle animation
          if (headRegion) changedHead += 0
          else {
            const lookVal = [0, 1, 2, 3].some((k) => atlas.data[lookIndex + k] !== idlePixel(x, y, k))
            if (lookVal) changedBody += 1
          }
          for (let k = 0; k < 4; k += 1) out[lookIndex + k] = idlePixel(x, y, k)
        }
      }
    }
  }

  // Rows 0-8 stay byte-for-byte identical to the designer atlas.
  for (let i = 0; i < 9 * CH * atlas.width * 4; i += 1) out[i] = atlas.data[i]

  const png = await sharp(out, { raw: { width: atlas.width, height: atlas.height, channels: 4 } }).png().toBuffer()

  // Verify: body (outside the head band) must equal the idle cell pixel-for-pixel.
  let verifyBody = 0
  for (let dir = 0; dir < 16; dir += 1) {
    const r = 9 + Math.floor(dir / 8)
    const c = dir % 8
    for (let y = 0; y < CH; y += 1) {
      for (let x = 0; x < CW; x += 1) {
        if (y <= 122 && x < 140) continue
        const lookIndex = ((r * CH + y) * atlas.width + c * CW + x) * 4
        const baseIndex = (y * atlas.width + x) * 4
        for (let k = 0; k < 4; k += 1) {
          if (out[lookIndex + k] !== atlas.data[baseIndex + k]) { verifyBody += 1; break }
        }
      }
    }
  }
  if (verifyBody !== 0) throw new Error(`body pixels differ from idle cell: ${verifyBody}`)

  // The preview is the designer's preview (= row 0 of the atlas), copied
  // byte-for-byte (rows 0-8 are unchanged from the designer atlas).
  const previewPng = await readFile(path.join(DOCS, 'dounai-spritesheet-preview-v1.4.png'))

  await mkdir(path.join(OUT, 'spritesheets'), { recursive: true })
  await mkdir(path.join(OUT, 'previews'), { recursive: true })
  await writeFile(path.join(OUT, 'spritesheets', 'dounai-spritesheet-v1.4.png'), png)
  await writeFile(path.join(OUT, 'previews', 'dounai-spritesheet-preview-v1.4.png'), previewPng)
  await writeFile(path.join(OUT, 'dounai-spritesheet-v1.4.json'), await readFile(path.join(DOCS, 'dounai-spritesheet-v1.4.json')))

  const sheetBytes = png.length
  const previewBytes = previewPng.length
  const jsonPath = path.join(OUT, 'codex-pets.json')
  const json = JSON.parse(await readFile(jsonPath, 'utf8'))
  const pet = json.pets.find((p) => p.id === 'dounai')
  if (!pet) throw new Error('dounai entry missing in codex-pets.json')
  pet.spritesheet = 'spritesheets/dounai-spritesheet-v1.4.png'
  pet.spritesheetBytes = sheetBytes
  pet.spritesheetSha256 = hash(png)
  pet.preview = 'previews/dounai-spritesheet-preview-v1.4.png'
  pet.previewBytes = previewBytes
  pet.previewSha256 = hash(previewPng)
  pet.source = 'docs/pet10-dounai designer V1.4 atlas/metadata; look rows 9-10 body-locked to the idle cell by scripts/prepare-dounai.mjs'
  pet.metadata = 'dounai-spritesheet-v1.4.json'
  pet.lookMode = 'head-turn'
  pet.lookModeNote = 'V1.4 head-turn look frames; unchanged pixels normalized to the atlas idle cell so the body stays pixel-identical while the head turns.'
  await writeFile(jsonPath, JSON.stringify(json, null, 2) + '\n')

  console.log(JSON.stringify({
    sheetBytes, sheetSha256: hash(png),
    previewBytes, previewSha256: hash(previewPng),
    designerHeadChangesPerDirAvg: Math.round(changedHead / 16),
    bodyPixelsNormalizedTotal: changedBody,
    verifyBodyDiffPixels: verifyBody,
  }, null, 2))
}

await main()
