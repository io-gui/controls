import { Object3D, Quaternion, Vector3 } from 'three/webgpu'
import { TransformOperator } from './TransformOperator.js'
import type { AxisKey, TransformPointer, TransformRegion } from './transformShared.js'
import type { RotateGuideSource } from '../gizmos/RotateGizmoGroup.js'
import type { TransformGizmoStyle } from '../gizmos/transformGizmoShared.js'

/** Rotation axis: one axis of the drag's space, the view axis, or free (trackball). */
export type RotateAxis = AxisKey | 'view' | 'trackball'

const _rotation = new Quaternion()
const _parentRotation = new Quaternion()
const _right = new Vector3()
const _up = new Vector3()
const _drag = new Vector3()

/**
 * Rotates the object about a world axis through its position. An axis or the view axis turns as a screen dial: by the
 * angle the pointer sweeps around the projected pivot, unwrapped across moves (so past a half turn), and signed by
 * whether the axis points at the viewer, so it never degenerates and its speed does not depend on distance. The
 * trackball turns about the screen axis across the drag, one radian per trackball radius of the style's layout. See
 * `TransformOperator` for snapping (radians).
 */
export class RotateOperator extends TransformOperator<RotateAxis> implements RotateGuideSource {
  axis: RotateAxis = 'view'
  protected readonly defaultSnap = Math.PI / 36
  /** World axis of the rotation so far (read by guides); zero before a trackball moves. */
  readonly worldAxis = new Vector3()
  private _angle = 0
  /** Angle swept around the projected pivot since the press, counterclockwise on screen. */
  private _dial = 0
  private _pointerAngle = 0

  constructor(private readonly _style: Pick<TransformGizmoStyle, 'layout'>) {
    super()
  }

  /** Angle of the rotation so far in radians, past a half turn as swept (read by guides). */
  get angle() {
    return this._angle
  }

  protected begin(_region: TransformRegion, {x, y}: TransformPointer) {
    this.worldAxis.set(0, 0, 0)
    this._dial = 0
    this._pointerAngle = this._angleAround(x, y)
  }

  protected compute({x, y}: TransformPointer) {
    if (Math.hypot(x - this.pivotPixels.x, y - this.pivotPixels.y) >= 1) {
      const angle = this._angleAround(x, y)
      this._dial += Math.atan2(Math.sin(angle - this._pointerAngle), Math.cos(angle - this._pointerAngle))
      this._pointerAngle = angle
    }
    if (this.axis === 'trackball') {
      _right.crossVectors(this.cameraUp, this.eye).normalize()
      _up.crossVectors(this.eye, _right)
      const dx = x - this.pressPixels.x
      const dy = y - this.pressPixels.y
      _drag.copy(_right).multiplyScalar(dx).addScaledVector(_up, -dy)
      this._angle = Math.hypot(dx, dy) / this._style.layout.trackballRadius
      if (this._angle) this.worldAxis.crossVectors(this.eye, _drag).normalize()
    } else {
      this.worldAxis.copy(this.axis === 'view' ? this.eye : this.axes[this.axis])
      this._angle = this.worldAxis.dot(this.eye) < 0 ? -this._dial : this._dial
    }
    if (this.snap) this._angle = Math.round(this._angle / this.snap) * this.snap
  }

  /** The world rotation seen from the parent frame, applied before the start rotation. */
  protected write(object: Object3D) {
    _rotation.setFromAxisAngle(this.worldAxis, this._angle)
    _parentRotation.copy(this.parentInverseRotation).invert()
    object.quaternion.copy(this.parentInverseRotation).multiply(_rotation).multiply(_parentRotation).multiply(this.quaternionStart)
  }

  /** Counterclockwise angle on screen of (x, y) around the projected pivot. */
  private _angleAround(x: number, y: number) {
    return Math.atan2(this.pivotPixels.y - y, x - this.pivotPixels.x)
  }
}
