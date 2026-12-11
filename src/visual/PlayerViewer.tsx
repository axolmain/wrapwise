import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Expand, RotateCcw, Rotate3D } from 'lucide-react'
import { cn } from '../utils/cn'
import { Modal } from '../ui'
import type { WrapOption } from '../sizing'
import { WrapPlayer, type CutSides, type StepTime } from '../wrap3d'

type Props = {
  option: WrapOption
  cut: CutSides
  /** Lesson index: 0 is cutting the piece out (step 1 of the animation). */
  step: number
  /** Milliseconds into the step. */
  elapsed: number
  label: string
  toolbar?: ReactNode
  caption?: string
  flat?: ReactNode
  controls?: ReactNode
  /** How long each step takes, once the gift has loaded. */
  onTimes?: (times: StepTime[]) => void
}

/** The step-by-step 3D wrapping animation, in the same frame as the gift previews. */
export function PlayerViewer(props: Props) {
  const { option, cut, step, elapsed, label, flat } = props
  const [large, setLarge] = useState(false)
  const [failed, setFailed] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<WrapPlayer | null>(null)
  const expand = useRef<HTMLButtonElement>(null)
  const key = JSON.stringify([option, cut])

  useEffect(() => {
    if (flat || !host.current) return
    let p: WrapPlayer
    try { p = new WrapPlayer(host.current) } catch { setFailed(true); return }
    player.current = p
    return () => { p.dispose(); player.current = null }
  }, [large, !!flat])

  useEffect(() => {
    const p = player.current
    if (!p) return
    if (p.load(option, key, cut)) props.onTimes?.(Array.from({ length: p.stepCount }, (_, i) => p.stepTime(i + 1)))
    p.show(step + 1, elapsed)
  })

  const view = <div className={cn('viewer lesson-viewer', large && 'enlarged')}>
    {flat ?? (failed
      ? <p className="viewer-error">The 3D view can’t start in this browser. Switch to the 2D diagram to see every fold.</p>
      : <div ref={host} className="player-host" role="img" aria-label={`${label}. Drag to turn the view.`} />)}
    <div className="view-top flex items-center justify-between">
      {props.toolbar}
      <div className="view-tools flex items-center gap-2">
        {!flat && <button type="button" className="icon-button" onClick={() => player.current?.resetView()} aria-label="Reset view" title="Reset view"><RotateCcw size={17} /></button>}
        {!large && <button type="button" ref={expand} className="icon-button" onClick={() => setLarge(true)} aria-label="Expand view" title="Expand view"><Expand size={17} /></button>}
      </div>
    </div>
    {!flat && !failed && <div className="view-hint flex items-center justify-center gap-2" aria-hidden="true">
      {props.caption ?? <><Rotate3D size={18} strokeWidth={1.65} /> Drag to turn</>}
    </div>}
  </div>

  return large ? <div className="viewer-placeholder"><Modal large label="Expanded view" onClose={() => {
    setLarge(false)
    requestAnimationFrame(() => expand.current?.focus({ preventScroll: true }))
  }}>
    {view}{props.controls}
  </Modal></div> : view
}
