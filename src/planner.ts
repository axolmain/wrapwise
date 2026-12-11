import { mark, measure, tidy, type Gift, type Paper, type Unit } from './model'
import { pack } from './pack'
import { growOption, wrapOptions, type Allowances, type Gift as SizingGift, type WrapOption } from './sizing'

/**
 * One gift's piece of paper, as the sizing code works it out (see sizing.ts):
 * `around` goes around the gift and ends in the taped seam, `along` covers
 * the gift's ends.
 */
export interface Piece {
  gift: Gift
  option: WrapOption
  along: number
  around: number
}

export type Rect = { x: number; y: number; l: number; w: number }
/** `rotated`: the piece's `along` runs across the paper (y) instead of along it (x). */
export type Placement = Rect & { piece: Piece; rotated: boolean }
type Direction = 'x' | 'y'
export type Cut = {
  number: number
  source: Rect
  from?: { side: string; number: number }
  direction: Direction
  offset: number
  save: boolean
}

export interface Plan {
  paper: Paper
  unit: Unit
  length: number
  width: number
  cuts: Cut[]
  placements: Placement[]
  leftovers: Rect[]
  excluded: { piece: Piece; tooBig: boolean }[]
}

/** The gift as the sizing code describes it. */
export function sizingGift(g: Gift): SizingGift {
  const base = { id: g.id, name: g.name }
  switch (g.shape) {
    case 'box': return { ...base, kind: 'box', l: g.length, w: g.width, h: g.height }
    case 'tube': return { ...base, kind: 'cylinder', d: g.diameter, h: g.length }
    case 'bottle': return { ...base, kind: 'bottle', d: g.diameter, h: g.height }
    case 'ball': return { ...base, kind: 'ball', d: g.diameter, style: g.ballStyle ?? 'gather' }
  }
}

export const allowances = (paper: Paper): Allowances => ({ overlap: paper.overlap, endExtra: paper.extra })

/** Every way to cut a piece for this gift, rounded up to ruler marks, smallest first. */
export function paperOptions(gift: Gift, paper: Paper, unit: Unit): Piece[] {
  return wrapOptions(sizingGift(gift), allowances(paper), mark(unit))
    .map(option => ({ gift, option, along: tidy(option.along), around: tidy(option.around) }))
    .sort((a, b) => a.along * a.around - b.along * b.around)
}

/**
 * Strips narrower than this are not worth a cut: the piece keeps them, as a
 * wider seam overlap or longer ends.
 */
export const minTrim = (unit: Unit) => unit === 'cm' ? 3 : 2.54 * 1.25

// A tree can only be assembled by placing two rectangles side by side, so every
// internal node is also a straight, edge-to-edge cut. Search in integer ruler marks.
interface Layout {
  l: number
  w: number
  penalty: number
  trims: number
  count: number
  piece?: Piece
  split?: { direction: Direction; a: Layout; b: Layout }
}

const dominated = (a: Layout, b: Layout) => a.l <= b.l && a.w <= b.w && a.penalty <= b.penalty &&
  (a.l < b.l || a.w < b.w || a.penalty < b.penalty || a.trims <= b.trims)

function offer(set: Layout[], candidate: Layout) {
  for (const item of set) if (dominated(item, candidate)) return
  for (let i = set.length - 1; i >= 0; i--) if (dominated(candidate, set[i])) set.splice(i, 1)
  set.push(candidate)
}

/**
 * Which layout is better (negative: `a`). Most gifts first. Then, on a roll,
 * the least taken off it; on a sheet, the least paper over each gift's
 * smallest piece, then the biggest offcut.
 */
function comparer(l: number, w: number, roll: boolean) {
  const unused = (v: Layout) => Math.max((l - v.l) * w, (w - v.w) * l)
  return (a: Layout, b: Layout) => b.count - a.count ||
    (roll ? a.l - b.l || a.penalty - b.penalty : a.penalty - b.penalty || unused(b) - unused(a)) ||
    a.l * a.w - b.l * b.w || a.trims - b.trims
}

/** Most gifts this exact search takes on; past it, the search tries heuristics. */
export const EXACT_LIMIT = 7

function arrange(leaves: Layout[][], l: number, w: number, roll: boolean) {
  const compare = comparer(l, w, roll)
  let best: Layout | undefined
  function keep(node: Layout) {
    if (!best || compare(node, best) < 0) best = node
  }
  function join(set: Layout[], a: Layout, b: Layout) {
    const count = a.count + b.count
    const penalty = a.penalty + b.penalty
    const trims = a.trims + b.trims
    if (a.l + b.l <= l) {
      offer(set, { l: a.l + b.l, w: Math.max(a.w, b.w), penalty, trims: trims + Number(a.w !== b.w), count, split: { direction: 'x', a, b } })
    }
    if (a.w + b.w <= w) {
      offer(set, { l: Math.max(a.l, b.l), w: a.w + b.w, penalty, trims: trims + Number(a.l !== b.l), count, split: { direction: 'y', a, b } })
    }
  }

  if (leaves.length <= EXACT_LIMIT || (leaves.length === EXACT_LIMIT + 1 && leaves.every(set => set.length <= 2))) {
    // Keep the non-dominated packing frontier for each subset of gifts.
    const subsets: Layout[][] = []
    for (let mask = 1; mask < 1 << leaves.length; mask++) {
      const set: Layout[] = mask & (mask - 1) ? [] : leaves[Math.log2(mask)]
      for (let i = (mask - 1) & mask; i > 0; i = (i - 1) & mask) {
        const j = mask ^ i
        if (i > j) continue
        for (const a of subsets[i]) for (const b of subsets[j]) join(set, a, b)
      }
      subsets[mask] = set
      set.forEach(keep)
    }
  } else {
    // Bound the work for long lists. Try different shelf orders and orientations.
    const size = (v: Layout[]) => v[0].l * v[0].w
    const sorted = [...leaves].sort((a, b) => size(a) - size(b))
    const byEdge = [...leaves].sort((a, b) => Math.max(b[0].l, b[0].w) - Math.max(a[0].l, a[0].w))
    for (const order of [sorted, [...sorted].reverse(), byEdge, leaves]) {
      for (const stack of ['x', 'y']) {
        let total: Layout[] = []
        let shelf: Layout[] = []
        for (const leaf of order) {
          const row: Layout[] = []
          for (const a of shelf) for (const b of leaf) {
            const pair: Layout[] = []
            join(pair, a, b)
            for (const p of pair) if (p.split?.direction === stack) offer(row, p)
          }
          if (!row.length) {
            if (shelf.length) total = combine(total, shelf)
            shelf = leaf
          } else shelf = row.sort(compare).slice(0, 30)
          combine(total, shelf).forEach(keep)
        }
      }
    }
  }
  function combine(a: Layout[], b: Layout[]) {
    if (!a.length) return b
    const all: Layout[] = []
    for (const left of a) for (const right of b) join(all, left, right)
    return all.length ? all.sort(compare).slice(0, 40) : a
  }
  return best
}

type Laid = { x: number; y: number; l: number; w: number; leaf: Layout }

/**
 * Turn pieces laid out with straight cuts into the cutting tree the plan is
 * read from: find a cut straight across that passes between the pieces,
 * then do the same on each side. Each side packs up against the cut, so gaps
 * the layout left close up.
 */
function cutTree(items: Laid[]): Layout | undefined {
  if (items.length === 1) return items[0].leaf
  for (const direction of ['x', 'y'] as const) {
    const start = (v: Laid) => direction === 'x' ? v.x : v.y
    const end = (v: Laid) => start(v) + (direction === 'x' ? v.l : v.w)
    for (const at of [...new Set(items.map(end))].sort((a, b) => a - b)) {
      const before = items.filter(v => end(v) <= at)
      const after = items.filter(v => start(v) >= at)
      if (!before.length || !after.length || before.length + after.length !== items.length) continue
      const a = cutTree(before), b = cutTree(after)
      if (!a || !b) return
      const ab = { count: a.count + b.count, penalty: a.penalty + b.penalty, split: { direction, a, b } }
      return direction === 'x'
        ? { ...ab, l: a.l + b.l, w: Math.max(a.w, b.w), trims: a.trims + b.trims + Number(a.w !== b.w) }
        : { ...ab, l: Math.max(a.l, b.l), w: a.w + b.w, trims: a.trims + b.trims + Number(a.l !== b.l) }
    }
  }
}

/** The multi-start heuristic in pack.ts, as a cutting tree. */
function heuristic(pieces: Piece[][], l: number, w: number, tick: number): Layout | undefined {
  const items = pieces.map((set, i) => ({ giftId: String(i), options: set.map(v => v.option) }))
  const result = pack(items, l * tick, w * tick, { sameOrientation: false })
  if (!result.placements.length) return
  return cutTree(result.placements.map(p => {
    const set = pieces[Number(p.giftId)]
    const piece = set.find(v => v.option === p.option)!
    const x = Math.round(p.w / tick), y = Math.round(p.h / tick)
    const penalty = Math.round((piece.along * piece.around - set[0].along * set[0].around) / tick ** 2)
    return { x: Math.round(p.x / tick), y: Math.round(p.y / tick), l: x, w: y, leaf: { l: x, w: y, piece, count: 1, trims: 0, penalty } }
  }))
}

export function makePlan(gifts: Gift[], paper: Paper, unit: Unit): Plan {
  const tick = mark(unit)
  const l = Math.floor(paper.length / tick + 1e-9)
  const w = Math.floor(paper.width / tick + 1e-9)
  const options = gifts.map(g => paperOptions(g, paper, unit))
  const leaves = options.map(variants => {
    const set: Layout[] = []
    const min = Math.round(variants[0].along * variants[0].around / tick ** 2)
    for (const piece of variants) {
      const x = Math.round(piece.along / tick)
      const y = Math.round(piece.around / tick)
      for (const [length, width] of [[x, y], [y, x]]) {
        if (length <= l && width <= w) offer(set, { l: length, w: width, piece, count: 1, trims: 0, penalty: x * y - min })
      }
    }
    return set
  })
  const fitting = leaves.filter(a => a.length)
  const roll = paper.kind === 'roll'
  let root = arrange(fitting, l, w, roll)
  if (fitting.length > EXACT_LIMIT) {
    const other = heuristic(options, l, w, tick)
    if (other && (!root || comparer(l, w, roll)(other, root) < 0)) root = other
  }
  const trim = minTrim(unit)
  const cuts: Cut[] = []
  const placements: Placement[] = []
  const leftovers: Rect[] = []
  const origin = new Map<Rect, Cut['from']>()

  function split(source: Rect, direction: Direction, offset: number, save = false) {
    const number = cuts.length + 1
    cuts.push({ number, source, direction, offset, save, from: origin.get(source) })
    const { x, y, l, w } = source
    const parts = direction === 'x'
      ? [{ ...source, l: offset }, { x: tidy(x + offset), y, l: tidy(l - offset), w }]
      : [{ ...source, w: offset }, { x, y: tidy(y + offset), l, w: tidy(w - offset) }]
    origin.set(parts[0], { number, side: direction === 'x' ? 'left' : 'upper' })
    origin.set(parts[1], { number, side: direction === 'x' ? 'right' : 'lower' })
    return parts
  }

  // A piece keeps a strip too narrow to be worth cutting off, if it can use
  // it: returns the piece grown to fill (l × w) of paper, or null.
  function grow(piece: Piece, l: number, w: number, rotated: boolean): Piece | null {
    const [along, around] = rotated ? [w, l] : [l, w]
    const option = growOption(piece.option, around, along)
    return option && { ...piece, option, along: tidy(along), around: tidy(around) }
  }

  function visit(node: Layout, region: Rect) {
    const length = tidy(node.l * tick)
    const width = tidy(node.w * tick)
    let r = region
    let piece = node.piece
    const rotated = !!piece && length !== piece.along
    // Narrow strips beside a piece stay on it rather than being cut off.
    let keepL = false, keepW = false
    if (piece) {
      const exL = r.l - length, exW = r.w - width
      const small = (e: number) => e > 1e-7 && e < trim - 1e-7
      if (small(exL) && grow(piece, r.l, width, rotated)) keepL = true
      if (small(exW) && grow(piece, keepL ? r.l : length, r.w, rotated)) keepW = true
    } else if (node === root && roll && r.l - length < trim - 1e-7) {
      // Too little left on the roll to keep: use it all.
      keepL = true
    }
    const saveAcross = (node === root && roll) || (r.l - length) * r.w >= (r.w - width) * r.l
    const directions: Direction[] = saveAcross ? ['x', 'y'] : ['y', 'x']
    for (const dir of directions) {
      if (dir === 'x' ? keepL : keepW) continue
      const target = dir === 'x' ? length : width
      if ((dir === 'x' ? r.l : r.w) > target + 1e-7) {
        const [use, keep] = split(r, dir, target, true)
        leftovers.push(keep)
        r = use
      }
    }
    if (piece) {
      if (keepL || keepW) piece = grow(piece, r.l, r.w, rotated)!
      placements.push({ ...r, piece, rotated })
    } else if (node.split) {
      const { a, b, direction } = node.split
      const [first, second] = split(r, direction, tidy((direction === 'x' ? a.l : a.w) * tick))
      visit(a, first)
      visit(b, second)
    }
  }
  const full = { x: 0, y: 0, l: paper.length, w: paper.width }
  if (root) visit(root, full)
  else leftovers.push(full)
  const excluded = options.flatMap((list, i) => placements.some(p => p.piece.gift.id === list[0].gift.id)
    ? [] : [{ piece: leaves[i][0]?.piece ?? list[0], tooBig: !leaves[i].length }])
  const index = (p: Placement) => gifts.indexOf(p.piece.gift)
  placements.sort((a, b) => index(a) - index(b))
  // On a roll, the length taken off it: up to the first cut, or all of it.
  const offRoll = roll && cuts[0]?.direction === 'x' && cuts[0].source === full ? cuts[0].offset : paper.length
  const used = roll && placements.length ? offRoll : placements.reduce((m, p) => Math.max(m, p.x + p.l), 0)
  return { paper, unit, cuts, placements, excluded, leftovers, length: tidy(used), width: tidy((root?.w ?? 0) * tick) }
}

export function cutsFor(plan: Plan, placement: Placement) {
  return plan.cuts.filter(({ source: r }) => placement.x >= r.x && placement.y >= r.y &&
    placement.x + placement.l <= r.x + r.l + 1e-7 && placement.y + placement.w <= r.y + r.w + 1e-7)
}

export function cutTitle(cut: Cut, plan: Plan) {
  const distance = measure(cut.offset, plan.unit)
  if (cut.number === 1 && plan.paper.kind === 'roll' && cut.direction === 'x' && cut.save) {
    return `Cut ${distance} off the roll`
  }
  return `Cut ${distance} from the ${cut.direction === 'x' ? 'left' : 'top'}`
}