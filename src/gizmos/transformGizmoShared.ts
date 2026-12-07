import { Color, Object3D, Quaternion, Vector2, Vector3 } from 'three/webgpu'
import { projectToPixels, worldPerPixelAt } from '../utils/camera.js'
import { AXIS_COLORS } from '../primitives/arrow.js'
import { eyeDirection, projectLine } from '../primitives/projected.js'
import { LineMesh, ShapeMesh } from '../primitives/shapeMeshes.js'
import { AXIS_KEYS, AxisKey, TransformRegion, TransformSpace } from '../operators/transformShared.js'

/**
 * CSS-pixel layout of the move, rotate and scale gizmos at `size` (1: tuned by eye in io): distances from the pivot.
 * Stroke widths do not scale.
 */
export function gizmoLayout(size = 1) {
  return {
    shaftHalfWidth: 0.5,
    translateArrow: {start: 14 * size, end: 84 * size, headLength: 20 * size, headHalfWidth: 6 * size},
    translatePlane: {from: 16 * size, to: 36 * size},
    centerRadius: 7 * size,
    ringRadius: 84 * size,
    ringHalfWidth: 0.5,
    knobRadius: 5 * size,
    viewRingRadius: 132 * size,
    /** Also the trackball's CSS pixels of drag per radian. */
    trackballRadius: 84 * size,
    /** Scale cubes: edge length, and center along their axis (planes: along both of theirs). */
    scaleBox: {size: 12 * size, at: 90 * size},
  }
}

export type TransformGizmoLayout = ReturnType<typeof gizmoLayout>

/** Colors of one TransformControls' gizmos: `x` / `y` / `z` / `highlight` are set in place (`setColors`). */
export interface TransformGizmoColors {
  readonly x: Color
  readonly y: Color
  readonly z: Color
  /** View ring and the move gizmo's center. */
  readonly view: Color
  readonly uniform: Color
  readonly trackball: Color
  readonly highlight: Color
  readonly dimmed: Color
}

/** What the move, rotate and scale gizmos of one TransformControls share: the layout at its `size`, and its colors. */
export interface TransformGizmoStyle {
  layout: TransformGizmoLayout
  readonly colors: TransformGizmoColors
}

export function createGizmoStyle(): TransformGizmoStyle {
  return {
    layout: gizmoLayout(),
    colors: {
      x: new Color(AXIS_COLORS.x),
      y: new Color(AXIS_COLORS.y),
      z: new Color(AXIS_COLORS.z),
      view: new Color(0xffffff),
      uniform: new Color(0xd0d0d0),
      trackball: new Color(0xffffff),
      highlight: new Color(0xffee55),
      dimmed: new Color(0x808080),
    },
  }
}

/** Render order of the first handle; guides draw just before it. Above any scene object, as three's gizmo (`Infinity`). */
export const GIZMO_RENDER_ORDER = 2 ** 30

export const CENTER_OPACITY = 0.85
export const TRACKBALL_OPACITY = 0.5
/** Opacity of the inside of plane handles (their border is solid). */
export const PLANE_FILL_OPACITY = 0.3
/** How far dimmed handles turn to the dimmed color (their opacity stays). */
export const DIM_AMOUNT = 0.75
/** CSS pixels around planes and the center that still hit them, ahead of arrows. */
export const AREA_HIT_SLOP = 3
/** Pointer distance in CSS pixels within which a handle can be hovered and pressed. */
export const GIZMO_HIT_RADIUS = 8
/** `|axis . eye|` beyond which an axis's handles fold to its other side, and back (about 5 degrees each way). */
export const FOLD_THRESHOLD = 0.087
/**
 * `|normal . eye|` below which plane handles hide, too close to edge-on to read or grab. Handles show whole or not at all
 * (never dimmed by a fade, which would show less than can be grabbed).
 */
export const PLANE_EDGE_ON = 0.25
/** `|axis . eye|` above which an axis's scale boxes hide, drawn near the pivot (the axis about 14 degrees from the view ray). */
export const AXIS_END_ON = 0.97

/**
 * Foreshortening (sine of the angle between arrow and view ray) below which a move arrow hides, as an offset from where
 * its trimmed length no longer fits its head. Shows whole, as it can be grabbed, or not at all. Below `0` the shader's
 * own fit cut hides the arrow first (it is not hit there either).
 */
export const ARROW_FIT_MARGIN = -0.15

/**
 * Constraint lines while a move or scale runs: half width (the handles' lines'), and CSS pixels from the start pivot where
 * they fade out.
 */
export const GUIDE_LINE = {halfWidth: 0.5, fadeFrom: 160, fadeTo: 640} as const
/** Opacity of the inside of the sector a running rotation sweeps (dithered; its edges are solid). */
export const GUIDE_SECTOR_OPACITY = 0.2

/** Outline every gizmo shape has: 1 CSS pixel, black. */
export const GIZMO_OUTLINE = {outlineWidth: 1} as const

/**
 * - `normal`: its own color.
 * - `hot`: hovered or dragged, or an axis the hot handle moves along (a plane lights its two axes, the center all three).
 * - `dimmed`: another handle is hot; gray, opacity unchanged.
 */
export type HandleState = 'normal' | 'hot' | 'dimmed'

/** `base` as `state` shows it with `colors`, into `out`. */
export function stateColor(base: Color, state: HandleState, colors: TransformGizmoColors, out: Color): Color {
  if (state === 'hot') return out.copy(colors.highlight)
  if (state === 'dimmed') return out.copy(base).lerp(colors.dimmed, DIM_AMOUNT)
  return out.copy(base)
}

/** Pixel position of `point` in `view`; false when it is not in front of the camera. */
export function toScreen(view: TransformRegion, point: Vector3, out: Vector3): boolean {
  projectToPixels(view.camera, point, view.width, view.height, out)
  return out.z >= -1 && out.z <= 1
}

/** three's handle names: the controls' `axis` while one is hovered or dragged. */
export type TransformHandleName = 'X' | 'Y' | 'Z' | 'E' | 'XY' | 'YZ' | 'XZ' | 'XYZ' | 'XYZE'

/** TransformControls' `show*` switches. */
export interface TransformHandleSwitches {
  readonly showX: boolean
  readonly showY: boolean
  readonly showZ: boolean
  readonly showXY: boolean
  readonly showYZ: boolean
  readonly showXZ: boolean
  readonly showE: boolean
  readonly showXYZE: boolean
}

/** Whether `switches` show the handle named `name`: three's rules (`TransformControlsGizmo.updateMatrixWorld`), verbatim. */
export function switchedOn(name: TransformHandleName, switches: TransformHandleSwitches): boolean {
  return (!name.includes('X') || switches.showX)
    && (!name.includes('Y') || switches.showY)
    && (!name.includes('Z') || switches.showZ)
    && (!name.includes('E') || (switches.showX && switches.showY && switches.showZ))
    && (!name.includes('XY') || switches.showXY)
    && (!name.includes('YZ') || switches.showYZ)
    && (!name.includes('XZ') || switches.showXZ)
    && (name !== 'E' || switches.showE)
    && (name !== 'XYZE' || switches.showXYZE)
}

/** The view gizmos are projected for: what hit tests need. */
export interface TransformGizmoView extends TransformRegion {
  /** Keeps folds as they are (a drag runs). */
  readonly freezeFolds: boolean
  readonly switches: TransformHandleSwitches
}

/** Everything gizmos are drawn for: the view, and the hovered or dragged handle (null for none). */
export interface TransformGizmoFrame extends TransformGizmoView {
  readonly hot: TransformHandle | null
}

/** What the constraint lines of a running move or scale read from it. */
export interface AxisGuideSource {
  /** The constraint: lines along each axis it names (`x`, `xy`); none for longer names. */
  readonly axis: string
  /** World position transformed about, at the press. */
  readonly pivot: Vector3
  /** World directions of the X / Y / Z axes of the drag's space. */
  readonly axes: Readonly<Record<AxisKey, Vector3>>
}

/** three's name of the handle acting on `axes`. */
function handleName(axes: string): TransformHandleName {
  if (axes === 'view') return 'E'
  if (axes === 'trackball') return 'XYZE'
  return axes.toUpperCase() as TransformHandleName
}

/**
 * One handle of a transform gizmo: projected for a view by its group (`project`, which hit tests read), then drawn with a
 * state (`draw`). `axes` says what it acts on (`x`, `xy`, `xyz`, `view`, `trackball`), which decides its three name and
 * what lights up with it; `operatorAxis` is the constraint a drag from it follows.
 */
export abstract class TransformHandle {
  abstract readonly object: Object3D
  readonly name: TransformHandleName
  /** Hit only when no other handle is in range (the trackball inside the rotate gizmo). */
  fallback = false
  state: HandleState = 'normal'
  /** Shows, and can be hit, as last projected. */
  shown = false
  /** Shapes are drawn far to near by this view depth, after lower `layer`s. */
  depth = 0
  layer = 0

  constructor(protected readonly group: TransformGizmoGroup, readonly axes: string, readonly operatorAxis: string) {
    this.name = handleName(axes)
  }

  /** Places it for the group's pivot, axes, folds and layout in `view`: what it hits, `shown`, `depth`. */
  abstract project(view: TransformGizmoView): void
  /** Writes its shapes from the last projection and `state`. */
  abstract draw(): void
  /** Distance in CSS pixels from (x, y) to it, as last projected; `Infinity` when it cannot be hit. */
  abstract hitTest(x: number, y: number): number
  /** Sets the render order of each of its shapes. */
  abstract setRenderOrder(order: number): void
  abstract dispose(): void

  /** Whether hot handle `hot` of the same group lights this one. */
  litBy(hot: TransformHandle) {
    return hot === this || hot.axes === this.axes || (this.axes.length === 1 && hot.axes.length > 1 && hot.axes.includes(this.axes))
  }
}

const _point = new Vector3()

function byDrawOrder(a: TransformHandle, b: TransformHandle) {
  return a.layer - b.layer || a.depth - b.depth
}

/**
 * Base of the move, rotate and scale gizmos: the pivot and axes of the object, folds with hysteresis, handle states and a
 * far-to-near draw order. `layout` projects and draws them for a view. While a drag from one of its handles runs, the
 * group draws its guides (Blender's) under the handles, read from `Source`.
 */
export abstract class TransformGizmoGroup<Source = unknown> {
  /** Holds the handles' objects and the guides. */
  readonly object = new Object3D()
  abstract readonly handles: readonly TransformHandle[]
  /** Guides of a running drag from one of its handles. */
  abstract readonly guides: readonly Object3D[]
  /** World position the handles sit at. */
  readonly pivot = new Vector3()
  /** Rotation of the handles' axes (identity: world). */
  readonly orientation = new Quaternion()
  /** Space of the handles' axes. */
  space: TransformSpace = 'world'
  /** World length of one CSS pixel at the pivot, for the last `layout`. */
  pixel = 0
  /** Unit vector from the pivot toward the camera, for the last `layout`. */
  readonly eye = new Vector3()
  /** World directions of the X / Y / Z handles. */
  readonly axes: Readonly<Record<AxisKey, Vector3>> = {x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1)}
  /** Side each axis's handles are on (`1` along it, `-1` folded to face the camera). */
  readonly folds: Record<AxisKey, 1 | -1> = {x: 1, y: 1, z: 1}
  /** Pivot in CSS pixels, for the last `layout`. */
  readonly pivotPixels = new Vector2()

  /** The handles, sorted in place by `_draw`: far to near. */
  private _drawOrder: TransformHandle[] | null = null
  /** The handles' and the guides' shapes. */
  private readonly _shapes: ShapeMesh[] = []

  constructor(readonly style: TransformGizmoStyle) {}

  /** Whether `handle` shows at all in the current `space` (scale hides its axis handles in world space). */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected isShown(handle: TransformHandle) {
    return true
  }

  /** Adds the handles' objects and the guides to `object`; subclasses call it once they made them. */
  protected adopt() {
    for (const handle of this.handles) this.object.add(handle.object)
    for (const guide of this.guides) {
      guide.renderOrder = GIZMO_RENDER_ORDER - 1
      this.object.add(guide)
    }
    this.object.traverse(child => {
      if (child instanceof ShapeMesh) this._shapes.push(child)
    })
  }

  /** Draws the guides of `source`, a running drag from one of its handles; null hides them. */
  abstract drawGuides(source: Source | null, view: TransformRegion): void

  /** Projects and draws every handle for `frame`. */
  layout(frame: TransformGizmoFrame) {
    for (const shape of this._shapes) shape.viewWidth = frame.width
    this._project(frame)
    this._draw(frame.hot)
  }

  /** Places every handle for `view`: axes, folds, what shows and can be hit. Writes no instance data. */
  private _project(view: TransformGizmoView) {
    this.pixel = worldPerPixelAt(view.camera, this.pivot, view.height)
    eyeDirection(view.camera, this.pivot, this.eye)
    projectToPixels(view.camera, this.pivot, view.width, view.height, _point)
    this.pivotPixels.set(_point.x, _point.y)
    this.axes.x.set(1, 0, 0).applyQuaternion(this.orientation)
    this.axes.y.set(0, 1, 0).applyQuaternion(this.orientation)
    this.axes.z.set(0, 0, 1).applyQuaternion(this.orientation)
    if (!view.freezeFolds) {
      for (const key of AXIS_KEYS) {
        const facing = this.axes[key].dot(this.eye)
        if (this.folds[key] === 1 && facing < -FOLD_THRESHOLD) this.folds[key] = -1
        else if (this.folds[key] === -1 && facing > FOLD_THRESHOLD) this.folds[key] = 1
      }
    }
    for (const handle of this.handles) {
      handle.project(view)
      handle.shown &&= this.isShown(handle) && switchedOn(handle.name, view.switches)
    }
  }

  /** Draws every handle as last projected, `hot` (one of its handles, or null) lighting: states, shapes, draw order. */
  private _draw(hot: TransformHandle | null) {
    for (const handle of this.handles) {
      handle.state = !hot ? 'normal' : handle.litBy(hot) ? 'hot' : 'dimmed'
      handle.draw()
      handle.object.visible = handle.shown
    }
    const order = this._drawOrder ??= [...this.handles]
    order.sort(byDrawOrder)
    for (let i = 0; i < order.length; i++) order[i].setRenderOrder(GIZMO_RENDER_ORDER + i)
  }

  /**
   * The handle at (x, y) in CSS pixels, as last projected: the nearest within `GIZMO_HIT_RADIUS`, the one drawn on top
   * where they tie (inside both); a fallback only when no other is in range. Null for none.
   */
  handleAt(x: number, y: number) {
    let best: TransformHandle | null = null
    let bestDistance = GIZMO_HIT_RADIUS
    let fallback: TransformHandle | null = null
    let fallbackDistance = GIZMO_HIT_RADIUS
    for (const handle of this._drawOrder ?? this.handles) {
      const distance = handle.hitTest(x, y)
      if (handle.fallback) {
        if (distance <= fallbackDistance) {
          fallback = handle
          fallbackDistance = distance
        }
      } else if (distance <= bestDistance) {
        best = handle
        bestDistance = distance
      }
    }
    return best ?? fallback
  }

  /** View depth of `point` (larger is nearer). */
  viewDepth(view: TransformGizmoView, point: Vector3) {
    return _point.copy(point).applyMatrix4(view.camera.matrixWorldInverse).z
  }

  /** World point at CSS-pixel offsets `a` / `b` along two of the folded axes. */
  pointOnAxes(first: AxisKey, a: number, second: AxisKey | null, b: number, out: Vector3) {
    out.copy(this.pivot).addScaledVector(this.axes[first], a * this.folds[first] * this.pixel)
    if (second) out.addScaledVector(this.axes[second], b * this.folds[second] * this.pixel)
    return out
  }

  dispose() {
    for (const handle of this.handles) handle.dispose()
  }
}

const _lineStart = new Vector2()
const _lineEnd = new Vector2()
const _fadeCenter = new Vector2()
const _pixels = new Vector3()
const _diagonalDirection = new Vector3()
const _diagonalColor = new Color()

/**
 * Lines of a running move or scale, read from it every draw: one through the start pivot along each axis of its
 * constraint (`x`, `xy`), and the diagonal a Shift plane move keeps to, fading away from the pivot. Free constraints
 * (the view plane, uniform scale) draw none.
 */
export class AxisGuideMesh extends LineMesh {
  constructor(private readonly _colors: TransformGizmoColors) {
    // A line per axis of a plane, and its diagonal.
    super(3, {...GUIDE_LINE, ...GIZMO_OUTLINE})
    this.visible = false
  }

  /**
   * Draws the lines of `source` for `view`, with the diagonal it keeps to (`diagonal`: the second axis's amount per the
   * first's, 1 or -1; 0 for none); null hides them.
   */
  drawGuide(source: AxisGuideSource | null, {camera, width, height}: TransformRegion, diagonal = 0) {
    this.visible = false
    const axis = source?.axis
    if (!source || !axis || axis.length > 2) return
    const length = worldPerPixelAt(camera, source.pivot, height) * 4 * (width + height)
    projectToPixels(camera, source.pivot, width, height, _pixels)
    _fadeCenter.set(_pixels.x, _pixels.y)
    let count = 0
    for (const key of AXIS_KEYS) {
      if (!axis.includes(key)) continue
      if (!projectLine(camera, source.pivot, source.axes[key], length, width, height, _lineStart, _lineEnd)) continue
      this.setLine(count++, _lineStart, _lineEnd, _fadeCenter, this._colors[key])
    }
    if (diagonal) {
      const first = axis[0] as AxisKey
      const second = axis[1] as AxisKey
      _diagonalDirection.copy(source.axes[first]).addScaledVector(source.axes[second], diagonal).normalize()
      if (projectLine(camera, source.pivot, _diagonalDirection, length, width, height, _lineStart, _lineEnd)) {
        this.setLine(count++, _lineStart, _lineEnd, _fadeCenter, _diagonalColor.lerpColors(this._colors[first], this._colors[second], 0.5))
      }
    }
    this.count = count
    this.visible = count > 0
  }
}
