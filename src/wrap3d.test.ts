import { describe, expect, it } from 'vitest';
import { flap } from './wrap3d';

type Poly = [number, number][];
const area = (p: Poly) => Math.abs(p.reduce((s, [x, z], i) => {
  const [x2, z2] = p[(i + 1) % p.length];
  return s + x * z2 - x2 * z;
}, 0)) / 2;
const noRepeats = (p: Poly) => p.every((q, i) => {
  const r = p[(i + p.length - 1) % p.length];
  return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-9;
});

describe('end flaps', () => {
  const cases: [string, Parameters<typeof flap>][] = [
    ['both corners, shallow', [0, 4, 1, true, true, 1]],
    ['both corners, deeper than half the width', [0, 2, 1.6, true, true, 1]],
    ['one corner', [-2, 0, 1, false, true, 1]],
    ['back end', [0, 4, 1, true, true, -1]],
    ['pleat triangle', [0, 0.5, 1.2, true, true, 1, 0.25]],
  ];
  for (const [name, args] of cases) {
    it(`${name}: the kept part and the tucks make up the whole flap`, () => {
      const f = flap(...args);
      const [x0, x1, depth] = args;
      expect(noRepeats(f.kept)).toBe(true);
      for (const t of f.tucks) expect(noRepeats(t.poly)).toBe(true);
      const total = area(f.kept) + f.tucks.reduce((s, t) => s + area(t.poly), 0);
      expect(total).toBeCloseTo((x1 - x0) * depth);
    });
  }
});
