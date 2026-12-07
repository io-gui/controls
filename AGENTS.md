# AGENTS.md

Repo guidance for coding agents.

## What this is

`io-gui-three-controls`: a drop-in replacement for three.js r187 `TransformControls`
(`three/addons/controls/TransformControls.js`), drawn with io-gui's screen-space transform gizmos.
Same public API, events and event order; only the import path changes. `WebGPURenderer` only.
Decisions: `docs/adr/0001-drop-in-three-transform-controls.md`. Plan: `.agents/plans/transform_controls.plan.md`.

## Commands

- `pnpm dev` — demo on http://localhost:3000 (serves `src/*.ts`, no build).
- `pnpm lint:check`, `pnpm exec tsc -b`, `source .env && pnpm test 2>&1` — what CI runs (plus `pnpm bundle` on main).
- Single test: `source .env && pnpm test src/<File>.test.ts -t "name" 2>&1`.
- After a Playwright upgrade: `source .env && pnpm exec playwright install chromium 2>&1`.
- `pnpm three:link` / `three:unlink` — point `node_modules/three` at `../three.js` and back. Any `pnpm install` resets the link; CI uses the published peer (`three@^0.187.0`), so use peer APIs only.

## Layout

```
src/
  index.ts                 license banner; public exports
  TransformControls.ts     TransformControls, TransformControlsRoot, DOM handlers, hit loop
  gizmos/                  transformGizmoShared, transformHandles, *GizmoGroup
  operators/               transformShared, TransformOperator, *Operator
  primitives/              sdf, fatLine, arrow, dither, projected, shapeMeshes
  utils/                   camera, actionKey
  test/                    test harness (not built)
```

## io source map

io (`~/Projects/io/packages/three/src/`) is a read-only source reference: never edit it from here. Ported files keep
io's file and class names so io changes can be diffed and re-applied by hand.

| io | here |
|---|---|
| `render/primitives/*` | `src/primitives/*` (`screenSize` → `viewportSize` in vertex stages, `fog = false`, no-op `raycast`) |
| `utils/camera.ts` | `src/utils/camera.ts` |
| `@io-gui/core` `ACTION_KEY` | `src/utils/actionKey.ts` |
| `tools/Gizmo.ts` (`GizmoLayer._hitTest`) | `src/TransformControls.ts` |
| `tools/gizmos/*` | `src/gizmos/*` (no editor, no combined mode) |
| `tools/operators/*` | `src/operators/*` (no Operator / Transaction) |

## Conventions

- TypeScript, ESM with `.js` import extensions; import three from `three/webgpu` / `three/tsl`.
- Style: io's eslint (no semicolons, single quotes, 2 spaces). Clear names, no comments restating code.
- `debug: {}` labeled blocks hold runtime checks; the bundle strips them; they never mutate state.
- Zero runtime dependencies; `three` is a peer. Don't add npm packages.
- No backward compatibility: on an API change, migrate every caller, test, demo and doc in one change.
- Tests: Vitest browser mode (Playwright Chromium, real WebGPU); GPU readback tests run on both `WebGPURenderer` backends (`BACKENDS` in `src/test/renderer.ts`). Bug fix = failing test first.
  No Node globals in tests; stub `setPointerCapture`/`releasePointerCapture` for synthetic `PointerEvent`s.
- Work lands on `dev`; merge into `main` only when asked.
