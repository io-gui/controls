import { RenderTarget, WebGPURenderer, type Camera, type Object3D, Scene } from 'three/webgpu'

let shared: Promise<WebGPURenderer> | null = null

/** One `WebGPURenderer` for every test (headless Chromium runs its WebGL2 backend). */
export function getRenderer() {
  shared ??= (async () => {
    const renderer = new WebGPURenderer({antialias: false})
    await renderer.init()
    return renderer
  })()
  return shared
}

/** Draws `scene` over black into a `width` x `height` target; returns its RGBA bytes. */
export async function readback(renderer: WebGPURenderer, scene: Scene | Object3D, camera: Camera, width: number, height = width) {
  const target = new RenderTarget(width, height)
  try {
    renderer.setRenderTarget(target)
    renderer.setClearColor(0x000000, 1)
    renderer.clear()
    renderer.render(scene, camera)
    return await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height) as Uint8Array
  } finally {
    renderer.setRenderTarget(null)
    target.dispose()
  }
}
