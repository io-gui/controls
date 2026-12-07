import { Controls, Matrix4, Object3D, Quaternion, Ray, Raycaster, Vector2, Vector3, Vector4, } from 'three/webgpu';
import { holdsActionKey } from './utils/actionKey.js';
import { RotateGizmoGroup } from './gizmos/RotateGizmoGroup.js';
import { ScaleGizmoGroup } from './gizmos/ScaleGizmoGroup.js';
import { TranslateGizmoGroup } from './gizmos/TranslateGizmoGroup.js';
import { createGizmoStyle, gizmoLayout, } from './gizmos/transformGizmoShared.js';
import { RotateOperator } from './operators/RotateOperator.js';
import { ScaleOperator } from './operators/ScaleOperator.js';
import { TranslateOperator } from './operators/TranslateOperator.js';
const MODES = ['translate', 'rotate', 'scale'];
const _raycaster = new Raycaster();
const _ndc = new Vector2();
const _scale = new Vector3();
const _parentInverse = new Matrix4();
const _viewport = new Vector4();
const _changeEvent = { type: 'change' };
const _objectChangeEvent = { type: 'objectChange' };
const _mouseDownEvent = { type: 'mouseDown', mode: 'translate' };
const _mouseUpEvent = { type: 'mouseUp', mode: 'translate' };
/** three's `defineProperty`: an accessor on `controls` that dispatches `<name>-changed` and `change` on a new value. */
function defineProperty(controls, name, defaultValue) {
    const dispatcher = controls;
    let value = defaultValue;
    Object.defineProperty(controls, name, {
        get: () => value !== undefined ? value : defaultValue,
        set: (next) => {
            if (value === next)
                return;
            value = next;
            dispatcher.dispatchEvent({ type: `${name}-changed`, value: next });
            dispatcher.dispatchEvent(_changeEvent);
        },
    });
}
/** A read-only accessor on `controls` for `vector`, which it updates in place: assigning one throws. */
function defineReadonlyProperty(controls, name, vector) {
    Object.defineProperty(controls, name, { get: () => vector });
}
/**
 * Drop-in replacement for three's `TransformControls` (r187), drawn and dragged with io's transform gizmos: add
 * `getHelper()` to the scene rendered by a `WebGPURenderer`. Handles keep a constant size in CSS pixels and are hit on
 * screen; a drag reads the snaps and modifiers live (the action key inverts snapping, Shift constrains); Escape, the right
 * button and a lost pointer cancel it.
 */
export class TransformControls extends Controls {
    /**
     * The viewport rectangle in CSS pixels, origin at the lower left of the element: set it when the renderer draws to a
     * sub-rect, so the gizmo lays out and pointers map in it. Null: the whole element.
     */
    viewport = null;
    _root;
    _style = createGizmoStyle();
    /** `size` the style's layout is at. */
    _layoutSize = 1;
    _groups;
    _rotateOperator;
    _operators;
    /** The running drag, and its mode; null between drags. */
    _operator = null;
    _dragMode = 'translate';
    /** The hovered or dragged handle, while `axis` names it. */
    _hot = null;
    /** What the gizmo is laid out and hit for: the region (camera, CSS size), the switches and the lit handle. */
    _frame;
    /** The last pointer in CSS pixels in the region, its ray and its modifiers. */
    _pointer = { x: 0, y: 0, ray: new Ray(), actionKey: false, shift: false };
    _domPointer = { x: 0, y: 0, button: 0 };
    // Read-only accessors' values, updated in place.
    _worldPosition = new Vector3();
    _worldPositionStart = new Vector3();
    _worldQuaternion = new Quaternion();
    _worldQuaternionStart = new Quaternion();
    _cameraPosition = new Vector3();
    _cameraQuaternion = new Quaternion();
    _pointStart = new Vector3();
    _pointEnd = new Vector3();
    _rotationAxis = new Vector3();
    _eye = new Vector3();
    constructor(camera, domElement = null) {
        super(undefined, domElement);
        const style = this._style;
        this._root = new TransformControlsRoot(this, () => this._update());
        this._groups = { translate: new TranslateGizmoGroup(style), rotate: new RotateGizmoGroup(style), scale: new ScaleGizmoGroup(style) };
        for (const mode of MODES)
            this._root.add(this._groups[mode].object);
        this._rotateOperator = new RotateOperator(style);
        this._operators = { translate: new TranslateOperator(), rotate: this._rotateOperator, scale: new ScaleOperator() };
        this._frame = { camera: camera, width: 0, height: 0, freezeFolds: false, switches: this, hot: null };
        defineProperty(this, 'camera', camera);
        defineProperty(this, 'object', undefined);
        defineProperty(this, 'enabled', true);
        defineProperty(this, 'axis', null);
        defineProperty(this, 'mode', 'translate');
        defineProperty(this, 'translationSnap', null);
        defineProperty(this, 'rotationSnap', null);
        defineProperty(this, 'scaleSnap', null);
        defineProperty(this, 'space', 'world');
        defineProperty(this, 'size', 1);
        defineProperty(this, 'dragging', false);
        defineProperty(this, 'showX', true);
        defineProperty(this, 'showY', true);
        defineProperty(this, 'showZ', true);
        defineProperty(this, 'showXY', true);
        defineProperty(this, 'showYZ', true);
        defineProperty(this, 'showXZ', true);
        defineProperty(this, 'showXYZE', true);
        defineProperty(this, 'showE', true);
        defineProperty(this, 'minX', -Infinity);
        defineProperty(this, 'maxX', Infinity);
        defineProperty(this, 'minY', -Infinity);
        defineProperty(this, 'maxY', Infinity);
        defineProperty(this, 'minZ', -Infinity);
        defineProperty(this, 'maxZ', Infinity);
        defineReadonlyProperty(this, 'worldPosition', this._worldPosition);
        defineReadonlyProperty(this, 'worldPositionStart', this._worldPositionStart);
        defineReadonlyProperty(this, 'worldQuaternion', this._worldQuaternion);
        defineReadonlyProperty(this, 'worldQuaternionStart', this._worldQuaternionStart);
        defineReadonlyProperty(this, 'cameraPosition', this._cameraPosition);
        defineReadonlyProperty(this, 'cameraQuaternion', this._cameraQuaternion);
        defineReadonlyProperty(this, 'pointStart', this._pointStart);
        defineReadonlyProperty(this, 'pointEnd', this._pointEnd);
        defineReadonlyProperty(this, 'rotationAxis', this._rotationAxis);
        defineProperty(this, 'rotationAngle', 0);
        defineReadonlyProperty(this, 'eye', this._eye);
        if (domElement !== null)
            this.connect(domElement);
        debug: {
            // Shapes fill the target's viewport as they fill the region: they misalign where the proportions differ.
            let warned = false;
            const checkProportions = (renderer, _scene, camera) => {
                if (warned || camera !== this.camera)
                    return;
                const target = renderer.getRenderTarget();
                if (target !== null)
                    _viewport.copy(target.viewport);
                else
                    renderer.getViewport(_viewport);
                const { width, height } = this._frame;
                const pixelRatio = _viewport.z / width;
                // Both sizes are rounded.
                if (Math.abs(_viewport.w - height * pixelRatio) <= 2 * Math.max(1, pixelRatio))
                    return;
                warned = true;
                console.warn(`TransformControls: the renderer draws ${_viewport.z}x${_viewport.w} pixels where the controls lay out ` +
                    `${width}x${height}; give \`viewport\` or the element the renderer's proportions, or handles and hits misalign.`);
            };
            this._root.traverse(child => {
                if (child.isMesh)
                    child.onBeforeRender = checkProportions;
            });
        }
    }
    connect(element) {
        super.connect(element);
        const target = element;
        target.addEventListener('pointerdown', this._onPointerDown);
        target.addEventListener('pointermove', this._onPointerHover);
        target.addEventListener('pointerup', this._onPointerUp);
        target.style.touchAction = 'none';
    }
    disconnect() {
        const element = this.domElement;
        if (element === null)
            return;
        element.removeEventListener('pointerdown', this._onPointerDown);
        element.removeEventListener('pointermove', this._onPointerHover);
        element.removeEventListener('pointermove', this._onPointerMove);
        element.removeEventListener('pointerup', this._onPointerUp);
        element.removeEventListener('contextmenu', this._onContextMenu);
        this._unlistenDrag(element);
        element.style.touchAction = '';
    }
    /** The helper to add to the scene: it shows and lays out the gizmo as it renders. */
    getHelper() {
        return this._root;
    }
    /**
     * Lays the helper out for `camera` (the helper does as it renders): three's bookkeeping (`worldPosition`, `eye`, ...),
     * then the current mode's gizmo, hidden with no object or no region (no `domElement` and no `viewport`).
     */
    _update() {
        const object = this.object;
        const camera = this.camera;
        if (object !== undefined) {
            object.updateMatrixWorld();
            if (object.parent === null)
                console.error('TransformControls: The attached 3D object must be a part of the scene graph.');
            object.matrixWorld.decompose(this._worldPosition, this._worldQuaternion, _scale);
        }
        camera.updateMatrixWorld();
        camera.matrixWorld.decompose(this._cameraPosition, this._cameraQuaternion, _scale);
        if (camera.isOrthographicCamera)
            camera.getWorldDirection(this._eye).negate();
        else
            this._eye.copy(this._cameraPosition).sub(this._worldPosition).normalize();
        this._layout(object !== undefined);
    }
    pointerHover(pointer) {
        if (this.object === undefined || this.dragging)
            return;
        this._update();
        if (pointer !== null)
            this._setPointer(pointer);
        const group = this._groups[this.mode];
        const handle = group.object.visible ? group.handleAt(this._pointer.x, this._pointer.y) : null;
        this._hot = handle;
        this.axis = handle !== null ? handle.name : null;
    }
    pointerDown(pointer) {
        const object = this.object;
        if (object === undefined || this.dragging || (pointer !== null && pointer.button !== 0) || this.axis === null)
            return;
        this._update();
        if (pointer !== null)
            this._setPointer(pointer);
        const mode = this.mode;
        const group = this._groups[mode];
        const handle = this._hotHandle(group);
        if (handle === null || !group.object.visible)
            return;
        const operator = this._operators[mode];
        operator.start(object, handle.operatorAxis, this.space, this._frame, this._pointer, this._snapSetting(mode));
        this._operator = operator;
        this._dragMode = mode;
        this._worldPositionStart.copy(this._worldPosition);
        this._worldQuaternionStart.copy(this._worldQuaternion);
        this._pointStart.copy(operator.pointStart);
        this._pointEnd.copy(operator.pointEnd);
        this.dragging = true;
        _mouseDownEvent.mode = mode;
        this.dispatchEvent(_mouseDownEvent);
    }
    pointerMove(pointer) {
        if (this._operator === null || this.axis === null || !this.dragging || (pointer !== null && pointer.button !== -1))
            return;
        if (pointer !== null) {
            this._readRegion();
            this._setPointer(pointer);
        }
        this._drag();
    }
    pointerUp(pointer) {
        if (pointer !== null && pointer.button !== 0)
            return;
        this._stopDrag();
        if (this.dragging && this.axis !== null) {
            _mouseUpEvent.mode = this.mode;
            this.dispatchEvent(_mouseUpEvent);
        }
        this.dragging = false;
        this.axis = null;
    }
    dispose() {
        this.disconnect();
        for (const mode of MODES)
            this._groups[mode].dispose();
        this._root.dispose();
    }
    /** Transforms `object` and shows the helper. */
    attach(object) {
        if (object !== this.object)
            this._stopDrag();
        this.object = object;
        this._root.visible = true;
        return this;
    }
    /** Releases the object and hides the helper. */
    detach() {
        this._stopDrag();
        this.object = undefined;
        this.axis = null;
        this._root.visible = false;
        return this;
    }
    /** While dragging: restores the object's values at the press (`change`, `objectChange`) and drags on from the pointer. */
    reset() {
        const operator = this._operator;
        if (!this.enabled || !this.dragging || operator === null)
            return;
        operator.restore();
        this.dispatchEvent(_changeEvent);
        this.dispatchEvent(_objectChangeEvent);
        this._readRegion();
        operator.start(this.object, operator.axis, this.space, this._frame, this._pointer, this._snapSetting(this._dragMode));
        this._pointStart.copy(operator.pointStart);
        this._pointEnd.copy(operator.pointEnd);
    }
    /** The raycaster set from the camera and the last pointer, shared by all instances. Hits are tested on screen, not with it. */
    getRaycaster() {
        return _raycaster;
    }
    getMode() {
        return this.mode;
    }
    setMode(mode) {
        this.mode = mode;
    }
    setTranslationSnap(translationSnap) {
        this.translationSnap = translationSnap;
    }
    /** In radians. */
    setRotationSnap(rotationSnap) {
        this.rotationSnap = rotationSnap;
    }
    setScaleSnap(scaleSnap) {
        this.scaleSnap = scaleSnap;
    }
    setSize(size) {
        this.size = size;
    }
    setSpace(space) {
        this.space = space;
    }
    /** Sets the X / Y / Z handle colors and the hovered or dragged handle's (`active`), in place. */
    setColors(xAxis, yAxis, zAxis, active) {
        const colors = this._style.colors;
        colors.x.set(xAxis);
        colors.y.set(yAxis);
        colors.z.set(zAxis);
        colors.highlight.set(active);
    }
    /** Lays the current mode's gizmo out for the region, the others hidden. */
    _layout(attached) {
        for (const mode of MODES)
            this._groups[mode].object.visible = false;
        if (!attached || !this._readRegion())
            return;
        if (this._layoutSize !== this.size) {
            this._style.layout = gizmoLayout(this.size);
            this._layoutSize = this.size;
        }
        const mode = this.mode;
        const group = this._groups[mode];
        group.object.visible = true;
        group.pivot.copy(this._worldPosition);
        group.space = this.space;
        if (this.space === 'local')
            group.orientation.copy(this._worldQuaternion);
        else
            group.orientation.identity();
        const frame = this._frame;
        frame.freezeFolds = this.dragging;
        frame.hot = this.enabled ? this._hotHandle(group) : null;
        group.layout(frame);
        const operator = this._operator;
        group.drawGuides(operator !== null && this._dragMode === mode ? operator : null, frame);
    }
    /** The handle of `group` that `axis` names: the hovered one, else the first of that name. */
    _hotHandle(group) {
        const axis = this.axis;
        if (axis === null)
            return null;
        if (this._hot !== null && this._hot.name === axis && group.handles.includes(this._hot))
            return this._hot;
        this._hot = null;
        for (const handle of group.handles) {
            if (handle.name === axis) {
                this._hot = handle;
                break;
            }
        }
        return this._hot;
    }
    /** Follows the pointer and modifiers: writes the object and the bookkeeping, then dispatches `change` and `objectChange`. */
    _drag() {
        const operator = this._operator;
        const mode = this._dragMode;
        operator.update(this._pointer, this._snapSetting(mode));
        if (mode === 'translate') {
            const position = this.object.position;
            position.x = Math.max(this.minX, Math.min(this.maxX, position.x));
            position.y = Math.max(this.minY, Math.min(this.maxY, position.y));
            position.z = Math.max(this.minZ, Math.min(this.maxZ, position.z));
        }
        this._pointEnd.copy(operator.pointEnd);
        if (mode === 'rotate') {
            const bookkeeping = this;
            this._rotationAxis.copy(this._rotateOperator.worldAxis);
            bookkeeping.rotationAngle = this._rotateOperator.angle;
        }
        this.dispatchEvent(_changeEvent);
        this.dispatchEvent(_objectChangeEvent);
    }
    /** Cancels the running drag (io): restores the object's values at the press, then ends it as a release does. */
    _cancel() {
        const operator = this._operator;
        if (operator === null)
            return;
        operator.restore();
        this.dispatchEvent(_changeEvent);
        this.dispatchEvent(_objectChangeEvent);
        this.pointerUp(null);
    }
    /** Ends the running drag's operator and its listeners; `dragging` and `axis` stay. */
    _stopDrag() {
        if (this._operator === null)
            return;
        this._operator.end();
        this._operator = null;
        const element = this.domElement;
        if (element !== null)
            this._unlistenDrag(element);
    }
    _unlistenDrag(element) {
        element.ownerDocument.removeEventListener('keydown', this._onKey);
        element.ownerDocument.removeEventListener('keyup', this._onKey);
        element.removeEventListener('pointercancel', this._onPointerCancel);
    }
    _snapSetting(mode) {
        const snap = mode === 'translate' ? this.translationSnap : mode === 'rotate' ? this.rotationSnap : this.scaleSnap;
        return snap ?? 0;
    }
    /** Reads the region: the camera, and the CSS size of `viewport`, else of the element. Whether it has an area. */
    _readRegion() {
        const frame = this._frame;
        const viewport = this.viewport;
        const element = this.domElement;
        frame.camera = this.camera;
        if (viewport !== null) {
            frame.width = viewport.z;
            frame.height = viewport.w;
        }
        else if (element !== null) {
            frame.width = element.clientWidth;
            frame.height = element.clientHeight;
        }
        else {
            frame.width = frame.height = 0;
        }
        return frame.width > 0 && frame.height > 0;
    }
    /** Takes `pointer` (NDC in the region, as last read): CSS pixels in it, and the ray, set on the shared raycaster. */
    _setPointer(pointer) {
        _raycaster.setFromCamera(_ndc.set(pointer.x, pointer.y), this.camera);
        this._pointer.ray.copy(_raycaster.ray);
        this._pointer.x = (pointer.x + 1) / 2 * this._frame.width;
        this._pointer.y = (1 - pointer.y) / 2 * this._frame.height;
    }
    _readModifiers(event) {
        this._pointer.shift = event.shiftKey;
        this._pointer.actionKey = holdsActionKey(event);
    }
    /** three's `getPointer`: `event` in NDC of the region (`viewport`, else the element); its center under pointer lock. */
    _getPointer(event) {
        const element = this.domElement;
        const pointer = this._domPointer;
        pointer.button = event.button;
        if (element.ownerDocument.pointerLockElement) {
            pointer.x = pointer.y = 0;
            return pointer;
        }
        const rect = element.getBoundingClientRect();
        const viewport = this.viewport;
        const originX = viewport !== null ? viewport.x : 0;
        const originY = viewport !== null ? rect.height - viewport.y - viewport.w : 0;
        const width = viewport !== null ? viewport.z : rect.width;
        const height = viewport !== null ? viewport.w : rect.height;
        pointer.x = (event.clientX - rect.left - originX) / width * 2 - 1;
        pointer.y = -(event.clientY - rect.top - originY) / height * 2 + 1;
        return pointer;
    }
    _onPointerDown = (event) => {
        if (!this.enabled)
            return;
        const element = this.domElement;
        if (!element.ownerDocument.pointerLockElement)
            element.setPointerCapture(event.pointerId);
        element.addEventListener('pointermove', this._onPointerMove);
        this._readModifiers(event);
        this.pointerHover(this._getPointer(event));
        this.pointerDown(this._getPointer(event));
        if (this._operator === null)
            return;
        element.ownerDocument.addEventListener('keydown', this._onKey);
        element.ownerDocument.addEventListener('keyup', this._onKey);
        element.addEventListener('pointercancel', this._onPointerCancel);
        element.addEventListener('contextmenu', this._onContextMenu);
    };
    _onPointerHover = (event) => {
        if (!this.enabled || (event.pointerType !== 'mouse' && event.pointerType !== 'pen'))
            return;
        this.pointerHover(this._getPointer(event));
    };
    _onPointerMove = (event) => {
        if (!this.enabled)
            return;
        this._readModifiers(event);
        // A right-button chord cancels the drag.
        if (this._operator !== null && event.buttons & 2)
            this._cancel();
        else
            this.pointerMove(this._getPointer(event));
    };
    _onPointerUp = (event) => {
        if (!this.enabled)
            return;
        const element = this.domElement;
        element.releasePointerCapture(event.pointerId);
        element.removeEventListener('pointermove', this._onPointerMove);
        // Windows shows the context menu as the right button is released, after this: prevented then.
        if (event.button !== 2)
            element.removeEventListener('contextmenu', this._onContextMenu);
        this.pointerUp(this._getPointer(event));
    };
    _onPointerCancel = () => {
        if (!this.enabled)
            return;
        const element = this.domElement;
        element.removeEventListener('pointermove', this._onPointerMove);
        this._cancel();
    };
    /** Escape cancels the drag; a modifier pressed or released alone drags on at once. */
    _onKey = (event) => {
        if (!this.enabled || this._operator === null)
            return;
        if (event.type === 'keydown' && event.key === 'Escape') {
            this._cancel();
            return;
        }
        if (event.shiftKey === this._pointer.shift && holdsActionKey(event) === this._pointer.actionKey)
            return;
        this._readModifiers(event);
        this._drag();
    };
    /** From a drag's press until every button is up (a cancel with the right button). */
    _onContextMenu = (event) => {
        event.preventDefault();
        if (!this.dragging)
            this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    };
}
/** The helper: holds the gizmo, and lays it out with `update` as the scene updates its matrices. */
export class TransformControlsRoot extends Object3D {
    isTransformControlsRoot = true;
    controls;
    _update;
    constructor(controls, update) {
        super();
        this.controls = controls;
        this._update = update;
        this.visible = false;
    }
    updateMatrixWorld(force) {
        this._update();
        // Cancels the parent's transform, so the gizmo stays world-aligned.
        if (this.parent)
            _parentInverse.copy(this.parent.matrixWorld).invert().decompose(this.position, this.quaternion, this.scale);
        super.updateMatrixWorld(force);
    }
}
