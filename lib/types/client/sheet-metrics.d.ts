import type { PetDefinitionView } from '../types.js';
/**
 * Per-cell top-of-visible-art ratio (0..1 of the cell height), row-major by
 * [atlasRow][column]. Used to place the thinking bubble 2px above the pet's
 * actual head instead of above the transparent top margin of its cell.
 */
export type SheetTops = readonly (readonly number[])[];
export declare function loadSheetTops(def: PetDefinitionView): Promise<SheetTops | null>;
//# sourceMappingURL=sheet-metrics.d.ts.map