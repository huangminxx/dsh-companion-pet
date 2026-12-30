export type ActivityPhase = 'idle' | 'waiting' | 'thinking' | 'tool' | 'review' | 'done' | 'failed';
export declare const ACTIVITY_PHASES: readonly ActivityPhase[];
export declare function isActivityPhase(value: unknown): value is ActivityPhase;
export type PetAnimation = 'idle' | 'running-right' | 'running-left' | 'waving' | 'jumping' | 'failed' | 'waiting' | 'running' | 'review';
export declare const PET_ANIMATIONS: readonly PetAnimation[];
export interface PetCell {
    width: number;
    height: number;
}
export interface PetTrackDef {
    frames: number[];
    durations: number[];
    loop: boolean;
    fallback?: PetAnimation;
}
export interface PetAnimationDef {
    row: number;
    frameCount: number;
    durationsMs: number[];
}
export interface PetLookDef {
    rows: [number, number];
    activeStates: PetAnimation[];
}
/** The per-pet view the Client consumes. */
export interface PetDefinitionView {
    id: string;
    displayName: string;
    description: string;
    renderer: 'sprite2d';
    cell: PetCell;
    columns: number;
    atlasRows: number;
    frames: number[];
    animations: Record<PetAnimation, PetAnimationDef>;
    idleSlowDurationsMs: number[];
    /** Frame indices of the waiting animation that show closed eyes (occasional-blink support). */
    waitingBlinkFrames?: number[];
    look?: PetLookDef;
    spritesheetUrl: string;
    previewUrl?: string;
    builtin: boolean;
    damaged?: boolean;
}
export interface PetDisplayConfig {
    visible: boolean;
    size: number;
    right: number;
    bottom: number;
    bubbleScale: number;
}
export interface PetSessionBubble {
    sessionId: string;
    animation: PetAnimation;
    bubble: string;
    phase: ActivityPhase;
    whisper?: string;
    /** Live model reasoning text while this session is in the thinking phase. */
    thinking?: string;
    sessionTitle?: string;
}
export interface PetAffinityView {
    points: number;
    rank: string;
    rankIndex: number;
    nextThreshold: number;
    petCooldown: boolean;
    feedCooldown: boolean;
}
export interface PetStateView {
    animation: PetAnimation;
    phase: ActivityPhase;
    /** Session whose state/bubble is currently shown (undefined when none). */
    sessionId?: string;
    bubble?: string;
    /** Live model reasoning text for the currently shown session (thinking phase). */
    thinking?: string;
    /** Current session title, shown as the first line of the thinking bubble. */
    sessionTitle?: string;
    sessionActive: boolean;
    sessions?: PetSessionBubble[];
    affinity: PetAffinityView;
    display: PetDisplayConfig;
    pet: {
        id: string;
        displayName: string;
        description: string;
    };
    name: string;
    skin?: string;
    treats: {
        stocked: number;
        max: number;
    };
    statusBubbles?: 'on' | 'off';
    panelActions?: Array<{
        id: string;
        label: string;
    }>;
    announcement?: {
        text: string;
        until?: number;
    };
    enabled: boolean;
}
export interface PetInteractResult {
    ok: boolean;
    kind: 'pet' | 'feed';
    accepted: boolean;
    points: number;
    affinity: PetAffinityView;
    treats: {
        stocked: number;
        max: number;
    };
    message?: string;
    error?: 'cooldown' | 'no-treats' | 'bad-request';
}
export interface PetActivityInput {
    phase: ActivityPhase;
    line?: string;
    phrase?: string;
}
export interface PetStateSnapshot {
    animation: PetAnimation;
    bubble?: string;
    animationStartedAt: number;
    phase: ActivityPhase;
    sessionActive: boolean;
}
export interface PetDiagnostic {
    level: 'warn' | 'error';
    code: string;
    message: string;
    petId?: string;
    path?: string;
}
//# sourceMappingURL=types.d.ts.map