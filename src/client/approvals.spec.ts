import { describe, expect, it } from 'vitest'
import { startApprovalBridge, type ApprovalAnswerer, type ApprovalSource, type ShellStateSource } from './approvals.js'

function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (predicate()) { clearInterval(timer); resolve(true); return }
      if (Date.now() - started > timeoutMs) { clearInterval(timer); resolve(false) }
    }, 10)
  })
}

describe('approval bridge', () => {
  it('posts pending approvals and resolves them when the shell answers', async () => {
    const answers: string[] = []
    const approval: ApprovalAnswerer = {
      kind: 'approval', answerable: true, toolName: 'bash', reason: '读取文件',
      answer: (outcome) => { answers.push(outcome) },
    }
    const map = new Map<string, ApprovalAnswerer>([['a1', approval]])
    const source: ApprovalSource = { subscribe: () => () => {}, getSnapshot: () => map }
    const shellState: ShellStateSource = { subscribe: () => () => {}, getSnapshot: () => ({ state: { shell: { state: 'running' } } }) }
    const posts: Array<{ approvals?: Array<{ id: string }> }> = []
    let answerRequests = 0
    const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
      const text = String(url)
      if (text.includes('/approvals/answers')) {
        answerRequests += 1
        return { ok: true, json: async () => ({ answers: [{ id: 'a1', outcome: 'rejected' }] }) } as any
      }
      if (text.includes('/approvals')) {
        posts.push(JSON.parse(String(init?.body ?? '{}')))
        return { ok: true, json: async () => ({ ok: true }) } as any
      }
      return { ok: false, json: async () => ({}) } as any
    }
    const dispose = startApprovalBridge({ source, shellState, fetchImpl: fetchImpl as any, waitSeconds: 1 })
    try {
      expect(await waitFor(() => answers.length === 1)).toBe(true)
      expect(answers).toEqual(['rejected'])
      expect(posts.some((post) => post.approvals?.some((item) => item.id === 'a1'))).toBe(true)
      expect(answerRequests).toBeGreaterThan(0)
    } finally {
      dispose()
    }
  })

  it('does not long-poll answers while the desktop shell is not running', async () => {
    const approval: ApprovalAnswerer = {
      kind: 'approval', answerable: true, toolName: 'bash', reason: 'read',
      answer: () => {},
    }
    const map = new Map<string, ApprovalAnswerer>([['a1', approval]])
    const source: ApprovalSource = { subscribe: () => () => {}, getSnapshot: () => map }
    const shellState: ShellStateSource = { subscribe: () => () => {}, getSnapshot: () => ({ state: { shell: { state: 'disabled' } } }) }
    let answerRequests = 0
    const fetchImpl = async (url: string | URL | Request) => {
      if (String(url).includes('/approvals/answers')) answerRequests += 1
      return { ok: true, json: async () => ({ answers: [] }) } as any
    }
    const dispose = startApprovalBridge({ source, shellState, fetchImpl: fetchImpl as any, waitSeconds: 1 })
    try {
      await new Promise((resolve) => setTimeout(resolve, 150))
      expect(answerRequests).toBe(0)
    } finally {
      dispose()
    }
  })
})
