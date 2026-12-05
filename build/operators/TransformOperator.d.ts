import { Matrix3, Object3D, Quaternion, Ray, Vector2, Vector3 } from 'three/webgpu';
import { AxisKey, TransformPointer, TransformRegion, TransformSpace } from './transformShared.js';
/**
 * Base of the move, rotate and scale drags. `start` captures the object's start values and parent frame, the pivot (its
 * world position), the axes of the drag's space and the view; `update` follows the pointer and writes the object
 * directly. Each update reads the snap setting (0: off) and the modifiers: the action key inverts snapping (at
 * `defaultSnap` while the setting is off), Shift is the operator's own. `restore` puts the start values back.
 */
export declare abstract class TransformOperator<Axis extends string> {
    /** Constraint of the drag. */
    abstract axis: Axis;
    /** World position transformed about: the object's, at the press. */
    readonly pivot: Vector3;
    /** World directions of the X / Y / Z axes in the drag's space. */
    readonly axes: Record<AxisKey, Vector3>;
    /** Unit vector from the pivot toward the camera. */
    readonly eye: Vector3;
    /** Pivot and press position, in CSS pixels. */
    readonly pivotPixels: Vector2;
    readonly pressPixels: Vector2;
    /** Pointer ray at the press. */
    readonly pressRay: Ray;
    /** Where the press and the pointer meet the drag (`pointOn`), relative to the pivot: three's `pointStart` / `pointEnd`. */
    readonly pointStart: Vector3;
    readonly pointEnd: Vector3;
    /** Object dragged; null between drags. */
    protected object: Object3D | null;
    /** Axes of the drag. */
    protected space: TransformSpace;
    /** World up of the camera. */
    protected readonly cameraUp: Vector3;
    protected readonly positionStart: Vector3;
    protected readonly quaternionStart: Quaternion;
    protected readonly scaleStart: Vector3;
    /** Linear part of the parent's inverse world matrix: world offsets into the parent frame. */
    protected readonly parentInverseLinear: Matrix3;
    /** Inverse of the parent's world rotation: world rotations into the parent frame. */
    protected readonly parentInverseRotation: Quaternion;
    /** Step the value snaps to now; 0 for none. */
    protected snap: number;
    /** Whether Shift is held now. */
    protected shift: boolean;
    /** Snap step while the action key is held and the snap setting is off. */
    protected abstract readonly defaultSnap: number;
    /** Starts a drag of `object` along `axis`, pressed at `pointer`. Copies the start values, never decomposing a matrix (which loses negative scales). */
    start(object: Object3D, axis: Axis, space: TransformSpace, region: TransformRegion, pointer: TransformPointer, snapSetting: number): void;
    /** Follows `pointer` (a move, or modifiers pressed or released alone) and writes the object. */
    update(pointer: TransformPointer, snapSetting: number): void;
    /** Puts the object's start values back. */
    restore(): void;
    /** Ends the drag: releases the object. */
    end(): void;
    /** Where `ray` meets the drag: the view plane through the pivot, or the point on it nearest the pivot. */
    protected pointOn(ray: Ray, out: Vector3): Vector3;
    /** Resets the drag's own state for a press at `pointer`. */
    protected abstract begin(region: TransformRegion, pointer: TransformPointer): void;
    /** Computes the value from `pointer`, `pointStart` / `pointEnd`, `snap` and the modifiers. */
    protected abstract compute(pointer: TransformPointer): void;
    /** Writes the value into `object`. */
    protected abstract write(object: Object3D): void;
    private _read;
}
