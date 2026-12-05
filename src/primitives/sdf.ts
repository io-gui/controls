import { BufferGeometry, Float32BufferAttribute, Node } from 'three/webgpu'
import {
  Fn,
  If,
  abs,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  dot,
  float,
  length,
  max,
  viewportSize,
  smoothstep,
  vec4,
} from 'three/tsl'

/**
 * Expands a constant-CSS-size 2D screen-facing quad centered at `worldPos`.
 * `quadRadiusPx` is the quad half-extent in physical pixels (including stroke & AA padding).
 */
export function expandScreenQuad(
  worldPos: Node<'vec3'>,
  corner: Node<'vec2'>,
  quadRadiusPx: Node<'float'>,
) {
  const clipCenter = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(worldPos, 1.0)).toVar()
  const outClip = vec4(0.0, 0.0, -2.0, 1.0).toVar()
  const outDepth = float(1.0).toVar()
  const localPx = corner.mul(quadRadiusPx).toVar()

  If(clipCenter.z.greaterThanEqual(0.0).and(clipCenter.w.greaterThan(0.0)), () => {
    const clipOffset = localPx.mul(2.0).div(viewportSize).mul(clipCenter.w)
    outClip.assign(vec4(clipCenter.xy.add(clipOffset), clipCenter.z, clipCenter.w))
    outDepth.assign(clamp(clipCenter.z.div(clipCenter.w), 0.0, 1.0))
  })

  return {clipPos: outClip, localPx, depth: outDepth}
}

/** World units per physical pixel at `worldPos` (works identically for perspective and orthographic cameras). */
export function worldPerPixelNode(clipW: Node<'float'>): Node<'float'> {
  const projY = abs(cameraProjectionMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).y)
  return clipW.mul(2.0).div(max(projY.mul(viewportSize.y), float(1e-6)))
}

/** 2D distance from point `p` to line segment `a`–`b`. */
export const sdSegment2D = Fn(([p, a, b]: [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>]) => {
  const pa = p.sub(a)
  const ba = b.sub(a)
  const h = clamp(dot(pa, ba).div(max(dot(ba, ba), float(1e-6))), 0.0, 1.0)
  return length(pa.sub(ba.mul(h)))
})

/** Signed 2D distance from point `p` to a circle of radius `r` centered at the origin (`< 0` inside). */
export function sdCircle(p: Node<'vec2'>, r: Node<'float'>): Node<'float'> {
  return length(p).sub(r)
}

/** Unsigned 2D distance from point `p` to a ring (circle outline) of radius `r` centered at the origin. */
export function sdRing(p: Node<'vec2'>, r: Node<'float'>): Node<'float'> {
  return abs(sdCircle(p, r))
}

/** Antialiased 2D SDF stroke coverage from unsigned distance `dist` and `halfWidth` (both in physical pixels). */
export function sdfStroke(dist: Node<'float'>, halfWidth: Node<'float'>): Node<'float'> {
  return float(1.0).sub(smoothstep(halfWidth.sub(0.55), halfWidth.add(0.55), dist))
}

/** Antialiased 2D SDF fill coverage from signed distance `sd` (`< 0` inside) in physical pixels. */
export function sdfFill(sd: Node<'float'>): Node<'float'> {
  return float(1.0).sub(smoothstep(float(-0.6), float(0.6), sd))
}

/** Static 4-vertex quad `position = (cornerX, cornerY, 0)` in `[-1, 1]^2`. */
export function createQuadBaseGeometry(): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    -1, -1, 0,
    1, -1, 0,
    1, 1, 0,
    -1, 1, 0,
  ], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  return geometry
}
