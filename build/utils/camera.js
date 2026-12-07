import { Vector3 } from 'three/webgpu';
const _toPoint = new Vector3();
const _forward = new Vector3();
const _cameraPos = new Vector3();
/** World units per CSS pixel at `point`, in a view `height` pixels tall (constant screen size, pick tolerance). */
export function worldPerPixelAt(camera, point, height) {
    if (height <= 0)
        return 0;
    if (camera.isPerspectiveCamera) {
        const perspective = camera;
        camera.getWorldDirection(_forward);
        _cameraPos.setFromMatrixPosition(camera.matrixWorld);
        const depth = Math.max(_toPoint.subVectors(point, _cameraPos).dot(_forward), perspective.near);
        return 2 * depth * Math.tan(perspective.fov * Math.PI / 360) / perspective.zoom / height;
    }
    const orthographic = camera;
    return (orthographic.top - orthographic.bottom) / orthographic.zoom / height;
}
/**
 * Projects a world point to CSS pixels in a view of `width` x `height`; `z` is its NDC depth, -1..1 in front of the camera
 * (a reversed depth, 1 near to 0 far, is turned around to -1..1).
 */
export function projectToPixels(camera, point, width, height, out) {
    out.copy(point).project(camera);
    return out.set((out.x + 1) / 2 * width, (1 - out.y) / 2 * height, camera.reversedDepth ? 1 - 2 * out.z : out.z);
}
