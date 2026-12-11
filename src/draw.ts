// SVG drawings: the paper on a cutting mat with every piece and cut, and a
// fold plan for each piece.

import { fmt, fmtSize } from './format';
import type { PackResult } from './pack';
import type { Unit, WrapOption } from './wrap';

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const n = (v: number) => +v.toFixed(3);

export interface PieceMeta { key: string; name: string; color: string }

export function drawMat(
  r: PackResult, length: number, width: number, unit: Unit, meta: Map<string, PieceMeta>,
): string {
  // Show the used part plus some of what is left, not the whole roll.
  const shown = Math.min(length, Math.max(r.usedLength + width * 0.6, width * 1.4));
  const truncated = shown < length - 1e-6;
  const pad = Math.max(shown, width) * 0.05;
  const vw = shown + pad * 2;
  const vh = width + pad * 2;
  const fs = Math.max(Math.min(shown, width) * 0.05, shown * 0.024);
  const grid = unit === 'cm' ? 5 : 2;
  const badge = Math.min(fs * 0.7, width * 0.05);

  const gridLines: string[] = [];
  for (let x = 0; x <= vw; x += grid) {
    gridLines.push(`<line x1="${n(x)}" y1="0" x2="${n(x)}" y2="${n(vh)}" class="${Math.round(x / grid) % 5 === 0 ? 'major' : ''}"/>`);
  }
  for (let y = 0; y <= vh; y += grid) {
    gridLines.push(`<line x1="0" y1="${n(y)}" x2="${n(vw)}" y2="${n(y)}" class="${Math.round(y / grid) % 5 === 0 ? 'major' : ''}"/>`);
  }

  const pieces = r.placements.map((p) => {
    const m = meta.get(p.giftId)!;
    const size = fmtSize(p.w, p.h, unit, true);
    const label = `${m.key}  ${m.name}`;
    const f1 = Math.min(fs * 1.1, p.h * 0.22, (p.w * 0.9) / Math.max(4, label.length * 0.58));
    const f2 = Math.min(f1 * 0.8, (p.w * 0.9) / Math.max(4, size.length * 0.55));
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    return `<g class="piece">
      <rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}" fill="${m.color}"/>
      <text x="${n(cx)}" y="${n(cy - f2 * 0.2)}" font-size="${n(f1)}" class="piece-name">${esc(label)}</text>
      <text x="${n(cx)}" y="${n(cy + f1 * 1.0)}" font-size="${n(f2)}" class="piece-size">${esc(size)}</text>
    </g>`;
  }).join('');

  const cuts = r.cuts.map((c, i) => {
    const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2;
    return `<g class="cut">
      <line x1="${n(c.x1)}" y1="${n(c.y1)}" x2="${n(c.x2)}" y2="${n(c.y2)}"/>
      <circle cx="${n(mx)}" cy="${n(my)}" r="${n(badge)}"/>
      <text x="${n(mx)}" y="${n(my)}" font-size="${n(badge * 1.15)}">${i + 1}</text>
    </g>`;
  }).join('');

  const left = length - r.usedLength;
  const leftText = `Left over: ${fmtSize(left, width, unit)}`;
  const leftRoom = shown - r.usedLength;
  const leftFs = fs * 0.8;
  const leftover = r.usedLength > 0 && left > 1e-6 && leftRoom > leftText.length * leftFs * 0.55 + badge * 3
    ? `<text class="leftover" x="${n(r.usedLength + leftRoom / 2 + badge)}" y="${n(width / 2)}" font-size="${n(leftFs)}">${esc(leftText)}</text>`
    : '';

  const tear = truncated
    ? `<path class="tear" d="M ${n(shown)} 0 ${Array.from({ length: 12 }, (_, i) => `L ${n(shown + (i % 2 ? -1 : 1) * pad * 0.25)} ${n(((i + 1) * width) / 12)}`).join(' ')}"/>`
    : '';

  return `<svg viewBox="${n(-pad)} ${n(-pad)} ${n(vw)} ${n(vh)}" class="mat" role="img"
      aria-label="Paper layout: ${r.placements.length} pieces and ${r.cuts.length} cuts">
    <g class="grid" transform="translate(${n(-pad)} ${n(-pad)})">${gridLines.join('')}</g>
    <rect class="paper" x="0" y="0" width="${n(shown)}" height="${n(width)}"/>
    ${tear}
    ${pieces}
    ${leftover}
    ${cuts}
  </svg>`;
}

/** The fold plan for one piece, drawn the way round the steps describe it. */
export function drawPiece(o: WrapOption, unit: Unit, color: string): string {
  const W = o.around, H = o.along;
  const pad = Math.max(W, H) * 0.09;
  const fs = Math.max(W, H) * 0.038;
  const folds: string[] = [];
  const panels: string[] = [];
  const labels: string[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    folds.push(`<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"/>`);
  const label = (x: number, y: number, t: string, size = fs, cls = '') =>
    labels.push(`<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" class="${cls}">${esc(t)}</text>`);
  const l = o.layout;

  if (l.kind === 'box') {
    const { a, b, c } = l;
    const e = o.endFlap;
    const xs = [0, a / 2, a / 2 + b, a / 2 + b + a, a / 2 + 2 * b + a, 2 * a + 2 * b];
    const y1 = e, y2 = e + c;
    panels.push(`<rect class="base" x="${n(xs[2])}" y="${n(y1)}" width="${n(a)}" height="${n(c)}"/>`);
    panels.push(`<rect class="side" x="${n(xs[1])}" y="${n(y1)}" width="${n(b)}" height="${n(c)}"/>`);
    panels.push(`<rect class="side" x="${n(xs[3])}" y="${n(y1)}" width="${n(b)}" height="${n(c)}"/>`);
    panels.push(`<rect class="lap" x="${n(xs[5])}" y="0" width="${n(o.overlap)}" height="${n(H)}"/>`);
    for (const x of xs.slice(1)) line(x, y1, x, y2);
    line(0, y1, W, y1);
    line(0, y2, W, y2);
    // Diagonal creases where the side flaps fold in at each end.
    const d = Math.min(e, b / 2);
    for (const [x0, dir] of [[xs[1], 1], [xs[2], -1], [xs[3], 1], [xs[4], -1]] as const) {
      line(x0, y1, x0 + dir * d, y1 - d);
      line(x0, y2, x0 + dir * d, y2 + d);
    }
    label(xs[2] + a / 2, y1 + c / 2, 'Box goes here', fs * 1.1, 'strong');
    label(xs[2] + a / 2, y1 + c / 2 + fs * 1.4, `${fmt(a, unit)} × ${fmt(c, unit)}`, fs * 0.9);
    if (b > fs * 2.6) {
      label(xs[1] + b / 2, y1 + c / 2, 'side', fs * 0.85, 'muted');
      label(xs[3] + b / 2, y1 + c / 2, 'side', fs * 0.85, 'muted');
    }
    label(W / 2, e / 2 + fs * 0.35, `end flap ${fmt(e, unit)}`, Math.min(fs * 0.85, e * 0.45), 'muted');
    label(W / 2, y2 + e / 2 + fs * 0.35, `end flap ${fmt(e, unit)}`, Math.min(fs * 0.85, e * 0.45), 'muted');
  } else if (l.kind === 'cylinder') {
    const e = o.endFlap;
    const body = Math.PI * l.d;
    panels.push(`<rect class="base" x="0" y="${n(e)}" width="${n(body)}" height="${n(l.h)}"/>`);
    panels.push(`<rect class="lap" x="${n(body)}" y="0" width="${n(o.overlap)}" height="${n(H)}"/>`);
    line(0, e, W, e);
    line(0, e + l.h, W, e + l.h);
    const pleats = 10;
    for (let i = 1; i < pleats; i++) {
      const x = (body * i) / pleats;
      line(x, 0, x + body / pleats / 2, e);
      line(x, H, x + body / pleats / 2, H - e);
    }
    label(body / 2, e + l.h / 2, 'Gift lies here, on its side', fs * 1.1, 'strong');
    label(body / 2, e + l.h / 2 + fs * 1.4, `${fmt(l.h, unit)} long`, fs * 0.9);
    label(body / 2, e / 2 + fs * 0.35, `pleat ${fmt(e, unit)}`, Math.min(fs * 0.85, e * 0.45), 'muted');
    label(body / 2, e + l.h + e / 2 + fs * 0.35, `pleat ${fmt(e, unit)}`, Math.min(fs * 0.85, e * 0.45), 'muted');
  } else if (l.kind === 'bottle') {
    const body = Math.PI * l.d;
    const y1 = H - l.base, y0 = l.top;
    panels.push(`<rect class="base" x="0" y="${n(y0)}" width="${n(body)}" height="${n(l.h)}"/>`);
    panels.push(`<rect class="lap" x="${n(body)}" y="0" width="${n(o.overlap)}" height="${n(H)}"/>`);
    line(0, y0, W, y0);
    line(0, y1, W, y1);
    const pleats = 10;
    for (let i = 1; i < pleats; i++) {
      const x = (body * i) / pleats;
      line(x, H, x + body / pleats / 2, y1);
    }
    label(body / 2, y0 + l.h / 2, 'Bottle lies here, on its side', fs * 1.1, 'strong');
    label(body / 2, y0 + l.h / 2 + fs * 1.4, `${fmt(l.h, unit)} tall, neck towards the top`, fs * 0.9);
    label(body / 2, y0 / 2 + fs * 0.35, `gather and tie at the neck (${fmt(l.top, unit)})`, Math.min(fs * 0.85, y0 * 0.4), 'muted');
    label(body / 2, y1 + l.base / 2 + fs * 0.35, `pleat the base ${fmt(l.base, unit)}`, Math.min(fs * 0.85, l.base * 0.45), 'muted');
  } else {
    const r = l.d / 2;
    panels.push(`<circle class="base" cx="${n(W / 2)}" cy="${n(H / 2)}" r="${n(r)}"/>`);
    folds.push(`<circle cx="${n(W / 2)}" cy="${n(H / 2)}" r="${n((Math.PI * l.d) / 2 - 1e-6)}"/>`);
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, 0], [W / 2, H], [0, H / 2], [W, H / 2]]) {
      line(W / 2 + (x - W / 2) * (r / (Math.hypot(x - W / 2, y - H / 2) || 1)), H / 2 + (y - H / 2) * (r / (Math.hypot(x - W / 2, y - H / 2) || 1)), x, y);
    }
    label(W / 2, H / 2 + fs * 0.35, 'Ball', fs * 1.1, 'strong');
    label(W / 2, H / 2 - r - fs * 0.8, 'gather all edges to the top', fs * 0.85, 'muted');
  }

  // Overall size along the top and left edges.
  const dims = `
    <g class="dim">
      <line x1="0" y1="${n(-pad * 0.45)}" x2="${n(W)}" y2="${n(-pad * 0.45)}"/>
      <text x="${n(W / 2)}" y="${n(-pad * 0.62)}" font-size="${n(fs)}">${esc(fmt(W, unit, true))}</text>
      <line x1="${n(-pad * 0.45)}" y1="0" x2="${n(-pad * 0.45)}" y2="${n(H)}"/>
      <text x="${n(-pad * 0.62)}" y="${n(H / 2)}" font-size="${n(fs)}" transform="rotate(-90 ${n(-pad * 0.62)} ${n(H / 2)})">${esc(fmt(H, unit, true))}</text>
    </g>`;

  return `<svg viewBox="${n(-pad)} ${n(-pad)} ${n(W + pad * 1.4)} ${n(H + pad * 1.4)}" class="fold" role="img"
      aria-label="Fold plan for a ${esc(fmtSize(W, H, unit, true))} piece" style="--piece:${color}">
    <rect class="sheet" x="0" y="0" width="${n(W)}" height="${n(H)}"/>
    ${panels.join('')}
    <g class="folds">${folds.join('')}</g>
    ${labels.join('')}
    ${dims}
  </svg>`;
}
