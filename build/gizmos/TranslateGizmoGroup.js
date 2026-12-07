import { ArrowHandle, CenterHandle, PlaneHandle } from './transformHandles.js';
import { AxisGuideMesh, TransformGizmoGroup, } from './transformGizmoShared.js';
import { AXIS_KEYS, PLANE_KEYS } from '../operators/transformShared.js';
/**
 * Move gizmo: X / Y / Z arrows that move along one axis, XY / YZ / XZ squares that move in a plane, and a center (`XYZ`)
 * that moves in the view plane. Keeps a constant size on screen and folds each axis to the side facing the camera. A move
 * running from one of its handles draws lines along its constraint, and the diagonal a Shift plane move keeps to.
 */
export class TranslateGizmoGroup extends TransformGizmoGroup {
    /** X / Y / Z arrows, the center, then the XY / YZ / XZ planes. */
    handles;
    _guide;
    guides;
    constructor(style) {
        super(style);
        this.handles = [
            ...AXIS_KEYS.map(axis => new ArrowHandle(this, axis)),
            new CenterHandle(this),
            ...PLANE_KEYS.map(plane => new PlaneHandle(this, plane)),
        ];
        this._guide = new AxisGuideMesh(style.colors);
        this.guides = [this._guide];
        this.adopt();
    }
    drawGuides(source, view) {
        this._guide.drawGuide(source, view, source?.diagonal ?? 0);
    }
    dispose() {
        this._guide.dispose();
        super.dispose();
    }
}
