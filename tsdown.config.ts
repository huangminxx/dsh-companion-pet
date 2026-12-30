import { isBuiltin } from 'node:module'
import { defineConfig } from 'tsdown'

const PACKAGE_NAME = 'dsh-companion-pet'

// DSH shared module table. Only these may be require()d from the client bundle;
// every other third-party dependency gets inlined into client.js.
const CLIENT_EXTERNALS = new Set([
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  'zod',
  '@tanstack/react-virtual',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
])

const isHostExternal = (id: string): boolean =>
  isBuiltin(id) || id.startsWith('@deepseek-ai/')

export default defineConfig([
  // 1) HOST: Node ESM.
  {
    entry: { index: 'src/index.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    outDir: 'lib',
    dts: false,
    sourcemap: true,
    clean: false,
    deps: { neverBundle: isHostExternal },
    outputOptions: { entryFileNames: 'index.js' },
  },
  // 2) CLIENT: CJS factory wrapped in window.__ModuleLoader__.load(...).
  {
    entry: { client: 'src/client/index.ts' },
    format: ['cjs'],
    platform: 'browser',
    outDir: 'lib',
    dts: false,
    sourcemap: true,
    clean: false,
    deps: {
      neverBundle: (id: string) => CLIENT_EXTERNALS.has(id),
      alwaysBundle: (id: string) => !CLIENT_EXTERNALS.has(id),
    },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: () =>
        `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_NAME)}, factory: (require) => {`,
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      footer: 'return module.exports; } });',
    },
  },
])
