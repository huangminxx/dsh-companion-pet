import type { ActivityPhase, PetAnimation, PetDefinitionView, PetDiagnostic, PetTrackDef } from './types.js';
export declare const DEFAULT_FRAME_COUNTS: number[];
export declare const DEFAULT_TRACK_PATTERNS: Record<PetAnimation, {
    durations: number[];
    loop: boolean;
    fallback?: PetAnimation;
}>;
export declare function normalizeDurations(durations: readonly number[] | undefined, count: number): number[];
interface ParsedManifest {
    definition?: Omit<PetDefinitionView, 'spritesheetUrl' | 'previewUrl' | 'builtin'>;
    spritesheetRelative?: string;
    diagnostics: PetDiagnostic[];
}
/** Parse a v1 / v2 pet.json at `manifestPath` (strict v2, lenient v1). */
export declare function parsePetManifest(manifestPath: string): ParsedManifest;
export interface PetRegistryOptions {
    codexPetsDir?: string;
    dshHome?: string;
    scanExternal?: boolean;
}
export declare class PetRegistry {
    readonly definitions: PetDefinitionView[];
    readonly diagnostics: PetDiagnostic[];
    /** petId -> absolute directory containing its pet.json (user pets only). */
    private readonly userDirs;
    assetsDir: string;
    constructor(opts?: PetRegistryOptions);
    private scanUserPets;
    list(): PetDefinitionView[];
    get(id: string): PetDefinitionView | undefined;
    get default(): PetDefinitionView | undefined;
    userDirOf(id: string): string | undefined;
}
export declare function buildSequenceMap(raw: unknown): Partial<Record<ActivityPhase, PetAnimation[]>> | undefined;
export type { PetTrackDef };
//# sourceMappingURL=registry.d.ts.map