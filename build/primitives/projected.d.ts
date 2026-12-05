import { Node, Quaternion, Vector2, Vector3 } from 'three/webgpu';
import type { ViewCamera } from '../utils/camera.js';
/** A circle's image on screen in CSS pixels (y down): an ellipse, and where the circle's center lands. */
export declare class ScreenEllipse {
    /** Center of the ellipse; under perspective not the image of the circle's center. */
    readonly center: Vector2;
    /** Semi-axes, `x >= y`, `x` along `angle`. `y` is 0 for a circle seen edge-on. */
    readonly radii: Vector2;
    /** Angle in radians of the major axis from screen +x (y down: clockwise on screen). */
    angle: number;
    /** Image of the circle's 3D center: where the edges of an arc's sector meet. */
    readonly origin: Vector2;
    /** A screen circle of radius `r` centered at (`x`, `y`). */
    setCircle(x: number, y: number, r: number): this;
}
/**
 * A line across an ellipse that keeps one side of it (a half ring): from `start` to `end`, both on the ellipse, keeping
 * the side `normal` points to. A zero `normal` keeps the whole ellipse.
 */
export declare class ScreenCut {
    readonly start: Vector2;
    readonly end: Vector2;
    readonly normal: Vector2;
}
/**
 * The part of an ellipse a 3D circular sector covers on screen: lines stay lines, so it is the ellipse cut by the edges
 * from the image of the circle's center (`ScreenEllipse.origin`) to the images of the arc's ends, `start` and `end`.
 */
export declare class ScreenSector {
    readonly start: Vector2;
    readonly end: Vector2;
    /** Unit normals of the edges, pointing into the sector. */
    readonly startNormal: Vector2;
    readonly endNormal: Vector2;
    /** Spans more than half a turn: inside either edge rather than both. */
    wide: boolean;
    /** The whole ellipse: a full turn or more. */
    full: boolean;
    /**
     * The sector seen from `origin` turning from the edge to `start` to the edge to `end`, toward increasing (`sweep` 1) or
     * decreasing (-1) screen angle `atan2(y, x)`; `full` covers the whole ellipse.
     */
    set(origin: Vector2, start: Vector2, end: Vector2, sweep: 1 | -1, full: boolean): this;
}
/**
 * Exact image of the 3D circle at `center` spanned by orthonormal `u` / `v` with `radius`, in CSS pixels of a `width` x
 * `height` view: the circle is the unit circle mapped by a homography, so its image is the conic whose dual is that
 * homography applied to the unit circle's dual (no inverse, so a circle seen edge-on degrades to a segment). False when
 * part of the circle lies behind the camera (no ellipse on screen).
 */
export declare function projectCircle(camera: ViewCamera, center: Vector3, u: Vector3, v: Vector3, radius: number, width: number, height: number, out: ScreenEllipse): boolean;
/**
 * Image of the 3D segment from `point - direction * length` to `point + direction * length` in CSS pixels of a `width` x
 * `height` view, cut where it passes behind the camera's near plane. False when none of it is in front.
 */
export declare function projectLine(camera: ViewCamera, point: Vector3, direction: Vector3, length: number, width: number, height: number, outStart: Vector2, outEnd: Vector2): boolean;
/** Unit vector from `point` toward the camera: to its position, or its backward direction when orthographic. */
export declare function eyeDirection(camera: ViewCamera, point: Vector3, out: Vector3): Vector3;
/**
 * Cut of the circle at `center` around unit `axis` with `radius` that keeps its half facing the camera (a rotate ring):
 * the diameter across the view, `center +- radius * normalize(axis x eye)`, exact under perspective because lines stay
 * lines. Seen face-on (`|axis x eye| < minSine`) the whole circle faces the camera and `out.normal` is zero.
 */
export declare function frontHalfCut(camera: ViewCamera, center: Vector3, axis: Vector3, radius: number, width: number, height: number, out: ScreenCut, minSine?: number): ScreenCut;
/** CSS-pixel corners of the 3D quad `corners` in a `width` x `height` view; false when one lies behind the camera. */
export declare function projectQuad(camera: ViewCamera, corners: readonly Vector3[], width: number, height: number, out: readonly Vector2[]): boolean;
/**
 * Corners (`projectBox`) of each face of a box, -X, +X, -Y, +Y, -Z, +Z, in one order for both faces of an axis:
 * counterclockwise around the axis (seen from its + side).
 */
export declare const BOX_FACES: readonly [readonly [0, 2, 6, 4], readonly [1, 3, 7, 5], readonly [0, 4, 5, 1], readonly [2, 6, 7, 3], readonly [0, 1, 3, 2], readonly [4, 5, 7, 6]];
/**
 * CSS-pixel images of the eight corners of the cube at `center` turned by `orientation`, `halfSize` from its center to
 * each face, in a `width` x `height` view: corner `i` lies on the + side of the cube's X / Y / Z axis where bit 0 / 1 / 2
 * of `i` is set. False when one lies behind the camera.
 */
export declare function projectBox(camera: ViewCamera, center: Vector3, orientation: Quaternion, halfSize: number, width: number, height: number, out: readonly Vector2[]): boolean;
/**
 * Signed distance from local point (`x`, `y`) to the axis-aligned ellipse with semi-axes `a`, `b` (`< 0` inside):
 * three fixed-point steps toward the nearest point along the evolute (Chatfield's trig-free iteration), exact for
 * circles; a flat ellipse is measured as its major axis.
 */
export declare function sdEllipseCpu(x: number, y: number, a: number, b: number): number;
/** Signed distance in CSS pixels from screen point (`x`, `y`) to `ellipse` (`< 0` inside). */
export declare function ellipseDistance(x: number, y: number, ellipse: ScreenEllipse): number;
/**
 * Distance in CSS pixels from screen point (`x`, `y`) to the outline of `ellipse`, minus `halfWidth` (a ring's signed
 * distance); with a `cut`, to the kept side only, with round ends at the cut. Behind the cut it is the nearest end or,
 * if nearer, the cut plus `cutHeight` (at most the true distance, exact for a ring seen edge-on: a line from either side).
 */
export declare function ringDistance(x: number, y: number, ellipse: ScreenEllipse, halfWidth: number, cut?: ScreenCut): number;
/** How far in CSS pixels the side of `ellipse` that `cut` keeps rises over the cut's line: its support minus the cut's. */
export declare function cutHeight(ellipse: ScreenEllipse, cut: ScreenCut): number;
/** Distance in CSS pixels from screen point (`px`, `py`) to the segment from (`ax`, `ay`) to (`bx`, `by`). */
export declare function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number;
/** Signed distance in CSS pixels from screen point (`x`, `y`) to the part of `ellipse` that `sector` covers (`< 0` inside). */
export declare function sectorDistance(x: number, y: number, ellipse: ScreenEllipse, sector: ScreenSector): number;
/**
 * Signed distance in CSS pixels from screen point (`x`, `y`) to the convex quad `corners` in either winding (`< 0`
 * inside): inside, the point is on the same side of all four edges (on one edge's line, three).
 */
export declare function quadDistance(x: number, y: number, corners: readonly Vector2[]): number;
/**
 * Signed distance in CSS pixels from screen point (`x`, `y`) to the image of a box from its `projectBox` `corners`
 * (`< 0` inside): to the union of its faces, the faces turned away included, so it needs no facing.
 */
export declare function boxDistance(x: number, y: number, corners: readonly Vector2[]): number;
/** Shader `sdEllipseCpu`: signed distance from local point `p` to the axis-aligned ellipse with semi-axes `radii`. */
export declare const sdEllipse: import("three/tsl").FnNode<[Node<"vec2"> | Vector2, Node<"vec2"> | Vector2], import("three/webgpu").VarNode<"float", Node<"float">>>;
/** Shader `quadDistance`: signed distance from `p` to the convex quad `a`, `b`, `c`, `d` in either winding. */
export declare const sdConvexQuad: import("three/tsl").FnNode<[Node<"vec2"> | Vector2, Node<"vec2"> | Vector2, Node<"vec2"> | Vector2, Node<"vec2"> | Vector2, Node<"vec2"> | Vector2], Node<"float">>;
