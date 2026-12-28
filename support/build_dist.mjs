#!/usr/bin/env node

import { createRequire } from 'node:module'
import { copyFileSync, rmSync } from 'node:fs'
import { dts } from 'rolldown-plugin-dts'
import { build } from 'vite'

const require = createRequire(import.meta.url)
const pkg = require('../package.json')

const common = {
  configFile: false,
  logLevel: 'info',
  build: {
    outDir: 'build',
    emptyOutDir: false,
    sourcemap: true,
    minify: false,
    rolldownOptions: {
      external: Object.keys(pkg.dependencies)
    }
  }
}

rmSync('build', { recursive: true, force: true })

await build({
  ...common,
  // Keep Vite's .js exclusion and prevent Oxc from stripping declarations.
  oxc: { exclude: [/\.js$/, /\.d\.[cm]?ts$/] },
  plugins: [dts({ generator: 'tsc' })],
  build: {
    ...common.build,
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: (format, name) => name.endsWith('.d') ? 'index.d.ts' : 'index.mjs'
    }
  }
})

await build({
  ...common,
  build: {
    ...common.build,
    target: 'es2015',
    lib: {
      entry: 'src/index.ts',
      formats: ['cjs'],
      fileName: () => 'index.cjs.js'
    }
  }
})

// Using the CommonJS declaration for ESM would allow a nonexistent default import.
copyFileSync('build/index.d.ts', 'build/index.d.mts')
