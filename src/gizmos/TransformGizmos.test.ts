import { describe, it, expect } from 'vitest'
import { BufferGeometry, Mesh, Object3D, OrthographicCamera, PerspectiveCamera, Quaternion, Ray, Vector3 } from 'three/webgpu'
import { RotateGizmoGroup } from './RotateGizmoGroup.js'
import { ScaleGizmoGroup } from './ScaleGizmoGroup.js'
import { TranslateGizmoGroup } from './TranslateGizmoGroup.js'
import {
  AXIS_END_ON,
  GIZMO_HIT_RADIUS,
  GIZMO_RENDER_ORDER,
  PLANE_EDGE_ON,
  TransformGizmoFrame,
  TransformHandle,
  TransformHandleSwitches,
  createGizmoStyle,
  gizmoLayout,
} from './transformGizmoShared.js'

const WIDTH = 400
const HEIGHT = 300
const LAYOUT = gizmoLayout()

const ALL_SHOWN: TransformHandleSwitches = {
  showX: true, showY: true, showZ: true, showXY: true, showYZ: true, showXZ: true, showE: true, showXYZE: true,
}

/** Looks down -Z at the origin, 100 pixels per unit. */
function frontCamera() {
  const camera = new OrthographicCamera(-2, 2, 1.5, -1.5, 0.1, 100)
  camera.position.set(0, 0, 10)
  camera.updateMatrixWorld()
  return camera
}

function perspectiveCamera(position: Vector3) {
  const camera = new PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 100)
  camera.position.copy(position)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

function frame(
  camera: OrthographicCamera | PerspectiveCamera,
  hot: TransformHandle | null = null,
  switches: Partial<TransformHandleSwitches> = {},
): TransformGizmoFrame {
  return {camera, width: WIDTH, height: HEIGHT, hot, freezeFolds: false, switches: {...ALL_SHOWN, ...switches}}
}

/** Perspective camera orbiting from +Z (`angle` 0) to +X (`angle` 90 degrees) around the origin, slightly above it. */
function orbitCamera(degrees: number) {
  const angle = degrees * Math.PI / 180
  return perspectiveCamera(new Vector3(6 * Math.sin(angle), 0.3, 6 * Math.cos(angle)))
}

/** Opacity of each shape a handle draws. */
function alphas(handle: TransformHandle) {
  const values: number[] = []
  handle.object.traverse(object => {
    const color = (object as Mesh).geometry?.getAttribute('aColor')
    if (color) values.push(color.getW(0))
  })
  return values
}

describe('RotateGizmoGroup', () => {
  it('draws a ring facing the view whole, and the half facing the camera of one seen edge-on: a line hit from either side', () => {
    const group = new RotateGizmoGroup(createGizmoStyle())
    group.layout(frame(frontCamera()))
    const [xRing, yRing, zRing] = group.handles
    const radius = LAYOUT.ringRadius
    // Face-on: a whole circle around the pivot at (200, 150).
    expect(zRing.hitTest(200 + radius, 150)).toBe(0)
    expect(zRing.hitTest(200 - radius, 150)).toBe(0)
    expect(zRing.hitTest(200, 150 + radius + 5)).toBeCloseTo(5 - LAYOUT.ringHalfWidth, 3)
    // Edge-on: the X ring is a vertical line through the pivot, the Y ring a horizontal one.
    expect(xRing.object.visible).toBe(true)
    expect(xRing.hitTest(200, 150 - 60)).toBe(0)
    expect(yRing.hitTest(200 - 60, 150)).toBe(0)
    for (const side of [-5, 5]) {
      expect(xRing.hitTest(200 + side, 150 - 60), `X ring, ${side}`).toBeCloseTo(5 - LAYOUT.ringHalfWidth, 3)
      expect(yRing.hitTest(200 - 60, 150 + side), `Y ring, ${side}`).toBeCloseTo(5 - LAYOUT.ringHalfWidth, 3)
    }

    // Nearly edge-on, the X ring keeps its half nearest the camera, still hit from either side of its line.
    const camera = perspectiveCamera(new Vector3(0.12, 0, 8))
    group.layout(frame(camera))
    const toPixels = (point: Vector3) => {
      const p = point.clone().project(camera)
      return [(p.x + 1) / 2 * WIDTH, (1 - p.y) / 2 * HEIGHT] as const
    }
    const up = 0.7 * radius * group.pixel
    const out = Math.sqrt(1 - 0.7 * 0.7) * radius * group.pixel
    const near = toPixels(new Vector3(0, up, out))
    const far = toPixels(new Vector3(0, up, -out))
    expect(Math.abs(near[0] - far[0])).toBeLessThan(3)
    expect(xRing.hitTest(...near)).toBe(0)
    expect(xRing.hitTest(...far)).toBeGreaterThan(1)
    const [lineX, lineY] = toPixels(new Vector3(0, up, 0))
    for (const side of [-5, 5]) expect(xRing.hitTest(lineX + side, lineY), `side ${side}`).toBeLessThan(GIZMO_HIT_RADIUS)
    group.dispose()
  })

  it('cuts a tilted ring to its half facing the camera, knob in the middle', () => {
    const group = new RotateGizmoGroup(createGizmoStyle())
    const camera = perspectiveCamera(new Vector3(0, 6, 8))
    group.layout(frame(camera))
    const yRing = group.handles[1] as TransformHandle & {knobPoint: Vector3}
    const near = new Vector3(0, 0, 1).multiplyScalar(LAYOUT.ringRadius * group.pixel)
    expect(yRing.knobPoint.distanceTo(near)).toBeLessThan(1e-9)
    const toPixels = (point: Vector3) => {
      const p = point.clone().project(camera)
      return [(p.x + 1) / 2 * WIDTH, (1 - p.y) / 2 * HEIGHT] as const
    }
    expect(yRing.hitTest(...toPixels(near))).toBe(0)
    expect(yRing.hitTest(...toPixels(near.clone().negate()))).toBeGreaterThan(20)
    group.dispose()
  })

  it('has a view ring outside and a trackball inside, hit only when nothing else is in range', () => {
    const group = new RotateGizmoGroup(createGizmoStyle())
    group.layout(frame(frontCamera()))
    const [, , , viewRing, trackball] = group.handles
    expect(viewRing.hitTest(200 + LAYOUT.viewRingRadius, 150)).toBe(0)
    expect(trackball.fallback).toBe(true)
    expect(trackball.hitTest(230, 170)).toBe(0)
    expect(trackball.hitTest(200 + LAYOUT.trackballRadius + 2, 150)).toBe(Infinity)
    group.dispose()
  })

  it('hits the nearest handle in range, the one drawn on top where they tie, the trackball only with nothing else in range', () => {
    const group = new RotateGizmoGroup(createGizmoStyle())
    group.layout(frame(frontCamera()))
    const [, yRing, zRing, viewRing, trackball] = group.handles
    const drawnAt = (handle: TransformHandle) => {
      let order = -Infinity
      handle.object.traverse(object => order = Math.max(order, object.renderOrder))
      return order
    }
    expect(group.handleAt(200 + LAYOUT.viewRingRadius + 3, 150)).toBe(viewRing)
    // The edge-on Y ring ends on the face-on Z ring.
    const tieX = 200 + LAYOUT.ringRadius
    expect(yRing.hitTest(tieX, 150)).toBe(0)
    expect(zRing.hitTest(tieX, 150)).toBe(0)
    expect(group.handleAt(tieX, 150)).toBe(drawnAt(yRing) > drawnAt(zRing) ? yRing : zRing)
    expect(group.handleAt(230, 170)).toBe(trackball)
    expect(group.handleAt(10, 10)).toBe(null)
    group.dispose()
  })

  it('dims the other handles while one is hot', () => {
    const group = new RotateGizmoGroup(createGizmoStyle())
    group.layout(frame(perspectiveCamera(new Vector3(3, 4, 6)), group.handles[0]))
    expect(group.handles.map(handle => handle.state)).toEqual(['hot', 'dimmed', 'dimmed', 'dimmed', 'dimmed'])
    group.dispose()
  })
})

describe('TranslateGizmoGroup', () => {
  it('draws each plane as a square along both axes', () => {
    const group = new TranslateGizmoGroup(createGizmoStyle())
    group.layout(frame(frontCamera()))
    const {translatePlane: {from, to}} = LAYOUT
    const xy = group.handles[4] as TransformHandle & {corners: Vector3[]}
    const cornerPixels = xy.corners.map(corner => corner.toArray().map(value => Math.round(Math.abs(value / group.pixel))))
    expect(cornerPixels).toEqual([[from, from, 0], [to, from, 0], [to, to, 0], [from, to, 0]])
    group.dispose()
  })

  it('lights the axes of a hot plane, and every axis with the center', () => {
    const group = new TranslateGizmoGroup(createGizmoStyle())
    const camera = perspectiveCamera(new Vector3(3, 4, 6))
    group.layout(frame(camera, group.handles[4]))
    expect(group.handles.map(handle => handle.state)).toEqual(['hot', 'hot', 'dimmed', 'dimmed', 'hot', 'dimmed', 'dimmed'])
    group.layout(frame(camera, group.handles[3]))
    expect(group.handles.map(handle => handle.state)).toEqual(['hot', 'hot', 'hot', 'hot', 'dimmed', 'dimmed', 'dimmed'])
    group.dispose()
  })
})

/** What the tests read of an arrow handle and its mesh. */
type ArrowLike = TransformHandle & {
  screenStart: Vector3
  screenEnd: Vector3
  object: {visible: boolean; shape: {headLength: number; startGap: number}}
}

describe('Handles', () => {
  it('carry three\'s names', () => {
    const style = createGizmoStyle()
    const names = (group: {handles: readonly TransformHandle[]; dispose(): void}) => {
      const result = group.handles.map(handle => handle.name)
      group.dispose()
      return result
    }
    expect(names(new TranslateGizmoGroup(style))).toEqual(['X', 'Y', 'Z', 'XYZ', 'XY', 'YZ', 'XZ'])
    expect(names(new RotateGizmoGroup(style))).toEqual(['X', 'Y', 'Z', 'E', 'XYZE'])
    expect(names(new ScaleGizmoGroup(style))).toEqual(['X', 'Y', 'Z', 'XY', 'YZ', 'XZ', 'XYZ', 'XYZ', 'XYZ'])
  })

  it('follow three\'s show switches, and cannot be hit when switched off', () => {
    const style = createGizmoStyle()
    const translate = new TranslateGizmoGroup(style)
    const rotate = new RotateGizmoGroup(style)
    const camera = perspectiveCamera(new Vector3(3, 4, 6))
    const shown = (group: TranslateGizmoGroup | RotateGizmoGroup, switches: Partial<TransformHandleSwitches>) => {
      group.layout(frame(camera, null, switches))
      return group.handles.filter(handle => handle.object.visible).map(handle => handle.name)
    }
    expect(shown(translate, {})).toEqual(['X', 'Y', 'Z', 'XYZ', 'XY', 'YZ', 'XZ'])
    expect(shown(translate, {showX: false})).toEqual(['Y', 'Z', 'YZ'])
    expect(shown(translate, {showXY: false})).toEqual(['X', 'Y', 'Z', 'YZ', 'XZ'])
    // three's name rules: `XYZ` holds `XY` and `YZ`, not `XZ`.
    expect(shown(translate, {showXZ: false})).toEqual(['X', 'Y', 'Z', 'XYZ', 'XY', 'YZ'])
    expect(shown(rotate, {showE: false})).toEqual(['X', 'Y', 'Z', 'XYZE'])
    expect(shown(rotate, {showXYZE: false})).toEqual(['X', 'Y', 'Z', 'E'])
    expect(shown(rotate, {showZ: false})).toEqual(['X', 'Y'])
    rotate.layout(frame(frontCamera(), null, {showXYZE: false}))
    expect(rotate.handles[4].hitTest(200, 150)).toBe(Infinity)
    translate.dispose()
    rotate.dispose()
  })

  it('scale with the style\'s layout, stroke widths aside', () => {
    const style = createGizmoStyle()
    const rotate = new RotateGizmoGroup(style)
    const translate = new TranslateGizmoGroup(style)
    style.layout = gizmoLayout(2)
    rotate.layout(frame(frontCamera()))
    translate.layout(frame(frontCamera()))
    const zRing = rotate.handles[2]
    expect(zRing.hitTest(200 + 2 * LAYOUT.ringRadius, 150)).toBe(0)
    expect(zRing.hitTest(200, 150 + 2 * LAYOUT.ringRadius + 5)).toBeCloseTo(5 - LAYOUT.ringHalfWidth, 3)
    const xArrow = translate.handles[0] as ArrowLike
    expect(xArrow.screenEnd.x - 200).toBeCloseTo(2 * LAYOUT.translateArrow.end, 6)
    expect(xArrow.object.shape.headLength).toBe(2 * LAYOUT.translateArrow.headLength)
    expect(xArrow.hitTest(200 + 2 * LAYOUT.translateArrow.end - 1, 150)).toBe(0)
    rotate.dispose()
    translate.dispose()
  })

  it('draw the style\'s colors, set in place', () => {
    const style = createGizmoStyle()
    const group = new TranslateGizmoGroup(style)
    style.colors.x.setRGB(0, 0, 1)
    group.layout(frame(frontCamera()))
    const color = (group.handles[0].object as Mesh).geometry.getAttribute('aColor')
    expect([color.getX(0), color.getY(0), color.getZ(0)]).toEqual([0, 0, 1])
    group.dispose()
  })

  it('show at full opacity until too short on screen or edge-on, then hide at once and cannot be hit', () => {
    const style = createGizmoStyle()
    const translate = new TranslateGizmoGroup(style)
    const scale = new ScaleGizmoGroup(style)
    scale.space = 'local'
    const handles: Record<string, TransformHandle> = {
      'move X arrow': translate.handles[0],
      'move XY square': translate.handles[4],
      'move YZ square': translate.handles[5],
      'scale X box': scale.handles[0],
      'scale XY box': scale.handles[3],
      'scale X uniform box': scale.handles[6],
    }
    const counts = Object.fromEntries(Object.keys(handles).map(label => [label, {shown: 0, hidden: 0}]))
    for (let degrees = 0; degrees <= 90; degrees += 0.5) {
      const orbit = frame(orbitCamera(degrees))
      for (const group of [translate, scale]) group.layout(orbit)
      for (const [label, handle] of Object.entries(handles)) {
        if (handle.object.visible) {
          counts[label].shown++
          expect(alphas(handle).every(alpha => alpha === 1), `${label} at ${degrees}`).toBe(true)
          continue
        }
        counts[label].hidden++
        for (let x = 0; x <= WIDTH; x += 20) {
          for (let y = 0; y <= HEIGHT; y += 20) expect(handle.hitTest(x, y), `${label} at ${degrees}`).toBe(Infinity)
        }
      }
    }
    for (const [label, {shown, hidden}] of Object.entries(counts)) {
      expect(shown, label).toBeGreaterThan(10)
      expect(hidden, label).toBeGreaterThan(0)
    }
    translate.dispose()
    scale.dispose()
  })

  it('hides move arrows pointing at the viewer, and never hits one the shader cuts', () => {
    const group = new TranslateGizmoGroup(createGizmoStyle())
    const xArrow = group.handles[0] as ArrowLike
    let hidden = 0
    for (let degrees = 0; degrees <= 90; degrees += 0.5) {
      group.layout(frame(orbitCamera(degrees)))
      if (!xArrow.object.visible) {
        hidden++
        continue
      }
      const trimmed = xArrow.screenEnd.distanceTo(xArrow.screenStart) - xArrow.object.shape.startGap
      if (trimmed > xArrow.object.shape.headLength) continue
      const mid = xArrow.screenStart.clone().lerp(xArrow.screenEnd, 0.5)
      expect(xArrow.hitTest(mid.x, mid.y), `at ${degrees}`).toBe(Infinity)
    }
    expect(hidden).toBeGreaterThan(0)
    group.dispose()
  })
})

/** What the tests read of a scale box handle. */
type BoxLike = TransformHandle & {
  center: Vector3
  halfSize: number
  object: {visible: boolean; name: string; geometry: BufferGeometry}
}

describe('ScaleGizmoGroup', () => {
  it('draws every handle as a cube turned with the object, no lines: on the axes, at the corners they span, and stacked flush past them for uniform scale', () => {
    const {scaleBox: {size, at}} = LAYOUT
    const group = new ScaleGizmoGroup(createGizmoStyle())
    group.space = 'local'
    group.orientation.setFromAxisAngle(new Vector3(0, 1, 0), 0.4)
    group.layout(frame(perspectiveCamera(new Vector3(5, 4, 6))))
    const offset = (x: number, y: number, z: number) => group.pivot.clone()
      .addScaledVector(group.axes.x, x * group.folds.x * group.pixel)
      .addScaledVector(group.axes.y, y * group.folds.y * group.pixel)
      .addScaledVector(group.axes.z, z * group.folds.z * group.pixel)
    const centers = [
      offset(at, 0, 0), offset(0, at, 0), offset(0, 0, at),
      offset(at, at, 0), offset(0, at, at), offset(at, 0, at),
      offset(at + size, 0, 0), offset(0, at + size, 0), offset(0, 0, at + size),
    ]
    for (const [i, box] of (group.handles as BoxLike[]).entries()) {
      expect(box.object.name).toBe('BoxMesh')
      expect(box.center.distanceTo(centers[i]), `handle ${i}`).toBeLessThan(1e-9)
      expect(box.halfSize).toBeCloseTo(size / 2 * group.pixel, 12)
      const data = box.object.geometry.getAttribute('aCenter')
      expect([data.getX(0), data.getY(0), data.getZ(0), data.getW(0)]).toEqual([...box.center.toArray(), box.halfSize].map(Math.fround))
      const axisX = box.object.geometry.getAttribute('aAxisX')
      expect(new Vector3(axisX.getX(0), axisX.getY(0), axisX.getZ(0)).dot(group.axes.x)).toBeCloseTo(1, 6)
    }
    group.dispose()
  })

  it('shows only the uniform boxes in world space, all boxes in local space', () => {
    const group = new ScaleGizmoGroup(createGizmoStyle())
    const camera = perspectiveCamera(new Vector3(5, 4, 6))
    group.orientation.copy(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4))
    group.layout(frame(camera))
    const shown = () => group.handles.map(handle => handle.object.visible)
    expect(shown()).toEqual([false, false, false, false, false, false, true, true, true])
    group.space = 'local'
    group.layout(frame(camera))
    expect(shown()).toEqual([true, true, true, true, true, true, true, true, true])
    group.dispose()
  })

  it('hides an axis box and the uniform box past it with the axis near the view ray, a plane box edge-on', () => {
    const group = new ScaleGizmoGroup(createGizmoStyle())
    group.space = 'local'
    const [xBox, , , xyBox, , , xUniform] = group.handles as BoxLike[]
    const counts = {endOn: 0, edgeOn: 0}
    for (let degrees = 0; degrees <= 90; degrees += 0.5) {
      group.layout(frame(orbitCamera(degrees)))
      const endOn = Math.abs(group.axes.x.dot(group.eye)) > AXIS_END_ON
      const edgeOn = Math.abs(group.axes.z.dot(group.eye)) < PLANE_EDGE_ON
      if (endOn) counts.endOn++
      if (edgeOn) counts.edgeOn++
      expect(xBox.object.visible, `${degrees}`).toBe(!endOn)
      expect(xUniform.object.visible, `${degrees}`).toBe(!endOn)
      expect(xyBox.object.visible, `${degrees}`).toBe(!edgeOn)
    }
    expect(counts.endOn).toBeGreaterThan(10)
    expect(counts.edgeOn).toBeGreaterThan(10)
    group.dispose()
  })

  it('hits a box inside its image on screen and measures from its edges outside it', () => {
    const {scaleBox: {size, at}} = LAYOUT
    const group = new ScaleGizmoGroup(createGizmoStyle())
    group.space = 'local'
    group.layout(frame(frontCamera()))
    const [xBox, , zBox, , , , xUniform] = group.handles
    // Facing the camera: a square `size` across, `at` pixels right of the pivot at (200, 150).
    expect(xBox.hitTest(200 + at, 150)).toBe(0)
    expect(xBox.hitTest(200 + at + size / 2 - 1, 150 + size / 2 - 1)).toBe(0)
    expect(xBox.hitTest(200 + at, 150 + size / 2 + 4)).toBeCloseTo(4, 6)
    expect(xUniform.hitTest(200 + at + size, 150)).toBe(0)
    // The Z axis points at the viewer.
    expect(zBox.hitTest(200, 150)).toBe(Infinity)
    group.dispose()
  })

  it('lights all uniform boxes and axes when a uniform box is hot, a plane and its axes when a plane is', () => {
    const group = new ScaleGizmoGroup(createGizmoStyle())
    group.space = 'local'
    const camera = perspectiveCamera(new Vector3(3, 4, 6))
    group.layout(frame(camera, group.handles[6]))
    expect(group.handles.map(handle => handle.state)).toEqual(['hot', 'hot', 'hot', 'dimmed', 'dimmed', 'dimmed', 'hot', 'hot', 'hot'])
    group.layout(frame(camera, group.handles[3]))
    expect(group.handles.map(handle => handle.state)).toEqual(['hot', 'hot', 'dimmed', 'hot', 'dimmed', 'dimmed', 'dimmed', 'dimmed', 'dimmed'])
    group.dispose()
  })
})

describe('Guides', () => {
  const axes = {x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1)}
  const pivot = new Vector3()
  const lines = (guide: Object3D) => guide.visible ? (guide as Mesh).count : 0

  it('draw lines along the constraint of a running move or scale, and the diagonal a Shift plane move keeps to, under the handles', () => {
    const style = createGizmoStyle()
    const translate = new TranslateGizmoGroup(style)
    const scale = new ScaleGizmoGroup(style)
    const view = frame(frontCamera())
    const [moveGuide] = translate.guides
    const [scaleGuide] = scale.guides
    translate.layout(view)
    expect(moveGuide.renderOrder).toBe(GIZMO_RENDER_ORDER - 1)
    expect(Math.min(...translate.handles.map(handle => handle.object.renderOrder))).toBe(GIZMO_RENDER_ORDER)
    translate.drawGuides({axis: 'x', pivot, axes, diagonal: 0}, view)
    expect(lines(moveGuide)).toBe(1)
    translate.drawGuides({axis: 'xy', pivot, axes, diagonal: -1}, view)
    expect(lines(moveGuide)).toBe(3)
    translate.drawGuides({axis: 'view', pivot, axes, diagonal: 0}, view)
    expect(lines(moveGuide)).toBe(0)
    scale.drawGuides({axis: 'yz', pivot, axes}, view)
    expect(lines(scaleGuide)).toBe(2)
    scale.drawGuides({axis: 'uniform', pivot, axes}, view)
    expect(lines(scaleGuide)).toBe(0)
    scale.drawGuides(null, view)
    expect(scaleGuide.visible).toBe(false)
    translate.dispose()
    scale.dispose()
  })

  it('draw the sector a rotation about an axis or the view swept, none for the trackball', () => {
    const group = new RotateGizmoGroup(createGizmoStyle())
    const camera = frontCamera()
    const view = frame(camera)
    const [sector] = group.guides
    const pressRay = new Ray(new Vector3(1, 0, 10), new Vector3(0, 0, -1))
    const source = {axis: 'z' as const, worldAxis: axes.z, pivot, angle: 1, pressRay, eye: axes.z}
    group.drawGuides(source, view)
    expect(sector.visible).toBe(true)
    group.drawGuides({...source, axis: 'view'}, view)
    expect(sector.visible).toBe(true)
    group.drawGuides({...source, axis: 'trackball', worldAxis: new Vector3()}, view)
    expect(sector.visible).toBe(false)
    group.dispose()
  })
})
