import { Matrix4, Node, OrthographicCamera, Quaternion, Vector2, Vector3, Vector4 } from 'three/webgpu'
import { Fn, If, abs, clamp, dot, float, length, max, min, normalize, select, sign, vec2 } from 'three/tsl'
import type { ViewCamera } from '../utils/camera.js'
import { sdSegment2D } from './sdf.js'

/**
 * Shapes projected on the CPU per view: a 3D circle's exact image on screen, a 3D quad's corners and a cube's,
 * in CSS pixels with y down (as `projectToPixels`), plus their signed distances, mirrored by the TSL `sdEllipse` and
 * `sdConvexQuad` that shape meshes draw with.
 */

/** Semi-minor to semi-major ratio below which an ellipse is measured as its major axis (a circle seen edge-on). */
const FLAT_ELLIPSE = 1e-3

/** A circle's image on screen in CSS pixels (y down): an ellipse, and where the circle's center lands. */
export class ScreenEllipse {
  /** Center of the ellipse; under perspective not the image of the circle's center. */
  readonly center = new Vector2()
  /** Semi-axes, `x >= y`, `x` along `angle`. `y` is 0 for a circle seen edge-on. */
  readonly radii = new Vector2()
  /** Angle in radians of the major axis from screen +x (y down: clockwise on screen). */
  angle = 0
  /** Image of the circle's 3D center: where the edges of an arc's sector meet. */
  readonly origin = new Vector2()

  /** A screen circle of radius `r` centered at (`x`, `y`). */
  setCircle(x: number, y: number, r: number): this {
    this.center.set(x, y)
    this.radii.set(r, r)
    this.angle = 0
    this.origin.set(x, y)
    return this
  }
}

/**
 * A line across an ellipse that keeps one side of it (a half ring): from `start` to `end`, both on the ellipse, keeping
 * the side `normal` points to. A zero `normal` keeps the whole ellipse.
 */
export class ScreenCut {
  readonly start = new Vector2()
  readonly end = new Vector2()
  readonly normal = new Vector2()
}

/**
 * The part of an ellipse a 3D circular sector covers on screen: lines stay lines, so it is the ellipse cut by the edges
 * from the image of the circle's center (`ScreenEllipse.origin`) to the images of the arc's ends, `start` and `end`.
 */
export class ScreenSector {
  readonly start = new Vector2()
  readonly end = new Vector2()
  /** Unit normals of the edges, pointing into the sector. */
  readonly startNormal = new Vector2()
  readonly endNormal = new Vector2()
  /** Spans more than half a turn: inside either edge rather than both. */
  wide = false
  /** The whole ellipse: a full turn or more. */
  full = false

  /**
   * The sector seen from `origin` turning from the edge to `start` to the edge to `end`, toward increasing (`sweep` 1) or
   * decreasing (-1) screen angle `atan2(y, x)`; `full` covers the whole ellipse.
   */
  set(origin: Vector2, start: Vector2, end: Vector2, sweep: 1 | -1, full: boolean): this {
    this.start.copy(start)
    this.end.copy(end)
    this.full = full
    const ax = start.x - origin.x
    const ay = start.y - origin.y
    const bx = end.x - origin.x
    const by = end.y - origin.y
    // A quarter turn toward increasing angle maps (x, y) to (-y, x).
    this.startNormal.set(-ay, ax).normalize().multiplyScalar(sweep)
    this.endNormal.set(by, -bx).normalize().multiplyScalar(sweep)
    const span = (Math.atan2(by, bx) - Math.atan2(ay, ax)) * sweep
    this.wide = (span % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) > Math.PI
    return this
  }
}

const _viewProjection = new Matrix4()
const _gu = new Vector4()
const _gv = new Vector4()
const _gc = new Vector4()
const _eye = new Vector3()
const _side = new Vector3()
const _front = new Vector3()
const _point = new Vector3()
const _pixels = new Vector2()
const _frontPixels = new Vector2()
const _boxAxes = [new Vector3(), new Vector3(), new Vector3()]
const _faceCorners: Vector2[] = []

/** Clip-space `(x, y, w)` of homogeneous `(x, y, z, w)` turned into homogeneous CSS pixels (y down) for `width` x `height`. */
function toHomogeneousPixels(x: number, y: number, z: number, w: number, width: number, height: number, out: Vector4) {
  out.set(x, y, z, w).applyMatrix4(_viewProjection)
  return out.set((out.x + out.w) * width / 2, (out.w - out.y) * height / 2, 0, out.w)
}

/**
 * Exact image of the 3D circle at `center` spanned by orthonormal `u` / `v` with `radius`, in CSS pixels of a `width` x
 * `height` view: the circle is the unit circle mapped by a homography, so its image is the conic whose dual is that
 * homography applied to the unit circle's dual (no inverse, so a circle seen edge-on degrades to a segment). False when
 * part of the circle lies behind the camera (no ellipse on screen).
 */
export function projectCircle(
  camera: ViewCamera,
  center: Vector3,
  u: Vector3,
  v: Vector3,
  radius: number,
  width: number,
  height: number,
  out: ScreenEllipse,
): boolean {
  _viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const gu = toHomogeneousPixels(u.x * radius, u.y * radius, u.z * radius, 0, width, height, _gu)
  const gv = toHomogeneousPixels(v.x * radius, v.y * radius, v.z * radius, 0, width, height, _gv)
  const gc = toHomogeneousPixels(center.x, center.y, center.z, 1, width, height, _gc)
  // The circle's points have w = gc.w + cos(t) gu.w + sin(t) gv.w: all in front of the camera's plane, or no ellipse.
  if (gc.w <= Math.hypot(gu.w, gv.w) * (1 + 1e-9)) return false
  // Dual conic G diag(1, 1, -1) G^T, scaled to [[A A^T - c c^T, -c], [-c^T, -1]] for the ellipse c + A (cos t, sin t).
  const scale = 1 / (gc.w * gc.w - gu.w * gu.w - gv.w * gv.w)
  const d13 = (gu.x * gu.w + gv.x * gv.w - gc.x * gc.w) * scale
  const d23 = (gu.y * gu.w + gv.y * gv.w - gc.y * gc.w) * scale
  const cx = -d13
  const cy = -d23
  const p = (gu.x * gu.x + gv.x * gv.x - gc.x * gc.x) * scale + cx * cx
  const q = (gu.x * gu.y + gv.x * gv.y - gc.x * gc.y) * scale + cx * cy
  const r = (gu.y * gu.y + gv.y * gv.y - gc.y * gc.y) * scale + cy * cy
  const mean = (p + r) / 2
  const spread = Math.hypot((p - r) / 2, q)
  out.center.set(cx, cy)
  out.radii.set(Math.sqrt(Math.max(mean + spread, 0)), Math.sqrt(Math.max(mean - spread, 0)))
  out.angle = 0.5 * Math.atan2(2 * q, p - r)
  out.origin.set(gc.x / gc.w, gc.y / gc.w)
  return true
}

/**
 * Image of the 3D segment from `point - direction * length` to `point + direction * length` in CSS pixels of a `width` x
 * `height` view, cut where it passes behind the camera's near plane. False when none of it is in front.
 */
export function projectLine(
  camera: ViewCamera,
  point: Vector3,
  direction: Vector3,
  length: number,
  width: number,
  height: number,
  outStart: Vector2,
  outEnd: Vector2,
): boolean {
  _viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  _point.copy(point).addScaledVector(direction, -length)
  const a = toHomogeneousPixels(_point.x, _point.y, _point.z, 1, width, height, _gu)
  _point.copy(point).addScaledVector(direction, length)
  const b = toHomogeneousPixels(_point.x, _point.y, _point.z, 1, width, height, _gv)
  // Orthographic w is 1 everywhere; perspective w is the depth in front of the camera.
  const near = (camera as OrthographicCamera).isOrthographicCamera ? 0 : camera.near
  if (a.w <= near && b.w <= near) return false
  if (a.w < near) a.lerp(b, (near - a.w) / (b.w - a.w))
  else if (b.w < near) b.lerp(a, (near - b.w) / (a.w - b.w))
  outStart.set(a.x / a.w, a.y / a.w)
  outEnd.set(b.x / b.w, b.y / b.w)
  return true
}

/** Unit vector from `point` toward the camera: to its position, or its backward direction when orthographic. */
export function eyeDirection(camera: ViewCamera, point: Vector3, out: Vector3): Vector3 {
  if ((camera as OrthographicCamera).isOrthographicCamera) return camera.getWorldDirection(out).negate()
  return out.setFromMatrixPosition(camera.matrixWorld).sub(point).normalize()
}

function toPixels(camera: ViewCamera, point: Vector3, width: number, height: number, out: Vector2) {
  _point.copy(point).project(camera)
  return out.set((_point.x + 1) / 2 * width, (1 - _point.y) / 2 * height)
}

/**
 * Cut of the circle at `center` around unit `axis` with `radius` that keeps its half facing the camera (a rotate ring):
 * the diameter across the view, `center +- radius * normalize(axis x eye)`, exact under perspective because lines stay
 * lines. Seen face-on (`|axis x eye| < minSine`) the whole circle faces the camera and `out.normal` is zero.
 */
export function frontHalfCut(
  camera: ViewCamera,
  center: Vector3,
  axis: Vector3,
  radius: number,
  width: number,
  height: number,
  out: ScreenCut,
  minSine = 1e-3,
): ScreenCut {
  eyeDirection(camera, center, _eye)
  _side.crossVectors(axis, _eye)
  const sine = _side.length()
  if (sine < minSine) {
    out.normal.set(0, 0)
    return out
  }
  _side.divideScalar(sine)
  toPixels(camera, _point.copy(center).addScaledVector(_side, radius), width, height, out.start)
  toPixels(camera, _point.copy(center).addScaledVector(_side, -radius), width, height, out.end)
  _front.crossVectors(_side, axis)
  toPixels(camera, _point.copy(center).addScaledVector(_front, radius), width, height, _frontPixels)
  out.normal.set(out.start.y - out.end.y, out.end.x - out.start.x).normalize()
  if (_pixels.subVectors(_frontPixels, out.start).dot(out.normal) < 0) out.normal.negate()
  return out
}

/** CSS-pixel corners of the 3D quad `corners` in a `width` x `height` view; false when one lies behind the camera. */
export function projectQuad(
  camera: ViewCamera,
  corners: readonly Vector3[],
  width: number,
  height: number,
  out: readonly Vector2[],
): boolean {
  _viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  for (let i = 0; i < 4; i++) {
    const corner = corners[i]
    const clip = toHomogeneousPixels(corner.x, corner.y, corner.z, 1, width, height, _gc)
    if (clip.w <= 1e-9) return false
    out[i].set(clip.x / clip.w, clip.y / clip.w)
  }
  return true
}

/**
 * Corners (`projectBox`) of each face of a box, -X, +X, -Y, +Y, -Z, +Z, in one order for both faces of an axis:
 * counterclockwise around the axis (seen from its + side).
 */
export const BOX_FACES = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 4, 5, 1], [2, 6, 7, 3], [0, 1, 3, 2], [4, 5, 7, 6]] as const

/**
 * CSS-pixel images of the eight corners of the cube at `center` turned by `orientation`, `halfSize` from its center to
 * each face, in a `width` x `height` view: corner `i` lies on the + side of the cube's X / Y / Z axis where bit 0 / 1 / 2
 * of `i` is set. False when one lies behind the camera.
 */
export function projectBox(
  camera: ViewCamera,
  center: Vector3,
  orientation: Quaternion,
  halfSize: number,
  width: number,
  height: number,
  out: readonly Vector2[],
): boolean {
  _viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  _boxAxes[0].set(halfSize, 0, 0).applyQuaternion(orientation)
  _boxAxes[1].set(0, halfSize, 0).applyQuaternion(orientation)
  _boxAxes[2].set(0, 0, halfSize).applyQuaternion(orientation)
  for (let i = 0; i < 8; i++) {
    _point.copy(center)
    for (let axis = 0; axis < 3; axis++) _point.addScaledVector(_boxAxes[axis], i & (1 << axis) ? 1 : -1)
    const clip = toHomogeneousPixels(_point.x, _point.y, _point.z, 1, width, height, _gc)
    if (clip.w <= 1e-9) return false
    out[i].set(clip.x / clip.w, clip.y / clip.w)
  }
  return true
}

/**
 * Signed distance from local point (`x`, `y`) to the axis-aligned ellipse with semi-axes `a`, `b` (`< 0` inside):
 * three fixed-point steps toward the nearest point along the evolute (Chatfield's trig-free iteration), exact for
 * circles; a flat ellipse is measured as its major axis.
 */
export function sdEllipseCpu(x: number, y: number, a: number, b: number): number {
  const px = Math.abs(x)
  const py = Math.abs(y)
  if (b <= a * FLAT_ELLIPSE) return Math.hypot(Math.max(px - a, 0), py)
  let tx = Math.SQRT1_2
  let ty = Math.SQRT1_2
  const focal = a * a - b * b
  for (let i = 0; i < 3; i++) {
    const ex = focal * tx * tx * tx / a
    const ey = -focal * ty * ty * ty / b
    const rx = a * tx - ex
    const ry = b * ty - ey
    const qx = px - ex
    const qy = py - ey
    const ratio = Math.hypot(rx, ry) / Math.max(Math.hypot(qx, qy), 1e-9)
    tx = Math.min(Math.max((qx * ratio + ex) / a, 0), 1)
    ty = Math.min(Math.max((qy * ratio + ey) / b, 0), 1)
    const t = Math.hypot(tx, ty)
    // At the center every direction is as near: take the minor axis.
    tx = t > 1e-9 ? tx / t : 0
    ty = t > 1e-9 ? ty / t : 1
  }
  const distance = Math.hypot(px - a * tx, py - b * ty)
  return (px / a) * (px / a) + (py / b) * (py / b) < 1 ? -distance : distance
}

/** Signed distance in CSS pixels from screen point (`x`, `y`) to `ellipse` (`< 0` inside). */
export function ellipseDistance(x: number, y: number, ellipse: ScreenEllipse): number {
  const dx = x - ellipse.center.x
  const dy = y - ellipse.center.y
  const cos = Math.cos(ellipse.angle)
  const sin = Math.sin(ellipse.angle)
  return sdEllipseCpu(dx * cos + dy * sin, dy * cos - dx * sin, ellipse.radii.x, ellipse.radii.y)
}

/**
 * Distance in CSS pixels from screen point (`x`, `y`) to the outline of `ellipse`, minus `halfWidth` (a ring's signed
 * distance); with a `cut`, to the kept side only, with round ends at the cut. Behind the cut it is the nearest end or,
 * if nearer, the cut plus `cutHeight` (at most the true distance, exact for a ring seen edge-on: a line from either side).
 */
export function ringDistance(x: number, y: number, ellipse: ScreenEllipse, halfWidth: number, cut?: ScreenCut): number {
  if (cut && (x - cut.start.x) * cut.normal.x + (y - cut.start.y) * cut.normal.y < 0) {
    const ends = Math.min(Math.hypot(x - cut.start.x, y - cut.start.y), Math.hypot(x - cut.end.x, y - cut.end.y))
    const across = segmentDistance(x, y, cut.start.x, cut.start.y, cut.end.x, cut.end.y) + cutHeight(ellipse, cut)
    return Math.min(ends, across) - halfWidth
  }
  return Math.abs(ellipseDistance(x, y, ellipse)) - halfWidth
}

/** How far in CSS pixels the side of `ellipse` that `cut` keeps rises over the cut's line: its support minus the cut's. */
export function cutHeight(ellipse: ScreenEllipse, cut: ScreenCut): number {
  const cos = Math.cos(ellipse.angle)
  const sin = Math.sin(ellipse.angle)
  const {x: nx, y: ny} = cut.normal
  const support = Math.hypot(ellipse.radii.x * (nx * cos + ny * sin), ellipse.radii.y * (ny * cos - nx * sin))
  return support + (ellipse.center.x - cut.start.x) * nx + (ellipse.center.y - cut.start.y) * ny
}

/** Distance in CSS pixels from screen point (`px`, `py`) to the segment from (`ax`, `ay`) to (`bx`, `by`). */
export function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax
  const aby = by - ay
  const h = Math.min(Math.max(((px - ax) * abx + (py - ay) * aby) / Math.max(abx * abx + aby * aby, 1e-12), 0), 1)
  return Math.hypot(px - ax - abx * h, py - ay - aby * h)
}

/** Signed distance in CSS pixels from screen point (`x`, `y`) to the part of `ellipse` that `sector` covers (`< 0` inside). */
export function sectorDistance(x: number, y: number, ellipse: ScreenEllipse, sector: ScreenSector): number {
  const inEllipse = ellipseDistance(x, y, ellipse)
  if (sector.full) return inEllipse
  const dx = x - ellipse.origin.x
  const dy = y - ellipse.origin.y
  const start = -(dx * sector.startNormal.x + dy * sector.startNormal.y)
  const end = -(dx * sector.endNormal.x + dy * sector.endNormal.y)
  return Math.max(inEllipse, sector.wide ? Math.min(start, end) : Math.max(start, end))
}

/**
 * Signed distance in CSS pixels from screen point (`x`, `y`) to the convex quad `corners` in either winding (`< 0`
 * inside): inside, the point is on the same side of all four edges (on one edge's line, three).
 */
export function quadDistance(x: number, y: number, corners: readonly Vector2[]): number {
  let distance = Infinity
  let sides = 0
  for (let i = 0; i < 4; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 4]
    distance = Math.min(distance, segmentDistance(x, y, a.x, a.y, b.x, b.y))
    sides += Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x))
  }
  return Math.abs(sides) > 2.5 ? -distance : distance
}

/**
 * Signed distance in CSS pixels from screen point (`x`, `y`) to the image of a box from its `projectBox` `corners`
 * (`< 0` inside): to the union of its faces, the faces turned away included, so it needs no facing.
 */
export function boxDistance(x: number, y: number, corners: readonly Vector2[]): number {
  let distance = Infinity
  for (const face of BOX_FACES) {
    for (let i = 0; i < 4; i++) _faceCorners[i] = corners[face[i]]
    distance = Math.min(distance, quadDistance(x, y, _faceCorners))
  }
  return distance
}

/** Shader `sdEllipseCpu`: signed distance from local point `p` to the axis-aligned ellipse with semi-axes `radii`. */
export const sdEllipse = Fn(([p, radii]: [Node<'vec2'>, Node<'vec2'>]) => {
  const a = max(radii.x, float(1e-6))
  const b = radii.y
  const q = abs(p)
  const result = length(vec2(max(q.x.sub(a), 0.0), q.y)).toVar()
  If(b.greaterThan(a.mul(FLAT_ELLIPSE)), () => {
    const t = vec2(Math.SQRT1_2, Math.SQRT1_2).toVar()
    const focal = a.mul(a).sub(b.mul(b))
    for (let i = 0; i < 3; i++) {
      const evolute = vec2(focal.mul(t.x.mul(t.x).mul(t.x)).div(a), focal.negate().mul(t.y.mul(t.y).mul(t.y)).div(b))
      const toCurve = vec2(a.mul(t.x), b.mul(t.y)).sub(evolute)
      const toPoint = q.sub(evolute)
      const ratio = length(toCurve).div(max(length(toPoint), float(1e-9)))
      const next = clamp(toPoint.mul(ratio).add(evolute).div(vec2(a, b)), 0.0, 1.0)
      t.assign(select(length(next).greaterThan(1e-9), normalize(next), vec2(0.0, 1.0)))
    }
    const nearest = vec2(a.mul(t.x), b.mul(t.y))
    const distance = length(q.sub(nearest))
    const scaled = q.div(vec2(a, b))
    result.assign(select(dot(scaled, scaled).lessThan(1.0), distance.negate(), distance))
  })
  return result
})

/** Shader `quadDistance`: signed distance from `p` to the convex quad `a`, `b`, `c`, `d` in either winding. */
export const sdConvexQuad = Fn(([p, a, b, c, d]: [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>, Node<'vec2'>, Node<'vec2'>]) => {
  const corners = [a, b, c, d]
  let distance: Node<'float'> = float(1e9)
  let sides: Node<'float'> = float(0.0)
  for (let i = 0; i < 4; i++) {
    const start = corners[i]
    const end = corners[(i + 1) % 4]
    distance = min(distance, sdSegment2D(p, start, end))
    const edge = end.sub(start)
    const toPoint = p.sub(start)
    sides = sides.add(sign(edge.x.mul(toPoint.y).sub(edge.y.mul(toPoint.x))))
  }
  return select(abs(sides).greaterThan(2.5), distance.negate(), distance)
})
