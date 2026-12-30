import type { CSSProperties, ReactElement } from 'react';
import type { PetAnimation, PetDefinitionView, PetDisplayConfig } from '../types.js';
export interface PetSpriteProps {
    def: PetDefinitionView;
    animation: PetAnimation;
    display: PetDisplayConfig;
    paused?: boolean;
    onPet?: () => void;
    /** Called whenever a different atlas cell (row, col) is painted. */
    onFrameCell?: (row: number, col: number) => void;
    style?: CSSProperties;
}
export declare function PetSprite(props: PetSpriteProps): ReactElement;
//# sourceMappingURL=PetSprite.d.ts.map