import { BufferGeometry, Node } from 'three/webgpu';
/**
 * How far clip-space `clip` lies in front of the near plane (`< 0` behind it), linear along a segment: `z` in WebGPU's
 * clip space, `z + w` in that of `WebGPURenderer`'s WebGL2 backend, whose near plane is at `z = -w`, and `w - z` on either
 * with a reversed depth buffer, which puts it at `z = w`.
 */
export declare const nearPlaneDistance: import("three/tsl").FnNode<[Node<"vec4"> | import("three/webgpu").Vector4], Node<"float">>;
/**
 * Expands a constant-CSS-size 2D screen-facing quad centered at `worldPos`.
 * `quadRadiusPx` is the quad half-extent in physical pixels (including stroke & AA padding).
 */
export declare function expandScreenQuad(worldPos: Node<'vec3'>, corner: Node<'vec2'>, quadRadiusPx: Node<'float'>): {
    clipPos: import("three/webgpu").VarNode<"vec4", import("three/webgpu").ConstNode<"vec4", import("three/webgpu").Vector4>>;
    localPx: import("three/webgpu").VarNode<"vec2", Node<"vec2">>;
};
/** 2D distance from point `p` to line segment `a`–`b`. */
export declare const sdSegment2D: import("three/tsl").FnNode<[Node<"vec2"> | import("three/webgpu").Vector2, Node<"vec2"> | import("three/webgpu").Vector2, Node<"vec2"> | import("three/webgpu").Vector2], Node<"float">>;
/** Signed 2D distance from point `p` to a circle of radius `r` centered at the origin (`< 0` inside). */
export declare function sdCircle(p: Node<'vec2'>, r: Node<'float'>): Node<'float'>;
/** Antialiased 2D SDF stroke coverage from unsigned distance `dist` and `halfWidth` (both in physical pixels). */
export declare function sdfStroke(dist: Node<'float'>, halfWidth: Node<'float'>): Node<'float'>;
/** Antialiased 2D SDF fill coverage from signed distance `sd` (`< 0` inside) in physical pixels. */
export declare function sdfFill(sd: Node<'float'>): Node<'float'>;
/** Static 4-vertex quad `position = (cornerX, cornerY, 0)` in `[-1, 1]^2`. */
export declare function createQuadBaseGeometry(): BufferGeometry;
