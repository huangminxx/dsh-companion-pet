import type { ActivityPhase, PetAnimation, PetDiagnostic } from './types.js';
export interface PetManifestV2Sprite2d {
    spritesheetPath: string;
    cell?: {
        width: number;
        height: number;
    };
    columns?: number;
    spriteVersionNumber?: number;
    frames?: number[];
    tracks?: Record<string, {
        durations?: number[];
        loop?: boolean;
        fallback?: string;
    }>;
}
export interface PetManifestV2 {
    petManifestVersion: 2;
    id: string;
    displayName: string;
    description?: string;
    license: string;
    renderer: 'sprite2d' | 'live2d' | 'frames2d';
    sprite2d?: PetManifestV2Sprite2d;
    sequences?: Partial<Record<ActivityPhase, PetAnimation[]>>;
    remarks?: Record<string, unknown>;
    [key: string]: unknown;
}
export interface ManifestValidationResult {
    ok: boolean;
    value?: PetManifestV2;
    diagnostics: PetDiagnostic[];
}
export declare function validatePetManifestV2(input: unknown): ManifestValidationResult;
export declare const ALLOWED_MANIFEST_V2_KEYS: string[];
//# sourceMappingURL=manifest-v2.d.ts.map