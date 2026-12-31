import { createWriteStream } from 'node:fs';
import { mkdir, realpath, symlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as yauzl from 'yauzl';
const FILE_TYPE_MASK = 0o170000;
const FILE_TYPE_DIRECTORY = 0o040000;
const FILE_TYPE_SYMLINK = 0o120000;
const DEFAULT_STALL_TIMEOUT_MS = 120_000;
const MAX_SYMLINK_TARGET_BYTES = 4096;
function symlinkTarget(chunks) {
    return Buffer.concat(chunks).toString('utf8');
}
/**
 * Extract a trusted zip archive without using Electron's asar-aware write path
 * for `.asar` entries. The archive is expected to be the pinned Electron
 * runtime zip (integrity checked before extraction).
 */
export async function extractZipSafely(zipPath, options) {
    await mkdir(options.dir, { recursive: true });
    const targetDir = await realpath(options.dir);
    const includeAsar = options.includeAsar ?? false;
    const stallTimeoutMs = options.stallTimeoutMs ?? DEFAULT_STALL_TIMEOUT_MS;
    await new Promise((resolve, reject) => {
        let settled = false;
        let zipfile;
        let activeStream;
        let timer;
        const finish = (error) => {
            if (settled)
                return;
            settled = true;
            if (timer !== undefined)
                clearTimeout(timer);
            if (error) {
                try {
                    activeStream?.destroy();
                }
                catch { /* ignore */ }
                try {
                    zipfile?.close();
                }
                catch { /* ignore */ }
                reject(error);
            }
            else {
                resolve();
            }
        };
        const touch = () => {
            if (settled)
                return;
            if (timer !== undefined)
                clearTimeout(timer);
            timer = setTimeout(() => {
                finish(new Error(`解压 Electron 运行时超时（${Math.round(stallTimeoutMs / 1000)} 秒无进展）`));
            }, stallTimeoutMs);
            timer.unref?.();
        };
        touch();
        yauzl.open(zipPath, { lazyEntries: true }, (error, opened) => {
            if (settled) {
                try {
                    opened?.close();
                }
                catch { /* ignore */ }
                return;
            }
            if (error || !opened) {
                finish(error ?? new Error('无法打开 Electron 运行时压缩包'));
                return;
            }
            zipfile = opened;
            opened.on('error', (zipError) => finish(zipError));
            opened.on('end', () => finish());
            opened.on('entry', (entry) => { void extractEntry(entry); });
            opened.readEntry();
        });
        const extractEntry = async (entry) => {
            try {
                const file = zipfile;
                if (!file)
                    throw new Error('压缩包已关闭');
                touch();
                if (entry.fileName.startsWith('__MACOSX/')) {
                    file.readEntry();
                    return;
                }
                if (!includeAsar && entry.fileName.toLowerCase().endsWith('.asar')) {
                    file.readEntry();
                    return;
                }
                const invalid = yauzl.validateFileName(entry.fileName);
                if (invalid !== null)
                    throw new Error(`压缩包条目路径非法：${entry.fileName}（${invalid}）`);
                const dest = path.resolve(targetDir, entry.fileName);
                const relative = path.relative(targetDir, dest);
                if (relative.startsWith('..') || path.isAbsolute(relative)) {
                    throw new Error(`压缩包条目越界：${entry.fileName}`);
                }
                const rawMode = (entry.externalFileAttributes >>> 16) & 0xffff;
                const type = rawMode & FILE_TYPE_MASK;
                const isDirectory = type === FILE_TYPE_DIRECTORY || entry.fileName.endsWith('/');
                const isSymlink = type === FILE_TYPE_SYMLINK;
                const permissions = rawMode & 0o777;
                if (isDirectory) {
                    await mkdir(dest, { recursive: true, mode: permissions || 0o755 });
                    touch();
                    file.readEntry();
                    return;
                }
                await mkdir(path.dirname(dest), { recursive: true });
                const stream = await new Promise((resolveStream, rejectStream) => {
                    file.openReadStream(entry, (streamError, readStream) => {
                        if (streamError)
                            rejectStream(streamError);
                        else
                            resolveStream(readStream);
                    });
                });
                activeStream = stream;
                if (isSymlink) {
                    const chunks = [];
                    let length = 0;
                    for await (const chunk of stream) {
                        touch();
                        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                        length += buffer.length;
                        if (length > MAX_SYMLINK_TARGET_BYTES)
                            throw new Error(`压缩包符号链接目标过长：${entry.fileName}`);
                        chunks.push(buffer);
                    }
                    activeStream = undefined;
                    await symlink(symlinkTarget(chunks), dest);
                }
                else {
                    const monitor = new Transform({
                        transform(chunk, _encoding, callback) {
                            touch();
                            callback(null, chunk);
                        },
                    });
                    await pipeline(stream, monitor, createWriteStream(dest, { mode: permissions || 0o644 }));
                    activeStream = undefined;
                }
                touch();
                file.readEntry();
            }
            catch (entryError) {
                finish(entryError instanceof Error ? entryError : new Error(String(entryError)));
            }
        };
    });
}
//# sourceMappingURL=zip-extract.js.map