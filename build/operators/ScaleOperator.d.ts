import { Object3D } from 'three/webgpu';
import { TransformOperator } from './TransformOperator.js';
import { AxisKey, PlaneKey, TransformPointer, TransformRegion, TransformSpace } from './transformShared.js';
import type { AxisGuideSource } from '../gizmos/transformGizmoShared.js';
/** Scale constraint: one local axis, the plane of two, or all three. */
export type ScaleAxis = AxisKey | PlaneKey | 'uniform';
/**
 * Scales the object, always along its local axes (`space` is ignored). Factors are ratios of CSS pixels around the
 * projected pivot, current over press: along an axis, of the pointer's offset along the axis's screen direction; for a
 * plane, of its offset along each of the two axes, in the frame of their screen directions (so a plane's cube follows
 * the pointer), or while Shift is held of its distance for both; for all three, of its distance, signed by direction.
 * Crossing the pivot mirrors. See `TransformOperator` for snapping (factor steps).
 */
export declare class ScaleOperator extends TransformOperator<ScaleAxis> implements AxisGuideSource {
    axis: ScaleAxis;
    protected readonly defaultSnap = 0.1;
    /** Screen direction of each axis at the pivot (CSS pixels, y down). */
    private readonly _screenAxes;
    private readonly _factor;
    start(object: Object3D, axis: ScaleAxis, _space: TransformSpace, region: TransformRegion, pointer: TransformPointer, snapSetting: number): void;
    protected begin({ camera, width, height }: TransformRegion): void;
    protected compute({ x, y }: TransformPointer): void;
    protected write(object: Object3D): void;
    private _snapped;
    /** Ratio of the pointer's offset from the pivot along `axis`'s screen direction to the press's. */
    private _axisRatio;
    /** Ratio of the pointer's distance from the pivot to the press's, negative past the pivot. */
    private _distanceRatio;
    /** Coordinates of (x, y) around the pivot in the frame of the screen directions of `first` and `second`, into `out`. */
    private _inPlane;
}
