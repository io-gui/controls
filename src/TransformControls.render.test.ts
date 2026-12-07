import { afterEach, describe, it, expect } from 'vitest'
import { Color, Fog, Vector4, type Camera, type Scene } from 'three/webgpu'
import { TransformControls } from './TransformControls.js'
import { AXIS_COLORS } from './primitives/arrow.js'
import { at, clearStages, HEIGHT, SHAFT, stage, WIDTH, type Point } from './test/controls.js'
import { BACKENDS, getRenderer, readback, type Backend } from './test/renderer.js'

afterEach(clearStages)

const X_ARROW: Point = [200 + SHAFT, 150]

function setup() {
  return stage((camera, element) => new TransformControls(camera, element))
}

/**
 * Draws `scene` on `backend` into a 400 x 300 target, in its `viewport` if given: the RGB bytes at CSS pixel [x, y] from
 * the top left.
 */
async function draw(backend: Backend, scene: Scene, camera: Camera, viewport?: Vector4) {
  scene.updateMatrixWorld()
  const renderer = await getRenderer(backend)
  expect(renderer.getPixelRatio()).toBe(1)
  const pixels = await readback(renderer, scene, camera, WIDTH, HEIGHT, viewport)
  return ([x, y]: Point) => {
    const index = (Math.floor(y) * WIDTH + Math.floor(x)) * 4
    return [pixels[index], pixels[index + 1], pixels[index + 2]]
  }
}

/** Whether `rgb` shows `hex`: its brightest channel is `hex`'s. */
function shows(rgb: number[], hex: number) {
  const brightest = (channels: number[]) => channels.indexOf(Math.max(...channels))
  const {r, g, b} = new Color().setHex(hex)
  return rgb[0] + rgb[1] + rgb[2] > 96 && brightest(rgb) === brightest([r, g, b])
}

describe.each(BACKENDS)('TransformControls on the GPU, on %s', backend => {
  it('draws each handle where hovering finds it, unfogged, and nothing once detached', async () => {
    const {controls, scene, camera} = setup()
    scene.fog = new Fog(0x0000ff, 0.1, 1)
    const handles: [string, Point, number][] = [['X', X_ARROW, AXIS_COLORS.x], ['Y', [200, 150 - SHAFT], AXIS_COLORS.y]]
    for (const [axis, point] of handles) {
      controls.pointerHover(at(...point))
      expect(controls.axis).toBe(axis)
    }
    controls.pointerHover(at(2, 2))
    let color = await draw(backend, scene, camera)
    for (const [axis, point, hex] of handles) expect(shows(color(point), hex), `${axis}: ${color(point)}`).toBe(true)
    expect(color([2, 2])).toEqual([0, 0, 0])
    controls.detach()
    color = await draw(backend, scene, camera)
    expect(color(X_ARROW)).toEqual([0, 0, 0])
  })

  it('draws the colors `setColors` sets, the active one on the hovered handle', async () => {
    const {controls, scene, camera} = setup()
    controls.setColors(0x0000ff, 0xff0000, 0x00ff00, 0x00ff00)
    expect(shows((await draw(backend, scene, camera))(X_ARROW), 0x0000ff)).toBe(true)
    controls.pointerHover(at(...X_ARROW))
    expect(shows((await draw(backend, scene, camera))(X_ARROW), 0x00ff00)).toBe(true)
  })

  it('draws in `viewport`, a region of the target, where hovering in it finds the handles', async () => {
    const {controls, scene, camera} = setup()
    controls.viewport = new Vector4(100, 50, 200, 150)
    // `WebGPURenderer` viewports start at the top left, three's TransformControls' at the bottom left.
    const target = new Vector4(100, HEIGHT - 50 - 150, 200, 150)
    const inRegion = (x: number, y: number) => ({x: x / 200 * 2 - 1, y: 1 - y / 150 * 2, button: 0})
    const [x, y] = [100 + SHAFT, 75]
    controls.pointerHover(inRegion(x, y))
    expect(controls.axis).toBe('X')
    controls.pointerHover(inRegion(2, 2))
    const color = await draw(backend, scene, camera, target)
    const inTarget: Point = [target.x + x, target.y + y]
    expect(shows(color(inTarget), AXIS_COLORS.x), `${color(inTarget)}`).toBe(true)
    expect(color(X_ARROW)).toEqual([0, 0, 0])
  })
})
