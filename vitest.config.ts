import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'
import { resolveConfig } from './vite.config.ts'

export default defineConfig({
  resolve: resolveConfig,
  // Optimized in one pass with the tests' three, so three's TransformControls shares its classes (a dep found later
  // reloads the page mid-run and bundles a second three).
  optimizeDeps: {
    include: ['three/webgpu', 'three/addons/controls/TransformControls.js'],
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            instances: [{ browser: 'chromium', name: 'unit-chromium' }],
            screenshotFailures: false,
          },
          fileParallelism: false,
          testTimeout: 120_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'types',
          include: [],
          typecheck: {
            enabled: true,
            only: true,
            include: ['src/**/*.test-d.ts'],
            tsconfig: './tsconfig.typecheck.json',
          },
        },
      },
    ],
  },
})
