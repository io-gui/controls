import { expect } from 'vitest'
import { Object3D, OrthographicCamera, PerspectiveCamera, Scene, type Camera, type Quaternion, type Vector3 } from 'three/webgpu'
import type { TransformControlsPointer } from '../TransformControls.js'
import { gizmoLayout } from '../gizmos/transformGizmoShared.js'
import { ACTION_KEY } from '../utils/actionKey.js'

export const WIDTH = 400
export const HEIGHT = 300

/** CSS pixels [x, y] from the top left. */
export type Point = readonly [number, number]

/** The middle of a move arrow's shaft, in pixels from the pivot. */
export const SHAFT = (gizmoLayout().translateArrow.start + gizmoLayout().translateArrow.end) / 2

/** Key and modifier flag of the platform's action key, for keyboard and pointer events. */
export const ACTION = {key: ACTION_KEY === 'meta' ? 'Meta' : 'Control', ctrlKey: ACTION_KEY === 'ctrl', metaKey: ACTION_KEY === 'meta'}

/** Accessors three defines that `@types/three` leaves undeclared. */
export interface Bookkeeping {
  readonly worldPosition: Vector3
  readonly worldPositionStart: Vector3
  readonly worldQuaternion: Quaternion
  readonly cameraPosition: Vector3
  readonly eye: Vector3
  readonly pointStart: Vector3
  readonly pointEnd: Vector3
  readonly rotationAxis: Vector3
  rotationAngle: number
}

export function bookkeeping(controls: object) {
  return controls as Bookkeeping
}

/** The names of `controls`' own accessors, in their order. */
export function accessors(controls: object) {
  return Object.entries(Object.getOwnPropertyDescriptors(controls)).filter(([, descriptor]) => descriptor.get).map(([name]) => name)
}

interface StagedControls {
  getHelper(): Object3D
  attach(object: Object3D): unknown
  dispose(): void
}

const stages: (() => void)[] = []

/** Disposes the controls and removes the elements of every stage so far: call it after each test. */
export function clearStages() {
  for (const clear of stages.splice(0)) clear()
}

/** Looks down -Z at the origin, 100 pixels per unit in a 400 x 300 region. */
export function frontCamera() {
  const camera = new OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 100)
  camera.position.set(0, 0, 10)
  return camera
}

/** Looks at the origin from above, right and front: every handle shows, foreshortened. */
export function obliqueCamera() {
  const camera = new PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 100)
  camera.position.set(3, 2, 5)
  camera.lookAt(0, 0, 0)
  return camera
}

/**
 * Controls made by `create` on a 400 x 300 element at the page's top left (pointer capture stubbed), with the helper in a
 * scene and attached to an object at its origin.
 */
export function stage<Controls extends StagedControls>(
  create: (camera: Camera, element: HTMLElement) => Controls,
  {camera = frontCamera() as Camera, attach = true} = {},
) {
  const element = document.createElement('div')
  element.style.cssText = `position: fixed; left: 0; top: 0; width: ${WIDTH}px; height: ${HEIGHT}px`
  element.setPointerCapture = () => {}
  element.releasePointerCapture = () => {}
  document.body.appendChild(element)
  const scene = new Scene()
  const object = new Object3D()
  scene.add(object)
  const controls = create(camera, element)
  scene.add(controls.getHelper())
  if (attach) controls.attach(object)
  scene.updateMatrixWorld()
  stages.push(() => {
    controls.dispose()
    element.remove()
  })
  return {element, camera, scene, object, controls}
}

/** A pointer at CSS pixels (x, y) of the 400 x 300 region, in NDC. */
export function at(x: number, y: number, button = 0): TransformControlsPointer {
  return {x: x / WIDTH * 2 - 1, y: 1 - y / HEIGHT * 2, button}
}

/** Dispatches a mouse pointer event at client (x, y): no button on moves, the primary one otherwise, unless `init` says. */
export function pointer(element: HTMLElement, type: string, x: number, y: number, init: PointerEventInit = {}) {
  element.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: 1, ...init,
  }))
}

export function key(type: 'keydown' | 'keyup', init: KeyboardEventInit) {
  document.dispatchEvent(new KeyboardEvent(type, init))
}

/** A pixel where hovering names `axis`: of the hits every 4 pixels, the nearest to their center. */
export function handleAt(controls: {pointerHover(pointer: TransformControlsPointer): void; readonly axis: string | null}, axis: string) {
  const hits: [number, number][] = []
  for (let y = 0; y < HEIGHT; y += 4) {
    for (let x = 0; x < WIDTH; x += 4) {
      controls.pointerHover(at(x, y))
      if (controls.axis === axis) hits.push([x, y])
    }
  }
  expect(hits.length, axis).toBeGreaterThan(0)
  const centerX = hits.reduce((sum, [x]) => sum + x, 0) / hits.length
  const centerY = hits.reduce((sum, [, y]) => sum + y, 0) / hits.length
  const distance = ([x, y]: [number, number]) => Math.hypot(x - centerX, y - centerY)
  return hits.reduce((nearest, hit) => distance(hit) < distance(nearest) ? hit : nearest)
}
