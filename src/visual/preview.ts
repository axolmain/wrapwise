import * as T from 'three'
import { measure, valid, type Gift, type Paper, type Unit } from '../model'
import { carton, printMaterial, roundGift, shadow, vec } from './objects'

export type Guide = [T.Vector3, T.Vector3, string]
export interface Exhibit {
  object: T.Group
  bounds: (yaw: number) => T.Vector3[]
  angles: [number, number]
  dimensions?: (yaw: number) => Guide[]
  animate?: (progress: number) => void
}

export function corners(x: number, y: number, z: number) {
  return [-x / 2, x / 2].flatMap(a => [0, y].flatMap(b => [-z / 2, z / 2].map(c => vec(a, b, c))))
}

function boxGuides(l: number, w: number, h: number, yaw: number, labels: string[]): Guide[] {
  const x = Math.sign(Math.sin(yaw) || .001) * l / 2
  const z = Math.sign(Math.cos(yaw) || .001) * w / 2
  const right = x * z >= 0 ? vec(x, 0, -z) : vec(-x, 0, z)
  const result: Guide[] = [
    [vec(-x, 0, z), vec(x, 0, z), labels[0]],
    [vec(x, 0, z), vec(x, 0, -z), labels[1]],
  ]
  if (h) result.push([right, vec(right.x, h, right.z), labels[2]])
  return result
}

export function giftPreview(gift: Gift, unit: Unit): Exhibit {
  const object = new T.Group()
  const { shape, length, width, height, diameter } = gift
  const fmt = (n: number) => valid(n) ? measure(n, unit) : '?'
  const safe = (n: number) => valid(n) ? n : 1
  if (shape === 'box') {
    const l = safe(length), w = safe(width), h = safe(height)
    object.add(carton(l, w, h), shadow(l, w))
    return {
      object, angles: [.603, .405], bounds: () => corners(l, h, w),
      dimensions: yaw => boxGuides(l, w, h, yaw, [fmt(length), fmt(width), fmt(height)]),
    }
  }
  const d = safe(diameter)
  const h = shape === 'tube' ? safe(length) : shape === 'bottle' ? safe(height) : d
  const ball = shape === 'ball'
  object.add(roundGift(shape, d, h), ball ? shadow(d * .72, d * .7, true, .46) : shadow(d, d, true))
  const circle = Array.from({ length: 24 }, (_, i) => Math.PI * i / 12)
  return {
    object, angles: [.3, ball ? .17 : .265],
    bounds: () => circle.flatMap(t => [0, h].map(y => vec(Math.sin(t) * d / 2, y, Math.cos(t) * d / 2))),
    dimensions: yaw => {
      const x = Math.cos(yaw) * d / 2, z = -Math.sin(yaw) * d / 2
      const result: Guide[] = [[vec(-x, 0, -z), vec(x, 0, z), fmt(diameter)]]
      if (!ball) result.push([vec(x, 0, z), vec(x, h, z), fmt(shape === 'tube' ? length : height)])
      return result
    },
  }
}

export function paperPreview(paper: Paper, unit: Unit): Exhibit {
  const object = new T.Group()
  const roll = paper.kind === 'roll'
  const w = valid(paper.width) ? paper.width : 1
  const length = valid(paper.length) ? paper.length : 1
  const l = roll ? Math.min(w * 1.22, length) : length
  const radius = Math.min(l * .2, w * .108)
  const size = Math.max(l, w) / 5
  const base = new T.Mesh(new T.PlaneGeometry(l, w), printMaterial(l, w, size))
  base.rotation.x = -Math.PI / 2
  object.add(base, shadow(l, w, false, .45))
  if (roll) {
    const cylinder = new T.Mesh(new T.CylinderGeometry(radius, radius, w, 64), [
      printMaterial(Math.PI * 2 * radius, w, size),
      new T.MeshPhongMaterial({ color: '#d94530' }), new T.MeshPhongMaterial({ color: '#df4531' }),
    ])
    cylinder.rotation.x = Math.PI / 2
    cylinder.position.set(-l / 2, radius, 0)
    object.add(cylinder)
    for (const s of [-1, 1]) {
      const core = new T.Mesh(new T.RingGeometry(radius * .62, radius * .7, 48), new T.MeshBasicMaterial({ color: '#d4a373', side: T.DoubleSide }))
      const hole = new T.Mesh(new T.CircleGeometry(radius * .62, 48), new T.MeshBasicMaterial({ color: '#673d24', side: T.DoubleSide }))
      core.position.set(-l / 2, radius, s * (w / 2 + radius * .01))
      hole.position.copy(core.position)
      object.add(core, hole)
    }
    const shade = shadow(radius * 1.65, w)
    shade.position.x = -l / 2
    object.add(shade)
  }
  return {
    object, angles: [.53, .68], bounds: () => corners(l, roll ? radius * 2 : 0, w),
    dimensions: yaw => boxGuides(l, w, 0, yaw, [valid(paper.length) ? measure(length, unit) : '?', valid(paper.width) ? measure(w, unit) : '?']),
  }
}