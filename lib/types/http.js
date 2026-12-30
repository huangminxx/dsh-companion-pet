export const MAX_BODY_BYTES = 64 * 1024;
export class HttpError extends Error {
    status;
    code;
    constructor(status, code) {
        super(code);
        this.status = status;
        this.code = code;
    }
}
export function writeJson(res, status, body) {
    const text = JSON.stringify(body);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(Buffer.byteLength(text)));
    res.end(text);
}
export async function readJsonBody(req, limit = MAX_BODY_BYTES) {
    const chunks = [];
    let total = 0;
    try {
        for await (const chunk of req) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += buf.length;
            if (total > limit)
                throw new HttpError(413, 'payload-too-large');
            chunks.push(buf);
        }
    }
    catch (err) {
        if (err instanceof HttpError)
            throw err;
        throw new HttpError(400, 'bad-request');
    }
    const text = Buffer.concat(chunks).toString('utf8').trim();
    if (!text)
        return undefined;
    try {
        return JSON.parse(text);
    }
    catch {
        throw new HttpError(400, 'bad-request');
    }
}
export function sendError(res, err) {
    if (err instanceof HttpError) {
        writeJson(res, err.status, { ok: false, error: err.code });
        return;
    }
    writeJson(res, 500, { ok: false, error: 'internal' });
}
//# sourceMappingURL=http.js.map