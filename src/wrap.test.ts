import { describe, expect, it } from 'vitest';
import { ballOption, boxOptions, cylinderOption } from './wrap';
import { fitsAlone, pack } from './pack';
import { fmt } from './format';

const al = { overlap: 2, endExtra: 1 };

describe('box', () => {
  it('goes around the perimeter plus overlap, and half the end height past each end', () => {
    const [best] = boxOptions({ id: 'a', name: '', kind: 'box', l: 30, w: 20, h: 10 }, al);
    // Smallest piece: around 20 & 10 faces, length 30, ends fold over the 10-tall end.
    expect(best.layout).toEqual({ kind: 'box', a: 20, b: 10, c: 30 });
    expect(best.around).toBeCloseTo(2 * (20 + 10) + 2);
    expect(best.along).toBeCloseTo(30 + 10 + 2);
    expect(best.endFlap).toBeCloseTo(6);
  });

  it('gives one option for a cube', () => {
    expect(boxOptions({ id: 'c', name: '', kind: 'box', l: 10, w: 10, h: 10 }, al)).toHaveLength(1);
  });

  it('lists options smallest area first', () => {
    const opts = boxOptions({ id: 'a', name: '', kind: 'box', l: 30, w: 20, h: 5 }, al);
    for (let i = 1; i < opts.length; i++) {
      expect(opts[i].around * opts[i].along).toBeGreaterThanOrEqual(opts[i - 1].around * opts[i - 1].along);
    }
  });
});

describe('cylinder and ball', () => {
  it('rolls a cylinder around its circumference and pleats half the diameter at each end', () => {
    const o = cylinderOption({ id: 'c', name: '', kind: 'cylinder', d: 10, h: 30 }, al);
    expect(o.around).toBeCloseTo(Math.PI * 10 + 2);
    expect(o.along).toBeCloseTo(30 + 10 + 2);
  });

  it('gives a ball a square of side πd', () => {
    const o = ballOption({ id: 'b', name: '', kind: 'ball', d: 10 }, { overlap: 2, endExtra: 0 });
    expect(o.around).toBeCloseTo(Math.PI * 10);
    expect(o.along).toBeCloseTo(o.around);
  });
});

describe('pack', () => {
  const box = (id: string, l: number, w: number, h: number) =>
    ({ giftId: id, options: boxOptions({ id, name: id, kind: 'box', l, w, h }, al) });

  it('places one gift at the start of the roll and cuts it off', () => {
    const r = pack([box('a', 30, 20, 10)], 300, 75, { sameOrientation: false });
    expect(r.unplaced).toEqual([]);
    expect(r.placements).toHaveLength(1);
    const p = r.placements[0];
    expect(p.x).toBe(0);
    // Uses the short side of the piece along the roll.
    expect(r.usedLength).toBeCloseTo(Math.min(p.option.around, p.option.along));
    expect(r.cuts[0]).toEqual({ x1: r.usedLength, y1: 0, x2: r.usedLength, y2: 75 });
  });

  it('never overlaps pieces and keeps them on the paper', () => {
    const items = [box('a', 30, 20, 10), box('b', 15, 15, 15), box('c', 25, 8, 4), box('d', 10, 10, 30)];
    const r = pack(items, 400, 75, { sameOrientation: false });
    expect(r.unplaced).toEqual([]);
    for (const p of r.placements) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(400 + 1e-6);
      expect(p.y + p.h).toBeLessThanOrEqual(75 + 1e-6);
    }
    for (let i = 0; i < r.placements.length; i++) {
      for (let j = i + 1; j < r.placements.length; j++) {
        const a = r.placements[i], b = r.placements[j];
        const overlap = a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
        expect(overlap).toBe(false);
      }
    }
  });

  it('packs two gifts side by side across the width when they fit', () => {
    // Each piece is 62 × 42 at its smallest; a 90-wide roll fits two 42-wide strips.
    const r = pack([box('a', 30, 20, 10), box('b', 30, 20, 10)], 300, 90, { sameOrientation: false });
    expect(r.usedLength).toBeCloseTo(62);
  });

  it('reports gifts that do not fit', () => {
    const r = pack([box('big', 100, 80, 60)], 200, 75, { sameOrientation: false });
    expect(r.unplaced).toEqual(['big']);
  });

  it('keeps every piece the same way round when asked', () => {
    const items = [box('a', 30, 20, 10), box('b', 40, 5, 5), box('c', 12, 12, 12)];
    const r = pack(items, 400, 75, { sameOrientation: true });
    const rot = new Set(r.placements.map((p) => p.rotated));
    expect(rot.size).toBe(1);
  });

  it('checks fit in either orientation', () => {
    const [o] = boxOptions({ id: 'a', name: '', kind: 'box', l: 30, w: 20, h: 10 }, al);
    expect(fitsAlone(o, 42, 62)).toBe(true);
    expect(fitsAlone(o, 41, 62)).toBe(false);
  });
});

describe('fmt', () => {
  it('rounds cm to halves and inches to eighths', () => {
    expect(fmt(12.26, 'cm')).toBe('12.5 cm');
    expect(fmt(12.24, 'cm')).toBe('12 cm');
    expect(fmt(10.375, 'in')).toBe('10 ⅜ in');
    expect(fmt(0.5, 'in')).toBe('½ in');
    expect(fmt(4, 'in')).toBe('4 in');
  });

  it('rounds sizes to cut up', () => {
    expect(fmt(12.01, 'cm', true)).toBe('12.5 cm');
    expect(fmt(10.01, 'in', true)).toBe('10 ⅛ in');
    expect(fmt(10, 'in', true)).toBe('10 in');
  });
});
