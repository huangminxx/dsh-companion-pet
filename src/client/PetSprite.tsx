import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import type { PetAnimation, PetDefinitionView, PetDisplayConfig } from '../types.js'
import { buildFramePlan, codexBackgroundPosition, pickLookFrame, type LookFrame } from './spritesheet.js'
import { assetUrl } from './urls.js'

export interface PetSpriteProps {
  def: PetDefinitionView
  animation: PetAnimation
  display: PetDisplayConfig
  paused?: boolean
  onPet?: () => void
  /** Called whenever a different atlas cell (row, col) is painted. */
  onFrameCell?: (row: number, col: number) => void
  style?: CSSProperties
}

/** How long a static look frame stays after the pointer stops moving (then idle animation resumes). */
export const LOOK_POINTER_IDLE_MS = 2000

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

export function PetSprite(props: PetSpriteProps): ReactElement {
  const { def, animation, display, paused: pausedProp, onPet } = props
  const onFrameCellRef = useRef(props.onFrameCell)
  onFrameCellRef.current = props.onFrameCell
  const ref = useRef<HTMLDivElement | null>(null)
  const [hovered, setHovered] = useState(false)
  const [look, setLook] = useState<LookFrame | null>(null)
  const reduced = usePrefersReducedMotion()
  const paused = reduced || pausedProp === true
  const effectiveState: PetAnimation = hovered ? 'jumping' : animation
  const lookActive = look !== null && !paused && !!def.look && def.look.activeStates.includes(effectiveState)

  // Look-frame tracking: cursor relative to the pet element centre.
  useEffect(() => {
    if (typeof window === 'undefined' || !def.look) return
    let raf = 0
    let lastX = -9999
    let lastY = -9999
    let idleTimer: ReturnType<typeof setTimeout> | null = null
    const onMove = (ev: MouseEvent) => {
      lastX = ev.clientX
      lastY = ev.clientY
      // Look frames are static. Once the pointer rests, drop the look frame so
      // the normal idle animation (breathing and blinking) resumes.
      if (idleTimer !== null) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => { setLook(null) }, LOOK_POINTER_IDLE_MS)
      if (raf !== 0) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        const el = ref.current
        if (!el) return
        const r = el.getBoundingClientRect()
        const dx = lastX - (r.left + r.width / 2)
        const dy = lastY - (r.top + r.height / 2)
        const next = pickLookFrame(dx, dy)
        setLook((prev) => {
          if (prev === null && next === null) return prev
          if (prev && next && prev.dir === next.dir) return prev
          return next
        })
      })
    }
    window.addEventListener('mousemove', onMove, { passive: true })
    return () => {
      window.removeEventListener('mousemove', onMove)
      if (raf !== 0) window.cancelAnimationFrame(raf)
      if (idleTimer !== null) clearTimeout(idleTimer)
    }
  }, [def.look])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.backgroundImage = `url("${assetUrl(def.spritesheetUrl)}")`
    el.style.backgroundSize = `${def.columns * 100}% ${def.atlasRows * 100}%`
    el.style.backgroundRepeat = 'no-repeat'
    if (lookActive && look) {
      el.style.backgroundPosition = codexBackgroundPosition(look.col, look.row, def.columns, def.atlasRows)
      onFrameCellRef.current?.(look.row, look.col)
      return
    }
    const plan = buildFramePlan(def, effectiveState, paused, false)
    if (plan.frames.length === 0) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const paint = (idx: number) => {
      const f = plan.frames[idx]
      if (!f) return
      el.style.backgroundPosition = codexBackgroundPosition(f.col, f.row, def.columns, def.atlasRows)
      onFrameCellRef.current?.(f.row, f.col)
    }
    const step = (idx: number) => {
      paint(idx)
      const f = plan.frames[idx]
      if (!f) return
      const next = idx + 1 < plan.frames.length ? idx + 1 : plan.loopStart
      if (next !== null && next !== undefined) timer = setTimeout(() => step(next), f.dur)
    }
    step(0)
    return () => { if (timer !== null) clearTimeout(timer) }
  }, [def, effectiveState, paused, lookActive, look?.row, look?.col])

  const width = Math.round(display.size * def.cell.width / def.cell.height)
  return (
    <div
      ref={ref}
      className="cp-pet"
      data-companion-pet-animation={effectiveState}
      aria-hidden="true"
      style={{ width, height: display.size, ...props.style }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onClick={() => onPet?.()}
    />
  )
}
