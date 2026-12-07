import { Node } from 'three/webgpu';
/**
 * Opacity of a translucent gizmo fill: 0 or 1 per pixel so that the share of kept pixels is `opacity`
 * (16 levels). Only fill opacity goes through it, never anti-aliased edge coverage.
 */
export declare function ditherAlpha(opacity: Node<'float'>): Node<'float'>;
