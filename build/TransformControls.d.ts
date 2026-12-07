import { Controls, Object3D, Raycaster, Vector4, type Camera, type ColorRepresentation } from 'three/webgpu';
import { TransformHandleName } from './gizmos/transformGizmoShared.js';
export type TransformControlsMode = 'translate' | 'rotate' | 'scale';
/** Name of the hovered or dragged handle, as three names it. */
export type TransformControlsAxis = TransformHandleName;
/** A pointer as the `pointer*` methods take it: NDC in the region, and the button (`-1` for none, on moves). */
export interface TransformControlsPointer {
    x: number;
    y: number;
    button: number;
}
/**
 * The accessors three defines, in its order: each dispatches `<name>-changed` and `change` when set to a new value, but
 * `ReadonlyAccessorName`s.
 */
type AccessorName = 'camera' | 'object' | 'enabled' | 'axis' | 'mode' | 'translationSnap' | 'rotationSnap' | 'scaleSnap' | 'space' | 'size' | 'dragging' | 'showX' | 'showY' | 'showZ' | 'showXY' | 'showYZ' | 'showXZ' | 'showXYZE' | 'showE' | 'minX' | 'maxX' | 'minY' | 'maxY' | 'minZ' | 'maxZ' | 'worldPosition' | 'worldPositionStart' | 'worldQuaternion' | 'worldQuaternionStart' | 'cameraPosition' | 'cameraQuaternion' | 'pointStart' | 'pointEnd' | 'rotationAxis' | 'rotationAngle' | 'eye';
type AccessorEvents = {
    [Name in AccessorName as `${Name}-changed`]: {
        value: unknown;
    };
};
export interface TransformControlsEventMap extends AccessorEvents {
    change: object;
    mouseDown: {
        mode: TransformControlsMode;
    };
    mouseUp: {
        mode: TransformControlsMode;
    };
    objectChange: object;
}
/**
 * Drop-in replacement for three's `TransformControls` (r187), drawn and dragged with io's transform gizmos: add
 * `getHelper()` to the scene rendered by a `WebGPURenderer`. Handles keep a constant size in CSS pixels and are hit on
 * screen; a drag reads the snaps and modifiers live (the action key inverts snapping, Shift constrains); Escape, the right
 * button and a lost pointer cancel it.
 */
export declare class TransformControls extends Controls<TransformControlsEventMap> {
    camera: Camera;
    axis: TransformControlsAxis | null;
    mode: TransformControlsMode;
    translationSnap: number | null;
    rotationSnap: number | null;
    scaleSnap: number | null;
    space: 'world' | 'local';
    size: number;
    dragging: boolean;
    showX: boolean;
    showY: boolean;
    showZ: boolean;
    showXY: boolean;
    showYZ: boolean;
    showXZ: boolean;
    showXYZE: boolean;
    showE: boolean;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    /**
     * The viewport rectangle in CSS pixels, origin at the lower left of the element: set it when the renderer draws to a
     * sub-rect, so the gizmo lays out and pointers map in it. Null: the whole element.
     */
    viewport: Vector4 | null;
    private readonly _root;
    private readonly _style;
    /** `size` the style's layout is at. */
    private _layoutSize;
    private readonly _groups;
    private readonly _rotateOperator;
    private readonly _operators;
    /** The running drag, and its mode; null between drags. */
    private _operator;
    private _dragMode;
    /** The hovered or dragged handle, while `axis` names it. */
    private _hot;
    /** What the gizmo is laid out and hit for: the region (camera, CSS size), the switches and the lit handle. */
    private readonly _frame;
    /** The last pointer in CSS pixels in the region, its ray and its modifiers. */
    private readonly _pointer;
    private readonly _domPointer;
    private readonly _worldPosition;
    private readonly _worldPositionStart;
    private readonly _worldQuaternion;
    private readonly _worldQuaternionStart;
    private readonly _cameraPosition;
    private readonly _cameraQuaternion;
    private readonly _pointStart;
    private readonly _pointEnd;
    private readonly _rotationAxis;
    private readonly _eye;
    constructor(camera: Camera, domElement?: HTMLElement | SVGElement | null);
    connect(element: HTMLElement | SVGElement): void;
    disconnect(): void;
    /** The helper to add to the scene: it shows and lays out the gizmo as it renders. */
    getHelper(): TransformControlsRoot;
    /**
     * Lays the helper out for `camera` (the helper does as it renders): three's bookkeeping (`worldPosition`, `eye`, ...),
     * then the current mode's gizmo, hidden with no object or no region (no `domElement` and no `viewport`).
     */
    private _update;
    pointerHover(pointer: TransformControlsPointer | null): void;
    pointerDown(pointer: TransformControlsPointer | null): void;
    pointerMove(pointer: TransformControlsPointer | null): void;
    pointerUp(pointer: TransformControlsPointer | null): void;
    dispose(): void;
    /** Transforms `object` and shows the helper. */
    attach(object: Object3D): this;
    /** Releases the object and hides the helper. */
    detach(): this;
    /** While dragging: restores the object's values at the press (`change`, `objectChange`) and drags on from the pointer. */
    reset(): void;
    /** The raycaster set from the camera and the last pointer, shared by all instances. Hits are tested on screen, not with it. */
    getRaycaster(): Raycaster;
    getMode(): TransformControlsMode;
    setMode(mode: TransformControlsMode): void;
    setTranslationSnap(translationSnap: number | null): void;
    /** In radians. */
    setRotationSnap(rotationSnap: number | null): void;
    setScaleSnap(scaleSnap: number | null): void;
    setSize(size: number): void;
    setSpace(space: 'world' | 'local'): void;
    /** Sets the X / Y / Z handle colors and the hovered or dragged handle's (`active`), in place. */
    setColors(xAxis: ColorRepresentation, yAxis: ColorRepresentation, zAxis: ColorRepresentation, active: ColorRepresentation): void;
    /** Lays the current mode's gizmo out for the region, the others hidden. */
    private _layout;
    /** The handle of `group` that `axis` names: the hovered one, else the first of that name. */
    private _hotHandle;
    /** Follows the pointer and modifiers: writes the object and the bookkeeping, then dispatches `change` and `objectChange`. */
    private _drag;
    /** Cancels the running drag (io): restores the object's values at the press, then ends it as a release does. */
    private _cancel;
    /** Ends the running drag's operator and its listeners; `dragging` and `axis` stay. */
    private _stopDrag;
    private _unlistenDrag;
    private _snapSetting;
    /** Reads the region: the camera, and the CSS size of `viewport`, else of the element. Whether it has an area. */
    private _readRegion;
    /** Takes `pointer` (NDC in the region, as last read): CSS pixels in it, and the ray, set on the shared raycaster. */
    private _setPointer;
    private _readModifiers;
    /** three's `getPointer`: `event` in NDC of the region (`viewport`, else the element); its center under pointer lock. */
    private _getPointer;
    private readonly _onPointerDown;
    private readonly _onPointerHover;
    private readonly _onPointerMove;
    private readonly _onPointerUp;
    private readonly _onPointerCancel;
    /** Escape cancels the drag; a modifier pressed or released alone drags on at once. */
    private readonly _onKey;
    /** From a drag's press until every button is up (a cancel with the right button). */
    private readonly _onContextMenu;
}
/** The helper: holds the gizmo, and lays it out with `update` as the scene updates its matrices. */
export declare class TransformControlsRoot extends Object3D {
    readonly isTransformControlsRoot = true;
    controls: TransformControls;
    private readonly _update;
    constructor(controls: TransformControls, update: () => void);
    updateMatrixWorld(force?: boolean): void;
}
export {};
