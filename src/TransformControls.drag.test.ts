import { afterEach, describe, it, expect } from 'vitest'
import { Object3D, Plane, Quaternion, Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three/webgpu'
import { TransformControls } from './TransformControls.js'
import { ACTION_KEY } from './utils/actionKey.js'
import { at, bookkeeping, clearStages, handleAt, HEIGHT, key, obliqueCamera, pointer, stage, WIDTH } from './test/controls.js'

afterEach(clearStages)

const ACTION = {key: ACTION_KEY === 'meta' ? 'Meta' : 'Control', ctrlKey: ACTION_KEY === 'ctrl', metaKey: ACTION_KEY === 'meta'}

/** The controls on an oblique view, attached to an object under a moved, turned and doubled parent. */
function setup() {
  const {controls, element, scene, object, camera} = stage((camera, element) => new TransformControls(camera, element), {camera: obliqueCamera(), attach: false})
  const parent = new Object3D()
  parent.position.set(0.4, -0.2, 0.3)
  parent.rotation.set(0.3, -0.5, 0.2)
  parent.scale.setScalar(2)
  scene.add(parent)
  parent.add(object)
  object.position.set(0.1, 0.05, -0.1)
  object.rotation.set(-0.2, 0.4, 0.1)
  object.scale.set(1, 1.2, 0.8)
  controls.attach(object)
  scene.updateMatrixWorld()
  const start = {position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone()}
  /** Puts the object back, as at the start. */
  const restore = () => {
    object.position.copy(start.position)
    object.quaternion.copy(start.quaternion)
    object.scale.copy(start.scale)
    scene.updateMatrixWorld()
  }
  return {controls, element, object, camera: camera as PerspectiveCamera, restore, pivot: object.getWorldPosition(new Vector3())}
}

/** CSS pixels of `point` on screen. */
function pixelsOf(camera: PerspectiveCamera, point: Vector3): [number, number] {
  const ndc = point.clone().project(camera)
  return [(ndc.x + 1) / 2 * WIDTH, (1 - ndc.y) / 2 * HEIGHT]
}

function rayAt(camera: PerspectiveCamera, [x, y]: readonly [number, number]) {
  const raycaster = new Raycaster()
  const {x: ndcX, y: ndcY} = at(x, y)
  raycaster.setFromCamera(new Vector2(ndcX, ndcY), camera)
  return raycaster.ray
}

/** Unit vector from `pivot` to the camera. */
function eyeOf(camera: PerspectiveCamera, pivot: Vector3) {
  return camera.position.clone().sub(pivot).normalize()
}

function expectVector(actual: Vector3, expected: Vector3, name: string) {
  expect(actual.distanceTo(expected), `${name}: ${actual.toArray()} vs ${expected.toArray()}`).toBeLessThan(1e-5)
}

/** Presses the handle named `axis`, from hovering it, then moves to `pixels`. */
function drag(controls: TransformControls, axis: string, to: (press: [number, number]) => readonly [number, number]) {
  const press = handleAt(controls, axis)
  controls.pointerHover(at(...press))
  controls.pointerDown(at(...press))
  expect(controls.dragging, axis).toBe(true)
  controls.pointerMove(at(...to(press), -1))
  return press
}

describe('TransformControls drags, through the public API', () => {
  it('moves the object with the pointer along an axis, in a plane and in the view plane, in either space', () => {
    const {controls, object, camera, restore, pivot} = setup()
    const worldQuaternion = object.getWorldQuaternion(new Quaternion())
    const localX = new Vector3(1, 0, 0).applyQuaternion(worldQuaternion)
    const eye = eyeOf(camera, pivot)
    const cases: ['world' | 'local', string, Vector3, Vector3][] = [
      ['world', 'X', new Vector3(1, 0, 0), new Vector3(0.3, 0, 0)],
      ['world', 'XY', new Vector3(0, 0, 1), new Vector3(0.2, -0.15, 0)],
      ['world', 'XYZ', eye, new Vector3(0.2, 0.1, -0.1).projectOnPlane(eye)],
      ['local', 'X', localX, localX.clone().multiplyScalar(0.3)],
    ]
    for (const [space, axis, along, offset] of cases) {
      const name = `${space} ${axis}`
      restore()
      controls.space = space
      const grab = new Vector3()
      drag(controls, axis, press => {
        const ray = rayAt(camera, press)
        if (axis === 'X') ray.distanceSqToSegment(pivot.clone().addScaledVector(along, -100), pivot.clone().addScaledVector(along, 100), undefined, grab)
        else ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(along, pivot), grab)
        return pixelsOf(camera, grab.clone().add(offset))
      })
      expectVector(object.getWorldPosition(new Vector3()), pivot.clone().add(offset), name)
      const state = bookkeeping(controls)
      expectVector(state.worldPositionStart, pivot, `${name} worldPositionStart`)
      expectVector(state.pointStart, grab.clone().sub(pivot), `${name} pointStart`)
      expectVector(state.pointEnd, grab.clone().add(offset).sub(pivot), `${name} pointEnd`)
      controls.pointerUp(at(0, 0))
    }
  })

  it('turns the object about a world or local axis, the view axis or freely, reporting `rotationAxis` and `rotationAngle`', () => {
    const {controls, object, camera, restore, pivot} = setup()
    controls.mode = 'rotate'
    const worldStart = object.getWorldQuaternion(new Quaternion())
    const eye = eyeOf(camera, pivot)
    const [pivotX, pivotY] = pixelsOf(camera, pivot)
    /** A quarter turn counterclockwise on screen around the pivot. */
    const quarterTurn = ([x, y]: readonly [number, number]) => [pivotX + (y - pivotY), pivotY - (x - pivotX)] as const
    const cases: ['world' | 'local', string, Vector3 | null, (press: [number, number]) => readonly [number, number]][] = [
      ['world', 'X', new Vector3(1, 0, 0), quarterTurn],
      ['local', 'Y', new Vector3(0, 1, 0).applyQuaternion(worldStart), quarterTurn],
      ['world', 'E', eye, quarterTurn],
      ['world', 'XYZE', null, ([x, y]) => [x + 40, y]],
    ]
    for (const [space, axis, worldAxis, to] of cases) {
      const name = `${space} ${axis}`
      restore()
      controls.space = space
      drag(controls, axis, to)
      const {rotationAxis, rotationAngle} = bookkeeping(controls)
      if (worldAxis !== null) {
        expectVector(rotationAxis, worldAxis, name)
        // Counterclockwise on screen turns positively about an axis toward the viewer.
        expect(rotationAngle, name).toBeCloseTo(worldAxis.dot(eye) < 0 ? -Math.PI / 2 : Math.PI / 2, 5)
      } else {
        expect(Math.abs(rotationAxis.dot(eye)), name).toBeLessThan(1e-6)
        expect(rotationAngle, name).toBeCloseTo(40 / 84, 5)
      }
      const expected = new Quaternion().setFromAxisAngle(rotationAxis, rotationAngle).multiply(worldStart)
      expect(object.getWorldQuaternion(new Quaternion()).angleTo(expected), name).toBeLessThan(1e-5)
      expectVector(object.getWorldPosition(new Vector3()), pivot, `${name} position`)
      controls.pointerUp(at(0, 0))
    }
  })

  it('scales the object along its own axes by the pointer\'s offset from the pivot, current over press', () => {
    const {controls, object, camera, restore, pivot} = setup()
    controls.mode = 'scale'
    const [pivotX, pivotY] = pixelsOf(camera, pivot)
    const outward = (factor: number) => ([x, y]: readonly [number, number]) => [pivotX + (x - pivotX) * factor, pivotY + (y - pivotY) * factor] as const
    const cases: ['world' | 'local', string, Vector3][] = [
      ['local', 'X', new Vector3(1.5, 1, 1)],
      ['local', 'XY', new Vector3(1.5, 1.5, 1)],
      ['local', 'XYZ', new Vector3(1.5, 1.5, 1.5)],
      ['world', 'XYZ', new Vector3(1.5, 1.5, 1.5)],
    ]
    for (const [space, axis, factors] of cases) {
      const name = `${space} ${axis}`
      restore()
      controls.space = space
      const start = object.scale.clone()
      drag(controls, axis, outward(1.5))
      expectVector(object.scale, start.multiply(factors), name)
      controls.pointerUp(at(0, 0))
    }
    restore()
    controls.scaleSnap = 0.25
    const start = object.scale.clone()
    drag(controls, 'XYZ', outward(1.3))
    expectVector(object.scale, start.multiplyScalar(1.25), 'snapped')
  })

  it('snaps a move to `translationSnap`, read on every move, inverted while the action key is held', () => {
    const {controls, element, object, camera, pivot} = setup()
    const press = handleAt(controls, 'X')
    const grab = new Vector3()
    rayAt(camera, press).distanceSqToSegment(pivot.clone().setX(-100), pivot.clone().setX(100), undefined, grab)
    const [x, y] = pixelsOf(camera, grab.clone().setX(grab.x + 0.3))
    const worldX = () => object.getWorldPosition(new Vector3()).x
    const grid = (step: number) => Math.round((pivot.x + 0.3) / step) * step
    controls.translationSnap = 0.25
    pointer(element, 'pointermove', ...press, {buttons: 0})
    pointer(element, 'pointerdown', ...press)
    pointer(element, 'pointermove', x, y)
    expect(worldX()).toBeCloseTo(grid(0.25), 5)
    key('keydown', ACTION)
    expect(worldX()).toBeCloseTo(pivot.x + 0.3, 5)
    controls.translationSnap = null
    pointer(element, 'pointermove', x, y, ACTION)
    expect(worldX()).toBeCloseTo(grid(0.1), 5)
    key('keyup', {key: ACTION.key})
    expect(worldX()).toBeCloseTo(pivot.x + 0.3, 5)
    expectVector(object.getWorldPosition(new Vector3()).setX(pivot.x), pivot, 'off the axis')
  })
})
