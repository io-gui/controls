import { BufferGeometry, Node } from 'three/webgpu';
export interface FatLineOptions {
    /** Inward trim from endpoint A in physical screen pixels when endpoint A is in front of the camera. */
    startGapPx?: Node<'float'>;
    /** Inward trim from endpoint B in physical screen pixels when endpoint B is in front of the camera. */
    endGapPx?: Node<'float'>;
}
/**
 * Screen-expands a segment given clip-space endpoints `rawClipA` and `rawClipB`, cut at the near plane.
 * Returns `{clipPos, perpW, alongW, segLen, clipW}`: `perpW` / `alongW` are weighted by the vertex's `clipW`, so dividing
 * the interpolated values by the interpolated `clipW` yields exact screen-space coordinates; `segLen` is the trimmed
 * length in physical pixels.
 */
export declare function expandFatLineClip(rawClipA: Node<'vec4'>, rawClipB: Node<'vec4'>, end: Node<'float'>, side: Node<'float'>, lineWidthPx: Node<'float'>, options?: FatLineOptions): {
    clipPos: import("three/webgpu").VarNode<"vec4", import("three/webgpu").ConstNode<"vec4", import("three/webgpu").Vector4>>;
    perpW: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
    alongW: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
    segLen: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
    clipW: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
};
export type Segment3D = readonly [a: readonly [number, number, number], b: readonly [number, number, number]];
/**
 * Static fat-line base geometry for `segments`:
 * - `position`: `(end: 0|1, side: -1|1, segIndex)`
 * - `aLocalA`: endpoint A `(x, y, z)`
 * - `aLocalB`: endpoint B `(x, y, z)`
 */
export declare function createFatLineBaseGeometry(segments: readonly Segment3D[]): BufferGeometry;
