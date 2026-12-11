import type { BallStyle } from './sizing'
export type Unit = 'cm' | 'in'
export type Shape = 'box' | 'tube' | 'ball' | 'bottle'
export type Dimension = 'length' | 'width' | 'height' | 'diameter'
export type Gift = {
  id: string
  name: string
  shape: Shape
  /** How to wrap a ball: gathered at the top, or tied at both ends like a sweet. */
  ballStyle?: BallStyle
} & Record<Dimension, number>

export interface Paper {
  kind: 'roll' | 'sheet'
  length: number
  width: number
  overlap: number
  extra: number
}

export const shapes: Record<Shape, { label: string; fields: Dimension[]; hint: string }> = {
  box: {
    label: 'Box', fields: ['length', 'width', 'height'],
    hint: 'Measure the long side, the short side and the height. Include any lid or packaging.',
  },
  tube: {
    label: 'Tube', fields: ['diameter', 'length'],
    hint: 'Measure straight across the circular end through its center, then from end to end.',
  },
  ball: {
    label: 'Ball', fields: ['diameter'],
    hint: 'Place the ball between two upright books and measure the gap. Do not measure around it.',
  },
  bottle: {
    label: 'Bottle', fields: ['diameter', 'height'],
    hint: 'Use the widest part of the body for the diameter, not the neck. Include the cap in the height.',
  },
}

export function makeGift(index: number, id = `g${Date.now()}`): Gift {
  return { id, name: `Gift ${index}`, shape: 'box', length: 30, width: 20, height: 12, diameter: 10 }
}

export const defaults: Record<Shape, Partial<Record<Dimension, number>>> = {
  box: { length: 30, width: 20, height: 12 },
  tube: { diameter: 10, length: 18 },
  ball: { diameter: 20 },
  bottle: { diameter: 8, height: 30 },
}

export const presets: Omit<Gift, 'id'>[] = [
  { name: 'Shoebox', shape: 'box', length: 33, width: 20, height: 12, diameter: 0 },
  { name: 'Book', shape: 'box', length: 24, width: 16, height: 3, diameter: 0 },
  { name: 'Board game', shape: 'box', length: 30, width: 30, height: 8, diameter: 0 },
  { name: 'Mug box', shape: 'box', length: 12, width: 12, height: 11, diameter: 0 },
  { name: 'Candle jar', shape: 'tube', length: 10, width: 0, height: 0, diameter: 9 },
  { name: 'Poster tube', shape: 'tube', length: 60, width: 0, height: 0, diameter: 7 },
  { name: 'Wine bottle', shape: 'bottle', length: 0, width: 0, height: 30, diameter: 7.5 },
  { name: 'Mini bottle', shape: 'bottle', length: 0, width: 0, height: 19, diameter: 5.5 },
  { name: 'Ball', shape: 'ball', length: 0, width: 0, height: 0, diameter: 22 },
]

export const initialPaper: Paper = { kind: 'roll', length: 300, width: 76, overlap: 2.5, extra: 1 }

/** A common roll in each unit: 76 cm × 3 m, or 30 in × 10 ft. */
export const paperFor = (unit: Unit): Paper => unit === 'cm' ? initialPaper
  : { kind: 'roll', length: 120 * 2.54, width: 30 * 2.54, overlap: 2.54, extra: 1.27 }

/** Countries where rulers and wrapping paper are measured in inches. */
const INCH_REGIONS = ['US', 'LR', 'MM']

/** Inches for people in those countries, centimetres for everyone else, from the browser's language settings. */
export function defaultUnit(languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages): Unit {
  for (const tag of languages) {
    try {
      const region = new Intl.Locale(tag).maximize().region
      if (region) return INCH_REGIONS.includes(region) ? 'in' : 'cm'
    } catch { /* not a valid language tag; try the next one */ }
  }
  return 'cm'
}
export const factor = (unit: Unit) => unit === 'cm' ? 1 : 2.54
export const mark = (unit: Unit) => unit === 'cm' ? 0.5 : 2.54 / 8
export const ceilTo = (value: number, grid: number) => Math.ceil(value / grid - 1e-9) * grid
export const tidy = (n: number) => Number(n.toFixed(8))
export const numeric = (cm: number, unit: Unit) => String(Number((cm / factor(unit)).toFixed(2)))

// Keep the source measurements in cm. Only lengths on the active ruler get mixed fractions.
export function format(cm: number, unit: Unit) {
  if (unit === 'in') {
    const inches = cm / 2.54
    const eighths = Math.round(inches * 8)
    if (Math.abs(inches * 8 - eighths) < 1e-6 && eighths % 8 > 0) {
      const whole = Math.floor(eighths / 8)
      const rest = eighths % 8
      const divisor = rest % 4 === 0 ? 4 : rest % 2 === 0 ? 2 : 1
      return `${whole ? whole + ' ' : ''}${rest / divisor}/${8 / divisor}`
    }
  }
  return numeric(cm, unit)
}

export const measure = (cm: number, unit: Unit) => `${format(cm, unit)} ${unit}`
export const dimensions = (values: number[], unit: Unit) => `${values.map(v => format(v, unit)).join(' \u00d7 ')} ${unit}`
export const giftSize = (g: Omit<Gift, 'id'>, unit: Unit) => dimensions(shapes[g.shape].fields.map(f => g[f]), unit)

export function parseValue(value: string, unit: Unit) {
  const s = value.trim().replace(',', '.')
  const parts = s.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/)
  let n = NaN
  if (parts && Number(parts[3]) !== 0) n = Number(parts[1] ?? 0) + Number(parts[2]) / Number(parts[3])
  else if (/^(?:\d+\.?\d*|\.\d+)$/.test(s)) n = Number(s)
  return Number.isFinite(n) ? tidy(n * factor(unit)) : -1
}

export const valid = (n: number, min = 0.01) => Number.isFinite(n) && n >= min && n <= 100000
export const validGift = (g: Gift) => !!g.name.trim() && shapes[g.shape].fields.every(d => valid(g[d]))
export const validPaper = (p: Paper) => valid(p.length) && valid(p.width) && valid(p.overlap) && valid(p.extra, 0)