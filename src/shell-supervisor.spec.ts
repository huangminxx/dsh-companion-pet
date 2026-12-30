import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PetLedger } from './persist.js'
import { PetRegistry } from './registry.js'
import { PetService } from './service.js'
import { ShellSupervisor } from './shell-supervisor.js'

const FAKE_SHELL = `#!/usr/bin/env node
const readline = require('node:readline');
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
out({ type: 'ready', protocol: 1 });
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.type === 'ping') out({ type: 'pong', t: message.t });
  else if (message.type === 'hello') {
    out({ type: 'log', level: 'info', message: 'hello' });
    out({ type: 'interact', id: 't1', kind: 'pet' });
    out({ type: 'drag-end', x: 123, y: 456 });
  } else if (message.type === 'state') {
    out({ type: 'log', level: 'info', message: 'state:' + message.state.phase });
  } else if (message.type === 'interact-result') {
    out({ type: 'log', level: 'info', message: 'result:' + String(message.message) });
  } else if (message.type === 'approvals') {
    out({ type: 'log', level: 'info', message: 'approvals:' + message.approvals.length });
    if (!globalThis.__shellAnswered && message.approvals.some((a) => a.id === 'a1')) {
      globalThis.__shellAnswered = true;
      out({ type: 'answer-approval', id: 'a1', outcome: 'rejected' });
    }
  } else if (message.type === 'shutdown') {
    process.exit(0);
  }
});
`

function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (predicate()) { clearInterval(timer); resolve(true); return }
      if (Date.now() - started > timeoutMs) { clearInterval(timer); resolve(false) }
    }, 20)
  })
}

describe('ShellSupervisor', () => {
  it('spawns the shell, handshakes, forwards interactions and state, and stops cleanly', async () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'cp-shell-'))
    const script = path.join(home, 'fake-shell.js')
    writeFileSync(script, FAKE_SHELL, 'utf8')
    chmodSync(script, 0o755)
    const service = new PetService({
      registry: new PetRegistry({ scanExternal: false }),
      ledger: new PetLedger(home),
      now: () => 1_000_000,
    })
    service.setConfig({ surface: 'desktop' })
    const logs: string[] = []
    const supervisor = new ShellSupervisor({
      service,
      home,
      platform: 'linux',
      arch: process.arch,
      env: process.env,
      desktopHost: true,
      now: () => 1_000_000,
      logger: (level, message) => logs.push(`${level}:${message}`),
      ensureRuntimeImpl: async () => ({ exe: script, runtimeDir: home, electronVersion: 'test', installed: false }),
      pollMs: 20,
      heartbeatMs: 500,
      readyTimeoutMs: 2000,
    })
    try {
      supervisor.start()
      expect(await waitFor(() => supervisor.status().state === 'running')).toBe(true)
      // hello -> fake shell asks for a pet interaction; host resolves it through PetService
      expect(await waitFor(() => service.state().affinity.points === 1)).toBe(true)
      expect(await waitFor(() => service.state().display.position?.x === 123 && service.state().display.position?.y === 456)).toBe(true)
      service.applyActivity('s1', { phase: 'thinking' })
      expect(await waitFor(() => logs.some((line) => line.includes('shell: state:thinking')))).toBe(true)
      expect(logs.some((line) => line.includes('shell: result:摸摸头～'))).toBe(true)
      expect(supervisor.status()).toMatchObject({ state: 'running', desktopHost: true, effectiveSurface: 'desktop' })

      // Approval bridge: host forwards approvals, shell answers, answers are queued for the client.
      supervisor.setApprovals([{ id: 'a1', toolName: 'bash', reason: 'read' }])
      let answers: Array<{ id: string; outcome: string }> = []
      expect(await waitFor(() => {
        answers = supervisor.takeAnswers()
        return answers.length > 0
      })).toBe(true)
      expect(answers).toContainEqual({ id: 'a1', outcome: 'rejected' })
      expect(logs.some((line) => line.includes('shell: approvals:1'))).toBe(true)
    } finally {
      supervisor.stop()
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    expect(supervisor.status().state).toBe('disabled')
  })
})
