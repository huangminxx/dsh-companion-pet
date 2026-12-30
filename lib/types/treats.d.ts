import type { PetTreatsRecord } from './persist.js';
export declare const MAX_TREATS = 20;
export declare const TURNS_PER_TREAT = 30;
export declare const TIME_TREAT_MS: number;
export interface TreatGrant {
    granted: number;
    record: PetTreatsRecord;
}
/** Award stored treats from the two reference rules (every 30 turns; every 300 min). */
export declare function grantTreats(rec: PetTreatsRecord, now?: number): TreatGrant;
/** Count one completed turn, then apply the turn-based treat rule. */
export declare function onTurnCompleted(rec: PetTreatsRecord, now?: number): TreatGrant;
export declare function spendTreat(rec: PetTreatsRecord): boolean;
//# sourceMappingURL=treats.d.ts.map