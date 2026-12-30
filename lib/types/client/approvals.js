import { apiUrl } from './urls.js';
const LOCAL_ANSWER_TTL_MS = 15000;
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
/**
 * Bridges DSH's client-side PendingInteraction approvals to the desktop shell:
 *  - posts the currently pending approvals so shell buttons can render;
 *  - long-polls shell answers (works even when the DSH window is minimized);
 *  - resolves the original PendingApproval through its own answer() method.
 * This never intercepts the approval waterfall itself, so the normal DSH
 * approval UI and this bridge can be used interchangeably.
 */
export function startApprovalBridge(options) {
    const source = options.source;
    if (!source || typeof source.subscribe !== 'function')
        return () => { };
    const fetcher = options.fetchImpl ?? ((input, init) => fetch(input, init));
    const waitSeconds = Math.max(0, Math.min(30, options.waitSeconds ?? 15));
    let stopped = false;
    let lastPosted = '';
    let loopRunning = false;
    let abortController = null;
    const localAnswered = new Map();
    function shellRunning() {
        return options.shellState?.getSnapshot()?.state?.shell?.state === 'running';
    }
    function cleanupAnswered() {
        const now = Date.now();
        const snapshot = source.getSnapshot();
        for (const [id, at] of [...localAnswered]) {
            if (now - at > LOCAL_ANSWER_TTL_MS || !snapshot?.has(id))
                localAnswered.delete(id);
        }
    }
    function currentList() {
        const out = [];
        const snapshot = source.getSnapshot();
        if (!snapshot)
            return out;
        for (const [id, value] of snapshot) {
            if (!value || value.kind !== 'approval' || value.answerable === false || typeof value.answer !== 'function')
                continue;
            if (localAnswered.has(id))
                continue;
            out.push({
                id,
                ...(typeof value.toolName === 'string' && value.toolName ? { toolName: value.toolName.slice(0, 200) } : {}),
                ...(typeof value.reason === 'string' && value.reason ? { reason: value.reason.slice(0, 500) } : {}),
            });
        }
        return out;
    }
    function postApprovals(force = false) {
        if (stopped)
            return;
        const list = currentList();
        const json = JSON.stringify(list);
        if (!force && json === lastPosted)
            return;
        lastPosted = json;
        try {
            void fetcher(apiUrl('api/companion-pet/approvals'), {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ approvals: list }),
                cache: 'no-store',
            }).catch(() => { lastPosted = ''; });
        }
        catch {
            lastPosted = '';
        }
    }
    function processAnswers(answers) {
        if (!answers || answers.length === 0)
            return;
        const snapshot = source.getSnapshot();
        for (const answer of answers) {
            if (!answer || typeof answer.id !== 'string')
                continue;
            const pending = snapshot?.get(answer.id);
            if (!pending || pending.kind !== 'approval' || pending.answerable === false || typeof pending.answer !== 'function')
                continue;
            const outcome = answer.outcome === 'rejected' ? 'rejected' : 'allowed-once';
            localAnswered.set(answer.id, Date.now());
            try {
                const result = pending.answer(outcome);
                if (result && typeof result.then === 'function') {
                    void result.catch(() => { });
                }
            }
            catch { /* the pending interaction may have settled already */ }
        }
        cleanupAnswered();
        postApprovals();
    }
    async function pollLoop() {
        const controller = new AbortController();
        abortController = controller;
        loopRunning = true;
        try {
            while (!stopped && shellRunning() && currentList().length > 0) {
                try {
                    const res = await fetcher(apiUrl(`api/companion-pet/approvals/answers?wait=${waitSeconds}`), {
                        signal: controller.signal,
                        cache: 'no-store',
                    });
                    if (!res.ok)
                        throw new Error(`http ${res.status}`);
                    const body = await res.json();
                    processAnswers(body?.answers);
                    cleanupAnswered();
                    postApprovals();
                }
                catch {
                    if (stopped || controller.signal.aborted)
                        break;
                    await sleep(1000);
                }
            }
        }
        finally {
            loopRunning = false;
            if (abortController === controller)
                abortController = null;
        }
    }
    function ensurePolling() {
        const should = shellRunning() && currentList().length > 0;
        if (should && !loopRunning && !stopped)
            void pollLoop();
        if (!should && abortController) {
            try {
                abortController.abort();
            }
            catch { /* ignore */ }
        }
    }
    function onSourceChange() {
        cleanupAnswered();
        postApprovals();
        ensurePolling();
    }
    function onShellStateChange() {
        postApprovals();
        ensurePolling();
    }
    const disposers = [
        source.subscribe(onSourceChange),
        options.shellState?.subscribe(onShellStateChange),
    ];
    postApprovals();
    ensurePolling();
    const resync = setInterval(() => {
        if (stopped)
            return;
        cleanupAnswered();
        postApprovals(true);
        ensurePolling();
    }, 5000);
    return () => {
        stopped = true;
        clearInterval(resync);
        try {
            abortController?.abort();
        }
        catch { /* ignore */ }
        for (const dispose of disposers) {
            if (dispose) {
                try {
                    dispose();
                }
                catch { /* ignore */ }
            }
        }
    };
}
//# sourceMappingURL=approvals.js.map