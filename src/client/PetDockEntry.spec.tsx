// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadCodexPets } from '../codex-pets.js'
import { animationForPhase } from '../state.js'
import type { ActivityPhase, PetStateView } from '../types.js'
import { PetDockEntry } from './PetDockEntry.js'
import { PetStore } from './pet-store.js'
import { STYLES } from './styles.js'

const defs = loadCodexPets(path.join(process.cwd(), 'assets', 'codex-pets')).definitions

afterEach(cleanup)

function viewFor(phase: ActivityPhase, thinking?: string): PetStateView {
  return {
    animation: animationForPhase(phase), phase, sessionActive: phase !== 'idle',
    ...(thinking ? { thinking } : {}),
    affinity: { points: 0, rank: '幼鲸', rankIndex: 0, nextThreshold: 10, petCooldown: false, feedCooldown: false },
    display: { visible: true, size: 160, right: 24, bottom: 120, bubbleScale: 1 },
    pet: { id: 'codex', displayName: 'Codex', description: 'The original Codex companion.' },
    name: 'Codex', treats: { stocked: 0, max: 20 }, enabled: true,
  }
}

async function storeFor(state: PetStateView): Promise<PetStore> {
  const fetchImpl = async (url: string) => ({
    ok: true,
    json: async () => url.includes('/pets') ? defs : state,
  }) as any
  const store = new PetStore({ fetchImpl: fetchImpl as any })
  await store.loadPets()
  await store.poll()
  return store
}

describe('PetDockEntry state effects', () => {
  it('maps every phase to the expected sprite animation', async () => {
    const cases: Array<[ActivityPhase, string]> = [
      ['idle', 'idle'], ['waiting', 'waiting'], ['thinking', 'running'], ['tool', 'running-right'],
      ['review', 'review'], ['done', 'jumping'], ['failed', 'failed'],
    ]
    for (const [phase, expected] of cases) {
      const store = await storeFor(viewFor(phase))
      const { container } = render(<PetDockEntry store={store} />)
      expect(container.querySelector('.cp-pet')?.getAttribute('data-companion-pet-animation')).toBe(expected)
      cleanup()
    }
  })

  it('shows the thinking bubble only while thinking', async () => {
    const state = viewFor('thinking', '先想一想这个问题')
    state.sessionTitle = '修复一个 bug'
    const store = await storeFor(state)
    const { container } = render(<PetDockEntry store={store} />)
    expect(container.querySelector('.cp-think')?.textContent).toContain('先想一想这个问题')
    expect(container.querySelector('.cp-think-title')?.textContent).toBe('修复一个 bug')
    cleanup()
    const other = await storeFor(viewFor('tool'))
    const res = render(<PetDockEntry store={other} />)
    expect(res.container.querySelector('.cp-think')).toBeNull()
  })

  it('caps the thinking text to two lines below the session-title line', () => {
    expect(STYLES).toContain('.cp-think-body{max-height:calc(1.55em * 2)')
    expect(STYLES).toContain('.cp-think-title')
    expect(STYLES).toContain('scrollbar-width:none')
    expect(STYLES).toContain('.cp-think-title{font-size:12px;line-height:1.35;font-weight:700;color:#111;opacity:1;')
    expect(STYLES).toContain('margin-bottom:calc(2px - var(--cp-pet-content-top, 0px) - 6px)')
  })

  it('centres bubbles on the pet by pinning the dock width to the pet width', async () => {
    const store = await storeFor(viewFor('thinking', '看这里'))
    const { container } = render(<PetDockEntry store={store} />)
    const root = container.querySelector('.cp-root') as HTMLElement
    expect(root.style.width).toBe('148px')
    expect(STYLES).toContain('.cp-root{position:fixed;z-index:2147483000;display:flex;flex-direction:column;align-items:center;')
  })

  it('shows approve/reject below the pet for a pending approval and answers it', async () => {
    const answers: string[] = []
    const map = new Map<string, any>([['s1', {
      kind: 'approval', answerable: true, toolName: 'bash',
      answer: (outcome: string) => { answers.push(outcome) },
    }]])
    const source = {
      subscribe: () => () => {},
      getSnapshot: () => map,
    }
    const store = await storeFor(viewFor('tool'))
    const { container } = render(<PetDockEntry store={store} approvalSource={source} />)
    const buttons = container.querySelectorAll('.cp-approval-btn')
    expect(buttons.length).toBe(2)
    expect(buttons[0]?.textContent).toBe('同意')
    expect(buttons[1]?.textContent).toBe('拒绝')
    fireEvent.click(buttons[0]!)
    fireEvent.click(buttons[1]!)
    expect(answers).toEqual(['allowed-once', 'rejected'])
  })

  it('hides the inline pet while the desktop shell is running unless surface is inline/both', async () => {
  const base = viewFor('thinking', '思考中')
  const shellRunning = { ...base, display: { ...base.display, surface: 'desktop' as const }, shell: { state: 'running' as const, desktopHost: true } }
  const store = await storeFor(shellRunning)
  const { container } = render(<PetDockEntry store={store} />)
  expect(container.querySelector('.cp-pet')).toBeNull()
  cleanup()

  const both = { ...shellRunning, display: { ...shellRunning.display, surface: 'both' as const } }
  const bothStore = await storeFor(both)
  const bothRender = render(<PetDockEntry store={bothStore} />)
  expect(bothRender.container.querySelector('.cp-pet')).toBeTruthy()
  cleanup()

  const inline = { ...shellRunning, display: { ...shellRunning.display, surface: 'inline' as const } }
  const inlineStore = await storeFor(inline)
  const inlineRender = render(<PetDockEntry store={inlineStore} />)
  expect(inlineRender.container.querySelector('.cp-pet')).toBeTruthy()
})

  /* Multi-session "+N" badge is temporarily disabled (hidden), so its test is commented out.
  it('shows +N only for other live sessions and opens one on click', async () => {
      const other = { sessionId: 's2', animation: 'running' as const, bubble: '', phase: 'thinking' as const, sessionTitle: '另一个会话' }
      const self = { sessionId: 's1', animation: 'running' as const, bubble: '', phase: 'thinking' as const }
      const withBoth = { ...viewFor('thinking', '思考中'), sessionId: 's1', sessions: [self, other] }
      const store = await storeFor(withBoth)
      const opened: string[] = []
      const { container } = render(<PetDockEntry store={store} openSession={(id) => opened.push(id)} />)
      const badge = container.querySelector('.cp-session-more')
      expect(badge?.textContent).toBe('+1')
      expect(badge?.getAttribute('title')).toBe('另一个会话')
      fireEvent.click(badge!)
      expect(opened).toEqual(['s2'])
      cleanup()

      // The shown session may be absent from sessions[] (e.g. idle); the other live one still counts.
      const otherOnly = { ...viewFor('thinking', '思考中'), sessionId: 's1', sessions: [other] }
      const otherStore = await storeFor(otherOnly)
      const otherRender = render(<PetDockEntry store={otherStore} />)
      expect(otherRender.container.querySelector('.cp-session-more')?.textContent).toBe('+1')
      cleanup()

      // Only the shown session: no badge.
      const selfOnly = { ...viewFor('thinking', '思考中'), sessionId: 's1', sessions: [self] }
      const selfStore = await storeFor(selfOnly)
      const selfRender = render(<PetDockEntry store={selfStore} />)
      expect(selfRender.container.querySelector('.cp-session-more')).toBeNull()
    })
  */
})
