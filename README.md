### Dev commands:

- `pnpm dev` - starts the Vite dev server on http://localhost:3000 (serves `src/*.ts` directly, no build needed).
- `pnpm build` - lints, then builds in **build/** directory with `tsc -b`.
- `pnpm build:watch` - continuously builds to **build/** directory.
- `pnpm bundle` - builds, then bundles `src/index.ts` into a single minified **build/index.js** with Vite (`three` stays external).
- `pnpm lint` / `pnpm lint:check` - lints the sources (with / without `--fix`).

### Local packages:

`three` and `@io-gui/core` (used by the demo) are linked to sibling checkouts through `pnpm.overrides` in `package.json`: `../three.js` and `../io/packages/core`. The demo uses three.js's prebuilt `build/three.module.js`, so rebuild three.js after changing its sources. In dev, `@io-gui/core` is served from its TypeScript sources, so io doesn't need to be built. To install from npm instead, remove the overrides and run `pnpm install`.
