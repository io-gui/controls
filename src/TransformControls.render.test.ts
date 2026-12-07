import { afterEach, describe, it, expect, vi } from 'vitest'
import { Color, Fog, Vector4, type Camera, type Scene } from 'three/webgpu'
import { TransformControls } from './TransformControls.js'
import { AXIS_COLORS } from './primitives/arrow.js'
import { at, clearStages, HEIGHT, obliqueCamera, SHAFT, stage, WIDTH, type Point } from './test/controls.js'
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

  it('draws handles as large and where they are hit into a target of any resolution', async () => {
    const {controls, scene, camera} = stage((camera, element) => new TransformControls(camera, element), {camera: obliqueCamera()})
    const renderer = await getRenderer(backend)
    /** What a target with `scale` pixels per CSS pixel shows, in CSS pixels: the sides of its lit pixels, and its light. */
    const measure = async (scale: number) => {
      const width = WIDTH * scale
      const pixels = await readback(renderer, scene, camera, width, HEIGHT * scale)
      const lit = {left: Infinity, top: Infinity, right: 0, bottom: 0, light: 0}
      for (let i = 0; i < pixels.length; i += 4) {
        const value = Math.max(pixels[i], pixels[i + 1], pixels[i + 2])
        lit.light += value / scale ** 2
        if (value < 64) continue
        const x = (i / 4 % width + 0.5) / scale
        const y = (Math.floor(i / 4 / width) + 0.5) / scale
        lit.left = Math.min(lit.left, x)
        lit.top = Math.min(lit.top, y)
        lit.right = Math.max(lit.right, x)
        lit.bottom = Math.max(lit.bottom, y)
      }
      return lit
    }
    for (const mode of ['translate', 'rotate', 'scale'] as const) {
      controls.mode = mode
      const expected = await measure(1)
      for (const scale of [2, 3]) {
        const lit = await measure(scale)
        for (const side of ['left', 'top', 'right', 'bottom'] as const) {
          expect(Math.abs(lit[side] - expected[side]), `${mode} ${scale}x ${side}: ${lit[side]} vs ${expected[side]}`).toBeLessThan(1.5)
        }
        expect(Math.abs(lit.light / expected.light - 1), `${mode} ${scale}x light`).toBeLessThan(0.1)
      }
    }
  })

  it('warns once where the target\'s proportions are not the region\'s, whatever its resolution', async () => {
    const {scene, camera} = setup()
    const renderer = await getRenderer(backend)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // Rounded proportions are fine, as are other cameras' views.
      await readback(renderer, scene, camera, WIDTH * 2, HEIGHT * 2)
      await readback(renderer, scene, camera, 133, 100)
      await readback(renderer, scene, obliqueCamera(), WIDTH)
      expect(warn).not.toHaveBeenCalled()
      await readback(renderer, scene, camera, WIDTH)
      await readback(renderer, scene, camera, WIDTH)
      expect(warn).toHaveBeenCalledOnce()
      expect(warn.mock.calls[0][0]).toContain('400x400 pixels where the controls lay out 400x300')
    } finally {
      warn.mockRestore()
    }
  })

  it.each([false, true])('neither draws nor hits handles of an object behind the camera, reversed depth buffer: %s', async reversedDepthBuffer => {
    const {controls, scene, camera, object} = stage((camera, element) => new TransformControls(camera, element), {camera: obliqueCamera()})
    const renderer = await getRenderer(backend, reversedDepthBuffer)
    const litPixels = async () => {
      const pixels = await readback(renderer, scene, camera, WIDTH, HEIGHT)
      return pixels.filter((value, i) => i % 4 !== 3 && value > 10).length
    }
    for (const mode of ['translate', 'rotate', 'scale'] as const) {
      controls.mode = mode
      object.position.set(0, 0, 0)
      expect(await litPixels(), mode).toBeGreaterThan(100)
      // As far behind the camera as it was in front: on the view's axis, mirrored.
      object.position.copy(camera.position).multiplyScalar(2)
      expect(await litPixels(), mode).toBe(0)
      for (let y = 2; y < HEIGHT; y += 4) {
        for (let x = 2; x < WIDTH; x += 4) {
          controls.pointerHover(at(x, y))
          expect(controls.axis, `${mode} ${x},${y}`).toBe(null)
        }
      }
    }
  })
})
