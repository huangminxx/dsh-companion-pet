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
/** How long a static look frame stays after the pointer stops moving (then idle animation resumes). */
export declare const LOOK_POINTER_IDLE_MS = 2000;
export declare function PetSprite(props: PetSpriteProps): ReactElement;
//# sourceMappingURL=PetSprite.d.ts.map