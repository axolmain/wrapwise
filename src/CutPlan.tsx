import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Expand, LayoutTemplate, Printer, Scissors, TriangleAlert } from 'lucide-react'
import { dimensions, measure } from './model'
import { cutTitle, type Cut, type Plan, type Rect } from './planner'
import { Heading, Modal } from './ui'
import { PaperMap, swatch } from './Diagram'
import { cn } from './utils/cn'
import './cut.css'

function summary({ paper, placements, unit, length, leftovers }: Plan) {
  const rem = paper.length - length
  if (!placements.length) return 'Keep the paper uncut for now. Try a larger piece or a different wrapping method.'
  if (paper.kind === 'roll' && rem > 1e-6) return <>Take <strong>{measure(length, unit)}</strong> off your roll. You will have <strong>{measure(rem, unit)}</strong> left on the roll.</>
  const largest = [...leftovers].sort((a, b) => b.w * b.l - a.w * a.l)[0]
  if (largest) return <>{paper.kind === 'roll' ? `Use all ${measure(paper.length, unit)} of the roll.` : `Start with your ${dimensions([paper.length, paper.width], unit)} sheet.`} Save the largest offcut: <strong>{dimensions([largest.l, largest.w], unit)}</strong>.</>
  return `A perfect fit. Your entire ${paper.kind} will be used with no offcuts.`
}

function instruction({ source: r, from, direction, number, save }: Cut, plan: Plan) {
  const { unit, paper } = plan
  const span = measure(direction === 'x' ? r.w : r.l, unit)
  if (number === 1 && direction === 'x' && save && paper.kind === 'roll') return `Start at the free end. Cut straight across the full ${span} width.`
  const section = from ? `Use the ${from.side} piece from cut ${from.number} (${dimensions([r.l, r.w], unit)}). ` : ''
  return `${section}Cut ${direction === 'x' ? 'down' : 'across'} the full ${span}.${save ? ` Save the ${direction === 'x' ? 'right' : 'bottom'} strip.` : ''}`
}

export function CutPlan({ plan, checked, change }: { plan: Plan; checked: number[]; change: (numbers: number[]) => void }) {
  const [zoom, setZoom] = useState(false)
  const [focus, setFocus] = useState<number>()
  const { paper, placements, excluded, cuts, unit, leftovers } = plan
  const current = focus ?? cuts.find(c => !checked.includes(c.number))?.number ?? (zoom ? cuts.length : 0)
  const selectCut = (n: number) => setFocus(n)
  const rect = (r: Rect) => dimensions([r.l, r.w], unit)
  const offcuts = leftovers.filter(r => paper.kind === 'sheet' || r.x !== plan.length)
  const map = <PaperMap plan={plan} current={current} onChoose={selectCut} checked={checked} />
  const print = <button type="button" className="secondary print-button" onClick={() => window.print()} aria-label="Print cut plan"><Printer size={17}/><span>Print cut plan</span></button>

  return <div className="cut-step">
    <Heading title="Your cut plan" subtitle={summary(plan)} action={placements.length > 0 ? print : undefined} />
    {!!excluded.length && <section className="fit-notice" aria-live="polite">
      <TriangleAlert size={21} />
      <div><h2>{excluded.length === 1 ? "One gift won't fit" : `${excluded.length} gifts won't fit`} on this {paper.kind}</h2>
        {excluded.map(({ piece, tooBig }) => <p key={piece.gift.id}>
          <strong>{piece.gift.name}</strong> needs {dimensions([piece.along, piece.around], unit)}.
          {tooBig ? ' Try a wider sheet, tape two pieces together to make a larger sheet or use a gift bag.'
            : ' There is not enough room alongside the other gifts. Use a second sheet or a longer roll.'}
        </p>)}
        {!!placements.length && <p>The plan below is for the {placements.length === 1 ? 'gift that fits' : `${placements.length} gifts that fit`}.</p>}
      </div>
    </section>}
    {!!placements.length && <div className="plan-grid">
      <div>
        <div className="map-panel">
          <div className="flex items-center justify-between">
            <span className="view-title inline-flex items-center gap-2"><LayoutTemplate size={17}/>{paper.kind === 'roll' ? 'Roll' : 'Sheet'} layout</span>
            <button type="button" className="icon-button" aria-label="Expand cut layout" onClick={() => setZoom(true)}><Expand size={17} /></button>
          </div>
          {map}
        </div>
        <ul className="piece-list" aria-label="Paper pieces">
          {placements.map((p, i) => <li key={p.piece.gift.id}>
            <span className="swatch" style={{ backgroundColor: swatch(i) }} />
            <span>{p.piece.gift.name}</span><strong>{rect(p)}</strong>
          </li>)}
          {offcuts.length > 0 && <li className="scraps"><span className="swatch" /><span>Offcuts to save</span>
            <span>{offcuts.map(rect).join(', ')}</span>
          </li>}
        </ul>
      </div>
      <section className="order-section">
        <h2 className="flex items-center gap-3"><Scissors size={22} />{cuts.length > 0 ? 'Cut in this order' : 'No cuts needed'}</h2>
        <p>{cuts.length ? 'Keep the paper facing the same way as the diagram. Check off each cut as you go.' : 'Your paper is already the right size. You can go straight to wrapping.'}</p>
        <ol className="cut-list">
          {cuts.map(cut => {
            const n = cut.number
            const done = checked.includes(n)
            return <li key={n} className={cn(current === n && 'current', done && 'finished')}>
              <button type="button" className="cut-instruction" aria-pressed={current === n} onClick={() => selectCut(n)}>
                <span className="cut-number">{n}</span>
                <span><strong>{cutTitle(cut, plan)}</strong><span>{instruction(cut, plan)}</span></span>
              </button>
              <button type="button" className="cut-check" role="checkbox" aria-checked={done} aria-label={`Cut ${n} completed`}
                onClick={() => {
                  change(done ? checked.filter(k => k !== n) : [...checked, n])
                  setFocus(undefined)
                }}><span>{done && <Check size={15} strokeWidth={2.6}/>}</span></button>
            </li>
          })}
        </ol>
        <p className="rounding">Includes overlap, a folded edge and room to close the ends. Sizes rounded up to {unit === 'cm' ? '0.5 cm' : '1/8 in'}.</p>
      </section>
    </div>}
    {zoom && <Modal label="Cut layout" onClose={() => setZoom(false)} large>
      <div className="expanded-map">
        <h2>Cut layout</h2>{map}
        {current > 0 ? <div className="map-controls flex items-center justify-between gap-3">
          <button className="icon-button" aria-label="Previous cut" disabled={current === 1} onClick={() => setFocus(current - 1)}><ArrowLeft size={18}/></button>
          <p aria-live="polite"><strong>{current}. {cutTitle(cuts[current - 1], plan)}.</strong> {instruction(cuts[current - 1], plan)}</p>
          <button className="icon-button" aria-label="Next cut" disabled={current === cuts.length} onClick={() => setFocus(current + 1)}><ArrowRight size={18}/></button>
        </div> : <p>{summary(plan)}</p>}
      </div>
    </Modal>}
  </div>
}