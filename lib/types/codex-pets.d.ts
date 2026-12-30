import type { PetDefinitionView, PetDiagnostic } from './types.js';
export declare const CODEX_PETS_ASSET_SUBDIR = "codex-pets";
export declare const CODEX_PETS_URL_PREFIX = "/companion-pet-assets/codex-pets";
/** Directory of the shipped assets, relative to this module's location. */
export declare function defaultCodexPetsDir(): string;
export interface LoadCodexPetsResult {
    definitions: PetDefinitionView[];
    diagnostics: PetDiagnostic[];
}
/** Build the nine built-in Codex pet definitions from assets/codex-pets. */
export declare function loadCodexPets(assetsDir?: string): LoadCodexPetsResult;
/** Standalone hash verification over the 9 full sheets and 9 preview strips. */
export declare function verifyCodexPets(assetsDir?: string): PetDiagnostic[];
//# sourceMappingURL=codex-pets.d.ts.map