import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PetDockEntry } from './PetDockEntry.js';
import { startApprovalBridge } from './approvals.js';
import { PetSettingsCard } from './PetSettingsCard.js';
import { petStore } from './pet-store.js';
import { en, zh } from './locales.js';
export const inject = ['slots', 'locale', 'connection', 'configForms', 'remote', 'sessions', 'uiWorkspace', 'uiSession'];
export function apply(ctx) {
    const NS = 'companion-pet';
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'companion-pet: locale');
    ctx.effect(() => {
        const container = document.createElement('div');
        container.dataset.dshPetRoot = '';
        container.dataset.dshPlugin = 'companion-pet';
        document.body.appendChild(container);
        petStore.start();
        const root = createRoot(container);
        // Multi-session "+N" badge temporarily disabled: its open-session handler is kept commented for now.
        // const openSession = (sessionId: string): void => {
        //   try {
        //     const byId = ctx.sessions?.list?.getSnapshot?.()?.byId
        //     if (byId && byId[sessionId] === undefined) return
        //     ctx.uiWorkspace?.openSession?.(sessionId)
        //   } catch { /* session may no longer be openable */ }
        // }
        root.render(createElement(PetDockEntry, {
            store: petStore,
            approvalSource: ctx.uiSession?.pendingInteractions,
            // openSession,
        }));
        return () => {
            petStore.stop();
            root.unmount();
            container.remove();
        };
    }, 'companion-pet: dock');
    ctx.effect(() => startApprovalBridge({
        source: ctx.uiSession?.pendingInteractions,
        shellState: petStore,
    }), 'companion-pet: approval bridge');
    ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'companion-pet',
        order: 130,
        label: () => ctx.locale.bind(NS)('settings.title'),
        locale: NS,
    }, PetSettingsCard)), 'companion-pet: settings section');
}
//# sourceMappingURL=index.js.map