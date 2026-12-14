import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Box, Check, ChevronDown, FoldVertical, Lightbulb, ListVideo, Pause, Play, RotateCcw } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { art } from './art'
import { GiftTabs } from './Editors'
import { FlatGuide } from './Diagram'
import { lessons, supplies } from './lessons'
import { dimensions, measure } from './model'
import { cutsFor, type Plan } from './planner'
import { Heading } from './ui'
import { PlayerViewer } from './visual/PlayerViewer'
import type { CutSides, StepTime } from './wrap3d'
import './wrap.css'

interface Props {
  plan: Plan
  giftIndex: number
  step: number
  jump: (index: number, step: number) => void
  go: (n: number) => void
  helpOpen: boolean
}

export function Wrap({ plan, giftIndex, step, jump, go, helpOpen }: Props) {
  const reduced = useReducedMotion()
  const [flat, setFlat] = useState(false)
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(!reduced)
  const [all, setAll] = useState(false)
  const [time, setTime] = useState(reduced ? 1 : 0)
  const current = useRef(time)
  const guide = useRef<HTMLDivElement>(null)
  const placement = plan.placements[giftIndex]
  const piece = placement.piece
  const gift = piece.gift
  const gifts = useMemo(() => plan.placements.map(v => v.piece.gift), [plan])
  const steps = useMemo(() => lessons(plan, placement), [plan, placement])
  const cuts = useMemo(() => cutsFor(plan, placement), [plan, placement])
  const lesson = steps[step]
  const [times, setTimes] = useState<StepTime[]>([])
  const duration = times[step]?.total ?? 4000
  // How much paper lies past each edge of this piece and gets cut away, in the
  // animation's directions: across the piece (around) is x, along it is z.
  const cut = useMemo((): CutSides => {
    const { paper } = plan
    const r = placement
    const side = { l: r.x, r: paper.length - r.x - r.l, t: r.y, b: paper.width - r.y - r.w }
    return r.rotated ? { xMinus: side.l, xPlus: side.r, zMinus: side.t, zPlus: side.b }
      : { xMinus: side.t, xPlus: side.b, zMinus: side.l, zPlus: side.r }
  }, [plan, placement])
  const lastStep = step === steps.length - 1
  const lastGift = giftIndex === gifts.length - 1
  const final = lastStep && lastGift
  const progress = Math.min(1, time)
  const waiting = progress === 1 && all && playing
  const size = dimensions([piece.around, piece.along], plan.unit)
  const caption = lesson.action === 'cut' && cuts.length ? `Cut along the red lines` : undefined

  function seek(value: number) {
    setTime(value)
    current.current = value
  }

  function select(i: number, n: number, automatic = false) {
    if (!automatic) setAll(false)
    setPlaying(automatic || !reduced)
    seek(reduced && !automatic ? 1 : 0)
    jump(i, n)
  }

  function next(automatic = false) {
    if (final) {
      if (!automatic) go(4)
      setAll(false)
      setPlaying(false)
    } else if (lastStep) select(giftIndex + 1, 0, automatic)
    else select(giftIndex, step + 1, automatic)
  }

  function back() {
    if (step > 0) select(giftIndex, step - 1)
    else if (giftIndex > 0) select(giftIndex - 1, lessons(plan, plan.placements[giftIndex - 1]).length - 1)
    else go(2)
  }

  function togglePlay() {
    if (!playing && time >= 1) seek(0)
    setPlaying(!playing)
  }

  function playAll() {
    if (all) {
      setPlaying(false)
      setAll(false)
      return
    }
    setFlat(false)
    setAll(true)
    setPlaying(true)
    if (final && time >= 1) select(0, 0, true)
    else seek(0)
  }

  useEffect(() => {
    if (!guide.current || (!all && !step && !giftIndex) || document.querySelector('dialog[open]')) return
    const rect = guide.current.getBoundingClientRect()
    if (rect.bottom > innerHeight || rect.top < 0) guide.current.scrollIntoView({ block: 'start' })
  }, [step, giftIndex, all])

  useEffect(() => {
    if (!playing || flat || helpOpen) return
    let id: number
    let last = performance.now()
    const frame = (t: number) => {
      const elapsed = t - last
      if (elapsed >= 1000 / 35) {
        const value = current.current + Math.min(250, elapsed) * rate / duration
        if (current.current < 1) seek(value)
        else current.current = value
        last = t
        // Hold the completed fold so a hands-busy user can catch up before the next step.
        if (value >= 1 + (all && !final ? 3200 / duration : 0)) {
          if (all) next(true)
          else setPlaying(false)
          return
        }
      }
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [lesson, playing, flat, all, rate, helpOpen])

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (helpOpen || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowRight') { e.preventDefault(); next() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back() }
      else if (e.code === 'Space' && !flat && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); togglePlay() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const playButton = <button type="button" className="secondary play-all" aria-pressed={all} onClick={playAll}>
    {all ? <Pause size={17} /> : <ListVideo size={19} />}{all ? 'Stop all' : 'Play all'}
  </button>
  const toolbar = <div className="toggle flex view-toggle" role="group" aria-label="Guide view">
    <button type="button" aria-pressed={!flat} onClick={() => setFlat(false)}><Box size={16}/>3D</button>
    <button type="button" aria-pressed={flat} onClick={() => { setFlat(true); setAll(false) }}><FoldVertical size={16}/>2D diagram</button>
  </div>
  const player = flat ? <div className="flat-note">Pattern side down, with the {measure(piece.around, plan.unit)} edge running left to right.</div> :
    <div className="player flex items-center" role="group" aria-label="Step playback">
      <button type="button" className="toggle-play" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play step'} title={playing ? 'Pause' : 'Play step'}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </button>
      <button type="button" className="replay-button" onClick={() => { seek(0); setPlaying(true) }} aria-label="Replay step" title="Replay step"><RotateCcw size={18} /></button>
      <input type="range" min="0" max="1000" value={Math.round(1000 * progress)} aria-label="Animation position" aria-valuetext={`${Math.round(100 * progress)}%`}
        style={{ backgroundSize: `${100 * progress}% 4px, 100% 4px` }} onChange={e => { setPlaying(false); seek(Number(e.target.value) / 1000) }} />
      <label className="rate"><span>{rate}x</span><ChevronDown size={14} />
        <select aria-label="Playback speed" value={rate} onChange={e => setRate(Number(e.target.value))}>
          {[.5, .75, 1, 1.5].map(n => <option value={n} key={n}>{n}x</option>)}
        </select>
      </label>
    </div>
  const nav = <div className="guide-navigation flex items-center justify-between gap-2">
    <button type="button" className="back-button inline-flex items-center gap-2" onClick={back}>
      <ArrowLeft size={18} />{step || giftIndex ? 'Previous' : 'Cut plan'}
    </button>
    <button type="button" className="primary" onClick={() => next()}>
      {final ? <>Finish<Check size={20} /></> : <>{lastStep ? 'Next gift' : 'Next step'}<ArrowRight size={19} /></>}
    </button>
  </div>
  const expanded = <div className="expanded-controls">
    {player}
    <div className="expanded-lesson"><p aria-live="polite"><strong>{step + 1}. {lesson.title}.</strong> {lesson.text} {lesson.hint}</p>{nav}</div>
  </div>

  return <div className="wrap-step">
    <Heading title="Wrap your gift" subtitle={<><strong>Have ready: </strong>{supplies(gift)}</>} action={playButton} />
    <GiftTabs gifts={gifts} index={giftIndex} select={i => select(i, 0)} />
    <div className="guide-grid" ref={guide}>
      <div className="lesson-meta">
        {gifts.length === 1 && <div className="lesson-gift">
          <img src={art[gift.shape]} alt=""/><span>{gift.name}</span>
        </div>}
        <span className="lesson-size">{size} piece</span>
        <label className="jump-to">Step {step + 1} of {steps.length}<ChevronDown size={15}/>
          <select aria-label="Jump to step" value={step} onChange={e => select(giftIndex, Number(e.target.value))}>
            {steps.map((s, i) => <option value={i} key={s.action}>{i + 1}. {s.title}</option>)}
          </select>
        </label>
      </div>
      <div className="progress-track flex" role="group" aria-label="Wrapping steps">
        {steps.map((s, i) => <button type="button" className={i <= step ? 'past' : ''} key={s.action}
          aria-label={`${i + 1}. ${s.title}`} title={s.title} aria-current={i === step ? 'step' : undefined} onClick={() => select(giftIndex, i)} />)}
      </div>
      <div className="media-area">
        <PlayerViewer option={piece.option} cut={cut} step={step} elapsed={progress * duration} onTimes={setTimes}
          label={`${gift.name}: ${lesson.title}. ${lesson.text}`} toolbar={toolbar} caption={caption}
          flat={flat ? <FlatGuide piece={piece} unit={plan.unit} /> : undefined} controls={expanded} />
        {player}
      </div>
      <div className="step-text" aria-live="polite" aria-atomic="true">
        <motion.div key={lesson.action} initial={{ opacity: .4, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .22 }}>
          <h2>{lesson.title}</h2><p>{lesson.text}</p>
          <p className="lesson-hint"><Lightbulb size={19} strokeWidth={1.8} />{lesson.hint}</p>
        </motion.div>
      </div>
      {waiting && <span className="next-note">Next step starting soon</span>}
      {nav}
    </div>
  </div>
}

export function Result({ plan, again, restart }: { plan: Plan; again: () => void; restart: () => void }) {
  const count = plan.placements.length
  return <div className="result flex flex-col items-center text-center">
    <motion.img alt="" src={art.present} initial={{ scale: .9, rotate: -4 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', duration: .75 }} />
    <Heading title="All wrapped up!" subtitle={`${count === 1 ? 'Your gift is' : `Your ${count} gifts are`} ready to give.`} />
    {plan.excluded.length > 0 && <p>Still need paper for: {plan.excluded.map(v => v.piece.gift.name).join(', ')}.</p>}
    <div className="flex flex-wrap justify-center gap-3">
      <button className="secondary" onClick={restart}>Start over with new gifts</button>
      <button className="primary" onClick={again}>Review guide <ArrowRight size={19} /></button>
    </div>
  </div>
}