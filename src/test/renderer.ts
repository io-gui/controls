import { RenderTarget, WebGPURenderer, type Camera, type Object3D, Scene, type Vector4 } from 'three/webgpu'

/** `WebGPURenderer`'s backends: WebGPU, and the WebGL2 one it falls back to without WebGPU. */
export const BACKENDS = ['WebGPU', 'WebGL2'] as const
export type Backend = typeof BACKENDS[number]

const shared = new Map<Backend, Promise<WebGPURenderer>>()

/** One `WebGPURenderer` per backend for every test. */
export function getRenderer(backend: Backend = 'WebGPU') {
  let renderer = shared.get(backend)
  if (renderer === undefined) {
    renderer = (async () => {
      const created = new WebGPURenderer({antialias: false, forceWebGL: backend === 'WebGL2'})
      await created.init()
      return created
    })()
    shared.set(backend, renderer)
  }
  return renderer
}

/**
 * Draws `scene` over black into a `width` x `height` target, in its `viewport` if given; returns its RGBA bytes, rows
 * from the top (WebGL2's `readPixels` reads them from the bottom).
 */
export async function readback(renderer: WebGPURenderer, scene: Scene | Object3D, camera: Camera, width: number, height = width, viewport?: Vector4) {
  const target = new RenderTarget(width, height)
  if (viewport !== undefined) target.viewport.copy(viewport)
  try {
    renderer.setRenderTarget(target)
    renderer.setClearColor(0x000000, 1)
    renderer.clear()
    renderer.render(scene, camera)
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height) as Uint8Array
    if (!(renderer.backend as {isWebGLBackend?: boolean}).isWebGLBackend) return pixels
    const rows = new Uint8Array(pixels.length)
    const rowBytes = width * 4
    for (let row = 0; row < height; row++) rows.set(pixels.subarray(row * rowBytes, (row + 1) * rowBytes), (height - 1 - row) * rowBytes)
    return rows
  } finally {
    renderer.setRenderTarget(null)
    target.dispose()
  }
}
