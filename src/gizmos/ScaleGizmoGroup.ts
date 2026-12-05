import { Object3D } from 'three/webgpu'
import { BoxHandle } from './transformHandles.js'
import {
  AxisGuideMesh,
  AxisGuideSource,
  TransformGizmoGroup,
  TransformGizmoStyle,
  TransformGuideView,
  TransformHandle,
} from './transformGizmoShared.js'
import { AXIS_KEYS, PLANE_KEYS, PLANE_NORMALS } from '../operators/transformShared.js'

/**
 * Scale gizmo: cubes, no lines, along the axes of the gizmo's space. X / Y / Z cubes on the axes; XY / YZ / XZ cubes at
 * the far corner of the rectangle their plane's two axis cubes span with the pivot; and a light-gray cube stacked flush
 * past each axis cube for uniform scale (`XYZ`). Scaling is always along the object's axes, so in world space only the
 * uniform cubes show. Folds like the move gizmo. A scale running from one of its cubes draws lines along its axes.
 */
export class ScaleGizmoGroup extends TransformGizmoGroup<AxisGuideSource> {
  /** X / Y / Z cubes, the XY / YZ / XZ cubes, then the three uniform cubes. */
  readonly handles: readonly TransformHandle[]
  private readonly _guide: AxisGuideMesh
  readonly guides: readonly Object3D[]

  constructor(style: TransformGizmoStyle) {
    super(style)
    const {colors} = style
    this.handles = [
      ...AXIS_KEYS.map(axis => new BoxHandle(this, axis, axis, axis, 0, colors[axis])),
      ...PLANE_KEYS.map(plane => new BoxHandle(this, plane, plane, plane, 0, colors[PLANE_NORMALS[plane]])),
      ...AXIS_KEYS.map(axis => new BoxHandle(this, 'xyz', 'uniform', axis, 1, colors.uniform)),
    ]
    this._guide = new AxisGuideMesh(colors)
    this.guides = [this._guide]
    this.adopt()
  }

  protected override isShown(handle: TransformHandle) {
    return this.space === 'local' || handle.axes === 'xyz'
  }

  drawGuides(source: AxisGuideSource | null, view: TransformGuideView) {
    this._guide.drawGuide(source, view)
  }

  override dispose() {
    this._guide.dispose()
    super.dispose()
  }
}
