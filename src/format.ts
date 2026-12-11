import type { Unit } from './wrap';

const FRACTIONS: Record<number, string> = { 1: '⅛', 2: '¼', 3: '⅜', 4: '½', 5: '⅝', 6: '¾', 7: '⅞' };

/**
 * A length for people holding a ruler: centimetres to the nearest 0.5,
 * inches to the nearest eighth. `up` rounds up instead, for sizes to cut,
 * so a piece is never cut too small.
 */
export function fmt(value: number, unit: Unit, up = false): string {
  const round = up ? Math.ceil : Math.round;
  if (unit === 'cm') {
    const v = round(value * 2 - 1e-9) / 2;
    return `${Number.isInteger(v) ? v : v.toFixed(1)} cm`;
  }
  const eighths = round(value * 8 - 1e-9);
  const whole = Math.floor(eighths / 8);
  const frac = eighths % 8;
  // Reduce 2/8 → ¼ etc. through the lookup table.
  const fracText = frac ? FRACTIONS[frac] : '';
  if (!whole && fracText) return `${fracText} in`;
  return `${whole}${fracText ? ' ' + fracText : ''} in`;
}

export function fmtSize(w: number, h: number, unit: Unit, up = false): string {
  return `${fmt(w, unit, up).replace(/ (cm|in)$/, '')} × ${fmt(h, unit, up)}`;
}

export function fmtArea(a: number, unit: Unit): string {
  if (unit === 'cm') return a >= 10000 ? `${(a / 10000).toFixed(2)} m²` : `${Math.round(a)} cm²`;
  return a >= 144 ? `${(a / 144).toFixed(1)} sq ft` : `${Math.round(a)} sq in`;
}

export const CM_PER_IN = 2.54;

export function convert(value: number, from: Unit, to: Unit): number {
  if (from === to) return value;
  return from === 'in' ? value * CM_PER_IN : value / CM_PER_IN;
}
