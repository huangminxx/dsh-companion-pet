import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PetLedger } from './persist.js'
import { PetRegistry } from './registry.js'
import { PetService } from './service.js'

function makeService(now: () => number = Date.now): PetService {
  const home = mkdtempSync(path.join(os.tmpdir(), 'cp-service-'))
  return new PetService({ registry: new PetRegistry({ scanExternal: false }), ledger: new PetLedger(home), now })
}

describe('PetService', () => {
  it('starts idle with the first codex pet', () => {
    const s = makeService()
    const v = s.state()
    expect(v.animation).toBe('idle')
    expect(v.phase).toBe('idle')
    expect(v.pet.id).toBe('codex')
    expect(v.display.size).toBe(160)
    expect(s.pets().length).toBe(10)
  })

  it('applies activity and settles done after 2.4s', () => {
    let now = 1000
    const s = makeService(() => now)
    s.applyActivity('s1', { phase: 'thinking', phrase: '思考中' })
    expect(s.state().animation).toBe('running')
    expect(s.state().bubble).toBe('思考中')
    s.onSessionEvent({ id: 's1' }, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    expect(s.state().phase).toBe('done')
    expect(s.state().animation).toBe('jumping')
    now += 2400
    expect(s.state().animation).toBe('idle')
  })

  it('projects official session events when no activity/status exists', () => {
    const s = makeService()
    const session = { id: 's1' }
    s.onSessionEvent(session, { type: 'turn/start' })
    expect(s.state().phase).toBe('waiting')
    s.onSessionEvent(session, { type: 'tool/call', data: { callId: 'c1', name: 'bash' } })
    expect(s.state().animation).toBe('running-right')
    s.onSessionEvent(session, { type: 'tool/result', data: { message: { toolCallId: 'c1' } } })
    expect(s.state().phase).toBe('thinking')
    s.onSessionEvent(session, { type: 'turn/end', data: { reason: { kind: 'error' } } })
    expect(s.state().phase).toBe('failed')
  })

  it('interact respects cooldown and feeding needs stock', () => {
    const s = makeService()
    const r1 = s.interact('pet')
    expect(r1.accepted).toBe(true)
    expect(r1.points).toBe(1)
    const r2 = s.interact('pet')
    expect(r2.accepted).toBe(false)
    expect(r2.error).toBe('cooldown')
    const f = s.interact('feed')
    expect(f.error).toBe('no-treats')
  })

  it('set-visible / set-config / set-name / set-pet work', () => {
    const s = makeService()
    expect(s.setVisible(false).display.visible).toBe(false)
    expect(s.setConfig({ size: 99999 }).display.size).toBe(1024)
    expect(s.setName('小鲸').ok).toBe(true)
    expect(s.state().name).toBe('小鲸')
    expect(s.setPetId('dewey').ok).toBe(true)
    expect(s.state().pet.id).toBe('dewey')
    expect(s.setPetId('nope').ok).toBe(false)
  })

  it('keeps at most 12 session bubbles and prefers current session', () => {
    const s = makeService()
    for (let i = 0; i < 20; i += 1) s.applyActivity(`s${i}`, { phase: 'thinking' })
    expect(s.state().sessions!.length).toBeLessThanOrEqual(12)
    expect(s.state(`s${19}`).phase).toBe('thinking')
  })

  it('lists only live sessions, exposes the shown sessionId and ignores subagent streams', () => {
    let now = 1000
    const s = makeService(() => now)
    s.onSessionEvent({ id: 's1' }, { type: 'turn/start' })
    s.onSessionEvent({ id: 's2' }, { type: 'turn/start' })
    expect(s.state('s1').sessionId).toBe('s1')
    expect(s.state('s1').sessions?.map((x) => x.sessionId).sort()).toEqual(['s1', 's2'])
    // A subagent's reasoning stream must not create a tracked session.
    s.onAssistantStream({ agent: { session: { id: 'sub', header: { origin: 'subagent' } } }, frame: { type: 'chunk', chunk: { type: 'reasoning-delta', text: 'sub' } } })
    expect(s.state('s1').sessions?.map((x) => x.sessionId).sort()).toEqual(['s1', 's2'])
    // Once the other session finishes and its celebration settles, it is no longer live.
    s.onSessionEvent({ id: 's2' }, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    now += 3000
    expect(s.state('s1').sessions?.map((x) => x.sessionId)).toEqual(['s1'])
  })

  it('surfaces the desktop shell status and supports setConfig for surface fields', () => {
    const s = makeService()
    s.setShellStatus({ state: 'running', desktopHost: true, pid: 1234, requestedSurface: 'desktop', effectiveSurface: 'desktop' })
    expect(s.state().shell).toMatchObject({ state: 'running', desktopHost: true, pid: 1234 })
    expect(s.setConfig({ surface: 'desktop', opacity: 0.6 }).display).toMatchObject({ surface: 'desktop', opacity: 0.6 })
    s.setShellStatus(undefined)
    expect(s.state().shell).toBeUndefined()
  })

  it('disabled service does not apply activity', () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'cp-service-'))
    const s = new PetService({ registry: new PetRegistry({ scanExternal: false }), ledger: new PetLedger(home), config: { enabled: false } })
    s.applyActivity('s1', { phase: 'thinking' })
    expect(s.state().phase).toBe('idle')
    expect(s.state().enabled).toBe(false)
  })

  it('accumulates reasoning-delta into thinking text while the model thinks', () => {
    let now = 1000
    const s = makeService(() => now)
    s.onSessionEvent({ id: 's1' }, { type: 'turn/start' })
    s.onAssistantStream({ agent: { session: { id: 's1' } }, frame: { type: 'start' } })
    s.onAssistantStream({ agent: { session: { id: 's1' } }, frame: { type: 'chunk', chunk: { type: 'reasoning-delta', text: '先看看' } } })
    expect(s.state().phase).toBe('thinking')
    expect(s.state().thinking).toBe('先看看')
    s.onAssistantStream({ agent: { session: { id: 's1' } }, frame: { type: 'chunk', chunk: { type: 'reasoning-delta', text: '再想想' } } })
    expect(s.state().thinking).toBe('先看看再想想')
    s.onSessionEvent({ id: 's1' }, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
    expect(s.state().phase).toBe('done')
    // a very fast thinking phase stays visible for a short linger window
    expect(s.state().thinking).toBe('先看看再想想')
    now += 3000
    expect(s.state().thinking).toBeUndefined()
  })

  it('can restore reasoning text from an assistant/attempt stream record', () => {
    const s = makeService()
    s.applyActivity('s2', { phase: 'thinking' })
    s.onSessionEvent({ id: 's2' }, {
      type: 'assistant/attempt',
      data: { stream: [{ type: 'reasoning-chunks', texts: ['甲', '乙'] }, { type: 'chunk', chunk: { type: 'reasoning-delta', text: '丙' } }] },
    })
    expect(s.state('s2').thinking).toBe('甲乙丙')
  })

  it('tracks the session title from a session/title event and shows it in state', () => {
    const s = makeService()
    s.applyActivity('s1', { phase: 'thinking' })
    s.onSessionEvent({ id: 's1' }, { type: 'session/title', data: { title: '修复登录问题' } })
    expect(s.state().sessionTitle).toBe('修复登录问题')
  })

  it('falls back to the optional sessionTitle service getter', () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'cp-service-'))
    const s = new PetService({
      registry: new PetRegistry({ scanExternal: false }), ledger: new PetLedger(home),
      getSessionTitle: () => '来自服务的标题',
    })
    s.applyActivity('s1', { phase: 'thinking' })
    s.onSessionEvent({ id: 's1' }, { type: 'step/start', data: {} })
    expect(s.state().sessionTitle).toBe('来自服务的标题')
  })
})
