import type { ReactElement } from 'react';
import { type PetStore } from './pet-store.js';
export interface PetDockEntryProps {
    store?: PetStore;
    approvalSource?: ApprovalSource;
    /** Open another DSH session when the "+N" badge is clicked. */
    openSession?: (sessionId: string) => void;
}
export interface ApprovalInteractionLike {
    kind?: string;
    answerable?: boolean;
    answer?: (outcome: 'allowed-once' | 'rejected') => Promise<unknown> | unknown;
    toolName?: string;
    reason?: string;
}
export interface ApprovalSource {
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => ReadonlyMap<string, ApprovalInteractionLike>;
}
export declare function PetDockEntry({ store, approvalSource, openSession }: PetDockEntryProps): ReactElement | null;
//# sourceMappingURL=PetDockEntry.d.ts.map