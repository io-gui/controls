import { describe, it, expect } from 'vitest'
import { OrthographicCamera, PerspectiveCamera, Quaternion, Vector2, Vector3 } from 'three/webgpu'
import { projectToPixels } from '../utils/camera.js'
import {
  ScreenCut,
  ScreenEllipse,
  boxDistance,
  ellipseDistance,
  frontHalfCut,
  projectBox,
  projectCircle,
  projectLine,
  projectQuad,
  quadDistance,
  ringDistance,
  sdEllipseCpu,
} from './projected.js'

const WIDTH = 400
const HEIGHT = 300

function perspective(position: Vector3, target = new Vector3()) {
  const camera = new PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 100)
  camera.position.copy(position)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  return camera
}

function orthographic(position: Vector3) {
  const camera = new OrthographicCamera(-4, 4, 3, -3, 0.1, 100)
  camera.position.copy(position)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

/** Orthonormal u, v spanning the plane perpendicular to `axis`. */
function basis(axis: Vector3) {
  const u = new Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize()
  const v = new Vector3().crossVectors(axis, u)
  return [u, v]
}

/** Pixel images of `count` points of the circle. */
function sampleCircle(camera: PerspectiveCamera | OrthographicCamera, center: Vector3, u: Vector3, v: Vector3, radius: number, count = 72) {
  const points: Vector3[] = []
  for (let i = 0; i < count; i++) {
    const t = i / count * Math.PI * 2
    const point = center.clone().addScaledVector(u, Math.cos(t) * radius).addScaledVector(v, Math.sin(t) * radius)
    points.push(projectToPixels(camera, point, WIDTH, HEIGHT, new Vector3()))
  }
  return points
}

/** `(x / a)^2 + (y / b)^2` of a pixel point in the ellipse's frame: 1 on the ellipse. */
function ellipseEquation(ellipse: ScreenEllipse, x: number, y: number) {
  const dx = x - ellipse.center.x
  const dy = y - ellipse.center.y
  const cos = Math.cos(ellipse.angle)
  const sin = Math.sin(ellipse.angle)
  return ((dx * cos + dy * sin) / ellipse.radii.x) ** 2 + ((dy * cos - dx * sin) / ellipse.radii.y) ** 2
}

/** Distance to an axis-aligned ellipse by dense sampling, signed like `sdEllipseCpu`. */
function bruteEllipseDistance(x: number, y: number, a: number, b: number) {
  let distance = Infinity
  for (let i = 0; i < 20000; i++) {
    const t = i / 20000 * Math.PI * 2
    distance = Math.min(distance, Math.hypot(x - a * Math.cos(t), y - b * Math.sin(t)))
  }
  return b > 0 && (x / a) ** 2 + (y / b) ** 2 < 1 ? -distance : distance
}

describe('projected shapes', () => {
  it('projects a circle to its exact image under perspective: every point of the circle lies on the ellipse', () => {
    const camera = perspective(new Vector3(3, 4, 10))
    const center = new Vector3(0.5, -0.3, 1)
    const [u, v] = basis(new Vector3(0.3, 1, 0.4).normalize())
    const ellipse = new ScreenEllipse()
    expect(projectCircle(camera, center, u, v, 1.5, WIDTH, HEIGHT, ellipse)).toBe(true)
    expect(ellipse.radii.x).toBeGreaterThanOrEqual(ellipse.radii.y)
    for (const point of sampleCircle(camera, center, u, v, 1.5)) {
      expect(ellipseEquation(ellipse, point.x, point.y)).toBeCloseTo(1, 6)
      expect(Math.abs(ellipseDistance(point.x, point.y, ellipse))).toBeLessThan(1e-3)
    }
    // Under perspective the ellipse's center is not the image of the circle's center.
    const origin = projectToPixels(camera, center, WIDTH, HEIGHT, new Vector3())
    expect(ellipse.origin.x).toBeCloseTo(origin.x, 6)
    expect(ellipse.origin.y).toBeCloseTo(origin.y, 6)
    expect(ellipse.center.distanceTo(ellipse.origin)).toBeGreaterThan(0.5)
  })

  it('projects under orthographic cameras, where the center lands on the center', () => {
    const camera = orthographic(new Vector3(2, 5, 6))
    const center = new Vector3(1, 0, -0.5)
    const [u, v] = basis(new Vector3(1, 0.2, 0.1).normalize())
    const ellipse = new ScreenEllipse()
    expect(projectCircle(camera, center, u, v, 2, WIDTH, HEIGHT, ellipse)).toBe(true)
    for (const point of sampleCircle(camera, center, u, v, 2)) expect(ellipseEquation(ellipse, point.x, point.y)).toBeCloseTo(1, 6)
    expect(ellipse.center.distanceTo(ellipse.origin)).toBeLessThan(1e-6)
  })

  it('flattens a circle seen edge-on to a segment, and refuses one reaching behind the camera', () => {
    // The camera lies in the circle's plane.
    const camera = perspective(new Vector3(0, 0, 8), new Vector3(0.2, 0.1, 0))
    const [u, v] = basis(new Vector3(0, 1, 0))
    const ellipse = new ScreenEllipse()
    expect(projectCircle(camera, new Vector3(), u, v, 1, WIDTH, HEIGHT, ellipse)).toBe(true)
    expect(ellipse.radii.y).toBeLessThan(ellipse.radii.x * 1e-6)
    for (const point of sampleCircle(camera, new Vector3(), u, v, 1)) {
      expect(Math.abs(ellipseDistance(point.x, point.y, ellipse))).toBeLessThan(1e-6 * ellipse.radii.x)
    }
    expect(projectCircle(camera, new Vector3(0, 0, 7.5), u, v, 1, WIDTH, HEIGHT, ellipse)).toBe(false)
    expect(projectCircle(camera, new Vector3(0, 0, 12), u, v, 1, WIDTH, HEIGHT, ellipse)).toBe(false)
  })

  it('measures signed distance to an ellipse: circles, flat ellipses and segments', () => {
    const cases: [number, number][] = [[100, 100], [100, 99.999], [100, 40], [100, 8], [100, 0.5], [100, 0.01], [100, 0]]
    const points: [number, number][] = [[0, 0], [30, 10], [-120, 5], [60, -60], [99, 1], [0, -130], [140, 90], [-10, 0.2]]
    // Three steps: under 0.1 pixels from the truth near the curve, under 0.3 far from it.
    for (const [a, b] of cases) {
      for (const [x, y] of points) {
        const error = Math.abs(sdEllipseCpu(x, y, a, b) - bruteEllipseDistance(x, y, a, b))
        expect(error, `${a}x${b} at ${x},${y}`).toBeLessThan(0.3)
      }
    }
  })

  it('keeps one side of a ring at a cut, with round ends', () => {
    const ellipse = new ScreenEllipse().setCircle(100, 100, 50)
    const cut = new ScreenCut()
    cut.start.set(50, 100)
    cut.end.set(150, 100)
    cut.normal.set(0, 1)
    expect(ringDistance(100, 150, ellipse, 1, cut)).toBeCloseTo(-1, 6)
    expect(ringDistance(100, 50, ellipse, 1)).toBeCloseTo(-1, 6)
    // The cut-off half is as far as the nearest end.
    expect(ringDistance(100, 50, ellipse, 1, cut)).toBeCloseTo(Math.hypot(50, 50) - 1, 6)
    expect(ringDistance(50, 95, ellipse, 1, cut)).toBeCloseTo(4, 6)
  })

  it('reaches the kept side of a flat ring from behind its cut, a ring seen edge-on from either side', () => {
    // The cut 1 pixel off the center, as perspective puts it: the kept side rises 3 pixels over it.
    const ellipse = new ScreenEllipse()
    ellipse.center.set(100, 101)
    ellipse.radii.set(50, 2)
    const cut = new ScreenCut()
    cut.start.set(100 - 50 * Math.sqrt(0.75), 100)
    cut.end.set(100 + 50 * Math.sqrt(0.75), 100)
    cut.normal.set(0, 1)
    expect(ringDistance(100, 97, ellipse, 1, cut)).toBeCloseTo(5, 6)

    ellipse.center.set(100, 100)
    ellipse.radii.set(50, 0)
    ellipse.angle = 0.3
    const along = new Vector2(Math.cos(0.3), Math.sin(0.3))
    cut.start.copy(ellipse.center).addScaledVector(along, -50)
    cut.end.copy(ellipse.center).addScaledVector(along, 50)
    cut.normal.set(-along.y, along.x)
    for (const side of [-3, 3]) {
      const point = ellipse.center.clone().addScaledVector(along, 20).addScaledVector(cut.normal, side)
      expect(ringDistance(point.x, point.y, ellipse, 1, cut), `side ${side}`).toBeCloseTo(2, 6)
    }
  })

  it('cuts a ring across the view so that its half facing the camera stays, whole when seen face-on', () => {
    const camera = perspective(new Vector3(0, 6, 8))
    const axis = new Vector3(0, 1, 0)
    const [u, v] = basis(axis)
    const ellipse = new ScreenEllipse()
    projectCircle(camera, new Vector3(), u, v, 1, WIDTH, HEIGHT, ellipse)
    const cut = frontHalfCut(camera, new Vector3(), axis, 1, WIDTH, HEIGHT, new ScreenCut())
    expect(Math.abs(ellipseDistance(cut.start.x, cut.start.y, ellipse))).toBeLessThan(1e-6)
    expect(Math.abs(ellipseDistance(cut.end.x, cut.end.y, ellipse))).toBeLessThan(1e-6)
    // The ring's point nearest the camera is kept, the farthest is cut off.
    const near = projectToPixels(camera, new Vector3(0, 0, 1), WIDTH, HEIGHT, new Vector3())
    const far = projectToPixels(camera, new Vector3(0, 0, -1), WIDTH, HEIGHT, new Vector3())
    expect(ringDistance(near.x, near.y, ellipse, 1, cut)).toBeCloseTo(-1, 4)
    expect(ringDistance(far.x, far.y, ellipse, 1, cut)).toBeGreaterThan(20)

    const above = perspective(new Vector3(0, 10, 0.000001))
    expect(frontHalfCut(above, new Vector3(), axis, 1, WIDTH, HEIGHT, cut).normal.length()).toBe(0)
  })

  it('projects a line, cut where it passes behind the near plane, and refuses one wholly behind the camera', () => {
    const camera = perspective(new Vector3(0, 0, 5))
    const start = new Vector2()
    const end = new Vector2()
    const pixels = (x: number, y: number, z: number) => {
      const out = projectToPixels(camera, new Vector3(x, y, z), WIDTH, HEIGHT, new Vector3())
      return [out.x, out.y]
    }
    expect(projectLine(camera, new Vector3(0.5, 0, 0), new Vector3(0, 0, 1), 100, WIDTH, HEIGHT, start, end)).toBe(true)
    const [farX, farY] = pixels(0.5, 0, -100)
    expect(start.x).toBeCloseTo(farX, 6)
    expect(start.y).toBeCloseTo(farY, 6)
    const [nearX, nearY] = pixels(0.5, 0, 5 - camera.near)
    expect(end.x).toBeCloseTo(nearX, 3)
    expect(end.y).toBeCloseTo(nearY, 3)
    expect(projectLine(camera, new Vector3(0, 0, 10), new Vector3(1, 0, 0), 100, WIDTH, HEIGHT, start, end)).toBe(false)
    const ortho = orthographic(new Vector3(0, 0, 5))
    expect(projectLine(ortho, new Vector3(0, 0, 10), new Vector3(0, 0, 1), 100, WIDTH, HEIGHT, start, end)).toBe(true)
    expect([start.x, start.y, end.x, end.y].map(v => +v.toFixed(6))).toEqual([200, 150, 200, 150])
  })

  it('projects quads and measures signed distance to them in either winding', () => {
    const camera = orthographic(new Vector3(0, 0, 10))
    const corners = [new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(1, 1, 0), new Vector3(0, 1, 0)]
    const screen = [new Vector2(), new Vector2(), new Vector2(), new Vector2()]
    expect(projectQuad(camera, corners, WIDTH, HEIGHT, screen)).toBe(true)
    // 50 pixels per unit, y down.
    expect(screen[2].x).toBeCloseTo(250, 6)
    expect(screen[2].y).toBeCloseTo(100, 6)
    const square = [new Vector2(0, 0), new Vector2(10, 0), new Vector2(10, 10), new Vector2(0, 10)]
    for (const quad of [square, [...square].reverse()]) {
      expect(quadDistance(5, 5, quad)).toBeCloseTo(-5, 6)
      expect(quadDistance(2, 5, quad)).toBeCloseTo(-2, 6)
      expect(quadDistance(13, 14, quad)).toBeCloseTo(5, 6)
      expect(quadDistance(5, -3, quad)).toBeCloseTo(3, 6)
    }
    // Looking along +x from inside the quad's span: the corners at x = 0 are behind.
    expect(projectQuad(perspective(new Vector3(0.5, 0.5, 0.1), new Vector3(2, 0.5, 0.1)), corners, WIDTH, HEIGHT, screen)).toBe(false)
  })

  it('projects a cube\'s corners and measures signed distance to its image, the union of its faces', () => {
    const camera = orthographic(new Vector3(0, 0, 10))
    const corners = Array.from({length: 8}, () => new Vector2())
    expect(projectBox(camera, new Vector3(), new Quaternion(), 1, WIDTH, HEIGHT, corners)).toBe(true)
    // 50 pixels per unit, y down; corner 7 is +X +Y +Z, corner 1 +X only.
    expect(corners[7].toArray().map(Math.round)).toEqual([250, 100])
    expect(corners[1].toArray().map(Math.round)).toEqual([250, 200])
    expect(boxDistance(200, 150, corners)).toBeCloseTo(-50, 6)
    expect(boxDistance(260, 150, corners)).toBeCloseTo(10, 6)
    expect(boxDistance(260, 210, corners)).toBeCloseTo(Math.hypot(10, 10), 6)
    // Turned 45 degrees about Y: an edge faces the camera, 50 * sqrt(2) pixels out.
    const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 4)
    projectBox(camera, new Vector3(), turned, 1, WIDTH, HEIGHT, corners)
    expect(boxDistance(200 + 50 * Math.SQRT2 + 5, 150, corners)).toBeCloseTo(5, 6)
    expect(boxDistance(200, 150 - 55, corners)).toBeCloseTo(5, 6)
    // Turned toward a corner: a hexagon, its outline through the six outer corners.
    const tilted = new Quaternion().setFromAxisAngle(new Vector3(1, 1, 0).normalize(), 0.7)
    const position = new Vector3(0.4, -0.2, 0)
    projectBox(perspective(new Vector3(1, 2, 6)), position, tilted, 0.5, WIDTH, HEIGHT, corners)
    const hull = corners.filter(point => boxDistance(point.x, point.y, corners) > -1e-6)
    expect(hull.length).toBe(6)
    // Reaching behind the camera.
    expect(projectBox(perspective(new Vector3(0, 0, 0.5)), new Vector3(), new Quaternion(), 1, WIDTH, HEIGHT, corners)).toBe(false)
  })
})
