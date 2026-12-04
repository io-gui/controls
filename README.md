### Dev commands:

- `pnpm dev` - starts the Vite dev server on http://localhost:3000 (serves `src/*.ts` directly, no build needed).
- `pnpm build` - lints, then builds in **build/** directory with `tsc -b`.
- `pnpm build:watch` - continuously builds to **build/** directory.
- `pnpm bundle` - builds, then bundles `src/index.ts` into a single minified **build/index.js** with Vite (`three` stays external).
- `pnpm lint` / `pnpm lint:check` - lints the sources (with / without `--fix`).
