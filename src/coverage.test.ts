// Does the folded paper in each 3D rig cover its gift, and is any of it
// stretched? Random gift sizes, in both units, through the same sizing the
// planner uses. See coverage.ts for how the check works.
//
// What holds, at the last step, for every piece tried:
// - No gaps, apart from the known openings (`knownOpenings`): the tied
//   throats, the bottle's open top and base centre, the tube's faceted rim.
// - Box and tube: no edge of the paper changes length at all.
// - Balls and bottle: the parts that lie flat on the gift keep their length
//   to 1%; the gathered parts are checked under "known limitations" below.

import { describe, expect, it } from 'vitest';
import { checkWrap, giftRadius, seeded, type WrapCheck } from './coverage';
import { paperFor, type Gift, type Shape, type Unit } from './model';
import { paperOptions } from './planner';
import type { BallStyle, WrapOption } from './sizing';

const SIZES = 8;
const POINTS = 3000;
const units: Unit[] = ['cm', 'in'];

const gift = (shape: Shape, dims: Partial<Gift>, ballStyle?: BallStyle): Gift =>
  ({ id: 'g', name: 'g', shape, length: 0, width: 0, height: 0, diameter: 0, ballStyle, ...dims });

/** Every way the planner would cut paper for this gift, with the unit's usual allowances. */
const options = (g: Gift, unit: Unit): WrapOption[] => paperOptions(g, paperFor(unit), unit).map((p) => p.option);

/** A random gift of each kind, to the millimetre. Bottles are at least one and a half times as tall as wide. */
function randomGift(shape: Shape, rand: () => number, style?: BallStyle): Gift {
  const r = (lo: number, hi: number) => Math.round((lo + (hi - lo) * rand()) * 10) / 10;
  if (shape === 'box') return gift(shape, { length: r(3, 60), width: r(2, 45), height: r(1, 30) });
  if (shape === 'tube') return gift(shape, { diameter: r(2, 25), length: r(3, 70) });
  if (shape === 'ball') return gift(shape, { diameter: r(2, 40) }, style);
  const d = r(3, 15);
  return gift(shape, { diameter: d, height: Math.round(d * (1.5 + 4.5 * rand()) * 10) / 10 });
}

const describePiece = (o: WrapOption, unit: Unit) =>
  `${unit} ${JSON.stringify(o.layout)} on ${o.around.toFixed(2)} x ${o.along.toFixed(2)} cm`;

interface Limits {
  /** Least share of all sample points under paper, known openings included. */
  strict: number;
  /** Most sample points where the paper cuts beneath the gift's surface, as a share. */
  buried: number;
  /** Most the flat parts may change length. `thick` is the drawn paper thickness over the gift's radius. */
  flat: (thick: number) => number;
  /** Whether no edge anywhere may change length (rigid panels only). */
  rigid: boolean;
}

const cases: { name: string; shape: Shape; style?: BallStyle; limits: Limits }[] = [
  { name: 'box', shape: 'box', limits: { strict: 1, buried: 0, flat: () => 0.01, rigid: true } },
  // The rim: see `knownOpenings`. At most 0.4% of the points.
  { name: 'tube', shape: 'tube', limits: { strict: 0.99, buried: 0, flat: () => 0.01, rigid: true } },
  // The throat of the tuft: about 0.4% of the points.
  { name: 'ball, gathered', shape: 'ball', style: 'gather', limits: { strict: 0.99, buried: 0, flat: () => 0.01, rigid: false } },
  // A throat at each pole: about 1% of the points. The rig draws the paper
  // 0.012 units thick whatever the gift's size, and moves the middle band
  // out or in by that much as it gathers the ends, so on a small ball the
  // band changes length by up to twice thickness / radius (2.6% at 2 cm).
  { name: 'ball, candy', shape: 'ball', style: 'candy', limits: { strict: 0.98, buried: 0, flat: (thick) => 0.01 + 2 * thick, rigid: false } },
  // The open top is 2 to 3% of the points and the base centre 0.2%. The
  // sheet's mesh is coarse enough to cut the corner of the base on a slim
  // bottle: up to 3 points in 3000 end up just above the paper.
  { name: 'bottle', shape: 'bottle', limits: { strict: 0.95, buried: 0.002, flat: () => 0.01, rigid: false } },
];

describe('the folded paper covers the gift and is not stretched', () => {
  for (const { name, shape, style, limits } of cases) {
    it(`${name}: random sizes in cm and inches`, () => {
      const rand = seeded(20261211);
      let pieces = 0;
      for (let i = 0; i < SIZES; i++) for (const unit of units) {
        for (const o of options(randomGift(shape, rand, style), unit)) {
          const c = checkWrap(o, { points: POINTS, seed: i + 1 });
          const what = describePiece(o, unit);
          pieces++;
          expect(c.gaps.length, `gaps: ${what}`).toBe(0);
          expect(c.coverage.buried.length / POINTS, `buried: ${what}`).toBeLessThanOrEqual(limits.buried);
          expect(c.coverage.covered, `coverage: ${what}`).toBeGreaterThanOrEqual(limits.strict);
          expect(c.covered, `coverage outside known openings: ${what}`).toBeGreaterThanOrEqual(1 - limits.buried);
          const tol = limits.flat(c.rig.eps / giftRadius(o, c.rig.s));
          expect(c.stretch.stretchFlat, `stretch where the paper lies flat: ${what}`).toBeLessThan(tol);
          expect(c.stretch.shrinkFlat, `shrinkage where the paper lies flat: ${what}`).toBeLessThan(tol);
          if (limits.rigid) {
            expect(c.stretch.stretch, `stretch: ${what}`).toBeLessThan(0.01);
            expect(c.stretch.shrink, `shrinkage: ${what}`).toBeLessThan(0.01);
          }
        }
      }
      expect(pieces).toBeGreaterThanOrEqual(SIZES * units.length);
    });
  }

  it('finds the bare gift before the folds are done', () => {
    const [o] = options(gift('box', { length: 30, width: 20, height: 12 }), 'cm');
    const flat = checkWrap(o, { step: 1, points: 1000 });
    // Lying flat, the sheet covers nothing but the face the box will sit on.
    expect(flat.coverage.covered).toBeLessThan(0.5);
    expect(flat.stretch.stretch).toBeLessThan(1e-4);
    const done = checkWrap(o, { points: 1000 });
    expect(done.coverage.covered).toBe(1);
    expect(done.coverage.maxLayers).toBeGreaterThan(1);
  });
});

// Each of these states what should be true and is not yet. `it.fails` keeps
// the flaw on record: when a rig is fixed its test starts failing, and the
// `.fails` (and the looser limit above, if any) can go.
describe('known limitations of the rigs', () => {
  const first = (g: Gift, unit: Unit = 'cm'): WrapCheck => checkWrap(options(g, unit)[0], { points: POINTS });
  const ball = (style: BallStyle, diameter = 20) => first(gift('ball', { diameter }, style));
  const bottle = () => first(gift('bottle', { diameter: 8, height: 30 }));

  // Coverage. None of these is paper missing from the piece: they are places
  // the drawing leaves open. See `knownOpenings`.
  it.fails('tube: the ends reach the rim of the round end', () => {
    expect(first(gift('tube', { diameter: 10, length: 18 })).coverage.covered).toBe(1);
  });
  it.fails('gathered ball: the tuft closes over the top of the ball', () => {
    expect(ball('gather').coverage.covered).toBe(1);
  });
  it.fails('candy ball: the twists close over the poles', () => {
    expect(ball('candy').coverage.covered).toBe(1);
  });
  it.fails('bottle: the paper closes over the cap and the middle of the base', () => {
    expect(bottle().coverage.covered).toBe(1);
  });
  // The rolled sheet's overlap is drawn 2.5 paper thicknesses further out,
  // and the paper's drawn thickness does not shrink with the gift. Once the
  // overlap is under about 0.17 rig units (4.5π thicknesses) the far edge no
  // longer reaches round to the near one, and a slit opens along the seam:
  // with the usual 2.5 cm overlap, for pieces more than about 150 cm around.
  it.fails('candy ball: the seam stays shut on a very large ball', () => {
    expect(ball('candy', 60).gaps.length).toBe(0);
  });
  it.fails('bottle: the seam stays shut on a very large bottle', () => {
    expect(first(gift('bottle', { diameter: 50, height: 150 })).gaps.length).toBe(0);
  });

  // Stretch. Paper cannot get longer. Where it is gathered the rigs add
  // ripples and flares for looks, without keeping lengths: edges there come
  // out up to twice (gathered ball), 3.7 times (candy) and 9.5 times
  // (bottle) as long as on the flat sheet.
  it.fails('gathered ball: no edge gets longer in the collar and tuft', () => {
    expect(ball('gather').stretch.stretch).toBeLessThan(0.01);
  });
  it.fails('candy ball: no edge gets longer over the ends and tails', () => {
    expect(ball('candy').stretch.stretch).toBeLessThan(0.01);
  });
  it.fails('bottle: no edge gets longer over the shoulder, neck and tuft', () => {
    expect(bottle().stretch.stretch).toBeLessThan(0.01);
  });
  // See `seamLift`: one column of the sheet, where the overlap begins.
  it.fails('candy ball: the paper keeps its length where the overlap begins', () => {
    const c = ball('candy');
    expect(Math.max(c.seam.stretchFlat, c.seam.shrinkFlat)).toBeLessThan(0.01);
  });
  it.fails('bottle: the paper keeps its length where the overlap begins', () => {
    const c = bottle();
    expect(Math.max(c.seam.stretchFlat, c.seam.shrinkFlat)).toBeLessThan(0.01);
  });
});
