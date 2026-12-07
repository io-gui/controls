import { Object3D, Vector2, Vector3 } from 'three/webgpu'
import { projectToPixels, worldPerPixelAt } from '../utils/camera.js'
import { TransformOperator } from './TransformOperator.js'
import { AXIS_KEYS, AxisKey, PlaneKey, TransformPointer, TransformRegion, TransformSpace } from './transformShared.js'
import type { AxisGuideSource } from '../gizmos/transformGizmoShared.js'

/** Scale constraint: one local axis, the plane of two, or all three. */
export type ScaleAxis = AxisKey | PlaneKey | 'uniform'

const _pixels = new Vector3()
const _point = new Vector3()
const _pressInPlane = new Vector2()
const _pointerInPlane = new Vector2()

/**
 * Scales the object, always along its local axes (`space` is ignored). Factors are ratios of CSS pixels around the
 * projected pivot, current over press: along an axis, of the pointer's offset along the axis's screen direction; for a
 * plane, of its offset along each of the two axes, in the frame of their screen directions (so a plane's cube follows
 * the pointer), or while Shift is held of its distance for both; for all three, of its distance, signed by direction.
 * Crossing the pivot mirrors. See `TransformOperator` for snapping (factor steps).
 */
export class ScaleOperator extends TransformOperator<ScaleAxis> implements AxisGuideSource {
  axis: ScaleAxis = 'uniform'
  protected readonly defaultSnap = 0.1
  /** Screen direction of each axis at the pivot (CSS pixels, y down). */
  private readonly _screenAxes: Record<AxisKey, Vector2> = {x: new Vector2(), y: new Vector2(), z: new Vector2()}
  private readonly _factor = new Vector3(1, 1, 1)

  override start(object: Object3D, axis: ScaleAxis, _space: TransformSpace, region: TransformRegion, pointer: TransformPointer, snapSetting: number) {
    super.start(object, axis, 'local', region, pointer, snapSetting)
  }

  protected begin({camera, width, height}: TransformRegion) {
    const length = worldPerPixelAt(camera, this.pivot, height)
    for (const key of AXIS_KEYS) {
      projectToPixels(camera, _point.copy(this.pivot).addScaledVector(this.axes[key], length), width, height, _pixels)
      this._screenAxes[key].set(_pixels.x - this.pivotPixels.x, _pixels.y - this.pivotPixels.y).normalize()
    }
  }

  protected compute({x, y}: TransformPointer) {
    const axis = this.axis
    this._factor.set(1, 1, 1)
    if (axis === 'uniform') {
      this._factor.setScalar(this._snapped(this._distanceRatio(x, y)))
    } else if (axis.length === 1) {
      this._factor[axis as AxisKey] = this._snapped(this._axisRatio(axis as AxisKey, x, y))
    } else {
      const first = axis[0] as AxisKey
      const second = axis[1] as AxisKey
      if (this.shift) {
        this._factor[first] = this._factor[second] = this._snapped(this._distanceRatio(x, y))
      } else {
        const press = this._inPlane(first, second, this.pressPixels.x, this.pressPixels.y, _pressInPlane)
        const pointer = this._inPlane(first, second, x, y, _pointerInPlane)
        this._factor[first] = this._snapped(pointer.x / press.x)
        this._factor[second] = this._snapped(pointer.y / press.y)
      }
    }
  }

  protected write(object: Object3D) {
    object.scale.copy(this.scaleStart).multiply(this._factor)
  }

  private _snapped(ratio: number) {
    return this.snap ? Math.round(ratio / this.snap) * this.snap : ratio
  }

  /** Ratio of the pointer's offset from the pivot along `axis`'s screen direction to the press's. */
  private _axisRatio(axis: AxisKey, x: number, y: number) {
    const pivot = this.pivotPixels
    const direction = this._screenAxes[axis]
    const along = (this.pressPixels.x - pivot.x) * direction.x + (this.pressPixels.y - pivot.y) * direction.y
    return ((x - pivot.x) * direction.x + (y - pivot.y) * direction.y) / along
  }

  /** Ratio of the pointer's distance from the pivot to the press's, negative past the pivot. */
  private _distanceRatio(x: number, y: number) {
    const pivot = this.pivotPixels
    const pressX = this.pressPixels.x - pivot.x
    const pressY = this.pressPixels.y - pivot.y
    const sign = (x - pivot.x) * pressX + (y - pivot.y) * pressY < 0 ? -1 : 1
    return sign * Math.hypot(x - pivot.x, y - pivot.y) / Math.hypot(pressX, pressY)
  }

  /** Coordinates of (x, y) around the pivot in the frame of the screen directions of `first` and `second`, into `out`. */
  private _inPlane(first: AxisKey, second: AxisKey, x: number, y: number, out: Vector2) {
    const u = this._screenAxes[first]
    const v = this._screenAxes[second]
    const sine = u.x * v.y - u.y * v.x
    const dx = x - this.pivotPixels.x
    const dy = y - this.pivotPixels.y
    return out.set((dx * v.y - dy * v.x) / sine, (u.x * dy - u.y * dx) / sine)
  }
}
