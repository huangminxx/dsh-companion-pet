export interface ApprovalAnswerer {
    kind?: string;
    answerable?: boolean;
    toolName?: string;
    reason?: string;
    answer?: (outcome: 'allowed-once' | 'rejected') => unknown;
}
export interface ApprovalSource {
    subscribe(listener: () => void): () => void;
    getSnapshot(): ReadonlyMap<string, ApprovalAnswerer>;
}
export interface ShellStateSnapshot {
    state?: {
        shell?: {
            state?: string;
        };
    } | null;
}
export interface ShellStateSource {
    subscribe(listener: () => void): () => void;
    getSnapshot(): ShellStateSnapshot;
}
export interface ApprovalBridgeOptions {
    source?: ApprovalSource;
    shellState?: ShellStateSource;
    fetchImpl?: typeof fetch;
    /** Long-poll wait in seconds for /approvals/answers. */
    waitSeconds?: number;
}
/**
 * Bridges DSH's client-side PendingInteraction approvals to the desktop shell:
 *  - posts the currently pending approvals so shell buttons can render;
 *  - long-polls shell answers (works even when the DSH window is minimized);
 *  - resolves the original PendingApproval through its own answer() method.
 * This never intercepts the approval waterfall itself, so the normal DSH
 * approval UI and this bridge can be used interchangeably.
 */
export declare function startApprovalBridge(options: ApprovalBridgeOptions): () => void;
//# sourceMappingURL=approvals.d.ts.map