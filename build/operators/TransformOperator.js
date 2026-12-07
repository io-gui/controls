import { Matrix3, Matrix4, Plane, Quaternion, Ray, Vector2, Vector3 } from 'three/webgpu';
import { projectToPixels } from '../utils/camera.js';
import { eyeDirection } from '../primitives/projected.js';
import { AXIS_KEYS, UNIT_AXES } from './transformShared.js';
const _orientation = new Quaternion();
const _parentInverse = new Matrix4();
const _pixels = new Vector3();
const _plane = new Plane();
/**
 * Base of the move, rotate and scale drags. `start` captures the object's start values and parent frame, the pivot (its
 * world position), the axes of the drag's space and the view; `update` follows the pointer and writes the object
 * directly. Each update reads the snap setting (0: off) and the modifiers: the action key inverts snapping (at
 * `defaultSnap` while the setting is off), Shift is the operator's own. `restore` puts the start values back.
 */
export class TransformOperator {
    // Read by guides and the controls' bookkeeping while a drag runs; written by the drag only.
    /** World position transformed about: the object's, at the press. */
    pivot = new Vector3();
    /** World directions of the X / Y / Z axes in the drag's space. */
    axes = { x: new Vector3(), y: new Vector3(), z: new Vector3() };
    /** Unit vector from the pivot toward the camera. */
    eye = new Vector3();
    /** Pivot and press position, in CSS pixels. */
    pivotPixels = new Vector2();
    pressPixels = new Vector2();
    /** Pointer ray at the press. */
    pressRay = new Ray();
    /** Where the press and the pointer meet the drag (`pointOn`), relative to the pivot: three's `pointStart` / `pointEnd`. */
    pointStart = new Vector3();
    pointEnd = new Vector3();
    /** Object dragged; null between drags. */
    object = null;
    /** Axes of the drag. */
    space = 'world';
    /** World up of the camera. */
    cameraUp = new Vector3();
    positionStart = new Vector3();
    quaternionStart = new Quaternion();
    scaleStart = new Vector3();
    /** Linear part of the parent's inverse world matrix: world offsets into the parent frame. */
    parentInverseLinear = new Matrix3();
    /** Inverse of the parent's world rotation: world rotations into the parent frame. */
    parentInverseRotation = new Quaternion();
    /** Step the value snaps to now; 0 for none. */
    snap = 0;
    /** Whether Shift is held now. */
    shift = false;
    /** Starts a drag of `object` along `axis`, pressed at `pointer`. Copies the start values, never decomposing a matrix (which loses negative scales). */
    start(object, axis, space, region, pointer, snapSetting) {
        this.object = object;
        this.axis = axis;
        this.space = space;
        object.updateWorldMatrix(true, false);
        this.positionStart.copy(object.position);
        this.quaternionStart.copy(object.quaternion);
        this.scaleStart.copy(object.scale);
        this.pivot.setFromMatrixPosition(object.matrixWorld);
        if (object.parent) {
            this.parentInverseLinear.setFromMatrix4(_parentInverse.copy(object.parent.matrixWorld).invert());
            this.parentInverseRotation.copy(object.parent.getWorldQuaternion(_orientation)).invert();
        }
        else {
            this.parentInverseLinear.identity();
            this.parentInverseRotation.identity();
        }
        if (space === 'local')
            object.getWorldQuaternion(_orientation);
        else
            _orientation.identity();
        for (const key of AXIS_KEYS)
            this.axes[key].copy(UNIT_AXES[key]).applyQuaternion(_orientation);
        const { camera, width, height } = region;
        eyeDirection(camera, this.pivot, this.eye);
        this.cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
        projectToPixels(camera, this.pivot, width, height, _pixels);
        this.pivotPixels.set(_pixels.x, _pixels.y);
        this.pressPixels.set(pointer.x, pointer.y);
        this.pressRay.copy(pointer.ray);
        this.pointOn(pointer.ray, this.pointStart).sub(this.pivot);
        this.pointEnd.copy(this.pointStart);
        this.begin(region, pointer);
        this._read(pointer, snapSetting);
        this.compute(pointer);
    }
    /** Follows `pointer` (a move, or modifiers pressed or released alone) and writes the object. */
    update(pointer, snapSetting) {
        this._read(pointer, snapSetting);
        this.pointOn(pointer.ray, this.pointEnd).sub(this.pivot);
        this.compute(pointer);
        this.write(this.object);
    }
    /** Puts the object's start values back. */
    restore() {
        const object = this.object;
        object.position.copy(this.positionStart);
        object.quaternion.copy(this.quaternionStart);
        object.scale.copy(this.scaleStart);
    }
    /** Ends the drag: releases the object. */
    end() {
        this.object = null;
    }
    /** Where `ray` meets the drag: the view plane through the pivot, or the point on it nearest the pivot. */
    pointOn(ray, out) {
        _plane.setFromNormalAndCoplanarPoint(this.eye, this.pivot);
        return ray.intersectPlane(_plane, out) ?? ray.closestPointToPoint(this.pivot, out);
    }
    _read(pointer, snapSetting) {
        const on = (snapSetting > 0) !== pointer.actionKey;
        this.snap = on ? snapSetting || this.defaultSnap : 0;
        this.shift = pointer.shift;
    }
}
