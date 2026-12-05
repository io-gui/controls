import { describe, it, expect } from 'vitest'
import { Color, Matrix4, OrthographicCamera, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three/webgpu'
import { getRenderer, readback } from '../test/renderer.js'
import { AXIS_COLORS, arrowFade, arrowForeshortening, arrowScreenDistance } from './arrow.js'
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

  it('fades with smoothstep over the foreshortening ratio, off when the end is 0', () => {
    expect(arrowFade(0.1)).toBe(0)
    expect(arrowFade(0.25)).toBeCloseTo(0.5, 6)
    expect(arrowFade(0.5)).toBe(1)
    expect(arrowFade(0.3, 0.2, 0.4)).toBeCloseTo(0.5, 6)
    expect(arrowFade(0.01, 0, 0)).toBe(1)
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

  it('ArrowMesh writes arrows and axes into its instances', () => {
    const mesh = new ArrowMesh(4)
    expect(mesh.count).toBe(4)
    mesh.setArrow(1, new Vector3(1, 2, 3), new Vector3(4, 5, 6), new Color(0.25, 0.5, 0.75), 0.5)
    const start = mesh.geometry.getAttribute('aStart').array
    const end = mesh.geometry.getAttribute('aEnd').array
    const color = mesh.geometry.getAttribute('aColor').array
    expect(Array.from(start.slice(3, 6))).toEqual([1, 2, 3])
    expect(Array.from(end.slice(3, 6))).toEqual([4, 5, 6])
    expect(Array.from(color.slice(4, 8))).toEqual([0.25, 0.5, 0.75, 0.5])

    // Unit axes from the matrix position and rotation, scale ignored, `size` long.
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
    mesh.setAxes(1, new Matrix4().compose(new Vector3(1, 2, 3), rotation, new Vector3(2, 2, 2)), 0.5)
    const near = (values: ArrayLike<number>, offset: number) => Array.from(values).slice(offset, offset + 3).map(v => Math.round(v * 1e6) / 1e6)
    for (const i of [1, 2, 3]) expect(near(start, i * 3)).toEqual([1, 2, 3])
    expect(near(end, 3)).toEqual([1, 2.5, 3])
    expect(near(end, 6)).toEqual([0.5, 2, 3])
    expect(near(end, 9)).toEqual([1, 2, 3.5])
    const axisColors = [AXIS_COLORS.x, AXIS_COLORS.y, AXIS_COLORS.z].map(hex => new Color(hex))
    for (const [i, axisColor] of axisColors.entries()) {
      expect(Array.from(color.slice((i + 1) * 4, (i + 2) * 4))).toEqual([axisColor.r, axisColor.g, axisColor.b, 1].map(Math.fround))
    }
  })

  it('DiscMesh writes discs into its instances', () => {
    const mesh = new DiscMesh(2)
    mesh.setDisc(1, new Vector3(1, 2, 3), new Color(1, 1, 1), 0.85)
    expect(Array.from(mesh.geometry.getAttribute('aCenter').array.slice(3, 6))).toEqual([1, 2, 3])
    expect(Array.from(mesh.geometry.getAttribute('aColor').array.slice(4, 8))).toEqual([1, 1, 1, Math.fround(0.85)])
  })

  it('draws on the GPU where the CPU distance says: arrows and discs', async () => {
    const size = 128
    // One world unit per physical pixel; y is symmetric, so the readback's row order does not matter.
    const camera = new OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, 100)
    camera.position.set(0, 0, 10)
    camera.updateMatrixWorld()
    const shape = {shaftHalfWidth: 1, headLength: 20, headHalfWidth: 6, startGap: 14}
    const arrows = new ArrowMesh(1, {...shape, depthTest: false, outlineWidth: 1})
    const discs = new DiscMesh(1, {radius: 7, depthTest: false})
    const arrowStart = new Vector3(-60, 0, 0)
    const arrowEnd = new Vector3(20, 0, 0)
    const discCenter = new Vector3(45, 0, 0)
    arrows.setArrow(0, arrowStart, arrowEnd, new Color(1, 0, 0))
    discs.setDisc(0, discCenter, new Color(1, 0, 0))
    const scene = new Scene()
    scene.add(arrows, discs)
    try {
      const renderer = await getRenderer()
      const pixelRatio = renderer.getPixelRatio()
      const pixels = await readback(renderer, scene, camera, size)
      const toCss = (v: Vector3) => ({x: (v.x + size / 2) / pixelRatio, y: (size / 2 - v.y) / pixelRatio})
      const start = toCss(arrowStart)
      const end = toCss(arrowEnd)
      const center = toCss(discCenter)
      const mismatches: string[] = []
      let shapePixels = 0
      for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
          const x = (column + 0.5) / pixelRatio
          const y = (row + 0.5) / pixelRatio
          const arrow = arrowScreenDistance(x, y, start, end, shape)
          const disc = Math.hypot(x - center.x, y - center.y) - 7
          const red = pixels[(row * size + column) * 4]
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
})
