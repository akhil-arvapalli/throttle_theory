import { useScrollStore, scrollToProgress, SECTIONS } from '../hooks/useScrollProgress'
import { SERVICES } from '../data/services'

const STOPS = [
  { label: 'Start', progress: SECTIONS.home },
  { label: 'About', progress: SECTIONS.about },
  ...SERVICES.map((s) => ({ label: s.title, progress: s.phase + 0.02 })),
  { label: 'Contact', progress: SECTIONS.contact },
].sort((a, b) => a.progress - b.progress)

/** Desktop progress rail — shows where you are, click to jump. */
export default function ProgressRail() {
  const progress = useScrollStore((s) => s.progress)

  // The current stop is the last one the page has reached — exactly one at a
  // time. A fixed window around each stop lit two neighbours at once where
  // stops sit close together, and none at all across the long paint scene.
  let activeIdx = 0
  STOPS.forEach((stop, i) => {
    if (progress >= stop.progress - 0.02) activeIdx = i
  })

  return (
    <div className="progress-rail hidden-mobile" role="navigation" aria-label="Sections">
      <div className="rail-track" aria-hidden="true">
        <div className="rail-fill" style={{ height: `${progress * 100}%` }} />
      </div>
      {STOPS.map((stop, i) => {
        const active = i === activeIdx
        return (
          <button
            key={stop.label}
            className={active ? 'rail-dot rail-dot-active' : 'rail-dot'}
            style={{ top: `${stop.progress * 100}%` }}
            onClick={() => scrollToProgress(stop.progress)}
            aria-label={`Go to ${stop.label}`}
            aria-current={active ? 'true' : undefined}
            data-label={stop.label}
          />
        )
      })}
    </div>
  )
}
