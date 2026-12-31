import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { extractZipSafely } from './zip-extract.js';
/**
 * Electron runtime downloaded on first use for the desktop floating shell.
 * Only Windows x64 is auto-installed; other targets need a manually placed
 * runtime at $DSH_HOME/companion-pet-shell/<platform>-<arch>/.
 */
export const SHELL_ELECTRON_VERSION = '45.8.3';
export const SHELL_RUNTIME_MARKER = '.companion-pet-shell-runtime.json';
const DOWNLOAD_IDLE_TIMEOUT_MS = 120_000;
export const ELECTRON_TARGETS = {
    'win32-x64': {
        file: 'electron-v45.8.3-win32-x64.zip',
        sha256: 'ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600',
    },
};
function electronMirrors(target) {
    const v = SHELL_ELECTRON_VERSION;
    return [
        `https://npmmirror.com/mirrors/electron/${v}/${target.file}`,
        `https://github.com/electron/electron/releases/download/v${v}/${target.file}`,
    ];
}
function shellExeName(platform) {
    return platform === 'win32' ? 'companion-pet-shell.exe' : 'companion-pet-shell';
}
function walkFiles(dir, base = dir, out = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.DS_Store')
            continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory())
            walkFiles(full, base, out);
        else if (entry.isFile())
            out.push(path.relative(base, full).split(path.sep).join('/'));
    }
    return out.sort();
}
/** Stable hash of the shell app source; used to refresh resources/app after plugin updates. */
export function hashShellSource(shellSourceDir) {
    const hash = createHash('sha256');
    for (const rel of walkFiles(shellSourceDir)) {
        hash.update(rel);
        hash.update('\0');
        hash.update(readFileSync(path.join(shellSourceDir, rel)));
        hash.update('\0');
    }
    return hash.digest('hex');
}
export async function sha256File(file) {
    const hash = createHash('sha256');
    await new Promise((resolve, reject) => {
        const stream = createReadStream(file);
        stream.on('data', (chunk) => hash.update(chunk));
        stream.on('error', reject);
        stream.on('end', () => resolve());
    });
    return hash.digest('hex');
}
async function downloadToFile(url, dest, onProgress) {
    const part = `${dest}.part`;
    const out = createWriteStream(part);
    let received = 0;
    let writeError;
    const controller = new AbortController();
    let idleTimer;
    const armIdleTimer = () => {
        if (idleTimer !== undefined)
            clearTimeout(idleTimer);
        idleTimer = setTimeout(() => controller.abort(), DOWNLOAD_IDLE_TIMEOUT_MS);
        idleTimer.unref?.();
    };
    out.on('error', (err) => { writeError = err; });
    try {
        armIdleTimer();
        const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
        if (!res.ok || !res.body)
            throw new Error(`HTTP ${res.status}`);
        const total = Number(res.headers.get('content-length') ?? 0);
        const body = Readable.fromWeb(res.body);
        for await (const chunk of body) {
            armIdleTimer();
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            received += buf.length;
            if (writeError)
                throw writeError;
            if (!out.write(buf))
                await new Promise((resolve) => out.once('drain', resolve));
            if (total > 0)
                onProgress?.(Math.min(1, received / total));
        }
        await new Promise((resolve, reject) => {
            out.end(() => resolve());
            out.once('error', reject);
        });
        if (writeError)
            throw writeError;
        await rename(part, dest);
    }
    catch (err) {
        if (idleTimer !== undefined)
            clearTimeout(idleTimer);
        out.destroy();
        await rm(part, { force: true }).catch(() => { });
        if (controller.signal.aborted) {
            throw new Error(`下载 Electron 运行时超时（${Math.round(DOWNLOAD_IDLE_TIMEOUT_MS / 1000)} 秒无数据）`);
        }
        throw err;
    }
    finally {
        if (idleTimer !== undefined)
            clearTimeout(idleTimer);
    }
}
/**
 * Remove Electron's bundled `.asar` apps safely.
 *
 * Under Electron, fs operations on paths ending in `.asar` are intercepted by
 * its asar layer. Disable that layer for this synchronous cleanup only, so a
 * stale archive cannot wedge installation. Nothing else can interleave while
 * the event loop is blocked, and the previous value is always restored.
 */
function removeElectronAsarBundles(runtimeDir) {
    const target = process;
    const previous = target.noAsar;
    target.noAsar = true;
    try {
        for (const relative of ['resources/app.asar', 'resources/default_app.asar']) {
            try {
                rmSync(path.join(runtimeDir, relative), { force: true });
            }
            catch { /* best effort */ }
        }
    }
    finally {
        if (previous === undefined)
            delete target.noAsar;
        else
            target.noAsar = previous;
    }
}
async function readMarker(markerPath) {
    try {
        return JSON.parse(await readFile(markerPath, 'utf8'));
    }
    catch {
        return undefined;
    }
}
/**
 * Make sure the Electron shell runtime exists under $DSH_HOME/companion-pet-shell.
 * On Windows x64 the pinned Electron zip is downloaded (npmmirror first, GitHub
 * fallback), verified by SHA-256 and extracted on first use. The shell app
 * source is copied into resources/app and refreshed whenever its hash changes.
 */
export async function ensureShellRuntime(options) {
    const platform = options.platform ?? process.platform;
    const arch = options.arch ?? process.arch;
    const key = `${platform}-${arch}`;
    const shellRoot = path.join(options.home, 'companion-pet-shell');
    const runtimeDir = path.join(shellRoot, key);
    const exeName = shellExeName(platform);
    const exePath = path.join(runtimeDir, exeName);
    const appDir = path.join(runtimeDir, 'resources', 'app');
    const markerPath = path.join(runtimeDir, SHELL_RUNTIME_MARKER);
    const appHash = hashShellSource(options.shellSourceDir);
    const extract = options.extractImpl ?? ((zipPath, dir) => extractZipSafely(zipPath, { dir }));
    let installed = false;
    mkdirSync(shellRoot, { recursive: true });
    let marker = await readMarker(markerPath);
    let electronVersion = marker?.electronVersion;
    if (!existsSync(exePath)) {
        const target = ELECTRON_TARGETS[key];
        if (!target) {
            throw new Error(`桌面悬浮壳自动安装仅支持 Windows x64（当前 ${key}）；可手动放置 Electron 便携版到 ${runtimeDir}`);
        }
        options.onProgress?.({ phase: 'downloading', progress: 0 });
        const zipPath = path.join(shellRoot, target.file);
        let zipReady = false;
        if (existsSync(zipPath) && await sha256File(zipPath) === target.sha256)
            zipReady = true;
        if (!zipReady) {
            let lastError;
            for (const url of electronMirrors(target)) {
                try {
                    await rm(zipPath, { force: true });
                    await (options.downloadImpl ?? downloadToFile)(url, zipPath, (fraction) => {
                        options.onProgress?.({ phase: 'downloading', progress: fraction });
                    });
                    if (await sha256File(zipPath) !== target.sha256)
                        throw new Error('Electron zip SHA-256 mismatch');
                    zipReady = true;
                    break;
                }
                catch (err) {
                    lastError = err;
                }
            }
            if (!zipReady) {
                await rm(zipPath, { force: true }).catch(() => { });
                throw new Error(`下载 Electron 运行时失败（${String(lastError)}）；请检查网络后重试`);
            }
        }
        options.onProgress?.({ phase: 'extracting' });
        removeElectronAsarBundles(runtimeDir);
        rmSync(runtimeDir, { recursive: true, force: true });
        mkdirSync(runtimeDir, { recursive: true });
        try {
            await extract(zipPath, runtimeDir);
        }
        catch (err) {
            removeElectronAsarBundles(runtimeDir);
            try {
                rmSync(runtimeDir, { recursive: true, force: true });
            }
            catch { /* keep the original error */ }
            throw new Error(`解压 Electron 运行时失败：${err instanceof Error ? err.message : String(err)}`);
        }
        const originalExe = path.join(runtimeDir, platform === 'win32' ? 'electron.exe' : 'electron');
        if (!existsSync(originalExe))
            throw new Error('Electron 运行时解压后缺少可执行文件');
        renameSync(originalExe, exePath);
        electronVersion = SHELL_ELECTRON_VERSION;
        installed = true;
        marker = undefined;
    }
    else if (!electronVersion) {
        const versionFile = path.join(runtimeDir, 'version');
        try {
            electronVersion = existsSync(versionFile) ? readFileSync(versionFile, 'utf8').trim() : undefined;
        }
        catch {
            electronVersion = undefined;
        }
    }
    if (!existsSync(appDir) || marker?.appHash !== appHash || marker === undefined) {
        options.onProgress?.({ phase: 'installing' });
        rmSync(appDir, { recursive: true, force: true });
        mkdirSync(path.dirname(appDir), { recursive: true });
        mkdirSync(appDir, { recursive: true });
        for (const rel of walkFiles(options.shellSourceDir)) {
            const dest = path.join(appDir, ...rel.split('/'));
            mkdirSync(path.dirname(dest), { recursive: true });
            writeFileSync(dest, readFileSync(path.join(options.shellSourceDir, rel)));
        }
        // Make sure Electron loads resources/app instead of a bundled asar app.
        removeElectronAsarBundles(runtimeDir);
        installed = true;
    }
    if (platform !== 'win32' && existsSync(exePath)) {
        try {
            await import('node:fs/promises').then(({ chmod }) => chmod(exePath, 0o755));
        }
        catch { /* best effort */ }
    }
    const nextMarker = {
        electronVersion: electronVersion ?? '',
        appHash,
        installedAt: Date.now(),
    };
    await writeFile(markerPath, JSON.stringify(nextMarker, null, 2), 'utf8');
    options.onProgress?.({ phase: 'ready' });
    return { exe: exePath, runtimeDir, electronVersion: electronVersion ?? '', installed };
}
/** Locate the shell runtime without downloading (used by status/diagnostics and tests). */
export function shellRuntimePaths(home, platform = process.platform, arch = process.arch) {
    const key = `${platform}-${arch}`;
    const root = path.join(home, 'companion-pet-shell');
    const runtimeDir = path.join(root, key);
    return {
        root,
        runtimeDir,
        exe: path.join(runtimeDir, shellExeName(platform)),
        appDir: path.join(runtimeDir, 'resources', 'app'),
    };
}
//# sourceMappingURL=shell-runtime.js.map