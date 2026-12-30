import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PetService } from './service.js';
import type { PetShellStatus } from './types.js';
export declare const API_PREFIX = "/api/companion-pet";
export declare const ASSET_PREFIX = "/companion-pet-assets";
export interface WebRouteLike {
    kind: 'exact' | 'prefix';
    path: string;
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
    auth?: 'anonymous' | 'required' | 'deny';
}
export interface WebServerLike {
    register(route: WebRouteLike): () => void;
}
interface AssetResolution {
    file: string;
    contentType: string;
}
export declare function resolveAsset(service: PetService, pathname: string): AssetResolution | undefined;
export interface ShellControl {
    status(): PetShellStatus;
    restart(): PetShellStatus;
    setApprovals(input: unknown): unknown;
    takeAnswers(): Array<{
        id: string;
        outcome: 'allowed-once' | 'rejected';
    }>;
}
export declare function registerPetRoutes(webServer: WebServerLike, service: PetService, shell?: ShellControl): () => void;
/** Helper for tests: whether a relative asset path passes basic validation. */
export declare function isValidAssetRelative(rel: string): boolean;
export {};
//# sourceMappingURL=routes.d.ts.map