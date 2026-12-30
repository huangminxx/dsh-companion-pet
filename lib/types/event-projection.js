import { isActivityPhase } from './types.js';
export function emptyProjectionRuntime() {
    return { activeTools: new Set(), stepHadFailure: false };
}
/**
 * DSH 0.3.0-rc.2 has no `activity/status` event; project the official session
 * events into the seven ActivityPhase values instead (same mapping as the
 * reference companion-pet implementation).
 */
export function projectOfficialEvent(event, runtime) {
    const data = event.data ?? {};
    switch (event.type) {
        case 'turn/start':
            runtime.activeTools.clear();
            runtime.stepHadFailure = false;
            return { phase: 'waiting' };
        case 'step/start':
            runtime.activeTools.clear();
            runtime.stepHadFailure = false;
            return { phase: 'waiting' };
        case 'assistant/message':
            return { phase: 'review' };
        case 'tool/call': {
            const callId = String(data.callId ?? '');
            if (callId)
                runtime.activeTools.add(callId);
            return { phase: 'tool' };
        }
        case 'tool/result': {
            const callId = String(data.message?.toolCallId ?? '');
            if (callId)
                runtime.activeTools.delete(callId);
            const failed = data.error !== undefined || data.message?.isError === true;
            if (failed)
                runtime.stepHadFailure = true;
            if (runtime.activeTools.size > 0)
                return { phase: 'tool' };
            return runtime.stepHadFailure ? { phase: 'failed' } : { phase: 'thinking' };
        }
        case 'turn/end': {
            runtime.activeTools.clear();
            runtime.stepHadFailure = false;
            const kind = data.reason?.kind;
            if (kind === 'completed')
                return { phase: 'done' };
            if (kind === 'blocked')
                return { phase: 'waiting' };
            if (kind === 'aborted')
                return { phase: 'idle' };
            if (kind === 'error' || kind === 'max-tokens' || kind === 'interrupted')
                return { phase: 'failed' };
            return { phase: 'idle' };
        }
        default:
            return undefined;
    }
}
/** Optional live assistant-stream projection (thinking / review). */
export function projectAssistantStreamFrame(frame) {
    if (!frame || frame.type !== 'chunk' || !frame.chunk)
        return undefined;
    const chunk = frame.chunk;
    if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string' && chunk.text.length > 0) {
        return { phase: 'thinking' };
    }
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text.length > 0) {
        return { phase: 'review' };
    }
    return undefined;
}
/** Legacy activity/status payload: accept only the seven legal phases. */
export function parseLegacyActivityStatus(data) {
    if (typeof data !== 'object' || data === null)
        return undefined;
    const d = data;
    if (!isActivityPhase(d.phase))
        return undefined;
    const out = { phase: d.phase };
    if (typeof d.line === 'string')
        out.line = d.line;
    if (typeof d.phrase === 'string')
        out.phrase = d.phrase;
    return out;
}
//# sourceMappingURL=event-projection.js.map