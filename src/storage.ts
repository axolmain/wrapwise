// Saving the plan in this browser, and bringing in plans saved by the first
// version of the app.

import { defaultUnit, initialPaper, makeGift, paperFor, shapes, type Gift, type Paper, type Unit } from './model'

export type Session = {
  unit: Unit
  stage: number
  gifts: Gift[]
  giftIndex: number
  paper: Paper
  checked: number[]
  wrapping: number
  step: number
}

/** Independent of the product name, so renaming the app keeps everyone's plans. */
export const STORAGE_KEY = 'gift-wrap-planner:v2'
/** The first version kept every length in the unit chosen, not in cm. */
export const OLD_STORAGE_KEY = 'gift-wrap-planner:v1'

export const startProgress = { checked: [] as number[], wrapping: 0, step: 0 }

export const fresh = (unit: Unit = defaultUnit()): Session => ({
  unit, stage: 0, gifts: [makeGift(1, 'first')], giftIndex: 0,
  paper: paperFor(unit), ...startProgress,
})

type OldGift =
  | { id: string; name: string; kind: 'box'; l: number; w: number; h: number }
  | { id: string; name: string; kind: 'cylinder' | 'bottle'; d: number; h: number }
  | { id: string; name: string; kind: 'ball'; d: number }

interface OldState {
  unit: Unit
  paper: { length: number; width: number; roll: boolean }
  overlap: number
  endExtra: number
  gifts: OldGift[]
}

/** A plan saved by the first version, in the current format (lengths in cm). */
export function migrate(old: OldState): Session | null {
  if (!old || !Array.isArray(old.gifts) || !old.paper) return null
  const cm = (v: number) => Number.isFinite(v) ? Number((v * (old.unit === 'in' ? 2.54 : 1)).toFixed(6)) : -1
  const gifts = old.gifts.map((g, i): Gift => {
    const base = { id: g.id || `g${i}`, name: g.name || `Gift ${i + 1}`, length: 0, width: 0, height: 0, diameter: 0 }
    switch (g.kind) {
      case 'box': return { ...base, shape: 'box', length: cm(g.l), width: cm(g.w), height: cm(g.h) }
      case 'cylinder': return { ...base, shape: 'tube', diameter: cm(g.d), length: cm(g.h) }
      case 'bottle': return { ...base, shape: 'bottle', diameter: cm(g.d), height: cm(g.h) }
      case 'ball': return { ...base, shape: 'ball', diameter: cm(g.d), ballStyle: 'gather' }
    }
  }).filter(g => g?.shape in shapes)
  if (!gifts.length) return null
  return {
    ...fresh(),
    unit: old.unit === 'in' ? 'in' : 'cm',
    gifts,
    paper: {
      kind: old.paper.roll === false ? 'sheet' : 'roll',
      length: cm(old.paper.length),
      width: cm(old.paper.width),
      overlap: cm(old.overlap ?? initialPaper.overlap),
      extra: cm(old.endExtra ?? initialPaper.extra),
    },
  }
}

const usable = (data: Session | null): data is Session =>
  !!data?.gifts?.[data.giftIndex] && !!data.paper && data.stage >= 0 && data.stage <= 4 &&
  data.gifts.every(g => g.shape in shapes)

export function loadSession(storage: Pick<Storage, 'getItem'> = localStorage): Session {
  try {
    const data = JSON.parse(storage.getItem(STORAGE_KEY) || 'null') as Session | null
    if (usable(data)) return data
    const old = migrate(JSON.parse(storage.getItem(OLD_STORAGE_KEY) || 'null'))
    if (usable(old)) return old
  } catch { /* Storage may be disabled. The planner also works entirely in memory. */ }
  return fresh()
}

/** Same values, ignoring the keys in `skip`. */
const same = (a: object, b: object, skip: string[] = []) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k =>
    skip.includes(k) || (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k])

/**
 * Whether a session holds anything the person entered. The planner saves the
 * blank start as soon as it opens, so a saved session alone doesn't mean
 * someone has gifts to come back to.
 */
export function started(s: Session) {
  const blank = s.gifts.length === 1 && same(s.gifts[0], makeGift(1), ['id'])
  const paper = same(s.paper, paperFor('cm')) || same(s.paper, paperFor('in'))
  return s.stage > 0 || !blank || !paper
}

/** How many gifts this browser has saved that are worth coming back to: 0 if none. */
export function savedGifts(storage: Pick<Storage, 'getItem'> = localStorage) {
  try {
    if (!storage.getItem(STORAGE_KEY) && !storage.getItem(OLD_STORAGE_KEY)) return 0
    const s = loadSession(storage)
    return started(s) ? s.gifts.length : 0
  } catch { return 0 }
}

export function saveSession(session: Session, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(session))
}
