import { useId, useLayoutEffect, useRef, useState } from 'react'
import { dimensions, measure, type Unit } from './model'
import type { Piece, Plan, Rect } from './planner'

function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 500, h: 300 })
  useLayoutEffect(() => {
    const resize = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }))
    if (ref.current) resize.observe(ref.current)
    return () => resize.disconnect()
  }, [])
  return { ref, ...size }
}

function Ruler({ x, y, length, vertical = false, label }: { x: number; y: number; length: number; vertical?: boolean; label: string }) {
  return <g transform={`translate(${x},${y}) ${vertical ? 'rotate(-90)' : ''}`}>
    <path d={`M0 4v-8 M0 0h${length} M${length} 4v-8`} fill="none" stroke="#877f75" />
    <text x={length / 2} y={-7} fontSize={13} fontWeight="600" fill="#534c43" textAnchor="middle">{label}</text>
  </g>
}

export const colors = ['#f7b69c', '#addcd0', '#f4d58c', '#bdd5ed', '#d3bfde', '#eab8bc']
export const swatch = (index: number) => colors[index % colors.length]

export function PaperMap({ plan, current, checked, onChoose }: {
  plan: Plan; current: number; checked: number[]; onChoose: (number: number) => void
}) {
  const { ref, w, h } = useSize()
  const id = useId()
  const { unit, paper } = plan
  const compact = w < 450
  const roll = paper.kind === 'roll'
  const visible = roll ? Math.min(paper.length, plan.length + Math.max(plan.length, paper.width) * .85) : paper.length
  const scale = Math.max(.001, Math.min((w - (compact ? 66 : 96)) / visible, (h - 63) / paper.width))
  const x = (w - visible * scale) / 2 + 16
  const y = (h - paper.width * scale) / 2 + 12
  const attrs = (r: Rect) => ({ x: x + r.x * scale, y: y + r.y * scale, width: Math.max(0, Math.min(r.l, visible - r.x) * scale), height: r.w * scale })
  const label = (r: Rect, name: string, code: string, sub: string) => {
    const { x, y, width, height } = attrs(r)
    const font = compact ? 12 : 14
    const canFit = width > 65 && height > font + 12
    const twoLines = canFit && height > 58 && width > sub.length * (font - 1) * .52 + 10
    const max = Math.floor((width - 13) / (font * .65))
    const title = name.length <= max ? name : !code ? 'Save' : name.slice(0, Math.max(2, max - 1)) + '\u2026'
    if (width < 30 || height < 22) return
    return <g transform={`translate(${x + width / 2}, ${y + height / 2})`} textAnchor="middle" fill="#39332e" fontSize={font}>
      <text y={twoLines ? -4 : 4} fontWeight={680}>{canFit ? title : code}</text>
      {twoLines && <text y={15} fontSize={font - 1} fontWeight="490">{sub}</text>}
    </g>
  }
  const truncated = visible + .00001 < paper.length
  return <div className="map-canvas" ref={ref}>
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label={`Straight cut layout on ${dimensions([paper.length, paper.width], unit)} of paper`} role="img">
      <defs>
        <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
          <rect width="8" height="8" fill="#f3f0e9"/><path d="M0 0v8" stroke="#e1dcd2" strokeWidth="2"/>
        </pattern>
      </defs>
      <Ruler x={x} y={y - 12} length={(truncated ? plan.length : visible) * scale} label={measure(truncated ? plan.length : paper.length, unit)} />
      <Ruler x={x - 12} y={y + paper.width * scale} length={paper.width * scale} label={measure(paper.width, unit)} vertical />
      <rect x={x} y={y} width={visible * scale} height={paper.width * scale} fill={`url(#${id})`} />
      {plan.placements.map((p, i) => <g key={p.piece.gift.id}>
        <title>{p.piece.gift.name}: {dimensions([p.l, p.w], unit)}</title>
        <rect {...attrs(p)} fill={swatch(i)} />
        {label(p, p.piece.gift.name, String(i + 1), dimensions([p.l, p.w], unit))}
      </g>)}
      {plan.leftovers.map((r, i) => <g key={i}>
        {label(r, roll && r.x === plan.length ? 'On the roll' : 'Left over', '', dimensions([r.l, r.w], unit))}
      </g>)}
      <rect x={x} y={y} width={visible * scale} height={paper.width * scale} stroke="#928675" strokeWidth=".9" fill="none" />
      {truncated && <path d={`M${x + visible * scale - 4},${y}v${paper.width * scale}`} fill="none" stroke="#a69280" strokeWidth="8" strokeDasharray="2 3"/>}
      {[...plan.cuts].sort((a, b) => Number(a.number === current) - Number(b.number === current)).map(cut => {
        const r = attrs(cut.source)
        const vertical = cut.direction === 'x'
        const u = r.x + (vertical ? cut.offset * scale : 0)
        const v = r.y + (vertical ? 0 : cut.offset * scale)
        const line = `M${u},${v}${vertical ? 'v' + r.height : 'h' + r.width}`
        const active = cut.number === current
        const done = checked.includes(cut.number)
        const color = done ? '#376b56' : active ? '#ce3d1d' : '#584c41'
        const cx = vertical ? u : u + Math.min(25, r.width * .22)
        const cy = vertical ? v + Math.min(25, r.height * .22) : v
        return <g key={cut.number} className="cut-line" onClick={() => onChoose(cut.number)}>
          <path d={line} stroke="#fff" strokeWidth={active ? 4 : 2.5} />
          <path d={line} stroke={color} strokeWidth={active ? 2.3 : 1.5} strokeDasharray={done ? undefined : '5 4'} />
          <path d={line} stroke="transparent" strokeWidth="14" />
          {(active || (plan.cuts.length < 12 && (vertical ? r.height : r.width) > 45)) && <g>
            <circle cx={cx} cy={cy} r={active ? 12 : 10.5} fill={color} stroke="white" strokeWidth="1.4"/>
            <text x={cx} y={cy + 4} fill="white" fontWeight={680} fontSize={12} textAnchor="middle">{cut.number}</text>
          </g>}
        </g>
      })}
    </svg>
  </div>
}

/**
 * The fold plan for one piece, the way round the guide uses it: pattern side
 * down, the `around` edge running left to right, the far edge at the top.
 */
export function FlatGuide({ piece: p, unit }: { piece: Piece; unit: Unit }) {
  const { ref, w, h } = useSize()
  const id = useId()
  const o = p.option
  const l = o.layout
  const W = o.around, H = o.along
  const k = Math.max(.001, Math.min((w - 74) / W, (h - 69) / H))
  const a = W * k, b = H * k
  const x0 = (w - a) / 2 + 12, y0 = (h - b) / 2 + 11
  const m = (n: number) => measure(n, unit)
  const hem = unit === 'cm' ? 1 : 2.54 * 3 / 8
  const folds: [number, number, number, number][] = []
  const labels: { x: number; y: number; text: string; strong?: boolean }[] = []
  let gift: React.ReactNode = null
  let key: string[] = ['Folds']
  const line = (x1: number, y1: number, x2: number, y2: number) => folds.push([x1 * k, y1 * k, x2 * k, y2 * k])
  const gold = { fill: '#fae9d5', stroke: '#8e6541', strokeWidth: 1.3 }

  if (l.kind === 'box') {
    const e = o.endFlap, { a: fa, b: fb, c } = l
    const xs = [0, fa / 2, fa / 2 + fb, fa / 2 + fb + fa, fa / 2 + 2 * fb + fa]
    gift = <rect x={xs[2] * k} y={e * k} width={fa * k} height={c * k} {...gold} />
    for (const x of xs.slice(1)) line(x, e, x, e + c)
    line(0, e, W, e)
    line(0, e + c, W, e + c)
    const d = Math.min(e, fb / 2)
    for (const [x, dir] of [[xs[1], 1], [xs[2], -1], [xs[3], 1], [xs[4], -1]] as const) {
      line(x, e, x + dir * d, e - d)
      line(x, e + c, x + dir * d, e + c + d)
    }
    labels.push({ x: xs[2] + fa / 2, y: e + c / 2, text: 'Box', strong: true })
    labels.push({ x: W / 2, y: e / 2, text: `${m(e)} to fold` }, { x: W / 2, y: e + c + e / 2, text: `${m(e)} to fold` })
  } else if (l.kind === 'cylinder' || l.kind === 'bottle' || l.style === 'candy') {
    const body = Math.PI * l.d
    const [top, len, base] = l.kind === 'cylinder' ? [o.endFlap, l.h, o.endFlap]
      : l.kind === 'bottle' ? [l.top, l.h, l.base]
      : [l.tail, Math.PI * l.d / 2, l.tail]
    const r = Math.min(body / 2, len / 2) * .3
    gift = l.kind === 'bottle'
      ? <path d={`M${body * .3 * k} ${(top + len) * k}v${-len * .58 * k}l${body * .12 * k},${-len * .16 * k}v${-len * .26 * k}h${body * .16 * k}v${len * .26 * k}l${body * .12 * k},${len * .16 * k}v${len * .58 * k}Z`} {...gold} />
      : l.kind === 'ball'
        ? <ellipse cx={body / 2 * k} cy={(top + len / 2) * k} rx={body / 2 * k} ry={len / 2 * k} {...gold} />
        : <rect x={0} y={top * k} width={body * k} height={len * k} rx={r * k} {...gold} />
    line(0, top, W, top)
    line(0, top + len, W, top + len)
    const pleats = 9
    for (let i = 0; i < pleats; i++) {
      const x = body * (i + .5) / pleats
      if (l.kind === 'cylinder') line(x, 0, x + body / pleats / 2, top)
      if (l.kind !== 'ball') line(x, H, x + body / pleats / 2, H - base)
    }
    labels.push({ x: body / 2, y: top + len / 2, text: l.kind === 'bottle' ? 'Bottle, neck up' : l.kind === 'ball' ? 'Ball' : 'Gift', strong: true })
    const ends = l.kind === 'cylinder' ? ['pleat', 'pleat'] : l.kind === 'bottle' ? ['gather and tie', 'pleat the base'] : ['twist and tie', 'twist and tie']
    labels.push({ x: body / 2, y: top / 2, text: `${ends[0]} ${m(top)}` }, { x: body / 2, y: top + len + base / 2, text: `${ends[1]} ${m(base)}` })
    key = l.kind === 'cylinder' ? ['Folds and pleats'] : l.kind === 'bottle' ? ['Pleats and gather'] : ['Gather lines']
  } else {
    const r = l.d / 2, cx = W / 2, cy = H / 2
    gift = <circle cx={cx * k} cy={cy * k} r={r * k} {...gold} />
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, 0], [W / 2, H], [0, H / 2], [W, H / 2]]) {
      const d = Math.hypot(x - cx, y - cy) || 1
      line(cx + (x - cx) * r / d, cy + (y - cy) * r / d, x, y)
    }
    labels.push({ x: cx, y: cy, text: 'Ball', strong: true }, { x: cx, y: cy - r - Math.min(cy - r, 3) / 2, text: 'bring every edge up to the top' })
    key = ['Gather lines']
  }
  const lap = l.kind === 'ball' && l.style === 'gather' ? 0 : o.overlap
  const guide = `Piece ${dimensions([W, H], unit)}, pattern side down.`
  return <div className="flat-guide">
    <div className="flat-drawing" ref={ref}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={guide}>
        <defs>
          <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#ffe7da"/><path d="M0 0v6" stroke="#f0b59d" strokeWidth="3"/>
          </pattern>
        </defs>
        <g transform={`translate(${x0},${y0})`}>
          <Ruler x={0} y={-12} length={a} label={m(W)} />
          <Ruler x={-12} y={b} length={b} label={m(H)} vertical />
          <rect width={a} height={b} fill="#fffefa" stroke="#988e80" />
          {lap > 0 && <rect x={(W - lap) * k} width={lap * k} height={b} fill={`url(#${id})`} />}
          {lap > 0 && <path d={`M${(W - hem) * k} 0v${b}`} stroke="#cb4825" strokeDasharray="3 2" strokeWidth="1.7" />}
          {gift}
          <g fill="none" stroke="#427c80" strokeDasharray="5 4" strokeWidth="1.3">
            {folds.map(([x1, y1, x2, y2], i) => <path key={i} d={`M${x1} ${y1}L${x2} ${y2}`} />)}
          </g>
          {labels.map(({ x, y, text, strong }, i) => <text key={i} x={x * k} y={y * k + 4} textAnchor="middle"
            fontSize={strong ? 12.5 : 11} fontWeight={strong ? 660 : 540} fill={strong ? '#674025' : '#5c574f'}>{text}</text>)}
          <text x={a / 2} y={b + 16} textAnchor="middle" fontWeight="540" fontSize={11.5} fill="#5c574f">Near edge</text>
        </g>
      </svg>
    </div>
    <div className="diagram-key">
      <span><i className="key-fold"/>{key[0]}</span>
      {lap > 0 && <><span><i className="key-hem"/>Fold {m(hem)} under</span><span><i className="key-seam"/>Overlap</span></>}
    </div>
  </div>
}
