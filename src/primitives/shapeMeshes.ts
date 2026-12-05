import {
  BufferGeometry,
  Color,
  ColorRepresentation,
  DoubleSide,
  InstancedBufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  Node,
  Quaternion,
  Vector2,
  Vector3,
} from 'three/webgpu'
import {
  Discard,
  Fn,
  abs,
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cross,
  dot,
  float,
  length,
  max,
  min,
  mix,
  viewportSize,
  select,
  smoothstep,
  uniform,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {
  ARROW_FADE_END,
  ARROW_FADE_START,
  AXIS_COLORS,
  ArrowShape,
  arrowDistance,
  arrowFadeNode,
  arrowForeshorteningNode,
  expandArrowClip,
} from './arrow.js'
import { createFatLineBaseGeometry, fatLineDepth } from './fatLine.js'
import { createQuadBaseGeometry, expandScreenQuad, sdCircle, sdSegment2D, sdfFill, sdfStroke } from './sdf.js'
import { ditherAlpha } from './dither.js'
import { BOX_FACES, ScreenCut, ScreenEllipse, ScreenSector, sdConvexQuad, sdEllipse } from './projected.js'

/** Physical pixels per CSS pixel of the renderer drawing (views render at the renderer's pixel ratio). */
const pixelRatio = uniform(1).onRenderUpdate(({renderer}) => renderer?.getPixelRatio())

/** Inside of a filled shape: a solid `borderPx` band along its edge, then `opacity` (dithered by `ditherAlpha`). */
interface ShapeFill {
  opacity: Node<'float'>
  borderPx: Node<'float'>
}

/**
 * Color of an outlined shape from its signed distance `sd` (physical pixels, `< 0` inside): `color` inside (with a `fill`,
 * a solid border and a translucent inside) and `outlineColor` in a band `outlinePx` wide around it. `color.w` scales it all
 * (fades); fill opacity never touches the anti-aliased edges.
 */
function shadeShape(
  sd: Node<'float'>,
  color: Node<'vec4'>,
  outlinePx: Node<'float'>,
  outlineColor: Node<'vec3'>,
  fill?: ShapeFill,
): Node<'vec4'> {
  const shape = sdfFill(sd)
  const cover = sdfFill(sd.sub(outlinePx))
  const inside = fill ? sdfFill(sd.add(fill.borderPx)) : float(0.0)
  const solid = shape.sub(inside)
  const colorCover = fill ? solid.add(inside.mul(ditherAlpha(fill.opacity))) : solid
  const outline = cover.sub(shape)
  const alpha = colorCover.add(outline).mul(color.w)
  const rgb = color.xyz.mul(colorCover).add(outlineColor.mul(outline)).mul(color.w)
  Discard(alpha.lessThan(0.004))
  return vec4(rgb.div(max(alpha, float(1e-4))), alpha)
}

export interface ShapeMeshOptions {
  /** Tests against the depth drawn before (default `true`); gizmos draw on top with `false`. */
  depthTest?: boolean
  /** Outline width in CSS pixels (default `0`). */
  outlineWidth?: number
  /** Outline color (default black). */
  outlineColor?: ColorRepresentation
}

/**
 * Instanced screen-space SDF shapes (ADR-0035) drawn in one call, with an optional outline. Sizes are in
 * CSS pixels and read every draw; instance data is in world space (identity object matrix, never culled).
 */
abstract class ShapeMesh extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  /** Outline width in CSS pixels. */
  outlineWidth: number
  readonly outlineColor: Color

  protected readonly outlinePx: Node<'float'>
  protected readonly outlineColorNode: Node<'vec3'>

  constructor(geometry: BufferGeometry, count: number, name: string, options: ShapeMeshOptions) {
    super(geometry, new MeshBasicNodeMaterial({
      transparent: true,
      depthTest: options.depthTest ?? true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      fog: false,
    }))
    this.name = name
    this.material.name = name
    this.count = count
    this.frustumCulled = false
    this.matrixAutoUpdate = false
    this.outlineWidth = options.outlineWidth ?? 0
    this.outlineColor = new Color(options.outlineColor ?? 0x000000)
    this.outlinePx = uniform(0).onObjectUpdate(() => this.outlineWidth).mul(pixelRatio)
    this.outlineColorNode = uniform(this.outlineColor).rgb
  }

  /** Billboard geometry would hit near the origin: shapes are hit-tested in screen space instead. */
  override raycast() {}

  protected cssUniform(read: () => number): Node<'float'> {
    return uniform(0).onObjectUpdate(read).mul(pixelRatio)
  }

  protected instanceAttribute(name: string, itemSize: number): InstancedBufferAttribute {
    const attribute = new InstancedBufferAttribute(new Float32Array(this.count * itemSize), itemSize)
    this.geometry.setAttribute(name, attribute)
    return attribute
  }

  override dispose() {
    this.geometry.dispose()
    this.material.dispose()
    super.dispose()
  }
}

export interface ArrowMeshOptions extends ShapeMeshOptions, Partial<ArrowShape> {
  /** Foreshortening ratio where arrows start to show (default `ARROW_FADE_START`). */
  fadeStart?: number
  /** Foreshortening ratio where arrows fully show (default `ARROW_FADE_END`; `0` turns fading off). */
  fadeEnd?: number
}

const _origin = new Vector3()
const _axis = new Vector3()
const _tip = new Vector3()
const _color = new Color()
const AXIS_KEYS = ['x', 'y', 'z'] as const

/** `count` arrows (`arrowDistance`) sharing one shape; each has world start / end and a color. */
export class ArrowMesh extends ShapeMesh {
  /** Shape in CSS pixels, read every draw. Headless by default. */
  readonly shape: Required<ArrowShape>
  fadeStart: number
  fadeEnd: number

  private readonly _start: InstancedBufferAttribute
  private readonly _end: InstancedBufferAttribute
  private readonly _color: InstancedBufferAttribute

  constructor(count: number, options: ArrowMeshOptions = {}) {
    super(createFatLineBaseGeometry([[[0, 0, 0], [0, 0, 1]]]), count, 'ArrowMesh', options)
    this.shape = {
      shaftHalfWidth: options.shaftHalfWidth ?? 1,
      headLength: options.headLength ?? 0,
      headHalfWidth: options.headHalfWidth ?? 0,
      startGap: options.startGap ?? 0,
      endGap: options.endGap ?? 0,
    }
    this.fadeStart = options.fadeStart ?? ARROW_FADE_START
    this.fadeEnd = options.fadeEnd ?? ARROW_FADE_END
    this._start = this.instanceAttribute('aStart', 3)
    this._end = this.instanceAttribute('aEnd', 3)
    this._color = this.instanceAttribute('aColor', 4)

    const shape = this.shape
    const shapePx: ArrowShape<Node<'float'>> = {
      shaftHalfWidth: this.cssUniform(() => shape.shaftHalfWidth),
      headLength: this.cssUniform(() => shape.headLength),
      headHalfWidth: this.cssUniform(() => shape.headHalfWidth),
      startGap: this.cssUniform(() => shape.startGap),
      endGap: this.cssUniform(() => shape.endGap),
    }
    const fadeStart = uniform(0).onObjectUpdate(() => this.fadeStart)
    const fadeEnd = uniform(0).onObjectUpdate(() => this.fadeEnd)
    const vLocal = varyingProperty('vec3', 'vArrowLocal')
    const vDepth = varyingProperty('vec3', 'vArrowDepth')
    const vColor = varyingProperty('vec4', 'vArrowColor')

    this.material.vertexNode = Fn(() => {
      const corner = attribute('position', 'vec3')
      const start = attribute('aStart', 'vec3')
      const end = attribute('aEnd', 'vec3')
      const color = attribute('aColor', 'vec4')
      const viewProjection = cameraProjectionMatrix.mul(cameraViewMatrix)
      const clipStart = viewProjection.mul(vec4(start, 1.0))
      const clipEnd = viewProjection.mul(vec4(end, 1.0))
      const arrow = expandArrowClip(clipStart, clipEnd, corner.x, corner.y, shapePx, this.outlinePx)
      const fade = arrowFadeNode(arrowForeshorteningNode(start, end), fadeStart, fadeEnd)
      vLocal.assign(vec3(arrow.perpW, arrow.alongW, arrow.segLen))
      vDepth.assign(arrow.depthData)
      vColor.assign(vec4(color.xyz, color.w.mul(fade)))
      return select(fade.greaterThan(0.0), arrow.clipPos, vec4(0.0, 0.0, -2.0, 1.0))
    })()
    this.material.colorNode = Fn(() => shadeShape(
      arrowDistance(vLocal.x, vLocal.y, vLocal.z, vDepth.x, shapePx),
      vColor,
      this.outlinePx,
      this.outlineColorNode,
    ))()
    if (this.material.depthTest) this.material.depthNode = fatLineDepth(vLocal.y, vLocal.z, vDepth)
  }

  setArrow(index: number, start: Vector3, end: Vector3, color: Color, alpha = 1) {
    this._start.setXYZ(index, start.x, start.y, start.z)
    this._end.setXYZ(index, end.x, end.y, end.z)
    this._color.setXYZW(index, color.r, color.g, color.b, alpha)
    this._start.needsUpdate = true
    this._end.needsUpdate = true
    this._color.needsUpdate = true
  }

  /** Writes three arrows from `index`: `matrix`'s position along its X / Y / Z axes (scale ignored), `size` long. */
  setAxes(index: number, matrix: Matrix4, size: number) {
    _origin.setFromMatrixPosition(matrix)
    for (const [i, key] of AXIS_KEYS.entries()) {
      _axis.setFromMatrixColumn(matrix, i).normalize()
      this.setArrow(index + i, _origin, _tip.copy(_origin).addScaledVector(_axis, size), _color.set(AXIS_COLORS[key]))
    }
  }
}

export interface DiscMeshOptions extends ShapeMeshOptions {
  /** Radius in CSS pixels (default `7`). */
  radius?: number
}

/** `count` screen-facing discs (`sdCircle`) sharing one radius; each has a world center and a color. */
export class DiscMesh extends ShapeMesh {
  /** Radius in CSS pixels. */
  radius: number

  private readonly _center: InstancedBufferAttribute
  private readonly _color: InstancedBufferAttribute

  constructor(count: number, options: DiscMeshOptions = {}) {
    super(createQuadBaseGeometry(), count, 'DiscMesh', options)
    this.radius = options.radius ?? 7
    this._center = this.instanceAttribute('aCenter', 3)
    this._color = this.instanceAttribute('aColor', 4)

    const radiusPx = this.cssUniform(() => this.radius)
    const vLocal = varyingProperty('vec2', 'vDiscLocal')
    const vDepth = varyingProperty('float', 'vDiscDepth')
    const vColor = varyingProperty('vec4', 'vDiscColor')

    this.material.vertexNode = Fn(() => {
      const corner = attribute('position', 'vec3').xy
      const quad = expandScreenQuad(attribute('aCenter', 'vec3'), corner, radiusPx.add(this.outlinePx).add(1.5))
      vLocal.assign(quad.localPx)
      vDepth.assign(quad.depth)
      vColor.assign(attribute('aColor', 'vec4'))
      return quad.clipPos
    })()
    this.material.colorNode = Fn(() => shadeShape(
      sdCircle(vLocal, radiusPx),
      vColor,
      this.outlinePx,
      this.outlineColorNode,
    ))()
    if (this.material.depthTest) this.material.depthNode = vDepth
  }

  setDisc(index: number, center: Vector3, color: Color, alpha = 1) {
    this._center.setXYZ(index, center.x, center.y, center.z)
    this._color.setXYZW(index, color.r, color.g, color.b, alpha)
    this._center.needsUpdate = true
    this._color.needsUpdate = true
  }
}

/** Clip position of physical pixel `pixel` (y down) in the target being drawn, in front of everything. */
function pixelToClip(pixel: Node<'vec2'>): Node<'vec4'> {
  const ndc = pixel.div(viewportSize).mul(2.0).sub(1.0)
  return vec4(ndc.x, ndc.y.negate(), 0.0, 1.0)
}

/**
 * Screen-space shapes (ADR-0036): instance data in CSS pixels, projected on the CPU for one view and written before it
 * draws (`drawPrepare`), so hit tests read the same numbers. Drawn on top, without depth.
 */
abstract class ScreenShapeMesh extends ShapeMesh {
  constructor(count: number, name: string, options: Omit<ShapeMeshOptions, 'depthTest'>) {
    super(createQuadBaseGeometry(), count, name, {...options, depthTest: false})
  }
}

export interface RingMeshOptions extends Omit<ShapeMeshOptions, 'depthTest'> {
  /** Half width of the stroke in CSS pixels (default `1`). */
  halfWidth?: number
}

/**
 * `count` rings on screen: the outline of a `ScreenEllipse`, whole or on one side of a `ScreenCut` (round ends there),
 * each with a color. `ringDistance` measures the same shape.
 */
export class RingMesh extends ScreenShapeMesh {
  /** Half width of the stroke in CSS pixels. */
  halfWidth: number

  private readonly _ellipse: InstancedBufferAttribute
  private readonly _frame: InstancedBufferAttribute
  private readonly _cut: InstancedBufferAttribute
  private readonly _color: InstancedBufferAttribute

  constructor(count: number, options: RingMeshOptions = {}) {
    super(count, 'RingMesh', options)
    this.halfWidth = options.halfWidth ?? 1
    this._ellipse = this.instanceAttribute('aEllipse', 4)
    this._frame = this.instanceAttribute('aFrame', 4)
    this._cut = this.instanceAttribute('aCut', 4)
    this._color = this.instanceAttribute('aColor', 4)

    const halfWidthPx = this.cssUniform(() => this.halfWidth)
    const vLocal = varyingProperty('vec2', 'vRingLocal')
    const vScreen = varyingProperty('vec2', 'vRingScreen')
    const vRadii = varyingProperty('vec2', 'vRingRadii')
    const vCut = varyingProperty('vec4', 'vRingCut')
    const vCutNormal = varyingProperty('vec2', 'vRingCutNormal')
    const vColor = varyingProperty('vec4', 'vRingColor')

    this.material.vertexNode = Fn(() => {
      const corner = attribute('position', 'vec3').xy
      const ellipse = attribute('aEllipse', 'vec4').mul(pixelRatio)
      const frame = attribute('aFrame', 'vec4')
      const radii = ellipse.zw
      const local = corner.mul(radii.add(halfWidthPx.add(this.outlinePx).add(1.5)))
      const axis = frame.xy
      const screen = ellipse.xy.add(axis.mul(local.x)).add(vec2(axis.y.negate(), axis.x).mul(local.y))
      vLocal.assign(local)
      vScreen.assign(screen)
      vRadii.assign(radii)
      vCut.assign(attribute('aCut', 'vec4').mul(pixelRatio))
      vCutNormal.assign(frame.zw)
      vColor.assign(attribute('aColor', 'vec4'))
      return pixelToClip(screen)
    })()
    this.material.colorNode = Fn(() => {
      const outline = abs(sdEllipse(vLocal, vRadii))
      const ends = min(length(vScreen.sub(vCut.xy)), length(vScreen.sub(vCut.zw)))
      const cutOff = dot(vScreen.sub(vCut.xy), vCutNormal).lessThan(0.0)
      const distance = select(cutOff, ends, outline)
      return shadeShape(distance.sub(halfWidthPx), vColor, this.outlinePx, this.outlineColorNode)
    })()
  }

  /** Writes ring `index`: `ellipse`'s outline, the side of `cut` it keeps (whole without one), `color` and `alpha`. */
  setRing(index: number, ellipse: ScreenEllipse, color: Color, alpha = 1, cut?: ScreenCut) {
    this._ellipse.setXYZW(index, ellipse.center.x, ellipse.center.y, ellipse.radii.x, ellipse.radii.y)
    this._frame.setXYZW(index, Math.cos(ellipse.angle), Math.sin(ellipse.angle), cut?.normal.x ?? 0, cut?.normal.y ?? 0)
    if (cut) this._cut.setXYZW(index, cut.start.x, cut.start.y, cut.end.x, cut.end.y)
    else this._cut.setXYZW(index, 0, 0, 0, 0)
    this._color.setXYZW(index, color.r, color.g, color.b, alpha)
    this._ellipse.needsUpdate = true
    this._frame.needsUpdate = true
    this._cut.needsUpdate = true
    this._color.needsUpdate = true
  }
}

export interface QuadMeshOptions extends Omit<ShapeMeshOptions, 'depthTest'> {
  /** Opacity of the inside, within the border (default `0.3`); dithered with `DITHERED_FILLS`. */
  fillOpacity?: number
  /** Width of the solid border along the edges in CSS pixels (default `1`). */
  borderWidth?: number
}

/** `count` convex quads on screen (four corners each, either winding): a solid border, a translucent inside, a color each. */
export class QuadMesh extends ScreenShapeMesh {
  fillOpacity: number
  /** Border width in CSS pixels. */
  borderWidth: number

  private readonly _cornersA: InstancedBufferAttribute
  private readonly _cornersB: InstancedBufferAttribute
  private readonly _color: InstancedBufferAttribute

  constructor(count: number, options: QuadMeshOptions = {}) {
    super(count, 'QuadMesh', options)
    this.fillOpacity = options.fillOpacity ?? 0.3
    this.borderWidth = options.borderWidth ?? 1
    this._cornersA = this.instanceAttribute('aCornersA', 4)
    this._cornersB = this.instanceAttribute('aCornersB', 4)
    this._color = this.instanceAttribute('aColor', 4)

    const fill: ShapeFill = {
      opacity: uniform(0).onObjectUpdate(() => this.fillOpacity),
      borderPx: this.cssUniform(() => this.borderWidth),
    }
    const vScreen = varyingProperty('vec2', 'vQuadScreen')
    const vCornersA = varyingProperty('vec4', 'vQuadCornersA')
    const vCornersB = varyingProperty('vec4', 'vQuadCornersB')
    const vColor = varyingProperty('vec4', 'vQuadColor')

    this.material.vertexNode = Fn(() => {
      const corner = attribute('position', 'vec3').xy
      const cornersA = attribute('aCornersA', 'vec4').mul(pixelRatio)
      const cornersB = attribute('aCornersB', 'vec4').mul(pixelRatio)
      const padding = this.outlinePx.add(1.5)
      const low = min(min(cornersA.xy, cornersA.zw), min(cornersB.xy, cornersB.zw)).sub(padding)
      const high = max(max(cornersA.xy, cornersA.zw), max(cornersB.xy, cornersB.zw)).add(padding)
      const screen = low.add(high.sub(low).mul(corner.mul(0.5).add(0.5)))
      vScreen.assign(screen)
      vCornersA.assign(cornersA)
      vCornersB.assign(cornersB)
      vColor.assign(attribute('aColor', 'vec4'))
      return pixelToClip(screen)
    })()
    this.material.colorNode = Fn(() => shadeShape(
      sdConvexQuad(vScreen, vCornersA.xy, vCornersA.zw, vCornersB.xy, vCornersB.zw),
      vColor,
      this.outlinePx,
      this.outlineColorNode,
      fill,
    ))()
  }

  /** Writes quad `index`: four screen `corners` in CSS pixels (`quadDistance` measures the same shape), `color`, `alpha`. */
  setQuad(index: number, corners: readonly Vector2[], color: Color, alpha = 1) {
    this._cornersA.setXYZW(index, corners[0].x, corners[0].y, corners[1].x, corners[1].y)
    this._cornersB.setXYZW(index, corners[2].x, corners[2].y, corners[3].x, corners[3].y)
    this._color.setXYZW(index, color.r, color.g, color.b, alpha)
    this._cornersA.needsUpdate = true
    this._cornersB.needsUpdate = true
    this._color.needsUpdate = true
  }
}

export interface LineMeshOptions extends Omit<ShapeMeshOptions, 'depthTest'> {
  /** Half width of the stroke in CSS pixels (default `1`). */
  halfWidth?: number
  /** CSS pixels from each line's fade center where it starts fading out, and where it is gone (default: no fade). */
  fadeFrom?: number
  fadeTo?: number
}

/**
 * `count` segments on screen with round ends, a color each, fading out between `fadeFrom` and `fadeTo` CSS pixels from
 * a fade center each (constraint guides through a pivot). `segmentDistance` measures the same shape.
 */
export class LineMesh extends ScreenShapeMesh {
  /** Half width of the stroke in CSS pixels. */
  halfWidth: number
  fadeFrom: number
  fadeTo: number

  private readonly _segment: InstancedBufferAttribute
  private readonly _fadeCenter: InstancedBufferAttribute
  private readonly _color: InstancedBufferAttribute

  constructor(count: number, options: LineMeshOptions = {}) {
    super(count, 'LineMesh', options)
    this.halfWidth = options.halfWidth ?? 1
    this.fadeFrom = options.fadeFrom ?? 0
    this.fadeTo = options.fadeTo ?? 0
    this._segment = this.instanceAttribute('aSegment', 4)
    this._fadeCenter = this.instanceAttribute('aFadeCenter', 2)
    this._color = this.instanceAttribute('aColor', 4)

    const halfWidthPx = this.cssUniform(() => this.halfWidth)
    const fadeFromPx = this.cssUniform(() => this.fadeFrom)
    const fadeToPx = this.cssUniform(() => this.fadeTo)
    const vScreen = varyingProperty('vec2', 'vLineScreen')
    const vSegment = varyingProperty('vec4', 'vLineSegment')
    const vFadeCenter = varyingProperty('vec2', 'vLineFadeCenter')
    const vColor = varyingProperty('vec4', 'vLineColor')

    this.material.vertexNode = Fn(() => {
      const corner = attribute('position', 'vec3').xy
      const segment = attribute('aSegment', 'vec4').mul(pixelRatio)
      const along = segment.zw.sub(segment.xy)
      const segmentLength = length(along)
      const axis = select(segmentLength.greaterThan(1e-3), along.div(max(segmentLength, float(1e-3))), vec2(1.0, 0.0))
      const reach = halfWidthPx.add(this.outlinePx).add(1.5)
      const local = vec2(corner.x.mul(segmentLength.mul(0.5).add(reach)), corner.y.mul(reach))
      const screen = segment.xy.add(segment.zw).mul(0.5).add(axis.mul(local.x)).add(vec2(axis.y.negate(), axis.x).mul(local.y))
      vScreen.assign(screen)
      vSegment.assign(segment)
      vFadeCenter.assign(attribute('aFadeCenter', 'vec2').mul(pixelRatio))
      vColor.assign(attribute('aColor', 'vec4'))
      return pixelToClip(screen)
    })()
    this.material.colorNode = Fn(() => {
      const fromCenter = length(vScreen.sub(vFadeCenter))
      const fade = select(fadeToPx.greaterThan(fadeFromPx), float(1.0).sub(smoothstep(fadeFromPx, fadeToPx, fromCenter)), float(1.0))
      const distance = sdSegment2D(vScreen, vSegment.xy, vSegment.zw).sub(halfWidthPx)
      return shadeShape(distance, vec4(vColor.rgb, vColor.a.mul(fade)), this.outlinePx, this.outlineColorNode)
    })()
  }

  /** Writes segment `index` from `start` to `end` (CSS pixels), fading around `fadeCenter`, with `color` and `alpha`. */
  setLine(index: number, start: Vector2, end: Vector2, fadeCenter: Vector2, color: Color, alpha = 1) {
    this._segment.setXYZW(index, start.x, start.y, end.x, end.y)
    this._fadeCenter.setXY(index, fadeCenter.x, fadeCenter.y)
    this._color.setXYZW(index, color.r, color.g, color.b, alpha)
    this._segment.needsUpdate = true
    this._fadeCenter.needsUpdate = true
    this._color.needsUpdate = true
  }
}

export interface SectorMeshOptions extends Omit<ShapeMeshOptions, 'depthTest'> {
  /** Opacity of the inside, within the border (default `0.3`); dithered with `DITHERED_FILLS`. */
  fillOpacity?: number
  /** Width of the solid border along the arc and both edges in CSS pixels (default `1`). */
  borderWidth?: number
}

/**
 * `count` sectors of ellipses on screen (`ScreenSector`: the image of a 3D circular sector, the swept angle of a rotation):
 * a solid border along the arc and both edges, a translucent inside, a color each. `sectorDistance` measures the same
 * shape.
 */
export class SectorMesh extends ScreenShapeMesh {
  fillOpacity: number
  /** Border width in CSS pixels. */
  borderWidth: number

  private readonly _ellipse: InstancedBufferAttribute
  private readonly _frame: InstancedBufferAttribute
  private readonly _normals: InstancedBufferAttribute
  private readonly _span: InstancedBufferAttribute
  private readonly _color: InstancedBufferAttribute

  constructor(count: number, options: SectorMeshOptions = {}) {
    super(count, 'SectorMesh', options)
    this.fillOpacity = options.fillOpacity ?? 0.3
    this.borderWidth = options.borderWidth ?? 1
    this._ellipse = this.instanceAttribute('aEllipse', 4)
    this._frame = this.instanceAttribute('aFrame', 4)
    this._normals = this.instanceAttribute('aNormals', 4)
    this._span = this.instanceAttribute('aSpan', 2)
    this._color = this.instanceAttribute('aColor', 4)

    const fill: ShapeFill = {
      opacity: uniform(0).onObjectUpdate(() => this.fillOpacity),
      borderPx: this.cssUniform(() => this.borderWidth),
    }
    const vLocal = varyingProperty('vec2', 'vSectorLocal')
    const vScreen = varyingProperty('vec2', 'vSectorScreen')
    const vRadii = varyingProperty('vec2', 'vSectorRadii')
    const vOrigin = varyingProperty('vec2', 'vSectorOrigin')
    const vNormals = varyingProperty('vec4', 'vSectorNormals')
    const vSpan = varyingProperty('vec2', 'vSectorSpan')
    const vColor = varyingProperty('vec4', 'vSectorColor')

    this.material.vertexNode = Fn(() => {
      const corner = attribute('position', 'vec3').xy
      const ellipse = attribute('aEllipse', 'vec4').mul(pixelRatio)
      const frame = attribute('aFrame', 'vec4')
      const radii = ellipse.zw
      const local = corner.mul(radii.add(this.outlinePx).add(1.5))
      const axis = frame.xy
      const screen = ellipse.xy.add(axis.mul(local.x)).add(vec2(axis.y.negate(), axis.x).mul(local.y))
      vLocal.assign(local)
      vScreen.assign(screen)
      vRadii.assign(radii)
      vOrigin.assign(frame.zw.mul(pixelRatio))
      vNormals.assign(attribute('aNormals', 'vec4'))
      vSpan.assign(attribute('aSpan', 'vec2'))
      vColor.assign(attribute('aColor', 'vec4'))
      return pixelToClip(screen)
    })()
    this.material.colorNode = Fn(() => {
      const inEllipse = sdEllipse(vLocal, vRadii)
      const fromOrigin = vScreen.sub(vOrigin)
      const start = dot(fromOrigin, vNormals.xy).negate()
      const end = dot(fromOrigin, vNormals.zw).negate()
      const edges = select(vSpan.x.greaterThan(0.5), min(start, end), max(start, end))
      const distance = select(vSpan.y.greaterThan(0.5), inEllipse, max(inEllipse, edges))
      return shadeShape(distance, vColor, this.outlinePx, this.outlineColorNode, fill)
    })()
  }

  /** Writes sector `index`: the part of `ellipse` that `sector` covers, `color` and `alpha`. */
  setSector(index: number, ellipse: ScreenEllipse, sector: ScreenSector, color: Color, alpha = 1) {
    this._ellipse.setXYZW(index, ellipse.center.x, ellipse.center.y, ellipse.radii.x, ellipse.radii.y)
    this._frame.setXYZW(index, Math.cos(ellipse.angle), Math.sin(ellipse.angle), ellipse.origin.x, ellipse.origin.y)
    this._normals.setXYZW(index, sector.startNormal.x, sector.startNormal.y, sector.endNormal.x, sector.endNormal.y)
    this._span.setXY(index, sector.wide ? 1 : 0, sector.full ? 1 : 0)
    this._color.setXYZW(index, color.r, color.g, color.b, alpha)
    this._ellipse.needsUpdate = true
    this._frame.needsUpdate = true
    this._normals.needsUpdate = true
    this._span.needsUpdate = true
    this._color.needsUpdate = true
  }
}

export type BoxMeshOptions = Omit<ShapeMeshOptions, 'depthTest'>

const _boxAxis = new Vector3()

/**
 * `count` cubes in world space, each with a center, orientation, half size and color: solid faces, the edges where the
 * faces turned to the camera meet in the outline color and width, and the outline and hit band around the cube's image.
 * The vertex stage projects the corners and keeps the face of each axis turned to the camera; the fragment stage measures
 * them on screen, anti-aliased like the other shapes (`projectBox` and `boxDistance` measure the same image). Drawn on
 * top, without depth.
 */
export class BoxMesh extends ShapeMesh {
  private readonly _center: InstancedBufferAttribute
  private readonly _axisX: InstancedBufferAttribute
  private readonly _axisY: InstancedBufferAttribute
  private readonly _color: InstancedBufferAttribute

  constructor(count: number, options: BoxMeshOptions = {}) {
    super(createQuadBaseGeometry(), count, 'BoxMesh', {...options, depthTest: false})
    this._center = this.instanceAttribute('aCenter', 4)
    this._axisX = this.instanceAttribute('aAxisX', 3)
    this._axisY = this.instanceAttribute('aAxisY', 3)
    this._color = this.instanceAttribute('aColor', 4)

    const vScreen = varyingProperty('vec2', 'vBoxScreen')
    const vFaces = [0, 1, 2].map(axis => [varyingProperty('vec4', `vBoxFace${axis}A`), varyingProperty('vec4', `vBoxFace${axis}B`)] as const)
    const vColor = varyingProperty('vec4', 'vBoxColor')

    this.material.vertexNode = Fn(() => {
      const corner = attribute('position', 'vec3').xy
      const box = attribute('aCenter', 'vec4')
      const axisX = attribute('aAxisX', 'vec3')
      const axisY = attribute('aAxisY', 'vec3')
      const viewProjection = cameraProjectionMatrix.mul(cameraViewMatrix)
      const clipCenter = viewProjection.mul(vec4(box.xyz, 1.0)).toVar()
      const clipAxes = [axisX, axisY, cross(axisX, axisY)].map(axis => viewProjection.mul(vec4(axis.mul(box.w), 0.0)).toVar())
      const clipCorners = Array.from({length: 8}, (_, i) => clipAxes.reduce<Node<'vec4'>>(
        (clip, axis, k) => i & (1 << k) ? clip.add(axis) : clip.sub(axis), clipCenter,
      ).toVar())
      // Physical pixels, y down (`pixelToClip`).
      const pixels = clipCorners.map(clip => clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5).mul(viewportSize).toVar())
      const nearestW = clipCorners.map(clip => clip.w).reduce((a, b) => min(a, b))
      const area = (face: readonly number[]) => face.reduce<Node<'float'>>((sum, index, i) => {
        const a = pixels[index]
        const b = pixels[face[(i + 1) % 4]]
        return sum.add(a.x.mul(b.y).sub(b.x.mul(a.y)))
      }, float(0.0))
      // The face of an axis turned to the camera, or none (seen edge-on from between them): collapsed far away.
      const away = vec2(-1e5, -1e5)
      for (const [axis, [faceA, faceB]] of vFaces.entries()) {
        const minus = BOX_FACES[axis * 2]
        const plus = BOX_FACES[axis * 2 + 1]
        // Both run counterclockwise around +axis: y down, the + face turned to the camera winds negative, the - face positive.
        const plusFront = area(plus).lessThan(0.0)
        const minusFront = area(minus).greaterThan(0.0)
        const faceCorner = (j: number) => select(plusFront, pixels[plus[j]], select(minusFront, pixels[minus[j]], away))
        faceA.assign(vec4(faceCorner(0), faceCorner(1)))
        faceB.assign(vec4(faceCorner(2), faceCorner(3)))
      }
      const padding = this.outlinePx.add(1.5)
      const low = pixels.reduce<Node<'vec2'>>((a, b) => min(a, b), pixels[0]).sub(padding)
      const high = pixels.reduce<Node<'vec2'>>((a, b) => max(a, b), pixels[0]).add(padding)
      const screen = low.add(high.sub(low).mul(corner.mul(0.5).add(0.5)))
      vScreen.assign(screen)
      vColor.assign(attribute('aColor', 'vec4'))
      return select(nearestW.greaterThan(0.0), pixelToClip(screen), vec4(0.0, 0.0, -2.0, 1.0))
    })()
    this.material.colorNode = Fn(() => {
      const faces = vFaces.map(([a, b]) => sdConvexQuad(vScreen, a.xy, a.zw, b.xy, b.zw).toVar())
      const shape = min(faces[0], min(faces[1], faces[2]))
      // Faces of different axes share an edge: near both at once is near it.
      const edge = (i: number, j: number) => max(abs(faces[i]), abs(faces[j]))
      const edges = min(edge(0, 1), min(edge(1, 2), edge(0, 2)))
      const edgeCover = select(this.outlinePx.greaterThan(0.0), sdfStroke(edges, this.outlinePx.mul(0.5)).mul(sdfFill(shape)), float(0.0))
      const color = vec4(mix(vColor.xyz, this.outlineColorNode, edgeCover), vColor.w)
      return shadeShape(shape, color, this.outlinePx, this.outlineColorNode)
    })()
  }

  /** Writes cube `index`: `center`, turned by `orientation`, `halfSize` from its center to each face, `color`, `alpha`. */
  setBox(index: number, center: Vector3, orientation: Quaternion, halfSize: number, color: Color, alpha = 1) {
    this._center.setXYZW(index, center.x, center.y, center.z, halfSize)
    _boxAxis.set(1, 0, 0).applyQuaternion(orientation)
    this._axisX.setXYZ(index, _boxAxis.x, _boxAxis.y, _boxAxis.z)
    _boxAxis.set(0, 1, 0).applyQuaternion(orientation)
    this._axisY.setXYZ(index, _boxAxis.x, _boxAxis.y, _boxAxis.z)
    this._color.setXYZW(index, color.r, color.g, color.b, alpha)
    this._center.needsUpdate = true
    this._axisX.needsUpdate = true
    this._axisY.needsUpdate = true
    this._color.needsUpdate = true
  }
}
