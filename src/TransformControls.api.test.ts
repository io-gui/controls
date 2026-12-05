import { afterEach, describe, it, expect, onTestFinished, vi } from 'vitest'
import { Controls, Object3D, PerspectiveCamera } from 'three/webgpu'
import { TransformControls as ThreeTransformControls } from 'three/addons/controls/TransformControls.js'
import { TransformControls } from './TransformControls.js'
import { accessors, clearStages, stage } from './test/controls.js'

afterEach(clearStages)

/** Both implementations on one camera and element, their helpers in one scene, updated. */
function both() {
  const {controls: three, camera, element, scene} = stage((camera, element) => new ThreeTransformControls(camera, element), {attach: false})
  const io = new TransformControls(camera, element)
  onTestFinished(() => io.dispose())
  scene.add(io.getHelper())
  scene.updateMatrixWorld()
  return {three, io, element, camera}
}

/** Own data properties, not `_` prefixed. */
function fields(object: object) {
  return Object.entries(Object.getOwnPropertyDescriptors(object))
    .filter(([name, descriptor]) => !descriptor.get && !name.startsWith('_'))
    .map(([name]) => name)
    .sort()
}

/** Methods along the prototype chain, not `_` prefixed. */
function methods(object: object) {
  const names = new Set<string>()
  for (let prototype = Object.getPrototypeOf(object); prototype !== Object.prototype; prototype = Object.getPrototypeOf(prototype)) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (name !== 'constructor' && !name.startsWith('_')) names.add(name)
    }
  }
  return [...names].sort()
}

/** A value other than `value`, of its kind. */
function another(value: unknown) {
  if (typeof value === 'boolean') return !value
  if (typeof value === 'number') return Number.isFinite(value) ? value + 1 : 0
  if (typeof value === 'string') return value === 'translate' ? 'rotate' : 'local'
  if (value === null) return 1
  if (value === undefined) return new Object3D()
  return (value as {clone(): unknown}).clone()
}

function values(controls: object) {
  return controls as Record<string, unknown>
}

/** Accessors for the vectors three updates in place, read-only here. */
const READ_ONLY = [
  'worldPosition', 'worldPositionStart', 'worldQuaternion', 'worldQuaternionStart', 'cameraPosition', 'cameraQuaternion',
  'pointStart', 'pointEnd', 'rotationAxis', 'eye',
]

describe('TransformControls API, against three\'s', () => {
  it('defines three\'s accessors in its order, with its defaults and bookkeeping', () => {
    const {three, io} = both()
    expect(accessors(three)).toHaveLength(36)
    expect(accessors(io)).toEqual(accessors(three))
    for (const name of accessors(three)) expect(values(io)[name], name).toEqual(values(three)[name])
  })

  it('has three\'s public fields and methods, and is a Controls', () => {
    const {three, io} = both()
    expect(fields(io)).toEqual(fields(three))
    expect(methods(io)).toEqual(methods(three))
    expect(io).toBeInstanceOf(Controls)
  })

  it('dispatches `<name>-changed` and `change` for each settable accessor set to a new value, nothing for the same value', () => {
    const {three, io} = both()
    const log = (controls: object) => {
      const events: string[] = []
      const dispatcher = controls as {addEventListener(type: string, listener: (event: {type: string}) => void): void}
      dispatcher.addEventListener('change', event => events.push(event.type))
      for (const name of accessors(controls).filter(name => !READ_ONLY.includes(name))) {
        dispatcher.addEventListener(`${name}-changed`, event => events.push(event.type))
        const value = another(values(controls)[name])
        values(controls)[name] = value
        values(controls)[name] = value
      }
      return events
    }
    const threeEvents = log(three)
    expect(threeEvents).toHaveLength(52)
    expect(log(io)).toEqual(threeEvents)
  })

  it('keeps the vectors it updates in place read-only, where three\'s would take one it never updates', () => {
    const {io} = both()
    for (const name of READ_ONLY) {
      const live = values(io)[name]
      expect(() => void (values(io)[name] = another(live)), name).toThrow(TypeError)
      expect(values(io)[name], name).toBe(live)
    }
  })

  it('returns three\'s helper root: its fields and methods, hidden until attached and once detached', () => {
    const {three, io} = both()
    const [threeRoot, ioRoot] = [three.getHelper(), io.getHelper()]
    expect(fields(ioRoot)).toEqual(fields(threeRoot))
    expect(methods(ioRoot)).toEqual(methods(threeRoot))
    expect([ioRoot.isTransformControlsRoot, ioRoot.controls]).toEqual([true, io])
    const object = new Object3D()
    for (const controls of [three, io]) {
      const root = controls.getHelper()
      expect(root.visible).toBe(false)
      expect(controls.attach(object)).toBe(controls)
      expect(root.visible).toBe(true)
      expect(controls.detach()).toBe(controls)
      expect(root.visible).toBe(false)
    }
  })

  it('connects and disconnects three\'s DOM listeners and touch-action', () => {
    const {element, camera} = both()
    const second = document.createElement('div')
    const listen = (create: (camera: PerspectiveCamera, element: HTMLElement) => {connect(element: HTMLElement): void; dispose(): void}) => {
      const added = vi.spyOn(element, 'addEventListener')
      const removed = vi.spyOn(element, 'removeEventListener')
      const controls = create(camera as PerspectiveCamera, element)
      const connected = [added.mock.calls.map(([type]) => type).sort(), element.style.touchAction]
      controls.connect(second)
      const disconnected = [removed.mock.calls.map(([type]) => type).sort(), element.style.touchAction, second.style.touchAction]
      controls.dispose()
      added.mockRestore()
      removed.mockRestore()
      return {connected, disconnected, touchAction: second.style.touchAction}
    }
    const three = listen((camera, element) => new ThreeTransformControls(camera, element))
    const io = listen((camera, element) => new TransformControls(camera, element))
    expect(three.connected).toEqual([['pointerdown', 'pointermove', 'pointerup'], 'none'])
    expect(io.connected).toEqual(three.connected)
    // Drag-time listeners (`contextmenu`, `pointercancel`) are removed too.
    const [removed, ...touchActions] = io.disconnected as [string[], string, string]
    expect(removed).toEqual(expect.arrayContaining(three.disconnected[0] as string[]))
    expect(touchActions).toEqual(three.disconnected.slice(1))
    expect(io.touchAction).toBe(three.touchAction)
  })
})
