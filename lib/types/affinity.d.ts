import type { PetAffinityView } from './types.js';
import type { PetAffinityRecord } from './persist.js';
export declare const AFFINITY_MAX = 999999999;
export declare const PET_COOLDOWN_MS = 10000;
export declare const FEED_COOLDOWN_MS = 30000;
export declare const AFFINITY_RANKS: readonly ["幼鲸", "伙伴", "挚友", "深海羁绊", "心有灵犀", "传说羁绊", "神话羁绊", "永恒之契", "鲸生共渡"];
export declare const AFFINITY_THRESHOLDS: number[];
export declare function rankOf(points: number): {
    rank: string;
    rankIndex: number;
    nextThreshold: number;
};
export declare function affinityView(rec: PetAffinityRecord, now?: number): PetAffinityView;
export declare function tryPet(rec: PetAffinityRecord, now?: number): 'accepted' | 'cooldown';
export declare function tryFeed(rec: PetAffinityRecord, now?: number): 'accepted' | 'cooldown';
//# sourceMappingURL=affinity.d.ts.map