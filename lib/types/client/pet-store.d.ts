import type { PetDefinitionView, PetStateView } from '../types.js';
export interface PetFeedback {
    text: string;
    until: number;
}
export interface PetStoreSnapshot {
    status: 'loading' | 'ready' | 'error';
    state: PetStateView | null;
    pets: PetDefinitionView[];
    feedback: PetFeedback | null;
}
export declare const POLL_MS = 2000;
export declare const FEEDBACK_MS = 2600;
type Listener = () => void;
/**
 * Polls /api/companion-pet/state every 2s with a monotonic sequence guard and
 * visibility-aware scheduling. Missing the network keeps the last snapshot.
 */
export declare class PetStore {
    private snapshot;
    private listeners;
    private seq;
    private timer;
    private started;
    private readonly fetchImpl;
    private readonly doc;
    constructor(opts?: {
        fetchImpl?: typeof fetch;
        doc?: Document;
    });
    getSnapshot: () => PetStoreSnapshot;
    subscribe: (listener: Listener) => (() => void);
    private emit;
    start(): void;
    stop(): void;
    private onVisibility;
    private schedule;
    loadPets(): Promise<void>;
    poll(): Promise<void>;
    showFeedback(text: string): void;
    post(path: string, body: unknown): Promise<any>;
    interact(kind: 'pet' | 'feed'): Promise<any>;
}
export declare const petStore: PetStore;
export {};
//# sourceMappingURL=pet-store.d.ts.map