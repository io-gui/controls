import { afterEach, describe, it, expect, vi } from 'vitest'
import { BufferAttribute, Mesh, Object3D, OrthographicCamera, Quaternion, Scene, Vector3, Vector4 } from 'three/webgpu'
import { TransformControls, type TransformControlsEventMap, type TransformControlsPointer } from './TransformControls.js'
import { ACTION_KEY } from './utils/actionKey.js'
import { gizmoLayout } from './gizmos/transformGizmoShared.js'

const WIDTH = 400
const HEIGHT = 300
const LAYOUT = gizmoLayout()

type EventName = keyof TransformControlsEventMap

/** Accessors three defines that `@types/three` leaves undeclared. */
interface Bookkeeping {
  worldPosition: Vector3
  worldQuaternion: Quaternion
  cameraPosition: Vector3
  eye: Vector3
  pointStart: Vector3
  pointEnd: Vector3
  rotationAxis: Vector3
  rotationAngle: number
}

function bookkeeping(controls: TransformControls) {
  return controls as unknown as Bookkeeping
}

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

/** Looks down -Z at the origin, 100 pixels per unit in a 400 x 300 region. */
function frontCamera() {
  const camera = new OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 100)
  camera.position.set(0, 0, 10)
  return camera
}

/** Controls on a 400 x 300 element at the page's top left, attached to an object at the origin of a scene. */
function setup({attach = true} = {}) {
  const element = document.createElement('div')
  element.style.cssText = `position: fixed; left: 0; top: 0; width: ${WIDTH}px; height: ${HEIGHT}px`
  element.setPointerCapture = () => {}
  element.releasePointerCapture = () => {}
  document.body.appendChild(element)
  const camera = frontCamera()
  const scene = new Scene()
  const object = new Object3D()
  scene.add(object)
  const controls = new TransformControls(camera, element)
  scene.add(controls.getHelper())
  if (attach) controls.attach(object)
  scene.updateMatrixWorld()
  cleanups.push(() => {
    controls.dispose()
    element.remove()
  })
  return {element, camera, scene, object, controls}
}

/** A pointer at CSS pixels (x, y) of the 400 x 300 region, in NDC. */
function at(x: number, y: number, button = 0): TransformControlsPointer {
  return {x: x / WIDTH * 2 - 1, y: 1 - y / HEIGHT * 2, button}
}

/** Records the types of the events `controls` dispatches among `names`. */
function record(controls: TransformControls, names: EventName[]) {
  const events: string[] = []
  for (const name of names) controls.addEventListener(name, event => events.push(event.type))
  return events
}

function pointer(element: HTMLElement, type: string, x: number, y: number, init: PointerEventInit = {}) {
  element.dispatchEvent(new PointerEvent(type, {
    clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: 1, ...init,
  }))
}

function key(type: 'keydown' | 'keyup', init: KeyboardEventInit) {
  document.dispatchEvent(new KeyboardEvent(type, init))
}

/** A point on the X arrow, in the region's CSS pixels. */
const X_ARROW = [200 + (LAYOUT.translateArrow.start + LAYOUT.translateArrow.end) / 2, 150] as const

describe('TransformControls', () => {
  it('defines three\'s accessors with its defaults, dispatching `<name>-changed` and `change` on a new value only', () => {
    const {controls, camera} = setup({attach: false})
    expect(controls.camera).toBe(camera)
    expect(controls.object).toBe(undefined)
    expect([controls.enabled, controls.axis, controls.mode, controls.space, controls.size, controls.dragging]).toEqual([true, null, 'translate', 'world', 1, false])
    expect([controls.translationSnap, controls.rotationSnap, controls.scaleSnap]).toEqual([null, null, null])
    expect([controls.showX, controls.showY, controls.showZ, controls.showXY, controls.showYZ, controls.showXZ, controls.showE, controls.showXYZE]).toEqual(Array(8).fill(true))
    expect([controls.minX, controls.maxX, controls.minY, controls.maxY, controls.minZ, controls.maxZ]).toEqual([-Infinity, Infinity, -Infinity, Infinity, -Infinity, Infinity])
    expect(controls.viewport).toBe(null)
    const values: unknown[] = []
    controls.addEventListener('size-changed', event => values.push(event.value))
    const events = record(controls, ['size-changed', 'change'])
    controls.size = 1
    expect(events).toEqual([])
    controls.setSize(2)
    expect(events).toEqual(['size-changed', 'change'])
    expect(values).toEqual([2])
    controls.setMode('scale')
    expect(controls.getMode()).toBe('scale')
  })

  it('shows the helper while attached, the current mode\'s gizmo only, world-aligned under a transformed parent', () => {
    const {controls, object, scene} = setup({attach: false})
    const helper = controls.getHelper()
    const groups = () => helper.children.map(child => child.visible)
    expect(helper.isTransformControlsRoot).toBe(true)
    expect(helper.visible).toBe(false)
    expect(controls.attach(object)).toBe(controls)
    expect(helper.visible).toBe(true)
    scene.updateMatrixWorld()
    expect(groups()).toEqual([true, false, false])
    controls.mode = 'rotate'
    scene.updateMatrixWorld()
    expect(groups()).toEqual([false, true, false])
    const parent = new Object3D()
    parent.position.set(1, 2, 3)
    parent.scale.setScalar(2)
    parent.add(helper)
    scene.add(parent)
    scene.updateMatrixWorld()
    expect(helper.matrixWorld.equals(object.matrixWorld)).toBe(true)
    controls.axis = 'Z'
    expect(controls.detach()).toBe(controls)
    expect([controls.object, controls.axis, helper.visible]).toEqual([undefined, null, false])
    scene.updateMatrixWorld()
    expect(groups()).toEqual([false, false, false])
  })

  it('keeps three\'s bookkeeping as the scene updates, and reports an object outside the scene graph', () => {
    const {controls, object, scene, camera} = setup()
    object.position.set(0.5, 0, 0)
    object.rotation.z = 1
    scene.updateMatrixWorld()
    const {worldPosition, worldQuaternion, cameraPosition, eye} = bookkeeping(controls)
    expect(worldPosition.x).toBeCloseTo(0.5)
    expect(worldQuaternion.angleTo(object.quaternion)).toBeCloseTo(0)
    expect(cameraPosition.equals(camera.position)).toBe(true)
    expect(eye.toArray()).toEqual([0, 0, 1])
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    controls.attach(new Object3D())
    scene.updateMatrixWorld()
    expect(error).toHaveBeenCalledWith('TransformControls: The attached 3D object must be a part of the scene graph.')
    error.mockRestore()
  })

  it('hovers the handle under a pointer, setting `axis`', () => {
    const {controls} = setup()
    const events = record(controls, ['axis-changed'])
    controls.pointerHover(at(...X_ARROW))
    expect(controls.axis).toBe('X')
    controls.pointerHover(at(10, 10))
    expect(controls.axis).toBe(null)
    expect(events).toEqual(['axis-changed', 'axis-changed'])
    controls.mode = 'rotate'
    controls.pointerHover(at(200 + LAYOUT.viewRingRadius, 150))
    expect(controls.axis).toBe('E')
    controls.pointerHover(at(220, 170))
    expect(controls.axis).toBe('XYZE')
  })

  it('drags in three\'s event order and clamps moves to min / max', () => {
    const {controls, object} = setup()
    controls.maxX = 0.3
    controls.pointerHover(at(...X_ARROW))
    const modes: string[] = []
    controls.addEventListener('mouseDown', event => modes.push(event.mode))
    controls.addEventListener('mouseUp', event => modes.push(event.mode))
    const events = record(controls, ['mouseDown', 'mouseUp', 'dragging-changed', 'axis-changed', 'change', 'objectChange'])
    controls.pointerDown(at(...X_ARROW))
    expect(events.splice(0)).toEqual(['dragging-changed', 'change', 'mouseDown'])
    controls.pointerMove(at(X_ARROW[0] + 20, 150, -1))
    expect(events.splice(0)).toEqual(['change', 'objectChange'])
    expect(object.position.x).toBeCloseTo(0.2)
    const {pointStart, pointEnd} = bookkeeping(controls)
    expect(pointStart.x).toBeCloseTo((X_ARROW[0] - 200) / 100)
    expect(pointEnd.x - pointStart.x).toBeCloseTo(0.2)
    controls.pointerMove(at(X_ARROW[0] + 50, 160, -1))
    expect(object.position.x).toBe(0.3)
    events.length = 0
    controls.pointerUp(at(X_ARROW[0] + 50, 160))
    expect(events).toEqual(['mouseUp', 'dragging-changed', 'change', 'axis-changed', 'change'])
    expect(modes).toEqual(['translate', 'translate'])
    expect([controls.dragging, controls.axis]).toEqual([false, null])
  })

  it('ignores presses off the handles, with other buttons, and moves without a drag', () => {
    const {controls, object} = setup()
    const events = record(controls, ['mouseDown', 'objectChange'])
    controls.pointerHover(at(10, 10))
    controls.pointerDown(at(10, 10))
    controls.pointerHover(at(...X_ARROW))
    controls.pointerDown(at(...X_ARROW, 2))
    controls.pointerMove(at(X_ARROW[0] + 20, 150, -1))
    expect(events).toEqual([])
    expect(object.position.x).toBe(0)
  })

  it('rotates by the angle swept around the pivot, reporting `rotationAxis` and `rotationAngle`', () => {
    const {controls, object} = setup()
    controls.mode = 'rotate'
    const corner = LAYOUT.ringRadius * Math.SQRT1_2
    controls.pointerHover(at(200 + corner, 150 - corner))
    expect(controls.axis).toBe('Z')
    const angles: unknown[] = []
    controls.addEventListener('rotationAngle-changed', event => angles.push(event.value))
    controls.pointerDown(at(200 + corner, 150 - corner))
    controls.pointerMove(at(200 - corner, 150 - corner, -1))
    const state = bookkeeping(controls)
    expect(angles).toHaveLength(1)
    expect(state.rotationAngle).toBeCloseTo(Math.PI / 2)
    expect(state.rotationAxis.toArray()).toEqual([0, 0, 1])
    expect(object.quaternion.angleTo(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2))).toBeCloseTo(0)
    controls.rotationSnap = 0.4
    controls.pointerMove(at(200 - corner, 150 - corner, -1))
    expect(state.rotationAngle).toBeCloseTo(1.6)
  })

  it('reset puts the press values back and drags on from the pointer', () => {
    const {controls, object} = setup()
    controls.pointerHover(at(...X_ARROW))
    controls.pointerDown(at(...X_ARROW))
    controls.pointerMove(at(X_ARROW[0] + 50, 150, -1))
    const events = record(controls, ['change', 'objectChange'])
    controls.reset()
    expect(events).toEqual(['change', 'objectChange'])
    expect(object.position.x).toBe(0)
    expect(bookkeeping(controls).pointStart.equals(bookkeeping(controls).pointEnd)).toBe(true)
    controls.pointerMove(at(X_ARROW[0] + 70, 150, -1))
    expect(object.position.x).toBeCloseTo(0.2)
  })

  it('drags from DOM pointer events, reading Shift and the action key, and redrags when they change alone', () => {
    const {controls, element, object} = setup()
    const modifier = {key: ACTION_KEY === 'meta' ? 'Meta' : 'Control', ctrlKey: ACTION_KEY === 'ctrl', metaKey: ACTION_KEY === 'meta'}
    pointer(element, 'pointermove', ...X_ARROW, {buttons: 0})
    expect(controls.axis).toBe('X')
    pointer(element, 'pointerdown', ...X_ARROW)
    expect(controls.dragging).toBe(true)
    pointer(element, 'pointermove', X_ARROW[0] + 33, 150)
    expect(object.position.x).toBeCloseTo(0.33)
    key('keydown', modifier)
    expect(object.position.x).toBeCloseTo(0.3)
    key('keyup', {key: modifier.key})
    expect(object.position.x).toBeCloseTo(0.33)
    pointer(element, 'pointerup', X_ARROW[0] + 33, 150, {buttons: 0})
    expect([controls.dragging, object.position.x]).toEqual([false, expect.closeTo(0.33)])
    key('keydown', modifier)
    expect(object.position.x).toBeCloseTo(0.33)
  })

  it('cancels a drag on Escape, a right-button chord and a lost pointer, restoring the object', () => {
    const {controls, element, object} = setup()
    const cancels: [string, () => void][] = [
      ['Escape', () => key('keydown', {key: 'Escape'})],
      ['right chord', () => pointer(element, 'pointermove', X_ARROW[0] + 60, 150, {button: 2, buttons: 3})],
      ['pointercancel', () => pointer(element, 'pointercancel', X_ARROW[0] + 60, 150)],
    ]
    for (const [name, cancel] of cancels) {
      pointer(element, 'pointerdown', ...X_ARROW)
      pointer(element, 'pointermove', X_ARROW[0] + 50, 150)
      expect(object.position.x, name).toBeCloseTo(0.5)
      const events = record(controls, ['objectChange', 'mouseUp'])
      cancel()
      expect([object.position.x, controls.dragging, controls.axis], name).toEqual([0, false, null])
      expect(events, name).toEqual(['objectChange', 'mouseUp'])
      pointer(element, 'pointermove', X_ARROW[0] + 80, 150)
      pointer(element, 'pointerup', X_ARROW[0] + 80, 150, {buttons: 0})
      expect(object.position.x, name).toBe(0)
    }
    const menu = new MouseEvent('contextmenu', {cancelable: true})
    element.dispatchEvent(menu)
    expect(menu.defaultPrevented).toBe(false)
  })

  it('ignores input while disabled, and after dispose', () => {
    const {controls, element, object} = setup()
    controls.enabled = false
    pointer(element, 'pointerdown', ...X_ARROW)
    pointer(element, 'pointermove', X_ARROW[0] + 50, 150)
    expect([controls.axis, controls.dragging, object.position.x]).toEqual([null, false, 0])
    controls.enabled = true
    expect(element.style.touchAction).toBe('none')
    const meshes: Mesh[] = []
    const disposed = new Set<Mesh>()
    controls.getHelper().traverse(child => {
      const mesh = child as Mesh
      if (!mesh.isMesh) return
      meshes.push(mesh)
      mesh.geometry.addEventListener('dispose', () => disposed.add(mesh))
    })
    controls.dispose()
    expect(disposed.size).toBe(meshes.length)
    expect(element.style.touchAction).toBe('')
    pointer(element, 'pointerdown', ...X_ARROW)
    expect(controls.dragging).toBe(false)
  })

  it('hides switched-off handles from hits, and scales handles with `size`', () => {
    const {controls} = setup()
    controls.showX = false
    controls.pointerHover(at(...X_ARROW))
    expect(controls.axis).toBe(null)
    controls.showX = true
    const beyond = [200 + LAYOUT.translateArrow.end + 40, 150] as const
    controls.pointerHover(at(...beyond))
    expect(controls.axis).toBe(null)
    controls.size = 2
    controls.pointerHover(at(...beyond))
    expect(controls.axis).toBe('X')
  })

  it('lays out and maps pointers in `viewport`, a sub-rect of the element', () => {
    const {controls, element, object} = setup()
    // 200 x 150 CSS pixels, 100 from the left and 50 from the bottom: the pivot is at (200, 175), 50 pixels per unit.
    controls.viewport = new Vector4(100, 50, 200, 150)
    pointer(element, 'pointermove', X_ARROW[0], 175, {buttons: 0})
    expect(controls.axis).toBe('X')
    pointer(element, 'pointerdown', X_ARROW[0], 175)
    pointer(element, 'pointermove', X_ARROW[0] + 50, 175)
    expect(object.position.x).toBeCloseTo(1)
  })

  it('sets the handle colors in place', () => {
    const {controls, scene} = setup()
    controls.setColors(0xff0000, 0x00ff00, 0x0000ff, 0xffff00)
    const xArrow = controls.getHelper().children[0].children[0] as Mesh
    const color = () => {
      scene.updateMatrixWorld()
      const attribute = xArrow.geometry.getAttribute('aColor') as BufferAttribute
      return [attribute.getX(0), attribute.getY(0), attribute.getZ(0)]
    }
    expect(color()).toEqual([1, 0, 0])
    controls.axis = 'X'
    expect(color()).toEqual([1, 1, 0])
  })
})
