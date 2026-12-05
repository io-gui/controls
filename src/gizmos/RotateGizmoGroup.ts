import { Color, Object3D, Plane, Ray, Vector2, Vector3 } from 'three/webgpu'
import { DiscMesh, RingMesh, SectorMesh } from '../primitives/shapeMeshes.js'
import { ScreenCut, ScreenEllipse, ScreenSector, frontHalfCut, projectCircle, ringDistance } from '../primitives/projected.js'
import { projectToPixels, worldPerPixelAt } from '../utils/camera.js'
import {
  GIZMO_OUTLINE,
  GUIDE_SECTOR_OPACITY,
  RING_CUT_MIN_MINOR,
  TRACKBALL_OPACITY,
  TransformGizmoGroup,
  TransformGizmoStyle,
  TransformGizmoView,
  TransformGuideView,
  TransformHandle,
  stateColor,
  toScreen,
} from './transformGizmoShared.js'
import { AXIS_KEYS, AxisKey } from '../operators/transformShared.js'

/** What the sector of a running rotation reads from it. */
export interface RotateGuideSource {
  /** Axis rotated about: an axis of the drag's space, the view axis, or free (`trackball`, no sector). */
  readonly axis: AxisKey | 'view' | 'trackball'
  /** World direction of the axis rotated about (zero for the trackball). */
  readonly worldAxis: Vector3
  /** World position rotated about, at the press. */
  readonly pivot: Vector3
  /** Radians rotated so far, about `worldAxis`. */
  readonly angle: number
  /** Pointer ray at the press. */
  readonly pressRay: Ray
  /** Unit vector from the pivot toward the camera, at the press. */
  readonly eye: Vector3
}

const _color = new Color()
const _front = new Vector3()
const _screen = new Vector3()

/**
 * Ring around one axis: the half facing the camera of its exact projected ellipse (whole when seen face-on or nearly
 * edge-on, then a line), with a knob at its middle.
 */
class AxisRingHandle extends TransformHandle {
  readonly object = new Object3D()
  readonly ring: RingMesh
  readonly knob: DiscMesh
  readonly ellipse = new ScreenEllipse()
  readonly cut = new ScreenCut()
  /** World position of the knob. */
  readonly knobPoint = new Vector3()
  private readonly _knobScreen = new Vector3()
  private readonly _u = new Vector3()
  private readonly _v = new Vector3()
  private readonly _color: Color
  private _knobOnScreen = false

  constructor(group: RotateGizmoGroup, readonly axis: AxisKey) {
    super(group, axis, axis)
    const {ringHalfWidth, knobRadius} = group.style.layout
    this.ring = new RingMesh(1, {halfWidth: ringHalfWidth, ...GIZMO_OUTLINE})
    this.knob = new DiscMesh(1, {radius: knobRadius, ...GIZMO_OUTLINE})
    this._color = group.style.colors[axis]
    this.object.add(this.ring, this.knob)
  }

  project(view: TransformGizmoView) {
    const group = this.group
    const axis = group.axes[this.axis]
    const {ringRadius, knobRadius} = group.style.layout
    const radius = ringRadius * group.pixel
    this.knob.radius = knobRadius
    this._u.copy(group.axes[this.axis === 'x' ? 'y' : 'x'])
    this._v.crossVectors(axis, this._u)
    const projected = projectCircle(view.camera, group.pivot, this._u, this._v, radius, view.width, view.height, this.ellipse)
    if (projected && this.ellipse.radii.y > RING_CUT_MIN_MINOR) frontHalfCut(view.camera, group.pivot, axis, radius, view.width, view.height, this.cut)
    else this.cut.normal.set(0, 0)
    _front.copy(group.eye).addScaledVector(axis, -group.eye.dot(axis))
    if (_front.lengthSq() < 1e-6) _front.copy(this._u)
    this.knobPoint.copy(group.pivot).addScaledVector(_front.normalize(), radius)
    this.shown = projected
    this._knobOnScreen = toScreen(view, this.knobPoint, this._knobScreen)
    this.depth = group.viewDepth(view, this.knobPoint)
  }

  draw() {
    const color = stateColor(this._color, this.state, this.group.style.colors, _color)
    this.ring.setRing(0, this.ellipse, color, 1, this.cut)
    this.knob.setDisc(0, this.knobPoint, color)
  }

  hitTest(x: number, y: number) {
    if (!this.shown || !this._knobOnScreen) return Infinity
    const ring = ringDistance(x, y, this.ellipse, this.ring.halfWidth, this.cut)
    const knob = Math.hypot(x - this._knobScreen.x, y - this._knobScreen.y) - this.knob.radius
    return Math.max(0, Math.min(ring, knob))
  }

  setRenderOrder(order: number) {
    this.ring.renderOrder = order
    this.knob.renderOrder = order
  }

  dispose() {
    this.ring.dispose()
    this.knob.dispose()
  }
}

/**
 * Circle on screen around the projected pivot: the view ring (rotates about the view axis) or the trackball outline,
 * a fallback hit anywhere inside it (rotates freely).
 */
class ScreenRingHandle extends TransformHandle {
  readonly object: RingMesh
  readonly ellipse = new ScreenEllipse()
  private readonly _color: Color
  private readonly _opacity: number

  constructor(group: RotateGizmoGroup, axes: 'view' | 'trackball') {
    super(group, axes, axes)
    this.object = new RingMesh(1, {halfWidth: group.style.layout.ringHalfWidth, ...GIZMO_OUTLINE})
    this.fallback = axes === 'trackball'
    this.layer = this.fallback ? -1 : 1
    this._color = group.style.colors[axes]
    this._opacity = this.fallback ? TRACKBALL_OPACITY : 1
  }

  private get _radius() {
    const layout = this.group.style.layout
    return this.fallback ? layout.trackballRadius : layout.viewRingRadius
  }

  project(view: TransformGizmoView) {
    const pivot = this.group.pivotPixels
    this.ellipse.setCircle(pivot.x, pivot.y, this._radius)
    this.shown = toScreen(view, this.group.pivot, _screen)
    this.depth = 0
  }

  draw() {
    this.object.setRing(0, this.ellipse, stateColor(this._color, this.state, this.group.style.colors, _color), this._opacity)
  }

  hitTest(x: number, y: number) {
    if (!this.shown) return Infinity
    // The trackball's hit area is its inside, not a band around the outline.
    if (this.fallback) return Math.hypot(x - this.ellipse.center.x, y - this.ellipse.center.y) <= this._radius ? 0 : Infinity
    return Math.max(0, ringDistance(x, y, this.ellipse, this.object.halfWidth))
  }

  setRenderOrder(order: number) {
    this.object.renderOrder = order
  }

  dispose() {
    this.object.dispose()
  }
}

const _pixels = new Vector3()
const _arcStart = new Vector2()
const _arcEnd = new Vector2()
const _arcMiddle = new Vector2()
const _startDirection = new Vector3()
const _side = new Vector3()
const _arcPoint = new Vector3()
const _hit = new Vector3()
const _plane = new Plane()

/** CSS pixels of the point `angle` radians around the circle about `center`, from `start` toward `side`. */
function circlePixels(
  {camera, width, height}: TransformGuideView,
  center: Vector3,
  start: Vector3,
  side: Vector3,
  radius: number,
  angle: number,
  out: Vector2,
) {
  _arcPoint.copy(center).addScaledVector(start, radius * Math.cos(angle)).addScaledVector(side, radius * Math.sin(angle))
  projectToPixels(camera, _arcPoint, width, height, _pixels)
  return out.set(_pixels.x, _pixels.y)
}

/**
 * Sector a running rotation about an axis or the view swept on that ring, from where it was pressed, read from it every
 * draw. The trackball draws none.
 */
class SweptSectorMesh extends SectorMesh {
  private readonly _screenEllipse = new ScreenEllipse()
  private readonly _screenSector = new ScreenSector()

  constructor(private readonly _style: TransformGizmoStyle) {
    super(1, {fillOpacity: GUIDE_SECTOR_OPACITY, ...GIZMO_OUTLINE})
    this.visible = false
  }

  /** Draws the sector `source` swept for `view`; null hides it. */
  drawGuide(source: RotateGuideSource | null, view: TransformGuideView) {
    this.visible = false
    if (!source || source.axis === 'trackball' || source.worldAxis.lengthSq() === 0) return
    const {axis, worldAxis, pivot, angle} = source
    const {camera, width, height} = view
    const {layout, colors} = this._style
    const radius = (axis === 'view' ? layout.viewRingRadius : layout.ringRadius) * worldPerPixelAt(camera, pivot, height)
    // The start edge points where the press ray meets the ring's plane; seen edge-on, at the press laid flat on it.
    const ray = source.pressRay
    _plane.setFromNormalAndCoplanarPoint(worldAxis, pivot)
    if (Math.abs(ray.direction.dot(worldAxis)) < 0.1 || !ray.intersectPlane(_plane, _hit)) ray.closestPointToPoint(pivot, _hit)
    _startDirection.subVectors(_hit, pivot)
    _startDirection.addScaledVector(worldAxis, -_startDirection.dot(worldAxis))
    if (_startDirection.lengthSq() < 1e-12) _startDirection.copy(source.eye).cross(worldAxis)
    _startDirection.normalize()
    _side.crossVectors(worldAxis, _startDirection)
    if (!projectCircle(camera, pivot, _startDirection, _side, radius, width, height, this._screenEllipse)) return
    circlePixels(view, pivot, _startDirection, _side, radius, 0, _arcStart)
    circlePixels(view, pivot, _startDirection, _side, radius, angle, _arcEnd)
    circlePixels(view, pivot, _startDirection, _side, radius, angle / 2, _arcMiddle)
    const origin = this._screenEllipse.origin
    const turn = (_arcStart.x - origin.x) * (_arcMiddle.y - origin.y) - (_arcStart.y - origin.y) * (_arcMiddle.x - origin.x)
    this._screenSector.set(origin, _arcStart, _arcEnd, turn < 0 ? -1 : 1, Math.abs(angle) >= 2 * Math.PI)
    this.setSector(0, this._screenEllipse, this._screenSector, axis === 'view' ? colors.view : colors[axis])
    this.visible = true
  }
}

/**
 * Rotate gizmo: X / Y / Z rings (their half facing the camera, exact ellipses computed per view) with knobs, the view
 * ring (`E`) and the trackball outline (`XYZE`), a fallback hit inside it. A rotation running from one of its handles
 * draws the sector it sweeps.
 */
export class RotateGizmoGroup extends TransformGizmoGroup<RotateGuideSource> {
  /** X / Y / Z rings, the view ring, the trackball. */
  readonly handles: readonly TransformHandle[]
  private readonly _guide: SweptSectorMesh
  readonly guides: readonly Object3D[]

  constructor(style: TransformGizmoStyle) {
    super(style)
    this.handles = [
      ...AXIS_KEYS.map(axis => new AxisRingHandle(this, axis)),
      new ScreenRingHandle(this, 'view'),
      new ScreenRingHandle(this, 'trackball'),
    ]
    this._guide = new SweptSectorMesh(style)
    this.guides = [this._guide]
    this.adopt()
  }

  drawGuides(source: RotateGuideSource | null, view: TransformGuideView) {
    this._guide.drawGuide(source, view)
  }

  override dispose() {
    this._guide.dispose()
    super.dispose()
  }
}
