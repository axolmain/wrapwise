import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import front from '../assets/front.webp'
import side from '../assets/side.webp'
import top from '../assets/top.webp'
import type { Shape } from '../model'

export const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z)

/** Make a value the first time it is asked for, so importing this file needs no browser. */
const once = <V>(make: () => V) => { let v: V | undefined; return () => (v ??= make()) }

const ready: Promise<void>[] = []
const faces = once(() => [side, top, front].map(src => {
  let done!: () => void
  ready.push(new Promise(resolve => { done = resolve }))
  const texture = new T.TextureLoader().load(src, done, undefined, done)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture as T.Texture
}))

/** Resolves once the carton pictures have loaded. */
export const texturesReady = () => { faces(); return Promise.all(ready) }

export function carton(length: number, width: number, height: number) {
  const mat = faces().map(map => new T.MeshBasicMaterial({ map }))
  const geometry = new RoundedBoxGeometry(length, height, width, 3, Math.min(length, width, height) * 0.018)
  const box = new T.Mesh(geometry, [mat[0], mat[0], mat[1], mat[1], mat[2], mat[2]])
  box.position.y = height / 2
  return box
}

function turned(body: T.Group, shape: number[][], color: string, shine = 10, gloss = 0x171717) {
  const points = shape.map(([r, y]) => new T.Vector2(r, y))
  const geometry = new T.LatheGeometry(points, 64)
  const m = new T.MeshPhongMaterial({ color, shininess: shine, specular: gloss, side: T.DoubleSide })
  const part = new T.Mesh(geometry, m)
  body.add(part)
}

function canister() {
  const body = new T.Group()
  turned(body, [[0, 0], [.96, 0], [.985, .005], [1, .015], [1, .86], [.99, .871], [0, .871]], '#82bebb')
  turned(body, [[0, .859], [1, .859], [1, .869], [0, .869]], '#386260')
  turned(body, [[0, .867], [1, .867], [1.008, .875], [1.008, .986], [1.005, .993], [.98, 1], [0, 1]], '#8dc7c2', 16)
  return body
}

function wine() {
  const body = new T.Group()
  turned(body, [
    [0, 0], [.87, 0], [.94, .004], [.981, .013], [1, .037], [1, .58], [.99, .6], [.97, .62],
    [.91, .64], [.8, .661], [.69, .677], [.534, .693], [.455, .706], [.411, .721], [.386, .742], [.368, .798], [.37, .977], [0, 1],
  ], '#213115', 32, 0x959595)
  turned(body, [[1.006, .18], [1.006, .485]], '#fcf2db')
  turned(body, [[.38, .801], [.391, .927], [.414, .928], [.43, .934], [.429, .983], [.412, .997], [.37, 1], [0, 1]], '#982233', 40, 0x646464)
  turned(body, [[.391, .914], [.391, .916]], '#edc884')
  return body
}

function beachBall() {
  const ball = new T.Group()
  const shell = new T.Group()
  const colors = ['#80c1f4', '#fff5db', '#ff6756', '#f9f2e6', '#ffcd50', '#fff5db', '#81bdfa', '#ffcb57']
  const arc = Math.PI * 2 / colors.length
  colors.forEach((color, i) => {
    const geo = new T.SphereGeometry(1, 14, 32, arc * i, arc)
    const pos = geo.attributes.position
    for (let j = 0; j < pos.count; j++) {
      if (j % 15 === 0 || j % 15 === 14) pos.setXYZ(j, pos.getX(j) * .993, pos.getY(j), pos.getZ(j) * .993)
    }
    geo.computeVertexNormals()
    shell.add(new T.Mesh(geo, new T.MeshPhongMaterial({ color, shininess: 36, specular: 0x555555 })))
  })
  const cap = new T.Mesh(new T.SphereGeometry(1.006, 48, 6, 0, 2 * Math.PI, 0, .178), new T.MeshPhongMaterial({ color: '#fff7e8' }))
  shell.add(cap)
  shell.rotation.set(.93, -.12, .17)
  shell.position.y = 1
  ball.add(shell)
  return ball
}

export const roundGift = (shape: Exclude<Shape, 'box'>, diameter: number, h: number) => {
  const obj = shape === 'tube' ? canister() : shape === 'bottle' ? wine() : beachBall()
  obj.scale.set(diameter / 2, shape === 'ball' ? diameter / 2 : h, diameter / 2)
  return obj
}

export function horizontalGift(shape: Shape, axis: number, depth: number, rise: number) {
  if (shape === 'box') return carton(axis, depth, rise)
  const obj = roundGift(shape, depth, axis)
  if (shape !== 'ball') {
    obj.rotation.z = -Math.PI / 2
    obj.position.set(-axis / 2, rise / 2, 0)
  }
  return obj
}

function texture(size: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paint(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return map
}

const paper = once(() => texture(384, ctx => {
  ctx.fillStyle = '#eb533f'
  ctx.fillRect(0, 0, 384, 384)
  ctx.fillStyle = '#ffedcc'
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      ctx.save()
      ctx.translate(i * 96 + 48, j * 96 + 48)
      ctx.beginPath()
      if ((i + j) % 2 === 0) {
        ctx.rotate(.22)
        for (let k = 0; k <= 16; k++) {
          ctx.lineTo(0, k % 2 ? 8 : k % 4 ? 22 : 32)
          ctx.rotate(Math.PI / 8)
        }
      } else ctx.arc(0, 0, 7, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
}))

export function printMaterial(x: number, y: number, size: number, side: T.Side = T.DoubleSide) {
  const map = paper().clone()
  map.repeat.set(x / size, y / size)
  return new T.MeshPhongMaterial({ map, side, specular: 0x101010, shininess: 8 })
}

// A soft contact shadow is more legible on the transparent work surface than a floor.
function shade(round: boolean) {
  return texture(512, ctx => {
    for (const [blur, opacity, x, y] of [[36, .21, 18, -8], [15, .22, 8, -1], [4, .26, 1, 0]]) {
      ctx.fillStyle = `rgba(74,42,18,${opacity})`
      ctx.filter = `blur(${blur}px)`
      if (round) {
        ctx.beginPath()
        ctx.ellipse(256 + x, 256 + y, 141, 141, 0, 0, Math.PI * 2)
        ctx.fill()
      } else ctx.fillRect(114 + x, 114 + y, 284, 284)
    }
  })
}

const squareShadow = once(() => shade(false))
const ovalShadow = once(() => shade(true))
export function shadow(length: number, width: number, round = false, opacity = 1) {
  const material = new T.MeshBasicMaterial({ map: round ? ovalShadow() : squareShadow(), transparent: true, depthWrite: false, opacity })
  const mesh = new T.Mesh(new T.PlaneGeometry(length * 1.8, width * 1.8), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -Math.max(length, width) * .0025
  mesh.renderOrder = -3
  return mesh
}

export function release(group: T.Object3D) {
  group.traverse(child => {
    if (!(child instanceof T.Mesh || child instanceof T.Line)) return
    child.geometry.dispose()
    const materials: T.MeshBasicMaterial[] = Array.isArray(child.material) ? child.material : [child.material]
    for (const mat of materials) {
      if (mat.map && !faces().includes(mat.map) && mat.map !== ovalShadow() && mat.map !== squareShadow()) mat.map.dispose()
      mat.dispose()
    }
  })
}