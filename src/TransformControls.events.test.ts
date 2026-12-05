import { afterEach, describe, it, expect } from 'vitest'
import type { Camera } from 'three/webgpu'
import { TransformControls as ThreeTransformControls } from 'three/addons/controls/TransformControls.js'
import { TransformControls, type TransformControlsMode } from './TransformControls.js'
import { accessors, at, clearStages, handleAt, obliqueCamera, pointer, stage, type Point } from './test/controls.js'

afterEach(clearStages)

interface LoggedEvent {
  type: string
  value?: unknown
  mode?: string
}

/** Off every handle. */
const OFF: Point = [2, 2]
/** The handle each mode's drags grab: in local space, as scale's axis handles show only there. */
const GRABBED: readonly [TransformControlsMode, string, 'world' | 'local'][] = [
  ['translate', 'X', 'world'],
  ['rotate', 'X', 'world'],
  ['scale', 'Y', 'local'],
]

/**
 * Controls made by `create` on an oblique view, typed as ours (`@types/three` types pointers as `PointerEvent`), and
 * `render`, which updates the scene as rendering does: three's lays its pickers out there.
 */
function setup(create: (camera: Camera, element: HTMLElement) => object) {
  const staged = stage(create as (camera: Camera, element: HTMLElement) => TransformControls, {camera: obliqueCamera()})
  return {...staged, render: () => staged.scene.updateMatrixWorld()}
}

function entry(event: LoggedEvent) {
  if (event.type === 'mouseDown' || event.type === 'mouseUp') return `${event.type}:${event.mode}`
  if (!('value' in event)) return event.type
  const value = event.value
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') return `${event.type}:${String(value)}`
  return event.type
}

/** Logs every event of `controls` (values but numbers and objects; mouse events' mode) into the last marked segment. */
function record(controls: object) {
  const log: Record<string, string[]> = {}
  let segment: string[] = []
  const dispatcher = controls as {addEventListener(type: string, listener: (event: LoggedEvent) => void): void}
  for (const type of ['change', 'objectChange', 'mouseDown', 'mouseUp', ...accessors(controls).map(name => `${name}-changed`)]) {
    dispatcher.addEventListener(type, event => segment.push(entry(event)))
  }
  return {log, mark: (name: string) => void (segment = log[name] = [])}
}

/** Runs one scripted session, both implementations' handles found first: its events, by segment. */
function session(create: (camera: Camera, element: HTMLElement) => object) {
  const {controls, element, object, render} = setup(create)
  const handles = {} as Record<TransformControlsMode, Point>
  for (const [mode, axis, space] of GRABBED) {
    controls.setMode(mode)
    controls.setSpace(space)
    render()
    handles[mode] = handleAt(controls, axis)
  }
  controls.setMode('translate')
  controls.setSpace('world')
  controls.pointerHover(at(...OFF))
  render()

  const {log, mark: markSegment} = record(controls)
  /** Starts a segment, the object back where the handles were found (silently, as an app moving it would). */
  const mark = (name: string) => {
    object.position.set(0, 0, 0)
    object.quaternion.identity()
    object.scale.set(1, 1, 1)
    render()
    markSegment(name)
  }
  const hover = ([x, y]: Point) => {
    controls.pointerHover(at(x, y))
    render()
  }
  const press = ([x, y]: Point) => {
    controls.pointerDown(at(x, y))
    render()
  }
  const move = ([x, y]: Point, [dx, dy]: Point) => {
    controls.pointerMove(at(x + dx, y + dy, -1))
    render()
  }
  const release = ([x, y]: Point) => {
    controls.pointerUp(at(x, y))
    render()
  }
  const drag = (handle: Point) => {
    hover(handle)
    press(handle)
    move(handle, [20, 10])
    move(handle, [35, 25])
    release(handle)
  }

  mark('hover')
  hover(handles.translate)
  hover(OFF)
  controls.axis = 'X'
  controls.axis = null

  for (const [mode, , space] of GRABBED) {
    mark(mode)
    controls.setMode(mode)
    controls.setSpace(space)
    render()
    drag(handles[mode])
  }
  controls.setMode('translate')
  controls.setSpace('world')
  render()

  mark('reset')
  hover(handles.translate)
  press(handles.translate)
  move(handles.translate, [20, 10])
  controls.reset()
  move(handles.translate, [35, 25])
  release(handles.translate)

  mark('detach')
  hover(handles.translate)
  press(handles.translate)
  move(handles.translate, [20, 10])
  controls.detach()
  move(handles.translate, [35, 25])
  release(handles.translate)
  controls.attach(object)
  render()

  mark('disabled')
  controls.enabled = false
  const [x, y] = handles.translate
  pointer(element, 'pointermove', x, y)
  pointer(element, 'pointerdown', x, y)
  pointer(element, 'pointermove', x + 20, y + 10)
  pointer(element, 'pointerup', x + 20, y + 10)
  hover(handles.translate)
  press(handles.translate)
  controls.reset()
  move(handles.translate, [20, 10])
  release(handles.translate)
  controls.enabled = true

  mark('dom')
  for (const [type, dx, dy] of [['pointermove', 0, 0], ['pointerdown', 0, 0], ['pointermove', 20, 10], ['pointerup', 20, 10]] as const) {
    pointer(element, type, x + dx, y + dy)
    render()
  }
  return log
}

describe('TransformControls events, against three\'s', () => {
  it('dispatches three\'s events through a session of hovers, drags in each mode, resets, detaches and disabled input', () => {
    const three = session((camera, element) => new ThreeTransformControls(camera, element))
    const io = session((camera, element) => new TransformControls(camera, element))
    for (const segment of Object.keys(three)) expect(io[segment], segment).toEqual(three[segment])

    const release = (mode: TransformControlsMode) => [`mouseUp:${mode}`, 'dragging-changed:false', 'change', 'axis-changed:null', 'change']
    const translate = (moves: number) => [
      'axis-changed:X', 'change',
      'dragging-changed:true', 'change', 'mouseDown:translate',
      ...Array.from({length: moves}, () => ['change', 'objectChange']).flat(),
      ...release('translate'),
    ]
    expect(three.translate).toEqual(translate(2))
    expect(three.rotate).toEqual([
      'mode-changed:rotate', 'change',
      'axis-changed:X', 'change',
      'dragging-changed:true', 'change', 'mouseDown:rotate',
      'rotationAngle-changed', 'change', 'change', 'objectChange',
      'rotationAngle-changed', 'change', 'change', 'objectChange',
      ...release('rotate'),
    ])
    expect(three.detach).toEqual([
      'axis-changed:X', 'change',
      'dragging-changed:true', 'change', 'mouseDown:translate',
      'change', 'objectChange',
      'object-changed:undefined', 'change', 'axis-changed:null', 'change',
      'dragging-changed:false', 'change',
      'object-changed', 'change',
    ])
    expect(three.disabled.slice(0, 2)).toEqual(['enabled-changed:false', 'change'])
    expect(three.dom).toEqual(translate(1))
  })
})
