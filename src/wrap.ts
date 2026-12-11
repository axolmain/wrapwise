// Geometry of wrapping a single gift: how big a piece of paper each wrapping
// method needs, and how the gift sits on that piece.
//
// Every piece is described "as laid out for wrapping": `around` is the
// direction the paper goes around the gift (it ends in the taped seam) and
// `along` is the direction that sticks out past the gift's ends and gets
// folded or pleated shut.

export type Unit = 'cm' | 'in';

export type Gift =
  | { id: string; name: string; kind: 'box'; l: number; w: number; h: number }
  | { id: string; name: string; kind: 'cylinder'; d: number; h: number }
  | { id: string; name: string; kind: 'ball'; d: number };

export type GiftKind = Gift['kind'];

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
export interface BallLayout { kind: 'ball'; d: number }
export type Layout = BoxLayout | CylinderLayout | BallLayout;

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
  const side = Math.PI * gift.d + 2 * al.endExtra;
  return {
    giftId: gift.id,
    around: side,
    along: side,
    endFlap: al.endExtra,
    overlap: 0,
    layout: { kind: 'ball', d: gift.d },
  };
}

export function wrapOptions(gift: Gift, al: Allowances): WrapOption[] {
  switch (gift.kind) {
    case 'box': return boxOptions(gift, al);
    case 'cylinder': return [cylinderOption(gift, al)];
    case 'ball': return [ballOption(gift, al)];
  }
}

export function giftIsValid(g: Gift): boolean {
  const vals = g.kind === 'box' ? [g.l, g.w, g.h] : g.kind === 'cylinder' ? [g.d, g.h] : [g.d];
  return vals.every((v) => Number.isFinite(v) && v > EPS);
}

/** Surface area of the gift itself, for the "paper used vs. gift surface" figure. */
export function surfaceArea(g: Gift): number {
  switch (g.kind) {
    case 'box': return 2 * (g.l * g.w + g.w * g.h + g.l * g.h);
    case 'cylinder': return Math.PI * g.d * g.h + (Math.PI * g.d * g.d) / 2;
    case 'ball': return Math.PI * g.d * g.d;
  }
}
