import { apiUrl } from './urls.js';
export const POLL_MS = 2000;
export const FEEDBACK_MS = 2600;
function emptySnapshot() {
    return { status: 'loading', state: null, pets: [], feedback: null };
}
/**
 * Polls /api/companion-pet/state every 2s with a monotonic sequence guard and
 * visibility-aware scheduling. Missing the network keeps the last snapshot.
 */
export class PetStore {
    snapshot = emptySnapshot();
    listeners = new Set();
    seq = 0;
    timer = null;
    started = false;
    fetchImpl;
    doc;
    constructor(opts = {}) {
        this.fetchImpl = opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : undefined);
        this.doc = opts.doc ?? (typeof document !== 'undefined' ? document : undefined);
    }
    getSnapshot = () => this.snapshot;
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };
    emit(next) {
        this.snapshot = { ...this.snapshot, ...next };
        for (const l of this.listeners)
            l();
    }
    start() {
        if (this.started)
            return;
        this.started = true;
        void this.loadPets();
        this.schedule();
        this.doc?.addEventListener('visibilitychange', this.onVisibility);
    }
    stop() {
        this.started = false;
        if (this.timer !== null)
            clearTimeout(this.timer);
        this.timer = null;
        this.doc?.removeEventListener('visibilitychange', this.onVisibility);
    }
    onVisibility = () => {
        if (!this.started)
            return;
        if (this.doc?.visibilityState === 'visible') {
            void this.poll();
            this.schedule();
        }
        else if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    };
    schedule() {
        if (this.timer !== null)
            clearTimeout(this.timer);
        this.timer = setTimeout(() => { void this.poll().finally(() => this.schedule()); }, POLL_MS);
    }
    async loadPets() {
        try {
            const res = await this.fetchImpl(apiUrl('api/companion-pet/pets'), { cache: 'no-store' });
            if (res.ok) {
                const pets = await res.json();
                this.emit({ pets });
            }
        }
        catch { /* keep previous */ }
    }
    async poll() {
        const seq = ++this.seq;
        try {
            const res = await this.fetchImpl(apiUrl('api/companion-pet/state'), { cache: 'no-store' });
            if (!res.ok)
                throw new Error(`http ${res.status}`);
            const state = await res.json();
            if (seq !== this.seq)
                return;
            this.emit({ state, status: 'ready' });
        }
        catch {
            if (seq !== this.seq)
                return;
            if (this.snapshot.state)
                this.emit({});
            else
                this.emit({ status: 'error' });
        }
    }
    showFeedback(text) {
        const until = Date.now() + FEEDBACK_MS;
        this.emit({ feedback: { text, until } });
        setTimeout(() => {
            if (this.snapshot.feedback?.until === until)
                this.emit({ feedback: null });
        }, FEEDBACK_MS);
    }
    async post(path, body) {
        try {
            const res = await this.fetchImpl(apiUrl(path), {
                method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
            });
            return await res.json();
        }
        catch {
            return { ok: false };
        }
    }
    async interact(kind) {
        const r = await this.post('api/companion-pet/interact', { kind });
        this.showFeedback(r?.message ?? (r?.accepted ? '' : r?.error ?? ''));
        void this.poll();
        return r;
    }
}
export const petStore = new PetStore();
//# sourceMappingURL=pet-store.js.map