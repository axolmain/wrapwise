import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Plus, Ruler, SlidersHorizontal, Trash2, Zap } from 'lucide-react'
import { art } from './art'
import { defaults, giftSize, measure, presets, shapes, valid, type Gift, type Paper, type Shape, type Unit } from './model'
import { MeasurementField, Modal } from './ui'
import { cn } from './utils/cn'
import { giftPreview, paperPreview } from './visual/preview'
import { minTrim } from './planner'
import type { BallStyle } from './sizing'
import { Viewer } from './visual/Viewer'

const shapeNames = Object.keys(shapes) as Shape[]

function Presets({ unit, choose }: { unit: Unit; choose: (preset: Omit<Gift, 'id'>) => void }) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return <div className="preset-wrap" ref={menu}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
    onKeyDown={e => {
      if (e.key === 'Escape') { setOpen(false); button.current?.focus() }
      if (!open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
      e.preventDefault()
      const list = Array.from(e.currentTarget.querySelectorAll('button'))
      const i = list.indexOf(e.target as HTMLButtonElement)
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus()
    }}>
    <button type="button" className="preset-button inline-flex items-center" aria-expanded={open} ref={button}
      aria-controls={open ? 'presets' : undefined} onClick={() => setOpen(v => !v)}>
      <Zap size={16} strokeWidth={2} />Quick presets<ChevronDown className={cn('chevron', open && 'up')} size={16} />
    </button>
    <AnimatePresence>{open && <motion.div id="presets" role="group" aria-label="Common gift presets" className="preset-popover"
      initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: .13 }}>
      {presets.map(p => <button key={p.name} type="button" onClick={() => { choose(p); setOpen(false); button.current?.focus() }}>
        <img src={art[p.shape]} alt="" />
        <span>{p.name}</span><small>{giftSize(p, unit)}</small>
      </button>)}
      <p>Starting sizes only. Check your own gift before cutting.</p>
    </motion.div>}</AnimatePresence>
  </div>
}

export function GiftTabs({ gifts, index, select, remove }: { gifts: Gift[]; index: number; select: (i: number) => void; remove?: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const active = list.current?.children[index] as HTMLElement | undefined
    if (list.current && active) {
      const node = list.current
      if (active.offsetLeft < node.scrollLeft || active.offsetLeft + active.clientWidth > node.scrollLeft + node.clientWidth) {
        node.scrollLeft = active.offsetLeft - 8
      }
    }
  }, [index])
  if (gifts.length < 2) return null
  return <div className="gift-tabs flex items-center justify-between gap-4">
    <div className="tab-list flex items-center" role="group" aria-label="Select a gift" ref={list}>
      {gifts.map((gift, i) => <button type="button" key={gift.id} aria-pressed={i === index} onClick={() => select(i)}>
        <img alt="" src={art[gift.shape]} /><span>{gift.name || `Gift ${i + 1}`}</span>
      </button>)}
    </div>
    {remove && <button type="button" className="remove-button" onClick={() => setConfirming(true)} aria-label="Remove selected gift">
      <Trash2 size={17} /><span>Remove</span>
    </button>}
    {confirming && <Modal label="Remove gift" onClose={() => setConfirming(false)}>
      <h2>Remove this gift?</h2>
      <p>{gifts[index].name || 'This gift'} will be removed from your list.</p>
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={() => setConfirming(false)}>Cancel</button>
        <button type="button" className="primary" onClick={() => { setConfirming(false); remove?.() }}>Remove gift</button>
      </div>
    </Modal>}
  </div>
}

function Selected() {
  return <motion.span aria-hidden="true" className="selected-mark" initial={{ scale: .5 }} animate={{ scale: 1 }}>
    <Check size={12} strokeWidth={3} />
  </motion.span>
}

interface GiftProps {
  gift: Gift
  unit: Unit
  change: (gift: Gift) => void
  add: () => void
}

export function GiftEditor({ gift, unit, change, add }: GiftProps) {
  const { shape, length, width, height, diameter } = gift
  const model = useMemo(() => giftPreview(gift, unit), [shape, length, width, height, diameter, unit])
  const [touched, setTouched] = useState(false)
  const update = (patch: Partial<Gift>) => change({ ...gift, ...patch })
  const invalid = !gift.name.trim()
  return <div className="editor-grid">
    <div className="form-fields">
      <div className="field">
        <div className="label-row flex items-center justify-between">
          <label htmlFor="gift-name">Gift name</label>
          <Presets unit={unit} choose={preset => {
            const name = gift.name.trim()
            const automatic = !name || /^Gift \d+$/.test(name) || presets.some(p => p.name === name)
            update({ ...preset, name: automatic ? preset.name : name })
          }}/>
        </div>
        <div className={cn('input-wrap', invalid && touched && 'invalid')}>
          <input id="gift-name" type="text" autoComplete="off" value={gift.name} maxLength={48} placeholder="e.g. Alex's book"
            aria-invalid={invalid} onFocus={e => e.currentTarget.select()} onBlur={() => setTouched(true)}
            onChange={e => update({ name: e.target.value })} />
        </div>
        {invalid && touched && <small className="error">Give this gift a name.</small>}
      </div>
      <fieldset>
        <legend>Shape</legend>
        <div className="options grid grid-cols-4">
          {shapeNames.map(name => <button type="button" key={name} aria-pressed={shape === name}
            onClick={() => { if (shape !== name) update({ shape: name, ...defaults[name] }) }}>
            {shape === name && <Selected />}
            <img alt="" draggable={false} className={`object-icon ${name}`} src={art[name]} />
            {shapes[name].label}
          </button>)}
        </div>
      </fieldset>
      <div className="dimension-row grid grid-flow-col auto-cols-fr" key={shape}>
        {shapes[shape].fields.map(field => <MeasurementField key={field} unit={unit}
          label={shape === 'bottle' && field === 'diameter' ? 'Widest diameter' : field[0].toUpperCase() + field.slice(1)}
          value={gift[field]} change={n => update({ [field]: n })} />)}
      </div>
      {shape === 'ball' && <fieldset>
        <legend>How to wrap it</legend>
        <div className="style-options grid grid-cols-2">
          {ballStyles.map(({ style, label, hint }) => <button type="button" key={style}
            aria-pressed={(gift.ballStyle ?? 'gather') === style} onClick={() => update({ ballStyle: style })}>
            {(gift.ballStyle ?? 'gather') === style && <Selected />}
            <strong>{label}</strong><span>{hint}</span>
          </button>)}
        </div>
      </fieldset>}
    </div>
    <button type="button" className="add-button flex items-center justify-center gap-2" onClick={add}>
      <Plus size={19} strokeWidth={2} />Add another gift
    </button>
    <Viewer item={model} label={shapes[shape].fields.every(d => valid(gift[d])) ? `${shapes[shape].label}, ${giftSize(gift, unit)}` : 'Gift preview, measurements incomplete'} />
  </div>
}

const ballStyles: { style: BallStyle; label: string; hint: string }[] = [
  { style: 'gather', label: 'Gathered top', hint: 'Paper brought up all round and tied on top, like a pouch.' },
  { style: 'candy', label: 'Candy wrap', hint: 'Rolled in a tube and tied at both ends, like a sweet.' },
]

interface PaperProps {
  paper: Paper
  unit: Unit
  change: (paper: Paper) => void
}

export function PaperEditor({ paper, unit, change }: PaperProps) {
  const [open, setOpen] = useState(!valid(paper.overlap) || !valid(paper.extra, 0))
  const update = (patch: Partial<Paper>) => change({ ...paper, ...patch })
  const model = useMemo(() => paperPreview(paper, unit), [paper.length, paper.width, paper.kind, unit])
  const roll = paper.kind === 'roll'
  return <div className="editor-grid paper-grid">
    <div className="form-fields">
      <fieldset>
        <legend>Paper type</legend>
        <div className="options grid grid-cols-2">
          {(['roll', 'sheet'] as const).map(kind => <button type="button" key={kind} aria-pressed={paper.kind === kind} onClick={() => update({ kind })}>
            {paper.kind === kind && <Selected />}
            <img className="object-icon" alt="" draggable={false} src={art[kind]} />
            {kind === 'roll' ? 'Roll' : 'Fixed sheet'}
          </button>)}
        </div>
      </fieldset>
      <div>
        <div className="dimension-row grid grid-cols-2">
          <MeasurementField label={roll ? 'Length left' : 'Length'} value={paper.length} unit={unit} change={length => update({ length })} />
          <MeasurementField label="Width" value={paper.width} unit={unit} change={width => update({ width })} />
        </div>
        <p className="field-note flex gap-2 items-start"><Ruler size={16} />{roll ? 'Measure along the roll, then across its open edge.' : 'Use the flat, uncut area of a single sheet.'}</p>
      </div>
      <div className="allowances">
        <button type="button" className="flex items-center justify-between w-full" aria-expanded={open} onClick={() => {
          if (!open || (valid(paper.overlap) && valid(paper.extra, 0))) setOpen(!open)
        }}>
          <span className="inline-flex gap-2 items-center"><SlidersHorizontal size={17} />Wrapping allowances</span>
          <ChevronDown size={18} className={cn('chevron', open && 'up')} />
        </button>
        {!open ? <p className="field-note">{measure(paper.overlap, unit)} seam overlap, {measure(paper.extra, unit)} extra at each end</p> :
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div className="dimension-row grid grid-cols-2">
              <MeasurementField label="Seam overlap" value={paper.overlap} unit={unit} change={overlap => update({ overlap })} />
              <MeasurementField label="Extra at each end" value={paper.extra} unit={unit} change={extra => update({ extra })} optional />
            </div>
            <p className="field-note">The overlap includes the {unit === 'cm' ? '1 cm' : '3/8 in'} you fold under for a clean seam. The extra is on top of the paper needed to close each end. Pieces round up to the next {unit === 'cm' ? '0.5 cm' : '1/8 in'}, and strips narrower than {measure(minTrim(unit), unit)} stay on the piece instead of being cut off.</p>
          </motion.div>}
      </div>
    </div>
    <Viewer item={model} label={valid(paper.width) && valid(paper.length) ? `${roll ? 'Roll' : 'Sheet'}, length ${measure(paper.length, unit)}, width ${measure(paper.width, unit)}` : 'Paper preview, measurements incomplete'} />
  </div>
}