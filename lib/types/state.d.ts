import type { ActivityPhase, PetActivityInput, PetAnimation, PetStateSnapshot } from './types.js';
export declare const DEFAULT_CELEBRATE_MS = 2400;
export declare const DEFAULT_FAILURE_MS = 2400;
export interface PetStateConfig {
    celebrateMs: number;
    failureMs: number;
}
export declare const defaultPetStateConfig: PetStateConfig;
export declare function animationForPhase(phase: ActivityPhase): PetAnimation;
export declare function rowOf(animation: PetAnimation): number;
export declare class PetStateMachine {
    private readonly now;
    private phase;
    private line;
    private phrase;
    private sessionActive;
    private doneAt;
    private failedAt;
    private readonly config;
    constructor(config?: Partial<PetStateConfig>, now?: () => number);
    onActivityStatus(input: PetActivityInput): void;
    onSessionActive(): void;
    onSessionDisposed(): void;
    render(): PetStateSnapshot;
}
//# sourceMappingURL=state.d.ts.map