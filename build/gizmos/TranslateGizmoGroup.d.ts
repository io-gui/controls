import { Object3D } from 'three/webgpu';
import { AxisGuideSource, TransformGizmoGroup, TransformGizmoStyle, TransformHandle } from './transformGizmoShared.js';
import { TransformRegion } from '../operators/transformShared.js';
/** What the lines of a running move read from it. */
export interface TranslateGuideSource extends AxisGuideSource {
    /** The diagonal a Shift plane move keeps to: the second axis's amount per the first's, 1 or -1; 0 for none. */
    readonly diagonal: number;
}
/**
 * Move gizmo: X / Y / Z arrows that move along one axis, XY / YZ / XZ squares that move in a plane, and a center (`XYZ`)
 * that moves in the view plane. Keeps a constant size on screen and folds each axis to the side facing the camera. A move
 * running from one of its handles draws lines along its constraint, and the diagonal a Shift plane move keeps to.
 */
export declare class TranslateGizmoGroup extends TransformGizmoGroup<TranslateGuideSource> {
    /** X / Y / Z arrows, the center, then the XY / YZ / XZ planes. */
    readonly handles: readonly TransformHandle[];
    private readonly _guide;
    readonly guides: readonly Object3D[];
    constructor(style: TransformGizmoStyle);
    drawGuides(source: TranslateGuideSource | null, view: TransformRegion): void;
    dispose(): void;
}
