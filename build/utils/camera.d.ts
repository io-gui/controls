import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three/webgpu';
export type ViewCamera = PerspectiveCamera | OrthographicCamera;
/** World units per CSS pixel at `point`, in a view `height` pixels tall (constant screen size, pick tolerance). */
export declare function worldPerPixelAt(camera: ViewCamera, point: Vector3, height: number): number;
/**
 * Projects a world point to CSS pixels in a view of `width` x `height`; `z` is its NDC depth, -1..1 in front of the camera
 * (a reversed depth, 1 near to 0 far, is turned around to -1..1).
 */
export declare function projectToPixels(camera: ViewCamera, point: Vector3, width: number, height: number, out: Vector3): Vector3;
