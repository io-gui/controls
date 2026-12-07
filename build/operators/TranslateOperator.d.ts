import { Object3D, Ray, Vector3 } from 'three/webgpu';
import { TransformOperator } from './TransformOperator.js';
import { AxisKey, PlaneKey, TransformRegion } from './transformShared.js';
import type { TranslateGuideSource } from '../gizmos/TranslateGizmoGroup.js';
/** Movement constraint: one axis, the plane of two, or the plane facing the view. */
export type TranslateAxis = AxisKey | PlaneKey | 'view';
/**
 * Sine of the shallowest angle a pointer ray meets its constraint at. Shallower rays are tilted up to it, which bounds how
 * far one pixel moves an object (to `1 / GRAZING_MIN_SINE` pixels' worth at the pivot) on an axis nearly along the view
 * ray or a plane nearly edge-on.
 */
export declare const GRAZING_MIN_SINE = 0.25;
/**
 * Moves the object along an axis, in a plane or in the view plane, following the pointer where the constraint faces the
 * camera. While Shift is held a plane move keeps to the plane's diagonal nearest the pointer: equal amounts along both
 * axes (see `TransformOperator` for snapping).
 */
export declare class TranslateOperator extends TransformOperator<TranslateAxis> implements TranslateGuideSource {
    axis: TranslateAxis;
    protected readonly defaultSnap = 0.1;
    /** World offset of the move. */
    private readonly _delta;
    private _diagonal;
    /** Whether `_diagonal` holds against the pointer nearing the other diagonal: once the move has left the press. */
    private _diagonalHeld;
    /** World length of a CSS pixel at the pivot. */
    private _pixel;
    /** Diagonal a Shift plane move keeps to (read by guides): the second axis's amount per the first's, 1 or -1; 0 off it. */
    get diagonal(): number;
    protected begin({ camera, height }: TransformRegion): void;
    protected compute(): void;
    /** Puts the plane move on the plane's diagonal nearest it, with hysteresis once it holds one (`DIAGONAL_HYSTERESIS`). */
    private _keepToDiagonal;
    /**
     * World space snaps the pivot to absolute positions along the axes the constraint moves on (the view plane: all three),
     * never back from the start: an axis keeps its start until the grid line ahead of it is the nearest. Local space snaps
     * the move by steps along each local axis.
     */
    private _snapDelta;
    protected write(object: Object3D): void;
    /**
     * Where `ray` meets the constraint through the pivot: the hit on a plane through the pivot (an axis: the plane through
     * it facing the ray most, whose hit is the point on the axis nearest the ray), tilted toward the ray where it grazes,
     * then put back on the constraint. The tilt is continuous in the ray, so the object never jumps.
     */
    protected pointOn(ray: Ray, out: Vector3): Vector3;
}
