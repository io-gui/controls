import { Object3D } from 'three/webgpu';
import { AxisGuideSource, TransformGizmoGroup, TransformGizmoStyle, TransformHandle } from './transformGizmoShared.js';
import { TransformRegion } from '../operators/transformShared.js';
/**
 * Scale gizmo: cubes, no lines, along the axes of the gizmo's space. X / Y / Z cubes on the axes; XY / YZ / XZ cubes at
 * the far corner of the rectangle their plane's two axis cubes span with the pivot; and a light-gray cube stacked flush
 * past each axis cube for uniform scale (`XYZ`). Scaling is always along the object's axes, so in world space only the
 * uniform cubes show. Folds like the move gizmo. A scale running from one of its cubes draws lines along its axes.
 */
export declare class ScaleGizmoGroup extends TransformGizmoGroup<AxisGuideSource> {
    /** X / Y / Z cubes, the XY / YZ / XZ cubes, then the three uniform cubes. */
    readonly handles: readonly TransformHandle[];
    private readonly _guide;
    readonly guides: readonly Object3D[];
    constructor(style: TransformGizmoStyle);
    protected isShown(handle: TransformHandle): boolean;
    drawGuides(source: AxisGuideSource | null, view: TransformRegion): void;
    dispose(): void;
}
