// Shared types between the Host and Client halves (no runtime code with effects).
export const ACTIVITY_PHASES = [
    'idle', 'waiting', 'thinking', 'tool', 'review', 'done', 'failed',
];
export function isActivityPhase(value) {
    return typeof value === 'string' && ACTIVITY_PHASES.includes(value);
}
export const PET_ANIMATIONS = [
    'idle', 'running-right', 'running-left', 'waving', 'jumping', 'failed', 'waiting', 'running', 'review',
];
//# sourceMappingURL=types.js.map