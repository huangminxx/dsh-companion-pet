import type { IncomingMessage, ServerResponse } from 'node:http'

export const MAX_BODY_BYTES = 64 * 1024

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code)
  }
}

export function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Length', String(Buffer.byteLength(text)))
  res.end(text)
}

export async function readJsonBody(req: IncomingMessage & { [Symbol.asyncIterator]?: any }, limit = MAX_BODY_BYTES): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0
  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string)
      total += buf.length
      if (total > limit) throw new HttpError(413, 'payload-too-large')
      chunks.push(buf)
    }
  } catch (err) {
    if (err instanceof HttpError) throw err
    throw new HttpError(400, 'bad-request')
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(400, 'bad-request')
  }
}

export function sendError(res: ServerResponse, err: unknown): void {
  if (err instanceof HttpError) {
    writeJson(res, err.status, { ok: false, error: err.code })
    return
  }
  writeJson(res, 500, { ok: false, error: 'internal' })
}
