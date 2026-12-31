import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState, useSyncExternalStore } from 'react';
import { petStore } from './pet-store.js';
import { STYLES } from './styles.js';
import { en, zh } from './locales.js';
import { assetUrl } from './urls.js';
function dict() {
    if (typeof navigator !== 'undefined' && String(navigator.language || '').toLowerCase().startsWith('zh'))
        return zh;
    return typeof navigator !== 'undefined' ? en : zh;
}
function PreviewThumb({ def }) {
    const [idx, setIdx] = useState(0);
    useEffect(() => {
        const durations = def.idleSlowDurationsMs;
        const t = setTimeout(() => setIdx((i) => (i + 1) % Math.max(1, def.animations.idle?.frameCount ?? 1)), durations[idx] ?? 1000);
        return () => clearTimeout(t);
    }, [idx, def]);
    return (_jsx("div", { className: "cp-thumb", style: { backgroundImage: `url("${assetUrl(def.previewUrl ?? def.spritesheetUrl)}")`, backgroundPosition: `${(idx / 7) * 100}% 0%` } }));
}
export function PetSettingsCard({ store = petStore }) {
    const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
    const t = dict();
    const state = snap.state;
    const pets = snap.pets;
    const [size, setSize] = useState(state?.display.size ?? 160);
    const [opacity, setOpacity] = useState(state?.display.opacity ?? 1);
    useEffect(() => { if (state)
        setSize(state.display.size); }, [state?.display.size]);
    useEffect(() => { if (state)
        setOpacity(state.display.opacity ?? 1); }, [state?.display.opacity]);
    const shell = state?.shell;
    const shellLabel = !shell ? ''
        : shell.state === 'running' ? t['settings.shell.running']
            : shell.state === 'installing' ? t['settings.shell.installing']
                : shell.state === 'starting' ? t['settings.shell.starting']
                    : shell.state === 'failed' ? t['settings.shell.failed']
                        : t['settings.shell.disabled'];
    useEffect(() => { if (pets.length === 0)
        void store.loadPets(); }, [pets.length, store]);
    const noneSelected = !!state && !state.display.visible;
    return (_jsxs("div", { className: "cp-settings", children: [_jsx("style", { "data-companion-pet": true, children: STYLES }), _jsxs("div", { children: [_jsx("h3", { children: t['settings.title'] }), _jsx("div", { className: "cp-muted", children: t['settings.desc'] })] }), _jsx("div", { className: "cp-muted", children: t['settings.picker.title'] }), _jsxs("div", { className: "cp-grid", children: [_jsxs("button", { type: "button", className: `cp-card${noneSelected ? ' sel' : ''}`, onClick: () => { void store.post('/api/companion-pet/set-visible', { visible: false }).then(() => store.poll()); }, children: [_jsx("div", { className: "cp-thumb", style: { display: 'flex', alignItems: 'center', justifyContent: 'center' }, children: "\u2205" }), _jsx("div", { className: "cp-cname", children: t['settings.none'] }), _jsx("div", { className: "cp-cdesc", children: t['settings.none.desc'] })] }), pets.map((p) => (_jsxs("button", { type: "button", className: `cp-card${state?.pet.id === p.id && state.display.visible ? ' sel' : ''}`, onClick: () => {
                            void store.post('/api/companion-pet/set-pet', { petId: p.id })
                                .then(() => store.post('/api/companion-pet/set-visible', { visible: true }))
                                .then(() => store.poll());
                        }, children: [_jsx(PreviewThumb, { def: p }), _jsx("div", { className: "cp-cname", children: p.displayName }), _jsx("div", { className: "cp-cdesc", children: p.description }), p.damaged ? _jsx("div", { className: "cp-cdesc", children: t['settings.damaged'] }) : null] }, p.id)))] }), state ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "cp-row", children: [_jsx("span", { children: t['settings.size'] }), _jsx("input", { type: "range", min: 32, max: 1024, step: 8, value: size, onChange: (e) => setSize(Number(e.target.value)), onMouseUp: () => { void store.post('/api/companion-pet/set-config', { size }).then(() => store.poll()); }, onTouchEnd: () => { void store.post('/api/companion-pet/set-config', { size }).then(() => store.poll()); } }), _jsxs("span", { children: [size, "px"] })] }), _jsxs("div", { className: "cp-row", children: [_jsxs("label", { children: [_jsx("input", { type: "checkbox", checked: state.display.visible, onChange: (e) => { void store.post('/api/companion-pet/set-visible', { visible: e.target.checked }).then(() => store.poll()); } }), ' ', t['settings.visible']] }), _jsx("button", { type: "button", className: "cp-btn", onClick: () => { void store.post('/api/companion-pet/set-visible', { visible: true }).then(() => store.poll()); }, children: t['settings.summon'] }), _jsx("button", { type: "button", className: "cp-btn", onClick: () => { void store.post('/api/companion-pet/set-config', { right: 24, bottom: 120 }).then(() => store.poll()); }, children: t['settings.reset'] })] }), _jsxs("div", { className: "cp-row", children: [_jsx("span", { children: t['settings.surface'] }), _jsxs("select", { className: "cp-select", value: state.display.surface ?? 'inline', onChange: (e) => { void store.post('/api/companion-pet/set-config', { surface: e.target.value }).then(() => store.poll()); }, children: [_jsx("option", { value: "desktop", children: t['settings.surface.desktop'] }), _jsx("option", { value: "inline", children: t['settings.surface.inline'] }), _jsx("option", { value: "both", children: t['settings.surface.both'] })] })] }), _jsxs("div", { className: "cp-row", children: [_jsx("span", { children: t['settings.opacity'] }), _jsx("input", { type: "range", min: 0.3, max: 1, step: 0.05, value: opacity, onChange: (e) => setOpacity(Number(e.target.value)), onMouseUp: () => { void store.post('/api/companion-pet/set-config', { opacity }).then(() => store.poll()); }, onTouchEnd: () => { void store.post('/api/companion-pet/set-config', { opacity }).then(() => store.poll()); } }), _jsxs("span", { children: [Math.round(opacity * 100), "%"] })] }), shell ? (_jsxs("div", { className: "cp-row", style: { alignItems: 'flex-start', flexDirection: 'column', gap: 6 }, children: [_jsxs("div", { children: [_jsx("strong", { children: t['settings.shell'] }), "\uFF1A", shellLabel] }), shell.message ? _jsx("div", { className: "cp-muted", children: shell.message }) : null, _jsxs("div", { children: [shell.desktopHost && state.display.surface === 'inline' ? (_jsx("button", { type: "button", className: "cp-btn", onClick: () => { void store.post('/api/companion-pet/set-config', { surface: 'desktop' }).then(() => store.poll()); }, children: t['settings.shell.enable'] })) : null, ' ', _jsx("button", { type: "button", className: "cp-btn", onClick: () => { void store.post('/api/companion-pet/shell/restart', {}).then(() => store.poll()); }, children: t['settings.shell.restart'] })] }), _jsx("div", { className: "cp-muted", children: t['settings.shell.note'] })] })) : null] })) : null] }));
}
//# sourceMappingURL=PetSettingsCard.js.map