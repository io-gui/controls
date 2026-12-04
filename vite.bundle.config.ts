import { defineConfig } from 'vite'
import fs from 'node:fs'
import { resolveConfig } from './vite.config.ts'
import strip from '@rollup/plugin-strip'

const entry = new URL('./src/index.ts', import.meta.url).pathname
const outDir = new URL('./build', import.meta.url).pathname

function readLicenseBanner(indexPath: string): string {
  const source = fs.readFileSync(indexPath, 'utf8')
  const match = source.match(/^\/\*![\s\S]*?\*\//)
  return match ? `${match[0]}\n` : ''
}

const externals = [/^three/]
const licenseBanner = readLicenseBanner(entry)

export default defineConfig({
  esbuild: {
    legalComments: 'inline',
  },
  plugins: [
    strip({
      include: ['**/*.ts', '**/*.js'],
      functions: [],
      labels: ['debug'],
    }),
  ],
  build: {
    target: 'esnext',
    lib: {
      entry,
      formats: ['es'],
      fileName: () => 'index.js',
    },
    outDir,
    emptyOutDir: false,
    minify: 'terser',
    terserOptions: {
      mangle: false,
      compress: {
        keep_fnames: true,
        keep_classnames: true,
        keep_infinity: true,
      },
      format: {
        comments:
          /^\s*!|Copyright|@license|@License|@preserve|@copyright|SPDX-License-Identifier/i,
      },
    },
    sourcemap: false,
    rollupOptions: {
      external: (id) => externals.some((ext) => ext.test(id)),
      output: {
        banner: licenseBanner,
        comments: {
          annotation: true,
          legal: true,
        },
      },
    },
  },
  resolve: resolveConfig,
})
