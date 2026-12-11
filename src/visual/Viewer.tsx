import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Box, Expand, RotateCcw, Rotate3D } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '../utils/cn'
import { Modal } from '../ui'
import { release, texturesReady } from './objects'
import { draw } from './render'
import type { Exhibit } from './preview'

type Props = {
  item: Exhibit
  label: string
  progress?: number
  caption?: string
  toolbar?: ReactNode
  flat?: ReactNode
  controls?: ReactNode
}

export function Viewer(props: Props) {
  const { item, label } = props
  const [large, setLarge] = useState(false)
  const [angle, setAngle] = useState<[number, number]>(item.angles)
  const canvas = useRef<HTMLCanvasElement>(null)
  const expand = useRef<HTMLButtonElement>(null)
  const [held, setHeld] = useState(false)
  const drag = useRef<number[] | null>(null)
  const paint = useRef<() => void>(() => {})
  const preview = !!item.dimensions

  useLayoutEffect(() => {
    setAngle(item.angles)
  }, [item.angles[0], item.angles[1]])

  useLayoutEffect(() => {
    paint.current = () => {
      if (canvas.current) draw(canvas.current, item, angle[0], angle[1], props.progress ?? 1)
    }
    paint.current()
  })

  useLayoutEffect(() => {
    if (!canvas.current) return
    const resize = new ResizeObserver(() => paint.current())
    resize.observe(canvas.current)
    void Promise.all([texturesReady(), document.fonts.ready]).then(() => paint.current())
    return () => resize.disconnect()
  }, [large, !!props.flat])

  useEffect(() => () => release(item.object), [item])

  const move = (x: number, y: number) => setAngle([x, Math.max(preview ? .065 : -.85, Math.min(1.5, y))])
  const view = <div className={cn('viewer', large && 'enlarged', !preview && 'lesson-viewer')}>
    {props.flat ?? <motion.canvas ref={canvas} role="img" aria-label={`${label}. Drag or use arrow keys to rotate. Press Home to reset.`}
      tabIndex={0} initial={{ opacity: 0, scale: .97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: .36, ease: 'easeOut' }}
      className={held ? 'grabbing' : ''}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = [e.clientX, e.clientY, ...angle]
        setHeld(true)
      }}
      onLostPointerCapture={() => { drag.current = null; setHeld(false) }}
      onPointerMove={e => {
        if (!drag.current || !e.isPrimary) return
        const [x, y, a, b] = drag.current
        move(a - (e.clientX - x) * .011, b + (e.clientY - y) * .008)
      }}
      onKeyDown={e => {
        const key = e.key
        if (!key.startsWith('Arrow') && key !== 'Home') return
        e.stopPropagation()
        e.preventDefault()
        if (key === 'Home') setAngle(item.angles)
        else move(angle[0] + (key === 'ArrowLeft' ? .19 : key === 'ArrowRight' ? -.19 : 0),
          angle[1] + (key === 'ArrowUp' ? .1 : key === 'ArrowDown' ? -.1 : 0))
      }} />}
    <div className="view-top flex items-center justify-between">
      {props.toolbar ?? <div className="view-title inline-flex items-center gap-2"><Box size={18} strokeWidth={1.7} />3D preview</div>}
      <div className="view-tools flex items-center gap-2">
        {!props.flat && <button type="button" className="icon-button" onClick={() => setAngle(item.angles)} aria-label="Reset view" title="Reset view"><RotateCcw size={17} /></button>}
        {!large && <button type="button" ref={expand} className="icon-button" onClick={() => setLarge(true)} aria-label="Expand view" title="Expand view"><Expand size={17} /></button>}
      </div>
    </div>
    {!props.flat && <div className="view-hint flex items-center justify-center gap-2" aria-hidden="true">
      {props.caption ?? <><Rotate3D size={18} strokeWidth={1.65} /> Drag to rotate</>}
    </div>}
  </div>

  return large ? <div className="viewer-placeholder"><Modal large label="Expanded view" onClose={() => {
    setLarge(false)
    requestAnimationFrame(() => expand.current?.focus({ preventScroll: true }))
  }}>
    {view}{props.controls}
  </Modal></div> : view
}