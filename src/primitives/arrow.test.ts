import { describe, it, expect } from 'vitest'
import { Color, OrthographicCamera, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { BACKENDS, getRenderer, readback } from '../test/renderer.js'
import { arrowForeshortening, arrowScreenDistance } from './arrow.js'
import { ArrowMesh, DiscMesh } from './shapeMeshes.js'

function perspectiveAt(z: number) {
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  camera.position.set(0, 0, z)
  camera.updateMatrixWorld()
  return camera
}

describe('arrow primitive', () => {
  it('measures foreshortening as the sine of the angle to the view ray', () => {
    const camera = perspectiveAt(10)
    const origin = new Vector3()
    expect(arrowForeshortening(camera, origin, new Vector3(1, 0, 0))).toBeCloseTo(1, 6)
    expect(arrowForeshortening(camera, origin, new Vector3(0, 0, 1))).toBeCloseTo(0, 6)
    expect(arrowForeshortening(camera, origin, new Vector3(1, 0, 1))).toBeCloseTo(Math.SQRT1_2, 6)
    // Off-center: the view ray runs from the camera through the start point.
    expect(arrowForeshortening(camera, new Vector3(5, 0, 0), new Vector3(5, 0, 1))).toBeCloseTo(5 / Math.sqrt(125), 6)

    const ortho = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
    ortho.position.set(0, 0, 10)
    ortho.updateMatrixWorld()
    expect(arrowForeshortening(ortho, new Vector3(5, 0, 0), new Vector3(5, 0, 1))).toBeCloseTo(0, 6)
    expect(arrowForeshortening(ortho, new Vector3(5, 0, 0), new Vector3(6, 0, 0))).toBeCloseTo(1, 6)
  })

  it('mirrors the shader distance on screen: shaft, head, gaps, hidden when shorter than the head', () => {
    const shape = {shaftHalfWidth: 1, headLength: 20, headHalfWidth: 6, startGap: 14}
    const start = {x: 0, y: 0}
    const end = {x: 100, y: 0}
    expect(arrowScreenDistance(50, 0, start, end, shape)).toBeCloseTo(-1, 6)
    expect(arrowScreenDistance(50, 5, start, end, shape)).toBeCloseTo(4, 6)
    expect(arrowScreenDistance(50, -5, start, end, shape)).toBeCloseTo(4, 6)
    expect(arrowScreenDistance(99, 0, start, end, shape)).toBeLessThan(0)
    expect(arrowScreenDistance(85, 0, start, end, shape)).toBeLessThan(-2)
    expect(arrowScreenDistance(103, 0, start, end, shape)).toBeCloseTo(3, 6)
    // Start gap: the shaft's round cap begins 14px out.
    expect(arrowScreenDistance(5, 0, start, end, shape)).toBeCloseTo(8, 6)
    const besideHead = arrowScreenDistance(88, 6, start, end, shape)
    expect(besideHead).toBeGreaterThan(0)
    expect(besideHead).toBeLessThan(3)
    // Any direction on screen.
    expect(arrowScreenDistance(0, 50, start, {x: 0, y: 100}, shape)).toBeCloseTo(-1, 6)
    expect(arrowScreenDistance(5, 0, start, {x: 30, y: 0}, shape)).toBe(Infinity)
    expect(arrowScreenDistance(105, 0, start, end, {...shape, endGap: 10})).toBeCloseTo(15, 6)

    const headless = {shaftHalfWidth: 1, headLength: 0, headHalfWidth: 0}
    expect(arrowScreenDistance(103, 0, start, end, headless)).toBeCloseTo(2, 6)
    expect(arrowScreenDistance(50, 3, start, end, headless)).toBeCloseTo(2, 6)
  })

  it('ArrowMesh writes arrows into its instances', () => {
    const mesh = new ArrowMesh(4)
    expect(mesh.count).toBe(4)
    mesh.setArrow(1, new Vector3(1, 2, 3), new Vector3(4, 5, 6), new Color(0.25, 0.5, 0.75), 0.5)
    const start = mesh.geometry.getAttribute('aStart').array
    const end = mesh.geometry.getAttribute('aEnd').array
    const color = mesh.geometry.getAttribute('aColor').array
    expect(Array.from(start.slice(3, 6))).toEqual([1, 2, 3])
    expect(Array.from(end.slice(3, 6))).toEqual([4, 5, 6])
    expect(Array.from(color.slice(4, 8))).toEqual([0.25, 0.5, 0.75, 0.5])
  })

  it('DiscMesh writes discs into its instances', () => {
    const mesh = new DiscMesh(2)
    mesh.setDisc(1, new Vector3(1, 2, 3), new Color(1, 1, 1), 0.85)
    expect(Array.from(mesh.geometry.getAttribute('aCenter').array.slice(3, 6))).toEqual([1, 2, 3])
    expect(Array.from(mesh.geometry.getAttribute('aColor').array.slice(4, 8))).toEqual([1, 1, 1, Math.fround(0.85)])
  })

  it.each(BACKENDS)('draws on the GPU where the CPU distance says: arrows and discs, on %s', async backend => {
    const size = 128
    const pixelRatio = 2
    // One world unit per CSS pixel; y is symmetric, so the readback's row order does not matter.
    const camera = new OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, 100)
    camera.position.set(0, 0, 10)
    camera.updateMatrixWorld()
    const shape = {shaftHalfWidth: 1, headLength: 20, headHalfWidth: 6, startGap: 14}
    const arrows = new ArrowMesh(1, {...shape, outlineWidth: 1})
    const discs = new DiscMesh(1, {radius: 7})
    const arrowStart = new Vector3(-60, 0, 0)
    const arrowEnd = new Vector3(20, 0, 0)
    const discCenter = new Vector3(45, 0, 0)
    arrows.setArrow(0, arrowStart, arrowEnd, new Color(1, 0, 0))
    discs.setDisc(0, discCenter, new Color(1, 0, 0))
    const scene = new Scene()
    scene.add(arrows, discs)
    arrows.viewWidth = discs.viewWidth = size
    const columns = size * pixelRatio
    try {
      const pixels = await readback(await getRenderer(backend), scene, camera, columns)
      const toCss = (v: Vector3) => ({x: v.x + size / 2, y: size / 2 - v.y})
      const start = toCss(arrowStart)
      const end = toCss(arrowEnd)
      const center = toCss(discCenter)
      const mismatches: string[] = []
      let shapePixels = 0
      for (let row = 0; row < columns; row++) {
        for (let column = 0; column < columns; column++) {
          const x = (column + 0.5) / pixelRatio
          const y = (row + 0.5) / pixelRatio
          const arrow = arrowScreenDistance(x, y, start, end, shape)
          const disc = Math.hypot(x - center.x, y - center.y) - 7
          const red = pixels[(row * columns + column) * 4]
          if (Math.min(arrow, disc) < -0.8) {
            shapePixels++
            if (red < 200) mismatches.push(`shape ${column},${row}: ${red}`)
          } else if (Math.min(arrow - 1, disc) > 1 && red > 10) {
            mismatches.push(`outside ${column},${row}: ${red}`)
          }
        }
      }
      expect(mismatches.slice(0, 10)).toEqual([])
      expect(shapePixels).toBeGreaterThan(50)
    } finally {
      arrows.dispose()
      discs.dispose()
    }
  })

  it.each(BACKENDS)('cuts arrows at the near plane and hides discs behind it, with a reversed depth buffer too, on %s', async backend => {
    const size = 128
    const draw = async (reversedDepthBuffer: boolean) => {
      const camera = new PerspectiveCamera(50, 1, 0.1, 100)
      const arrows = new ArrowMesh(2, {shaftHalfWidth: 2, headLength: 0, headHalfWidth: 0})
      const discs = new DiscMesh(2, {radius: 7})
      // From ahead, on the left, past the camera on either side of it.
      arrows.setArrow(0, new Vector3(-1, 0.5, -5), new Vector3(1, 0.5, 5), new Color(1, 0, 0))
      arrows.setArrow(1, new Vector3(0.5, -0.5, 5), new Vector3(-1, -0.5, -5), new Color(0, 1, 0))
      discs.setDisc(0, new Vector3(1, 0, -5), new Color(0, 0, 1))
      discs.setDisc(1, new Vector3(1, 1, 5), new Color(1, 1, 1))
      const scene = new Scene()
      scene.add(arrows, discs)
      arrows.viewWidth = discs.viewWidth = size
      try {
        return await readback(await getRenderer(backend, reversedDepthBuffer), scene, camera, size)
      } finally {
        arrows.dispose()
        discs.dispose()
      }
    }
    const [expected, reversed] = [await draw(false), await draw(true)]
    for (const channel of [0, 1, 2]) expect(expected.filter((value, i) => i % 4 === channel && value > 200).length).toBeGreaterThan(50)
    let differing = 0
    for (let i = 0; i < expected.length; i++) if (Math.abs(expected[i] - reversed[i]) > 32) differing++
    expect(differing).toBe(0)
  })
})
