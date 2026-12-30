import type { PetDisplayConfig } from './types.js';
export declare const DISPLAY_SIZE_MIN = 32;
export declare const DISPLAY_SIZE_MAX = 1024;
export declare const DISPLAY_INSET_MAX = 10000;
export declare const BUBBLE_SCALE_MIN = 0.5;
export declare const BUBBLE_SCALE_MAX = 2;
export declare const PET_NAME_MAX_LENGTH = 32;
export declare const SHELL_OPACITY_MIN = 0.3;
export declare const SHELL_OPACITY_MAX = 1;
export declare const DISPLAY_POSITION_LIMIT = 100000;
export declare const DEFAULT_DISPLAY: PetDisplayConfig;
export interface PetAffinityRecord {
    points: number;
    lastPetAt: number;
    lastFeedAt: number;
    pets: number;
    feeds: number;
    petRejects: number;
    feedRejects: number;
    turns: number;
}
export interface PetTreatsRecord {
    treats: number;
    lastTreatGrantAt: number;
    turnsAtLastTreatGrant: number;
}
export interface PetPersist {
    petId: string;
    names: Record<string, string>;
    skins: Record<string, string>;
    affinity: PetAffinityRecord;
    treats: PetTreatsRecord;
    display: PetDisplayConfig;
    gameplay: Record<string, unknown>;
}
export declare function defaultPersist(): PetPersist;
export declare function clampDisplay(input: Partial<PetDisplayConfig> | undefined, base?: PetDisplayConfig): PetDisplayConfig;
export interface NormalizeResult {
    value: PetPersist;
    diagnostics: string[];
}
/** Normalize arbitrary persisted JSON back into a safe PetPersist. Never throws. */
export declare function normalizePersist(raw: unknown): NormalizeResult;
export declare function getDshHome(env?: NodeJS.ProcessEnv): string;
export declare class PetLedger {
    readonly home: string;
    readonly file: string;
    constructor(home?: string);
    read(): PetPersist;
    write(value: PetPersist): void;
}
//# sourceMappingURL=persist.d.ts.map