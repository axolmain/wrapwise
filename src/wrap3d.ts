// 3D animation of wrapping one gift, one step at a time.
//
// The paper is modelled as flat panels joined by hinges (a tree of groups,
// each rotating about its edge), so every fold is a rotation. Each "channel"
// is one number the animation can move: a hinge angle, how far the gift has
// dropped, how far the scissors have cut, and so on. A step moves some
// channels to new values, each inside its own slice of the step's time.
//
// Before a hinge starts to move, a dashed "fold here" line fades in along it,
// and fades out again once the fold is done, so people can see where the
// crease goes before it happens.
//
// Step N of the animation matches step N of the written instructions in
// steps.ts.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BallLayout, BottleLayout, BoxLayout, CylinderLayout, Unit, WrapOption } from './wrap';

type Poly = [number, number][];
type Pose = Record<string, number>;

interface Move {
  ch: string;
  to: number;
  /** Start and end of this move, as fractions of the step's time. */
  a?: number;
  b?: number;
}

interface View {
  /** Degrees around the vertical axis, 0 = looking at the gift's front end. */
  az: number;
  /** Degrees above the horizon. */
  el: number;
  zoom?: number;
  /** Height to look at, when the gift is not where it started (a bottle standing up). */
  ty?: number;
}

interface StepAnim { moves: Move[]; dur: number; view: View }

interface Rig {
  group: THREE.Group;
  /** The sheet of paper, before it is flipped. */
  paper: THREE.Group;
  ch: Record<string, (v: number) => void>;
  init: Pose;
  steps: StepAnim[];
  target: THREE.Vector3;
  size: number;
  /** Dashed fold lines, by the channel whose movement they announce. */
  creases: Record<string, THREE.Material[]>;
  /** Called after channels change, for rigs that reshape geometry. */
  updates: (() => void)[];
}

interface Mats {
  inside: THREE.Material;
  outside: THREE.Material;
  gift: THREE.Material;
  accent: THREE.Material;
  tape: THREE.Material;
}

/** Lengths that depend on real-world size rather than the gift: tape, the folded-under edge. */
interface Real { hem: number; tapeLen: number; tapeWid: number }

/** How much paper lies beyond each edge of the piece and has to be cut away (0: that edge is the paper's edge). */
export interface CutSides { xMinus: number; xPlus: number; zMinus: number; zPlus: number }

const HALF = Math.PI / 2;
/** How long a fold line shows before its fold starts, in ms. */
const LEAD = 700;

// ---------- small geometry helpers ----------

function clip(poly: Poly, f: (p: [number, number]) => number): Poly {
  const out: Poly = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
    const fc = f(cur), fp = f(prev);
    const cross = (): [number, number] => {
      const t = fp / (fp - fc);
      return [prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t];
    };
    if (fc >= 0) {
      if (fp < 0 && fc > 0) out.push(cross());
      out.push(cur);
    } else if (fp > 0) out.push(cross());
  }
  // Drop repeated points: triangulation gives up on them.
  return out.filter((q, i) => {
    const r = out[(i + out.length - 1) % out.length];
    return out.length < 2 || Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-9;
  });
}

/**
 * Grow a convex polygon outward by `d`. Neighbouring panels then overlap a
 * hair instead of leaving a hairline crack between them. Because the pattern
 * is printed from the flat sheet's coordinates, the overlap is invisible.
 */
export function expand(poly: Poly, d: number): Poly {
  const n = poly.length;
  if (n < 3) return poly;
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % n];
    area2 += x1 * z2 - x2 * z1;
  }
  const sgn = area2 > 0 ? 1 : -1;
  const edge = (i: number) => {
    const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % n];
    const len = Math.hypot(x2 - x1, z2 - z1) || 1;
    const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
    return { px: x1 + sgn * uz * d, pz: z1 - sgn * ux * d, ux, uz };
  };
  return poly.map(([x, z], i) => {
    const A = edge((i + n - 1) % n), B = edge(i);
    const den = A.ux * B.uz - A.uz * B.ux;
    let nx: number, nz: number;
    if (Math.abs(den) < 1e-9) { nx = B.px; nz = B.pz; } else {
      const t = ((B.px - A.px) * B.uz - (B.pz - A.pz) * B.ux) / den;
      nx = A.px + A.ux * t; nz = A.pz + A.uz * t;
    }
    // Keep sharp corners from shooting out.
    const dist = Math.hypot(nx - x, nz - z);
    if (dist > 3 * d) { nx = x + ((nx - x) * 3 * d) / dist; nz = z + ((nz - z) * 3 * d) / dist; }
    return [nx, nz];
  });
}

const rect = (x0: number, x1: number, z0: number, z1: number): Poly => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

interface FlapSpec {
  kept: Poly;
  /** Corners that tuck under when the end is folded, with the crease each folds on. */
  tucks: { poly: Poly; p0: [number, number]; p1: [number, number] }[];
}

/**
 * An end flap sticking out `depth` past a panel edge that runs from x0 to x1.
 * Sides marked `cut` lose a corner along a crease that leans in by `slope`
 * per unit of depth (1 = 45°); that corner tucks under when the end is
 * folded, so the flat sheet is still a plain rectangle. `sign` is +1 for the
 * front end and -1 for the back.
 */
export function flap(
  x0: number, x1: number, depth: number, cutL: boolean, cutR: boolean, sign: 1 | -1, slope = 1,
): FlapSpec {
  const r = rect(x0, x1, 0, depth);
  const mid = (x0 + x1) / 2;
  const left = ([x, z]: [number, number]) => x - x0 - slope * z;
  const right = ([x, z]: [number, number]) => x1 - x - slope * z;
  let kept = r;
  if (cutL) kept = clip(kept, left);
  if (cutR) kept = clip(kept, right);
  const tucks: FlapSpec['tucks'] = [];
  if (cutL) {
    let t = clip(r, (p) => -left(p));
    if (cutR) t = clip(t, ([x]) => mid - x);
    tucks.push({ poly: t, p0: [x0, 0], p1: [x0 + slope, 1] });
  }
  if (cutR) {
    let t = clip(r, (p) => -right(p));
    if (cutL) t = clip(t, ([x]) => x - mid);
    tucks.push({ poly: t, p0: [x1, 0], p1: [x1 - slope, 1] });
  }
  const m = (pts: Poly): Poly => pts.map(([x, z]) => [x, z * sign]);
  return {
    kept: m(kept),
    tucks: tucks.map((t) => ({ poly: m(t.poly), p0: [t.p0[0], t.p0[1] * sign], p1: [t.p1[0], t.p1[1] * sign] })),
  };
}

/** A dashed texture: one dash and one gap across, repeated along a strip. */
let dashTex: THREE.CanvasTexture | null = null;
function dashTexture() {
  if (dashTex) return dashTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 4;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 38, 4);
  dashTex = new THREE.CanvasTexture(c);
  dashTex.wrapS = THREE.RepeatWrapping;
  return dashTex;
}

/**
 * A dashed line drawn as a thin flat strip (WebGL lines are only a pixel
 * wide). It lies in its parent's XZ plane from (x1, z1) to (x2, z2).
 * `trim(t)` hides the first fraction t of it, keeping the dashes in place.
 */
function dashStrip(x1: number, z1: number, x2: number, z2: number, width: number, period: number, color: string) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const map = dashTexture().clone();
  map.repeat.set(len / period, 1);
  map.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({
    color, map, alphaMap: map, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
  });
  const geo = new THREE.PlaneGeometry(len, width);
  geo.rotateX(-HALF);
  geo.translate(len / 2, 0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  const holder = new THREE.Group();
  holder.position.set(x1, 0, z1);
  holder.rotation.y = Math.atan2(-(z2 - z1), x2 - x1);
  holder.add(mesh);
  const trim = (t: number) => {
    mesh.visible = t < 0.999;
    mesh.scale.x = Math.max(1 - t, 0.001);
    mesh.position.x = t * len;
    map.repeat.x = ((1 - t) * len) / period;
    map.offset.x = (t * len) / period;
  };
  return { holder, mat, map, trim };
}

// ---------- the kit every rig is built with ----------

/**
 * Builders shared by every shape. Panels lie in their group's XZ plane: the
 * white inside faces +y (towards the gift once folded), the patterned outside
 * faces -y. A panel's `layer` lifts it off the gift a hair once folding
 * starts (the `layers` channel), so overlapping paper doesn't flicker; while
 * the sheet is flat every panel sits in one plane.
 */
function makeKit(mats: Mats, eps: number, size: number) {
  const ch: Record<string, (v: number) => void> = {};
  const creases: Record<string, THREE.Material[]> = {};
  const layered: { obj: THREE.Object3D; layer: number }[] = [];
  const tuckTo: Record<string, number> = {};
  const updates: (() => void)[] = [];

  ch.layers = (f) => { for (const { obj, layer } of layered) obj.position.y = -layer * eps * f; };

  const panel = (parent: THREE.Object3D, poly: Poly, layer: number, m: Pick<Mats, 'inside' | 'outside'> = mats) => {
    const g = new THREE.Group();
    parent.add(g);
    layered.push({ obj: g, layer });
    if (poly.length < 3) return g;
    const shape = new THREE.Shape(expand(poly, eps * 0.4).map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-HALF);
    for (const mat of [m.inside, m.outside]) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  };

  /** A dashed fold line from (x1, z1) to (x2, z2), on both faces of the paper. */
  const crease = (parent: THREE.Object3D, name: string, x1: number, z1: number, x2: number, z2: number, layer: number) => {
    const list = (creases[name] ??= []);
    for (const side of [1, -1]) {
      // Dark on the white inside, white on the patterned outside.
      const d = dashStrip(x1, z1, x2, z2, size * 0.007, size * 0.03, side > 0 ? '#16302a' : '#ffffff');
      d.holder.position.y = side * (layer + 0.7) * eps;
      parent.add(d.holder);
      list.push(d.mat);
    }
  };

  /**
   * A hinge at (x, z) in its parent, turning about the x or z axis. When
   * `fold` is given ([from, to] along the hinge axis), a fold line is drawn
   * along it.
   */
  const hinge = (
    parent: THREE.Object3D, x: number, z: number, axis: 'x' | 'z', name: string,
    fold?: [number, number], layer = 0,
  ) => {
    const h = new THREE.Group();
    h.position.set(x, 0, z);
    parent.add(h);
    ch[name] = (v) => { h.rotation[axis] = v; };
    if (fold) {
      if (axis === 'z') crease(parent, name, x, z + fold[0], x, z + fold[1], layer);
      else crease(parent, name, x + fold[0], z, x + fold[1], z, layer);
    }
    return h;
  };

  /** A flap plus its corner tucks, each tuck hinged on its diagonal crease. Returns the tuck channels. */
  const addFlap = (parent: THREE.Object3D, spec: FlapSpec, layer: number, name: string): string[] => {
    panel(parent, spec.kept, layer);
    return spec.tucks.map((t, i) => {
      if (t.poly.length < 3) return '';
      const ux0 = t.p1[0] - t.p0[0], uz0 = t.p1[1] - t.p0[1];
      const len = Math.hypot(ux0, uz0);
      const ux = ux0 / len, uz = uz0 / len;
      const th = Math.atan2(-uz, ux);
      const h = new THREE.Group();
      h.position.set(t.p0[0], 0, t.p0[1]);
      h.rotation.y = th;
      parent.add(h);
      layered.push({ obj: h, layer });
      const k = new THREE.Group();
      h.add(k);
      const local: Poly = t.poly.map(([x, z]) => {
        const qx = x - t.p0[0], qz = z - t.p0[1];
        return [qx * ux + qz * uz, qx * Math.sin(th) + qz * Math.cos(th)];
      });
      panel(k, local, 0.5);
      const nm = `${name}t${i}`;
      const reach = Math.max(...local.map(([x]) => x));
      crease(h, nm, 0, 0, reach, 0, 0.5);
      const zc = local.reduce((sum, [, z]) => sum + z, 0) / local.length;
      ch[nm] = (v) => { k.rotation.x = v; };
      tuckTo[nm] = -Math.sign(zc) * Math.PI;
      return nm;
    }).filter(Boolean);
  };

  /** A strip of clear tape on the outside of the paper, centred at (x, z), running along `angle`. */
  const tape = (parent: THREE.Object3D, name: string, x: number, z: number, len: number, wid: number, angle: number, layer: number) => {
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    holder.rotation.y = angle;
    parent.add(holder);
    layered.push({ obj: holder, layer: layer + 0.8 });
    const geo = new THREE.PlaneGeometry(len, wid);
    geo.rotateX(HALF);
    const mesh = new THREE.Mesh(geo, mats.tape);
    mesh.position.x = 0;
    holder.add(mesh);
    holder.position.y = -(layer + 0.8) * eps;
    ch[name] = (v) => {
      mesh.visible = v > 0.001;
      // Laid down from one end to the other.
      mesh.scale.x = Math.max(v, 0.001);
      mesh.position.x = -len / 2 * (1 - v);
    };
  };

  return { ch, creases, layered, tuckTo, updates, panel, crease, hinge, addFlap, tape };
}

/** World group that turns about the gift's centre, with an inner group at ground level. */
function pivotGroups(centreY: number) {
  const world = new THREE.Group();
  const inner = new THREE.Group();
  world.position.y = centreY;
  inner.position.y = -centreY;
  world.add(inner);
  return { world, inner };
}

function flipChannel(paper: THREE.Object3D, along: number) {
  // Turn the sheet over (pattern down), lifting it so it clears the mat.
  return (v: number) => {
    paper.rotation.x = Math.PI * (1 - v);
    paper.position.y = Math.sin(Math.PI * v) * along * 0.55;
  };
}

const zeroInit = (ch: Record<string, unknown>, extra: Pose = {}): Pose => {
  const init: Pose = {};
  for (const k of Object.keys(ch)) init[k] = 0;
  return { ...init, ...extra };
};

// ---------- box ----------

function boxRig(o: WrapOption, s: number, mats: Mats, eps: number, real: Real): Rig {
  const L = o.layout as BoxLayout;
  const a = L.a * s, b = L.b * s, c = L.c * s, e = o.endFlap * s, ov = o.overlap * s;
  const size = Math.max(o.around, o.along) * s;
  const { world, inner } = pivotGroups(b / 2);
  const paper = new THREE.Group();
  inner.add(paper);
  const kit = makeKit(mats, eps, size);
  const { ch, hinge, panel, addFlap, tuckTo, tape } = kit;
  const tucksF: string[] = [], tucksB: string[] = [];

  const flaps = (parent: THREE.Object3D, x0: number, x1: number, cutL: boolean, cutR: boolean, layer: number, name: string) => {
    const f = hinge(parent, 0, c / 2, 'x', name + 'F', [x0, x1], layer);
    const bk = hinge(parent, 0, -c / 2, 'x', name + 'B', [x0, x1], layer);
    tucksF.push(...addFlap(f, flap(x0, x1, e, cutL, cutR, 1), layer, name + 'F'));
    tucksB.push(...addFlap(bk, flap(x0, x1, e, cutL, cutR, -1), layer, name + 'B'));
    return [f, bk];
  };
  const along: [number, number] = [-c / 2, c / 2];

  // The panel under the box, then the side and top panels hinged off it.
  panel(paper, rect(-a / 2, a / 2, -c / 2, c / 2), 0);
  // Tape over the tip of each bottom flap, which folds up last.
  const [baF, baB] = flaps(paper, -a / 2, a / 2, true, true, 3, 'BA');
  tape(baF, 'tapeF', 0, e, real.tapeLen, real.tapeWid, HALF, 3);
  tape(baB, 'tapeB', 0, -e, real.tapeLen, real.tapeWid, HALF, 3);
  const ls = hinge(paper, -a / 2, 0, 'z', 'LS', along);
  panel(ls, rect(-b, 0, -c / 2, c / 2), 0);
  flaps(ls, -b, 0, true, true, 1, 'LS');
  const lt = hinge(ls, -b, 0, 'z', 'LT', along);
  panel(lt, rect(-a / 2, 0, -c / 2, c / 2), 0);
  flaps(lt, -a / 2, 0, false, true, 2, 'LT');
  tape(lt, 'tapeL', -a / 2, 0, real.tapeLen, real.tapeWid, 0, 0);
  const rs = hinge(paper, a / 2, 0, 'z', 'RS', along);
  panel(rs, rect(0, b, -c / 2, c / 2), 0);
  flaps(rs, 0, b, true, true, 1, 'RS');
  const rt = hinge(rs, b, 0, 'z', 'RT', along, 1);
  // The overlap ends in a narrow strip that folds under for a clean edge.
  const hem = Math.min(real.hem, ov * 0.6);
  const edge = a / 2 + ov - hem;
  panel(rt, rect(0, edge, -c / 2, c / 2), 1);
  flaps(rt, 0, a / 2 + ov, true, false, 2.5, 'RT');
  const hemHinge = hinge(rt, edge, 0, 'z', 'HEM', along, 1);
  kit.layered.push({ obj: hemHinge, layer: 1 });
  panel(hemHinge, rect(0, hem, -c / 2, c / 2), 0.5);
  tape(rt, 'tapeS', edge, 0, real.tapeLen, real.tapeWid, 0, 1);

  const g = eps * 0.8;
  const boxGeo = new THREE.BoxGeometry(a - 2 * g, b - 2 * g, c - 2 * g);
  const box = new THREE.Mesh(boxGeo, mats.gift);
  box.castShadow = true;
  box.add(new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), new THREE.LineBasicMaterial({ color: 0x8a6a3c })));
  inner.add(box);

  ch.flip = flipChannel(paper, c + 2 * e);
  ch.drop = (v) => { box.visible = v > 0.001; box.position.y = b / 2 + (1 - v) * Math.max(b * 2.5, c * 0.6); };
  ch.turn = (v) => { world.rotation.z = Math.PI * v; world.position.y = b / 2 + Math.sin(Math.PI * v) * Math.max(a, b) * 0.9; };

  return {
    group: world, paper, ch, creases: kit.creases, updates: kit.updates,
    init: zeroInit(ch),
    target: new THREE.Vector3(0, b / 2, 0),
    size,
    steps: [
      { dur: 1700, view: { az: 35, el: 55 }, moves: [{ ch: 'flip', to: 1 }] },
      { dur: 1300, view: { az: 35, el: 40 }, moves: [{ ch: 'drop', to: 1 }] },
      { dur: 2600, view: { az: -40, el: 30 }, moves: [
        { ch: 'layers', to: 1, a: 0, b: 0.02 },
        { ch: 'LS', to: -HALF, a: 0, b: 0.55 }, { ch: 'LT', to: -HALF, a: 0.3, b: 0.8 },
        { ch: 'tapeL', to: 1, a: 0.85, b: 1 },
      ] },
      { dur: 3000, view: { az: 40, el: 30 }, moves: [
        { ch: 'HEM', to: Math.PI, a: 0, b: 0.25 },
        { ch: 'RS', to: HALF, a: 0.25, b: 0.65 }, { ch: 'RT', to: HALF, a: 0.45, b: 0.85 },
        { ch: 'tapeS', to: 1, a: 0.87, b: 1 },
      ] },
      { dur: 2400, view: { az: 25, el: 18, zoom: 0.8 }, moves: [
        // Pushing the sides in pulls the corners of the top and bottom flaps in with them.
        ...tucksF.map((nm) => ({ ch: nm, to: tuckTo[nm], a: 0, b: 0.8 })),
        { ch: 'LSF', to: -HALF, a: 0, b: 0.75 }, { ch: 'RSF', to: -HALF, a: 0.15, b: 0.9 },
      ] },
      { dur: 2600, view: { az: 20, el: 18, zoom: 0.8 }, moves: [
        { ch: 'LTF', to: -HALF, a: 0, b: 0.4 }, { ch: 'RTF', to: -HALF, a: 0, b: 0.4 },
        { ch: 'BAF', to: -HALF, a: 0.45, b: 0.85 },
        { ch: 'tapeF', to: 1, a: 0.88, b: 1 },
      ] },
      { dur: 5200, view: { az: 150, el: 28 }, moves: [
        ...tucksB.map((nm) => ({ ch: nm, to: tuckTo[nm], a: 0, b: 0.2 })),
        { ch: 'LSB', to: HALF, a: 0, b: 0.18 }, { ch: 'RSB', to: HALF, a: 0.05, b: 0.22 },
        { ch: 'LTB', to: HALF, a: 0.25, b: 0.38 }, { ch: 'RTB', to: HALF, a: 0.25, b: 0.38 },
        { ch: 'BAB', to: HALF, a: 0.4, b: 0.53 },
        { ch: 'tapeB', to: 1, a: 0.55, b: 0.62 },
        { ch: 'turn', to: 1, a: 0.68, b: 1 },
      ] },
    ],
  };
}

// ---------- cylinder ----------

function cylinderRig(o: WrapOption, s: number, mats: Mats, eps: number, real: Real): Rig {
  const L = o.layout as CylinderLayout;
  const d = L.d * s, h = L.h * s, ov = o.overlap * s, e = o.endFlap * s;
  const size = Math.max(o.around, o.along) * s;
  // The roll is drawn as N narrow strips; together they make an N-sided
  // tube with the same perimeter as the gift.
  const N = 25;
  const w = (Math.PI * d) / N;
  const rIn = w / (2 * Math.tan(Math.PI / N));
  const step = (2 * Math.PI) / N;
  const { world, inner } = pivotGroups(rIn);
  const paper = new THREE.Group();
  inner.add(paper);
  const kit = makeKit(mats, eps, size);
  const { ch, hinge, panel, addFlap, tuckTo, tape } = kit;

  // Each strip ends in a triangle that reaches the centre of the end: the
  // pleats. They are listed in order around the tube.
  const pleatsF: string[] = [], pleatsB: string[] = [];
  const tuckNames: Record<string, string[]> = {};
  let made = 0;
  // `fx1`: where the strip's end flaps stop, if past the strip itself (the
  // last strip's flaps also cover the folded-under edge).
  const strip = (parent: THREE.Object3D, x0: number, x1: number, layer: number, name: string, fx1 = x1) => {
    panel(parent, rect(x0, x1, -h / 2, h / 2), layer);
    const n = made++;
    x1 = fx1;
    const slope = (x1 - x0) / 2 / rIn;
    const lay = 1 + layer + (n % 2) * 0.4;
    tuckNames[`${name}F`] = addFlap(hinge(parent, 0, h / 2, 'x', `${name}F`, [x0, x1], lay), flap(x0, x1, e, true, true, 1, slope), lay, `${name}F`);
    tuckNames[`${name}B`] = addFlap(hinge(parent, 0, -h / 2, 'x', `${name}B`, [x0, x1], lay), flap(x0, x1, e, true, true, -1, slope), lay, `${name}B`);
    return name;
  };

  const base = strip(paper, -w / 2, w / 2, 0, 'S0');
  const left: THREE.Group[] = [];
  const right: THREE.Group[] = [];
  const leftNames: string[] = [], rightNames: string[] = [];
  let parent: THREE.Object3D = paper;
  for (let i = 1; i <= (N - 1) / 2; i++) {
    const hg = new THREE.Group();
    hg.position.x = i === 1 ? -w / 2 : -w;
    parent.add(hg);
    left.push(hg);
    leftNames.push(strip(hg, -w, 0, 0, `L${i}`));
    parent = hg;
  }
  // Right side: round to the top, then the overlap, which ends in a
  // narrow strip folded under for a clean edge.
  const hem = Math.min(real.hem, ov * 0.6);
  const lapLen = ov - hem;
  const extra = Math.max(1, Math.ceil(lapLen / w - 1e-6));
  const rightCount = (N - 1) / 2 + extra;
  parent = paper;
  let lastWidth = w;
  for (let i = 1; i <= rightCount; i++) {
    const hg = new THREE.Group();
    hg.position.x = i === 1 ? w / 2 : lastWidth;
    parent.add(hg);
    right.push(hg);
    const isOverlap = i > (N - 1) / 2;
    const width = i === rightCount && isOverlap ? lapLen - (extra - 1) * w : w;
    rightNames.push(strip(hg, 0, width, isOverlap ? 1 : 0, `R${i}`, i === rightCount ? width + hem : width));
    parent = hg;
    lastWidth = width;
  }
  const hemHinge = hinge(parent, lastWidth, 0, 'z', 'HEM', [-h / 2, h / 2], 1);
  kit.layered.push({ obj: hemHinge, layer: 1 });
  panel(hemHinge, rect(0, hem, -h / 2, h / 2), 0.5);
  tape(parent, 'tapeS', lastWidth, 0, real.tapeLen, real.tapeWid, 0, 1);

  // Around the tube: bottom strip, up the right side, then back down the left.
  for (const nm of [base, ...rightNames, ...[...leftNames].reverse()]) { pleatsF.push(nm + 'F'); pleatsB.push(nm + 'B'); }

  ch.rollL = (v) => left.forEach((g) => { g.rotation.z = -step * v; });
  ch.rollR = (v) => right.forEach((g) => { g.rotation.z = step * v; });

  const cylGeo = new THREE.CylinderGeometry(rIn - eps, rIn - eps, h - 2 * eps, 48);
  cylGeo.rotateX(HALF);
  const gift = new THREE.Mesh(cylGeo, mats.gift);
  gift.castShadow = true;
  inner.add(gift);

  const stickers = ([1, -1] as const).map((sign) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(rIn * 0.32, 32), mats.accent);
    m.position.set(0, rIn, sign * (h / 2 + 4 * eps));
    if (sign < 0) m.rotation.y = Math.PI;
    inner.add(m);
    return m;
  });

  ch.flip = flipChannel(paper, h + 2 * e);
  ch.drop = (v) => { gift.visible = v > 0.001; gift.position.y = rIn + (1 - v) * Math.max(d * 2.5, h * 0.6); };
  ch.stickF = (v) => { stickers[0].visible = v > 0.001; stickers[0].scale.setScalar(Math.max(v, 0.001)); };
  ch.stickB = (v) => { stickers[1].visible = v > 0.001; stickers[1].scale.setScalar(Math.max(v, 0.001)); };
  ch.spin = (v) => { world.rotation.y = Math.PI * 2 * v; };

  // One pleat after another around the end: tuck its corners, then fold it in.
  const seq = (names: string[], to: number, from: number, until: number): Move[] =>
    names.flatMap((nm, i) => {
      const span = (until - from) / names.length;
      const a = from + i * span;
      const b = Math.min(until, a + span * 3);
      return [
        ...tuckNames[nm].map((t) => ({ ch: t, to: tuckTo[t], a, b: a + (b - a) * 0.5 })),
        { ch: nm, to, a: a + (b - a) * 0.1, b },
      ];
    });

  return {
    group: world, paper, ch, creases: kit.creases, updates: kit.updates,
    init: zeroInit(ch),
    target: new THREE.Vector3(0, rIn, 0),
    size,
    steps: [
      { dur: 1700, view: { az: 35, el: 55 }, moves: [{ ch: 'flip', to: 1 }] },
      { dur: 1300, view: { az: 35, el: 40 }, moves: [{ ch: 'drop', to: 1 }] },
      { dur: 3200, view: { az: 30, el: 30 }, moves: [
        { ch: 'layers', to: 1, a: 0, b: 0.02 },
        { ch: 'HEM', to: Math.PI, a: 0, b: 0.15 },
        { ch: 'rollL', to: 1, a: 0.15, b: 0.6 }, { ch: 'rollR', to: 1, a: 0.4, b: 0.88 },
        { ch: 'tapeS', to: 1, a: 0.9, b: 1 },
      ] },
      { dur: 4200, view: { az: 20, el: 15, zoom: 0.7 }, moves: seq(pleatsF, -HALF, 0, 1) },
      { dur: 5200, view: { az: 160, el: 18, zoom: 0.75 }, moves: [
        { ch: 'stickF', to: 1, a: 0, b: 0.1 },
        ...seq(pleatsB, HALF, 0.12, 0.9),
        { ch: 'stickB', to: 1, a: 0.9, b: 1 },
      ] },
      { dur: 4000, view: { az: 40, el: 25 }, moves: [{ ch: 'spin', to: 1 }] },
    ],
  };
}

// ---------- ball ----------

function ballRig(o: WrapOption, s: number, mats: Mats, eps: number, tile: number): Rig {
  const L = o.layout as BallLayout;
  const R = (L.d * s) / 2;
  const Rp = R + eps * 1.5;
  const S = o.around * s;
  const { world, inner } = pivotGroups(R);
  const paper = new THREE.Group();
  inner.add(paper);

  const SEG = 72;
  const geo = new THREE.PlaneGeometry(S, S, SEG, SEG);
  geo.rotateX(-HALF);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const flat = Float32Array.from(pos.array as Float32Array);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * S) / tile, (uv.getY(i) * S) / tile);
  for (const m of [mats.inside, mats.outside]) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    paper.add(mesh);
  }

  const ball = new THREE.Mesh(new THREE.SphereGeometry(R - eps, 48, 32), mats.gift);
  ball.castShadow = true;
  inner.add(ball);

  const ribbon = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.09, R * 0.04, 12, 32), mats.accent);
  ring.rotation.x = HALF;
  ribbon.add(ring);
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(R * 0.22, R * 0.035, 10, 32), mats.accent);
    loop.position.set(side * R * 0.28, 0, 0);
    loop.rotation.y = HALF * 0.25 * side;
    ribbon.add(loop);
  }
  ribbon.position.y = 2 * Rp + R * 0.05;
  inner.add(ribbon);

  const p = { wrap: 0, twist: 0 };
  const maxS = (S / 2) * Math.SQRT2;
  const tmp = new THREE.Vector3(), dir = new THREE.Vector3(), fan = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const smooth = (x: number, lo: number, hi: number) => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };

  // Bend the sheet up around the ball: paper within the wrapped angle lies on
  // the sphere; the rest carries on from there, standing up like a collar and
  // then gathering into a tuft as the wrap finishes.
  let last = '';
  const reshape = () => {
    const key = `${p.wrap}|${p.twist}`;
    if (key === last) return;
    last = key;
    const thMax = p.wrap * Math.PI;
    const kUp = smooth(p.wrap, 0.3, 0.75);
    const kFan = smooth(p.wrap, 0.85, 1);
    const rMin = R * 0.06;
    for (let i = 0; i < pos.count; i++) {
      const x = flat[i * 3], z = flat[i * 3 + 2];
      const sDist = Math.hypot(x, z);
      let phi = Math.atan2(z, x);
      const th = sDist / Rp;
      if (th <= thMax) {
        const r = Rp * Math.sin(th);
        pos.setXYZ(i, r * Math.cos(phi), Rp * (1 - Math.cos(th)), r * Math.sin(phi));
        continue;
      }
      const over = sDist - Rp * thMax;
      const tuftU = Math.max(0, sDist - Math.PI * Rp) / Math.max(1e-6, maxS - Math.PI * Rp);
      phi += p.twist * 1.1 * tuftU;
      const r0 = Rp * Math.sin(thMax);
      tmp.set(r0 * Math.cos(phi), Rp * (1 - Math.cos(thMax)), r0 * Math.sin(phi));
      dir.set(Math.cos(thMax) * Math.cos(phi), Math.sin(thMax), Math.cos(thMax) * Math.sin(phi));
      fan.set(Math.cos(phi) * (0.9 - 0.25 * p.twist), 1, Math.sin(phi) * (0.9 - 0.25 * p.twist)).normalize();
      dir.lerp(up, kUp).normalize().lerp(fan, kFan).normalize();
      tmp.addScaledVector(dir, over);
      const rr = Math.hypot(tmp.x, tmp.z);
      if (rr < rMin) {
        tmp.x = rr > 1e-9 ? (tmp.x * rMin) / rr : rMin * Math.cos(phi);
        tmp.z = rr > 1e-9 ? (tmp.z * rMin) / rr : rMin * Math.sin(phi);
      }
      pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };

  const ch: Record<string, (v: number) => void> = {
    flip: flipChannel(paper, S),
    drop: (v) => { ball.visible = v > 0.001; ball.position.y = R + (1 - v) * R * 4; },
    wrap: (v) => { p.wrap = v; },
    twist: (v) => { p.twist = v; },
    ribbon: (v) => { ribbon.visible = v > 0.001; ribbon.scale.setScalar(Math.max(v, 0.001)); },
    spin: (v) => { world.rotation.y = Math.PI * 2 * v; },
  };

  return {
    group: world, paper, ch, creases: {}, updates: [reshape],
    init: zeroInit(ch),
    target: new THREE.Vector3(0, R * 1.3, 0),
    size: S,
    steps: [
      { dur: 2400, view: { az: 30, el: 55 }, moves: [{ ch: 'flip', to: 1, a: 0, b: 0.6 }, { ch: 'drop', to: 1, a: 0.6, b: 1 }] },
      { dur: 2600, view: { az: 30, el: 25 }, moves: [{ ch: 'wrap', to: 0.82 }] },
      { dur: 2000, view: { az: 30, el: 22, zoom: 0.85 }, moves: [{ ch: 'wrap', to: 1 }] },
      { dur: 2400, view: { az: 30, el: 20, zoom: 0.8 }, moves: [{ ch: 'twist', to: 1, a: 0, b: 0.6 }, { ch: 'ribbon', to: 1, a: 0.5, b: 1 }] },
      { dur: 4000, view: { az: 30, el: 25 }, moves: [{ ch: 'spin', to: 1 }] },
    ],
  };
}

// ---------- bottle ----------

function bottleRig(o: WrapOption, s: number, mats: Mats, eps: number, tile: number): Rig {
  const L = o.layout as BottleLayout;
  const R = (L.d * s) / 2, h = L.h * s, base = L.base * s, top = L.top * s, ov = o.overlap * s;
  const W = o.around * s, len = o.along * s;
  const size = Math.max(W, len);
  // The paper's axis sits on top of the paper's thickness.
  const C = R + eps;
  // The bottle's outline along its axis, from the base (a = 0) to the top
  // (a = h): body, shoulder, neck. `aT` is where the ribbon goes.
  const aS = h * 0.58, aN = h * 0.74, Rn = R * 0.36, aT = aN + (h - aN) * 0.45;
  const sstep = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
  const profile = (a: number) => Rn + (R - Rn) * (1 - sstep((a - aS) / (aN - aS)));

  // Lying on its side along z: base towards the viewer (z = h/2), top away
  // (z = -h/2). `holder` turns about the middle of the base to stand it up.
  const world = new THREE.Group();
  const holder = new THREE.Group();
  holder.position.set(0, C, h / 2);
  world.add(holder);
  const inner = new THREE.Group();
  inner.position.set(0, -C, -h / 2);
  holder.add(inner);
  const paper = new THREE.Group();
  inner.add(paper);

  // One sheet that bends as a whole. Across: from -πR (left edge) to πR + ov
  // (right edge, which overlaps). Along: from the base flap to the top tuft.
  const SX = 120, SZ = 90;
  const geo = new THREE.PlaneGeometry(W, len, SX, SZ);
  geo.rotateX(-HALF);
  geo.translate(ov / 2, 0, (base - top) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const flat = Float32Array.from(pos.array as Float32Array);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, flat[i * 3] / tile, -flat[i * 3 + 2] / tile);
  for (const m of [mats.inside, mats.outside]) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    paper.add(mesh);
  }

  // The bottle: dark glass, turned on a lathe.
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0), new THREE.Vector2(R * 0.94, 0)];
  for (let i = 0; i <= 48; i++) {
    const a = h * (0.015 + (0.985 * i) / 48);
    pts.push(new THREE.Vector2(profile(a) - eps, a));
  }
  pts.push(new THREE.Vector2(Rn * 1.12 - eps, h), new THREE.Vector2(0, h));
  const bottleGeo = new THREE.LatheGeometry(pts, 48);
  bottleGeo.rotateX(-HALF);
  bottleGeo.translate(0, C, h / 2);
  const bottle = new THREE.Mesh(bottleGeo, new THREE.MeshStandardMaterial({ color: '#5b1a2a', roughness: 0.18, metalness: 0.1 }));
  bottle.castShadow = true;
  inner.add(bottle);

  const ribbon = new THREE.Group();
  const rr = Rn * 1.3 + eps * 3;
  ribbon.add(new THREE.Mesh(new THREE.TorusGeometry(rr, R * 0.07, 10, 40), mats.accent));
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(R * 0.42, R * 0.06, 10, 32), mats.accent);
    loop.rotation.x = HALF;
    loop.rotation.y = side * 0.35;
    loop.position.set(side * (rr + R * 0.38), 0, 0);
    ribbon.add(loop);
  }
  ribbon.position.set(0, C, h / 2 - aT);
  inner.add(ribbon);

  const p = { rollL: 0, rollR: 0, pleat: 0, gather: 0, fan: 0 };
  let last = '';
  const reshape = () => {
    const key = Object.values(p).join('|');
    if (key === last) return;
    last = key;
    const thL = p.rollL * Math.PI;
    const thR = p.rollR * (Math.PI + ov / R + 0.2);
    const alpha = p.pleat * HALF;
    const slope = 0.25 + 0.4 * p.fan;
    for (let i = 0; i < pos.count; i++) {
      const x = flat[i * 3], z = flat[i * 3 + 2];
      let a = h / 2 - z;
      // 1. Roll: where this point is in the bottle's cross-section, relative
      // to its axis. Paper that is not yet wrapped carries on in a straight line.
      const sign = x < 0 ? -1 : 1;
      const r = C + (x > Math.PI * R ? eps * 2.5 * sstep(p.rollR * 4) : 0);
      const lim = sign < 0 ? thL : thR;
      const th = Math.abs(x) / r;
      let cx: number, cy: number;
      if (th <= lim) {
        cx = r * Math.sin(sign * th);
        cy = -r * Math.cos(th);
      } else {
        const rem = Math.abs(x) - r * lim;
        cx = sign * (r * Math.sin(lim) + Math.cos(lim) * rem);
        cy = -r * Math.cos(lim) + Math.sin(lim) * rem;
      }
      const phi = Math.atan2(cx, -cy);
      // 2. Pleat the base: paper past it folds in towards the middle.
      if (a < 0 && alpha > 0) {
        const t = -a;
        const rad = Math.hypot(cx, cy);
        const to = Math.max(rad - t * Math.sin(alpha), R * 0.05);
        cx *= to / rad; cy *= to / rad;
        const wobble = eps * 3 * (0.5 + 0.5 * Math.sin(12 * phi)) * Math.min(1, t / R);
        a = -(t * Math.cos(alpha) + Math.sin(alpha) * (eps * 2 + wobble));
      }
      // 3. Gather: squeeze the paper onto the shoulder and neck, then let it
      // flare out above the ribbon, in uneven folds.
      if (p.gather > 0 && a > aS) {
        let target: number;
        if (a <= aN) target = profile(a) + eps * 2;
        else if (a <= aT) target = Rn + eps * 2;
        else {
          target = Math.min(Rn * 1.1 + (a - aT) * slope, C * 1.6);
          // Gathered paper does not end level: some folds stand taller than others.
          const ragged = 1 - 0.18 * p.gather * (0.5 + 0.5 * Math.sin(7 * phi + 0.6) * Math.cos(3 * phi));
          a = aT + ((a - aT) * ragged) / Math.sqrt(1 + slope * slope * p.gather);
        }
        // Folds deepen up the neck and into the tuft, and are less even there.
        const tuft = sstep((a - aT) / Math.max(top, 1e-6));
        const amp = 0.16 * sstep((a - aS) / (aN - aS)) + 0.22 * tuft;
        const folds = 1 + p.gather * amp * (Math.sin(14 * phi) * 0.8 + Math.sin(23 * phi + 1.3) * 0.2 * tuft);
        let k = (1 + (target / C - 1) * p.gather) * folds;
        // Never inside the glass.
        const rad = Math.hypot(cx, cy);
        if (a < h) k = Math.max(k, (profile(a) + eps * 1.5) / rad);
        cx *= k; cy *= k;
      }
      pos.setXYZ(i, cx, C + cy, h / 2 - a);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };

  const ch: Record<string, (v: number) => void> = {
    flip: flipChannel(paper, len),
    drop: (v) => { bottle.visible = v > 0.001; bottle.position.y = (1 - v) * Math.max(R * 5, h * 0.5); },
    rollL: (v) => { p.rollL = v; },
    rollR: (v) => { p.rollR = v; },
    pleat: (v) => { p.pleat = v; },
    stand: (v) => {
      holder.rotation.x = HALF * v;
      holder.position.y = C + (eps * 4 - C) * v + Math.sin(Math.PI * v) * h * 0.2;
      holder.position.z = (h / 2) * (1 - v);
    },
    gather: (v) => { p.gather = v; },
    fan: (v) => { p.fan = v; },
    ribbon: (v) => { ribbon.visible = v > 0.001; ribbon.scale.setScalar(Math.max(v, 0.001)); },
  };

  // Standing, the wrapped bottle reaches up to the top of its tuft.
  const up = (h + top * 0.8) * 0.55;
  return {
    group: world, paper, ch, creases: {}, updates: [reshape],
    init: zeroInit(ch),
    target: new THREE.Vector3(0, C, 0),
    size,
    steps: [
      { dur: 1700, view: { az: 35, el: 55 }, moves: [{ ch: 'flip', to: 1 }] },
      { dur: 1300, view: { az: 35, el: 40 }, moves: [{ ch: 'drop', to: 1 }] },
      { dur: 3000, view: { az: 30, el: 30 }, moves: [{ ch: 'rollL', to: 1, a: 0, b: 0.6 }, { ch: 'rollR', to: 1, a: 0.35, b: 1 }] },
      { dur: 2400, view: { az: 20, el: 15, zoom: 0.7 }, moves: [{ ch: 'pleat', to: 1 }] },
      { dur: 3800, view: { az: 30, el: 14, zoom: 0.9, ty: up }, moves: [{ ch: 'stand', to: 1, a: 0, b: 0.4 }, { ch: 'gather', to: 1, a: 0.42, b: 1 }] },
      { dur: 2600, view: { az: 30, el: 16, zoom: 0.9, ty: up }, moves: [{ ch: 'ribbon', to: 1, a: 0, b: 0.45 }, { ch: 'fan', to: 1, a: 0.3, b: 1 }] },
    ],
  };
}

// ---------- cutting the piece out ----------

/** A simple pair of scissors: blades along +x from the pivot, in the vertical XY plane. */
function makeScissors(len: number) {
  const steel = new THREE.MeshStandardMaterial({ color: '#9aa3ab', metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide });
  const grip = new THREE.MeshStandardMaterial({ color: '#e8a33a', roughness: 0.5 });
  const blade = (pts: [number, number][]) => {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * len, y * len)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: len * 0.012, bevelEnabled: false });
    g.translate(0, 0, -len * 0.006);
    return new THREE.Mesh(g, steel);
  };
  const ringAt = (x: number, y: number) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(len * 0.13, len * 0.035, 10, 28), grip);
    m.position.set(x * len, y * len, 0);
    return m;
  };
  const shank = (x0: number, y0: number, x1: number, y1: number) => {
    const l = Math.hypot(x1 - x0, y1 - y0) * len;
    const m = new THREE.Mesh(new THREE.BoxGeometry(l, len * 0.05, len * 0.03), grip);
    m.position.set(((x0 + x1) / 2) * len, ((y0 + y1) / 2) * len, 0);
    m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    return m;
  };

  const root = new THREE.Group();
  // Lower blade slides along under the paper; it hardly moves.
  const lower = new THREE.Group();
  lower.add(blade([[0, -0.004], [1, -0.004], [0.12, -0.04]]));
  lower.add(shank(0, -0.01, -0.42, 0.06), ringAt(-0.55, 0.06));
  // Upper blade opens and closes above the paper.
  const upper = new THREE.Group();
  upper.add(blade([[0, 0.004], [1, 0.004], [0.12, 0.08]]));
  upper.add(shank(0, 0.02, -0.38, 0.28), ringAt(-0.48, 0.38));
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(len * 0.03, len * 0.03, len * 0.05, 12), steel);
  screw.rotation.x = HALF;
  root.add(lower, upper, screw);
  root.traverse((ob) => { if (ob instanceof THREE.Mesh) ob.castShadow = true; });
  return { root, setOpen: (rad: number) => { upper.rotation.z = rad; lower.rotation.z = -rad * 0.12; } };
}

/**
 * Add a first step that cuts the piece out of a bigger sheet: dashed cut
 * lines appear, scissors follow each line, and each offcut slides away.
 * Cuts across the whole sheet come first, as they would with scissors.
 */
function addCutting(rig: FullRig, sides: CutSides, s: number, mats: Mats, eps: number) {
  const size = rig.size;
  // The sheet's outline, from the paper itself (not tape or fold lines).
  const box = new THREE.Box3();
  rig.paper.updateMatrixWorld(true);
  rig.paper.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material === mats.inside) {
      // Exact corners: a rotated panel's bounding box would be too big.
      const pos = obj.geometry.attributes.position as THREE.BufferAttribute;
      const v3 = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) box.expandByPoint(v3.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld));
    }
  });
  const X0 = box.min.x, X1 = box.max.x, Z0 = box.min.z, Z1 = box.max.z;
  // Show at most about a fifth of the sheet's size of offcut on each side.
  const m = (v: number) => (v > 1e-6 ? Math.min(Math.max(v * s, size * 0.06), size * 0.22) : 0);
  const mxm = m(sides.xMinus), mxp = m(sides.xPlus), mzm = m(sides.zMinus), mzp = m(sides.zPlus);

  interface Cut { from: [number, number]; to: [number, number]; scrap: Poly; out: [number, number] }
  const cuts: Cut[] = [];
  if (mxm) cuts.push({ from: [X0, Z0 - mzm], to: [X0, Z1 + mzp], scrap: rect(X0 - mxm, X0, Z0 - mzm, Z1 + mzp), out: [-1, 0] });
  if (mxp) cuts.push({ from: [X1, Z1 + mzp], to: [X1, Z0 - mzm], scrap: rect(X1, X1 + mxp, Z0 - mzm, Z1 + mzp), out: [1, 0] });
  if (mzm) cuts.push({ from: [X1, Z0], to: [X0, Z0], scrap: rect(X0, X1, Z0 - mzm, Z0), out: [0, -1] });
  if (mzp) cuts.push({ from: [X0, Z1], to: [X1, Z1], scrap: rect(X0, X1, Z1, Z1 + mzp), out: [0, 1] });

  const view: View = { az: 0, el: 68, zoom: 1.2 };
  if (!cuts.length) {
    // The piece is the whole sheet: nothing to cut.
    rig.steps.unshift({ dur: 1200, view, moves: [] });
    return;
  }

  // Offcuts: same paper, with their own see-through materials so they can fade.
  const kit = makeKit(mats, eps, size);
  const scraps = cuts.map((ct, i) => {
    const sm = {
      inside: (mats.inside as THREE.MeshStandardMaterial).clone(),
      outside: (mats.outside as THREE.MeshStandardMaterial).clone(),
    };
    sm.inside.transparent = sm.outside.transparent = true;
    const g = kit.panel(rig.paper, ct.scrap, 0, sm);
    rig.ch[`scrap${i}`] = (v) => {
      g.visible = v < 0.999;
      g.position.x = ct.out[0] * v * size * 0.35;
      g.position.z = ct.out[1] * v * size * 0.35;
      sm.inside.opacity = sm.outside.opacity = 1 - v;
    };
    return sm;
  });

  // The paper starts upside down (pattern up), so its local -y is up. Cut
  // marks and scissors live in a frame turned the right way up.
  const frame = new THREE.Group();
  frame.rotation.x = Math.PI;
  rig.paper.add(frame);
  const toFrame = ([x, z]: [number, number]) => new THREE.Vector3(x, 0, -z);

  const lines = cuts.map((ct) => {
    const a = toFrame(ct.from), b = toFrame(ct.to);
    const d = dashStrip(a.x, a.z, b.x, b.z, size * 0.011, size * 0.035, '#e23b33');
    d.holder.position.y = eps * 2;
    frame.add(d.holder);
    return d;
  });

  const blade = size * 0.2;
  const sc = makeScissors(blade);
  frame.add(sc.root);

  const v = { marks: 0, cut: cuts.map(() => 0) };
  rig.ch.marks = (x) => { v.marks = x; };
  cuts.forEach((_, i) => { rig.ch[`cut${i}`] = (x) => { v.cut[i] = x; }; });

  rig.updates.push(() => {
    let active = -1;
    for (let i = 0; i < cuts.length; i++) if (v.cut[i] < 1) { active = i; break; }
    cuts.forEach((_, i) => {
      // The line ahead of the scissors stays marked; behind them it is cut.
      lines[i].trim(v.cut[i]);
      lines[i].mat.opacity = v.marks;
    });
    const showScissors = v.marks > 0.5 && active >= 0 && (active > 0 || v.cut[0] > 0 || v.marks >= 1);
    sc.root.visible = showScissors;
    if (!showScissors) return;
    const ct = cuts[active];
    const t = v.cut[active];
    const a = toFrame(ct.from), b = toFrame(ct.to);
    const dir = b.clone().sub(a);
    const len = dir.length();
    dir.normalize();
    const p = a.clone().lerp(b, t);
    // The blades cross a little ahead of the pivot.
    sc.root.position.copy(p).addScaledVector(dir, -blade * 0.35);
    sc.root.position.y = eps * 3;
    // Tilted towards the viewer so the blades read from above, as if held at a slant.
    sc.root.rotation.set(-1.0, Math.atan2(-dir.z, dir.x), 0, 'YXZ');
    const snips = Math.max(1, Math.round(len / (blade * 0.5)));
    sc.setOpen(t > 0 && t < 1 ? 0.32 * (0.5 - 0.5 * Math.cos(2 * Math.PI * snips * t)) : 0.25);
  });

  rig.disposables.push(...scraps.flatMap((m2) => [m2.inside, m2.outside]), ...lines.map((l) => l.map));

  // Time for each cut follows its length.
  const lens = cuts.map((ct) => Math.hypot(ct.to[0] - ct.from[0], ct.to[1] - ct.from[1]));
  const total = lens.reduce((x, y) => x + y, 0);
  const cutTime = 1400 + (total / size) * 2600;
  const gap = 450;
  const dur = 600 + cutTime + cuts.length * gap;
  const moves: Move[] = [{ ch: 'marks', to: 1, a: 0, b: 500 / dur }];
  let t = 600;
  cuts.forEach((_, i) => {
    const span = (lens[i] / total) * cutTime;
    moves.push({ ch: `cut${i}`, to: 1, a: t / dur, b: (t + span) / dur });
    moves.push({ ch: `scrap${i}`, to: 1, a: (t + span) / dur, b: Math.min(1, (t + span + gap) / dur) });
    t += span + gap;
  });
  for (const mv of moves) rig.init[mv.ch] = 0;
  rig.steps.unshift({ dur, view, moves });
}

// ---------- textures and materials ----------

function patternTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 9;
  for (let i = -128; i < 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke();
  }
  g.fillStyle = 'rgba(22,48,42,0.28)';
  for (const [x, y] of [[16, 48], [48, 16], [80, 112], [112, 80]]) {
    g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function matTexture(cells: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#23574a';
  g.fillRect(0, 0, 256, 256);
  const step = 256 / 5;
  for (let i = 0; i <= 5; i++) {
    g.strokeStyle = i === 0 ? 'rgba(232,241,236,0.35)' : 'rgba(232,241,236,0.14)';
    g.lineWidth = i === 0 ? 3 : 1.5;
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(256, i * step); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(cells, cells);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Give every panel texture coordinates from where it lies on the flat sheet,
 * so the pattern runs on across folds like real paper. Must run while the rig
 * is still flat (before any channel is applied).
 */
function printPattern(group: THREE.Object3D, scale = 1, offset = 0) {
  group.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !(obj.geometry instanceof THREE.ShapeGeometry)) return;
    const pos = obj.geometry.attributes.position as THREE.BufferAttribute;
    const uv = obj.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      uv.setXY(i, (v.x + offset) / scale, (-v.z + offset) / scale);
    }
    uv.needsUpdate = true;
  });
}

const GIFT_COLORS = { box: '#c9a26b', cylinder: '#efe6d2', ball: '#d9534f', bottle: '#5b1a2a' };

// ---------- player ----------

export interface PlayerEvents {
  /** The step shown changed, or playback started or stopped. */
  onChange: (step: number, playing: boolean) => void;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ramp = (x: number, lo: number, hi: number) => clamp01((x - lo) / Math.max(1e-6, hi - lo));

type FullRig = Rig & { disposables: { dispose(): void }[] };

export class WrapPlayer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  private controls: OrbitControls;
  private sun = new THREE.DirectionalLight(0xffffff, 2.4);
  private ground: THREE.Mesh;
  private rig: FullRig | null = null;
  private disposables: { dispose(): void }[] = [];
  private poses: Pose[] = [];
  private key = '';
  private step = 0;
  private playing = false;
  private anim: {
    k: number; t0: number; dur: number; lead: number; total: number;
    camFrom: THREE.Spherical; camTo: THREE.Spherical; targetFrom: THREE.Vector3; targetTo: THREE.Vector3;
  } | null = null;
  private userMoved = false;
  private pauseTimer = 0;
  private speed = 1;
  private resizeObs: ResizeObserver;
  private visObs: IntersectionObserver;
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private host: HTMLElement, private events: PlayerEvents) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    host.appendChild(this.canvas);

    this.scene.background = new THREE.Color('#23574a');
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x2a4a40, 1.4));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.001;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95 }));
    this.ground.rotation.x = -HALF;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener('start', () => { this.userMoved = true; });

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.visObs = new IntersectionObserver(([entry]) => {
      this.renderer.setAnimationLoop(entry.isIntersecting ? () => this.frame() : null);
    });
    this.visObs.observe(host);
    this.resize();
  }

  get stepCount() { return this.rig?.steps.length ?? 0; }
  get currentStep() { return this.step; }
  get isPlaying() { return this.playing; }
  /** True while a step is being animated. */
  get isAnimating() { return this.anim !== null; }

  /** Slow motion (0.5) or normal speed (1). */
  setSpeed(x: number) { this.speed = x; }

  /** Show a gift. Does nothing if this exact gift and piece is already loaded. */
  load(o: WrapOption, color: string, unit: Unit, key: string, cut: CutSides) {
    if (key === this.key) return;
    this.key = key;
    this.stop();
    this.clearRig();

    // Scale so the piece of paper is about 10 units across.
    const s = 10 / Math.max(o.around, o.along);
    const eps = 0.012;
    const tile = 10 / 6;
    const perCm = unit === 'cm' ? 1 : 1 / 2.54;
    const real: Real = { hem: 1 * perCm * s, tapeLen: 5 * perCm * s, tapeWid: 1.9 * perCm * s };
    const pattern = patternTexture(color);
    const flatPattern = pattern.clone();
    flatPattern.repeat.set(1 / tile, 1 / tile);
    flatPattern.needsUpdate = true;
    const mats = (map: THREE.Texture): Mats => ({
      inside: new THREE.MeshStandardMaterial({ color: '#f4efe4', roughness: 0.9, side: THREE.FrontSide }),
      outside: new THREE.MeshStandardMaterial({ map, roughness: 0.55, side: THREE.BackSide }),
      gift: new THREE.MeshStandardMaterial({ color: GIFT_COLORS[o.layout.kind], roughness: 0.8 }),
      accent: new THREE.MeshStandardMaterial({ color: '#e23b33', roughness: 0.4, side: THREE.DoubleSide }),
      tape: new THREE.MeshStandardMaterial({
        color: '#ffffff', roughness: 0.15, metalness: 0, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
      }),
    });
    const bent = o.layout.kind === 'ball' || o.layout.kind === 'bottle';
    const m = bent ? mats(pattern) : mats(flatPattern);
    this.disposables.push(pattern, flatPattern, ...Object.values(m));

    const base = o.layout.kind === 'box' ? boxRig(o, s, m, eps, real)
      : o.layout.kind === 'cylinder' ? cylinderRig(o, s, m, eps, real)
      : o.layout.kind === 'bottle' ? bottleRig(o, s, m, eps, tile)
      : ballRig(o, s, m, eps, tile);
    const rig: FullRig = { ...base, disposables: [] };
    addCutting(rig, cut, s, m, eps);
    // Pattern from the flat sheet. A ball's or bottle's sheet bends as one
    // piece with its own texture coordinates; only the offcuts need printing,
    // to match it.
    if (!bent) printPattern(rig.group);
    else printPattern(rig.paper, tile, o.layout.kind === 'ball' ? (o.around * s) / 2 : 0);
    this.rig = rig;
    this.scene.add(rig.group);

    // Poses after each step.
    this.poses = [rig.init];
    for (const st of rig.steps) {
      const next = { ...this.poses[this.poses.length - 1] };
      for (const mv of st.moves) next[mv.ch] = mv.to;
      this.poses.push(next);
    }

    // Mat, light and camera sized to the scene.
    const size = rig.size;
    const cells = (unit === 'cm' ? 5 : 2) * s;
    const matSize = size * 4;
    const gm = this.ground.material as THREE.MeshStandardMaterial;
    gm.map?.dispose();
    gm.map = matTexture(matSize / (cells * 5));
    gm.needsUpdate = true;
    this.ground.scale.set(matSize, matSize, 1);
    this.ground.position.y = -0.06; // below the outermost flat layers of paper
    this.sun.position.set(size * 0.6, size * 1.6, size * 0.9);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -size * 0.9;
    sc.right = sc.top = size * 0.9;
    sc.near = 0.1; sc.far = size * 5;
    sc.updateProjectionMatrix();
    this.camera.near = size / 200;
    this.camera.far = size * 30;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(rig.target);
    this.controls.minDistance = size * 0.3;
    this.controls.maxDistance = size * 3;

    this.step = 0;
    this.apply(this.poses[0]);
    this.setCreases(null, 0);
    this.camera.position.copy(this.viewPosition(rig.steps[0].view));
    this.userMoved = false;
    this.events.onChange(0, false);
  }

  /** Show step k (1-based) being done. 0 shows the paper before step 1. */
  go(k: number, animate = true) {
    if (!this.rig) return;
    k = Math.max(0, Math.min(this.stepCount, k));
    window.clearTimeout(this.pauseTimer);
    this.step = k;
    this.userMoved = false;
    this.setCreases(null, 0);
    if (k === 0) {
      this.anim = null;
      this.apply(this.poses[0]);
      this.moveCamera(this.rig.steps[0].view);
    } else {
      this.apply(this.poses[k - 1]);
      const st = this.rig.steps[k - 1];
      if (!animate || this.reduced) {
        this.anim = null;
        this.apply(this.poses[k]);
        this.moveCamera(st.view);
      } else {
        const hasCreases = st.moves.some((mv) => this.rig!.creases[mv.ch]);
        const dur = st.dur / this.speed;
        const lead = hasCreases ? LEAD / this.speed : 0;
        this.anim = {
          k, t0: performance.now(), dur, lead,
          total: lead + dur + (hasCreases ? 500 / this.speed : 0),
          camFrom: new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target)),
          camTo: new THREE.Spherical().setFromVector3(this.viewPosition(st.view).sub(this.targetFor(st.view))),
          targetFrom: this.controls.target.clone(),
          targetTo: this.targetFor(st.view),
        };
      }
    }
    this.events.onChange(this.step, this.playing);
    if (!this.anim) this.afterStep();
  }

  /** Play from the current step (or from the start, when finished) to the end. */
  play() {
    if (!this.rig) return;
    this.playing = true;
    this.go(this.step >= this.stepCount ? 1 : this.step + 1);
  }

  stop() {
    this.playing = false;
    window.clearTimeout(this.pauseTimer);
    this.events.onChange(this.step, false);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    this.visObs.disconnect();
    this.controls.dispose();
    this.clearRig();
    this.ground.geometry.dispose();
    (this.ground.material as THREE.MeshStandardMaterial).map?.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  // ---------- internals ----------

  private afterStep() {
    this.events.onChange(this.step, this.playing);
    if (!this.playing) return;
    if (this.step >= this.stepCount) { this.stop(); return; }
    this.pauseTimer = window.setTimeout(() => { if (this.playing) this.go(this.step + 1); }, this.reduced ? 1500 : 900);
  }

  private apply(pose: Pose) {
    if (!this.rig) return;
    for (const [k, v] of Object.entries(pose)) this.rig.ch[k]?.(v);
    for (const u of this.rig.updates) u();
  }

  /** Fold lines: fade each in before its fold starts and out after it ends. */
  private setCreases(st: StepAnim | null, e: number) {
    if (!this.rig) return;
    for (const list of Object.values(this.rig.creases)) for (const m of list) m.opacity = 0;
    if (!st || !this.anim) return;
    const { lead, dur } = this.anim;
    const fadeIn = LEAD / this.speed, fadeOut = 450 / this.speed;
    for (const mv of st.moves) {
      const list = this.rig.creases[mv.ch];
      if (!list) continue;
      const fs = lead + (mv.a ?? 0) * dur, fe = lead + (mv.b ?? 1) * dur;
      const op = ramp(e, fs - fadeIn, fs - fadeIn * 0.3) * (1 - ramp(e, fe, fe + fadeOut));
      for (const m of list) m.opacity = Math.max(m.opacity, op * 0.9);
    }
  }

  private targetFor(v: View): THREE.Vector3 {
    const t = this.rig!.target.clone();
    if (v.ty !== undefined) t.y = v.ty;
    return t;
  }

  private viewPosition(v: View): THREE.Vector3 {
    const r = this.rig!;
    const dist = r.size * 1.75 * (v.zoom ?? 1);
    const az = THREE.MathUtils.degToRad(v.az), el = THREE.MathUtils.degToRad(v.el);
    return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az))
      .multiplyScalar(dist).add(this.targetFor(v));
  }

  private moveCamera(v: View) {
    this.controls.target.copy(this.targetFor(v));
    this.camera.position.copy(this.viewPosition(v));
  }

  private frame() {
    const a = this.anim;
    if (a && this.rig) {
      const e = performance.now() - a.t0;
      const u = clamp01((e - a.lead) / a.dur);
      const st = this.rig.steps[a.k - 1];
      const from = this.poses[a.k - 1];
      const pose: Pose = { ...from };
      for (const mv of st.moves) {
        const lo = mv.a ?? 0, hi = mv.b ?? 1;
        const t = ease(clamp01((u - lo) / Math.max(1e-6, hi - lo)));
        pose[mv.ch] = from[mv.ch] + (mv.to - from[mv.ch]) * t;
      }
      this.apply(pose);
      this.setCreases(st, e);
      if (!this.userMoved) {
        // Swing the camera round while the fold lines show, before anything moves.
        const c = ease(clamp01(e / Math.max(1, Math.min(a.total, 1100 / this.speed))));
        let dTheta = a.camTo.theta - a.camFrom.theta;
        if (dTheta > Math.PI) dTheta -= 2 * Math.PI;
        if (dTheta < -Math.PI) dTheta += 2 * Math.PI;
        const sph = new THREE.Spherical(
          THREE.MathUtils.lerp(a.camFrom.radius, a.camTo.radius, c),
          THREE.MathUtils.lerp(a.camFrom.phi, a.camTo.phi, c),
          a.camFrom.theta + dTheta * c,
        );
        this.controls.target.lerpVectors(a.targetFrom, a.targetTo, c);
        this.camera.position.setFromSpherical(sph).add(this.controls.target);
      }
      if (e >= a.total) {
        this.anim = null;
        this.setCreases(null, 0);
        this.afterStep();
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private clearRig() {
    if (this.rig) {
      this.scene.remove(this.rig.group);
      // Geometry and materials made for this gift (disposing twice is harmless).
      this.rig.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry.dispose();
          for (const mat of ([] as THREE.Material[]).concat(obj.material)) {
            (mat as THREE.MeshBasicMaterial).map?.dispose();
            mat.dispose();
          }
        }
      });
      for (const d of this.rig.disposables) d.dispose();
    }
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.rig = null;
  }
}
