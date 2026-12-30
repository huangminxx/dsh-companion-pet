import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { petStore } from './pet-store.js';
import { PetSprite } from './PetSprite.js';
import { loadSheetTops } from './sheet-metrics.js';
import { STYLES } from './styles.js';
const EMPTY_APPROVALS = new Map();
const EMPTY_APPROVAL_SOURCE = {
    subscribe: () => () => { },
    getSnapshot: () => EMPTY_APPROVALS,
};
/** Three-line bubble: line 1 is the session title, then two scrolling lines of reasoning text. */
function ThinkingBubble({ text, title }) {
    const ref = useRef(null);
    useEffect(() => {
        const el = ref.current;
        if (el)
            el.scrollTop = el.scrollHeight;
    }, [text]);
    return (_jsxs("div", { className: "cp-think", role: "status", "aria-label": "\u601D\u8003\u8FC7\u7A0B", children: [_jsx("div", { className: "cp-think-title", title: title, children: title || '新会话' }), _jsx("div", { className: "cp-think-body", ref: ref, children: _jsx("span", { className: "cp-think-text", children: text }) })] }));
}
export function PetDockEntry({ store = petStore, approvalSource = EMPTY_APPROVAL_SOURCE, openSession }) {
    const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
    const subscribeApprovals = useCallback((listener) => approvalSource.subscribe(listener), [approvalSource]);
    const getApprovals = useCallback(() => approvalSource.getSnapshot(), [approvalSource]);
    const pendingApprovals = useSyncExternalStore(subscribeApprovals, getApprovals);
    const [dragPos, setDragPos] = useState(null);
    const dragRef = useRef(null);
    const justDraggedRef = useRef(false);
    const rootRef = useRef(null);
    const topsRef = useRef(null);
    const cellRef = useRef(null);
    const sizeRef = useRef(0);
    const state = snap.state;
    const def = state ? snap.pets.find((p) => p.id === state.pet.id) : undefined;
    sizeRef.current = state?.display.size ?? sizeRef.current;
    const applyCellTop = () => {
        const cell = cellRef.current;
        const tops = topsRef.current;
        const root = rootRef.current;
        if (!cell || !tops || !root)
            return;
        const ratio = tops[cell.row]?.[cell.col] ?? 0;
        root.style.setProperty('--cp-pet-content-top', `${(ratio * sizeRef.current).toFixed(2)}px`);
    };
    useEffect(() => {
        let cancelled = false;
        topsRef.current = null;
        rootRef.current?.style.removeProperty('--cp-pet-content-top');
        if (def) {
            void loadSheetTops(def).then((tops) => {
                if (cancelled || !tops)
                    return;
                topsRef.current = tops;
                applyCellTop();
            });
        }
        return () => { cancelled = true; };
    }, [def?.id, def?.spritesheetUrl]);
    useEffect(() => {
        applyCellTop();
    }, [state?.display.size]);
    if (!state)
        return null;
    if (!state.enabled)
        return null;
    const display = state.display;
    if (!display.visible) {
        return (_jsxs(_Fragment, { children: [_jsx("style", { "data-companion-pet": true, children: STYLES }), _jsx("button", { type: "button", className: "cp-summon", style: { right: display.right, bottom: display.bottom }, onClick: () => { void store.post('/api/companion-pet/set-visible', { visible: true }).then(() => store.poll()); }, children: "\u53EC\u5524\u5BA0\u7269" })] }));
    }
    const pos = dragPos ?? { right: display.right, bottom: display.bottom };
    const petWidth = Math.round(display.size * ((def?.cell.width ?? 192) / (def?.cell.height ?? 208)));
    // Fixed to the pet's width so flex centering keeps every bubble centred on
    // the pet's horizontal midpoint (bubbles wider than the pet overflow equally
    // to both sides).
    const rootStyle = { right: pos.right, bottom: pos.bottom, width: petWidth };
    const onPointerDown = (e) => {
        if (e.button !== 0)
            return;
        dragRef.current = { sx: e.clientX, sy: e.clientY, right: pos.right, bottom: pos.bottom, moved: false };
        e.currentTarget.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e) => {
        const d = dragRef.current;
        if (!d)
            return;
        const dx = e.clientX - d.sx;
        const dy = e.clientY - d.sy;
        if (Math.abs(dx) + Math.abs(dy) > 3)
            d.moved = true;
        if (d.moved)
            setDragPos({ right: Math.max(0, d.right - dx), bottom: Math.max(0, d.bottom - dy) });
    };
    const onPointerUp = (e) => {
        const d = dragRef.current;
        dragRef.current = null;
        if (!d)
            return;
        if (d.moved) {
            justDraggedRef.current = true;
            const right = Math.max(0, d.right - (e.clientX - d.sx));
            const bottom = Math.max(0, d.bottom - (e.clientY - d.sy));
            void store.post('/api/companion-pet/set-config', { right: Math.round(right), bottom: Math.round(bottom) }).then(() => store.poll());
            setDragPos(null);
        }
    };
    const bubbleText = snap.feedback?.text || state.bubble;
    const otherSessions = (state.sessions ?? []).filter((session) => session.sessionId !== state.sessionId);
    const bubbleFontSize = Math.max(10, Math.min(24, 12 * (display.size / 160) * display.bubbleScale));
    const thinkingText = (state.thinking ?? '').trim();
    let approval;
    for (const candidate of pendingApprovals.values()) {
        if (candidate?.kind === 'approval' && candidate.answerable !== false && typeof candidate.answer === 'function') {
            approval = candidate;
            break;
        }
    }
    const answerApproval = (outcome) => {
        if (!approval?.answer)
            return;
        try {
            const result = approval.answer(outcome);
            if (result && typeof result.then === 'function') {
                void result.catch(() => { });
            }
        }
        catch { /* the pending interaction may have settled already */ }
    };
    return (_jsxs(_Fragment, { children: [_jsx("style", { "data-companion-pet": true, children: STYLES }), _jsxs("div", { className: "cp-root", ref: rootRef, style: rootStyle, "data-companion-pet-state": state.animation, children: [thinkingText
                        ? _jsx(ThinkingBubble, { text: thinkingText, title: state.sessionTitle })
                        : (bubbleText ? _jsx("div", { className: "cp-bubble", style: { fontSize: bubbleFontSize }, children: bubbleText }) : null), otherSessions.length > 0 ? (_jsxs("button", { type: "button", className: "cp-bubble cp-session-more", title: otherSessions.map((session) => session.sessionTitle || session.sessionId).join('\n'), onClick: () => {
                            const target = otherSessions[0];
                            if (target)
                                openSession?.(target.sessionId);
                        }, children: ["+", otherSessions.length] })) : null, _jsx("div", { className: "cp-hit", style: { pointerEvents: 'auto', touchAction: 'none' }, onPointerDown: onPointerDown, onPointerMove: onPointerMove, onPointerUp: onPointerUp, onPointerCancel: onPointerUp, children: def ? (_jsx(PetSprite, { def: def, animation: state.animation, display: display, onFrameCell: (row, col) => {
                                cellRef.current = { row, col };
                                applyCellTop();
                            }, onPet: () => {
                                if (justDraggedRef.current) {
                                    justDraggedRef.current = false;
                                    return;
                                }
                                void store.interact('pet');
                            } })) : null }), approval ? (_jsxs("div", { className: "cp-approval", children: [_jsx("button", { type: "button", className: "cp-approval-btn cp-approve", onClick: () => answerApproval('allowed-once'), children: "\u540C\u610F" }), _jsx("button", { type: "button", className: "cp-approval-btn cp-deny", onClick: () => answerApproval('rejected'), children: "\u62D2\u7EDD" })] })) : null] })] }));
}
//# sourceMappingURL=PetDockEntry.js.map