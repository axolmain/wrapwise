import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, CircleHelp, X } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from './utils/cn'
import { factor, mark, numeric, parseValue, valid, type Unit } from './model'
import { brand } from './brand'

/** The wordmark. With `href` it links there, e.g. back to the landing page. */
export function Logo({ href }: { href?: string }) {
  const Tag = href ? 'a' : 'div'
  return <Tag href={href} className="wordmark flex items-center">
    <svg width="46" height="43" viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">
      <path d="M22.5 18.9c-4.2 4.8-8.3 8.9-17.4 12.6l7 2.1 1.3 7.1c5.8-4.7 9.2-11.4 11.2-17.4 1.9 6.1 6.5 13.3 11.5 16.6l.6-7.6 7.3-2.5c-7.7-2.7-12.9-7.1-17.7-11.5z"/>
      <path fillRule="evenodd" d="M24 16.5C20.9 8.2 14.7 2.2 8.9 3.6 2.6 5.1-.8 14.1 2.5 19.2c3.8 5.7 14.8 3.9 21.6 2.1 8.5 2.3 18.5 2.1 21.8-4 2.5-4.7-.7-13.5-7.8-14.1-6.5-.5-11.6 7.1-14.1 13.3Zm-3 .7C16.8 11.4 10.2 7 7.8 10.7 5.6 14 10.9 18 21 17.2Zm6-.2c4.5-6.7 11-10.7 13.2-6.9C42.4 14.3 34.6 17.5 27 17Z"/>
      <rect x="20" y="15" width="8" height="9" rx="3"/>
    </svg>
    <span>{brand.name}</span>
  </Tag>
}

export const stages = ['Gifts', 'Paper', 'Cut plan', 'Wrap']

export function Header({ stage, go, help }: { stage: number; go: (n: number) => void; help: () => void }) {
  return <header className="site-header">
    <div className="header-inner">
      <Logo href="../" />
      <nav aria-label="Wrapping planner steps">
        <ol className="stepper flex items-center">
          {stages.map((item, i) => <li key={item} className={cn('flex items-center', i === stage && 'active', i < stage && 'done')}>
            {i !== 0 && <span className="connector" aria-hidden="true" />}
            <button type="button" onClick={() => go(i)} aria-current={stage === i ? 'step' : undefined} aria-label={`Step ${i + 1}: ${item}`}>
              <span className="step-index">{i < stage ? <Check size={16} strokeWidth={2.7} /> : i + 1}</span>{item}
            </button>
          </li>)}
        </ol>
      </nav>
      <button type="button" className="help-link inline-flex items-center gap-2" onClick={help}>
        <CircleHelp size={20} strokeWidth={1.8} />Help
      </button>
    </div>
  </header>
}

export function Heading({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return <div className="intro flex justify-between items-center gap-4">
    <div className="min-w-0">
      <h1 tabIndex={-1}><span>{title}<svg className="rays" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M6 20 10 5M15 24 29 11M20 33 35 29" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </svg></span></h1>
      {subtitle && <p className="subtitle">{subtitle}</p>}
    </div>
    {action}
  </div>
}

export function UnitSwitch({ value, change }: { value: Unit; change: (unit: Unit) => void }) {
  return <div className="units flex items-center gap-3" role="group" aria-label="Measurement units">
    <span>Units</span>
    <div className="toggle flex items-center">
      {(['cm', 'in'] as const).map(unit => <button key={unit} type="button" aria-label={unit === 'cm' ? 'Centimeters' : 'Inches'}
        aria-pressed={unit === value} onClick={() => change(unit)}>
        {unit === value && <motion.span className="toggle-fill" layoutId="units" transition={{ duration: .18 }} />}
        <span className="relative">{unit}</span>
      </button>)}
    </div>
  </div>
}

export function Modal({ label, onClose, children, large = false }: {
  label: string; onClose: () => void; children: ReactNode; large?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog ref={ref} className={cn('modal', large && 'large')} aria-label={label}
    onCancel={e => { e.preventDefault(); onClose() }}
    onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="modal-content">
      <button type="button" className="icon-button close-modal" aria-label="Close dialog" onClick={onClose}><X size={19}/></button>
      {children}
    </div>
  </dialog>
}

export function MeasurementField({ label, value, unit, change, optional = false }: {
  label: string; value: number; unit: Unit; change: (n: number) => void; optional?: boolean
}) {
  const id = useId()
  const [text, setText] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const display = value < 0 ? '' : numeric(value, unit)
  const invalid = !valid(value, optional ? 0 : .01)
  const error = invalid && (dirty || text === null)
  const title = value > 100000 ? `Maximum ${numeric(100000, unit)} ${unit}`
    : optional ? 'Use zero or more' : 'Enter a positive size'
  return <div className="field min-w-0">
    <label htmlFor={id}>{label}</label>
    <div className={cn('input-wrap', error && 'invalid')}>
      <input type="text" id={id} autoComplete="off" inputMode="decimal" spellCheck={false}
        value={text ?? display} placeholder="0" aria-invalid={invalid}
        aria-describedby={error ? `${id}-unit ${id}-err` : `${id}-unit`}
        onFocus={e => { setText(display); e.currentTarget.select() }}
        onBlur={() => { setText(null); setDirty(true) }}
        onChange={e => { setText(e.target.value); change(parseValue(e.target.value, unit)) }}
        onKeyDown={e => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          const next = Math.max(optional ? 0 : mark(unit), Math.max(0, value) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? factor(unit) : mark(unit)))
          setText(numeric(next, unit))
          change(next)
        }} />
      <span id={`${id}-unit`} aria-label={unit === 'cm' ? 'centimeters' : 'inches'}>{unit}</span>
    </div>
    {error && <small className="error" id={`${id}-err`}>{title}</small>}
  </div>
}