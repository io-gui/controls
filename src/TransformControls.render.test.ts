import { afterEach, describe, it, expect } from 'vitest'
import { Color, Fog, Vector4, type Camera, type Scene } from 'three/webgpu'
import { TransformControls } from './TransformControls.js'
import { AXIS_COLORS } from './primitives/arrow.js'
import { gizmoLayout } from './gizmos/transformGizmoShared.js'
import { clearStages, HEIGHT, stage, WIDTH, type Point } from './test/controls.js'
import { getRenderer, readback } from './test/renderer.js'

afterEach(clearStages)

/** The middle of an arrow's shaft, in pixels from the pivot. */
const SHAFT = (gizmoLayout().translateArrow.start + gizmoLayout().translateArrow.end) / 2

/** Draws `scene` into a 400 x 300 target, in its `viewport` if given: the RGB bytes at CSS pixel [x, y] from the top left. */
async function draw(scene: Scene, camera: Camera, viewport?: Vector4) {
  const renderer = await getRenderer()
  expect(renderer.getPixelRatio()).toBe(1)
  const pixels = await readback(renderer, scene, camera, WIDTH, HEIGHT, viewport)
  return ([x, y]: Point) => {
    const index = (Math.floor(y) * WIDTH + Math.floor(x)) * 4
    return [pixels[index], pixels[index + 1], pixels[index + 2]]
  }
}

/** Whether `rgb` shows: its brightest channel is `hex`'s. */
function shows(rgb: number[], hex: number) {
  const brightest = (channels: number[]) => channels.indexOf(Math.max(...channels))
  const {r, g, b} = new Color().setHex(hex)
  return rgb[0] + rgb[1] + rgb[2] > 96 && brightest(rgb) === brightest([r, g, b])
}

/** NDC of CSS pixel [x, y] in a `width` x `height` region. */
function ndc([x, y]: Point, width = WIDTH, height = HEIGHT) {
  return {x: x / width * 2 - 1, y: 1 - y / height * 2, button: 0}
}

describe('TransformControls on the GPU', () => {
  it('draws each handle where hovering finds it, unfogged, and nothing once detached', async () => {
    const {controls, scene, camera} = stage((camera, element) => new TransformControls(camera, element))
    scene.fog = new Fog(0x0000ff, 0.1, 1)
    const handles: [string, Point, number][] = [['X', [200 + SHAFT, 150], AXIS_COLORS.x], ['Y', [200, 150 - SHAFT], AXIS_COLORS.y]]
    for (const [axis, point] of handles) {
      controls.pointerHover(ndc(point))
      expect(controls.axis).toBe(axis)
    }
    controls.pointerHover(ndc([2, 2]))
    scene.updateMatrixWorld()
    let color = await draw(scene, camera)
    for (const [axis, point, hex] of handles) expect(shows(color(point), hex), `${axis}: ${color(point)}`).toBe(true)
    expect(color([2, 2])).toEqual([0, 0, 0])
    controls.detach()
    scene.updateMatrixWorld()
    color = await draw(scene, camera)
    expect(color(handles[0][1])).toEqual([0, 0, 0])
  })

  it('draws in `viewport`, a region of the target, where hovering in it finds the handles', async () => {
    const {controls, scene, camera} = stage((camera, element) => new TransformControls(camera, element))
    controls.viewport = new Vector4(100, 50, 200, 150)
    // `WebGPURenderer` viewports start at the top left, three's TransformControls' at the bottom left.
    const target = new Vector4(100, HEIGHT - 50 - 150, 200, 150)
    const inRegion: Point = [100 + SHAFT, 75]
    controls.pointerHover(ndc(inRegion, 200, 150))
    expect(controls.axis).toBe('X')
    controls.pointerHover(ndc([2, 2], 200, 150))
    scene.updateMatrixWorld()
    const color = await draw(scene, camera, target)
    const inTarget: Point = [target.x + inRegion[0], target.y + inRegion[1]]
    expect(shows(color(inTarget), AXIS_COLORS.x), `${color(inTarget)}`).toBe(true)
    expect(color([200 + SHAFT, 150])).toEqual([0, 0, 0])
  })
})
