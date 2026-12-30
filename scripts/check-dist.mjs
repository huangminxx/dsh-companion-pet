import { readFileSync, existsSync } from 'node:fs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const fail = (msg) => { console.error('check-dist FAILED:', msg); process.exit(1) }

for (const f of ['lib/index.js', 'lib/client.js', 'lib/types/index.d.ts', 'lib/types/client/index.d.ts']) {
  if (!existsSync(f)) fail(`missing ${f}`)
}

const host = readFileSync('lib/index.js', 'utf8')
if (!/^\s*(import|export)\b/m.test(host)) fail('lib/index.js is not ESM')
if (/require\(["']react["']\)/.test(host)) fail('host bundle must not require react')

const code = readFileSync('lib/client.js', 'utf8')
if (/^\s*import\s/m.test(code)) fail('lib/client.js must not be a top-level ESM module')
if (/from\s+["']node:/.test(code)) fail('client bundle must not reference node: modules')

const registrations = []
const sandboxWindow = { __ModuleLoader__: { load: (def) => registrations.push(def) } }
new Function('window', code)(sandboxWindow)

if (registrations.length !== 1) fail(`client.js must register exactly one factory, got ${registrations.length}`)
const def = registrations[0]
if (def.id !== pkg.name) fail(`factory id "${def.id}" !== package name "${pkg.name}"`)
if (typeof def.factory !== 'function') fail('factory is not a function')

const any = () => {
  const proxy = new Proxy(function () {}, {
    get: (_t, key) => (key === '__esModule' ? true : proxy),
    apply: () => proxy,
    construct: () => proxy,
  })
  return proxy
}
const mod = def.factory(() => any())
if (typeof mod.apply !== 'function') fail('client module exports no apply()')
if (!Array.isArray(mod.inject)) fail('client module exports no inject[]')

console.log(`check-dist OK: ${pkg.name} (${pkg.version}) host+client containers valid`)
