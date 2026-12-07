import { describe, it, expect, beforeEach } from 'vitest'
import { Mesh, Object3D, OrthographicCamera, Quaternion, Raycaster, Vector2, Vector3 } from 'three/webgpu'
import { createGizmoStyle, gizmoLayout } from '../gizmos/transformGizmoShared.js'
import { GRAZING_MIN_SINE, TranslateOperator } from './TranslateOperator.js'
import { RotateOperator } from './RotateOperator.js'
import { ScaleOperator } from './ScaleOperator.js'
import type { TransformOperator } from './TransformOperator.js'
import type { TransformPointer, TransformSpace } from './transformShared.js'

/** 200 x 100 CSS px, 4 x 2 world units: 0.02 world units per pixel. */
const PIXEL = 0.02

/** Components rounded to 6 decimals, without -0. */
const rounded = (v: {toArray(): number[]}) => v.toArray().map(c => Math.round(c * 1e6) / 1e6 + 0)

type Modifiers = {actionKey?: boolean; shift?: boolean}

describe('transform operators', () => {
  const raycaster = new Raycaster()
  const ndc = new Vector2()
  let camera: OrthographicCamera
  let mesh: Mesh
  /** Snap setting every update reads (0: off). */
  let snap: number
  let running: TransformOperator<string>
  let last: [number, number]

  beforeEach(() => {
    camera = new OrthographicCamera(-2, 2, 1, -1, 0.1, 100)
    look(0, 0, 10)
    mesh = new Mesh()
    snap = 0
  })

  /** Places the camera at (x, y, z) looking at the origin. */
  function look(x: number, y: number, z: number) {
    camera.position.set(x, y, z)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
  }

  function toPixels(point: Vector3): [number, number] {
    const p = point.clone().project(camera)
    return [(p.x + 1) / 2 * 200, (1 - p.y) / 2 * 100]
  }

  function pointer(x: number, y: number, {actionKey = false, shift = false}: Modifiers): TransformPointer {
    raycaster.setFromCamera(ndc.set(x / 100 - 1, 1 - y / 50), camera)
    last = [x, y]
    return {x, y, ray: raycaster.ray.clone(), actionKey, shift}
  }

  function press<Axis extends string>(operator: TransformOperator<Axis>, axis: Axis, x: number, y: number, space: TransformSpace = 'world', modifiers: Modifiers = {}) {
    operator.start(mesh, axis, space, {camera, width: 200, height: 100}, pointer(x, y, modifiers), snap)
    running = operator
  }

  function move(x: number, y: number, modifiers: Modifiers = {}) {
    running.update(pointer(x, y, modifiers), snap)
  }

  /** Presses or releases modifiers alone, at the last pointer. */
  function hold(modifiers: Modifiers) {
    move(...last, modifiers)
  }

  describe('translate', () => {
    let translate: TranslateOperator

    beforeEach(() => {
      translate = new TranslateOperator()
    })

    it('moves along an axis of the object in local space, under a rotated and scaled parent', () => {
      const parent = new Object3D()
      parent.rotation.z = Math.PI / 2
      parent.scale.setScalar(2)
      parent.add(mesh)
      // The mesh's local X is world Y: moving the pointer up 25 px moves it 0.5 up, 0.25 along its parent's X.
      press(translate, 'x', 100, 50, 'local')
      move(100, 25)
      expect(mesh.position.x).toBeCloseTo(0.25, 5)
      expect(mesh.position.y).toBeCloseTo(0, 5)
      mesh.updateWorldMatrix(true, false)
      expect(rounded(new Vector3().setFromMatrixPosition(mesh.matrixWorld))).toEqual([0, 0.5, 0])
      // In world space, X is across the screen: the same drag moves nothing.
      press(translate, 'x', 100, 50)
      move(100, 25)
      expect(mesh.position.x).toBeCloseTo(0.25, 5)
    })

    it('fills three\'s bookkeeping: press and pointer on the constraint, relative to the pivot', () => {
      mesh.position.set(1, 0, 0)
      press(translate, 'x', 150, 50)
      expect(rounded(translate.pivot)).toEqual([1, 0, 0])
      expect(rounded(translate.pointStart)).toEqual([0, 0, 0])
      move(160, 30)
      expect(rounded(translate.pointStart)).toEqual([0, 0, 0])
      expect(rounded(translate.pointEnd)).toEqual([0.2, 0, 0])
    })

    it('restores the start values', () => {
      press(translate, 'x', 100, 50)
      move(150, 50)
      expect(mesh.position.x).toBeCloseTo(1, 5)
      translate.restore()
      expect(mesh.position.toArray()).toEqual([0, 0, 0])
    })

    it('moves in a plane, following the pointer exactly where the plane faces the camera', () => {
      look(0, 10, 10)
      const [x0, y0] = toPixels(mesh.position)
      press(translate, 'xz', x0, y0)
      move(x0 + 20, y0 + 10)
      expect(mesh.position.y).toBeCloseTo(0, 5)
      const [x, y] = toPixels(mesh.position)
      expect(x).toBeCloseTo(x0 + 20, 3)
      expect(y).toBeCloseTo(y0 + 10, 3)
    })

    it('keeps a plane move on the plane\'s diagonal nearest the pointer while Shift is held, switched at once', () => {
      press(translate, 'xy', 100, 50)
      move(150, 40, {shift: true})
      expect(rounded(mesh.position)).toEqual([0.6, 0.6, 0])
      expect(translate.diagonal).toBe(1)
      move(150, 80, {shift: true})
      expect(rounded(mesh.position)).toEqual([0.8, -0.8, 0])
      hold({})
      expect(rounded(mesh.position)).toEqual([1, -0.6, 0])
      expect(translate.diagonal).toBe(0)
      hold({shift: true})
      expect(rounded(mesh.position)).toEqual([0.8, -0.8, 0])
    })

    it('keeps its diagonal through the pivot until the pointer is clearly nearer the other one', () => {
      press(translate, 'xy', 100, 50)
      move(150, 40, {shift: true})
      expect(rounded(mesh.position)).toEqual([0.6, 0.6, 0])
      // Nearer the other diagonal by under the margin, by the pivot.
      move(103, 52, {shift: true})
      expect(rounded(mesh.position)).toEqual([0.01, 0.01, 0])
      move(50, 60, {shift: true})
      expect(rounded(mesh.position)).toEqual([-0.6, -0.6, 0])
      move(150, 100, {shift: true})
      expect(rounded(mesh.position)).toEqual([1, -1, 0])
    })

    it('holds no diagonal from a previous drag', () => {
      press(translate, 'xy', 100, 50)
      move(150, 40, {shift: true})
      press(translate, 'xy', 150, 40, 'world', {shift: true})
      move(152, 40, {shift: true})
      move(170, 60, {shift: true})
      expect(translate.diagonal).toBe(-1)
    })

    it('bounds how far the pointer moves an axis nearly along the view ray, continuously from the press', () => {
      const angle = 0.05 // radians between the Z axis and the view ray
      look(Math.sin(angle) * 10, 0, Math.cos(angle) * 10)
      press(translate, 'z', 100, 50)
      move(101, 50)
      const small = Math.abs(mesh.position.z)
      move(110, 50)
      const moved = Math.abs(mesh.position.z)
      // Exact tracking would move 10 px / sin(angle): about 20 times the pointer.
      expect(moved).toBeGreaterThan(10 * PIXEL)
      expect(moved).toBeLessThanOrEqual(10 * PIXEL / GRAZING_MIN_SINE + 1e-6)
      expect(small).toBeCloseTo(moved / 10, 5)
      expect(mesh.position.x).toBe(0)
    })

    it('tracks an axis across the screen exactly', () => {
      press(translate, 'x', 100, 50)
      move(110, 70)
      expect(mesh.position.toArray()).toEqual([expect.closeTo(10 * PIXEL, 6), 0, 0])
    })
  })

  describe('rotate', () => {
    const style = createGizmoStyle()
    const turned = (x: number, y: number, z: number, angle: number) => new Quaternion().setFromAxisAngle(new Vector3(x, y, z).normalize(), angle)
    const angleTo = (q: Quaternion) => mesh.quaternion.angleTo(q)
    let rotate: RotateOperator

    beforeEach(() => {
      style.layout = gizmoLayout()
      rotate = new RotateOperator(style)
    })

    it('turns a ring by the pointer\'s angle around the projected pivot, face-on and at any zoom', () => {
      mesh.position.set(1, 0, 0)
      for (const zoom of [1, 0.25]) {
        camera.zoom = zoom
        camera.updateProjectionMatrix()
        const [cx, cy] = toPixels(mesh.position)
        // A quarter turn counterclockwise on screen, from right of the pivot to above it.
        press(rotate, 'z', cx + 30, cy)
        move(cx + 30, cy - 10)
        move(cx, cy - 30)
        expect(angleTo(turned(0, 0, 1, Math.PI / 2))).toBeCloseTo(0, 5)
        expect(mesh.position.toArray()).toEqual([1, 0, 0])
        rotate.restore()
        expect(angleTo(new Quaternion())).toBe(0)
      }
    })

    it('turns the other way about an axis pointing away from the viewer', () => {
      look(0, 0, -10)
      press(rotate, 'z', 130, 50)
      move(100, 20)
      expect(angleTo(turned(0, 0, 1, -Math.PI / 2))).toBeCloseTo(0, 5)
    })

    it('sweeps past half a turn about the view axis', () => {
      press(rotate, 'view', 130, 50)
      for (const [x, y] of [[100, 20], [70, 50], [100, 80]]) move(x, y)
      expect(rotate.angle).toBeCloseTo(Math.PI * 1.5, 5)
      expect(rounded(rotate.worldAxis)).toEqual([0, 0, 1])
      expect(angleTo(turned(0, 0, 1, Math.PI * 1.5))).toBeCloseTo(0, 5)
    })

    it('fills three\'s bookkeeping: press and pointer on the view plane through the pivot', () => {
      press(rotate, 'z', 130, 50)
      expect(rounded(rotate.pointStart)).toEqual([0.6, 0, 0])
      move(100, 20)
      expect(rounded(rotate.pointEnd)).toEqual([0, 0.6, 0])
    })

    it('starts from the object\'s own rotation and scale: a negative scale neither flips nor jumps', () => {
      mesh.scale.set(1, -1, 1)
      mesh.rotation.y = 0.3
      const start = mesh.quaternion.clone()
      press(rotate, 'z', 130, 50)
      move(130, 49)
      expect(mesh.scale.toArray()).toEqual([1, -1, 1])
      expect(mesh.quaternion.angleTo(start)).toBeCloseTo(Math.atan2(1, 30), 5)
    })

    it('turns about a world axis under a rotated parent, and about the object\'s own axis in local space', () => {
      const parent = new Object3D()
      parent.rotation.x = Math.PI / 4
      parent.add(mesh)
      press(rotate, 'z', 130, 50)
      move(100, 20)
      expect(mesh.getWorldQuaternion(new Quaternion()).angleTo(turned(0, 0, 1, Math.PI / 2).multiply(parent.quaternion))).toBeCloseTo(0, 5)
      mesh.quaternion.identity()
      // Local Z leans 45 degrees down from the view axis: the dial turns it by the angle swept on screen.
      press(rotate, 'z', 130, 50, 'local')
      move(100, 20)
      expect(angleTo(turned(0, 0, 1, Math.PI / 2))).toBeCloseTo(0, 5)
    })

    it('rolls the trackball about the screen axis across the drag, one radian per trackball radius of the layout', () => {
      const radius = style.layout.trackballRadius
      press(rotate, 'trackball', 110, 50)
      move(110 + radius / 2, 50)
      expect(angleTo(turned(0, 1, 0, 0.5))).toBeCloseTo(0, 5)
      move(110, 50 + radius)
      expect(angleTo(turned(1, 0, 0, 1))).toBeCloseTo(0, 5)
      rotate.restore()
      style.layout = gizmoLayout(2)
      press(rotate, 'trackball', 110, 50)
      move(110 + radius, 50)
      expect(angleTo(turned(0, 1, 0, 0.5))).toBeCloseTo(0, 5)
    })
  })

  describe('scale', () => {
    let scale: ScaleOperator

    beforeEach(() => {
      scale = new ScaleOperator()
    })

    it('scales an axis by the ratio of the pointer\'s offset along its screen direction, mirroring past the pivot', () => {
      press(scale, 'x', 140, 50)
      move(180, 50)
      expect(rounded(mesh.scale)).toEqual([2, 1, 1])
      move(140, 80)
      expect(rounded(mesh.scale)).toEqual([1, 1, 1])
      move(60, 50)
      expect(rounded(mesh.scale)).toEqual([-1, 1, 1])
      scale.restore()
      expect(mesh.scale.toArray()).toEqual([1, 1, 1])
    })

    it('scales uniformly by the ratio of distances from the pivot, signed by direction', () => {
      press(scale, 'uniform', 140, 50)
      move(130, 20)
      expect(mesh.scale.x).toBeCloseTo(Math.hypot(30, 30) / 40, 6)
      expect(mesh.scale.y).toBe(mesh.scale.x)
      move(60, 50)
      expect(rounded(mesh.scale)).toEqual([-1, -1, -1])
    })

    it('scales each axis of a plane by the ratio of the pointer\'s offset along it, mirroring past the pivot', () => {
      snap = 0.5
      press(scale, 'xy', 140, 10)
      move(180, 10)
      expect(rounded(mesh.scale)).toEqual([2, 1, 1])
      move(140, -30)
      expect(rounded(mesh.scale)).toEqual([1, 2, 1])
      move(60, 31)
      expect(rounded(mesh.scale)).toEqual([-1, 0.5, 1])
    })

    it('scales a plane\'s two axes by one factor while Shift is held, switched at once mid-drag', () => {
      press(scale, 'xy', 140, 10)
      move(180, 10)
      expect(rounded(mesh.scale)).toEqual([2, 1, 1])
      hold({shift: true})
      const proportional = Math.hypot(80, 40) / Math.hypot(40, 40)
      expect(mesh.scale.x).toBeCloseTo(proportional, 6)
      expect(mesh.scale.y).toBeCloseTo(proportional, 6)
      move(60, 90, {shift: true})
      expect(rounded(mesh.scale)).toEqual([-1, -1, 1])
      hold({})
      expect(rounded(mesh.scale)).toEqual([-1, -1, 1])
      move(180, 10)
      expect(rounded(mesh.scale)).toEqual([2, 1, 1])
    })

    it('keeps a plane cube under the pointer where the plane\'s axes are oblique on screen', () => {
      look(4, 6, 8)
      press(scale, 'xz', ...toPixels(new Vector3(0.6, 0, 0.6)))
      move(...toPixels(new Vector3(1.5, 0, 0.3)))
      expect(mesh.scale.x).toBeCloseTo(2.5, 6)
      expect(mesh.scale.y).toBe(1)
      expect(mesh.scale.z).toBeCloseTo(0.5, 6)
    })

    it('scales from the object\'s own scale along its own axes in either space: a negative scale keeps its sign', () => {
      mesh.scale.set(1, -1, 1)
      mesh.rotation.z = Math.PI / 2
      // Local X is up on screen.
      for (const space of ['local', 'world'] as const) {
        press(scale, 'x', 100, 30, space)
        move(100, 10)
        expect(rounded(mesh.scale)).toEqual([2, -1, 1])
        expect(mesh.rotation.z).toBeCloseTo(Math.PI / 2, 6)
        scale.restore()
      }
    })
  })

  describe('snapping', () => {
    it('snaps a world-space move to absolute positions and a local one by relative steps', () => {
      const translate = new TranslateOperator()
      snap = 0.5
      mesh.position.set(0.1, 0, 0)
      press(translate, 'x', 105, 50)
      move(117, 50) // 0.24 along: 0.34
      expect(rounded(mesh.position)).toEqual([0.5, 0, 0])
      move(145, 50) // 0.9
      expect(rounded(mesh.position)).toEqual([1, 0, 0])
      translate.restore()
      press(translate, 'x', 105, 50, 'local')
      move(117, 50)
      expect(rounded(mesh.position)).toEqual([0.1, 0, 0])
      move(135, 50) // 0.6 along
      expect(rounded(mesh.position)).toEqual([0.6, 0, 0])
    })

    it('keeps an axis of a world-space move at its start until the grid line ahead is the nearest', () => {
      const translate = new TranslateOperator()
      snap = 0.5
      mesh.position.set(0.1, 0.1, 0)
      press(translate, 'x', 105, 45)
      move(107, 45) // 0.14: 0 is back
      expect(rounded(mesh.position)).toEqual([0.1, 0.1, 0])
      move(104, 45) // 0.08: 0 is ahead
      expect(rounded(mesh.position)).toEqual([0, 0.1, 0])
      translate.restore()
      press(translate, 'xy', 105, 45)
      move(120, 44) // (0.4, 0.12): Y's nearest, 0, is back
      expect(rounded(mesh.position)).toEqual([0.5, 0.1, 0])
      move(120, 37) // (0.4, 0.26)
      expect(rounded(mesh.position)).toEqual([0.5, 0.5, 0])
    })

    it('snaps a diagonal move by relative steps in local space, each axis to the nearest grid line ahead in world space', () => {
      const translate = new TranslateOperator()
      snap = 0.25
      mesh.position.set(0.1, 0, 0)
      press(translate, 'xy', 105, 50, 'local')
      move(155, 40, {shift: true})
      expect(rounded(mesh.position)).toEqual([0.6, 0.5, 0])

      snap = 1
      mesh.position.set(0.3, 0, 0)
      press(translate, 'xy', 115, 50)
      // At (0.4, 0.1) the nearest grid point (0, 0) is back from the start along X: X keeps its start.
      move(120, 45, {shift: true})
      expect(rounded(mesh.position)).toEqual([0.3, 0, 0])
      // At (0.7, 0.4): the nearest grid point, off the diagonal.
      move(135, 30, {shift: true})
      expect(rounded(mesh.position)).toEqual([1, 0, 0])
      move(150, 15, {shift: true})
      expect(rounded(mesh.position)).toEqual([1, 1, 0])
      // Back past the start, at (0.2, -0.1): (0, 0) is ahead along the move.
      move(110, 55, {shift: true})
      expect(rounded(mesh.position)).toEqual([0, 0, 0])
    })

    it('snaps while the action key is held, by default steps when snapping is off, and stops while it is held when on', () => {
      const translate = new TranslateOperator()
      press(translate, 'x', 100, 50, 'local')
      move(112, 50, {actionKey: true}) // 0.24
      expect(rounded(mesh.position)).toEqual([0.2, 0, 0])
      hold({})
      expect(rounded(mesh.position)).toEqual([0.24, 0, 0])
      translate.restore()
      const rotate = new RotateOperator(createGizmoStyle())
      snap = Math.PI / 12
      press(rotate, 'z', 130, 50)
      move(130, 50 - 30 * Math.tan(20 * Math.PI / 180))
      expect(mesh.rotation.z).toBeCloseTo(Math.PI / 12, 6)
      hold({actionKey: true})
      expect(mesh.rotation.z).toBeCloseTo(20 * Math.PI / 180, 6)
      snap = 0
      move(130, 50 - 30 * Math.tan(7 * Math.PI / 180), {actionKey: true})
      expect(mesh.rotation.z).toBeCloseTo(5 * Math.PI / 180, 6)
    })

    it('reads the snap setting on every update', () => {
      const translate = new TranslateOperator()
      press(translate, 'x', 100, 50, 'local')
      move(112, 50)
      expect(rounded(mesh.position)).toEqual([0.24, 0, 0])
      snap = 0.5
      move(113, 50)
      expect(rounded(mesh.position)).toEqual([0.5, 0, 0])
    })

    it('snaps scale factors by steps of the setting', () => {
      const scale = new ScaleOperator()
      snap = 0.25
      press(scale, 'x', 140, 50)
      move(144, 50) // 1.1
      expect(rounded(mesh.scale)).toEqual([1, 1, 1])
      move(156, 50) // 1.4
      expect(rounded(mesh.scale)).toEqual([1.5, 1, 1])
    })
  })
})
