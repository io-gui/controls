import { Vector3 } from 'three/webgpu';
export const AXIS_KEYS = ['x', 'y', 'z'];
export const PLANE_KEYS = ['xy', 'yz', 'xz'];
/** The axis normal to each plane (which also colors its handle). */
export const PLANE_NORMALS = { xy: 'z', yz: 'x', xz: 'y' };
/** Unit vector of each axis. */
export const UNIT_AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
