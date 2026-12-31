import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { petStore, type PetStore } from './pet-store.js'
import { PetSprite } from './PetSprite.js'
import { loadSheetTops, type SheetTops } from './sheet-metrics.js'
import { STYLES } from './styles.js'

export interface PetDockEntryProps {
  store?: PetStore
  approvalSource?: ApprovalSource
  // Multi-session "+N" badge temporarily disabled (hidden at the user's request).
  // /** Open another DSH session when the "+N" badge is clicked. */
  // openSession?: (sessionId: string) => void
}

export interface ApprovalInteractionLike {
  kind?: string
  answerable?: boolean
  answer?: (outcome: 'allowed-once' | 'rejected') => Promise<unknown> | unknown
  toolName?: string
  reason?: string
}

export interface ApprovalSource {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => ReadonlyMap<string, ApprovalInteractionLike>
}

const EMPTY_APPROVALS: ReadonlyMap<string, ApprovalInteractionLike> = new Map()
const EMPTY_APPROVAL_SOURCE: ApprovalSource = {
  subscribe: () => () => {},
  getSnapshot: () => EMPTY_APPROVALS,
}

/** Three-line bubble: line 1 is the session title, then two scrolling lines of reasoning text. */
function ThinkingBubble({ text, title }: { text: string; title?: string }): ReactElement {
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = ref.current
    if (el) el.scrollTop = el.scrollHeight
  }, [text])
  return (
    <div className="cp-think" role="status" aria-label="思考过程">
      <div className="cp-think-title" title={title}>{title || '新会话'}</div>
      <div className="cp-think-body" ref={ref}>
        <span className="cp-think-text">{text}</span>
      </div>
    </div>
  )
}

export function PetDockEntry({ store = petStore, approvalSource = EMPTY_APPROVAL_SOURCE }: PetDockEntryProps): ReactElement | null {
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const subscribeApprovals = useCallback((listener: () => void) => approvalSource.subscribe(listener), [approvalSource])
  const getApprovals = useCallback(() => approvalSource.getSnapshot(), [approvalSource])
  const pendingApprovals = useSyncExternalStore(subscribeApprovals, getApprovals)
  const [dragPos, setDragPos] = useState<{ right: number; bottom: number } | null>(null)
  const dragRef = useRef<{ sx: number; sy: number; right: number; bottom: number; moved: boolean } | null>(null)
  const justDraggedRef = useRef(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const topsRef = useRef<SheetTops | null>(null)
  const cellRef = useRef<{ row: number; col: number } | null>(null)
  const sizeRef = useRef(0)
  const state = snap.state
  const def = state ? snap.pets.find((p) => p.id === state.pet.id) : undefined
  sizeRef.current = state?.display.size ?? sizeRef.current

  const applyCellTop = (): void => {
    const cell = cellRef.current
    const tops = topsRef.current
    const root = rootRef.current
    if (!cell || !tops || !root) return
    const ratio = tops[cell.row]?.[cell.col] ?? 0
    root.style.setProperty('--cp-pet-content-top', `${(ratio * sizeRef.current).toFixed(2)}px`)
  }

  useEffect(() => {
    let cancelled = false
    topsRef.current = null
    rootRef.current?.style.removeProperty('--cp-pet-content-top')
    if (def) {
      void loadSheetTops(def).then((tops) => {
        if (cancelled || !tops) return
        topsRef.current = tops
        applyCellTop()
      })
    }
    return () => { cancelled = true }
  }, [def?.id, def?.spritesheetUrl])

  useEffect(() => {
    applyCellTop()
  }, [state?.display.size])

  if (!state) return null
  if (!state.enabled) return null

  const display = state.display
  const surface = display.surface ?? 'inline'
  // The desktop shell is showing the pet in its own always-on-top window;
  // avoid a duplicate inline pet. 'both' keeps the inline copy as well.
  if (state.shell?.state === 'running' && surface !== 'inline' && surface !== 'both') return null

  if (!display.visible) {
    return (
      <>
        <style data-companion-pet>{STYLES}</style>
        <button
          type="button"
          className="cp-summon"
          style={{ right: display.right, bottom: display.bottom }}
          onClick={() => { void store.post('/api/companion-pet/set-visible', { visible: true }).then(() => store.poll()) }}
        >召唤宠物</button>
      </>
    )
  }

  const pos = dragPos ?? { right: display.right, bottom: display.bottom }
  const petWidth = Math.round(display.size * ((def?.cell.width ?? 192) / (def?.cell.height ?? 208)))
  // Fixed to the pet's width so flex centering keeps every bubble centred on
  // the pet's horizontal midpoint (bubbles wider than the pet overflow equally
  // to both sides).
  const rootStyle: CSSProperties = { right: pos.right, bottom: pos.bottom, width: petWidth }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    dragRef.current = { sx: e.clientX, sy: e.clientY, right: pos.right, bottom: pos.bottom, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
    if (d.moved) setDragPos({ right: Math.max(0, d.right - dx), bottom: Math.max(0, d.bottom - dy) })
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = dragRef.current
    dragRef.current = null
    if (!d) return
    if (d.moved) {
      justDraggedRef.current = true
      const right = Math.max(0, d.right - (e.clientX - d.sx))
      const bottom = Math.max(0, d.bottom - (e.clientY - d.sy))
      void store.post('/api/companion-pet/set-config', { right: Math.round(right), bottom: Math.round(bottom) }).then(() => store.poll())
      setDragPos(null)
    }
  }

  const bubbleText = snap.feedback?.text || state.bubble
  // Multi-session "+N" badge temporarily disabled: do not show the count for now.
  // const otherSessions = (state.sessions ?? []).filter((session) => session.sessionId !== state.sessionId)
  const bubbleFontSize = Math.max(10, Math.min(24, 12 * (display.size / 160) * display.bubbleScale))
  const thinkingText = (state.thinking ?? '').trim()
  let approval: ApprovalInteractionLike | undefined
  for (const candidate of pendingApprovals.values()) {
    if (candidate?.kind === 'approval' && candidate.answerable !== false && typeof candidate.answer === 'function') {
      approval = candidate
      break
    }
  }
  const answerApproval = (outcome: 'allowed-once' | 'rejected'): void => {
    if (!approval?.answer) return
    try {
      const result = approval.answer(outcome)
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        void (result as Promise<unknown>).catch(() => {})
      }
    } catch { /* the pending interaction may have settled already */ }
  }

  return (
    <>
      <style data-companion-pet>{STYLES}</style>
      <div className="cp-root" ref={rootRef} style={rootStyle} data-companion-pet-state={state.animation}>
        {thinkingText
          ? <ThinkingBubble text={thinkingText} title={state.sessionTitle} />
          : (bubbleText ? <div className="cp-bubble" style={{ fontSize: bubbleFontSize }}>{bubbleText}</div> : null)}
        {/* Multi-session "+N" badge temporarily disabled.
        {otherSessions.length > 0 ? (
          <button
            type="button"
            className="cp-bubble cp-session-more"
            title={otherSessions.map((session) => session.sessionTitle || session.sessionId).join('\n')}
            onClick={() => {
              const target = otherSessions[0]
              if (target) openSession?.(target.sessionId)
            }}
          >
            +{otherSessions.length}
          </button>
        ) : null}
        */}
        <div
          className="cp-hit"
          style={{ pointerEvents: 'auto', touchAction: 'none' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {def ? (
            <PetSprite
              def={def}
              animation={state.animation}
              display={display}
              onFrameCell={(row, col) => {
                cellRef.current = { row, col }
                applyCellTop()
              }}
              onPet={() => {
                if (justDraggedRef.current) { justDraggedRef.current = false; return }
                void store.interact('pet')
              }}
            />
          ) : null}
        </div>
        {approval ? (
          <div className="cp-approval">
            <button type="button" className="cp-approval-btn cp-approve" onClick={() => answerApproval('allowed-once')}>同意</button>
            <button type="button" className="cp-approval-btn cp-deny" onClick={() => answerApproval('rejected')}>拒绝</button>
          </div>
        ) : null}
      </div>
    </>
  )
}
