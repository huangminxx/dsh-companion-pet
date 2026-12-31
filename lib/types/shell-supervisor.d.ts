import { spawn as nodeSpawn } from 'node:child_process';
import type { PetService } from './service.js';
import { type ShellApproval } from './shell-protocol.js';
import { type EnsureShellRuntimeOptions, type ShellRuntime } from './shell-runtime.js';
import type { PetDisplayConfig, PetShellStatus } from './types.js';
export type PetSurface = NonNullable<PetDisplayConfig['surface']>;
export interface ShellSupervisorOptions {
    service: PetService;
    home: string;
    /** Package `shell/` directory. Defaults to ../shell relative to the built lib/index.js. */
    shellSourceDir?: string;
    platform?: NodeJS.Platform;
    arch?: string;
    env?: NodeJS.ProcessEnv;
    now?: () => number;
    desktopHost?: boolean;
    logger?: (level: 'info' | 'warn' | 'error', message: string) => void;
    /** Test hooks. */
    ensureRuntimeImpl?: (options: EnsureShellRuntimeOptions) => Promise<ShellRuntime>;
    spawnImpl?: typeof nodeSpawn;
    pollMs?: number;
    heartbeatMs?: number;
    readyTimeoutMs?: number;
}
export declare class ShellSupervisor {
    private readonly service;
    private readonly home;
    private readonly shellSourceDir;
    private readonly platform;
    private readonly arch;
    private readonly env;
    private readonly now;
    private readonly desktopHost;
    private readonly logger;
    private readonly ensureRuntimeImpl;
    private readonly spawnImpl;
    private readonly pollMs;
    private readonly heartbeatMs;
    private readonly readyTimeoutMs;
    private statusValue;
    private child;
    private ready;
    private started;
    private stopping;
    private installing;
    private timer;
    private readyTimer;
    private retryTimer;
    private retryCount;
    private nextAttemptAt;
    private installFailed;
    private lastPongAt;
    private lastPingAt;
    private lastSentState;
    private stderrTail;
    private runtime;
    private approvals;
    private pendingAnswers;
    private ipcServer;
    private ipcSocket;
    private ipcPath;
    private pendingIpcWrites;
    constructor(options: ShellSupervisorOptions);
    static detectDesktopHost(platform: NodeJS.Platform, env?: NodeJS.ProcessEnv): boolean;
    status(): PetShellStatus;
    /** Pending approvals reported by the DSH client; forwarded to the shell for its buttons. */
    setApprovals(input: unknown): ShellApproval[];
    /** Answers collected from the desktop shell, consumed by the client bridge. */
    takeAnswers(): Array<{
        id: string;
        outcome: 'allowed-once' | 'rejected';
    }>;
    get runtimeInstalled(): boolean;
    private requestedSurface;
    private attemptFor;
    private setStatus;
    private effectiveSurface;
    start(): void;
    stop(): void;
    /** Restart the desktop shell, retrying installation/spawn. */
    restart(): PetShellStatus;
    private clearChildTimers;
    private tick;
    private startShell;
    private attachChild;
    private attachDecoders;
    private openIpc;
    private onIpcConnection;
    private writeIpc;
    private endIpc;
    private closeIpc;
    private closeIpcServer;
    private scheduleChildKill;
    private onShellMessage;
    private shellPets;
    private pushStateIfChanged;
    private sendApprovals;
    private sendTo;
    private handleChildGone;
}
//# sourceMappingURL=shell-supervisor.d.ts.map