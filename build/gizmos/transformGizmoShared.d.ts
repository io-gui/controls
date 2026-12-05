import { Color, Object3D, Quaternion, Vector2, Vector3 } from 'three/webgpu';
import { LineMesh } from '../primitives/shapeMeshes.js';
import { AxisKey, TransformRegion, TransformSpace } from '../operators/transformShared.js';
/**
 * CSS-pixel layout of the move, rotate and scale gizmos at `size` (1: tuned by eye in io): distances from the pivot.
 * Stroke widths do not scale.
 */
export declare function gizmoLayout(size?: number): {
    shaftHalfWidth: number;
    translateArrow: {
        start: number;
        end: number;
        headLength: number;
        headHalfWidth: number;
    };
    translatePlane: {
        from: number;
        to: number;
    };
    centerRadius: number;
    ringRadius: number;
    ringHalfWidth: number;
    knobRadius: number;
    viewRingRadius: number;
    /** Also the trackball's CSS pixels of drag per radian. */
    trackballRadius: number;
    /** Scale cubes: edge length, and center along their axis (planes: along both of theirs). */
    scaleBox: {
        size: number;
        at: number;
    };
};
export type TransformGizmoLayout = ReturnType<typeof gizmoLayout>;
/** Colors of one TransformControls' gizmos: `x` / `y` / `z` / `highlight` are set in place (`setColors`). */
export interface TransformGizmoColors {
    readonly x: Color;
    readonly y: Color;
    readonly z: Color;
    /** View ring and the move gizmo's center. */
    readonly view: Color;
    readonly uniform: Color;
    readonly trackball: Color;
    readonly highlight: Color;
    readonly dimmed: Color;
}
/** What the move, rotate and scale gizmos of one TransformControls share: the layout at its `size`, and its colors. */
export interface TransformGizmoStyle {
    layout: TransformGizmoLayout;
    readonly colors: TransformGizmoColors;
}
export declare function createGizmoStyle(): TransformGizmoStyle;
/** Render order of the first handle; guides draw just before it. Above any scene object, as three's gizmo (`Infinity`). */
export declare const GIZMO_RENDER_ORDER: number;
export declare const CENTER_OPACITY = 0.85;
export declare const TRACKBALL_OPACITY = 0.5;
/** Opacity of the inside of plane handles (their border is solid). */
export declare const PLANE_FILL_OPACITY = 0.3;
/** How far dimmed handles turn to the dimmed color (their opacity stays). */
export declare const DIM_AMOUNT = 0.75;
/** CSS pixels around planes and the center that still hit them, ahead of arrows. */
export declare const AREA_HIT_SLOP = 3;
/** Pointer distance in CSS pixels within which a handle can be hovered and pressed. */
export declare const GIZMO_HIT_RADIUS = 8;
/** `|axis . eye|` beyond which an axis's handles fold to its other side, and back (about 5 degrees each way). */
export declare const FOLD_THRESHOLD = 0.087;
/**
 * `|normal . eye|` below which plane handles hide, too close to edge-on to read or grab. Handles show whole or not at all
 * (never dimmed by a fade, which would show less than can be grabbed).
 */
export declare const PLANE_EDGE_ON = 0.25;
/** `|axis . eye|` above which an axis's scale boxes hide, drawn near the pivot (the axis about 14 degrees from the view ray). */
export declare const AXIS_END_ON = 0.97;
/**
 * Foreshortening (sine of the angle between arrow and view ray) below which a move arrow hides, as an offset from where
 * its trimmed length no longer fits its head. Shows whole, as it can be grabbed, or not at all. Below `0` the shader's
 * own fit cut hides the arrow first (it is not hit there either).
 */
export declare const ARROW_FIT_MARGIN = -0.15;
/**
 * Constraint lines while a move or scale runs: half width (the handles' lines'), and CSS pixels from the start pivot where
 * they fade out.
 */
export declare const GUIDE_LINE: {
    readonly halfWidth: 0.5;
    readonly fadeFrom: 160;
    readonly fadeTo: 640;
};
/** Opacity of the inside of the sector a running rotation sweeps (dithered; its edges are solid). */
export declare const GUIDE_SECTOR_OPACITY = 0.2;
/** Outline every gizmo shape has: 1 CSS pixel, black. */
export declare const GIZMO_OUTLINE: {
    readonly outlineWidth: 1;
};
/** Minor radius in CSS pixels under which a ring is drawn whole, not cut to its front half (seen nearly edge-on). */
export declare const RING_CUT_MIN_MINOR = 3;
/**
 * - `normal`: its own color.
 * - `hot`: hovered or dragged, or an axis the hot handle moves along (a plane lights its two axes, the center all three).
 * - `dimmed`: another handle is hot; gray, opacity unchanged.
 */
export type HandleState = 'normal' | 'hot' | 'dimmed';
/** `base` as `state` shows it with `colors`, into `out`. */
export declare function stateColor(base: Color, state: HandleState, colors: TransformGizmoColors, out: Color): Color;
/** Pixel position of `point` in `view`; false when it is not in front of the camera. */
export declare function toScreen(view: TransformRegion, point: Vector3, out: Vector3): boolean;
/** three's handle names: the controls' `axis` while one is hovered or dragged. */
export type TransformHandleName = 'X' | 'Y' | 'Z' | 'E' | 'XY' | 'YZ' | 'XZ' | 'XYZ' | 'XYZE';
/** TransformControls' `show*` switches. */
export interface TransformHandleSwitches {
    readonly showX: boolean;
    readonly showY: boolean;
    readonly showZ: boolean;
    readonly showXY: boolean;
    readonly showYZ: boolean;
    readonly showXZ: boolean;
    readonly showE: boolean;
    readonly showXYZE: boolean;
}
/** Whether `switches` show the handle named `name`: three's rules (`TransformControlsGizmo.updateMatrixWorld`), verbatim. */
export declare function switchedOn(name: TransformHandleName, switches: TransformHandleSwitches): boolean;
/** The view gizmos are projected for: what hit tests need. */
export interface TransformGizmoView extends TransformRegion {
    /** Keeps folds as they are (a drag runs). */
    readonly freezeFolds: boolean;
    readonly switches: TransformHandleSwitches;
}
/** Everything gizmos are drawn for: the view, and the hovered or dragged handle (null for none). */
export interface TransformGizmoFrame extends TransformGizmoView {
    readonly hot: TransformHandle | null;
}
/** What the constraint lines of a running move or scale read from it. */
export interface AxisGuideSource {
    /** The constraint: lines along each axis it names (`x`, `xy`); none for longer names. */
    readonly axis: string;
    /** World position transformed about, at the press. */
    readonly pivot: Vector3;
    /** World directions of the X / Y / Z axes of the drag's space. */
    readonly axes: Readonly<Record<AxisKey, Vector3>>;
}
/**
 * One handle of a transform gizmo: projected for a view by its group (`project`, which hit tests read), then drawn with a
 * state (`draw`). `axes` says what it acts on (`x`, `xy`, `xyz`, `view`, `trackball`), which decides its three name and
 * what lights up with it; `operatorAxis` is the constraint a drag from it follows.
 */
export declare abstract class TransformHandle {
    protected readonly group: TransformGizmoGroup;
    readonly axes: string;
    readonly operatorAxis: string;
    abstract readonly object: Object3D;
    readonly name: TransformHandleName;
    /** Hit only when no other handle is in range (the trackball inside the rotate gizmo). */
    fallback: boolean;
    state: HandleState;
    /** Shows, and can be hit, as last projected. */
    shown: boolean;
    /** Shapes are drawn far to near by this view depth, after lower `layer`s. */
    depth: number;
    layer: number;
    constructor(group: TransformGizmoGroup, axes: string, operatorAxis: string);
    /** Places it for the group's pivot, axes, folds and layout in `view`: what it hits, `shown`, `depth`. */
    abstract project(view: TransformGizmoView): void;
    /** Writes its shapes from the last projection and `state`. */
    abstract draw(): void;
    /** Distance in CSS pixels from (x, y) to it, as last projected; `Infinity` when it cannot be hit. */
    abstract hitTest(x: number, y: number): number;
    /** Sets the render order of each of its shapes. */
    abstract setRenderOrder(order: number): void;
    abstract dispose(): void;
    /** Whether hot handle `hot` of the same group lights this one. */
    litBy(hot: TransformHandle): boolean;
}
/**
 * Base of the move, rotate and scale gizmos: the pivot and axes of the object, folds with hysteresis, handle states and a
 * far-to-near draw order. `layout` projects and draws them for a view. While a drag from one of its handles runs, the
 * group draws its guides (Blender's) under the handles, read from `Source`.
 */
export declare abstract class TransformGizmoGroup<Source = unknown> {
    readonly style: TransformGizmoStyle;
    /** Holds the handles' objects and the guides. */
    readonly object: Object3D<import("three/webgpu").Object3DEventMap>;
    abstract readonly handles: readonly TransformHandle[];
    /** Guides of a running drag from one of its handles. */
    abstract readonly guides: readonly Object3D[];
    /** World position the handles sit at. */
    readonly pivot: Vector3;
    /** Rotation of the handles' axes (identity: world). */
    readonly orientation: Quaternion;
    /** Space of the handles' axes. */
    space: TransformSpace;
    /** World length of one CSS pixel at the pivot, for the last `layout`. */
    pixel: number;
    /** Unit vector from the pivot toward the camera, for the last `layout`. */
    readonly eye: Vector3;
    /** World directions of the X / Y / Z handles. */
    readonly axes: Readonly<Record<AxisKey, Vector3>>;
    /** Side each axis's handles are on (`1` along it, `-1` folded to face the camera). */
    readonly folds: Record<AxisKey, 1 | -1>;
    /** Pivot in CSS pixels, for the last `layout`. */
    readonly pivotPixels: Vector2;
    /** The handles, sorted in place by `_draw`: far to near. */
    private _drawOrder;
    constructor(style: TransformGizmoStyle);
    /** Whether `handle` shows at all in the current `space` (scale hides its axis handles in world space). */
    protected isShown(handle: TransformHandle): boolean;
    /** Adds the handles' objects and the guides to `object`; subclasses call it once they made them. */
    protected adopt(): void;
    /** Draws the guides of `source`, a running drag from one of its handles; null hides them. */
    abstract drawGuides(source: Source | null, view: TransformRegion): void;
    /** Projects and draws every handle for `frame`. */
    layout(frame: TransformGizmoFrame): void;
    /** Places every handle for `view`: axes, folds, what shows and can be hit. Writes no instance data. */
    private _project;
    /** Draws every handle as last projected, `hot` (one of its handles, or null) lighting: states, shapes, draw order. */
    private _draw;
    /**
     * The handle at (x, y) in CSS pixels, as last projected: the nearest within `GIZMO_HIT_RADIUS`, the one drawn on top
     * where they tie (inside both); a fallback only when no other is in range. Null for none.
     */
    handleAt(x: number, y: number): TransformHandle | null;
    /** View depth of `point` (larger is nearer). */
    viewDepth(view: TransformGizmoView, point: Vector3): number;
    /** World point at CSS-pixel offsets `a` / `b` along two of the folded axes. */
    pointOnAxes(first: AxisKey, a: number, second: AxisKey | null, b: number, out: Vector3): Vector3;
    dispose(): void;
}
/**
 * Lines of a running move or scale, read from it every draw: one through the start pivot along each axis of its
 * constraint (`x`, `xy`), and the diagonal a Shift plane move keeps to, fading away from the pivot. Free constraints
 * (the view plane, uniform scale) draw none.
 */
export declare class AxisGuideMesh extends LineMesh {
    private readonly _colors;
    constructor(_colors: TransformGizmoColors);
    /**
     * Draws the lines of `source` for `view`, with the diagonal it keeps to (`diagonal`: the second axis's amount per the
     * first's, 1 or -1; 0 for none); null hides them.
     */
    drawGuide(source: AxisGuideSource | null, { camera, width, height }: TransformRegion, diagonal?: number): void;
}
