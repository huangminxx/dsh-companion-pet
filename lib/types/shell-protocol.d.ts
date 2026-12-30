import type { PetDefinitionView, PetDisplayConfig, PetStateView } from './types.js';
/** Line-delimited JSON protocol between the Host supervisor and the desktop shell. */
export declare const SHELL_PROTOCOL_VERSION = 1;
export declare const MAX_SHELL_LINE_BYTES: number;
export type ShellInteractKind = 'pet' | 'feed';
export interface ShellHello {
    type: 'hello';
    protocol: 1;
    state: PetStateView;
    pets: PetDefinitionView[];
}
export interface ShellStateMessage {
    type: 'state';
    state: PetStateView;
}
export interface ShellApproval {
    id: string;
    toolName?: string;
    reason?: string;
}
export interface ShellInteractResult {
    type: 'interact-result';
    id: string;
    ok: boolean;
    accepted?: boolean;
    message?: string;
    points?: number;
    error?: string;
}
export type HostToShell = ShellHello | ShellStateMessage | ShellInteractResult | {
    type: 'approvals';
    approvals: ShellApproval[];
} | {
    type: 'ping';
    t: number;
} | {
    type: 'shutdown';
};
export type ShellToHost = {
    type: 'ready';
    protocol: 1;
} | {
    type: 'pong';
    t: number;
} | {
    type: 'interact';
    id: string;
    kind: ShellInteractKind;
} | {
    type: 'answer-approval';
    id: string;
    outcome: 'allowed-once' | 'rejected';
} | {
    type: 'drag-end';
    x: number;
    y: number;
} | {
    type: 'set-visible';
    visible: boolean;
} | {
    type: 'log';
    level: 'info' | 'warn' | 'error';
    message: string;
};
export declare function encodeShellLine(message: HostToShell | ShellToHost): string;
/**
 * Incremental decoder for newline-delimited messages. Emits only complete
 * lines, strips CR, ignores blank lines and drops (without throwing) any line
 * that is too long; bad JSON is reported through `onError` by the caller's
 * parser if it decodes there. This class intentionally does not JSON.parse.
 */
export declare class ShellLineDecoder {
    private readonly onLine;
    private readonly options;
    private buffer;
    constructor(onLine: (line: string) => void, options?: {
        maxBytes?: number;
        onError?: (message: string) => void;
    });
    push(chunk: string | Buffer): void;
    /** Feed a final non-newline-terminated chunk at stream end (defensive). */
    flush(): void;
}
/** Build a shell-safe snapshot: drop multi-session chatter the shell does not render. */
export declare function shellStateOf(state: PetStateView): PetStateView;
export interface ShellWindowDisplay {
    visible: boolean;
    size: number;
    opacity: number;
    position: {
        x: number;
        y: number;
    } | null;
    hideOnFullscreen: boolean;
    surface: NonNullable<PetDisplayConfig['surface']>;
}
export declare function shellDisplayOf(display: PetDisplayConfig): ShellWindowDisplay;
//# sourceMappingURL=shell-protocol.d.ts.map