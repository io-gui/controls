import { Color, Vector2, Vector3 } from 'three/webgpu'
import { arrowForeshortening, arrowScreenDistance } from '../primitives/arrow.js'
import { ArrowMesh, BoxMesh, QuadMesh, RingMesh } from '../primitives/shapeMeshes.js'
import { ScreenEllipse, boxDistance, projectBox, projectQuad, quadDistance } from '../primitives/projected.js'
import {
  AREA_HIT_SLOP,
  ARROW_FIT_MARGIN,
  AXIS_END_ON,
  CENTER_OPACITY,
  GIZMO_OUTLINE,
  PLANE_EDGE_ON,
  PLANE_FILL_OPACITY,
  TransformGizmoGroup,
  TransformGizmoView,
  TransformHandle,
  stateColor,
  toScreen,
} from './transformGizmoShared.js'
import { AxisKey, PLANE_NORMALS, PlaneKey } from '../operators/transformShared.js'

const _color = new Color()
const _center = new Vector3()

/**
 * Move arrow along one folded axis of its group (the layout's `translateArrow`, at the pivot's depth): drawn from the
 * pivot and trimmed on screen, so that it keeps the center clear whatever the angle. Hides at once as it points at the
 * viewer, when it cannot be hit either.
 */
export class ArrowHandle extends TransformHandle {
  readonly object: ArrowMesh
  readonly start = new Vector3()
  readonly end = new Vector3()
  readonly screenStart = new Vector3()
  readonly screenEnd = new Vector3()
  private readonly _color: Color
  private _onScreen = false

  constructor(group: TransformGizmoGroup, readonly axis: AxisKey) {
    super(group, axis, axis)
    this._color = group.style.colors[axis]
    this.object = new ArrowMesh(1, {shaftHalfWidth: group.style.layout.shaftHalfWidth, ...GIZMO_OUTLINE})
  }

  project(view: TransformGizmoView) {
    const group = this.group
    const span = group.style.layout.translateArrow
    const shape = this.object.shape
    shape.headLength = span.headLength
    shape.headHalfWidth = span.headHalfWidth
    shape.startGap = span.start
    this.start.copy(group.pivot)
    group.pointOnAxes(this.axis, span.end, null, 0, this.end)
    const minForeshortening = (span.start + span.headLength) / span.end + ARROW_FIT_MARGIN
    this.shown = arrowForeshortening(view.camera, this.start, this.end) >= minForeshortening
    this._onScreen = toScreen(view, this.start, this.screenStart) && toScreen(view, this.end, this.screenEnd)
    this.depth = group.viewDepth(view, this.end)
  }

  draw() {
    this.object.setArrow(0, this.start, this.end, stateColor(this._color, this.state, this.group.style.colors, _color))
  }

  hitTest(x: number, y: number) {
    if (!this.shown || !this._onScreen) return Infinity
    return Math.max(0, arrowScreenDistance(x, y, this.screenStart, this.screenEnd, this.object.shape))
  }

  setRenderOrder(order: number) {
    this.object.renderOrder = order
  }

  dispose() {
    this.object.dispose()
  }
}

/**
 * Square on the plane of two folded axes (the layout's `translatePlane`, the camera-facing quadrant), colored by the
 * plane's normal: translucent inside, solid border. Hidden edge-on, where it cannot be hit either.
 */
export class PlaneHandle extends TransformHandle {
  readonly object = new QuadMesh(1, {fillOpacity: PLANE_FILL_OPACITY, borderWidth: 1, ...GIZMO_OUTLINE})
  readonly corners = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  private readonly _screen = [new Vector2(), new Vector2(), new Vector2(), new Vector2()]
  private readonly _axes: readonly [AxisKey, AxisKey]
  private readonly _color: Color

  constructor(group: TransformGizmoGroup, readonly plane: PlaneKey) {
    super(group, plane, plane)
    this._axes = [plane[0] as AxisKey, plane[1] as AxisKey]
    this._color = group.style.colors[PLANE_NORMALS[plane]]
  }

  project(view: TransformGizmoView) {
    const group = this.group
    const [first, second] = this._axes
    const {from, to} = group.style.layout.translatePlane
    group.pointOnAxes(first, from, second, from, this.corners[0])
    group.pointOnAxes(first, to, second, from, this.corners[1])
    group.pointOnAxes(first, to, second, to, this.corners[2])
    group.pointOnAxes(first, from, second, to, this.corners[3])
    const edgeOn = Math.abs(group.axes[PLANE_NORMALS[this.plane]].dot(group.eye)) < PLANE_EDGE_ON
    const projected = projectQuad(view.camera, this.corners, view.width, view.height, this._screen)
    this.shown = projected && !edgeOn
    _center.copy(this.corners[0]).add(this.corners[2]).multiplyScalar(0.5)
    this.depth = group.viewDepth(view, _center)
  }

  draw() {
    this.object.setQuad(0, this._screen, stateColor(this._color, this.state, this.group.style.colors, _color))
  }

  hitTest(x: number, y: number) {
    if (!this.shown) return Infinity
    const distance = quadDistance(x, y, this._screen)
    return distance <= AREA_HIT_SLOP ? Math.max(0, distance) : Infinity
  }

  setRenderOrder(order: number) {
    this.object.renderOrder = order
  }

  dispose() {
    this.object.dispose()
  }
}

/**
 * Scale cube (the layout's `scaleBox`) at the pivot's depth, turned with its group: `at` CSS pixels along one folded axis,
 * or along both of a plane's (the far corner of the rectangle the axis cubes span with the pivot); a uniform cube sits
 * flush past its axis's. Hides at once with its axis near the view ray (`AXIS_END_ON`) or its plane edge-on
 * (`PLANE_EDGE_ON`), where it cannot be hit either.
 */
export class BoxHandle extends TransformHandle {
  readonly object = new BoxMesh(1, GIZMO_OUTLINE)
  readonly center = new Vector3()
  /** World distance from the center to each face, for the last `layout`. */
  halfSize = 0
  private readonly _screenCorners = Array.from({length: 8}, () => new Vector2())
  private readonly _axes: readonly AxisKey[]
  /** The plane's normal for a plane cube; null on an axis. */
  private readonly _normal: AxisKey | null
  /** Cubes past `at` along its axis: 1 for a uniform cube. */
  private readonly _stack: number
  private readonly _color: Color

  /** Scales along `along`; with `uniform`, all axes at once, past `along`'s cube. */
  constructor(group: TransformGizmoGroup, along: AxisKey | PlaneKey, uniform = false) {
    super(group, uniform ? 'xyz' : along, uniform ? 'uniform' : along)
    const colors = group.style.colors
    this._axes = [...along] as AxisKey[]
    this._normal = along.length === 2 ? PLANE_NORMALS[along as PlaneKey] : null
    this._stack = uniform ? 1 : 0
    this._color = uniform ? colors.uniform : colors[this._normal ?? along as AxisKey]
  }

  project(view: TransformGizmoView) {
    const group = this.group
    const {size, at} = group.style.layout.scaleBox
    const distance = at + this._stack * size
    const [first, second = null] = this._axes
    group.pointOnAxes(first, distance, second, distance, this.center)
    this.halfSize = group.pixel * size / 2
    const facing = this._normal
      ? Math.abs(group.axes[this._normal].dot(group.eye)) >= PLANE_EDGE_ON
      : Math.abs(group.axes[first].dot(group.eye)) <= AXIS_END_ON
    const projected = projectBox(view.camera, this.center, group.orientation, this.halfSize, view.width, view.height, this._screenCorners)
    this.shown = facing && projected
    this.depth = group.viewDepth(view, this.center)
  }

  draw() {
    const color = stateColor(this._color, this.state, this.group.style.colors, _color)
    this.object.setBox(0, this.center, this.group.orientation, this.halfSize, color)
  }

  hitTest(x: number, y: number) {
    if (!this.shown) return Infinity
    return Math.max(0, boxDistance(x, y, this._screenCorners))
  }

  setRenderOrder(order: number) {
    this.object.renderOrder = order
  }

  dispose() {
    this.object.dispose()
  }
}

/**
 * Circle outline (the layout's `centerRadius`) around the projected pivot, moving in the view plane: drawn after the other
 * handles and hit ahead of them anywhere inside it and `AREA_HIT_SLOP` beyond.
 */
export class CenterHandle extends TransformHandle {
  readonly object: RingMesh
  readonly ellipse = new ScreenEllipse()
  override layer = 1
  private readonly _screen = new Vector3()

  constructor(group: TransformGizmoGroup) {
    super(group, 'xyz', 'view')
    this.object = new RingMesh(1, {halfWidth: group.style.layout.ringHalfWidth, ...GIZMO_OUTLINE})
  }

  project(view: TransformGizmoView) {
    const pivot = this.group.pivotPixels
    this.ellipse.setCircle(pivot.x, pivot.y, this.group.style.layout.centerRadius)
    this.shown = toScreen(view, this.group.pivot, this._screen)
    this.depth = 0
  }

  draw() {
    const colors = this.group.style.colors
    this.object.setRing(0, this.ellipse, stateColor(colors.view, this.state, colors, _color), CENTER_OPACITY)
  }

  hitTest(x: number, y: number) {
    if (!this.shown) return Infinity
    const {center} = this.ellipse
    return Math.hypot(x - center.x, y - center.y) <= this.group.style.layout.centerRadius + AREA_HIT_SLOP ? 0 : Infinity
  }

  setRenderOrder(order: number) {
    this.object.renderOrder = order
  }

  dispose() {
    this.object.dispose()
  }
}
