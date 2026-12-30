import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { HttpError, readJsonBody, sendError, writeJson } from './http.js'
import type { PetService } from './service.js'
import type { PetShellStatus } from './types.js'

export const API_PREFIX = '/api/companion-pet'
export const ASSET_PREFIX = '/companion-pet-assets'

const ASSET_EXTENSIONS: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
}

export interface WebRouteLike {
  kind: 'exact' | 'prefix'
  path: string
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
  auth?: 'anonymous' | 'required' | 'deny'
}

export interface WebServerLike {
  register(route: WebRouteLike): () => void
}

interface AssetResolution {
  file: string
  contentType: string
}

function isSafeRelative(rel: string): boolean {
  if (!rel || rel.includes('\0')) return false
  const cleaned = rel.replace(/\\/g, '/')
  if (cleaned.startsWith('/')) return false
  for (const seg of cleaned.split('/')) {
    if (seg === '' || seg === '.' || seg === '..') return false
  }
  return true
}

export function resolveAsset(service: PetService, pathname: string): AssetResolution | undefined {
  const prefix = `${ASSET_PREFIX}/`
  if (!pathname.startsWith(prefix)) return undefined
  let relRaw: string
  try { relRaw = decodeURIComponent(pathname.slice(prefix.length)) } catch { return undefined }
  if (!isSafeRelative(relRaw)) return undefined
  const [first, ...rest] = relRaw.split('/')
  if (!first || rest.length === 0) return undefined
  let root: string | undefined
  if (first === 'codex-pets') root = service.registry.assetsDir
  else root = service.registry.userDirOf(first)
  if (!root) return undefined
  const extension = path.extname(rest[rest.length - 1] ?? '').toLowerCase()
  const contentType = ASSET_EXTENSIONS[extension]
  if (!contentType) return undefined
  try {
    const base = realpathSync(root)
    const target = realpathSync(path.resolve(root, ...rest))
    if (target !== base && !target.startsWith(base + path.sep)) return undefined
    const st = statSync(target)
    if (!st.isFile()) return undefined
    if (extension === '.json' ? st.size > 64 * 1024 : st.size > 20 * 1024 * 1024) return undefined
    return { file: target, contentType }
  } catch {
    return undefined
  }
}

function serveAsset(service: PetService, req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const resolved = resolveAsset(service, url.pathname)
  if (!resolved) { writeJson(res, 404, { ok: false, error: 'not-found' }); return }
  try {
    const st = statSync(resolved.file)
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`
    res.setHeader('Content-Type', resolved.contentType)
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('ETag', etag)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304
      res.end()
      return
    }
    res.statusCode = 200
    res.setHeader('Content-Length', String(st.size))
    if (req.method === 'HEAD') { res.end(); return }
    createReadStream(resolved.file).pipe(res)
  } catch {
    writeJson(res, 404, { ok: false, error: 'not-found' })
  }
}

function queryOf(req: IncomingMessage): URL {
  return new URL(req.url ?? '/', 'http://localhost')
}

export interface ShellControl {
  status(): PetShellStatus
  restart(): PetShellStatus
  setApprovals(input: unknown): unknown
  takeAnswers(): Array<{ id: string; outcome: 'allowed-once' | 'rejected' }>
}

export function registerPetRoutes(webServer: WebServerLike, service: PetService, shell?: ShellControl): () => void {
  const disposers: Array<() => void> = []
  const add = (route: WebRouteLike) => disposers.push(webServer.register(route))

  add({
    kind: 'exact',
    path: `${API_PREFIX}/state`,
    handler: (req, res) => {
      const q = queryOf(req)
      writeJson(res, 200, service.state(q.searchParams.get('current') ?? undefined))
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/pets`,
    handler: (_req, res) => { writeJson(res, 200, service.pets()) },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/diagnostics`,
    handler: (_req, res) => { writeJson(res, 200, service.diagnosticsView()) },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/interact`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        const kind = body && (body.kind === 'pet' || body.kind === 'feed') ? body.kind : undefined
        if (!kind) { writeJson(res, 400, { ok: false, error: 'bad-request' }); return }
        writeJson(res, 200, service.interact(kind))
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/set-visible`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        if (!body || typeof body.visible !== 'boolean') { writeJson(res, 400, { ok: false, error: 'bad-request' }); return }
        writeJson(res, 200, service.setVisible(body.visible))
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/set-config`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        if (!body) { writeJson(res, 400, { ok: false, error: 'bad-request' }); return }
        const patch: Record<string, unknown> = {}
        for (const key of ['visible', 'size', 'right', 'bottom', 'bubbleScale', 'surface', 'position', 'opacity', 'hideOnFullscreen'] as const) {
          if (body[key] !== undefined) patch[key] = body[key]
        }
        writeJson(res, 200, service.setConfig(patch as any))
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/set-name`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        if (!body || typeof body.name !== 'string') { writeJson(res, 400, { ok: false, error: 'bad-request' }); return }
        writeJson(res, 200, service.setName(body.name))
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/set-pet`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        if (!body || typeof body.petId !== 'string') { writeJson(res, 400, { ok: false, error: 'bad-request' }); return }
        writeJson(res, 200, service.setPetId(body.petId))
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/panel-action`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        if (!body || typeof body.id !== 'string') { writeJson(res, 400, { ok: false, error: 'bad-request' }); return }
        writeJson(res, 200, service.panelAction(body.id))
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/set-skin`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        writeJson(res, 200, service.setSkin(typeof body?.skin === 'string' ? body.skin : undefined))
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/shell/status`,
    handler: (_req, res) => {
      writeJson(res, 200, shell ? shell.status() : { state: 'disabled', desktopHost: false })
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/approvals`,
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req) as Record<string, unknown> | undefined
        if (!body || !Array.isArray(body.approvals)) { writeJson(res, 400, { ok: false, error: 'bad-request' }); return }
        shell?.setApprovals(body.approvals)
        writeJson(res, 200, { ok: true, count: body.approvals.length })
      } catch (err) { sendError(res, err) }
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/approvals/answers`,
    handler: async (req, res) => {
      const q = queryOf(req)
      const seconds = Math.max(0, Math.min(15, Number(q.searchParams.get('wait') ?? '0') || 0))
      const deadline = Date.now() + seconds * 1000
      let answers = shell?.takeAnswers() ?? []
      while (answers.length === 0 && shell && Date.now() < deadline) {
        if (res.destroyed || res.writableEnded) return
        await new Promise((resolve) => setTimeout(resolve, 200))
        answers = shell.takeAnswers()
      }
      if (!res.destroyed && !res.writableEnded) writeJson(res, 200, { answers })
    },
  })

  add({
    kind: 'exact',
    path: `${API_PREFIX}/shell/restart`,
    handler: (_req, res) => {
      writeJson(res, 200, shell ? shell.restart() : { state: 'disabled', desktopHost: false })
    },
  })

  add({
    kind: 'prefix',
    path: ASSET_PREFIX,
    handler: (req, res) => serveAsset(service, req, res),
  })

  return () => { for (const d of disposers.splice(0)) { try { d() } catch { /* ignore */ } } }
}

/** Helper for tests: whether a relative asset path passes basic validation. */
export function isValidAssetRelative(rel: string): boolean { return isSafeRelative(rel) }
