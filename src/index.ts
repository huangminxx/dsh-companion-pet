import z from '@deepseek-ai/schemastery'
import { PetLedger, getDshHome } from './persist.js'
import { PetRegistry } from './registry.js'
import { registerPetRoutes } from './routes.js'
import { PetService } from './service.js'

export const name = 'companion-pet'
export const inject = ['webServer']

export const Config = z.object({
  enabled: z.boolean().default(true),
  visible: z.boolean().default(true),
  size: z.number().min(32).max(1024).step(1).default(160),
  right: z.number().min(0).max(10000).step(1).default(24),
  bottom: z.number().min(0).max(10000).step(1).default(120),
  bubbleScale: z.number().min(0.5).max(2).default(1),
  petId: z.string().default('codex'),
})

export interface CompanionPetConfig {
  enabled?: boolean
  visible?: boolean
  size?: number
  right?: number
  bottom?: number
  bubbleScale?: number
  petId?: string
}

export interface PetHostContext {
  webServer: any
  on?: (event: string, listener: (...args: any[]) => void) => unknown
  effect?: (callback: () => unknown, label?: string) => unknown
  [key: string]: unknown
}

export function apply(ctx: PetHostContext, config: CompanionPetConfig = {}): void {
  const home = getDshHome()
  const registry = new PetRegistry({ dshHome: home })
  const ledger = new PetLedger(home)
  let getSessionTitle: ((session: any) => string | undefined) | undefined
  try {
    const sessionTitle = typeof ctx.get === 'function' ? (ctx as any).get('sessionTitle') : undefined
    if (sessionTitle && typeof sessionTitle.get === 'function') {
      getSessionTitle = (session: any) => sessionTitle.get(session)?.title
    }
  } catch { /* optional service */ }
  const service = new PetService({ registry, ledger, config, getSessionTitle })

  const effect: NonNullable<PetHostContext['effect']> = typeof ctx.effect === 'function'
    ? ctx.effect.bind(ctx)
    : (callback) => callback()

  effect(() => registerPetRoutes(ctx.webServer, service), 'companion-pet: routes')

  const on = ctx.on?.bind(ctx)
  if (on) {
    on('session/event', (session: any, event: any) => service.onSessionEvent(session, event))
    on('session/disposed', (session: any) => service.onSessionDisposed(session))
    on('agent/assistant-stream', (payload: any) => service.onAssistantStream(payload))
  }

  effect(() => () => service.dispose(), 'companion-pet: host lifecycle')

  // Optional sibling extension point (ctx.companionPet).
  try { (ctx as any).companionPet = service } catch { /* non-writable context is fine */ }
}

export { PetService } from './service.js'
export { PetRegistry } from './registry.js'
export { PetLedger, getDshHome } from './persist.js'
export * from './types.js'
