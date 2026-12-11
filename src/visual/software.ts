import * as T from 'three'

const images = new WeakMap<object, ImageData>()

function pixels(map?: T.Texture) {
  const image = map?.image as HTMLImageElement | HTMLCanvasElement | undefined
  if (!image?.width) return
  const cached = images.get(image)
  if (cached) return cached
  const c = document.createElement('canvas')
  c.width = image.width
  c.height = image.height
  const ctx = c.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const data = ctx.getImageData(0, 0, c.width, c.height)
  images.set(image, data)
  return data
}

const sunlight = new T.Vector3(-.51, .64, .58).normalize()
const buffers = new WeakMap<HTMLCanvasElement, { image: ImageData; depth: Float32Array }>()
type Vertex = { x: number; y: number; z: number; shade: number; u: number; v: number }

// No WebGL: project the same meshes and depth-test their triangles. Sorting whole
// panels by distance is not sufficient when the paper bends back onto itself.
export function software(ctx: CanvasRenderingContext2D, object: T.Group, project: (p: T.Vector3) => T.Vector3) {
  const { width, height } = ctx.canvas
  const scale = ctx.getTransform().a
  let data = buffers.get(ctx.canvas)
  if (data?.image.width !== width || data.image.height !== height) {
    data = { image: ctx.createImageData(width, height), depth: new Float32Array(width * height) }
    buffers.set(ctx.canvas, data)
  }
  const { depth, image } = data
  const rgba = image.data
  depth.fill(Infinity)
  rgba.fill(0)

  function triangle(a: Vertex, b: Vertex, c: Vertex, mat: T.MeshPhongMaterial, tex: ImageData | undefined, tint: number) {
    const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - a.x, ey = c.y - a.y
    const det = dx * ey - dy * ex
    if (Math.abs(det) < 1e-7 || (det > 0 && mat.side === T.FrontSide) || (det < 0 && mat.side === T.BackSide)) return
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), x1 = Math.min(width - 1, Math.max(a.x, b.x, c.x))
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), y1 = Math.min(height - 1, Math.max(a.y, b.y, c.y))
    const sign = det < 0 ? 1 : -1
    const map = mat.map
    for (let y = y0; y <= y1; y++) {
      const sy = y + .5 - a.y
      for (let x = x0; x <= x1; x++) {
        const sx = x + .5 - a.x
        const q = (sx * ey - sy * ex) / det, r = (sy * dx - sx * dy) / det
        const p = 1 - q - r
        if (p < -1e-6 || q < -1e-6 || r < -1e-6) continue
        const k = y * width + x
        const z = a.z * p + b.z * q + c.z * r
        if (z >= depth[k]) continue
        let red = tint >> 16, green = (tint >> 8) & 255, blue = tint & 255
        let alpha = mat.opacity
        if (tex && map) {
          const u = (a.u * p + b.u * q + c.u * r) * map.repeat.x + map.offset.x
          const v = (a.v * p + b.v * q + c.v * r) * map.repeat.y + map.offset.y
          const pos = 4 * ((tex.height - 1 - Math.floor((v - Math.floor(v)) * tex.height)) * tex.width + Math.floor((u - Math.floor(u)) * tex.width))
          red = tex.data[pos]; green = tex.data[pos + 1]; blue = tex.data[pos + 2]
          alpha *= tex.data[pos + 3] / 255
        }
        if (!alpha) continue
        const diffuse = sign * (a.shade * p + b.shade * q + c.shade * r)
        const light = mat.isMeshPhongMaterial ? .8 + .37 * Math.max(0, diffuse) + .11 * diffuse : 1
        const offset = 4 * k
        const lower = (1 - alpha) * rgba[offset + 3] / 255
        const opacity = lower + alpha
        rgba[offset] = (red * alpha * light + rgba[offset] * lower) / opacity
        rgba[offset + 1] = (green * alpha * light + rgba[offset + 1] * lower) / opacity
        rgba[offset + 2] = (blue * alpha * light + rgba[offset + 2] * lower) / opacity
        rgba[offset + 3] = opacity * 255
        if (mat.depthWrite) depth[k] = z
      }
    }
  }

  object.updateMatrixWorld()
  const meshes: T.Mesh[] = []
  object.traverseVisible(node => { if (node instanceof T.Mesh) meshes.push(node) })
  meshes.sort((a, b) => a.renderOrder - b.renderOrder)
  for (const mesh of meshes) {
    const { geometry, material, matrixWorld } = mesh
    const { position, normal, uv } = geometry.attributes
    const normalMatrix = new T.Matrix3().getNormalMatrix(matrixWorld)
    const v = new T.Vector3()
    const vertices = Array.from({ length: position.count }, (_, i) => {
      const point = project(v.fromBufferAttribute(position, i).applyMatrix4(matrixWorld))
      const shade = v.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix).dot(sunlight)
      return { x: point.x * scale, y: point.y * scale, z: point.z, u: uv.getX(i), v: uv.getY(i), shade }
    })
    const index = geometry.index?.array
    const groups = Array.isArray(material) ? geometry.groups : [{ start: 0, count: index?.length ?? position.count, materialIndex: 0 }]
    for (const group of groups) {
      const mat = (Array.isArray(material) ? material[group.materialIndex ?? 0] : material) as T.MeshPhongMaterial
      if (!mat.visible) continue
      const tex = pixels(mat.map ?? undefined)
      const tint = mat.color.getHex()
      for (let i = group.start; i < group.start + group.count; i += 3) {
        triangle(vertices[index?.[i] ?? i], vertices[index?.[i + 1] ?? i + 1], vertices[index?.[i + 2] ?? i + 2], mat, tex, tint)
      }
    }
  }
  ctx.putImageData(image, 0, 0)
}