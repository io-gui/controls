---
name: TransformControls drop-in (io gizmos)
overview: "Turn this repo into a drop-in replacement for three.js r187 TransformControls (three/addons/controls/TransformControls.js): the same public API and events, the helper added to the user's scene with getHelper() and drawn by the user's WebGPURenderer. The look, hit tests and drags are ported from io's transform gizmos (~/Projects/io/packages/three, a read-only source reference). Orbit/Trackball/Map/Drag controls, the old core and the io-gui demo go. Tooling and dependencies match io. Decided with the user on 2026-12-05."
todos:
  - id: p0-clean
    content: "Create dev from main (all work lands on dev; merge into main only when asked). Delete src/* (OrbitControls, TrackballControls, MapControls, DragControls, TransformControls, TransformHelper, core/*), the io-gui demo (index.js), build/* and eslint.mdcs.js. Keep LICENSE, .editorconfig, .gitattributes."
    status: completed
  - id: p0-tooling
    content: "Match io: package.json (pnpm 9.5.0, io scripts incl. test and three:link/unlink, three as peer ^0.187.0 plus dev three/@types/three, io's devDependency versions, exports map; drop @io-gui/core, globals, eslint-config-mdcs, lint:build, pnpm.overrides), tsconfig (io options), eslint.config.js (io's), vite.config.ts (three -> three/webgpu alias, fs.allow for a linked three), vitest.config.ts (Playwright Chromium unit project + typecheck project), .env (gitignored), CI workflow (lint, build, test, bundle)."
    status: completed
  - id: p0-agent-docs
    content: "AGENTS.md + CLAUDE.md (commands, conventions, io source map); docs/adr/0001-drop-in-three-transform-controls.md recording the decisions below."
    status: completed
  - id: p1-primitives
    content: "Copy io render/primitives (sdf, fatLine, arrow, dither, projected, shapeMeshes), utils/camera (ViewCamera, worldPerPixelAt, projectToPixels) and the action key. Changes: screenSize -> viewportSize in vertex stages, material fog false, no-op raycast. Tests: projected verbatim; arrow + shapeMeshes GPU/CPU readback on a plain WebGPURenderer harness."
    status: completed
  - id: p2-gizmos
    content: "Copy tools/gizmos (transformGizmoShared, transformHandles, Translate/Rotate/Scale groups) without the editor: no poll/refresh/project/drawPrepare(ctx), no invoke, no combined mode. Handles carry three's names (X, XY, XYZ, E, XYZE) and operator axes; per-instance colors (setColors); one mutable layout scaled by size; hitTest(x, y). Tests: io's TransformGizmos.test minus combined, plus names, size, show rules."
    status: completed
  - id: p3-operators
    content: "Copy tools/operators (transformShared, TransformOperator, Translate/Rotate/Scale) without Operator/Transaction/props/exec. Operations: start, move, modifier refresh, finish, cancel (restore starts) and rebase (reset). Writes go to the object directly; snaps are read live (rotation in radians); min/max clamp after a move; three's bookkeeping props (pointStart/End, rotationAxis/Angle, *Start) are filled."
    status: completed
  - id: p4-controls
    content: "TransformControls extends Controls, plus TransformControlsRoot, on the three r187 contract: defineProperty accessors, defaults, events and their order, DOM listeners, getPointer with viewport, pointer* methods, attach/detach/reset/getRaycaster/setters/setColors/dispose. Also: the hit loop from GizmoLayer (nearest, fallback, render-order tie; no modifier filter); drag-time listeners (Escape, modifier keys, contextmenu, pointercancel, right-button chord); layout in root.updateMatrixWorld; a debug size check."
    status: completed
  - id: p5-parity
    content: "Parity tests against three's own TransformControls: runtime API (accessors, defaults, prototype methods, Controls base, helper root), type API (keyof both ways, @types minx typo) and event sequences (hover/press/move/release/reset/detach/disabled). Also: drag behavior through the public API, and scene render readback including a viewport sub-rect."
    status: completed
  - id: p6-demo
    content: "Vanilla demo: three's misc_controls_transform ported (WebGPURenderer, OrbitControls from three/addons, same keys) with a switch between three's TransformControls and this one; no io imports."
    status: completed
  - id: p7-readme
    content: "README: install, the one-line import swap, the WebGPURenderer requirement (addons' bare three -> three.webgpu.js), behavior differences, dev commands, credits (three.js API and example, io gizmo code)."
    status: completed
  - id: p8-release
    content: "Bundle (vite lib, three external, debug labels stripped), commit build/, version 2.0.0-alpha.1 (from 1.2.0-rc2), CI green; the user checks the demo live."
    status: completed
---

# TransformControls drop-in (io gizmos)

## Decisions (user, 2026-12-05)

- **Scope.** TransformControls only. Removed: Orbit, Trackball, Map and Drag controls; the old `core/` (ControlsBase, ControlsCamera, ControlsInteractive, ControlsHelper, HelperMaterial, Pointers); TransformHelper; the io-gui demo.
- **API.** Exactly three r187's `TransformControls` (`three/addons/controls/TransformControls.js`, typed by `@types/three` 0.187). It is a drop-in: only the import path changes.
  - The helper is `getHelper()`, added to the user's scene and drawn by the user's render.
  - No scene, `render()` or other public API of our own: no combined gizmo, no multi-object.
- **Renderer.** `WebGPURenderer` only, since the shapes are TSL node materials; its WebGL2 backend works. `WebGLRenderer` is unsupported.
- **Accepted losses.** XR controllers, multi-touch.
- **Name.** `io-gui-three-controls` stays.
- **io.** A read-only source reference, never edited. Ported files keep io's file and class names, so io changes can be diffed and re-applied by hand.
- **Tooling.** Dependencies, lint, TypeScript, tests and CI match io.
- **Snapping.** io's semantics (Behavior differences, item 5).
- **io extras kept.**
  - The action key (Cmd on macOS, else Ctrl) inverts snapping.
  - Shift keeps a plane move on a diagonal and scales a plane proportionally.
  - Escape, the right button (pressed during a drag) and a lost pointer (`pointercancel`) cancel a drag.
- **No modifier pass-through.** Handles grab with any modifier held, as three's. io's `Gizmo.modifiers` filter exists for its own input router (Maya Alt-orbit); three's controls have no arbitration (both hear every press, the app turns OrbitControls off on `dragging-changed`), so there's nothing to pass to.
- **Exports.** `TransformControlsGizmo` and `TransformControlsPlane` are left out.
- **Colors.** io's defaults (`AXIS_COLORS`, yellow highlight).
- **Version.** `2.0.0-alpha.1`, from `1.2.0-rc2`, since the old API is gone.
- **Branch.** `dev`, created from `main`, as in io; merged into `main` only when asked.

## Source map

| io (`~/Projects/io/packages/three/src/`) | here (`src/`) | treatment |
|---|---|---|
| `render/primitives/{sdf,fatLine,arrow,dither,projected,shapeMeshes}.ts` | `primitives/` | copy; `screenSize` → `viewportSize`; `fog = false`; no-op `raycast` |
| `render/primitives/{projected,arrow,shapeMeshes}.test.ts` | `primitives/` | copy; readback harness swapped |
| `utils/camera.ts` | `utils/camera.ts` | `ViewCamera`, `worldPerPixelAt`, `projectToPixels` only |
| `@io-gui/core` `ACTION_KEY` | `utils/actionKey.ts` | 2 lines (Cmd on macOS/iOS, else Ctrl) |
| `tools/Gizmo.ts` | `TransformControls.ts` | `GIZMO_HIT_RADIUS`, the loop of `GizmoLayer._hitTest` |
| `tools/gizmos/transformGizmoShared.ts` | `gizmos/transformGizmoShared.ts` | without `GizmoContext` / `Editor` |
| `tools/gizmos/transformHandles.ts`, `{Translate,Rotate,Scale}GizmoGroup.ts` | `gizmos/` | names, colors, layout; no combined mode |
| `tools/gizmos/TransformGizmos.test.ts` | `gizmos/` | minus combined cases |
| `tools/operators/{transformShared,TransformOperator,TranslateOperator,RotateOperator,ScaleOperator}.ts` | `operators/` | without Operator / Transaction |
| `tools/operators/TransformOperators.test.ts` | `operators/` | without Operator; `TransformControls.drag.test.ts` checks the wiring through the public API |
| `docs/adr/0035`, `0036`, `0037` | cited by `docs/adr/0001` | not copied |

**Not ported:**
- `Operator.ts` (registry, modal behavior, command journal);
- `InputRouter`, `ViewInputEvent`, `Keymap`;
- `Editor`, `Document`, `Transaction`;
- `ViewCompositor` overlays;
- `TransformTools.ts`;
- `helperShaders.ts` (only `HELPER_OUTLINE_COLOR` = `0x000000` is needed, inlined).

## Layout

```
src/
  index.ts                 license banner; exports TransformControls and its types
  TransformControls.ts     TransformControls, TransformControlsRoot, DOM handlers, hit loop
  gizmos/                  transformGizmoShared, transformHandles, *GizmoGroup (+ tests)
  operators/               transformShared, TransformOperator, *Operator
  primitives/              sdf, fatLine, arrow, dither, projected, shapeMeshes (+ tests)
  utils/                   camera, actionKey
  test/                    renderer harness, pointer helpers (excluded from the build)
  *.test.ts, *.test-d.ts   API, event, drag and render tests
```

## API contract (three r187)

**Class.** `class TransformControls extends Controls`, with `Controls` from `three/webgpu`, which is the same core class as `three`'s.
- `constructor(camera, domElement = null)` calls `super(undefined, domElement)`, creates the root, defines the accessors, and calls `connect(domElement)` when one is given.

**Accessor properties.** Defined in three's order with three's `defineProperty`:
- The getter returns the stored value, or the default.
- The setter, given a different value, stores it, then dispatches `{type: '<name>-changed', value}` and `change`. Defaults are set without events.
- Properties and defaults, in order:
  - `camera`;
  - `object` (undefined), `enabled` (true), `axis` (null), `mode` ('translate');
  - `translationSnap`, `rotationSnap`, `scaleSnap` (null);
  - `space` ('world'), `size` (1), `dragging` (false);
  - `showX`, `showY`, `showZ`, `showXY`, `showYZ`, `showXZ`, `showXYZE`, `showE` (true);
  - `minX`, `maxX`, `minY`, `maxY`, `minZ`, `maxZ` (∓Infinity);
  - `worldPosition`, `worldPositionStart`, `worldQuaternion`, `worldQuaternionStart`, `cameraPosition`, `cameraQuaternion`, `pointStart`, `pointEnd`, `rotationAxis`;
  - `rotationAngle` (0), `eye`.
- Vectors are mutated in place (no events), as three does; `rotationAngle` is assigned, so it dispatches.
- TS declares them with `declare`, so class fields never shadow the accessors.

**Plain property.** `viewport: Vector4 | null` (null; CSS pixels, origin lower-left).

**Inherited from `Controls`.** `domElement`, `state`, `keys`, `mouseButtons`, `touches`, `update()`.

**Methods.**
- `connect`, `disconnect`, `getHelper`.
- `pointerHover`, `pointerDown`, `pointerMove`, `pointerUp`. The pointer is `{x, y, button}` in NDC, or null for the last one.
- `dispose`: `disconnect`, then the root's `dispose`.
- `attach(object)`: shows the root, returns `this`.
- `detach()`: object undefined, axis null, hides the root, returns `this`.
- `reset()`.
- `getRaycaster()`: one Raycaster shared by all instances, set from the camera and the pointer.
- `getMode`, `setMode`, `setTranslationSnap`, `setRotationSnap`, `setScaleSnap`, `setSize`, `setSpace`, `setColors(xAxis, yAxis, zAxis, active)`.

**Events, in three's order.**
- **Press on a handle** (`onPointerDown` → `pointerHover` → `pointerDown`):
  1. `axis-changed`, `change` (when the axis changes);
  2. `dragging-changed` (true), `change`;
  3. `mouseDown` `{mode}`.
- **Each drag move:** `change`, `objectChange`. A rotation dispatches `rotationAngle-changed`, `change` first, when the angle changes.
- **Release:**
  1. `mouseUp` `{mode}`;
  2. `dragging-changed` (false), `change`;
  3. `axis-changed` (null), `change`.
- **`reset()` while dragging:** `change`, `objectChange`.
- **Quirks kept:**
  - `detach()` mid-drag leaves `dragging` true until the release, which then sends no `mouseUp`.
  - Handlers ignore everything while `enabled` is false, including the release.

**DOM: three's handlers, same behavior.**
- `connect` adds `pointerdown`, `pointermove` (hover) and `pointerup`, and sets `touchAction = 'none'`.
- `disconnect` removes them, and the drag `pointermove`, and restores `touchAction`.
- Every handler returns while `!enabled`. Hover runs for mouse and pen only.
- **Down:** pointer capture (unless the pointer is locked), the drag `pointermove`, then `pointerHover` and `pointerDown`.
- **Up:** release capture, remove the drag `pointermove`, `pointerUp`.
- **`getPointer`:** maps to NDC within `viewport`, or the element's rect; under pointer lock, (0, 0).

**Helper.** `TransformControlsRoot extends Object3D`: `isTransformControlsRoot`, `controls`, `visible = false`, `dispose()`.
- Its `updateMatrixWorld(force)` first does three's bookkeeping:
  - object and parent world transforms, `eye`, camera position and quaternion;
  - the console error for an object outside the scene graph;
  - cancelling its own parent's transform.
- Then it lays the gizmo out (see Rendering).

**Types.** `TransformControlsMode`, `TransformControlsEventMap` and the axis union, as `@types/three` declares them. The runtime has `minX`, which `@types/three` 0.187 misspells `minx`: follow the runtime.

**Not exported:** `TransformControlsGizmo`, `TransformControlsPlane`. Three exports them, but their shapes are internals this implementation doesn't have.

## io internals behind the API

**Handle names (`axis`) and operator axes:**

| mode | handles → `axis` | operator axis |
|---|---|---|
| translate | arrows `X` `Y` `Z`, planes `XY` `YZ` `XZ`, center `XYZ` | `x`…, `xy`…, `view` |
| rotate | rings `X` `Y` `Z`, view ring `E`, trackball `XYZE` | `x`…, `view`, `trackball` |
| scale | cubes `X` `Y` `Z`, plane cubes `XY` `YZ` `XZ`, the three uniform cubes `XYZ` | `x`…, `xy`…, `uniform` |

- **`axis` and the hot handle.**
  - Hover sets `axis` to the hit handle's name and remembers that handle. An `axis` set by code picks the first handle of that name.
  - Handles draw hot only while `enabled`, since three highlights only then.
  - A dragged handle stays hot, because hover is ignored while dragging, as in three.
- **`mode`.** Which group the root shows, hit-tests and drags. A change mid-drag applies to the next drag.
- **`space`.** Sets the group's orientation (local: the object's world rotation; world: identity) and the operator's space. As in io, the scale gizmo shows only its uniform cubes in world space, and scale is always along local axes.
- **`size`.** Scales the layout's extents:
  - arrow start, end and head; plane squares; the center;
  - ring, view ring and trackball radii; knobs; cubes;
  - the trackball's pixels per radian, which follow its radius.

  Stroke widths, outlines and the 8 px hit radius stay. Each instance keeps one mutable layout (`TRANSFORM_GIZMO_LAYOUT` × size) that handles read when projecting. A size change rewrites it and the arrow meshes' `shape`, so no mesh is rebuilt.
- **`show*`.** Three's seven rules, verbatim, applied to handle names after projection (`shown &&= …`). A hidden handle is neither drawn nor hit.
- **`setColors`.** Per-instance colors (x, y, z, highlight), held by reference by the handles and set in place. Defaults stay io's (`AXIS_COLORS`, yellow highlight).
- **Snapping.**
  - Units: `translationSnap` in world units, `rotationSnap` in radians (io used degrees), `scaleSnap` in factor steps.
  - Read on every update, not at the press, since apps toggle snapping mid-drag (three's example does on Shift).
  - Holding the action key inverts snapping; when snapping is off, io's defaults (0.1, 5°, 0.1) apply.
- **min/max.** Clamp `object.position` (parent space) per axis after a move writes, as three does.
- **Pointer.** NDC → CSS pixels in the region (`viewport`, or the element's rect), y down. The region's size is the layout's width and height.
- **Modifiers.**
  - Read from every DOM pointer event; calls from code keep the last.
  - No pass-through: a handle hits with any modifier held, as in three. `allowsModifiers` isn't ported.
- **Folds.** Freeze while dragging.
- **Bookkeeping props.**
  - `worldPositionStart` / `worldQuaternionStart`: set at the press.
  - `pointStart` / `pointEnd`: the press and current points, relative to `worldPositionStart`. For a move they lie on the drag's constraint; for rotate and scale, on the view plane through the pivot.
  - `rotationAxis` (world) and `rotationAngle`: from the rotate operator.
- **`reset()` (three).** While enabled and dragging:
  1. restores the start values;
  2. dispatches `change` and `objectChange`;
  3. re-bases the drag at the current pointer, so dragging goes on.
- **Cancel (io).**
  - Triggers while dragging: Escape, a right-button chord (`pointermove` with `buttons & 2`), or `pointercancel`.
  - Effect: restores the start values (`change`, `objectChange`), then ends the drag like a release (`mouseUp`, `dragging` false, `axis` null).
  - Listeners exist only during a drag: `keydown`/`keyup` on the document (these also refresh drags that depend on modifiers at once), `contextmenu` prevention, `pointercancel`. The `contextmenu` prevention lasts until every button is up, since Windows fires it at the right button's release, after the cancel.

## Rendering in the user's scene

- **`root.updateMatrixWorld`** runs from `renderer.render` through `scene.updateMatrixWorld()`, and before hit tests.
  1. Bookkeeping.
  2. For the current mode:
     - pivot = `worldPosition`, plus the orientation;
     - `projectView({camera, width, height, freezeFolds: dragging})`;
     - the show rules;
     - `drawLook({hot, showHitAreas: false})`;
     - `drawGuides(running operator)`.
  3. Other groups are hidden.

  The gizmo is hidden with no object, or with no region (no `domElement` and no `viewport`).
- **Draw order.** Handle render orders count up from 2^30, far to near; three uses `Infinity`. Shapes are transparent, with `depthTest` and `depthWrite` false.
- **Materials.** `fog = false`. Tone mapping and post-processing apply, as they do to three's own TransformControls under `WebGPURenderer`, which tone-maps at output with no per-material opt-out.
- **Raycasts.** Shape meshes ignore them, since their billboard geometry would hit near the origin. Apps use `axis` instead.
- **Viewport sub-rects.** Vertex stages use `viewportSize` instead of `screenSize` (6 sites in sdf, fatLine and shapeMeshes). Shapes then draw where they're hit when `renderer.setViewport` and `viewport` select a sub-rect; full-canvas renders are unchanged. Dither keeps `screenCoordinate`.
- **Debug only.** The shapes' `onBeforeRender` warns once when the target's proportions differ from the region's, where shapes and hits would misalign. Its resolution is free: shapes scale by the target viewport's width over the region's CSS width (`ShapeMesh.viewWidth`), not by the renderer's pixel ratio.

## Behavior differences from three (for the README)

1. Requires `WebGPURenderer`.
2. Constant size in CSS pixels, where three scales with the viewport height; `size` scales it.
3. Screen-space hit tests: `getRaycaster()` and its layers don't decide hits. `pointer*(null)` reuses the last pointer, so raycaster-driven input such as XR is unsupported.
4. io's drags:
   - a move follows the pointer with a bounded grazing tilt;
   - rotation is a screen dial (it goes past half a turn) or a trackball;
   - scale is a ratio of pixel distances, mirroring through the pivot.

   `pointStart`/`pointEnd` only approximate three's.
5. Snapping uses io's semantics:
   - a world move snaps the pivot to the world grid along the moved axes, never back from the start;
   - a local move snaps by steps along the local axes;
   - scale snaps the factor in steps.

   Three snaps absolute values: the position (a local move in the start frame), and scale to multiples of `scaleSnap`. Both snap rotation by angle steps.
6. Modifiers:
   - the action key inverts snapping;
   - Shift keeps a plane move on a diagonal and scales a plane proportionally;
7. Escape, the right button or a lost pointer cancel a drag; `mouseUp` still fires.
8. The scale gizmo follows `space`.
9. Visibility: as in three, axes along the view ray and edge-on planes hide; folds have hysteresis and hold during a drag; a ring is its exact projected half ellipse, whole face-on or nearly edge-on.
10. `TransformControlsGizmo` and `TransformControlsPlane` aren't exported, and the helper can't be raycast.

## Tooling (match io)

**package.json**
- `packageManager: pnpm@9.5.0`.
- Scripts:
  - `dev`; `build` (lint, clean, `tsc -b`); `build:watch`; `bundle` (build, then vite lib);
  - `lint`, `lint:check`; `test` (`vitest run`); `clean`;
  - `three:link`: `ln -sfn ../../three.js node_modules/three && rm -rf node_modules/.vite`;
  - `three:unlink`: `rm node_modules/three && pnpm install && rm -rf node_modules/.vite`.
- `peerDependencies`: `three ^0.187.0`.
- devDependencies at io's versions:
  - lint: `@eslint/js ^10.0.1`, `@stylistic/eslint-plugin ^5.10.0`, `eslint ^10.16.0`, `typescript-eslint ^8.74.0`;
  - build: `@rollup/plugin-strip ^3.0.4`, `terser ^5.51.4`, `typescript ^6.0.3`, `vite ^8.4.1`;
  - test: `@vitest/browser-playwright 5.0.5`, `@vitest/ui 5.0.5`, `playwright ^1.65.2`, `vitest 5.0.5`;
  - types and peer: `@types/node ^26.6.11`, `@types/three ^0.187.0`, `three ^0.187.0`.
- Removed: `@io-gui/core`, `globals`, `eslint-config-mdcs`, `lint:build`, `pnpm.overrides`, `dependencies.three`.
- An `exports` map like io's (`types`/`import`/`default` → `build/index.*`); `files`: src (tests excluded), build, LICENSE, README; `sideEffects: false`.

**Config files**
- **tsconfig.json:** io's compiler options (already equal), `outDir build`, `rootDir src`; tests and `src/test/` excluded.
- **eslint.config.js:** io's: stylistic rules (no semicolons, single quotes, no trailing spaces), typed rules, test overrides. Ported io code already conforms.
- **vite.config.ts:**
  - the `./build/*.js` → `./src/*.ts` alias (kept);
  - `^three$` → `three/webgpu` (as io: addons share the WebGPU build);
  - `fs.allow` the real path of `node_modules/three`, for a linked checkout;
  - port 3000.
- **vite.bundle.config.ts:** kept: es lib, terser, `debug` labels stripped, three external, license banner.
- **vitest.config.ts:** io's browser setup (Playwright Chromium, `fileParallelism: false`, 120 s timeout), with a `unit` project (`src/**/*.test.ts`) and a `types` project (typecheck of `src/**/*.test-d.ts`).

**Environment and CI**
- **.env** (gitignored, as in io): `PLAYWRIGHT_BROWSERS_PATH`. Tests run with `source .env && pnpm test 2>&1`.
- **CI** (`.github/workflows/ci.yml`): io's jobs (lint; build; test with `playwright install --with-deps chromium`; bundle on push to main), triggered like io's (pull requests; pushes to `main` and `dev`), against the published peer.
- **three link:** CI and installs use the published peer. `pnpm three:link` points at `../three.js` for upstream work; any install resets it.

**Agent docs**
- AGENTS.md: commands, conventions, io source map.
- CLAUDE.md: includes AGENTS.md and the io rules that apply (persona, testing).
- ADR 0001.

## Demo (vanilla)

- **`index.html` + `index.js`:** three's `misc_controls_transform`, ported:
  - keys: W/E/R mode, Q space, Shift snap, +/− size, X/Y/Z show, Space enabled, Esc reset, C camera, V zoom;
  - `WebGPURenderer` with `setAnimationLoop`;
  - `OrbitControls` from `three/addons`;
  - `scene.add(control.getHelper())`;
  - `dragging-changed` → `orbit.enabled`, as in three.
- **Implementation switch:** between three's `TransformControls` and this one, on the same code path. This is the drop-in check, by eye.
- **Texture:** three's crate texture, loaded from `https://threejs.org/examples/textures/crate.gif`.
- **Imports:** none from io. The demo stays close to three's example for diffing (JS, not linted).

## Tests

1. **`TransformControls.api.test.ts`**, against three's own (`three/addons/controls/TransformControls.js`):
   - the same accessor names and defaults;
   - the same prototype method names (excluding `_` names);
   - `instanceof Controls`;
   - the helper root's shape, and its visibility through attach/detach;
   - `<name>-changed` + `change` on each set, and none on an equal set;
   - `connect`/`disconnect` listeners and `touchAction`.
2. **`TransformControls.api.test-d.ts`:** public `keyof` equal both ways to `@types/three`'s (except `minx`/`minX`); method signatures assignable.
3. **`TransformControls.events.test.ts`:** both implementations dispatch the same event sequences for scripted hover, press, move, release, reset, detach mid-drag and disabled. The axis is set by code and pointers are in NDC, since the layouts differ and can't share coordinates.
4. **`TransformControls.drag.test.ts`:** the wiring, through the public API, on a perspective camera under a moved, turned and doubled parent:
   - move along an axis, a plane and the view, in either space, with three's bookkeeping;
   - rotate about a world, local and view axis and by trackball, reporting `rotationAxis` (a world axis) and `rotationAngle`;
   - scale an axis, a plane and uniformly, in either space, snapped;
   - `translationSnap` read on every move, inverted by the action key.

   The math stays in **`operators/TransformOperators.test.ts`** (grazing bound, Shift diagonal with hysteresis, world snap forward-only, local relative snap, dial past half a turn, trackball speed, Shift proportional, mirror). **`TransformControls.test.ts`** covers min/max, `reset()`, cancel by Escape, right button and `pointercancel` with no context menu after a right release, Shift and Alt from the DOM, `viewport`.
5. **`primitives/*.test.ts`:** projected verbatim. Arrow and shape-mesh readback parity runs on `src/test/renderer.ts`: one `WebGPURenderer`, a `RenderTarget`, `readRenderTargetPixelsAsync`; headless Chromium uses the WebGL2 backend, as io's tests do.
6. **`gizmos/TransformGizmos.test.ts`:** io's, minus combined cases, plus names, size scaling and show rules.
7. **`TransformControls.render.test.ts`:** the helper, in a user scene drawn by `renderer.render`:
   - lands where `pointerHover` hits (readback);
   - is hidden after `detach`;
   - is unaffected by fog;
   - draws in a target viewport sub-rect with `viewport` set (`WebGPURenderer` viewports start at the top left, `viewport` at the bottom left).

## Order

1. p0: `dev` branch → clean → tooling → agent docs.
2. p1: primitives, with tests green on the new harness.
3. p2: gizmos.
4. p3: operators.
5. p4: controls.
6. p5: parity.
7. p6: demo.
8. p7: README.
9. p8: release.

Every phase leaves lint, `tsc -b` and tests green.

## Risks

- **Two backends.** Vitest's Chromium runs real WebGPU, and `WebGPURenderer` falls back to WebGL2 elsewhere (near plane at `z = -w`, `readPixels` rows from the bottom): GPU tests run on both (p6 review found ortho arrows lost on WebGL2).
- **Region vs renderer proportions** (a canvas stretched out of proportion) misaligns hits. Covered by the debug warning and the README.
- **Shift in three's example** both toggles snapping (in the app) and constrains (io). Documented.
- **Escape in three's example** calls `reset()` from a `window` listener. Our `document` listener cancels first, so `reset()` finds no drag: Escape cancels rather than resets. Documented.
- **The user's pipeline.** The helper goes through it (bloom, tone mapping, MRT outputs such as normals and velocity), like three's own.
- **Raycasting the helper.** Code that raycasts the helper to detect gizmo hits finds nothing; `axis` is the API.
- **three drift.** The local three is 188dev, the peer 187; CI runs on the peer.

## Unresolved questions

None.
