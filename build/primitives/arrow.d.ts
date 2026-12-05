import { Camera, Node, Vector3 } from 'three/webgpu';
/** X / Y / Z colors of axes and of the move gizmo's arrows. */
export declare const AXIS_COLORS: {
    readonly x: 16724818;
    readonly y: 9165824;
    readonly z: 2658559;
};
/**
 * Arrow dimensions in pixels: CSS pixels on the CPU, physical pixels in shaders. Shapes passed to the shader functions
 * must be uniform expressions (not attributes): the vertex and fragment stages both read them.
 */
export interface ArrowShape<T = number> {
    /** Half width of the shaft. */
    shaftHalfWidth: T;
    /** Length of the head along the arrow (`0`: headless, both shaft ends rounded). */
    headLength: T;
    /** Half width of the head's base. */
    headHalfWidth: T;
    /** Trim from the start point. */
    startGap?: T;
    /** Trim from the end point (the head's tip moves back by it). */
    endGap?: T;
}
/**
 * How much of an arrow's length shows on screen: the sine of the angle between `start -> end` and the view ray through
 * `start` (camera forward for orthographic cameras). `1` across the view, `0` pointing at or away from the viewer.
 */
export declare function arrowForeshortening(camera: Camera, start: Vector3, end: Vector3): number;
/**
 * Screen-expands the one quad that draws an arrow from clip-space `clipStart` to `clipEnd` (fat-line base geometry
 * `end` / `side`), wide enough for the head plus `paddingPx` (outline). Clips at the near plane and applies
 * the gaps like `expandFatLineClip`, whose `perpW` / `alongW` / `segLen` / `clipW` it returns for `arrowDistance`.
 * Hidden when the trimmed arrow is no longer than its head.
 */
export declare function expandArrowClip(clipStart: Node<'vec4'>, clipEnd: Node<'vec4'>, end: Node<'float'>, side: Node<'float'>, shape: ArrowShape<Node<'float'>>, paddingPx: Node<'float'>): {
    clipPos: Node<"vec4">;
    perpW: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
    alongW: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
    segLen: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
    clipW: import("three/webgpu").VarNode<"float", import("three/webgpu").ConstNode<"float", number>>;
};
/**
 * Signed distance in physical pixels (`< 0` inside) from a fragment of `expandArrowClip` to the arrow: a shaft with a
 * round start cap up to the head's base, then a triangle head whose tip sits at the trimmed end.
 */
export declare function arrowDistance(perpW: Node<'float'>, alongW: Node<'float'>, segLen: Node<'float'>, clipW: Node<'float'>, shape: ArrowShape<Node<'float'>>): Node<'float'>;
/**
 * CPU `arrowDistance`: signed distance in CSS pixels from screen point (`x`, `y`) to an arrow drawn from screen `start`
 * to `end`; `Infinity` where the shader hides it (trimmed length no longer than the head).
 */
export declare function arrowScreenDistance(x: number, y: number, start: {
    readonly x: number;
    readonly y: number;
}, end: {
    readonly x: number;
    readonly y: number;
}, shape: ArrowShape): number;
