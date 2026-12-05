import { Vector3 } from 'three/webgpu';
import { abs, float, max, min, select, vec2, vec4, } from 'three/tsl';
import { expandFatLineClip } from './fatLine.js';
import { sdSegment2D } from './sdf.js';
/** X / Y / Z colors of axes and of the move gizmo's arrows. */
export const AXIS_COLORS = { x: 0xff3352, y: 0x8bdc00, z: 0x2890ff };
const _ray = new Vector3();
const _direction = new Vector3();
/**
 * How much of an arrow's length shows on screen: the sine of the angle between `start -> end` and the view ray through
 * `start` (camera forward for orthographic cameras). `1` across the view, `0` pointing at or away from the viewer.
 */
export function arrowForeshortening(camera, start, end) {
    _direction.subVectors(end, start);
    const arrowLength = _direction.length();
    if (arrowLength < 1e-9)
        return 0;
    _direction.divideScalar(arrowLength);
    if (camera.isOrthographicCamera)
        camera.getWorldDirection(_ray);
    else
        _ray.setFromMatrixPosition(camera.matrixWorld).sub(start).normalize();
    return _ray.cross(_direction).length();
}
/**
 * Screen-expands the one quad that draws an arrow from clip-space `clipStart` to `clipEnd` (fat-line base geometry
 * `end` / `side`), wide enough for the head plus `paddingPx` (outline). Clips at the near plane and applies
 * the gaps like `expandFatLineClip`, whose `perpW` / `alongW` / `segLen` / `clipW` it returns for `arrowDistance`.
 * Hidden when the trimmed arrow is no longer than its head.
 */
export function expandArrowClip(clipStart, clipEnd, end, side, shape, paddingPx) {
    const halfExtent = max(shape.shaftHalfWidth, shape.headHalfWidth).add(paddingPx);
    const line = expandFatLineClip(clipStart, clipEnd, end, side, halfExtent.mul(2.0), {
        startGapPx: shape.startGap,
        endGapPx: shape.endGap,
    });
    const visible = line.segLen.greaterThan(shape.headLength);
    return { ...line, clipPos: select(visible, line.clipPos, vec4(0.0, 0.0, -2.0, 1.0)) };
}
/**
 * Signed distance in physical pixels (`< 0` inside) from a fragment of `expandArrowClip` to the arrow: a shaft with a
 * round start cap up to the head's base, then a triangle head whose tip sits at the trimmed end.
 */
export function arrowDistance(perpW, alongW, segLen, clipW, shape) {
    const invW = float(1.0).div(max(clipW, float(1e-6)));
    const p = vec2(perpW.mul(invW), alongW.mul(invW));
    const { shaftHalfWidth, headLength, headHalfWidth } = shape;
    const shaft = sdSegment2D(p, vec2(0.0, 0.0), vec2(0.0, segLen.sub(headLength))).sub(shaftHalfWidth);
    const q = vec2(abs(p.x), p.y.sub(segLen));
    const corner = vec2(headHalfWidth, headLength.negate());
    const edge = min(sdSegment2D(q, vec2(0.0, 0.0), corner), sdSegment2D(q, vec2(0.0, headLength.negate()), corner));
    const inside = q.x.mul(headLength).add(q.y.mul(headHalfWidth)).lessThan(0.0).and(q.y.greaterThan(headLength.negate()));
    const head = select(inside, edge.negate(), edge);
    return select(headLength.greaterThan(0.0), min(shaft, head), shaft);
}
function segmentDistance(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const h = Math.min(Math.max(((px - ax) * abx + (py - ay) * aby) / Math.max(abx * abx + aby * aby, 1e-12), 0), 1);
    return Math.hypot(px - ax - abx * h, py - ay - aby * h);
}
/**
 * CPU `arrowDistance`: signed distance in CSS pixels from screen point (`x`, `y`) to an arrow drawn from screen `start`
 * to `end`; `Infinity` where the shader hides it (trimmed length no longer than the head).
 */
export function arrowScreenDistance(x, y, start, end, shape) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const screenLength = Math.hypot(dx, dy);
    const startGap = shape.startGap ?? 0;
    const trimmed = screenLength - startGap - (shape.endGap ?? 0);
    const { shaftHalfWidth, headLength, headHalfWidth } = shape;
    if (trimmed <= Math.max(headLength, 1e-4))
        return Infinity;
    const ux = dx / screenLength;
    const uy = dy / screenLength;
    const rx = x - start.x - ux * startGap;
    const ry = y - start.y - uy * startGap;
    const along = rx * ux + ry * uy;
    const perp = Math.abs(ry * ux - rx * uy);
    const shaft = segmentDistance(perp, along, 0, 0, 0, trimmed - headLength) - shaftHalfWidth;
    if (headLength <= 0)
        return shaft;
    const qy = along - trimmed;
    const edge = Math.min(segmentDistance(perp, qy, 0, 0, headHalfWidth, -headLength), segmentDistance(perp, qy, 0, -headLength, headHalfWidth, -headLength));
    const inside = perp * headLength + qy * headHalfWidth < 0 && qy > -headLength;
    return Math.min(shaft, inside ? -edge : edge);
}
