# 0001: Drop-in three.js TransformControls with io's gizmos

Date: 2026-12-05. Status: accepted.

## Context

io-gui (`packages/three`) has screen-space transform gizmos (io three ADRs 0035–0037): SDF shapes drawn as TSL node
materials at a constant pixel size, 2D hit tests, and drags that follow the pointer on screen. three.js's
`TransformControls` is the de facto API apps use. This repo used to hold its own controls (Orbit, Trackball, Map, Drag,
Transform) on a custom core.

## Decision

- The package becomes one class: a drop-in replacement for three r187's `TransformControls`. Its public API, defaults,
  events and their order match three's; only the import path changes. The helper is `getHelper()`, added to the user's
  scene and drawn by the user's render. No scene, `render()`, combined gizmo or multi-object API of our own.
- The look, hit tests and drags are ported from io; io stays a read-only reference and ported files keep io's names.
- `WebGPURenderer` only (TSL materials); its WebGL2 backend works. XR controllers and multi-touch are dropped.
- Kept io behavior: io's snapping (world move snaps forward to the grid, local move and scale snap by steps), the action
  key (Cmd on macOS, else Ctrl) inverts snapping, Shift constrains (plane diagonal, proportional plane scale), Escape /
  right button / `pointercancel` cancel a drag. `rotationSnap` stays in radians, as in three.
- No modifier pass-through: three's controls have no input arbitration; apps disable OrbitControls on `dragging-changed`.
- `TransformControlsGizmo` and `TransformControlsPlane` aren't exported: their shapes are internals this one lacks.
- io's colors (`AXIS_COLORS`, yellow highlight); `setColors` sets them per instance.
- Version 2.0.0 (alpha), since the old API is gone. Tooling matches io.

## Consequences

- Hits are screen-space: `getRaycaster()` doesn't decide hits; raycasting the helper finds nothing; `axis` is the API.
- Sizes are CSS pixels (scaled by `size`), not a fraction of the viewport height.
- `pointStart` / `pointEnd` approximate three's, since the drags differ.
- The helper goes through the user's pipeline (tone mapping, post) as three's does under `WebGPURenderer`.
