import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractZipSafely } from './zip-extract.js'

interface ZipEntryInput {
  name: string
  data?: Buffer
  dir?: boolean
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Build a minimal stored (uncompressed) zip for extractor tests. */
function buildZip(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const directory = entry.dir === true || entry.name.endsWith('/')
    const name = directory ? `${entry.name.replace(/\/+$/, '')}/` : entry.name
    const nameBuffer = Buffer.from(name, 'utf8')
    const data = directory ? Buffer.alloc(0) : (entry.data ?? Buffer.alloc(0))
    const checksum = crc32(data)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuffer.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, nameBuffer, data)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0, 14)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuffer.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(((directory ? 0o040755 : 0o100644) << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, nameBuffer)

    offset += 30 + nameBuffer.length + data.length
  }
  const central = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(central.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...localParts, central, eocd])
}

describe('extractZipSafely', () => {
  function setup(): { root: string; zipPath: string } {
    const root = mkdtempSync(path.join(os.tmpdir(), 'cp-zip-'))
    const zipPath = path.join(root, 'electron.zip')
    writeFileSync(zipPath, buildZip([
      { name: 'electron.exe', data: Buffer.from('exe') },
      { name: 'resources/', dir: true },
      { name: 'resources/default_app.asar', data: Buffer.from('asar') },
      { name: 'locales/en-US.pak', data: Buffer.from('pak') },
    ]))
    return { root, zipPath }
  }

  it('extracts runtime files but skips Electron .asar archives by default', async () => {
    const { root, zipPath } = setup()
    const target = path.join(root, 'runtime')
    await extractZipSafely(zipPath, { dir: target })

    expect(readFileSync(path.join(target, 'electron.exe'), 'utf8')).toBe('exe')
    expect(readFileSync(path.join(target, 'locales', 'en-US.pak'), 'utf8')).toBe('pak')
    expect(existsSync(path.join(target, 'resources'))).toBe(true)
    expect(existsSync(path.join(target, 'resources', 'default_app.asar'))).toBe(false)
  })

  it('can include .asar archives when explicitly requested', async () => {
    const { root, zipPath } = setup()
    const target = path.join(root, 'runtime')
    await extractZipSafely(zipPath, { dir: target, includeAsar: true })

    expect(readFileSync(path.join(target, 'resources', 'default_app.asar'), 'utf8')).toBe('asar')
  })
})
