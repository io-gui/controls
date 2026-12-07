import { Ray, Vector3 } from 'three/webgpu';
import type { ViewCamera } from '../utils/camera.js';
/** Orientation of the gizmo and of the move and rotate axes: world axes, or the object's. Scale operates along local axes. */
export type TransformSpace = 'world' | 'local';
export type AxisKey = 'x' | 'y' | 'z';
export declare const AXIS_KEYS: readonly AxisKey[];
export type PlaneKey = 'xy' | 'yz' | 'xz';
export declare const PLANE_KEYS: readonly PlaneKey[];
/** The axis normal to each plane (which also colors its handle). */
export declare const PLANE_NORMALS: Readonly<Record<PlaneKey, AxisKey>>;
/** Unit vector of each axis. */
export declare const UNIT_AXES: Readonly<Record<AxisKey, Vector3>>;
/** Camera and region gizmos draw and drags run in. */
export interface TransformRegion {
    readonly camera: ViewCamera;
    /** CSS pixels. */
    readonly width: number;
    readonly height: number;
}
/** The pointer a drag follows: CSS pixels in the region (y down), its world ray, and the modifiers drags read. */
export interface TransformPointer {
    readonly x: number;
    readonly y: number;
    readonly ray: Ray;
    /** The action key (Cmd on macOS, else Ctrl): inverts snapping. */
    readonly actionKey: boolean;
    /** Keeps a plane move on a diagonal; scales a plane's axes by one factor. */
    readonly shift: boolean;
}
