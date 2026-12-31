import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PetLedger } from './persist.js'
import { PetRegistry } from './registry.js'
import { PetService } from './service.js'
import { ShellSupervisor } from './shell-supervisor.js'

const FAKE_SHELL = `#!/usr/bin/env node
const net = require('node:net');
const readline = require('node:readline');
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
const ipcPath = process.env.COMPANION_PET_SHELL_IPC;
if (!ipcPath) {
  process.stderr.write('missing COMPANION_PET_SHELL_IPC\\n');
  process.exit(1);
}
const socket = net.connect({ path: ipcPath });
socket.on('error', (err) => {
  process.stderr.write('shell IPC error: ' + err.message + '\\n');
  process.exit(1);
});
out({ type: 'ready', protocol: 1 });
readline.createInterface({ input: socket }).on('line', (line) => {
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

  it('clears installing after an install failure and retries on restart', async () => {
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
    let attempts = 0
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
      pollMs: 20,
      heartbeatMs: 500,
      readyTimeoutMs: 2000,
      ensureRuntimeImpl: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('解压 Electron 运行时失败：simulated stall')
        return { exe: script, runtimeDir: home, electronVersion: 'test', installed: false }
      },
    })
    try {
      supervisor.start()
      expect(await waitFor(() => supervisor.status().state === 'failed')).toBe(true)
      expect(supervisor.status().message).toContain('simulated stall')
      expect(attempts).toBe(1)
      expect(logs.some((line) => line.includes('install failed'))).toBe(true)

      supervisor.restart()
      expect(await waitFor(() => supervisor.status().state === 'running')).toBe(true)
      expect(attempts).toBe(2)
    } finally {
      supervisor.stop()
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  })

  it('does not install or start the shell until the desktop overlay is explicitly enabled', async () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'cp-shell-'))
    const script = path.join(home, 'fake-shell.js')
    writeFileSync(script, FAKE_SHELL, 'utf8')
    chmodSync(script, 0o755)
    const service = new PetService({
      registry: new PetRegistry({ scanExternal: false }),
      ledger: new PetLedger(home),
      now: () => 1_000_000,
    })
    expect(service.state().display.surface).toBe('inline')
    let attempts = 0
    const supervisor = new ShellSupervisor({
      service,
      home,
      platform: 'linux',
      arch: process.arch,
      env: process.env,
      desktopHost: true,
      now: () => 1_000_000,
      pollMs: 20,
      heartbeatMs: 500,
      readyTimeoutMs: 2000,
      ensureRuntimeImpl: async () => {
        attempts += 1
        return { exe: script, runtimeDir: home, electronVersion: 'test', installed: false }
      },
    })
    try {
      supervisor.start()
      await new Promise((resolve) => setTimeout(resolve, 120))
      expect(attempts).toBe(0)
      expect(supervisor.status()).toMatchObject({ state: 'disabled', effectiveSurface: 'inline' })

      service.setConfig({ surface: 'desktop' })
      expect(await waitFor(() => supervisor.status().state === 'running')).toBe(true)
      expect(attempts).toBe(1)
    } finally {
      supervisor.stop()
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  })
})
