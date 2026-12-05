import { Quaternion, Vector3 } from 'three/webgpu';
import { TransformOperator } from './TransformOperator.js';
const _rotation = new Quaternion();
const _parentRotation = new Quaternion();
const _right = new Vector3();
const _up = new Vector3();
const _drag = new Vector3();
/**
 * Rotates the object about a world axis through its position. An axis or the view axis turns as a screen dial: by the
 * angle the pointer sweeps around the projected pivot, unwrapped across moves (so past a half turn), and signed by
 * whether the axis points at the viewer, so it never degenerates and its speed does not depend on distance. The
 * trackball turns about the screen axis across the drag, one radian per trackball radius of the style's layout. See
 * `TransformOperator` for snapping (radians).
 */
export class RotateOperator extends TransformOperator {
    _style;
    axis = 'view';
    defaultSnap = Math.PI / 36;
    /** World axis of the rotation so far (read by guides); zero before a trackball moves. */
    worldAxis = new Vector3();
    _angle = 0;
    /** Angle swept around the projected pivot since the press, counterclockwise on screen. */
    _dial = 0;
    _pointerAngle = 0;
    constructor(_style) {
        super();
        this._style = _style;
    }
    /** Angle of the rotation so far in radians, past a half turn as swept (read by guides). */
    get angle() {
        return this._angle;
    }
    begin(_region, { x, y }) {
        this.worldAxis.set(0, 0, 0);
        this._dial = 0;
        this._pointerAngle = this._angleAround(x, y);
    }
    compute({ x, y }) {
        if (Math.hypot(x - this.pivotPixels.x, y - this.pivotPixels.y) >= 1) {
            const angle = this._angleAround(x, y);
            this._dial += Math.atan2(Math.sin(angle - this._pointerAngle), Math.cos(angle - this._pointerAngle));
            this._pointerAngle = angle;
        }
        if (this.axis === 'trackball') {
            _right.crossVectors(this.cameraUp, this.eye).normalize();
            _up.crossVectors(this.eye, _right);
            const dx = x - this.pressPixels.x;
            const dy = y - this.pressPixels.y;
            _drag.copy(_right).multiplyScalar(dx).addScaledVector(_up, -dy);
            this._angle = Math.hypot(dx, dy) / this._style.layout.trackballRadius;
            if (this._angle)
                this.worldAxis.crossVectors(this.eye, _drag).normalize();
        }
        else {
            this.worldAxis.copy(this.axis === 'view' ? this.eye : this.axes[this.axis]);
            this._angle = this.worldAxis.dot(this.eye) < 0 ? -this._dial : this._dial;
        }
        if (this.snap)
            this._angle = Math.round(this._angle / this.snap) * this.snap;
    }
    /** The world rotation seen from the parent frame, applied before the start rotation. */
    write(object) {
        _rotation.setFromAxisAngle(this.worldAxis, this._angle);
        _parentRotation.copy(this.parentInverseRotation).invert();
        object.quaternion.copy(this.parentInverseRotation).multiply(_rotation).multiply(_parentRotation).multiply(this.quaternionStart);
    }
    /** Counterclockwise angle on screen of (x, y) around the projected pivot. */
    _angleAround(x, y) {
        return Math.atan2(this.pivotPixels.y - y, x - this.pivotPixels.x);
    }
}
