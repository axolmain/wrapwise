// Laying out several wrapping pieces on one sheet (or roll) so they can be cut
// with scissors: every cut runs straight across the piece of paper it is made
// in ("guillotine" cuts). The layout keeps the used part of the paper as short
// as possible, so what is left over stays one full-width piece.
//
// Coordinates: x runs along the paper's length, y across its width.

import type { WrapOption } from './sizing';

export interface PackItem {
  giftId: string;
  options: WrapOption[];
}

export interface Placement {
  giftId: string;
  option: WrapOption;
  x: number;
  y: number;
  /** Size on the paper (x extent). */
  w: number;
  /** Size on the paper (y extent). */
  h: number;
  /** True when the piece's `around` direction runs across the paper (y). */
  rotated: boolean;
}

export interface Cut {
  x1: number; y1: number; x2: number; y2: number;
}

export interface PackResult {
  placements: Placement[];
  unplaced: string[];
  /** Cuts in an order that works with scissors: each one goes straight across the piece it is in. */
  cuts: Cut[];
  /** How much of the paper's length the pieces use. */
  usedLength: number;
}

export interface PackOptions {
  /**
   * When true, every piece keeps the same orientation on the paper, so a
   * pattern with an "up" runs the same way on every gift.
   */
  sameOrientation: boolean;
  /** Number of shuffled orders to try on top of the sorted ones. */
  tries?: number;
  /** Seed for the shuffles, so results are stable while typing. */
  seed?: number;
}

interface Rect { x: number; y: number; w: number; h: number }
type SplitRule = 'shorter' | 'longer' | 'acrossFirst' | 'alongFirst' | 'maxArea';
/** How a run picks where each piece goes. */
type FitRule = 'shortRoll' | 'lessPaper' | 'snug';
const FIT_RULES: FitRule[] = ['shortRoll', 'lessPaper', 'snug'];
const SPLIT_RULES: SplitRule[] = ['shorter', 'longer', 'acrossFirst', 'alongFirst', 'maxArea'];
const EPS = 1e-6;

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rotation modes allowed for one run: 'free' or one fixed orientation for all pieces. */
type RotationMode = 'free' | 'unrotated' | 'rotated';

function orientations(opt: WrapOption, mode: RotationMode): { w: number; h: number; rotated: boolean }[] {
  const flat = { w: opt.around, h: opt.along, rotated: false };
  const turned = { w: opt.along, h: opt.around, rotated: true };
  if (mode === 'unrotated') return [flat];
  if (mode === 'rotated') return [turned];
  return [flat, turned];
}

function split(fr: Rect, w: number, h: number, rule: SplitRule): { free: Rect[]; cuts: Cut[] } {
  const rightW = fr.w - w;
  const belowH = fr.h - h;
  let acrossFirst: boolean; // cut across the paper (constant x) first?
  switch (rule) {
    case 'acrossFirst': acrossFirst = true; break;
    case 'alongFirst': acrossFirst = false; break;
    case 'shorter': acrossFirst = rightW < belowH; break;
    case 'longer': acrossFirst = rightW >= belowH; break;
    case 'maxArea': acrossFirst = rightW * fr.h >= belowH * fr.w; break;
  }
  const free: Rect[] = [];
  const cuts: Cut[] = [];
  const xCut = fr.x + w;
  const yCut = fr.y + h;
  if (acrossFirst) {
    if (rightW > EPS) {
      cuts.push({ x1: xCut, y1: fr.y, x2: xCut, y2: fr.y + fr.h });
      free.push({ x: xCut, y: fr.y, w: rightW, h: fr.h });
    }
    if (belowH > EPS) {
      cuts.push({ x1: fr.x, y1: yCut, x2: xCut, y2: yCut });
      free.push({ x: fr.x, y: yCut, w, h: belowH });
    }
  } else {
    if (belowH > EPS) {
      cuts.push({ x1: fr.x, y1: yCut, x2: fr.x + fr.w, y2: yCut });
      free.push({ x: fr.x, y: yCut, w: fr.w, h: belowH });
    }
    if (rightW > EPS) {
      cuts.push({ x1: xCut, y1: fr.y, x2: xCut, y2: yCut });
      free.push({ x: xCut, y: fr.y, w: rightW, h });
    }
  }
  return { free, cuts };
}

function greedy(
  order: PackItem[], length: number, width: number, rule: SplitRule, mode: RotationMode, fit: FitRule,
  /** Optional: for each gift, the one option and orientation to try first. */
  prefer?: Map<string, { opt: WrapOption; rotated: boolean }>,
): PackResult {
  let free: Rect[] = [{ x: 0, y: 0, w: length, h: width }];
  const placements: Placement[] = [];
  const unplaced: string[] = [];
  const cuts: Cut[] = [];

  for (const item of order) {
    let best: { fi: number; opt: WrapOption; w: number; h: number; rotated: boolean; s: number[] } | null = null;
    const pref = prefer?.get(item.giftId);
    const search = (onlyPreferred: boolean) => free.forEach((fr, fi) => {
      for (const opt of item.options) {
        if (onlyPreferred && opt !== pref!.opt) continue;
        for (const o of orientations(opt, mode)) {
          if (onlyPreferred && o.rotated !== pref!.rotated) continue;
          if (o.w > fr.w + EPS || o.h > fr.h + EPS) continue;
          const extent = fr.x + o.w;
          const area = o.w * o.h;
          const snug = Math.min(fr.w - o.w, fr.h - o.h);
          const s = fit === 'shortRoll' ? [extent, area, snug, fr.y]
            : fit === 'lessPaper' ? [area, fr.x, snug, fr.y]
            : [fr.x, snug, area, fr.y];
          if (!best || lexLess(s, best.s)) best = { fi, opt, ...o, s };
        }
      }
    });
    if (pref) search(true);
    if (!best) search(false);
    if (!best) { unplaced.push(item.giftId); continue; }
    const b = best as { fi: number; opt: WrapOption; w: number; h: number; rotated: boolean };
    const fr = free[b.fi];
    placements.push({ giftId: item.giftId, option: b.opt, x: fr.x, y: fr.y, w: b.w, h: b.h, rotated: b.rotated });
    const s = split(fr, b.w, b.h, rule);
    cuts.push(...s.cuts);
    free = [...free.slice(0, b.fi), ...s.free, ...free.slice(b.fi + 1)];
  }

  const usedLength = placements.reduce((m, p) => Math.max(m, p.x + p.w), 0);
  return { placements, unplaced, cuts: tidyCuts(cuts, usedLength, length, width), usedLength };
}

/**
 * Start with one cut across the whole paper at the used length (taking the
 * piece off the roll), then trim every later cut to that piece.
 */
function tidyCuts(cuts: Cut[], usedLength: number, length: number, width: number): Cut[] {
  const out: Cut[] = [];
  if (usedLength > EPS && usedLength < length - EPS) {
    out.push({ x1: usedLength, y1: 0, x2: usedLength, y2: width });
  }
  for (const c of cuts) {
    const x1 = Math.min(c.x1, usedLength);
    const x2 = Math.min(c.x2, usedLength);
    if (c.x1 === c.x2) {
      if (c.x1 >= usedLength - EPS) continue; // beyond, or same as, the first cut
    } else if (x2 - x1 < EPS) continue;
    out.push({ x1, y1: c.y1, x2, y2: c.y2 });
  }
  return out;
}

function lexLess(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i] - EPS) return true;
    if (a[i] > b[i] + EPS) return false;
  }
  return false;
}

function resultScore(r: PackResult): number[] {
  const paper = r.placements.reduce((s, p) => s + p.w * p.h, 0);
  return [r.unplaced.length, r.usedLength, paper, r.cuts.length];
}

/**
 * Best layout found over several orders, split rules and orientations.
 * Small inputs (a handful of gifts) are covered well by this search.
 */
export function pack(items: PackItem[], length: number, width: number, opts: PackOptions): PackResult {
  const empty: PackResult = { placements: [], unplaced: items.map((i) => i.giftId), cuts: [], usedLength: 0 };
  if (!(length > EPS && width > EPS)) return empty;

  const minArea = (i: PackItem) => Math.min(...i.options.map((o) => o.around * o.along));
  const maxSide = (i: PackItem) => Math.max(...i.options.map((o) => Math.min(o.around, o.along)));
  const orders: PackItem[][] = [
    [...items].sort((a, b) => minArea(b) - minArea(a)),
    [...items].sort((a, b) => maxSide(b) - maxSide(a)),
    [...items],
  ];
  const rand = mulberry32(opts.seed ?? 42);
  const tries = opts.tries ?? Math.min(200, 30 * items.length);
  for (let t = 0; t < tries && items.length > 1; t++) {
    const o = [...items];
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [o[i], o[j]] = [o[j], o[i]];
    }
    orders.push(o);
  }

  const modes: RotationMode[] = opts.sameOrientation ? ['unrotated', 'rotated'] : ['free'];
  let best: PackResult | null = null;
  const consider = (r: PackResult) => {
    if (!best || lexLess(resultScore(r), resultScore(best))) best = r;
  };
  for (const order of orders) {
    for (const rule of SPLIT_RULES) {
      for (const mode of modes) {
        for (const fit of FIT_RULES) {
          consider(greedy(order, length, width, rule, mode, fit));
        }
      }
    }
  }

  // Greedy choices can block a better layout (a narrow strip first, when two
  // wider pieces would have fit side by side). Also try fixed choices of
  // option and orientation for each gift, picked at random.
  for (let t = 0; t < tries; t++) {
    const mode = modes[t % modes.length];
    const prefer = new Map<string, { opt: WrapOption; rotated: boolean }>();
    for (const item of items) {
      const cands = item.options.flatMap((opt) => orientations(opt, mode).map((o) => ({ opt, rotated: o.rotated })));
      prefer.set(item.giftId, cands[Math.floor(rand() * cands.length)]);
    }
    const order = orders[t % orders.length];
    const rule = SPLIT_RULES[t % SPLIT_RULES.length];
    consider(greedy(order, length, width, rule, mode, 'shortRoll', prefer));
  }
  return best ?? empty;
}

/** The smallest option for a gift when it has the paper to itself, ignoring the paper size. */
export function smallestOption(options: WrapOption[]): WrapOption {
  return options.reduce((m, o) => (o.around * o.along < m.around * m.along ? o : m));
}

/** Does this option fit on the paper in either orientation? */
export function fitsAlone(opt: WrapOption, length: number, width: number): boolean {
  return (opt.around <= length + EPS && opt.along <= width + EPS) ||
    (opt.along <= length + EPS && opt.around <= width + EPS);
}
