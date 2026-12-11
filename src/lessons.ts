// What to do at each step, for one gift's piece. Lesson N matches step N + 1
// of its 3D animation in wrap3d.ts, so the two always line up.

import { dimensions, measure, type Gift } from './model'
import { cutsFor, type Placement, type Plan } from './planner'

export type Action =
  | 'cut' | 'turn' | 'place' | 'first' | 'seam' | 'tuck' | 'flaps' | 'other'
  | 'roll' | 'pleat' | 'cap' | 'check' | 'lift' | 'gather' | 'tie' | 'neck' | 'bow' | 'fan'

export interface Lesson {
  action: Action
  title: string
  text: string
  hint: string
}

/** What to have on the table, for the "Have ready" line. */
export function supplies(gift: Gift) {
  const extra = gift.shape === 'tube' ? ', plus two stickers or more tape'
    : gift.shape === 'bottle' ? ' and ribbon'
    : gift.shape === 'ball' ? (gift.ballStyle === 'candy' ? ' and two lengths of ribbon' : ' and ribbon')
    : ''
  return `Wrapping paper, scissors, clear tape${extra}.`
}

export function lessons(plan: Plan, placement: Placement): Lesson[] {
  const { unit } = plan
  const p = placement.piece
  const o = p.option
  const l = o.layout
  const name = p.gift.name
  const m = (n: number) => measure(n, unit)
  const list: Lesson[] = []
  const add = (action: Action, title: string, text: string, hint: string) => list.push({ action, title, text, hint })
  const tuck = unit === 'cm' ? '1 cm' : '3/8 in'

  const cuts = cutsFor(plan, placement)
  const size = dimensions([placement.l, placement.w], unit)
  const order = cuts.map(c => c.number).join(', ').replace(/, (\d+)$/, ' and $1')
  add('cut', cuts.length ? 'Cut out your piece' : 'Check your piece',
    cuts.length
      ? `Follow ${cuts.length === 1 ? 'cut' : 'cuts'} ${order} on the cut plan to cut out the ${size} piece for ${name}. If you have already cut it, just pick it up.`
      : `Your ${size} piece is ready. There is nothing to trim.`,
    cuts.length ? 'Keep the rest of the paper for your other gifts. Cut each shared line only once.' : 'Work on a clean, flat table with room to turn the paper.')

  const patternDown = () => add('turn', 'Pattern side down',
    `Lay the piece plain side up, with the ${m(o.around)} edge running left to right.`,
    'Smooth out any curl with your palms. The edge closest to you is the near edge.')
  const roll = () => add('seam', 'Roll and tape the seam',
    `Roll the paper around it. Fold the last ${tuck} of the right edge under for a clean line, then tape the seam.`,
    'Keep the paper snug against the widest part, not tight.')

  switch (l.kind) {
    case 'box': {
      patternDown()
      add('place', `Place ${name}`,
        `Turn the box upside down and set it on the paper: its ${dimensions([l.a, l.c], unit)} face goes down, with the ${m(l.c)} sides running away from you.`,
        `Leave ${m(o.endFlap)} of paper past each end of the box, and ${m(l.a / 2 + l.b)} on the left.`)
      add('first', 'Bring up the left side',
        'Lift the left edge up the side of the box and over the top. Tape it in the middle of the top face.',
        'Hold the box still with your other hand. Keep the paper snug against the edges.')
      add('seam', 'Fold the edge and tape the seam',
        `Fold the last ${tuck} of the right edge under for a clean line. Pull it over so it overlaps the left edge, and tape the seam.`,
        'Press along the seam so the folded edge lies flat.')
      add('tuck', 'Tuck in the sides',
        'Face one open end. Push the left side flap in flat against the end of the box: the paper above and below it folds in along two diagonals. Crease them, then do the same with the right side flap.',
        'Do one side at a time, and crease each diagonal with a fingernail before moving on.')
      const lap = 2 * o.endFlap - l.b
      add('flaps', 'Fold the flaps',
        `Fold the top flap down and crease it along the box edge. Then fold the bottom flap up over it${lap > 0 ? `, overlapping by about ${m(lap)},` : ''} and tape it.`,
        'If a flap sticks out past the edge, turn the extra under before taping.')
      add('other', 'Close the other end',
        'Turn the box round and do the same at the other end, in the same order: left side in, right side in, top flap down, bottom flap up, tape. Then turn the box the right way up.',
        'The seam ends up underneath, out of sight.')
      break
    }
    case 'cylinder':
      patternDown()
      add('place', `Place ${name}`,
        `Lay it on its side across the middle, with ${m(o.endFlap)} of paper past each end.`,
        'Line the gift up with the near edge so the paper rolls on straight.')
      roll()
      add('pleat', 'Pleat the first end',
        'At the end facing you, pinch a small section of the overhang and fold it in to the centre. Fold the next section in so it overlaps the first, and keep going round, one pleat at a time, until the end is closed.',
        'Fold every pleat the same way round, like a fan, and hold the first ones down with a thumb.')
      add('cap', 'Pleat the other end',
        'Turn it round and pleat the other end the same way. Put a sticker or tape over the centre of each end, where the pleats meet.',
        'Press the pleats flat before you stick them down.')
      add('check', 'Check it all round',
        'Turn the gift round and press down any loose pleats or edges.',
        'Tissue or thin paper pleats more neatly than thick foil paper.')
      break
    case 'bottle':
      patternDown()
      add('place', `Place ${name}`,
        `Lay the bottle on its side across the middle, with its base ${m(l.base)} from the near edge. The longer end of paper goes past the neck.`,
        'Check that the paper reaches past the top of the neck before you roll it.')
      roll()
      add('pleat', 'Pleat the base',
        'At the base, fold a small section of the overhang in toward the centre. Keep folding the next section over it all the way round, then tape where the pleats meet.',
        'Pleat it tight: the bottle will stand on this end.')
      add('neck', 'Stand it up and gather the neck',
        'Stand the bottle on its pleated base. Squeeze the paper in around the neck, bunching it evenly all the way round.',
        'Hold the bunch with one hand while you reach for the ribbon.')
      add('bow', 'Tie the ribbon',
        'Tie ribbon tightly around the bunched paper at the neck, then fluff out the paper above it.',
        'Double-knot the ribbon. Lift the bottle by its body, not the bow.')
      break
    case 'ball':
      if (l.style === 'candy') {
        patternDown()
        add('place', `Place ${name}`,
          'Set the ball in the middle of the paper, with the same amount of paper past it on both ends.',
          `Each end needs a ${m(l.tail)} tail past the ball to twist and tie.`)
        roll()
        add('gather', 'Twist and tie the first end',
          'At the end facing you, gather the paper in against the ball and twist it once. Tie it with ribbon just past the ball.',
          'Keep a little slack in the twist so the paper does not tear.')
        add('tie', 'Twist and tie the other end',
          'Turn the ball round and do the same at the other end, so it looks like a wrapped sweet.',
          'Pull both ribbons equally tight so the ball sits in the middle.')
        add('fan', 'Fan the ends',
          'Fan out the paper past each ribbon and straighten the bows.',
          'Tissue paper or fabric works better than stiff wrapping paper for round gifts.')
      } else {
        add('place', `Place ${name}`,
          'Lay the square pattern side down and set the ball in the middle.',
          `Each edge is ${m(o.around)} long. The paper reaches the top of the ball from every side.`)
        add('lift', 'Bring the paper up',
          'Lift the middle of each edge up to the top of the ball, then bring the corners up between them.',
          'Let the paper fold where it wants to. You will tidy the folds next.')
        add('gather', 'Gather the top',
          'Gather the paper above the ball, pinching the folds so they wrap evenly around it.',
          'Work around the ball, smoothing each fold down toward the bottom.')
        add('tie', 'Twist and tie',
          'Twist the gathered paper once and tie it tightly with ribbon.',
          'Double-knot the ribbon close to the ball.')
        add('fan', 'Fan the top',
          'Fan out the paper above the ribbon and fluff the bow.',
          'Tissue paper or fabric works better than stiff wrapping paper for round gifts.')
      }
      break
  }
  return list
}
