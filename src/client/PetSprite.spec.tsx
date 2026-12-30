// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import path from 'node:path'
import { loadCodexPets } from '../codex-pets.js'
import { LOOK_POINTER_IDLE_MS, PetSprite } from './PetSprite.js'

const def = loadCodexPets(path.join(process.cwd(), 'assets', 'codex-pets')).definitions[0]!
const display = { visible: true, size: 160, right: 24, bottom: 120, bubbleScale: 1 }

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('PetSprite', () => {
  it('renders the sprite with codex percentage background and idleSlow timing', () => {
    vi.useFakeTimers()
    const { container } = render(<PetSprite def={def} animation="idle" display={display} />)
    const el = container.querySelector('.cp-pet') as HTMLElement
    expect(el).toBeTruthy()
    expect(el.style.backgroundImage).toContain(def.spritesheetUrl)
    expect(el.style.backgroundSize).toBe('800% 1100%')
    expect(el.style.backgroundPosition).toBe('0% 0%')
    act(() => { vi.advanceTimersByTime(1680) })
    expect(el.style.backgroundPosition).toContain('14.285')
  })

  it('shows the look frame on pointer move and returns to the idle animation (blinking) after the pointer rests', () => {
    vi.useFakeTimers()
    const { container } = render(<PetSprite def={def} animation="idle" display={display} />)
    const el = container.querySelector('.cp-pet') as HTMLElement
    act(() => { window.dispatchEvent(new MouseEvent('mousemove', { clientX: 200, clientY: 0 })) })
    act(() => { vi.advanceTimersByTime(50) })
    expect(el.style.backgroundPosition).toBe('57.14285714285714% 90%')
    act(() => { vi.advanceTimersByTime(LOOK_POINTER_IDLE_MS + 5000) })
    expect(el.style.backgroundPosition.endsWith(' 0%')).toBe(true)
  })

  it('paused / reduced motion paints only the first frame', () => {
    vi.useFakeTimers()
    const { container } = render(<PetSprite def={def} animation="running" display={display} paused />)
    const el = container.querySelector('.cp-pet') as HTMLElement
    expect(el.style.backgroundPosition).toBe('0% 70%')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(el.style.backgroundPosition).toBe('0% 70%')
  })
})
