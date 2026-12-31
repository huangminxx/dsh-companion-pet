import { spawn as nodeSpawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveAsset } from './routes.js';
import { encodeShellLine, ShellLineDecoder, shellStateOf, SHELL_PROTOCOL_VERSION, } from './shell-protocol.js';
import { ensureShellRuntime } from './shell-runtime.js';
const DEFAULT_RETRY_DELAYS_MS = [1000, 3000, 10000];
const MAX_RETRY_ATTEMPTS = 3;
const MAX_PENDING_IPC_LINES = 64;
/**
 * A per-shell local IPC endpoint. Windows uses a named pipe because an Electron
 * GUI process does not get a usable stdin there; other platforms use a private
 * Unix socket in the temp directory.
 */
function createIpcAddress(platform) {
    const id = `${process.pid}-${randomBytes(8).toString('hex')}`;
    if (platform === 'win32')
        return `\\\\.\\pipe\\dsh-companion-pet-shell-${id}`;
    return path.join(os.tmpdir(), `dsh-companion-pet-shell-${id}.sock`);
}
function defaultShellSourceDir() {
    return fileURLToPath(new URL('../shell/', import.meta.url));
}
function sanitizeEnv(env, home) {
    const out = { ...env };
    // DSH Desktop starts the Host with ELECTRON_RUN_AS_NODE=1; an Electron child
    // that inherits it would run as plain Node and never open a window.
    delete out.ELECTRON_RUN_AS_NODE;
    delete out.ELECTRON_NO_ATTACH_CONSOLE;
    if (typeof out.NODE_OPTIONS === 'string') {
        const kept = out.NODE_OPTIONS.split(/\s+/).filter((part) => part.length > 0 && !part.startsWith('--inspect'));
        if (kept.length > 0)
            out.NODE_OPTIONS = kept.join(' ');
        else
            delete out.NODE_OPTIONS;
    }
    out.COMPANION_PET_SHELL_HOME = home;
    delete out.COMPANION_PET_SHELL_IPC;
    return out;
}
function isSurface(value) {
    return value === 'auto' || value === 'desktop' || value === 'inline' || value === 'both';
}
export class ShellSupervisor {
    service;
    home;
    shellSourceDir;
    platform;
    arch;
    env;
    now;
    desktopHost;
    logger;
    ensureRuntimeImpl;
    spawnImpl;
    pollMs;
    heartbeatMs;
    readyTimeoutMs;
    statusValue;
    child = null;
    ready = false;
    started = false;
    stopping = false;
    installing = false;
    timer = null;
    readyTimer = null;
    retryTimer = null;
    retryCount = 0;
    nextAttemptAt = 0;
    installFailed = false;
    lastPongAt = 0;
    lastPingAt = 0;
    lastSentState = '';
    stderrTail = '';
    runtime = null;
    approvals = [];
    pendingAnswers = [];
    ipcServer = null;
    ipcSocket = null;
    ipcPath = null;
    pendingIpcWrites = [];
    constructor(options) {
        this.service = options.service;
        this.home = options.home;
        this.shellSourceDir = options.shellSourceDir ?? defaultShellSourceDir();
        this.platform = options.platform ?? process.platform;
        this.arch = options.arch ?? process.arch;
        this.env = options.env ?? process.env;
        this.now = options.now ?? Date.now;
        this.logger = options.logger ?? (() => { });
        this.ensureRuntimeImpl = options.ensureRuntimeImpl ?? ensureShellRuntime;
        this.spawnImpl = options.spawnImpl ?? nodeSpawn;
        this.pollMs = options.pollMs ?? 400;
        this.heartbeatMs = options.heartbeatMs ?? 5000;
        this.readyTimeoutMs = options.readyTimeoutMs ?? 20000;
        this.desktopHost = options.desktopHost ?? ShellSupervisor.detectDesktopHost(this.platform, this.env);
        this.statusValue = {
            state: 'disabled',
            desktopHost: this.desktopHost,
            requestedSurface: this.requestedSurface(),
            effectiveSurface: 'inline',
        };
        this.service.setShellStatus(this.statusValue);
    }
    static detectDesktopHost(platform, env = process.env) {
        if (platform !== 'win32' && platform !== 'darwin' && platform !== 'linux')
            return false;
        if (env.COMPANION_PET_DESKTOP === '1')
            return true;
        if (typeof process.versions.electron === 'string')
            return true;
        if (env.ELECTRON_RUN_AS_NODE === '1')
            return true;
        if (typeof env.DSH_DESKTOP_NODE_EXECUTABLE === 'string' && env.DSH_DESKTOP_NODE_EXECUTABLE.length > 0)
            return true;
        if (env.DSH_DESKTOP === '1')
            return true;
        return false;
    }
    status() {
        return { ...this.statusValue };
    }
    /** Pending approvals reported by the DSH client; forwarded to the shell for its buttons. */
    setApprovals(input) {
        const list = [];
        if (Array.isArray(input)) {
            for (const raw of input.slice(0, 32)) {
                if (!raw || typeof raw !== 'object')
                    continue;
                const value = raw;
                const id = typeof value.id === 'string' ? value.id.slice(0, 200) : '';
                if (!id)
                    continue;
                const approval = { id };
                if (typeof value.toolName === 'string' && value.toolName)
                    approval.toolName = value.toolName.slice(0, 200);
                if (typeof value.reason === 'string' && value.reason)
                    approval.reason = value.reason.slice(0, 500);
                list.push(approval);
            }
        }
        this.approvals = list;
        this.sendApprovals();
        return list;
    }
    /** Answers collected from the desktop shell, consumed by the client bridge. */
    takeAnswers() {
        const answers = this.pendingAnswers;
        this.pendingAnswers = [];
        return answers;
    }
    get runtimeInstalled() {
        return this.runtime !== null;
    }
    requestedSurface() {
        const value = this.service.state().display.surface;
        return isSurface(value) ? value : 'auto';
    }
    attemptFor(surface, enabled) {
        if (!enabled)
            return false;
        if (surface === 'inline')
            return false;
        if (surface === 'desktop')
            return true;
        return this.desktopHost;
    }
    setStatus(patch) {
        const requested = this.requestedSurface();
        const surface = patch.effectiveSurface ?? this.effectiveSurface(requested, patch.state ?? this.statusValue.state);
        this.statusValue = {
            ...this.statusValue,
            ...patch,
            desktopHost: this.desktopHost,
            requestedSurface: requested,
            effectiveSurface: surface,
        };
        this.service.setShellStatus(this.statusValue);
    }
    effectiveSurface(requested, state) {
        if (state === 'running')
            return requested === 'both' ? 'both' : 'desktop';
        return requested === 'both' ? 'both' : 'inline';
    }
    start() {
        if (this.started)
            return;
        this.started = true;
        this.stopping = false;
        this.nextAttemptAt = 0;
        this.timer = setInterval(() => this.tick(), this.pollMs);
        this.tick();
    }
    stop() {
        this.started = false;
        this.stopping = true;
        if (this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
        this.clearChildTimers();
        const child = this.child;
        this.child = null;
        this.ready = false;
        if (child) {
            this.sendTo(child, { type: 'shutdown' });
            this.endIpc();
            this.scheduleChildKill(child);
        }
        else {
            this.endIpc();
        }
        // An in-flight ensureShellRuntime owns `installing`; let it settle (all
        // runtime I/O is bounded) so a quick stop/start cannot run two installs
        // that extract into the same directory at once. startShell() clears the
        // flag and skips spawning once `started` is false.
        this.lastSentState = '';
        this.setStatus({ state: 'disabled', pid: undefined, progress: undefined, message: undefined });
    }
    /** Restart the desktop shell, retrying installation/spawn. */
    restart() {
        this.stopping = false;
        this.retryCount = 0;
        this.installFailed = false;
        this.nextAttemptAt = 0;
        if (this.child) {
            const child = this.child;
            this.child = null;
            this.ready = false;
            this.clearChildTimers();
            this.sendTo(child, { type: 'shutdown' });
            this.endIpc();
            this.scheduleChildKill(child);
        }
        this.setStatus({ state: 'starting', pid: undefined, message: undefined, progress: undefined });
        if (this.started)
            this.tick();
        return this.status();
    }
    clearChildTimers() {
        if (this.readyTimer !== null) {
            clearTimeout(this.readyTimer);
            this.readyTimer = null;
        }
        if (this.retryTimer !== null) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
    }
    tick() {
        if (!this.started)
            return;
        let state;
        try {
            state = this.service.state();
        }
        catch {
            return;
        }
        const requested = isSurface(state.display.surface) ? state.display.surface : 'auto';
        const enabled = state.enabled;
        const attempt = this.attemptFor(requested, enabled);
        if (!attempt) {
            if (this.child || this.installing) {
                if (this.child) {
                    const child = this.child;
                    this.child = null;
                    this.ready = false;
                    this.clearChildTimers();
                    this.sendTo(child, { type: 'shutdown' });
                    this.endIpc();
                    this.scheduleChildKill(child);
                }
                else {
                    this.endIpc();
                }
                this.installFailed = false;
                this.retryCount = 0;
                this.nextAttemptAt = 0;
            }
            if (!this.installing) {
                this.setStatus({
                    state: enabled ? 'disabled' : 'disabled',
                    pid: undefined,
                    progress: undefined,
                    message: undefined,
                    effectiveSurface: requested === 'both' ? 'both' : 'inline',
                });
            }
            return;
        }
        if (!this.child && !this.installing && !this.installFailed && this.now() >= this.nextAttemptAt) {
            void this.startShell(requested);
        }
        if (this.child && this.ready) {
            this.pushStateIfChanged();
            const now = this.now();
            if (now - this.lastPongAt > this.heartbeatMs * 4) {
                this.logger('warn', 'companion-pet shell heartbeat lost; restarting');
                this.handleChildGone(this.child, 'heartbeat timeout');
                return;
            }
            if (now - this.lastPingAt >= this.heartbeatMs) {
                this.lastPingAt = now;
                this.sendTo(this.child, { type: 'ping', t: now });
            }
        }
        this.setStatus({
            requestedSurface: requested,
            effectiveSurface: this.effectiveSurface(requested, this.ready ? 'running' : this.statusValue.state),
        });
    }
    async startShell(requested) {
        this.installing = true;
        this.installFailed = false;
        this.stderrTail = '';
        this.setStatus({ state: 'starting', requestedSurface: requested, pid: undefined, progress: undefined, message: undefined });
        try {
            const runtime = await this.ensureRuntimeImpl({
                home: this.home,
                shellSourceDir: this.shellSourceDir,
                platform: this.platform,
                arch: this.arch,
                onProgress: (progress) => {
                    if (!this.started)
                        return;
                    if (progress.phase === 'downloading') {
                        const pct = progress.progress === undefined ? undefined : Math.round(progress.progress * 100);
                        this.setStatus({
                            state: 'installing',
                            progress: progress.progress,
                            message: pct === undefined ? '正在下载桌面悬浮壳（Electron 运行时）…' : `正在下载桌面悬浮壳（Electron 运行时）… ${pct}%`,
                        });
                    }
                    else if (progress.phase === 'extracting') {
                        this.setStatus({ state: 'installing', progress: undefined, message: '正在解压桌面悬浮壳…' });
                    }
                    else if (progress.phase === 'installing') {
                        this.setStatus({ state: 'installing', progress: undefined, message: '正在准备桌面悬浮壳…' });
                    }
                },
            });
            this.runtime = runtime;
            if (!this.started || !this.attemptFor(this.requestedSurface(), this.service.enabled)) {
                this.installing = false;
                if (this.started)
                    this.setStatus({ state: 'disabled', pid: undefined, progress: undefined, message: undefined });
                return;
            }
            const ipcPath = await this.openIpc();
            if (!this.started || !this.attemptFor(this.requestedSurface(), this.service.enabled)) {
                this.installing = false;
                this.closeIpc();
                if (this.started)
                    this.setStatus({ state: 'disabled', pid: undefined, progress: undefined, message: undefined });
                return;
            }
            const env = sanitizeEnv(this.env, this.home);
            env.COMPANION_PET_SHELL_IPC = ipcPath;
            const child = this.spawnImpl(runtime.exe, [], {
                // The desktop shell receives host messages over the IPC endpoint; do
                // not rely on stdin (it is closed immediately by Electron on Windows).
                stdio: ['ignore', 'pipe', 'pipe'],
                windowsHide: true,
                detached: false,
                env,
            });
            this.child = child;
            this.installing = false;
            this.ready = false;
            this.lastSentState = '';
            this.setStatus({ state: 'starting', pid: child.pid, message: undefined });
            this.attachChild(child);
        }
        catch (err) {
            this.installing = false;
            this.closeIpc();
            if (!this.started)
                return;
            this.installFailed = true;
            const message = err instanceof Error ? err.message : String(err);
            this.setStatus({ state: 'failed', pid: undefined, progress: undefined, message });
            this.logger('error', `companion-pet shell install failed: ${message}`);
        }
    }
    attachChild(child) {
        this.ready = false;
        this.attachDecoders(child);
        this.readyTimer = setTimeout(() => {
            if (this.child === child && !this.ready) {
                this.logger('warn', `companion-pet shell not ready in ${this.readyTimeoutMs}ms`);
                this.handleChildGone(child, 'ready timeout');
            }
        }, this.readyTimeoutMs);
        this.readyTimer.unref?.();
        child.on('error', (err) => {
            this.logger('warn', `companion-pet shell spawn error: ${err.message}`);
            this.handleChildGone(child, `spawn error: ${err.message}`);
        });
        child.on('exit', (code, signal) => {
            if (this.child !== child)
                return;
            this.handleChildGone(child, `exited (code ${String(code)}, signal ${String(signal)})`);
        });
    }
    attachDecoders(child) {
        const decoder = new ShellLineDecoder((line) => {
            let message;
            try {
                message = JSON.parse(line);
            }
            catch {
                this.logger('warn', 'companion-pet shell sent invalid JSON');
                return;
            }
            if (!message || typeof message !== 'object')
                return;
            this.onShellMessage(child, message);
        }, { onError: (message) => this.logger('warn', `companion-pet shell protocol: ${message}`) });
        child.stdout?.on('data', (chunk) => decoder.push(chunk));
        child.stdout?.on('end', () => decoder.flush());
        child.stderr?.on('data', (chunk) => {
            this.stderrTail = (this.stderrTail + chunk.toString()).slice(-4096);
        });
    }
    openIpc() {
        const ipcPath = createIpcAddress(this.platform);
        return new Promise((resolve, reject) => {
            const server = createServer((socket) => this.onIpcConnection(socket));
            const onListenError = (err) => {
                server.removeListener('error', onListenError);
                try {
                    server.close();
                }
                catch { /* ignore */ }
                reject(err);
            };
            server.once('error', onListenError);
            server.listen(ipcPath, () => {
                server.removeListener('error', onListenError);
                server.on('error', (err) => this.logger('warn', `companion-pet shell IPC server error: ${err.message}`));
                this.ipcServer = server;
                this.ipcPath = ipcPath;
                if (this.platform !== 'win32') {
                    try {
                        chmodSync(ipcPath, 0o600);
                    }
                    catch { /* best effort */ }
                }
                resolve(ipcPath);
            });
        });
    }
    onIpcConnection(socket) {
        if (this.ipcSocket && !this.ipcSocket.destroyed) {
            socket.destroy();
            return;
        }
        this.ipcSocket = socket;
        socket.on('error', (err) => {
            this.logger('warn', `companion-pet shell IPC error: ${err.message}`);
        });
        socket.on('close', () => {
            if (this.ipcSocket !== socket)
                return;
            this.ipcSocket = null;
            this.pendingIpcWrites = [];
            const child = this.child;
            if (child)
                this.handleChildGone(child, 'shell IPC channel closed');
        });
        const queued = this.pendingIpcWrites;
        this.pendingIpcWrites = [];
        for (const line of queued)
            this.writeIpc(socket, line);
    }
    writeIpc(socket, line) {
        try {
            if (!socket.destroyed && socket.writable)
                socket.write(line);
        }
        catch (err) {
            this.logger('warn', `companion-pet shell IPC write failed: ${String(err)}`);
        }
    }
    endIpc() {
        const socket = this.ipcSocket;
        this.ipcSocket = null;
        this.pendingIpcWrites = [];
        if (socket && !socket.destroyed) {
            try {
                socket.end();
            }
            catch { /* ignore */ }
            socket.unref?.();
        }
        this.closeIpcServer();
    }
    closeIpc() {
        const socket = this.ipcSocket;
        this.ipcSocket = null;
        this.pendingIpcWrites = [];
        if (socket && !socket.destroyed) {
            try {
                socket.destroy();
            }
            catch { /* ignore */ }
        }
        this.closeIpcServer();
    }
    closeIpcServer() {
        const server = this.ipcServer;
        this.ipcServer = null;
        if (server) {
            try {
                server.close();
            }
            catch { /* ignore */ }
        }
        const ipcPath = this.ipcPath;
        this.ipcPath = null;
        if (ipcPath && this.platform !== 'win32') {
            try {
                rmSync(ipcPath, { force: true });
            }
            catch { /* ignore */ }
        }
    }
    scheduleChildKill(child) {
        const killTimer = setTimeout(() => {
            try {
                if (child.exitCode === null)
                    child.kill();
            }
            catch { /* ignore */ }
        }, 1500);
        killTimer.unref?.();
    }
    onShellMessage(child, message) {
        if (this.child !== child)
            return;
        switch (message.type) {
            case 'ready': {
                if (message.protocol !== SHELL_PROTOCOL_VERSION) {
                    this.logger('warn', `companion-pet shell protocol mismatch: ${String(message.protocol)}`);
                    this.handleChildGone(child, `protocol mismatch: ${String(message.protocol)}`);
                    return;
                }
                if (this.readyTimer !== null) {
                    clearTimeout(this.readyTimer);
                    this.readyTimer = null;
                }
                this.ready = true;
                this.retryCount = 0;
                this.lastPongAt = this.now();
                this.lastPingAt = 0;
                this.setStatus({ state: 'running', pid: child.pid, message: undefined, progress: undefined });
                const state = shellStateOf(this.service.state());
                const hello = {
                    type: 'hello',
                    protocol: SHELL_PROTOCOL_VERSION,
                    state,
                    pets: this.shellPets(),
                };
                this.lastSentState = JSON.stringify(state);
                this.sendTo(child, hello);
                this.sendApprovals();
                break;
            }
            case 'pong': {
                this.lastPongAt = this.now();
                break;
            }
            case 'answer-approval': {
                const id = typeof message.id === 'string' ? message.id : '';
                const outcome = message.outcome === 'rejected' ? 'rejected' : message.outcome === 'allowed-once' ? 'allowed-once' : undefined;
                if (!id || !outcome)
                    return;
                if (this.pendingAnswers.length < 32)
                    this.pendingAnswers.push({ id, outcome });
                this.approvals = this.approvals.filter((approval) => approval.id !== id);
                this.sendApprovals();
                break;
            }
            case 'interact': {
                const kind = message.kind === 'pet' || message.kind === 'feed' ? message.kind : undefined;
                if (!kind)
                    return;
                const result = this.service.interact(kind);
                const reply = {
                    type: 'interact-result',
                    id: typeof message.id === 'string' ? message.id : '',
                    ok: result.ok,
                    accepted: result.accepted,
                    ...(result.message === undefined ? {} : { message: result.message }),
                    points: result.points,
                    ...(result.error === undefined ? {} : { error: result.error }),
                };
                this.sendTo(child, reply);
                break;
            }
            case 'drag-end': {
                if (Number.isFinite(message.x) && Number.isFinite(message.y)) {
                    this.service.setConfig({ position: { x: Math.round(message.x), y: Math.round(message.y) } });
                    this.pushStateIfChanged(true);
                }
                break;
            }
            case 'set-visible': {
                if (typeof message.visible === 'boolean')
                    this.service.setVisible(message.visible);
                break;
            }
            case 'log': {
                const level = message.level === 'error' ? 'error' : message.level === 'warn' ? 'warn' : 'info';
                this.logger(level, `companion-pet shell: ${String(message.message).slice(0, 500)}`);
                break;
            }
            default:
                break;
        }
    }
    shellPets() {
        const pets = this.service.pets();
        return pets.map((pet) => {
            const rewrite = (url) => {
                if (!url)
                    return url;
                try {
                    const resolved = resolveAsset(this.service, new URL(url, 'http://localhost').pathname);
                    if (resolved)
                        return pathToFileURL(resolved.file).href;
                }
                catch { /* fall through to the URL */ }
                return url;
            };
            const spritesheetUrl = rewrite(pet.spritesheetUrl) ?? pet.spritesheetUrl;
            const previewUrl = rewrite(pet.previewUrl);
            return {
                ...pet,
                spritesheetUrl,
                ...(previewUrl === undefined ? {} : { previewUrl }),
            };
        });
    }
    pushStateIfChanged(force = false) {
        const child = this.child;
        if (!child || !this.ready)
            return;
        const state = shellStateOf(this.service.state());
        const json = JSON.stringify(state);
        if (!force && json === this.lastSentState)
            return;
        this.lastSentState = json;
        this.sendTo(child, { type: 'state', state });
    }
    sendApprovals() {
        if (this.child && this.ready)
            this.sendTo(this.child, { type: 'approvals', approvals: this.approvals });
    }
    sendTo(_child, message) {
        try {
            const line = encodeShellLine(message);
            const socket = this.ipcSocket;
            if (!socket || socket.destroyed || !socket.writable) {
                if (this.pendingIpcWrites.length < MAX_PENDING_IPC_LINES)
                    this.pendingIpcWrites.push(line);
                return;
            }
            this.writeIpc(socket, line);
        }
        catch (err) {
            this.logger('warn', `companion-pet shell write failed: ${String(err)}`);
        }
    }
    handleChildGone(child, reason) {
        if (this.child !== child) {
            try {
                child.kill();
            }
            catch { /* ignore */ }
            return;
        }
        this.child = null;
        this.ready = false;
        this.clearChildTimers();
        this.closeIpc();
        try {
            child.kill();
        }
        catch { /* ignore */ }
        const tail = this.stderrTail.trim().slice(-300);
        const message = tail ? `${reason}: ${tail}` : reason;
        this.logger('warn', `companion-pet shell stopped: ${message}`);
        this.retryCount += 1;
        if (this.retryCount > MAX_RETRY_ATTEMPTS) {
            this.installFailed = true;
            this.setStatus({ state: 'failed', pid: undefined, message });
            return;
        }
        const delay = DEFAULT_RETRY_DELAYS_MS[Math.min(this.retryCount - 1, DEFAULT_RETRY_DELAYS_MS.length - 1)] ?? 10000;
        this.nextAttemptAt = this.now() + delay;
        this.setStatus({ state: 'starting', pid: undefined, message: `${message}（${delay}ms 后重试）`, attempt: this.retryCount });
    }
}
//# sourceMappingURL=shell-supervisor.js.map