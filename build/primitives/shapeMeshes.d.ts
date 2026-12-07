import { BufferGeometry, Color, ColorRepresentation, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, Node, Quaternion, Vector2, Vector3 } from 'three/webgpu';
import { ArrowShape } from './arrow.js';
import { ScreenCut, ScreenEllipse, ScreenSector } from './projected.js';
export interface ShapeMeshOptions {
    /** Outline width in CSS pixels (default `0`). */
    outlineWidth?: number;
    /** Outline color (default black). */
    outlineColor?: ColorRepresentation;
}
/**
 * Instanced screen-space SDF shapes drawn in one call on top of the scene, with an optional outline. Sizes
 * are in CSS pixels and read every draw; instance data is in world space (identity object matrix, never culled).
 */
export declare abstract class ShapeMesh extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
    /** Outline width in CSS pixels. */
    outlineWidth: number;
    readonly outlineColor: Color;
    /** CSS width of the view it is drawn for, which the target's viewport shows at any resolution. Set before it draws. */
    viewWidth: number;
    /** Physical pixels per CSS pixel of the target being drawn. */
    protected readonly pixelRatio: Node<'float'>;
    protected readonly outlinePx: Node<'float'>;
    protected readonly outlineColorNode: Node<'vec3'>;
    constructor(geometry: BufferGeometry, count: number, name: string, options: ShapeMeshOptions);
    /** Billboard geometry would hit near the origin: shapes are hit-tested in screen space instead. */
    raycast(): void;
    protected cssUniform(read: () => number): Node<'float'>;
    protected instanceAttribute(name: string, itemSize: number): InstancedBufferAttribute;
    dispose(): void;
}
export interface ArrowMeshOptions extends ShapeMeshOptions, Partial<ArrowShape> {
}
/** `count` arrows (`arrowDistance`) sharing one shape; each has world start / end and a color. */
export declare class ArrowMesh extends ShapeMesh {
    /** Shape in CSS pixels, read every draw. Headless by default. */
    readonly shape: Required<ArrowShape>;
    private readonly _start;
    private readonly _end;
    private readonly _color;
    constructor(count: number, options?: ArrowMeshOptions);
    setArrow(index: number, start: Vector3, end: Vector3, color: Color, alpha?: number): void;
}
export interface DiscMeshOptions extends ShapeMeshOptions {
    /** Radius in CSS pixels (default `7`). */
    radius?: number;
}
/** `count` screen-facing discs (`sdCircle`) sharing one radius; each has a world center and a color. */
export declare class DiscMesh extends ShapeMesh {
    /** Radius in CSS pixels. */
    radius: number;
    private readonly _center;
    private readonly _color;
    constructor(count: number, options?: DiscMeshOptions);
    setDisc(index: number, center: Vector3, color: Color, alpha?: number): void;
}
/**
 * Screen-space shapes: instance data in CSS pixels, projected on the CPU for one view and written before it
 * draws, so hit tests read the same numbers. Drawn on top, without depth.
 */
declare abstract class ScreenShapeMesh extends ShapeMesh {
    constructor(count: number, name: string, options: ShapeMeshOptions);
}
export interface RingMeshOptions extends ShapeMeshOptions {
    /** Half width of the stroke in CSS pixels (default `1`). */
    halfWidth?: number;
}
/**
 * `count` rings on screen: the outline of a `ScreenEllipse`, whole or on one side of a `ScreenCut` (round ends there),
 * each with a color. `ringDistance` measures the same shape, `cutHeight` included.
 */
export declare class RingMesh extends ScreenShapeMesh {
    /** Half width of the stroke in CSS pixels. */
    halfWidth: number;
    private readonly _ellipse;
    private readonly _frame;
    private readonly _cut;
    private readonly _color;
    constructor(count: number, options?: RingMeshOptions);
    /** Writes ring `index`: `ellipse`'s outline, the side of `cut` it keeps (whole without one), `color` and `alpha`. */
    setRing(index: number, ellipse: ScreenEllipse, color: Color, alpha?: number, cut?: ScreenCut): void;
}
export interface QuadMeshOptions extends ShapeMeshOptions {
    /** Opacity of the inside, within the border (default `0.3`); dithered with `DITHERED_FILLS`. */
    fillOpacity?: number;
    /** Width of the solid border along the edges in CSS pixels (default `1`). */
    borderWidth?: number;
}
/** `count` convex quads on screen (four corners each, either winding): a solid border, a translucent inside, a color each. */
export declare class QuadMesh extends ScreenShapeMesh {
    fillOpacity: number;
    /** Border width in CSS pixels. */
    borderWidth: number;
    private readonly _cornersA;
    private readonly _cornersB;
    private readonly _color;
    constructor(count: number, options?: QuadMeshOptions);
    /** Writes quad `index`: four screen `corners` in CSS pixels (`quadDistance` measures the same shape), `color`, `alpha`. */
    setQuad(index: number, corners: readonly Vector2[], color: Color, alpha?: number): void;
}
export interface LineMeshOptions extends ShapeMeshOptions {
    /** Half width of the stroke in CSS pixels (default `1`). */
    halfWidth?: number;
    /** CSS pixels from each line's fade center where it starts fading out, and where it is gone (default: no fade). */
    fadeFrom?: number;
    fadeTo?: number;
}
/**
 * `count` segments on screen with round ends, a color each, fading out between `fadeFrom` and `fadeTo` CSS pixels from
 * a fade center each (constraint guides through a pivot). `segmentDistance` measures the same shape.
 */
export declare class LineMesh extends ScreenShapeMesh {
    /** Half width of the stroke in CSS pixels. */
    halfWidth: number;
    fadeFrom: number;
    fadeTo: number;
    private readonly _segment;
    private readonly _fadeCenter;
    private readonly _color;
    constructor(count: number, options?: LineMeshOptions);
    /** Writes segment `index` from `start` to `end` (CSS pixels), fading around `fadeCenter`, with `color` and `alpha`. */
    setLine(index: number, start: Vector2, end: Vector2, fadeCenter: Vector2, color: Color, alpha?: number): void;
}
export interface SectorMeshOptions extends ShapeMeshOptions {
    /** Opacity of the inside, within the border (default `0.3`); dithered with `DITHERED_FILLS`. */
    fillOpacity?: number;
    /** Width of the solid border along the arc and both edges in CSS pixels (default `1`). */
    borderWidth?: number;
}
/**
 * `count` sectors of ellipses on screen (`ScreenSector`: the image of a 3D circular sector, the swept angle of a rotation):
 * a solid border along the arc and both edges, a translucent inside, a color each. `sectorDistance` measures the same
 * shape.
 */
export declare class SectorMesh extends ScreenShapeMesh {
    fillOpacity: number;
    /** Border width in CSS pixels. */
    borderWidth: number;
    private readonly _ellipse;
    private readonly _frame;
    private readonly _normals;
    private readonly _span;
    private readonly _color;
    constructor(count: number, options?: SectorMeshOptions);
    /** Writes sector `index`: the part of `ellipse` that `sector` covers, `color` and `alpha`. */
    setSector(index: number, ellipse: ScreenEllipse, sector: ScreenSector, color: Color, alpha?: number): void;
}
export type BoxMeshOptions = ShapeMeshOptions;
/**
 * `count` cubes in world space, each with a center, orientation, half size and color: solid faces, the edges where the
 * faces turned to the camera meet in the outline color and width, and the outline around the cube's image.
 * The vertex stage projects the corners and keeps the face of each axis turned to the camera; the fragment stage measures
 * them on screen, anti-aliased like the other shapes (`projectBox` and `boxDistance` measure the same image). Drawn on
 * top, without depth.
 */
export declare class BoxMesh extends ShapeMesh {
    private readonly _center;
    private readonly _axisX;
    private readonly _axisY;
    private readonly _color;
    constructor(count: number, options?: BoxMeshOptions);
    /** Writes cube `index`: `center`, turned by `orientation`, `halfSize` from its center to each face, `color`, `alpha`. */
    setBox(index: number, center: Vector3, orientation: Quaternion, halfSize: number, color: Color, alpha?: number): void;
}
export {};
