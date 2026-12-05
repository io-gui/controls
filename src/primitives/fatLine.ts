import { BufferGeometry, Float32BufferAttribute, Node } from 'three/webgpu'
import {
  If,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  float,
  length,
  max,
  mix,
  viewportSize,
  select,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'

/** Clamped foreground half-width in physical pixels (minimum 0.5px so hairlines never vanish). */
export function fatLineHalfWidthPx(lineWidthPx: Node<'float'>): Node<'float'> {
  return max(lineWidthPx.mul(0.5), float(0.5))
}

export interface FatLineOptions {
  /** Inward trim from endpoint A in physical screen pixels when endpoint A is in front of the camera. */
  startGapPx?: Node<'float'>
  /** Inward trim from endpoint B in physical screen pixels when endpoint B is in front of the camera. */
  endGapPx?: Node<'float'>
  /** Extra uniform outline expansion added on top of the clamped foreground half-width, in physical pixels. */
  outlinePx?: Node<'float'>
  /** Antialiased round cap at endpoint A (`1`, default) vs flush butt cap (`0`, avoids overlap on smooth polylines). */
  startCap?: Node<'float'>
  /** Antialiased round cap at endpoint B (`1`, default) vs flush butt cap (`0`, avoids overlap on smooth polylines). */
  endCap?: Node<'float'>
}

/**
 * Computes screen-expanded fat-line clip position from two world-space endpoints `worldA` and `worldB`.
 * Clips segments against the WebGPU near plane (`clip.z = 0`) so lines crossing behind the camera never invert.
 * Returns `{clipPos, perpW, alongW, segLen, halfWidthPx, depthData}`:
 * - `perpW`/`alongW` are weighted by `clipP.w` so dividing by `depthData.x` yields exact screen-space coordinates.
 * - `depthData = (clipP.w, ndcZA, ndcZB)` lets `fatLineDepth` recover identical NDC depth across depth/outline/stroke quads.
 */
export function expandFatLineWorld(
  worldA: Node<'vec3'>,
  worldB: Node<'vec3'>,
  end: Node<'float'>,
  side: Node<'float'>,
  lineWidthPx: Node<'float'>,
  options?: FatLineOptions,
) {
  const viewProj = cameraProjectionMatrix.mul(cameraViewMatrix)
  const clipA = viewProj.mul(vec4(worldA, 1.0)).toVar()
  const clipB = viewProj.mul(vec4(worldB, 1.0)).toVar()
  return expandFatLineClip(clipA, clipB, end, side, lineWidthPx, options)
}

/**
 * Screen-expands a segment given clip-space endpoints `rawClipA` and `rawClipB` (WebGPU clip space, near at `z = 0`).
 */
export function expandFatLineClip(
  rawClipA: Node<'vec4'>,
  rawClipB: Node<'vec4'>,
  end: Node<'float'>,
  side: Node<'float'>,
  lineWidthPx: Node<'float'>,
  options: FatLineOptions = {},
) {
  const {startGapPx, endGapPx, outlinePx, startCap, endCap} = options
  const clipA = rawClipA.toVar()
  const clipB = rawClipB.toVar()
  const outClip = vec4(0.0, 0.0, -2.0, 1.0).toVar()
  const outDepth = vec3(1.0, 1.0, 1.0).toVar()
  const outPerpW = float(0.0).toVar()
  const outAlongW = float(0.0).toVar()
  const outSegLen = float(0.0).toVar()
  const fgHalfW = fatLineHalfWidthPx(lineWidthPx)
  const halfW = (outlinePx ? fgHalfW.add(outlinePx) : fgHalfW).toVar()
  const expand = halfW.add(1.0).toVar()

  const bothBehind = clipA.z.lessThan(0.0).and(clipB.z.lessThan(0.0))
  If(bothBehind.not(), () => {
    // Clip endpoints against WebGPU near plane z = 0 (exact for both perspective and orthographic cameras).
    If(clipA.z.lessThan(0.0), () => {
      const t = clipA.z.div(clipA.z.sub(clipB.z))
      clipA.assign(mix(clipA, clipB, t))
    })
    If(clipB.z.lessThan(0.0), () => {
      const t = clipB.z.div(clipB.z.sub(clipA.z))
      clipB.assign(mix(clipB, clipA, t))
    })

    const ndcA = clipA.xy.div(clipA.w)
    const ndcB = clipB.xy.div(clipB.w)
    const vpHalf = viewportSize.mul(0.5)
    const delta = ndcB.sub(ndcA).mul(vpHalf)
    const segLen = length(delta)
    const gapA = startGapPx
      ? select(rawClipA.z.greaterThanEqual(0.0).and(rawClipA.w.greaterThan(0.0)), startGapPx, float(0.0))
      : float(0.0)
    const gapB = endGapPx
      ? select(rawClipB.z.greaterThanEqual(0.0).and(rawClipB.w.greaterThan(0.0)), endGapPx, float(0.0))
      : float(0.0)
    const trimmedLen = segLen.sub(gapA).sub(gapB)

    If(trimmedLen.greaterThan(1e-4), () => {
      if (startGapPx || endGapPx) {
        const origA = clipA.toVar()
        const origB = clipB.toVar()
        if (startGapPx) {
          If(gapA.greaterThan(0.0), () => {
            // Exact 3D parameter `s` matching screen-space fraction `u = gap / segLen` (perspective-correct depth).
            const u = gapA.div(segLen)
            const s = u.mul(origA.w).div(u.mul(origA.w).add(float(1.0).sub(u).mul(origB.w)))
            clipA.assign(mix(origA, origB, s))
          })
        }
        if (endGapPx) {
          If(gapB.greaterThan(0.0), () => {
            const u = gapB.div(segLen)
            const s = u.mul(origB.w).div(u.mul(origB.w).add(float(1.0).sub(u).mul(origA.w)))
            clipB.assign(mix(origB, origA, s))
          })
        }
      }
      const dir = delta.div(segLen)
      const perp = vec2(dir.y.negate(), dir.x)
      const clipP = mix(clipA, clipB, end)
      const capA = startCap ? expand.mul(startCap) : expand
      const capB = endCap ? expand.mul(endCap) : expand
      const alongOffset = select(end.lessThan(0.5), capA.negate(), capB)
      const alongPx = select(end.lessThan(0.5), capA.negate(), trimmedLen.add(capB))
      const perpPx = side.mul(expand)
      const offsetPx = dir.mul(alongOffset).add(perp.mul(perpPx))
      const clipOffset = offsetPx.mul(2.0).div(viewportSize).mul(clipP.w)
      const ndcZA = clamp(clipA.z.div(clipA.w), 0.0, 1.0)
      const ndcZB = clamp(clipB.z.div(clipB.w), 0.0, 1.0)
      outClip.assign(vec4(clipP.xy.add(clipOffset), clipP.z, clipP.w))
      outDepth.assign(vec3(clipP.w, ndcZA, ndcZB))
      outPerpW.assign(perpPx.mul(clipP.w))
      outAlongW.assign(alongPx.mul(clipP.w))
      outSegLen.assign(trimmedLen)
    })
  })

  return {
    clipPos: outClip,
    perpW: outPerpW,
    alongW: outAlongW,
    segLen: outSegLen,
    halfWidthPx: halfW,
    depthData: outDepth,
  }
}

/**
 * Exact screen-space NDC depth along a fat-line segment (`mix(ndcZA, ndcZB, clamp(alongPx / segLen, 0, 1))`),
 * guaranteed identical across depth, outline, and stroke passes regardless of cap expansion or foreshortening.
 */
export function fatLineDepth(
  alongW: Node<'float'>,
  segLen: Node<'float'>,
  depthData: Node<'vec3'>,
): Node<'float'> {
  const alongPx = alongW.div(max(depthData.x, float(1e-6)))
  const u = clamp(alongPx.div(max(segLen, float(1e-4))), 0.0, 1.0)
  return mix(depthData.y, depthData.z, u)
}

/**
 * Antialiased capsule / fat-line coverage from clip-w-weighted `(perpW, alongW)`, `segLen`, `clipW`, and `halfWidthPx`.
 */
export function fatLineAlpha(
  perpW: Node<'float'>,
  alongW: Node<'float'>,
  segLen: Node<'float'>,
  clipW: Node<'float'>,
  halfWidthPx: Node<'float'>,
): Node<'float'> {
  const invW = float(1.0).div(max(clipW, float(1e-6)))
  const perpPx = perpW.mul(invW)
  const alongPx = alongW.mul(invW)
  const dAlong = max(float(0.0), max(alongPx.negate(), alongPx.sub(segLen)))
  const dist = length(vec2(perpPx, dAlong))
  return float(1.0).sub(smoothstep(halfWidthPx.sub(0.5), halfWidthPx.add(0.5), dist))
}

export type Segment3D = readonly [a: readonly [number, number, number], b: readonly [number, number, number]]

/**
 * Static fat-line base geometry for `segments`:
 * - `position`: `(end: 0|1, side: -1|1, segIndex)`
 * - `aLocalA`: endpoint A `(x, y, z)`
 * - `aLocalB`: endpoint B `(x, y, z)`
 */
export function createFatLineBaseGeometry(segments: readonly Segment3D[]): BufferGeometry {
  const count = segments.length
  const positions = new Float32Array(count * 4 * 3)
  const localA = new Float32Array(count * 4 * 3)
  const localB = new Float32Array(count * 4 * 3)
  const indices: number[] = []
  const corners: readonly [number, number][] = [[0, -1], [1, -1], [1, 1], [0, 1]]

  for (let s = 0; s < count; s++) {
    const [a, b] = segments[s]
    const baseVertex = s * 4
    for (let c = 0; c < 4; c++) {
      const i3 = (baseVertex + c) * 3
      positions[i3] = corners[c][0]
      positions[i3 + 1] = corners[c][1]
      positions[i3 + 2] = s
      localA[i3] = a[0]
      localA[i3 + 1] = a[1]
      localA[i3 + 2] = a[2]
      localB[i3] = b[0]
      localB[i3 + 1] = b[1]
      localB[i3 + 2] = b[2]
    }
    indices.push(baseVertex, baseVertex + 1, baseVertex + 2, baseVertex, baseVertex + 2, baseVertex + 3)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aLocalA', new Float32BufferAttribute(localA, 3))
  geometry.setAttribute('aLocalB', new Float32BufferAttribute(localB, 3))
  geometry.setIndex(indices)
  return geometry
}

/**
 * Static mixed base geometry combining a screen-facing icon quad (`partType = 0`) and 3D fat-line segments
 * (`partType = 1`) into one draw call:
 * - `position`: `(uOrEnd, vOrSide, partType)`
 * - `aLocalA`, `aLocalB`: segment endpoints (zero on icon quad)
 */
export function createIconAndLinesBaseGeometry(segments: readonly Segment3D[]): BufferGeometry {
  const segCount = segments.length
  const vertexCount = 4 + segCount * 4
  const positions = new Float32Array(vertexCount * 3)
  const localA = new Float32Array(vertexCount * 3)
  const localB = new Float32Array(vertexCount * 3)
  const indices: number[] = []

  // Quad 0: 2D icon (partType = 0)
  const quadCorners: readonly [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  for (let c = 0; c < 4; c++) {
    positions[c * 3] = quadCorners[c][0]
    positions[c * 3 + 1] = quadCorners[c][1]
    positions[c * 3 + 2] = 0
  }
  indices.push(0, 1, 2, 0, 2, 3)

  // Quads 1..segCount: 3D fat-line segments (partType = 1)
  const lineCorners: readonly [number, number][] = [[0, -1], [1, -1], [1, 1], [0, 1]]
  for (let s = 0; s < segCount; s++) {
    const [a, b] = segments[s]
    const baseVertex = 4 + s * 4
    for (let c = 0; c < 4; c++) {
      const i3 = (baseVertex + c) * 3
      positions[i3] = lineCorners[c][0]
      positions[i3 + 1] = lineCorners[c][1]
      positions[i3 + 2] = 1
      localA[i3] = a[0]
      localA[i3 + 1] = a[1]
      localA[i3 + 2] = a[2]
      localB[i3] = b[0]
      localB[i3 + 1] = b[1]
      localB[i3 + 2] = b[2]
    }
    indices.push(baseVertex, baseVertex + 1, baseVertex + 2, baseVertex, baseVertex + 2, baseVertex + 3)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aLocalA', new Float32BufferAttribute(localA, 3))
  geometry.setAttribute('aLocalB', new Float32BufferAttribute(localB, 3))
  geometry.setIndex(indices)
  return geometry
}

/** 12 edges of a unit cube `[-0.5, +0.5]^3`. */
export const UNIT_BOX_SEGMENTS: readonly Segment3D[] = [
  [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5]],
  [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5]],
  [[0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]],
  [[-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]],
  [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5]],
  [[0.5, -0.5, 0.5], [0.5, 0.5, 0.5]],
  [[0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]],
  [[-0.5, 0.5, 0.5], [-0.5, -0.5, 0.5]],
  [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5]],
  [[0.5, -0.5, -0.5], [0.5, -0.5, 0.5]],
  [[0.5, 0.5, -0.5], [0.5, 0.5, 0.5]],
  [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5]],
]
