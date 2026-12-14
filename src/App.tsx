import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CircleCheck, Plus, RefreshCcw, TriangleAlert } from 'lucide-react'
import { MotionConfig, motion } from 'motion/react'
import { art } from './art'
import { CutPlan } from './CutPlan'
import { GiftEditor, GiftTabs, PaperEditor } from './Editors'
import { makeGift, shapes, validGift, validPaper, type Gift } from './model'
import { makePlan } from './planner'
import { Header, Heading, Modal, stages, UnitSwitch } from './ui'
import { Result, Wrap } from './WrapGuide'
import { fresh, loadSession, saveSession, started, startProgress, type Session } from './storage'

/** Help, or straight to the start-over question when `asking`. */
function Help({ close, reset, asking = false }: { close: () => void; reset: () => void; asking?: boolean }) {
  const [confirm, setConfirm] = useState(asking)
  return <Modal label={asking ? 'Start over' : 'Help'} onClose={close}>
    {confirm ? <>
      <h2>Start over with new gifts?</h2>
      <p>This clears your gifts, paper measurements and progress on this device.</p>
      <div className="dialog-actions">
        <button className="secondary" onClick={() => asking ? close() : setConfirm(false)}>Cancel</button>
        <button className="primary" onClick={reset}>Start over</button>
      </div>
    </> : <>
      <h2>How to measure</h2>
      <p>Use a ruler or tape measure. Check preset sizes against the actual gift.</p>
      <ul className="help-list">
        {(Object.keys(shapes) as Gift['shape'][]).map(s => <li key={s}>
          <img src={art[s]} alt="" /><span><strong>{shapes[s].label}</strong> {shapes[s].hint}</span>
        </li>)}
      </ul>
      <details><summary>How does it work?</summary>
        <p>Add all your gifts, then measure your remaining paper. Check the cut plan before following the numbered cuts. The wrapping guide has a separate set of instructions for each gift.</p>
        <p>Measurements accept decimals and fractions such as 2 1/2. Choose your units before cutting: changing units recalculates the cuts using new ruler marks.</p>
      </details>
      <details><summary>Controls and accessibility</summary><p>Drag a 3D view or focus it and use the arrow keys. Press Home to reset it. In the guide, use left and right arrows outside the view to change steps. System reduced motion preferences are respected.</p></details>
      <details><summary>Where are my gifts saved?</summary><p>Only in this browser, on this device. No account or internet connection is needed after the page loads. Private browsing or clearing site data may remove it.</p></details>
      <button type="button" className="reset-link inline-flex items-center gap-2" onClick={() => setConfirm(true)}><RefreshCcw size={15} />Start over with new gifts</button>
    </>}
  </Modal>
}

export default function App() {
  const [session, setSession] = useState(() => loadSession())
  const [saved, setSaved] = useState(true)
  // The landing page's "Start with new gifts" link opens with ?new.
  const [asking, setAsking] = useState(() => new URLSearchParams(location.search).has('new') && started(session))
  const [help, setHelp] = useState(false)
  const [warning, setWarning] = useState('')
  const { unit, stage, gifts, giftIndex, paper } = session
  const gift = gifts[giftIndex]
  const main = useRef<HTMLElement>(null)
  const lastStage = useRef(stage)
  const planning = stage >= 2
  const plan = useMemo(() => planning ? makePlan(gifts, paper, unit) : null, [gifts, paper, unit, planning])

  useEffect(() => {
    if (location.search) history.replaceState(null, '', location.pathname)
  }, [])

  useEffect(() => {
    try {
      saveSession(session)
      setSaved(true)
    } catch { setSaved(false) }
  }, [session])

  useEffect(() => {
    if (lastStage.current === stage) return
    lastStage.current = stage
    window.scrollTo({ top: 0, behavior: 'instant' })
    main.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [stage])

  function update(patch: Partial<Session>, edited = false) {
    setWarning('')
    setSession(prev => ({ ...prev, ...patch, ...(edited ? startProgress : {}) }))
  }

  function alertInvalid(message: string) {
    setWarning(message)
    requestAnimationFrame(() => main.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus())
  }

  function go(next: number) {
    const badGift = gifts.findIndex(g => !validGift(g))
    if (next > 0 && badGift !== -1) {
      update({ stage: 0, giftIndex: badGift })
      return alertInvalid('Check the gift name and enter all its measurements.')
    }
    if (next > 1 && !validPaper(paper)) {
      update({ stage: 1 })
      return alertInvalid('Check your paper size and wrapping allowances.')
    }
    if (next === 3 && stage < 2 && makePlan(gifts, paper, unit).excluded.length) next = 2
    if (next > 2 && plan && !plan.placements.length) next = 2
    update({ stage: next })
  }

  function addGift() {
    if (!validGift(gift)) return alertInvalid('Finish the current gift before adding another.')
    let n = gifts.length + 1
    while (gifts.some(v => v.name === `Gift ${n}`)) n++
    update({ gifts: [...gifts, makeGift(n)], giftIndex: gifts.length }, true)
    requestAnimationFrame(() => {
      const name = document.querySelector<HTMLInputElement>('#gift-name')
      name?.scrollIntoView({ block: 'center' })
      name?.focus({ preventScroll: true })
    })
  }

  const unitSwitch = <UnitSwitch value={unit} change={v => { if (v !== unit) update({ unit: v }, true) }} />
  const proceed = ['Continue to paper', 'Create cut plan', plan?.excluded.length ? 'Wrap fitting gifts' : 'Start wrapping'][stage]
  const noFit = stage === 2 && !plan?.placements.length

  return <MotionConfig reducedMotion="user">
    <Header stage={stage} go={go} help={() => setHelp(true)} />
    <main ref={main} className="workspace" onKeyDown={e => {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement && stage < 2) go(stage + 1)
    }}>
      <motion.div key={stage} className="step-content" initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .23, ease: 'easeOut' }}>
        {stage === 0 && <>
          <Heading title="Your gifts" subtitle={<>Add the shape and size of each gift<span className="extra-words"> you want to wrap</span>.</>} action={unitSwitch} />
          <GiftTabs gifts={gifts} index={giftIndex} select={i => update({ giftIndex: i })} remove={() => {
            update({ gifts: gifts.filter(g => g !== gift), giftIndex: Math.min(gifts.length - 2, giftIndex) }, true)
          }} />
          <GiftEditor key={gift.id} unit={unit} gift={gift} add={addGift}
            change={v => update({ gifts: gifts.map(g => g === gift ? v : g) }, v.shape !== gift.shape || shapes[gift.shape].fields.some(d => gift[d] !== v[d]))} />
        </>}
        {stage === 1 && <>
          <Heading title="Your paper" subtitle="Choose your paper type and measure how much you have left." action={unitSwitch} />
          <PaperEditor paper={paper} unit={unit} change={v => update({ paper: v }, true)} />
        </>}
        {stage === 2 && plan && <CutPlan plan={plan} checked={session.checked} change={checked => update({ checked })} />}
        {stage === 3 && plan && <Wrap giftIndex={session.wrapping} step={session.step} plan={plan} go={go}
          jump={(wrapping, step) => update({ wrapping, step })} helpOpen={help} />}
        {stage === 4 && plan && <Result plan={plan} again={() => update({ stage: 3, step: 0, wrapping: 0 })} restart={() => setAsking(true)} />}
      </motion.div>
      {warning && <p className="warning flex gap-2 items-center" role="alert"><TriangleAlert size={18} />{warning}</p>}
      {stage < 3 && <div className="bottom-bar flex items-center justify-between">
        {stage === 0 && <button type="button" className="add-compact" aria-label="Add another gift" onClick={addGift}><Plus size={18} />Add gift</button>}
        {stage === 0 ? <span className="save-message flex items-center gap-2">
          {saved ? <><CircleCheck size={17} strokeWidth={1.7} />Saved on this device</> : 'Session only'}</span>
          : <button type="button" className="back-button flex items-center gap-2" onClick={() => go(noFit ? 0 : stage - 1)}>
            <ArrowLeft size={18} />{noFit ? 'Edit gifts' : <>Back<span className="back-label"> to {stages[stage - 1].toLowerCase()}</span></>}
          </button>}
        <button type="button" className="primary" onClick={() => go(noFit ? 1 : stage + 1)}>
          {noFit ? 'Change paper' : proceed}<ArrowRight size={20} strokeWidth={2.2} />
        </button>
      </div>}
    </main>
    {(help || asking) && <Help asking={asking} close={() => { setHelp(false); setAsking(false) }}
      reset={() => { setSession(fresh(session.unit)); setWarning(''); setHelp(false); setAsking(false) }} />}
  </MotionConfig>
}