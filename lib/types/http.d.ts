import type { IncomingMessage, ServerResponse } from 'node:http';
export declare const MAX_BODY_BYTES: number;
export declare class HttpError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string);
}
export declare function writeJson(res: ServerResponse, status: number, body: unknown): void;
export declare function readJsonBody(req: IncomingMessage & {
    [Symbol.asyncIterator]?: any;
}, limit?: number): Promise<unknown>;
export declare function sendError(res: ServerResponse, err: unknown): void;
//# sourceMappingURL=http.d.ts.map