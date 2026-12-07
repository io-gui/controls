import { Object3D, Vector3 } from 'three/webgpu';
import { TransformOperator } from './TransformOperator.js';
import type { AxisKey, TransformPointer, TransformRegion } from './transformShared.js';
import type { RotateGuideSource } from '../gizmos/RotateGizmoGroup.js';
import type { TransformGizmoStyle } from '../gizmos/transformGizmoShared.js';
/** Rotation axis: one axis of the drag's space, the view axis, or free (trackball). */
export type RotateAxis = AxisKey | 'view' | 'trackball';
/**
 * Rotates the object about a world axis through its position. An axis or the view axis turns as a screen dial: by the
 * angle the pointer sweeps around the projected pivot, unwrapped across moves (so past a half turn), and signed by
 * whether the axis points at the viewer, so it never degenerates and its speed does not depend on distance. The
 * trackball turns about the screen axis across the drag, one radian per trackball radius of the style's layout. See
 * `TransformOperator` for snapping (radians).
 */
export declare class RotateOperator extends TransformOperator<RotateAxis> implements RotateGuideSource {
    private readonly _style;
    axis: RotateAxis;
    protected readonly defaultSnap: number;
    /** World axis of the rotation so far (read by guides); zero before a trackball moves. */
    readonly worldAxis: Vector3;
    private _angle;
    /** Angle swept around the projected pivot since the press, counterclockwise on screen. */
    private _dial;
    private _pointerAngle;
    constructor(_style: Pick<TransformGizmoStyle, 'layout'>);
    /** Angle of the rotation so far in radians, past a half turn as swept (read by guides). */
    get angle(): number;
    protected begin(_region: TransformRegion, { x, y }: TransformPointer): void;
    protected compute({ x, y }: TransformPointer): void;
    /** The world rotation seen from the parent frame, applied before the start rotation. */
    protected write(object: Object3D): void;
    /** Counterclockwise angle on screen of (x, y) around the projected pivot. */
    private _angleAround;
}
