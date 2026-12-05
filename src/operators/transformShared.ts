/** Orientation of the gizmo and of the move and rotate axes: world axes, or the object's. Scale operates along local axes. */
export type TransformSpace = 'world' | 'local'

export type AxisKey = 'x' | 'y' | 'z'
export const AXIS_KEYS: readonly AxisKey[] = ['x', 'y', 'z']
export type PlaneKey = 'xy' | 'yz' | 'xz'
export const PLANE_KEYS: readonly PlaneKey[] = ['xy', 'yz', 'xz']
/** The axis normal to each plane (which also colors its handle). */
export const PLANE_NORMALS: Readonly<Record<PlaneKey, AxisKey>> = {xy: 'z', yz: 'x', xz: 'y'}
