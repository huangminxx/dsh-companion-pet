import z from '@deepseek-ai/schemastery';
import { PetLedger, getDshHome } from './persist.js';
import { PetRegistry } from './registry.js';
import { registerPetRoutes } from './routes.js';
import { PetService } from './service.js';
export const name = 'companion-pet';
export const inject = ['webServer'];
export const Config = z.object({
    enabled: z.boolean().default(true),
    visible: z.boolean().default(true),
    size: z.number().min(32).max(1024).step(1).default(160),
    right: z.number().min(0).max(10000).step(1).default(24),
    bottom: z.number().min(0).max(10000).step(1).default(120),
    bubbleScale: z.number().min(0.5).max(2).default(1),
    petId: z.string().default('codex'),
});
export function apply(ctx, config = {}) {
    const home = getDshHome();
    const registry = new PetRegistry({ dshHome: home });
    const ledger = new PetLedger(home);
    let getSessionTitle;
    try {
        const sessionTitle = typeof ctx.get === 'function' ? ctx.get('sessionTitle') : undefined;
        if (sessionTitle && typeof sessionTitle.get === 'function') {
            getSessionTitle = (session) => sessionTitle.get(session)?.title;
        }
    }
    catch { /* optional service */ }
    const service = new PetService({ registry, ledger, config, getSessionTitle });
    const effect = typeof ctx.effect === 'function'
        ? ctx.effect.bind(ctx)
        : (callback) => callback();
    effect(() => registerPetRoutes(ctx.webServer, service), 'companion-pet: routes');
    const on = ctx.on?.bind(ctx);
    if (on) {
        on('session/event', (session, event) => service.onSessionEvent(session, event));
        on('session/disposed', (session) => service.onSessionDisposed(session));
        on('agent/assistant-stream', (payload) => service.onAssistantStream(payload));
    }
    effect(() => () => service.dispose(), 'companion-pet: host lifecycle');
    // Optional sibling extension point (ctx.companionPet).
    try {
        ctx.companionPet = service;
    }
    catch { /* non-writable context is fine */ }
}
export { PetService } from './service.js';
export { PetRegistry } from './registry.js';
export { PetLedger, getDshHome } from './persist.js';
export * from './types.js';
//# sourceMappingURL=index.js.map