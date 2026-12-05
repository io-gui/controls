import { Node } from 'three/webgpu'
import { abs, floor, mod, screenCoordinate, step } from 'three/tsl'

/**
 * Whether translucent helper and gizmo fills are dithered (ADR-0037): one switch for every view. Scene materials never
 * read it.
 */
export const DITHERED_FILLS = true

/** M2 of the Bayer recursion, `[[0, 2], [3, 1]]` at (column, row) `cell` with 0 / 1 coordinates. */
function bayer2(cell: Node<'vec2'>): Node<'float'> {
  return abs(cell.x.sub(cell.y)).mul(2.0).add(cell.y)
}

/** Ordered-dither threshold in (0, 1) of the fragment's physical pixel: the 4x4 Bayer matrix, `4 M2(fine) + M2(coarse)`. */
export function bayer4Threshold(): Node<'float'> {
  const pixel = floor(screenCoordinate.xy)
  const fine = mod(pixel, 2.0)
  const coarse = mod(floor(pixel.mul(0.5)), 2.0)
  return bayer2(fine).mul(4.0).add(bayer2(coarse)).add(0.5).div(16.0)
}

/**
 * Opacity of a translucent helper or gizmo fill: with `DITHERED_FILLS`, 0 or 1 per pixel so that the share of kept pixels
 * is `opacity` (16 levels); else `opacity`, blended. Only fill opacity goes through it, never anti-aliased edge coverage.
 */
export function ditherAlpha(opacity: Node<'float'>): Node<'float'> {
  return DITHERED_FILLS ? step(bayer4Threshold(), opacity) : opacity
}
