// Geometry of wrapping a single gift: how big a piece of paper each wrapping
// method needs, and how the gift sits on that piece.
//
// All lengths are in centimetres.
//
// Every piece is described "as laid out for wrapping": `around` is the
// direction the paper goes around the gift (it ends in the taped seam) and
// `along` is the direction that sticks out past the gift's ends and gets
// folded or pleated shut.

export type Unit = 'cm' | 'in';

export type Gift =
  | { id: string; name: string; kind: 'box'; l: number; w: number; h: number }
  | { id: string; name: string; kind: 'cylinder'; d: number; h: number }
  | { id: string; name: string; kind: 'ball'; d: number; style?: BallStyle }
  | { id: string; name: string; kind: 'bottle'; d: number; h: number };

export type GiftKind = Gift['kind'];

/**
 * Two ways to wrap a ball:
 * - `gather`: set it in the middle of a square, bring the paper up all round
 *   and tie it at the top, like a pouch.
 * - `candy`: roll it in a tube of paper and tie off both ends, like a sweet.
 */
export type BallStyle = 'gather' | 'candy';

export interface Allowances {
  /** Extra paper past the seam so the edges overlap and can be taped. */
  overlap: number;
  /** Extra paper past the minimum on each folded end. */
  endExtra: number;
}

/**
 * How a box sits on its piece.
 * - `a`: the width of the face that lies on the paper (and the face opposite it).
 * - `b`: the height of the box in this position; the two side faces and both
 *   end faces are this tall.
 * - `c`: the length of the box, running in the `along` direction.
 */
export interface BoxLayout { kind: 'box'; a: number; b: number; c: number }
export interface CylinderLayout { kind: 'cylinder'; d: number; h: number }
/**
 * A ball. Gathered: the ball sits in the middle of a square. Candy: rolled
 * along the piece, with `tail` of paper past each pole to tie off.
 */
export type BallLayout =
  | { kind: 'ball'; style: 'gather'; d: number }
  | { kind: 'ball'; style: 'candy'; d: number; tail: number };
/**
 * A bottle lying on its side, base towards the start of the piece.
 * - `d`, `h`: diameter at the widest part and full height.
 * - `base`: paper past the base, pleated shut like a tube's end.
 * - `top`: paper past the top of the neck, gathered and tied.
 */
export interface BottleLayout { kind: 'bottle'; d: number; h: number; base: number; top: number }
export type Layout = BoxLayout | CylinderLayout | BallLayout | BottleLayout;

export interface WrapOption {
  giftId: string;
  /** Piece size in the direction that goes around the gift. */
  around: number;
  /** Piece size in the direction that covers the gift's ends. */
  along: number;
  /** How far the paper sticks out past each end of the gift. */
  endFlap: number;
  overlap: number;
  layout: Layout;
}

const EPS = 1e-6;

/**
 * Paper for a box, wrapped the usual way: around four faces with the seam in
 * the middle of one face, then each end folded shut (sides in, top down,
 * bottom up).
 *
 * Going around, the paper covers the perimeter 2(a + b) plus the overlap.
 * On each end the top and bottom flaps fold over an end face that is `b` tall,
 * so together they need at least `b`: each end gets b/2, plus the extra.
 */
export function boxOption(giftId: string, a: number, b: number, c: number, al: Allowances): WrapOption {
  const endFlap = b / 2 + al.endExtra;
  return {
    giftId,
    around: 2 * (a + b) + al.overlap,
    along: c + 2 * endFlap,
    endFlap,
    overlap: al.overlap,
    layout: { kind: 'box', a, b, c },
  };
}

/** All distinct ways to lay a box on its paper (up to 6 orientations). */
export function boxOptions(gift: Extract<Gift, { kind: 'box' }>, al: Allowances): WrapOption[] {
  const dims = [gift.l, gift.w, gift.h];
  const perms: [number, number, number][] = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  const seen = new Set<string>();
  const out: WrapOption[] = [];
  for (const [i, j, k] of perms) {
    const opt = boxOption(gift.id, dims[i], dims[j], dims[k], al);
    const key = `${opt.around.toFixed(4)}|${opt.along.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(opt);
  }
  return out.sort((x, y) => x.around * x.along - y.around * y.along);
}

/**
 * Paper for a cylinder lying on its side: rolled around the curved surface
 * (circumference πd plus overlap), then each end pleated in to the centre,
 * which needs a flap of half the diameter plus the extra.
 */
export function cylinderOption(gift: Extract<Gift, { kind: 'cylinder' }>, al: Allowances): WrapOption {
  const endFlap = gift.d / 2 + al.endExtra;
  return {
    giftId: gift.id,
    around: Math.PI * gift.d + al.overlap,
    along: gift.h + 2 * endFlap,
    endFlap,
    overlap: al.overlap,
    layout: { kind: 'cylinder', d: gift.d, h: gift.h },
  };
}

/**
 * Paper for a ball, gathered at the top and tied. The ball sits in the middle
 * of a square; the middle of each edge has to travel half the circumference
 * (πd/2) to reach the top, so the side is πd. The corners reach further and
 * become the gathered tuft. The end extra is added on every side.
 */
export function ballOption(gift: Extract<Gift, { kind: 'ball' }>, al: Allowances): WrapOption {
  if (gift.style === 'candy') return candyOption(gift, al);
  const side = Math.PI * gift.d + 2 * al.endExtra;
  return {
    giftId: gift.id,
    around: side,
    along: side,
    endFlap: al.endExtra,
    overlap: 0,
    layout: { kind: 'ball', style: 'gather', d: gift.d },
  };
}

/** Shortest tail worth tying off, in cm: less than this slips out of the ribbon. */
export const MIN_TIE_TAIL = 4;

/**
 * Paper for a ball wrapped like a sweet: rolled into a tube around its middle
 * (πd plus overlap), with the ends twisted and tied just past each pole.
 * Along the ball, the paper runs from pole to pole over the surface (πd/2),
 * then on past each pole into a tail to tie: a quarter of the diameter, at
 * least 4 cm, plus the end extra.
 */
export function candyOption(gift: Extract<Gift, { kind: 'ball' }>, al: Allowances): WrapOption {
  const tail = Math.max(gift.d / 4, MIN_TIE_TAIL) + al.endExtra;
  return {
    giftId: gift.id,
    around: Math.PI * gift.d + al.overlap,
    along: (Math.PI * gift.d) / 2 + 2 * tail,
    endFlap: tail,
    overlap: al.overlap,
    layout: { kind: 'ball', style: 'candy', d: gift.d, tail },
  };
}

/**
 * Paper for a bottle: rolled like a tube, with the base pleated shut and the
 * paper above the neck gathered and tied with ribbon.
 *
 * Wrapping guides agree on the method but not on how much paper to leave at
 * the top (from "enough to gather" to 8 in for a wine bottle). The paper
 * already covers the shoulder and neck, so the top only needs a tuft to tie
 * and fan out: one bottle width, plus the end extra. The base is pleated in
 * to the centre like a tube's end: half the width plus the extra.
 */
export function bottleOption(gift: Extract<Gift, { kind: 'bottle' }>, al: Allowances): WrapOption {
  const base = gift.d / 2 + al.endExtra;
  const top = gift.d + al.endExtra;
  return {
    giftId: gift.id,
    around: Math.PI * gift.d + al.overlap,
    along: base + gift.h + top,
    endFlap: base,
    overlap: al.overlap,
    layout: { kind: 'bottle', d: gift.d, h: gift.h, base, top },
  };
}

/**
 * Round a piece up to whole ruler steps (0.5 cm or ⅛ in), so every edge and
 * cut in the plan falls on a mark and reads the same wherever it is printed.
 * The extra goes into the overlap and the end flaps.
 */
export function snapOption(o: WrapOption, step: number): WrapOption {
  const up = (v: number) => Math.ceil(v / step - 1e-9) * step;
  return growOption(o, up(o.around), up(o.along), false)!;
}

/**
 * The same piece, cut bigger: `around` × `along` instead of its own size.
 * Extra around goes into the seam overlap; extra along into the ends (a
 * bottle's top tuft, a ball's tails). With `check`, returns null when the
 * ends would get too long to fold neatly: a box's flaps taller than its end
 * face, or a tube's pleats piling far past the middle.
 */
export function growOption(o: WrapOption, around: number, along: number, check = true): WrapOption | null {
  const ea = around - o.around, eb = along - o.along;
  if (ea < -EPS || eb < -EPS) return null;
  const l = o.layout;
  switch (l.kind) {
    case 'ball':
      if (l.style === 'gather') return { ...o, around, along, endFlap: o.endFlap + Math.max(ea, eb) / 2 };
      return { ...o, around, along, overlap: o.overlap + ea, endFlap: l.tail + eb / 2, layout: { ...l, tail: l.tail + eb / 2 } };
    case 'bottle':
      return { ...o, around, along, overlap: o.overlap + ea, layout: { ...l, top: l.top + eb } };
    case 'box':
    case 'cylinder': {
      const endFlap = o.endFlap + eb / 2;
      const most = l.kind === 'box' ? l.b : Math.max(0.75 * l.d, o.endFlap + 1);
      if (check && eb > EPS && endFlap > most + EPS) return null;
      return { ...o, around, along, overlap: o.overlap + ea, endFlap };
    }
  }
}

/** The ruler step plans are rounded to, in cm: 0.5 cm, or ⅛ in. */
export const rulerStep = (unit: Unit) => (unit === 'cm' ? 0.5 : 2.54 / 8);

export function wrapOptions(gift: Gift, al: Allowances, step = 0): WrapOption[] {
  const opts = gift.kind === 'box' ? boxOptions(gift, al)
    : gift.kind === 'cylinder' ? [cylinderOption(gift, al)]
    : gift.kind === 'bottle' ? [bottleOption(gift, al)]
    : [ballOption(gift, al)];
  return step > 0 ? opts.map((o) => snapOption(o, step)) : opts;
}

export function giftIsValid(g: Gift): boolean {
  const vals = g.kind === 'box' ? [g.l, g.w, g.h] : g.kind === 'ball' ? [g.d] : [g.d, g.h];
  return vals.every((v) => Number.isFinite(v) && v > EPS);
}

/** Surface area of the gift itself, for the "paper used vs. gift surface" figure. */
export function surfaceArea(g: Gift): number {
  switch (g.kind) {
    case 'box': return 2 * (g.l * g.w + g.w * g.h + g.l * g.h);
    case 'cylinder': return Math.PI * g.d * g.h + (Math.PI * g.d * g.d) / 2;
    case 'ball': return Math.PI * g.d * g.d;
    // Roughly a tube: the shoulder and neck are smaller, the closed base is not.
    case 'bottle': return Math.PI * g.d * g.h + (Math.PI * g.d * g.d) / 4;
  }
}
