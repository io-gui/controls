import { BufferGeometry, Float32BufferAttribute, Node, WebGLCoordinateSystem, type NodeBuilder } from 'three/webgpu'
import {
  Fn,
  If,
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
 * How far clip-space `clip` lies in front of the near plane (`< 0` behind it), linear along a segment: `z` in WebGPU's
 * clip space, `z + w` in that of `WebGPURenderer`'s WebGL2 backend, whose near plane is at `z = -w`, and `w - z` on either
 * with a reversed depth buffer, which puts it at `z = w`.
 */
export const nearPlaneDistance = Fn(([clip]: [Node<'vec4'>], {renderer}: NodeBuilder) => {
  if (renderer.reversedDepthBuffer) return clip.w.sub(clip.z)
  return renderer.coordinateSystem === WebGLCoordinateSystem ? clip.z.add(clip.w) : clip.z
})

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
  const localPx = corner.mul(quadRadiusPx).toVar()

  If(nearPlaneDistance(clipCenter).greaterThanEqual(0.0).and(clipCenter.w.greaterThan(0.0)), () => {
    const clipOffset = localPx.mul(2.0).div(viewportSize).mul(clipCenter.w)
    outClip.assign(vec4(clipCenter.xy.add(clipOffset), clipCenter.z, clipCenter.w))
  })

  return {clipPos: outClip, localPx}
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
