import { BufferGeometry, Float32BufferAttribute, Node } from 'three/webgpu'
import {
  If,
  float,
  length,
  max,
  mix,
  viewportSize,
  select,
  vec2,
  vec4,
} from 'three/tsl'
import { nearPlaneDistance } from './sdf.js'

export interface FatLineOptions {
  /** Inward trim from endpoint A in physical screen pixels when endpoint A is in front of the camera. */
  startGapPx?: Node<'float'>
  /** Inward trim from endpoint B in physical screen pixels when endpoint B is in front of the camera. */
  endGapPx?: Node<'float'>
}

/**
 * Screen-expands a segment given clip-space endpoints `rawClipA` and `rawClipB`, cut at the near plane.
 * Returns `{clipPos, perpW, alongW, segLen, clipW}`: `perpW` / `alongW` are weighted by the vertex's `clipW`, so dividing
 * the interpolated values by the interpolated `clipW` yields exact screen-space coordinates; `segLen` is the trimmed
 * length in physical pixels.
 */
export function expandFatLineClip(
  rawClipA: Node<'vec4'>,
  rawClipB: Node<'vec4'>,
  end: Node<'float'>,
  side: Node<'float'>,
  lineWidthPx: Node<'float'>,
  options: FatLineOptions = {},
) {
  const {startGapPx, endGapPx} = options
  const clipA = rawClipA.toVar()
  const clipB = rawClipB.toVar()
  const outClip = vec4(0.0, 0.0, -2.0, 1.0).toVar()
  const outClipW = float(1.0).toVar()
  const outPerpW = float(0.0).toVar()
  const outAlongW = float(0.0).toVar()
  const outSegLen = float(0.0).toVar()
  // At least 0.5px so hairlines never vanish.
  const halfW = max(lineWidthPx.mul(0.5), float(0.5)).toVar()
  const expand = halfW.add(1.0).toVar()

  const nearA = nearPlaneDistance(rawClipA).toVar()
  const nearB = nearPlaneDistance(rawClipB).toVar()
  If(nearA.lessThan(0.0).and(nearB.lessThan(0.0)).not(), () => {
    // Cut at the near plane (exact for both perspective and orthographic cameras).
    If(nearA.lessThan(0.0), () => {
      clipA.assign(mix(clipA, clipB, nearA.div(nearA.sub(nearB))))
    })
    If(nearB.lessThan(0.0), () => {
      clipB.assign(mix(clipB, clipA, nearB.div(nearB.sub(nearA))))
    })

    const ndcA = clipA.xy.div(clipA.w)
    const ndcB = clipB.xy.div(clipB.w)
    const vpHalf = viewportSize.mul(0.5)
    const delta = ndcB.sub(ndcA).mul(vpHalf)
    const segLen = length(delta)
    const gapA = startGapPx
      ? select(nearA.greaterThanEqual(0.0).and(rawClipA.w.greaterThan(0.0)), startGapPx, float(0.0))
      : float(0.0)
    const gapB = endGapPx
      ? select(nearB.greaterThanEqual(0.0).and(rawClipB.w.greaterThan(0.0)), endGapPx, float(0.0))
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
      const alongOffset = select(end.lessThan(0.5), expand.negate(), expand)
      const alongPx = select(end.lessThan(0.5), expand.negate(), trimmedLen.add(expand))
      const perpPx = side.mul(expand)
      const offsetPx = dir.mul(alongOffset).add(perp.mul(perpPx))
      const clipOffset = offsetPx.mul(2.0).div(viewportSize).mul(clipP.w)
      outClip.assign(vec4(clipP.xy.add(clipOffset), clipP.z, clipP.w))
      outClipW.assign(clipP.w)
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
    clipW: outClipW,
  }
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
