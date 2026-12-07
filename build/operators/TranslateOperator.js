import { Vector3 } from 'three/webgpu';
import { worldPerPixelAt } from '../utils/camera.js';
import { TransformOperator } from './TransformOperator.js';
import { AXIS_KEYS, PLANE_NORMALS } from './transformShared.js';
/**
 * Sine of the shallowest angle a pointer ray meets its constraint at. Shallower rays are tilted up to it, which bounds how
 * far one pixel moves an object (to `1 / GRAZING_MIN_SINE` pixels' worth at the pivot) on an axis nearly along the view
 * ray or a plane nearly edge-on.
 */
export const GRAZING_MIN_SINE = 0.25;
/**
 * CSS pixels a Shift plane move must be from its press before it holds to a diagonal, and nearer the other diagonal by
 * before it switches: passing by the pivot keeps the diagonal.
 */
const DIAGONAL_HYSTERESIS = 32;
const _normal = new Vector3();
const _planeNormal = new Vector3();
const _moved = new Vector3();
/**
 * Moves the object along an axis, in a plane or in the view plane, following the pointer where the constraint faces the
 * camera. While Shift is held a plane move keeps to the plane's diagonal nearest the pointer: equal amounts along both
 * axes (see `TransformOperator` for snapping).
 */
export class TranslateOperator extends TransformOperator {
    axis = 'view';
    defaultSnap = 0.1;
    /** World offset of the move. */
    _delta = new Vector3();
    _diagonal = 0;
    /** Whether `_diagonal` holds against the pointer nearing the other diagonal: once the move has left the press. */
    _diagonalHeld = false;
    /** World length of a CSS pixel at the pivot. */
    _pixel = 0;
    /** Diagonal a Shift plane move keeps to (read by guides): the second axis's amount per the first's, 1 or -1; 0 off it. */
    get diagonal() {
        return this._diagonal;
    }
    begin({ camera, height }) {
        this._pixel = worldPerPixelAt(camera, this.pivot, height);
        this._diagonal = 0;
        this._diagonalHeld = false;
    }
    compute() {
        this._delta.subVectors(this.pointEnd, this.pointStart);
        if (this.shift && this.axis.length === 2) {
            this._keepToDiagonal();
        }
        else {
            this._diagonal = 0;
            this._diagonalHeld = false;
        }
        if (this.snap)
            this._snapDelta();
    }
    /** Puts the plane move on the plane's diagonal nearest it, with hysteresis once it holds one (`DIAGONAL_HYSTERESIS`). */
    _keepToDiagonal() {
        const first = this.axes[this.axis[0]];
        const second = this.axes[this.axis[1]];
        const a = first.dot(this._delta);
        const b = second.dot(this._delta);
        const nearest = a * b < 0 ? -1 : 1;
        const margin = DIAGONAL_HYSTERESIS * this._pixel;
        if (!this._diagonalHeld) {
            this._diagonal = nearest;
            this._diagonalHeld = Math.hypot(a, b) > margin;
        }
        else if (nearest !== this._diagonal) {
            const across = Math.abs(a - this._diagonal * b) / Math.SQRT2;
            const along = Math.abs(a + this._diagonal * b) / Math.SQRT2;
            if (across - along > margin)
                this._diagonal = nearest;
        }
        const along = (a + this._diagonal * b) / 2;
        this._delta.copy(first).multiplyScalar(along).addScaledVector(second, this._diagonal * along);
    }
    /**
     * World space snaps the pivot to absolute positions along the axes the constraint moves on (the view plane: all three),
     * never back from the start: an axis keeps its start until the grid line ahead of it is the nearest. Local space snaps
     * the move by steps along each local axis.
     */
    _snapDelta() {
        const step = this.snap;
        if (this.space === 'world') {
            const axis = this.axis;
            for (const key of AXIS_KEYS) {
                if (axis !== 'view' && !axis.includes(key))
                    continue;
                const moved = this._delta[key];
                const snapped = Math.round((this.pivot[key] + moved) / step) * step - this.pivot[key];
                this._delta[key] = snapped * moved > 0 ? snapped : 0;
            }
            return;
        }
        _moved.copy(this._delta);
        this._delta.set(0, 0, 0);
        for (const key of AXIS_KEYS) {
            const along = this.axes[key].dot(_moved);
            this._delta.addScaledVector(this.axes[key], Math.round(along / step) * step);
        }
    }
    write(object) {
        object.position.copy(this._delta).applyMatrix3(this.parentInverseLinear).add(this.positionStart);
    }
    /**
     * Where `ray` meets the constraint through the pivot: the hit on a plane through the pivot (an axis: the plane through
     * it facing the ray most, whose hit is the point on the axis nearest the ray), tilted toward the ray where it grazes,
     * then put back on the constraint. The tilt is continuous in the ray, so the object never jumps.
     */
    pointOn(ray, out) {
        const direction = ray.direction;
        const axis = this.axis;
        let line = null;
        if (axis === 'view') {
            _normal.copy(this.eye);
        }
        else if (axis.length === 2) {
            _normal.copy(this.axes[PLANE_NORMALS[axis]]);
            if (_normal.dot(this.eye) < 0)
                _normal.negate();
        }
        else {
            line = this.axes[axis];
            _normal.copy(line).multiplyScalar(line.dot(direction)).sub(direction);
            if (_normal.lengthSq() < 1e-12)
                _normal.copy(this.cameraUp);
            _normal.normalize();
        }
        _planeNormal.copy(_normal);
        const facing = _normal.dot(direction);
        if (facing > -GRAZING_MIN_SINE) {
            // Turn the normal toward the ray in the plane of both, until the ray meets it at the shallowest angle allowed.
            _normal.addScaledVector(direction, -facing);
            _normal.multiplyScalar(Math.sqrt(1 - GRAZING_MIN_SINE ** 2) / _normal.length()).addScaledVector(direction, -GRAZING_MIN_SINE);
        }
        const distance = out.subVectors(this.pivot, ray.origin).dot(_normal) / _normal.dot(direction);
        out.copy(ray.origin).addScaledVector(direction, distance).sub(this.pivot);
        if (line) {
            const along = line.dot(out);
            out.copy(line).multiplyScalar(along);
        }
        else {
            out.addScaledVector(_planeNormal, -out.dot(_planeNormal));
        }
        return out.add(this.pivot);
    }
}
