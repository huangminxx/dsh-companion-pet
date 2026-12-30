import type { PetAnimation, PetDefinitionView } from '../types.js';
export interface ScaledCell {
    w: number;
    h: number;
}
/** display.size is the pet height; width follows the cell aspect ratio. */
export declare function scaledCellSize(cellWidth: number, cellHeight: number, size: number): ScaledCell;
export interface FramePosition {
    x: number;
    y: number;
}
/** Pixel (negative background-position) coordinates for one cell. */
export declare function framePosition(cellWidth: number, cellHeight: number, size: number, row: number, col: number): FramePosition;
/** Pixel background-size for the full atlas. */
export declare function atlasSize(cellWidth: number, cellHeight: number, size: number, columns: number, atlasRows: number): ScaledCell;
/** Codex original percentage formula: col/(columns-1)*100%, row/(rows-1)*100%. */
export declare function codexBackgroundPosition(col: number, row: number, columns: number, rows: number): string;
/** Truncate/pad a duration array to exactly `count` entries, cycling valid values. */
export declare function trimTrack(durations: readonly number[], count: number): number[];
export interface LookFrame {
    dir: number;
    row: number;
    col: number;
}
export declare function pickLookFrame(dx: number, dy: number): LookFrame | null;
export declare const LOOK_ACTIVE_STATES: readonly PetAnimation[];
export interface SpriteFrame {
    row: number;
    col: number;
    dur: number;
}
export interface FramePlan {
    frames: SpriteFrame[];
    loopStart: number | null;
}
export declare function animFrames(def: PetDefinitionView, animation: PetAnimation): SpriteFrame[];
/**
 * Codex v2 `b()` playback plan:
 *  - paused: [anim[0]], no loop
 *  - state idle: idleSlow looped
 *  - loop=true: the animation looped
 *  - otherwise: anim x3 then idleSlow looped
 */
export declare function buildFramePlan(def: PetDefinitionView, state: PetAnimation, paused: boolean, loop: boolean): FramePlan;
//# sourceMappingURL=spritesheet.d.ts.map