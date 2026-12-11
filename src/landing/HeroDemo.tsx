import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { art } from '../art'
import { lessons } from '../lessons'
import type { Placement, Plan } from '../planner'
import { WrapPlayer, type CutSides } from '../wrap3d'

/** How long the finished gift stays on screen before the demo starts again. */
const HOLD = 2400

/**
 * The landing page's live demo: the visitor's box being cut out and wrapped,
 * every step in turn, on a loop. Loaded separately so the page shows first.
 */
export default function HeroDemo({ plan, placement }: { plan: Plan; placement: Placement }) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<WrapPlayer | null>(null)
  const [reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [playing, setPlaying] = useState(!reduce)
  const clock = useRef({ elapsed: 0, playing: !reduce, visible: true })
  const [step, setStep] = useState(0)
  const [failed, setFailed] = useState(false)
  const steps = useMemo(() => lessons(plan, placement), [plan, placement])

  // The scissors cut the piece out of the paper around it, as in the cut plan.
  // Only a margin of the rest of the roll is shown, so the piece fills the view.
  const cut = useMemo((): CutSides => {
    const r = placement, { paper } = plan
    const trim = (n: number) => Math.min(n, 12)
    const side = { l: trim(r.x), r: trim(paper.length - r.x - r.l), t: trim(r.y), b: trim(paper.width - r.y - r.w) }
    return r.rotated ? { xMinus: side.l, xPlus: side.r, zMinus: side.t, zPlus: side.b }
      : { xMinus: side.t, xPlus: side.b, zMinus: side.l, zPlus: side.r }
  }, [plan, placement])
  const option = placement.piece.option
  const key = JSON.stringify([option, cut])

  useEffect(() => {
    if (!host.current) return
    let p: WrapPlayer
    try { p = new WrapPlayer(host.current, { zoom: false }) } catch { setFailed(true); return }
    player.current = p
    const seen = new IntersectionObserver(([entry]) => { clock.current.visible = entry.isIntersecting })
    seen.observe(host.current)
    let last = performance.now(), frame = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const c = clock.current, dt = now - last
      last = now
      const n = p.stepCount
      if (!n) return
      if (c.playing && c.visible) c.elapsed += dt
      let sum = 0
      for (let k = 1; k <= n; k++) sum += p.stepTime(k).total
      if (c.elapsed > sum + HOLD) c.elapsed = 0
      let k = 1, t = c.elapsed
      while (k < n && t > p.stepTime(k).total) { t -= p.stepTime(k).total; k++ }
      p.show(k, t)
      setStep(k)
    }
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); seen.disconnect(); p.dispose(); player.current = null }
  }, [])

  useEffect(() => {
    const p = player.current
    if (!p || !p.load(option, key, cut)) return
    // With reduced motion, start on the finished gift; otherwise from the top.
    let sum = 0
    for (let k = 1; k <= p.stepCount; k++) sum += p.stepTime(k).total
    clock.current.elapsed = clock.current.playing ? 0 : sum
  })

  useEffect(() => { clock.current.playing = playing }, [playing])

  if (failed) return <div className="demo-stage"><img className="demo-fallback" src={art.present} alt="A wrapped present" /></div>

  const lesson = steps[step - 1]
  return <div className="demo-stage">
    <div ref={host} className="player-host" role="img" aria-label="Your box being cut out and wrapped, step by step. Drag to turn the view." />
    <div className="demo-caption">
      <button type="button" className="demo-toggle" onClick={() => setPlaying(v => !v)}
        aria-label={playing ? 'Pause the demo' : 'Play the demo'}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </button>
      {lesson && <span><strong>Step {step} of {steps.length}</strong> {lesson.title}</span>}
    </div>
  </div>
}
