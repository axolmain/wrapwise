// Geometry checks on the 3D wrapping rigs: does the folded paper cover the
// whole gift, and is any of it stretched compared with the flat sheet?
//
// Everything here works on a rig built by `bareRig` (no renderer), in the
// rig's own units (`rig.s` units per centimetre) and in the rig's `frame`:
// x across the piece, y up from the table, z along it.
//
// - Gift: the exact shape and size the piece was planned for, as points
//   scattered evenly over its surface, each with its outward normal.
// - Coverage: from each point a ray goes out along the normal; every sheet of
//   paper it crosses within `reach` is a layer. A point with no layer is
//   "buried" if the paper passes just beneath it (the rig cut a corner
//   through the gift) and a gap otherwise. Some gaps are known: places where
//   a rig draws tied paper as an open tube (`knownOpenings`).
// - Stretch: each edge of each paper triangle, folded, against the same edge
//   on the flat sheet. Paper cannot get longer. It can get shorter only where
//   it is gathered or pleated (the "bunched" areas).

import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { WrapOption } from './sizing';
import { bareRig, type BareRig } from './wrap3d';

/** A point on the gift's surface and the way out from it, in the rig's frame. */
export interface Sample { p: THREE.Vector3; n: THREE.Vector3; part: string }

/** A seeded random number generator (mulberry32), so runs can be repeated. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- the gift ----------

/**
 * The bottle's outline, as the rig draws it (bottleRig in wrap3d.ts: keep the
 * two in step): radius at distance `a` from the base. Body to 58% of the
 * height, shoulder to 74%, then a neck 36% as wide.
 */
export function bottleRadius(R: number, h: number, a: number): number {
  const aS = h * 0.58, aN = h * 0.74, Rn = R * 0.36;
  const u = Math.min(1, Math.max(0, (a - aS) / (aN - aS)));
  return Rn + (R - Rn) * (1 - u * u * (3 - 2 * u));
}

interface Part { name: string; area: number; at(u: number, v: number): { p: THREE.Vector3; n: THREE.Vector3 } }

/**
 * The gift a piece was planned for, at its exact size, resting on the table
 * where the rig sets it down. `scale` shrinks the cross-section about the
 * resting point (1 = exact), for rigs that draw the gift a touch small.
 */
function giftParts(o: WrapOption, s: number, scale = 1): Part[] {
  const l = o.layout;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const TAU = Math.PI * 2;
  /** A disc of radius r at height z, facing along ±z, centred on an axis at height yc. */
  const disc = (name: string, r: number, yc: number, z: number, sign: number): Part => ({
    name, area: Math.PI * r * r,
    at: (u, w) => {
      const q = r * Math.sqrt(u), f = TAU * w;
      return { p: v(q * Math.cos(f), yc + q * Math.sin(f), z), n: v(0, 0, sign) };
    },
  });
  if (l.kind === 'box') {
    const a = l.a * s * scale, b = l.b * s * scale, c = l.c * s;
    const face = (name: string, area: number, at: (u: number, w: number) => THREE.Vector3, n: THREE.Vector3): Part =>
      ({ name, area, at: (u, w) => ({ p: at(u - 0.5, w - 0.5), n: n.clone() }) });
    return [
      face('bottom', a * c, (u, w) => v(u * a, 0, w * c), v(0, -1, 0)),
      face('top', a * c, (u, w) => v(u * a, b, w * c), v(0, 1, 0)),
      face('left', b * c, (u, w) => v(-a / 2, (u + 0.5) * b, w * c), v(-1, 0, 0)),
      face('right', b * c, (u, w) => v(a / 2, (u + 0.5) * b, w * c), v(1, 0, 0)),
      face('front end', a * b, (u, w) => v(u * a, (w + 0.5) * b, c / 2), v(0, 0, 1)),
      face('back end', a * b, (u, w) => v(u * a, (w + 0.5) * b, -c / 2), v(0, 0, -1)),
    ];
  }
  if (l.kind === 'cylinder') {
    const R = (l.d * s * scale) / 2, h = l.h * s;
    return [
      {
        name: 'side', area: TAU * R * h,
        at: (u, w) => {
          const f = TAU * u, n = v(Math.sin(f), -Math.cos(f), 0);
          return { p: v(R * n.x, R + R * n.y, (w - 0.5) * h), n };
        },
      },
      disc('front end', R, R, h / 2, 1),
      disc('back end', R, R, -h / 2, -1),
    ];
  }
  if (l.kind === 'ball') {
    const R = (l.d * s * scale) / 2;
    return [{
      name: 'ball', area: 2 * TAU * R * R,
      at: (u, w) => {
        // Even over the sphere: height is uniform (Archimedes).
        const y = 2 * u - 1, q = Math.sqrt(1 - y * y), f = TAU * w;
        const n = v(q * Math.cos(f), y, q * Math.sin(f));
        return { p: n.clone().multiplyScalar(R).setY(R + R * y), n };
      },
    }];
  }
  // Bottle: lying along z, base at z = h/2, top at z = -h/2.
  const R = (l.d * s * scale) / 2, h = l.h * s;
  const rad = (a: number) => bottleRadius(R, h, a);
  // The side, as thin bands, each weighted by its own area.
  const BANDS = 400;
  const cum: number[] = [0];
  for (let i = 0; i < BANDS; i++) {
    const a0 = (h * i) / BANDS, a1 = (h * (i + 1)) / BANDS;
    const slant = Math.hypot(a1 - a0, rad(a1) - rad(a0));
    cum.push(cum[i] + Math.PI * (rad(a0) + rad(a1)) * slant);
  }
  return [
    {
      name: 'side', area: cum[BANDS],
      at: (u, w) => {
        const t = u * cum[BANDS];
        let i = 0;
        while (i < BANDS - 1 && cum[i + 1] < t) i++;
        const a = (h * (i + (t - cum[i]) / Math.max(1e-12, cum[i + 1] - cum[i]))) / BANDS;
        const r = rad(a), da = h * 1e-4, slope = (rad(a + da) - rad(a - da)) / (2 * da);
        const f = TAU * w;
        // Outward, leaning towards the top where the bottle narrows.
        const n = v(Math.sin(f), -Math.cos(f), slope).normalize();
        return { p: v(r * Math.sin(f), R - r * Math.cos(f), h / 2 - a), n };
      },
    },
    disc('base', R, R, h / 2, 1),
    disc('top', rad(h), R, -h / 2, -1),
  ];
}

/** Scatter `count` points evenly over the gift's surface. */
export function giftSamples(o: WrapOption, s: number, count: number, rand: () => number, scale = 1): Sample[] {
  const parts = giftParts(o, s, scale);
  const total = parts.reduce((sum, p) => sum + p.area, 0);
  const out: Sample[] = [];
  for (let i = 0; i < count; i++) {
    let t = rand() * total;
    let part = parts[parts.length - 1];
    for (const p of parts) { if (t < p.area) { part = p; break; } t -= p.area; }
    out.push({ ...part.at(rand(), rand()), part: part.name });
  }
  return out;
}

/** Half the gift's smallest width, in rig units: what "close to the gift" is measured against. */
export function giftRadius(o: WrapOption, s: number): number {
  const l = o.layout;
  return (l.kind === 'box' ? Math.min(l.a, l.b, l.c) : l.d) * s / 2;
}

// ---------- the paper ----------

/**
 * Every paper triangle, nine numbers each, in the coordinates of `space`
 * (the rig's frame by default) for the pose the rig is in now.
 */
export function paperTriangles(rig: BareRig, space: THREE.Object3D = rig.frame): Float32Array {
  rig.group.updateMatrixWorld(true);
  const toSpace = space.matrixWorld.clone().invert();
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  const out: number[] = [];
  for (const mesh of rig.sheets) {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const index = mesh.geometry.index;
    m.multiplyMatrices(toSpace, mesh.matrixWorld);
    const n = index ? index.count : pos.count;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m);
      out.push(p.x, p.y, p.z);
    }
  }
  return Float32Array.from(out);
}

// ---------- coverage ----------

export interface CoverageOptions {
  /** How far inside the surface each ray starts, so paper lying right on (or a hair inside) the gift counts. */
  inset: number;
  /** How far out from the surface paper still counts as covering the point. */
  reach: number;
  /** Crossings closer together than this are one layer (panels overlap their neighbours a hair). */
  merge?: number;
  /** How far beneath the surface to look for paper when there is none above it. Default: none. */
  depth?: number;
}

export interface Coverage {
  samples: Sample[];
  /** Paper layers over each sample. */
  layers: Uint8Array;
  /** Fraction of samples under at least one layer, 0 to 1. */
  covered: number;
  /** Samples under no layer: `buried` and `gaps` together. */
  uncovered: Sample[];
  /** Uncovered, but the paper passes beneath the surface there, within `depth`. */
  buried: Sample[];
  /** Uncovered, with no paper above or just beneath. */
  gaps: Sample[];
  /** The deepest the paper is beneath any buried point. */
  maxBuried: number;
  maxLayers: number;
  /** The furthest any covered point's first layer is from the surface (negative: inside it). */
  maxGap: number;
}

/** Count the paper layers over each sample point. `triangles` and the samples share one frame. */
export function coverage(triangles: Float32Array, samples: Sample[], opts: CoverageOptions): Coverage {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(triangles, 3));
  const bvh = new MeshBVH(geo);
  const ray = new THREE.Ray();
  const merge = opts.merge ?? 5e-4;
  const layers = new Uint8Array(samples.length);
  const uncovered: Sample[] = [], buried: Sample[] = [], gaps: Sample[] = [];
  let maxLayers = 0, maxGap = -Infinity, maxBuried = 0;
  samples.forEach((smp, i) => {
    ray.origin.copy(smp.p).addScaledVector(smp.n, -opts.inset);
    ray.direction.copy(smp.n);
    const hits = bvh.raycast(ray, THREE.DoubleSide, 0, opts.inset + opts.reach)
      .map((h) => h.distance).sort((a, b) => a - b);
    let count = 0, lastHit = -Infinity;
    for (const d of hits) if (d - lastHit > merge) { count++; lastHit = d; }
    layers[i] = Math.min(255, count);
    if (!count) {
      uncovered.push(smp);
      let under: number | undefined;
      if (opts.depth) {
        ray.origin.copy(smp.p);
        ray.direction.copy(smp.n).negate();
        under = bvh.raycastFirst(ray, THREE.DoubleSide, 0, opts.depth)?.distance;
      }
      if (under === undefined) gaps.push(smp);
      else { buried.push(smp); maxBuried = Math.max(maxBuried, under); }
    } else maxGap = Math.max(maxGap, hits[0] - opts.inset);
    maxLayers = Math.max(maxLayers, count);
  });
  geo.dispose();
  return { samples, layers, covered: samples.length ? 1 - uncovered.length / samples.length : 1, uncovered, buried, gaps, maxBuried, maxLayers, maxGap };
}

// ---------- stretch ----------

/** Where on the flat sheet (rig units; x across, z along) paper may end up shorter: gathered or pleated. */
export type Bunched = (x: number, z: number) => boolean;

export interface Edge {
  /** Folded length over flat length. */
  ratio: number;
  /** Middle of the edge on the flat sheet, in rig units. */
  x: number;
  z: number;
}

export interface Stretch {
  /** The most any edge got longer, as a fraction (0.01 = 1%). Paper cannot do this anywhere. */
  stretch: number;
  /** The same, counting only the flat (not bunched) parts. */
  stretchFlat: number;
  /** The most any edge outside the bunched areas got shorter, as a fraction. */
  shrinkFlat: number;
  /** The most any edge got shorter anywhere (expected where the paper is gathered). */
  shrink: number;
  worst: { stretch: Edge; shrinkFlat: Edge };
}

/**
 * Compare each folded triangle's edges with the same edges on the flat
 * sheet. Both arrays hold the same triangles in the same order; `flat` is in
 * the paper's own coordinates (y = 0). `only` picks the edges to look at, by
 * where their middle is on the flat sheet.
 */
export function stretch(
  flat: Float32Array, folded: Float32Array, bunched: Bunched = () => false, only: Bunched = () => true,
): Stretch {
  const none: Edge = { ratio: 1, x: 0, z: 0 };
  const res: Stretch = { stretch: 0, stretchFlat: 0, shrinkFlat: 0, shrink: 0, worst: { stretch: none, shrinkFlat: none } };
  const len = (a: Float32Array, i: number, j: number) => Math.hypot(a[i] - a[j], a[i + 1] - a[j + 1], a[i + 2] - a[j + 2]);
  for (let t = 0; t < flat.length; t += 9) {
    for (let e = 0; e < 3; e++) {
      const i = t + e * 3, j = t + ((e + 1) % 3) * 3;
      const l0 = len(flat, i, j);
      // Slivers shorter than this are rounding, not paper.
      if (l0 < 1e-4) continue;
      const ratio = len(folded, i, j) / l0;
      const edge: Edge = { ratio, x: (flat[i] + flat[j]) / 2, z: (flat[i + 2] + flat[j + 2]) / 2 };
      if (!only(edge.x, edge.z)) continue;
      const loose = bunched(edge.x, edge.z);
      if (ratio - 1 > res.stretch) { res.stretch = ratio - 1; res.worst.stretch = edge; }
      if (!loose && ratio - 1 > res.stretchFlat) res.stretchFlat = ratio - 1;
      if (1 - ratio > res.shrink) res.shrink = 1 - ratio;
      if (!loose && 1 - ratio > res.shrinkFlat) { res.shrinkFlat = 1 - ratio; res.worst.shrinkFlat = edge; }
    }
  }
  return res;
}

/**
 * The parts of each shape's sheet that are gathered or pleated, where the
 * paper is allowed to end up shorter than it was flat.
 * - Box and tube: none. Every fold is a crease between rigid panels.
 * - Gathered ball: all but the patch the ball rests on. A flat sheet cannot
 *   follow a sphere without puckering, more and more towards the top.
 * - Candy ball: all but the band around the middle.
 * - Bottle: the pleated base, and from the shoulder up.
 * The edge of each area is moved out by a row of the sheet's mesh, so the
 * triangles that straddle it count as bunched.
 */
export function bunchedAreas(o: WrapOption, s: number): Bunched {
  const l = o.layout;
  if (l.kind === 'box' || l.kind === 'cylinder') return () => false;
  const R = (l.d * s) / 2;
  if (l.kind === 'ball') {
    // Within 0.2 rad of the resting point (or the middle band) a sphere takes up under 1%.
    return l.style === 'candy' ? (_x, z) => Math.abs(z) > 0.12 * R : (x, z) => Math.hypot(x, z) > 0.2 * R;
  }
  const h = l.h * s, row = (o.along * s) / 80;
  return (_x, z) => { const a = h / 2 - z; return a < row || a > h * 0.58 - row; };
}

/**
 * A known flaw in the bottle and candy rigs, kept out of the stretch check
 * and reported on its own: where the overlap starts (x = πR on the sheet)
 * the rig lifts the paper onto a slightly bigger radius without letting out
 * more of it, so the one column of triangles across that line is squashed.
 */
export function seamLift(o: WrapOption, s: number): Bunched {
  const l = o.layout;
  if (l.kind === 'box' || l.kind === 'cylinder' || (l.kind === 'ball' && l.style === 'gather')) return () => false;
  const at = (Math.PI * l.d * s) / 2, near = (o.around * s) / 100;
  return (x) => Math.abs(x - at) < near;
}

// ---------- known openings ----------

/**
 * Places where a rig leaves the gift bare by the way it is drawn, not
 * because the piece is too small. Returns the opening's name for a sample
 * point inside one, or null.
 * - Gathered ball, "throat": the tuft is drawn as an open tube pinched to a
 *   tenth of the ball's radius, so the very top of the ball shows through it.
 *   Real gathered paper closes on itself.
 * - Candy ball, "throat": the same at each pole, where the twist is drawn as
 *   a tube 0.14 of the radius wide.
 * - Bottle, "top": the paper is tied round the neck and fans out above it as
 *   an open funnel, so the cap shows from straight above.
 * - Bottle, "base centre": the pleats stop 5% of the radius short of the
 *   middle of the base.
 * - Tube, "rim": the roll is drawn with 25 flat sides and the same distance
 *   around, so its flats sit half a percent inside the true circle. The ends
 *   are cut to that outline and miss the outermost sliver of the round end.
 */
export function knownOpenings(o: WrapOption, s: number, eps: number): (smp: Sample) => string | null {
  const l = o.layout;
  if (l.kind === 'box') return () => null;
  const R = (l.d * s) / 2;
  const fromAxis = (smp: Sample) => Math.hypot(smp.p.x, smp.p.y - R);
  if (l.kind === 'ball') {
    return l.style === 'candy'
      ? (smp) => (fromAxis(smp) < 0.14 * R + 3 * eps ? 'throat' : null)
      : (smp) => (smp.n.y > Math.cos(0.11) ? 'throat' : null);
  }
  if (l.kind === 'cylinder') return (smp) => (smp.part !== 'side' && fromAxis(smp) > 0.985 * R ? 'rim' : null);
  return (smp) => (smp.part === 'top' ? 'top' : smp.part === 'base' && fromAxis(smp) < 0.05 * R + 2 * eps ? 'base centre' : null);
}

// ---------- the whole check ----------

export interface WrapCheck {
  rig: BareRig;
  coverage: Coverage;
  /** Uncovered points in each known opening, by name. */
  openings: Record<string, number>;
  /** Bare points that no known opening explains: the piece does not cover the gift there. */
  gaps: Sample[];
  /** Fraction of the samples outside the known openings that are under paper (buried ones count as not). */
  covered: number;
  /** Edge lengths, leaving out the seam column (see `seamLift`). */
  stretch: Stretch;
  /** Edge lengths in the seam column alone. */
  seam: Stretch;
}

export interface CheckOptions {
  /** Step to check, numbered as in WrapPlayer. Default: the last. */
  step?: number;
  /** Sample points on the gift. */
  points?: number;
  seed?: number;
  /** Gift cross-section scale (1 = exact). */
  scale?: number;
  /** Ray start inside the surface, as a fraction of the gift's radius. */
  inset?: number;
  /** How far out paper counts, as a fraction of the gift's radius. */
  reach?: number;
  /** How far beneath the surface paper counts as buried, as a fraction of the gift's radius. */
  depth?: number;
  /** Where the paper may end up shorter. Default: `bunchedAreas`. */
  bunched?: Bunched;
}

/** Fold a piece around its gift and measure coverage and stretch at one step. */
export function checkWrap(o: WrapOption, opts: CheckOptions = {}): WrapCheck {
  const rig = bareRig(o);
  rig.pose(0);
  const flat = paperTriangles(rig, rig.paper);
  rig.pose(opts.step ?? rig.stepCount);
  const folded = paperTriangles(rig);
  const r = giftRadius(o, rig.s);
  const samples = giftSamples(o, rig.s, opts.points ?? 4000, seeded(opts.seed ?? 1), opts.scale ?? 1);
  const cov = coverage(folded, samples, {
    inset: (opts.inset ?? 0.02) * r + rig.eps * 2,
    reach: (opts.reach ?? 2) * r + rig.eps * 6,
    depth: (opts.depth ?? 0.5) * r,
  });
  const opening = knownOpenings(o, rig.s, rig.eps);
  const openings: Record<string, number> = {};
  const gaps: Sample[] = [];
  let known = 0;
  for (const smp of cov.gaps) {
    const name = opening(smp);
    if (name) { openings[name] = (openings[name] ?? 0) + 1; known++; } else gaps.push(smp);
  }
  const rest = samples.length - known;
  const bunched = opts.bunched ?? bunchedAreas(o, rig.s);
  const seam = seamLift(o, rig.s);
  return {
    rig, coverage: cov, openings, gaps,
    covered: rest ? 1 - (gaps.length + cov.buried.length) / rest : 1,
    stretch: stretch(flat, folded, bunched, (x, z) => !seam(x, z)),
    seam: stretch(flat, folded, bunched, seam),
  };
}
