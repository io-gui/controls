# io-gui-three-controls

A drop-in replacement for three.js' [`TransformControls`](https://threejs.org/docs/#TransformControls) (r187), drawn
with [io-gui](https://github.com/io-gui/io)'s gizmos: antialiased shapes of a constant size on screen, hit in screen
space.

Same constructor, accessors, methods, events and helper as three's, on `WebGPURenderer`.

## Install

```sh
npm install io-gui-three-controls@next three
```

`three` (`^0.187.0`) is a peer dependency.

## Usage

Swap the import; the rest of three's usage stays:

```js
import * as THREE from 'three/webgpu'
// import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { TransformControls } from 'io-gui-three-controls'

const renderer = new THREE.WebGPURenderer()

const controls = new TransformControls(camera, renderer.domElement)
controls.addEventListener('dragging-changed', event => orbit.enabled = !event.value)
controls.attach(mesh)
scene.add(controls.getHelper())
```

Requirements:

- `WebGPURenderer` from `three/webgpu`, on either backend: WebGPU, or the WebGL2 one it falls back to. `WebGLRenderer`
  can't draw the gizmo's node materials.
- With an import map, map `three/webgpu` and `three/tsl` (the package imports both), as three's WebGPU examples do.
- The renderer (or the render target) has the proportions of the canvas' CSS size, or of `viewport`, at any resolution:
  a canvas stretched out of proportion by CSS misaligns handles and hits.

## Differences from three's TransformControls

1. **Size.** Handles are a constant size in CSS pixels, where three's scale with the view's height. `size` scales
   them.
2. **Hits.** Handles are hit in screen space: `getRaycaster()` doesn't decide hits, and the helper can't be raycast
   (read `axis` instead). `pointerDown(null)` and friends reuse the last pointer, so raycaster-driven input such as XR
   controllers is unsupported, as is multi-touch.
3. **`viewport`.** It keeps three's convention, CSS pixels from the bottom left, while `WebGPURenderer.setViewport`
   counts from the top left. For `renderer.setViewport(x, y, width, height)` on a canvas `canvasHeight` CSS pixels
   tall:

   ```js
   controls.viewport = new THREE.Vector4(x, canvasHeight - y - height, width, height)
   ```

4. **Drags** are io's:
   - a move follows the pointer, its tilt bounded at grazing angles;
   - a rotation is a dial around the pivot on screen (it goes past half a turn), or a trackball (`XYZE`);
   - a scale is the ratio of the pointer's distances to the pivot on screen, and mirrors through it.

   `pointStart` and `pointEnd` only approximate three's. `rotationAxis` is a world axis, where three's is in the
   object's frame in local space and its parent's in world space.
5. **Snapping** is io's:
   - a world move snaps the pivot to the world grid along the moved axes;
   - a local move snaps by steps along the object's axes;
   - a scale snaps its factor in steps of `scaleSnap`;
   - a rotation snaps its angle in steps of `rotationSnap` (radians), as three's does.

   Three snaps the position (a local move in the start frame) and the scale to multiples of their snaps.
6. **Modifiers**, read live during a drag:
   - the action key (⌘ on macOS, Ctrl elsewhere) inverts snapping: it frees a snapped drag, and snaps a free one (a
     move to 0.1, a rotation to 5°, a scale to 0.1);
   - Shift keeps a plane move on a diagonal, and scales a plane proportionally.

   Three's example holds Shift to set the snaps, so there Shift both snaps and constrains.
7. **Cancel.** Escape, the right button and a lost pointer (`pointercancel`) cancel a drag, putting the object back;
   `mouseUp` still fires. Three's example calls `reset()` on Escape, which then finds no drag to reset.
8. **The scale gizmo follows `space`.** An object scales along its own axes only, so in world space only the uniform
   handle shows.
9. **Visibility.** As in three, axes along the view ray and planes seen edge-on hide, axes flip toward the camera, and
   a ring shows its half facing the camera. Here flips have hysteresis and hold during a drag, and a ring is its exact
   projected ellipse, whole only when seen face-on.
10. **Colors** are io's; `setColors` sets them as in three.
11. **Read-only vectors.** `worldPosition`, `worldPositionStart`, `worldQuaternion`, `worldQuaternionStart`,
    `cameraPosition`, `cameraQuaternion`, `pointStart`, `pointEnd`, `rotationAxis` and `eye` are updated in place;
    assigning one throws, where three's takes it and never updates it.
12. `TransformControlsGizmo` and `TransformControlsPlane` aren't exported.

## Demo

`pnpm dev` serves `index.html`: three's
[`misc_controls_transform`](https://threejs.org/examples/#misc_controls_transform) example on `WebGPURenderer`, with
"T" switching between three's `TransformControls` and this one (`?controls=three` starts with three's). It also runs
from any static server, with **build/** and three from a CDN (the import map in `index.html`).

## Development

- `pnpm dev`: the Vite dev server on http://localhost:3000, serving `src/*.ts` directly.
- `pnpm test`: Vitest in browser mode (Playwright Chromium); GPU tests run on both `WebGPURenderer` backends.
  `PLAYWRIGHT_BROWSERS_PATH` can be set in a `.env` file: `source .env && pnpm test`.
- `pnpm build`: lints, then builds into **build/** with `tsc -b`; `pnpm build:watch` keeps building.
- `pnpm bundle`: builds, then bundles `src/index.ts` into one minified **build/index.js** (`three` stays external,
  debug checks stripped).
- `pnpm lint` / `pnpm lint:check`: lints the sources, with or without `--fix`.
- `pnpm three:link` / `pnpm three:unlink`: points `three` at a sibling `../three.js` checkout, or back at the published
  peer (any `pnpm install` resets the link).

## Credits

- The API, its behavior and the demo follow three.js' `TransformControls` and its `misc_controls_transform` example
  (MIT License, three.js authors). The demo loads its crate texture from threejs.org.
- The gizmos come from [io-gui](https://github.com/io-gui/io)'s `@io-gui/three` (MIT License).

## License

MIT
