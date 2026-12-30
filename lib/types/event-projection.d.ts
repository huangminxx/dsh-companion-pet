import type { PetActivityInput } from './types.js';
export interface ProjectionRuntime {
    activeTools: Set<string>;
    stepHadFailure: boolean;
}
export declare function emptyProjectionRuntime(): ProjectionRuntime;
export interface SessionEventLike {
    type: string;
    data?: any;
}
/**
 * DSH 0.3.0-rc.2 has no `activity/status` event; project the official session
 * events into the seven ActivityPhase values instead (same mapping as the
 * reference companion-pet implementation).
 */
export declare function projectOfficialEvent(event: SessionEventLike, runtime: ProjectionRuntime): PetActivityInput | undefined;
/** Optional live assistant-stream projection (thinking / review). */
export declare function projectAssistantStreamFrame(frame: any): PetActivityInput | undefined;
/** Legacy activity/status payload: accept only the seven legal phases. */
export declare function parseLegacyActivityStatus(data: unknown): PetActivityInput | undefined;
//# sourceMappingURL=event-projection.d.ts.map