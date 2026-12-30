import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PetLedger } from './persist.js'
import { PetRegistry } from './registry.js'
import { registerPetRoutes, type ShellControl, type WebRouteLike, type WebServerLike } from './routes.js'
import { PetService } from './service.js'

function makeService(): PetService {
  const home = mkdtempSync(path.join(os.tmpdir(), 'cp-approval-routes-'))
  return new PetService({ registry: new PetRegistry({ scanExternal: false }), ledger: new PetLedger(home) })
}

function routeHandler(routes: WebRouteLike[], pathname: string): WebRouteLike['handler'] {
  const route = routes.find((r) => r.path === pathname)
  if (!route) throw new Error(`route not found: ${pathname}`)
  return route.handler
}

function response(): { res: any; read: () => any } {
  let text = ''
  const res: any = {
    statusCode: 200, headers: {} as Record<string, string>, writableEnded: false, destroyed: false,
    setHeader(k: string, v: string) { res.headers[k.toLowerCase()] = v },
    end(body: string) { text = String(body ?? ''); res.writableEnded = true },
  }
  return { res, read: () => text ? JSON.parse(text) : undefined }
}

function request(url: string, body?: unknown): any {
  return {
    url,
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  }
}

describe('approval routes', () => {
  it('forwards pending approvals to the shell and exposes queued answers', async () => {
    const routes: WebRouteLike[] = []
    const webServer: WebServerLike = { register: (route) => { routes.push(route); return () => {} } }
    const approvals: unknown[] = []
    const answers = [{ id: 'a1', outcome: 'rejected' as const }]
    const shell: ShellControl = {
      status: () => ({ state: 'running', desktopHost: true }),
      restart: () => ({ state: 'running', desktopHost: true }),
      setApprovals: (input) => { approvals.push(input); return input },
      takeAnswers: () => answers.splice(0),
    }
    registerPetRoutes(webServer, makeService(), shell)

    const post = response()
    await routeHandler(routes, '/api/companion-pet/approvals')(
      request('/api/companion-pet/approvals', { approvals: [{ id: 'a1', toolName: 'bash', reason: 'read' }] }),
      post.res,
    )
    expect(post.read()).toEqual({ ok: true, count: 1 })
    expect(approvals[0]).toEqual([{ id: 'a1', toolName: 'bash', reason: 'read' }])

    const get = response()
    await routeHandler(routes, '/api/companion-pet/approvals/answers')(request('/api/companion-pet/approvals/answers?wait=0'), get.res)
    expect(get.read()).toEqual({ answers: [{ id: 'a1', outcome: 'rejected' }] })
  })
})
