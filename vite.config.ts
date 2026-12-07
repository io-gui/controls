import { realpathSync } from 'node:fs'
import { defineConfig, searchForWorkspaceRoot } from 'vite'

export const resolveConfig = {
  alias: [
    // index.js loads the tsc output from ./build; in dev, serve the TypeScript sources instead so no build is needed.
    {
      find: /^\.\/build\/(.*)\.js$/,
      replacement: new URL('./src/$1.ts', import.meta.url).pathname,
    },
    // WebGPU only: addons that import bare 'three' share the three/webgpu build (as three's WebGPU examples map it)
    // instead of pulling in the WebGL build next to it.
    {
      find: /^three$/,
      replacement: 'three/webgpu',
    },
  ],
}

export default defineConfig({
  root: '.',
  server: {
    port: 3000,
    fs: {
      // `three` may be linked to a three.js checkout outside the workspace (`pnpm three:link`).
      allow: [searchForWorkspaceRoot(process.cwd()), realpathSync('node_modules/three')],
    },
  },
  build: {
    target: 'esnext',
  },
  resolve: resolveConfig,
})
