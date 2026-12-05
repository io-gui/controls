import { describe, it, expect } from 'vitest'
import { Color, Object3D, OrthographicCamera, Quaternion, Scene, Vector2, Vector3 } from 'three/webgpu'
import { BACKENDS, getRenderer, readback } from '../test/renderer.js'
import { ScreenCut, ScreenEllipse, ScreenSector, boxDistance, projectBox, quadDistance, ringDistance, sectorDistance, segmentDistance as lineDistance } from './projected.js'
import { BoxMesh, LineMesh, QuadMesh, RingMesh, SectorMesh } from './shapeMeshes.js'

const SIZE = 128
const RED = new Color(1, 0, 0)

/** The camera `drawRed` draws with: two world units across the target. */
function drawCamera() {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  camera.position.z = 5
  camera.updateMatrixWorld()
  return camera
}

/** CPU distance from (`x`, `y`) to segment `a`-`b`. */
function segmentDistance(x: number, y: number, a: Vector2, b: Vector2) {
  const ab = b.clone().sub(a)
  const t = Math.min(Math.max(new Vector2(x, y).sub(a).dot(ab) / ab.lengthSq(), 0), 1)
  return Math.hypot(x - a.x - ab.x * t, y - a.y - ab.y * t)
}

describe.each(BACKENDS)('screen-space shape meshes, on %s', backend => {
  /**
   * Draws `objects` over black into a SIZE x SIZE target; returns the red channel per pixel, rows from the top. `write`
   * sets their instance data in CSS pixels, at the renderer's pixel ratio.
   */
  async function drawRed(write: (pixelRatio: number) => void, ...objects: Object3D[]) {
    const renderer = await getRenderer(backend)
    const scene = new Scene()
    scene.add(...objects)
    const pixelRatio = renderer.getPixelRatio()
    write(pixelRatio)
    const pixels = await readback(renderer, scene, drawCamera(), SIZE)
    return {red: (column: number, row: number) => pixels[(row * SIZE + column) * 4], pixelRatio}
  }

  /** Calls `visit` with each pixel's CSS-pixel center and red value. */
  function forEachPixel(drawn: Awaited<ReturnType<typeof drawRed>>, visit: (x: number, y: number, red: number, label: string) => void) {
    for (let row = 0; row < SIZE; row++) {
      for (let column = 0; column < SIZE; column++) {
        visit((column + 0.5) / drawn.pixelRatio, (row + 0.5) / drawn.pixelRatio, drawn.red(column, row), `${column},${row}`)
      }
    }
  }

  it('draws rings and quads on the GPU where the CPU distance says: strokes, cuts, flat rings, fills', async () => {
    const ellipses = [new ScreenEllipse(), new ScreenEllipse(), new ScreenEllipse()]
    const cut = new ScreenCut()
    const flatCut = new ScreenCut()
    const cuts = [undefined, cut, flatCut]
    const corners = [new Vector2(), new Vector2(), new Vector2(), new Vector2()]
    const rings = new RingMesh(3, {halfWidth: 3, outlineWidth: 1})
    const quads = new QuadMesh(1, {fillOpacity: 0.3, borderWidth: 2, outlineWidth: 1})
    // Laid out in physical pixels of the target.
    const write = (pixelRatio: number) => {
      const css = (value: number) => value / pixelRatio
      ellipses[0].center.set(css(36), css(36))
      ellipses[0].radii.set(css(22), css(12))
      ellipses[0].angle = 0.4
      ellipses[1].setCircle(css(98), css(30), css(16))
      ellipses[2].center.set(css(36), css(96))
      ellipses[2].radii.set(css(24), 0)
      ellipses[2].angle = 0.2
      cut.start.set(css(82), css(30))
      cut.end.set(css(114), css(30))
      cut.normal.set(0, 1)
      // Along the flat ring: a ring seen edge-on, drawn on both sides of its cut.
      const along = new Vector2(Math.cos(0.2), Math.sin(0.2))
      flatCut.start.copy(ellipses[2].center).addScaledVector(along, -css(24))
      flatCut.end.copy(ellipses[2].center).addScaledVector(along, css(24))
      flatCut.normal.set(-along.y, along.x)
      for (const [i, corner] of [[76, 78], [114, 84], [110, 116], [72, 112]].entries()) corners[i].set(css(corner[0]), css(corner[1]))
      for (const [i, ellipse] of ellipses.entries()) rings.setRing(i, ellipse, RED, 1, cuts[i])
      quads.setQuad(0, corners, RED)
    }
    try {
      const drawn = await drawRed(write, rings, quads)
      const halfWidth = 3
      const mismatches: string[] = []
      const counts = {ring: 0, fill: 0, border: 0}
      forEachPixel(drawn, (x, y, red, label) => {
        const ring = Math.min(...ellipses.map((ellipse, i) => ringDistance(x, y, ellipse, halfWidth, cuts[i])))
        const quad = quadDistance(x, y, corners)
        if (ring < -0.8) {
          counts.ring++
          if (red < 200) mismatches.push(`ring ${label}: ${red}`)
        } else if (quad < -3) {
          // Dithered: each pixel kept or dropped.
          counts.fill++
          if (red > 5 && red < 250) mismatches.push(`fill ${label}: ${red}`)
        } else if (quad < -0.8 && quad > -1.2) {
          counts.border++
          if (red < 200) mismatches.push(`border ${label}: ${red}`)
        } else if (ring > 2 && quad > 2 && red > 10) {
          mismatches.push(`outside ${label}: ${red}`)
        }
      })
      expect(mismatches.slice(0, 10)).toEqual([])
      expect(counts.ring).toBeGreaterThan(50)
      expect(counts.fill).toBeGreaterThan(100)
      expect(counts.border).toBeGreaterThan(10)
    } finally {
      rings.dispose()
      quads.dispose()
    }
  })

  it('draws lines and sectors on the GPU where the CPU distance says: strokes fading from a center, sector fills and edges', async () => {
    const start = new Vector2()
    const end = new Vector2()
    const fadeCenter = new Vector2()
    const lines = new LineMesh(1, {halfWidth: 2, outlineWidth: 1})
    const ellipses = [new ScreenEllipse(), new ScreenEllipse()]
    const sectors = [new ScreenSector(), new ScreenSector()]
    const sectorMesh = new SectorMesh(2, {fillOpacity: 0.3, borderWidth: 2, outlineWidth: 1})
    let fadeFrom = 0
    let fadeTo = 0
    // Laid out in physical pixels of the target.
    const write = (pixelRatio: number) => {
      const css = (value: number) => value / pixelRatio
      const point = (x: number, y: number) => new Vector2(css(x), css(y))
      start.set(css(8), css(12))
      end.set(css(120), css(12))
      fadeCenter.set(css(20), css(12))
      fadeFrom = lines.fadeFrom = css(40)
      fadeTo = lines.fadeTo = css(70)
      lines.setLine(0, start, end, fadeCenter, RED)
      // A quarter of an ellipse whose 3D center lands off its center (perspective), and three quarters of a circle.
      ellipses[0].center.set(css(36), css(80))
      ellipses[0].radii.set(css(26), css(16))
      ellipses[0].angle = 0.3
      ellipses[0].origin.set(css(40), css(82))
      sectors[0].set(ellipses[0].origin, point(70, 82), point(40, 40), -1, false)
      ellipses[1].setCircle(css(96), css(88), css(24))
      sectors[1].set(ellipses[1].origin, point(120, 88), point(96, 112), -1, false)
      for (const [i, ellipse] of ellipses.entries()) sectorMesh.setSector(i, ellipse, sectors[i], RED)
    }
    try {
      const drawn = await drawRed(write, lines, sectorMesh)
      expect(sectors[0].wide).toBe(false)
      expect(sectors[1].wide).toBe(true)
      const mismatches: string[] = []
      const counts = {line: 0, faded: 0, fill: 0, border: 0}
      forEachPixel(drawn, (x, y, red, label) => {
        const line = lineDistance(x, y, start.x, start.y, end.x, end.y) - 2
        const fromCenter = Math.hypot(x - fadeCenter.x, y - fadeCenter.y)
        const sector = Math.min(...ellipses.map((ellipse, i) => sectorDistance(x, y, ellipse, sectors[i])))
        if (line < -0.8 && fromCenter < fadeFrom - 1) {
          counts.line++
          if (red < 200) mismatches.push(`line ${label}: ${red}`)
        } else if (line < 2 && fromCenter > fadeTo + 1) {
          counts.faded++
          if (red > 5) mismatches.push(`faded ${label}: ${red}`)
        } else if (sector < -3) {
          counts.fill++
          if (red > 5 && red < 250) mismatches.push(`fill ${label}: ${red}`)
        } else if (sector < -0.8 && sector > -1.2) {
          counts.border++
          if (red < 200) mismatches.push(`border ${label}: ${red}`)
        } else if (sector > 2 && line > 2 && red > 5) {
          mismatches.push(`outside ${label}: ${red}`)
        }
      })
      expect(mismatches.slice(0, 10)).toEqual([])
      expect(counts.line).toBeGreaterThan(50)
      expect(counts.faded).toBeGreaterThan(50)
      expect(counts.fill).toBeGreaterThan(300)
      expect(counts.border).toBeGreaterThan(40)
    } finally {
      lines.dispose()
      sectorMesh.dispose()
    }
  })

  it('dithers fill opacity: kept or dropped pixels inside, as many kept as the opacity, anti-aliased edges', async () => {
    const corners = [new Vector2(), new Vector2(), new Vector2(), new Vector2()]
    const quads = new QuadMesh(1, {fillOpacity: 0.25, borderWidth: 1})
    const write = (pixelRatio: number) => {
      for (const [i, corner] of [[10, 12], [118, 8], [120, 116], [6, 120]].entries()) corners[i].set(corner[0], corner[1]).divideScalar(pixelRatio)
      quads.setQuad(0, corners, RED)
    }
    try {
      const drawn = await drawRed(write, quads)
      let inside = 0
      let kept = 0
      let edgeGrays = 0
      const mismatches: string[] = []
      forEachPixel(drawn, (x, y, red, label) => {
        const distance = quadDistance(x, y, corners)
        if (distance < -2) {
          inside++
          if (red > 250) kept++
          else if (red > 5) mismatches.push(`dithered ${label}: ${red}`)
        } else if (Math.abs(distance) < 0.5 && red > 20 && red < 235) {
          edgeGrays++
        }
      })
      expect(mismatches.slice(0, 10)).toEqual([])
      expect(kept / inside).toBeCloseTo(0.25, 1)
      expect(edgeGrays).toBeGreaterThan(10)
    } finally {
      quads.dispose()
    }
  })

  it('draws world-space cubes where the CPU distance says: solid faces, dark edges between them, outline', async () => {
    const camera = drawCamera()
    const orientation = new Quaternion().setFromAxisAngle(new Vector3(1, 1, 0).normalize(), 0.6)
    const center = new Vector3(0.05, -0.05, 0)
    const halfSize = 0.32
    const corners = Array.from({length: 8}, () => new Vector2())
    const boxes = new BoxMesh(1, {outlineWidth: 1})
    const write = (pixelRatio: number) => {
      expect(projectBox(camera, center, orientation, halfSize, SIZE / pixelRatio, SIZE / pixelRatio, corners)).toBe(true)
      boxes.setBox(0, center, orientation, halfSize, RED)
    }
    try {
      const drawn = await drawRed(write, boxes)
      // Seen from +Z: the corner nearest the camera joins the three faces turned to it, along three edges.
      const worldCorners = Array.from({length: 8}, (_, i) => new Vector3(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1)
        .multiplyScalar(halfSize).applyQuaternion(orientation).add(center))
      const near = worldCorners.reduce((best, corner, i) => corner.z > worldCorners[best].z ? i : best, 0)
      const innerEdges = [1, 2, 4].map(bit => [corners[near], corners[near ^ bit]] as const)
      const mismatches: string[] = []
      const counts = {face: 0, edge: 0}
      forEachPixel(drawn, (x, y, red, label) => {
        const distance = boxDistance(x, y, corners)
        const edge = Math.min(...innerEdges.map(([a, b]) => segmentDistance(x, y, a, b)))
        if (distance < -1.5 && edge > 1.5) {
          counts.face++
          if (red < 200) mismatches.push(`face ${label}: ${red}`)
        } else if (distance < -1.5 && edge < 0.2) {
          counts.edge++
          if (red > 90) mismatches.push(`edge ${label}: ${red}`)
        } else if (distance > 2 && red > 10) {
          mismatches.push(`outside ${label}: ${red}`)
        }
      })
      expect(mismatches.slice(0, 10)).toEqual([])
      expect(counts.face).toBeGreaterThan(1000)
      expect(counts.edge).toBeGreaterThan(20)
    } finally {
      boxes.dispose()
    }
  })
})
