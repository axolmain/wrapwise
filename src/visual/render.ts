import * as T from 'three'
import type { Exhibit, Guide } from './preview'
import { vec } from './objects'
import { software } from './software'

const scene = new T.Scene()
const light = new T.DirectionalLight(0xfff9f4, 2.1)
light.position.set(-3, 6, 4)
const rim = new T.DirectionalLight(0xfff7e8, .9)
rim.position.set(4, 3, -4)
scene.add(new T.HemisphereLight(0xffffff, 0xffe6cc, 1.9), light, rim)
const camera = new T.OrthographicCamera()
let renderer: T.WebGLRenderer | null | undefined

function getRenderer() {
  if (renderer !== undefined) return renderer
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  try {
    renderer = context ? new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true }) : null
  } catch {
    renderer = null
  }
  return renderer
}

type Project = (point: T.Vector3) => T.Vector3

function dimension(ctx: CanvasRenderingContext2D, guide: Guide, project: Project, width: number, height: number) {
  const [a, b, text] = guide
  const p = project(a), q = project(b)
  const distance = Math.hypot(q.x - p.x, q.y - p.y)
  if (distance < 5) return
  const dx = (q.x - p.x) / distance, dy = (q.y - p.y) / distance
  const tiny = width < 420 || height < 350
  const side = dx * (q.y + p.y - height) - dy * (q.x + p.x - width) >= 0 ? 1 : -1
  const nx = -dy * side, ny = dx * side
  const fontSize = tiny ? 12 : 14.5
  ctx.font = `600 ${fontSize}px "DM Sans", sans-serif`
  const labelWidth = ctx.measureText(text).width
  const offset = Math.max(tiny ? 23 : 32, Math.abs(nx) * labelWidth / 2 + 9)
  const u = p.x + nx * offset, v = p.y + ny * offset
  const margin = Math.min((labelWidth / 2 + 9) / Math.abs(dx), (fontSize / 2 + 7) / Math.abs(dy))
  ctx.strokeStyle = '#71695e'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (const end of [0, distance]) {
    const x = u + dx * end, y = v + dy * end
    ctx.moveTo(x - 5 * nx, y - 5 * ny)
    ctx.lineTo(x + 5 * nx, y + 5 * ny)
    if (distance / 2 > margin) {
      const stop = distance / 2 + (end ? margin : -margin)
      ctx.moveTo(x, y)
      ctx.lineTo(u + dx * stop, v + dy * stop)
    }
  }
  ctx.stroke()
  ctx.fillStyle = '#433d36'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const pad = labelWidth / 2 + 6
  const tx = Math.min(width - pad, Math.max(pad, u + dx * distance / 2))
  ctx.fillText(text, tx, v + dy * distance / 2 + .5)
}

export function draw(canvas: HTMLCanvasElement, item: Exhibit, yaw: number, pitch: number, progress: number) {
  const w = canvas.clientWidth, h = canvas.clientHeight
  if (w <= 1 || h <= 1) return
  const ctx = canvas.getContext('2d')!
  const preview = !!item.dimensions
  const res = Math.min(preview ? 2 : Math.min(devicePixelRatio, 1.5), 1800 / Math.max(w, h))
  const cw = Math.round(w * res), ch = Math.round(h * res)
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
  ctx.setTransform(res, 0, 0, res, 0, 0)
  ctx.clearRect(0, 0, w, h)
  item.animate?.(progress)

  const right = vec(Math.cos(yaw), 0, -Math.sin(yaw))
  const dir = vec(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
  const up = dir.clone().cross(right)
  const pts = item.bounds(yaw)
  const xs = pts.map(v => v.dot(right)), ys = pts.map(v => v.dot(up))
  const l = Math.min(...xs), r = Math.max(...xs), b = Math.min(...ys), t = Math.max(...ys)
  const small = w < 420 || h < 350
  const width = preview ? Math.min(w * .72, w - (small ? 100 : 138)) : w * .88
  const height = preview ? h - (small ? 111 : 165) : h - (small ? 116 : 143)
  const scale = Math.max(.00001, Math.min(width / (r - l || .001), height / (t - b || .001)))
  const cx = (l + r) / 2 + (preview ? (small ? 9 : 14) / scale : 0)
  const cy = (t + b) / 2 - (preview ? (small ? 6 : 11) / scale : 0)
  camera.left = cx - w / (2 * scale)
  camera.right = cx + w / (2 * scale)
  camera.top = cy + h / (2 * scale)
  camera.bottom = cy - h / (2 * scale)
  const radius = Math.max(...pts.map(p => p.length()), 1)
  camera.near = .001
  camera.far = radius * 10
  camera.position.copy(dir).multiplyScalar(radius * 5)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  const project: Project = point => {
    const p = point.clone().project(camera)
    return vec((p.x + 1) * w / 2, (1 - p.y) * h / 2, p.z)
  }

  const webgl = getRenderer()
  if (webgl && !webgl.getContext().isContextLost()) {
    if (webgl.domElement.width !== cw || webgl.domElement.height !== ch) webgl.setSize(cw, ch, false)
    scene.add(item.object)
    webgl.render(scene, camera)
    scene.remove(item.object)
    ctx.drawImage(webgl.domElement, 0, 0, w, h)
  } else software(ctx, item.object, project)
  item.dimensions?.(yaw).forEach(g => dimension(ctx, g, project, w, h))
}