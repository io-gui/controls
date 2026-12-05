import { Vector3, Quaternion, PerspectiveCamera, OrthographicCamera, Camera, Object3D, BaseEvent, Object3DEventMap } from 'three';

export type Callback = (callbackValue?: any, callbackOldValue?: any) => void;
export type AnyCameraType = Camera | PerspectiveCamera | OrthographicCamera | Object3D;

export const UNIT = {
  ZERO: Object.freeze(new Vector3(0, 0, 0)),
  X: Object.freeze(new Vector3(1, 0, 0)),
  Y: Object.freeze(new Vector3(0, 1, 0)),
  Z: Object.freeze(new Vector3(0, 0, 1)),
}

// TODO: make rAF compatible with WebXR

export interface ControlsEventMap extends Object3DEventMap {
  start: object;
  end: object;
  drag: object;
  dragstart: object;
  dragend: object;
  change: object;
  hoveron: object;
  hoveroff: object;
  dispose: object;
  selectstart: object;
  selectend: object;
  controllermove: object;
  transform: object;
  // Dispatched by `observeProperty` for every observed property, e.g. "enabled-changed".
  [changed: `${string}-changed`]: { property: string; value: any; oldValue: any };
}

export interface ControlsEvent extends BaseEvent {
  type: keyof ControlsEventMap;
  target?: any;
  [attachment: string]: any;
}

/**
 * `ControlsBase`: Base class for Objects with observable properties, change events and animation.
 */
export class ControlsBase extends Object3D<ControlsEventMap> {
  camera: AnyCameraType;
  domElement: HTMLElement;
  readonly eye = new Vector3();
  protected readonly cameraPosition = new Vector3();
  protected readonly cameraQuaternion = new Quaternion();
  protected readonly cameraScale = new Vector3();
  protected readonly cameraOffset = new Vector3();
  protected readonly worldPosition = new Vector3();
  protected readonly worldQuaternion = new Quaternion();
  protected readonly worldQuaternionInv = new Quaternion();
  protected readonly worldScale = new Vector3();
  private readonly _animations: Callback[] = [];
  private _eventTimeout: Record<string, number> = {};
  constructor(camera: AnyCameraType, domElement: HTMLElement) {
    super();
    this.camera = camera;
    this.domElement = domElement;
    this.changed = this.changed.bind(this);
  }
  /**
   * Adds property observing mechanism via getter and setter.
   * Also emits '[property]-changed' event and cummulative 'change' event on next rAF.
   */
  observeProperty(propertyKey: string): void {
    let value: any = this[propertyKey as keyof ControlsBase];
    Object.defineProperty(this, propertyKey, {
      get() {
        return value;
      },
      set(newValue: any) {
        const oldValue = value;
        value = newValue;
        if (newValue !== oldValue) {
          this.dispatchEvent({ type: propertyKey + '-changed', property: propertyKey, value: newValue, oldValue: oldValue});
          this.dispatchEvent({ type: 'change'});
        }
      }
   });
  }
  private _invokeChangeHandlers(event: ControlsEvent) {
    const type = event.type;
    if (type === 'change') {
      this.changed();
    } else if (type.endsWith('-changed')) {
      let handler = this[event.property + 'Changed' as keyof ControlsBase] as Callback;
      if (handler) handler = handler.bind(this);
      handler && handler(event.value, event.oldValue);
    }
  }
  override dispatchEvent(event: ControlsEvent) {
    const type = event.type;
    if (!this._eventTimeout[type]) {
      super.dispatchEvent(event as any);
      this._invokeChangeHandlers(event);
      this._eventTimeout[type] = -1;
      requestAnimationFrame(() => { this._eventTimeout[type] = 0});
    } else {
      cancelAnimationFrame(this._eventTimeout[type]);
      this._eventTimeout[type] = requestAnimationFrame(() => {
        this._eventTimeout[type] = 0;
        super.dispatchEvent(event as any);
        this._invokeChangeHandlers(event);
     });
    }
  }
  changed() {}
  // Adds animation callback to animation loop.
  startAnimation(callback: Callback): void {
    const index = this._animations.findIndex(animation => animation === callback);
    if (index === -1) {
      callback(1000 / 60);
      this._animations.push(callback);
    }
    AnimationManagerSingleton.add(callback);
  }
  // Removes animation callback from animation loop.
  stopAnimation(callback: Callback): void {
    const index = this._animations.findIndex(animation => animation === callback);
    if (index !== -1) this._animations.splice(index, 1);
    AnimationManagerSingleton.remove(callback);
  }
  // Stops all animations.
  stopAllAnimations(): void {
    for (let i = 0; i < this._animations.length; i++) {
      this.stopAnimation(this._animations[i]);
    }
  }
  override dispose() {
    if (this.parent) this.parent.remove(this);
    this.stopAllAnimations();
    this.dispatchEvent({ type: 'dispose'});
  }
  decomposeMatrices() {
    this.matrixWorld.decompose(this.worldPosition, this.worldQuaternion, this.worldScale);
    this.worldQuaternionInv.copy(this.worldQuaternion).invert();
    this.camera.updateMatrixWorld();
    this.camera.matrixWorld.decompose(this.cameraPosition, this.cameraQuaternion, this.cameraScale); 
    this.cameraOffset.copy(this.cameraPosition).sub(this.worldPosition);
    if (this.camera instanceof OrthographicCamera) {
      this.eye.set(0, 0, 1).applyQuaternion(this.cameraQuaternion);
    } else {
      this.eye.copy(this.cameraOffset).normalize();
    }
  }
  override updateMatrixWorld() {
    super.updateMatrixWorld();
    this.decomposeMatrices();
    // TODO: investigate why is this necessary.
    // Without this, TransformControls needs another update to reorient after "space" change.
    super.updateMatrixWorld();
  }
}

/**
 * Internal animation manager.
 * It runs requestAnimationFrame loop whenever there are animation callbacks in the internal queue. 
 */
class AnimationManager {
  private _queue: Callback[] = [];
  private _running = false;
  private _time = performance.now();
  constructor() {
    this._update = this._update.bind(this);
  }
  // Adds animation callback to the queue
  add(callback: Callback): void {
    const index = this._queue.indexOf(callback);
    if (index === -1) {
      this._queue.push(callback);
      if (this._queue.length === 1) this._start();
    }
  }
  // Removes animation callback from the queue
  remove(callback: Callback): void {
    const index = this._queue.indexOf(callback);
    if (index !== -1) {
      this._queue.splice(index, 1);
      if (this._queue.length === 0) this._stop();
    }
  }
  // Starts animation loop when there are callbacks in the queue
  private _start(): void {
    this._time = performance.now();
    this._running = true;
    requestAnimationFrame(this._update);
  }
  // Stops animation loop when the callbacks queue is empty
  private _stop(): void {
    this._running = false;
  }
  // Invokes all animation callbacks in the queue with timestep (dt)
  private _update(): void {
    if (this._queue.length === 0) {
      this._running = false;
      return;
    }
    if (this._running) requestAnimationFrame(this._update);
    const time = performance.now();
    const timestep = performance.now() - this._time;
    this._time = time;
    for (let i = 0; i < this._queue.length; i++) {
      this._queue[i](timestep);
    }
  }
}

// Singleton animation manager.
const AnimationManagerSingleton = new AnimationManager();