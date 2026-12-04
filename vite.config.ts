import { defineConfig } from 'vite'

export const resolveConfig = {
  alias: [
    // index.js loads the tsc output from ./build; in dev, serve the TypeScript sources instead so no build is needed.
    {
      find: /^\.\/build\/(.*)\.js$/,
      replacement: new URL('./src/$1.ts', import.meta.url).pathname,
    },
  ],
}

export default defineConfig({
  root: '.',
  server: {
    port: 3000,
  },
  build: {
    target: 'esnext',
  },
  resolve: resolveConfig,
})
