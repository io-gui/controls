import { Vector3 } from 'three/webgpu';
import { ArrowMesh, BoxMesh, QuadMesh, RingMesh } from '../primitives/shapeMeshes.js';
import { ScreenEllipse } from '../primitives/projected.js';
import { TransformGizmoGroup, TransformGizmoView, TransformHandle } from './transformGizmoShared.js';
import { AxisKey, PlaneKey } from '../operators/transformShared.js';
/**
 * Move arrow along one folded axis of its group (the layout's `translateArrow`, at the pivot's depth): drawn from the
 * pivot and trimmed on screen, so that it keeps the center clear whatever the angle. Hides at once as it points at the
 * viewer, when it cannot be hit either.
 */
export declare class ArrowHandle extends TransformHandle {
    readonly axis: AxisKey;
    readonly object: ArrowMesh;
    readonly start: Vector3;
    readonly end: Vector3;
    readonly screenStart: Vector3;
    readonly screenEnd: Vector3;
    private readonly _color;
    private _onScreen;
    constructor(group: TransformGizmoGroup, axis: AxisKey);
    project(view: TransformGizmoView): void;
    draw(): void;
    hitTest(x: number, y: number): number;
    setRenderOrder(order: number): void;
    dispose(): void;
}
/**
 * Square on the plane of two folded axes (the layout's `translatePlane`, the camera-facing quadrant), colored by the
 * plane's normal: translucent inside, solid border. Hidden edge-on, where it cannot be hit either.
 */
export declare class PlaneHandle extends TransformHandle {
    readonly plane: PlaneKey;
    readonly object: QuadMesh;
    readonly corners: Vector3[];
    private readonly _screen;
    private readonly _axes;
    private readonly _color;
    constructor(group: TransformGizmoGroup, plane: PlaneKey);
    project(view: TransformGizmoView): void;
    draw(): void;
    hitTest(x: number, y: number): number;
    setRenderOrder(order: number): void;
    dispose(): void;
}
/**
 * Scale cube (the layout's `scaleBox`) at the pivot's depth, turned with its group: `at` CSS pixels along one folded axis,
 * or along both of a plane's (the far corner of the rectangle the axis cubes span with the pivot); a uniform cube sits
 * flush past its axis's. Hides at once with its axis near the view ray (`AXIS_END_ON`) or its plane edge-on
 * (`PLANE_EDGE_ON`), where it cannot be hit either.
 */
export declare class BoxHandle extends TransformHandle {
    readonly object: BoxMesh;
    readonly center: Vector3;
    /** World distance from the center to each face, for the last `layout`. */
    halfSize: number;
    private readonly _screenCorners;
    private readonly _axes;
    /** The plane's normal for a plane cube; null on an axis. */
    private readonly _normal;
    /** Cubes past `at` along its axis: 1 for a uniform cube. */
    private readonly _stack;
    private readonly _color;
    /** Scales along `along`; with `uniform`, all axes at once, past `along`'s cube. */
    constructor(group: TransformGizmoGroup, along: AxisKey | PlaneKey, uniform?: boolean);
    project(view: TransformGizmoView): void;
    draw(): void;
    hitTest(x: number, y: number): number;
    setRenderOrder(order: number): void;
    dispose(): void;
}
/**
 * Circle outline (the layout's `centerRadius`) around the projected pivot, moving in the view plane: drawn after the other
 * handles and hit ahead of them anywhere inside it and `AREA_HIT_SLOP` beyond.
 */
export declare class CenterHandle extends TransformHandle {
    readonly object: RingMesh;
    readonly ellipse: ScreenEllipse;
    layer: number;
    private readonly _screen;
    constructor(group: TransformGizmoGroup);
    project(view: TransformGizmoView): void;
    draw(): void;
    hitTest(x: number, y: number): number;
    setRenderOrder(order: number): void;
    dispose(): void;
}
