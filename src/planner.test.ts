import assert from 'node:assert/strict'
import { test } from 'vitest'
import { defaultUnit, dimensions, format, initialPaper, makeGift, mark, parseValue, presets, type Gift, type Paper, type Unit } from './model'
import { lessons } from './lessons'
import { cutsFor, EXACT_LIMIT, makePlan, minTrim, paperOptions, type Plan, type Rect } from './planner'
import { pack } from './pack'
import { fresh, loadSession, migrate, OLD_STORAGE_KEY, savedGifts, STORAGE_KEY } from './storage'

const close = (x: number, y: number) => Math.abs(x - y) < .000001
const same = (r: Rect, s: Rect) => close(r.x, s.x) && close(r.y, s.y) && close(r.l, s.l) && close(r.w, s.w)
const onMark = (cm: number, unit: Unit) => close(cm / mark(unit), Math.round(cm / mark(unit)))
const gifts: Gift[] = [
  ...presets.map((p, i) => ({ id: String(i), ...p })),
  { id: 'candy', name: 'Candy ball', shape: 'ball', ballStyle: 'candy', length: 0, width: 0, height: 0, diameter: 15 },
]

/** Follow the cut list with a pile of loose rectangles and a ruler, and check it ends with the plan's pieces. */
function check(plan: Plan) {
  const { paper, unit, cuts, placements, leftovers } = plan
  const pile: Rect[] = [{ x: 0, y: 0, l: paper.length, w: paper.width }]
  for (const [i, { direction, offset, source, number }] of cuts.entries()) {
    const index = pile.findIndex(r => same(r, source))
    assert.ok(index >= 0, `Missing source for cut ${i + 1}`)
    assert.equal(i + 1, number)
    assert.ok(onMark(offset, unit))
    const [r] = pile.splice(index, 1)
    if (direction === 'x') {
      assert.ok(offset > 0 && offset < r.l)
      pile.push({ ...r, l: offset }, { ...r, l: r.l - offset, x: r.x + offset })
    } else {
      assert.ok(offset > 0 && offset < r.w)
      pile.push({ ...r, w: offset }, { ...r, w: r.w - offset, y: r.y + offset })
    }
  }
  for (const rect of [...placements, ...leftovers]) {
    const index = pile.findIndex(r => same(r, rect))
    assert.ok(index >= 0)
    pile.splice(index, 1)
  }
  assert.equal(pile.length, 0)
  for (const placement of placements) {
    const p = placement.piece
    // The piece's own size matches the paper it is cut from, and every edge is on a ruler mark.
    assert.ok(close(p.along, placement.rotated ? placement.w : placement.l))
    assert.ok(close(p.around, placement.rotated ? placement.l : placement.w))
    assert.ok(close(p.option.along, p.along) && close(p.option.around, p.around))
    // Edges are on ruler marks, except where a piece runs to the edge of paper that is not.
    assert.ok([placement.x, placement.y].every(n => onMark(n, unit)))
    assert.ok(onMark(p.along, unit) || close(p.along, placement.rotated ? paper.width - placement.y : paper.length - placement.x))
    assert.ok(onMark(p.around, unit) || close(p.around, placement.rotated ? paper.length - placement.x : paper.width - placement.y))
    assert.ok(p.option.overlap >= paper.overlap - 1e-6 || p.gift.shape === 'ball')
    if (paper.kind === 'roll' && plan.length < paper.length - .000001) {
      assert.ok(leftovers.some(r => close(r.l, paper.length - plan.length) && r.w === paper.width))
      assert.equal(cuts[0].direction, 'x')
      assert.equal(cuts[0].offset, plan.length)
    }
  }
}

test('A box gets all six positions and the smallest piece, with a clean cut off the roll', () => {
  const box = makeGift(1)
  const options = paperOptions(box, initialPaper, 'cm')
  assert.equal(options.length, 6)
  const plan = makePlan([box], initialPaper, 'cm')
  assert.equal(plan.placements.length, 1)
  assert.equal(plan.cuts[0].direction, 'x')
  check(plan)
})

test('Strips too narrow to use stay on the piece instead of being cut off', () => {
  for (const unit of ['cm', 'in'] as const) {
    // A tube: its seam can take any extra width, so no thin strip is ever cut from its side.
    const tube = { ...gifts[4], id: 't' }
    const piece = paperOptions(tube, initialPaper, unit)[0]
    for (const spare of [mark(unit), 1, minTrim(unit) - mark(unit)]) {
      const paper: Paper = { ...initialPaper, width: Math.round((piece.around + spare) / mark(unit)) * mark(unit) }
      const plan = makePlan([tube], paper, unit)
      check(plan)
      assert.ok(plan.leftovers.every(r => Math.min(r.l, r.w) >= minTrim(unit) - 1e-6), `${unit} ${spare}`)
      assert.ok(close(plan.placements[0].piece.around, paper.width))
    }
    // Nearly all the roll used: the last bit is not worth keeping.
    const paper: Paper = { ...initialPaper, length: piece.along + mark(unit) * 2, width: piece.around }
    const plan = makePlan([tube], paper, unit)
    assert.equal(plan.cuts.length, 0)
    check(plan)
  }
})

test('A box keeps a narrow strip only while its end flaps still fit the end of the box', () => {
  const book: Gift = { ...makeGift(1), length: 24, width: 16, height: 3 }
  const [piece] = paperOptions(book, initialPaper, 'cm')
  const plan = makePlan([book], { ...initialPaper, kind: 'sheet', length: piece.along + 2.5, width: piece.around }, 'cm')
  check(plan)
  const o = plan.placements[0].piece.option
  assert.ok(o.layout.kind === 'box' && o.endFlap <= o.layout.b + 1e-6)
})

test('Not enough paper is told apart from a gift too big for any position', () => {
  const tube = { ...gifts[5], length: 80 }
  const plan = makePlan([makeGift(1, '1'), makeGift(2, '2'), tube], { ...initialPaper, length: 70, width: 76 }, 'cm')
  assert.equal(plan.placements.length, 1)
  assert.deepEqual(plan.excluded.map(c => c.tooBig), [false, true])
  check(plan)
})

test(`Up to ${EXACT_LIMIT} gifts the plan is never longer than the old heuristic, and beyond that it falls back to it`, () => {
  let seed = 4242
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 60; i++) {
    const list: Gift[] = Array.from({ length: 2 + i % 9 }, (_, j) => ({
      ...gifts[Math.floor(random() * gifts.length)], id: String(j), length: 8 + 30 * random(), width: 6 + 20 * random(),
    }))
    const paper: Paper = { ...initialPaper, length: 3000, width: 70 }
    const plan = makePlan(list, paper, 'cm')
    const old = pack(list.map(g => ({ giftId: g.id, options: paperOptions(g, paper, 'cm').map(p => p.option) })), paper.length, paper.width, { sameOrientation: false })
    assert.equal(plan.placements.length, old.placements.length)
    assert.ok(plan.length <= old.usedLength + 1e-6, `${list.length} gifts: ${plan.length} vs ${old.usedLength}`)
  }
})

test('Ruler fractions round-trip and invalid entries do not become zero', () => {
  assert.equal(parseValue('2 1/8', 'in'), 5.3975)
  assert.equal(parseValue('0.5', 'cm'), .5)
  assert.equal(parseValue('1,2', 'in'), 3.048)
  assert.equal(parseValue('2/0', 'in'), -1)
  assert.equal(parseValue('', 'cm'), -1)
  for (let i = 1; i < 800; i++) {
    const cm = mark('in') * i
    assert.ok(close(cm, parseValue(format(cm, 'in'), 'in')))
  }
})

test('Each guide has one lesson per animation step, using the actual piece', () => {
  const endings: Record<string, string[]> = {
    box: ['turn', 'place', 'first', 'seam', 'tuck', 'flaps', 'other'],
    tube: ['turn', 'place', 'seam', 'pleat', 'cap', 'check'],
    bottle: ['turn', 'place', 'seam', 'pleat', 'neck', 'bow'],
    gather: ['place', 'lift', 'gather', 'tie', 'fan'],
    candy: ['turn', 'place', 'seam', 'gather', 'tie', 'fan'],
  }
  for (const unit of ['cm', 'in'] as const) {
    const plan = makePlan(gifts, { ...initialPaper, length: 900, width: 120 }, unit)
    assert.equal(plan.placements.length, gifts.length)
    for (const placement of plan.placements) {
      const { gift } = placement.piece
      const steps = lessons(plan, placement)
      const kind = gift.shape === 'ball' ? gift.ballStyle ?? 'gather' : gift.shape
      assert.deepEqual(steps.map(v => v.action), ['cut', ...endings[kind]])
      assert.ok(steps[0].text.includes(dimensions([placement.l, placement.w], unit)))
      assert.ok(steps.every(s => s.title && s.text && s.hint))
    }
  }
})

test('Fixed sheet keeps the largest possible single offcut along its full edge', () => {
  const sheet: Paper = { ...initialPaper, length: 75, width: 100, kind: 'sheet' }
  const plan = makePlan([makeGift(1)], sheet, 'cm')
  check(plan)
  // The first cut runs right across the sheet, so the big offcut is a full-width strip.
  assert.equal(plan.cuts[0].direction, 'y')
  const [piece] = plan.placements
  assert.deepEqual(plan.leftovers[0], { x: 0, y: piece.w, l: 75, w: 100 - piece.w })
})

test('Every guillotine cut works in sequence with varied leftovers, decimal sizes and larger gift lists', () => {
  let seed = 699
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 180; i++) {
    const unit = i % 2 ? 'cm' : 'in'
    const paper: Paper = { ...initialPaper, kind: i % 3 ? 'roll' : 'sheet', width: 20 + 130 * random(), length: 20 + 200 * random() }
    const list: Gift[] = Array.from({ length: 1 + i % 13 }, (_, j) => ({
      ...gifts[Math.floor(random() * gifts.length)], id: String(j), length: 5 + 40 * random(), diameter: 2 + 21 * random(),
    }))
    const plan = makePlan(list, paper, unit)
    check(plan)
    const ids = [...plan.placements, ...plan.excluded].map(c => c.piece.gift.id)
    assert.equal(ids.length, list.length)
    assert.equal(new Set(ids).size, list.length)
  }
})

test('Plans saved by the first version come across in cm', () => {
  const old = {
    unit: 'in', paper: { length: 120, width: 30, roll: true }, overlap: 1, endExtra: 0.5, sameOrientation: false,
    gifts: [{ id: 'a', name: 'baker', kind: 'box', l: 10, w: 8, h: 4 }, { id: 'b', name: 'Ball', kind: 'ball', d: 6 }],
  }
  const session = migrate(old as Parameters<typeof migrate>[0])!
  assert.equal(session.unit, 'in')
  assert.deepEqual(session.gifts[0], { id: 'a', name: 'baker', shape: 'box', length: 25.4, width: 20.32, height: 10.16, diameter: 0 })
  assert.equal(session.gifts[1].ballStyle, 'gather')
  assert.deepEqual(session.paper, { kind: 'roll', length: 304.8, width: 76.2, overlap: 2.54, extra: 1.27 })
  const store = { getItem: (k: string) => k === OLD_STORAGE_KEY ? JSON.stringify(old) : null }
  assert.equal(loadSession(store).gifts[0].name, 'baker')
  const newer = { getItem: (k: string) => k === STORAGE_KEY ? JSON.stringify({ ...session, gifts: [{ ...session.gifts[0], name: 'new' }] }) : JSON.stringify(old) }
  assert.equal(loadSession(newer).gifts[0].name, 'new')
})

test('Cuts belong to the pieces they free', () => {
  const plan = makePlan(gifts.slice(0, 4), { ...initialPaper, length: 300, width: 76 }, 'cm')
  for (const p of plan.placements) assert.ok(cutsFor(plan, p).length > 0)
})

test('New plans start in inches only where inches are the usual unit', () => {
  assert.equal(defaultUnit(['en-US']), 'in')
  assert.equal(defaultUnit(['en']), 'in')
  assert.equal(defaultUnit(['my']), 'in')
  assert.equal(defaultUnit(['en-GB', 'en-US']), 'cm')
  assert.equal(defaultUnit(['en-CA']), 'cm')
  assert.equal(defaultUnit(['fr']), 'cm')
  assert.equal(defaultUnit(['de-DE']), 'cm')
  assert.equal(defaultUnit(['not a tag', 'es-US']), 'in')
  assert.equal(defaultUnit([]), 'cm')
  // A fresh plan's roll has round sizes in its own unit.
  const us = fresh('in')
  assert.equal(format(us.paper.width, 'in'), '30')
  assert.equal(format(us.paper.length, 'in'), '120')
  assert.equal(fresh('cm').paper.width, 76)
})

test('Only gifts someone entered count as saved, not the blank start', () => {
  const store = (v2?: object, v1?: object) => ({
    getItem: (k: string) => k === STORAGE_KEY && v2 ? JSON.stringify(v2) : k === OLD_STORAGE_KEY && v1 ? JSON.stringify(v1) : null,
  })
  assert.equal(savedGifts(store()), 0)
  assert.equal(savedGifts(store(fresh('cm'))), 0)
  assert.equal(savedGifts(store({ ...fresh('in'), unit: 'cm' })), 0)
  const blank = fresh('cm')
  assert.equal(savedGifts(store({ ...blank, stage: 1 })), 1)
  assert.equal(savedGifts(store({ ...blank, gifts: [{ ...blank.gifts[0], length: 31 }] })), 1)
  assert.equal(savedGifts(store({ ...blank, gifts: [...blank.gifts, makeGift(2)] })), 2)
  assert.equal(savedGifts(store({ ...blank, paper: { ...blank.paper, length: 200 } })), 1)
  assert.equal(savedGifts(store(undefined, { unit: 'in', paper: { length: 100, width: 30, roll: true }, overlap: 1, endExtra: 1, gifts: [{ id: 'a', name: 'Tube', kind: 'cylinder', d: 15, h: 2.5 }] })), 1)
})
