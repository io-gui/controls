import { Object3D, Ray, Vector3 } from 'three/webgpu';
import { TransformGizmoGroup, TransformGizmoStyle, TransformHandle } from './transformGizmoShared.js';
import { AxisKey, TransformRegion } from '../operators/transformShared.js';
/** What the sector of a running rotation reads from it. */
export interface RotateGuideSource {
    /** Axis rotated about: an axis of the drag's space, the view axis, or free (`trackball`, no sector). */
    readonly axis: AxisKey | 'view' | 'trackball';
    /** World direction of the axis rotated about (zero for the trackball). */
    readonly worldAxis: Vector3;
    /** World position rotated about, at the press. */
    readonly pivot: Vector3;
    /** Radians rotated so far, about `worldAxis`. */
    readonly angle: number;
    /** Pointer ray at the press. */
    readonly pressRay: Ray;
    /** Unit vector from the pivot toward the camera, at the press. */
    readonly eye: Vector3;
}
/**
 * Rotate gizmo: X / Y / Z rings (their half facing the camera, exact ellipses computed per view) with knobs, the view
 * ring (`E`) and the trackball outline (`XYZE`), a fallback hit inside it. A rotation running from one of its handles
 * draws the sector it sweeps.
 */
export declare class RotateGizmoGroup extends TransformGizmoGroup<RotateGuideSource> {
    /** X / Y / Z rings, the view ring, the trackball. */
    readonly handles: readonly TransformHandle[];
    private readonly _guide;
    readonly guides: readonly Object3D[];
    constructor(style: TransformGizmoStyle);
    drawGuides(source: RotateGuideSource | null, view: TransformRegion): void;
    dispose(): void;
}
