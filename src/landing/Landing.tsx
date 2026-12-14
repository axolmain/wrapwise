import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { Scissors } from 'lucide-react'
import { art } from '../art'
import { brand } from '../brand'
import { PaperMap } from '../Diagram'
import { dimensions, measure, paperFor, presets, valid, type Gift, type Shape, type Unit } from '../model'
import { makePlan, type Plan } from '../planner'
import { loadSession, savedGifts } from '../storage'
import { Logo, MeasurementField, UnitSwitch } from '../ui'

const HeroDemo = lazy(() => import('./HeroDemo'))

/** Where the planner lives, relative to this page. */
const PLANNER = 'plan/'
/** Opens the planner asking to clear the saved gifts. */
const START_OVER = 'plan/?new'

/** A section break drawn like a cut line on the plan. */
function CutLine() {
  return <div className="cut-divider" aria-hidden="true"><Scissors size={20} strokeWidth={1.9} /></div>
}

const steps = [
  { title: 'Measure your gifts', text: 'Type in the size of each box, tube, ball or bottle, or start from a preset like a shoebox or a wine bottle. Then measure what is left on your roll.' },
  { title: 'Follow the cut plan', text: 'Every piece is fitted onto your paper with straight cuts, numbered in the order to make them. Each size is rounded to a mark on your ruler.' },
  { title: 'Wrap along in 3D', text: 'Each gift gets its own steps. Watch a fold, then make it, at your own speed. Fold lines show just before each fold, so you know where to crease.' },
]

const methods: { shape: Shape; name: string; text: string }[] = [
  { shape: 'box', name: 'Boxes', text: 'Wrapped around and folded at each end, with the corners tucked under.' },
  { shape: 'tube', name: 'Tubes', text: 'Rolled, with the ends pleated in to the centre and capped.' },
  { shape: 'ball', name: 'Balls', text: 'Gathered on top like a pouch, or twisted at both ends like a sweet.' },
  { shape: 'bottle', name: 'Bottles', text: 'Pleated over the base and gathered at the neck with a bow.' },
]

const sampleNames = ['Shoebox', 'Book', 'Poster tube', 'Wine bottle', 'Mug box']


export function Landing() {
  const [unit, setUnit] = useState<Unit>(() => loadSession().unit)
  // A box with round sizes in whichever unit the visitor starts in.
  const [box, setBox] = useState(() => unit === 'cm' ? { length: 30, width: 20, height: 10 }
    : { length: 12 * 2.54, width: 8 * 2.54, height: 4 * 2.54 })
  const saved = useMemo(() => savedGifts(), [])
  const returning = saved > 0
  const cta = returning ? 'Pick up where you left off' : 'Start wrapping'
  const restart = returning && <p className="hero-note">
    {saved === 1 ? '1 gift' : `${saved} gifts`} saved on this device. <a href={START_OVER}>Start with new gifts</a>
  </p>

  // The demo keeps showing the last box that fits while a size is half typed.
  const last = useRef<Plan | null>(null)
  const ok = valid(box.length) && valid(box.width) && valid(box.height)
  const fresh = useMemo(() => {
    if (!ok) return null
    const gift: Gift = { id: 'demo', name: 'Your box', shape: 'box', diameter: 0, ...box }
    return makePlan([gift], paperFor(unit), unit)
  }, [box, unit, ok])
  const fits = !!fresh?.placements.length
  if (fits) last.current = fresh
  const plan = last.current
  const piece = fresh?.placements[0]?.piece

  const sample = useMemo(() => {
    const gifts = sampleNames.map((name, i) => ({ id: `s${i}`, ...presets.find(p => p.name === name)! }))
    return makePlan(gifts, paperFor(unit), unit)
  }, [unit])

  return <>
    <header className="lp-header">
      <Logo />
      <a className="lp-link" href={PLANNER}>{returning ? 'Your gifts' : 'Start wrapping'}</a>
    </header>

    <main>
      <section className="lp-hero lp-wrap" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Measure once.<br />Cut once.</h1>
          <p className="hero-lede">
            Tell {brand.name} the size of each gift and your paper. It works out every piece, plans
            straight cuts that waste as little as possible, and shows each fold in 3D.
          </p>
          <a className="lp-cta" href={PLANNER}>{cta}</a>
          {restart || <p className="hero-note">Free, no account, works on your phone.</p>}
        </div>

        <div className="demo">
          <Suspense fallback={<div className="demo-stage" />}>
            {plan && <HeroDemo plan={plan} placement={plan.placements[0]} />}
          </Suspense>
          <div className="demo-form">
            <div className="demo-head">
              <h2>Try it with a box</h2>
              <UnitSwitch value={unit} change={setUnit} />
            </div>
            <div className="demo-fields">
              <MeasurementField label="Length" value={box.length} unit={unit} change={length => setBox(b => ({ ...b, length }))} />
              <MeasurementField label="Width" value={box.width} unit={unit} change={width => setBox(b => ({ ...b, width }))} />
              <MeasurementField label="Height" value={box.height} unit={unit} change={height => setBox(b => ({ ...b, height }))} />
            </div>
            <p className="demo-result" aria-live="polite">
              {!ok ? 'Enter all three sizes to see the piece you need.'
                : fits && piece ? <>Cut a piece <strong>{dimensions([piece.around, piece.along], unit)}</strong>, rounded up to your ruler marks.</>
                : <>That box needs more than a {measure(paperFor(unit).width, unit)} roll. Open the guide to plan it on a bigger sheet.</>}
            </p>
          </div>
        </div>
      </section>

      <CutLine />

      <section className="lp-wrap" aria-labelledby="how-title">
        <h2 id="how-title" className="lp-h2">From tape measure to ribbon</h2>
        <ol className="how">
          {steps.map((s, i) => <li key={s.title}>
            <span className="how-number" aria-hidden="true">{i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
          </li>)}
        </ol>
      </section>

      <CutLine />

      <section className="lp-wrap savings" aria-labelledby="paper-title">
        <div className="savings-copy">
          <h2 id="paper-title" className="lp-h2">Less paper, one tidy offcut</h2>
          <p>
            Every cut goes straight across the paper in your hands, the way scissors work. For up to
            seven gifts {brand.name} checks every layout and keeps the shortest, so what is left on
            the roll stays in one usable piece. Strips too thin to use stay on the gift as extra fold.
          </p>
        </div>
        <figure className="savings-figure">
          <PaperMap plan={sample} current={0} checked={[]} onChoose={() => {}} />
          <figcaption>
            {sample.placements.length} gifts from {measure(sample.length, unit)} of
            a {measure(sample.paper.width, unit)} roll. The other {measure(sample.paper.length - sample.length, unit)} stays
            in one piece.
          </figcaption>
        </figure>
      </section>

      <CutLine />

      <section className="lp-wrap" aria-labelledby="shapes-title">
        <h2 id="shapes-title" className="lp-h2">A method for every shape</h2>
        <ul className="shapes">
          {methods.map(m => <li key={m.shape}>
            <img src={art[m.shape]} alt="" />
            <h3>{m.name}</h3>
            <p>{m.text}</p>
          </li>)}
        </ul>
      </section>

      <section className="closing" aria-labelledby="closing-title">
        <div className="lp-wrap closing-inner">
          <img src={art.present} alt="" />
          <div>
            <h2 id="closing-title" className="lp-h2">Your gifts stay with you</h2>
            <p>
              No account and no sign-up. Your gifts and progress are saved in this browser only,
              and once the page has loaded it works without a connection.
            </p>
            <a className="lp-cta" href={PLANNER}>{cta}</a>
            {restart}
          </div>
        </div>
      </section>
    </main>

    <footer className="lp-footer lp-wrap">
      <span>{brand.name}, {brand.tagline.toLowerCase()}.</span>
      <span>Free and open source under the MIT license.</span>
    </footer>
  </>
}
