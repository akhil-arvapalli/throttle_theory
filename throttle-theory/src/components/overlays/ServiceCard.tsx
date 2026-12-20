import { motion } from 'framer-motion'
import { useRef } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import type { Service } from '../../data/services'
import { CARD_WINDOW } from '../../data/services'
import SpotlightCard from '../reactbits/SpotlightCard'
import BorderBeam from '../reactbits/BorderBeam'

interface Props {
  service: Service
  index: number
  total: number
  visible: boolean
  progress: number
  /** Camera tracking is a desktop-only affordance. */
  tracked: boolean
}

const contentVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.16 } },
}
/**
 * Content rises in AND sits at its own depth. The depth has to live in the
 * variant (framer's `z`): framer writes the element's whole `transform`, so a
 * translateZ set from CSS would simply be overwritten by the entrance.
 */
const rise = (z: number) => ({
  hidden: { opacity: 0, y: 14, z },
  show: { opacity: 1, y: 0, z, transition: { duration: 0.42, ease: 'easeOut' as const } },
})
const ruleVariants = {
  hidden: { scaleX: 0, z: 26 },
  show: { scaleX: 1, z: 26, transition: { duration: 0.5, ease: 'easeOut' as const } },
}
const listVariants = {
  hidden: { z: 20 },
  show: { z: 20, transition: { staggerChildren: 0.06, delayChildren: 0.28 } },
}
const itemVariants = {
  hidden: { opacity: 0, x: -14 },
  show: { opacity: 1, x: 0, transition: { duration: 0.35, ease: 'easeOut' as const } },
}

/** One line icon per service, drawn on a 24-unit grid. Keyed by service id. */
const ICONS: Record<string, string> = {
  maintenance:
    'M14.5 5.5a4.2 4.2 0 0 0-5 5.6L4 16.6 7.4 20l5.5-5.5a4.2 4.2 0 0 0 5.6-5l-2.7 2.7-2.4-.6-.6-2.4z',
  engine: 'M7 3.5h10v7.5H7z M7 6.5h10 M12 11v4.2 M12 20.2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  restoration: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5 M4.5 4.5v4h4 M12 8v4.2l3 1.9',
  finishing: 'M12 3.5l8.5 4.6L12 12.7 3.5 8.1z M3.5 12.2l8.5 4.6 8.5-4.6 M3.5 16.2l8.5 4.6 8.5-4.6',
  paint: 'M12 3.2s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z M9.2 14.6a2.9 2.9 0 0 0 2.8 2.6',
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

/**
 * Scene-synced service card, React-Bits styled: orbiting border beam in the
 * service's accent, staggered content entrance (title → rule draws → items
 * cascade), HUD corner brackets and a mouse-tracked spotlight.
 *
 * On desktop the card also *tracks the camera*: it drifts from `track.from`
 * to `track.to` across its window so it stays spatially attached to the
 * subject the video is zooming into, connector pointing at it.
 */
export default function ServiceCard({ service, index, total, visible, progress, tracked }: Props) {
  let anchorStyle: CSSProperties | undefined
  let side: 'left' | 'right' = service.position
  const isTracked = tracked && !!service.track

  // How far through this card's scene the scroll is, 0 → 1.
  const w = service.window ?? CARD_WINDOW
  const t = Math.max(0, Math.min(1, (progress - service.phase) / w))

  if (service.track && isTracked) {
    const e = easeInOut(t)
    const x = lerp(service.track.from.x, service.track.to.x, e)
    const y = lerp(service.track.from.y, service.track.to.y, e)
    const s = lerp(service.track.from.s, service.track.to.s, e)
    anchorStyle = { '--tx': `${x}%`, '--ty': `${y}%`, '--ts': s } as CSSProperties
    // Connector always points inward, toward the subject
    side = x < 50 ? 'left' : 'right'
  }

  const panelRef = useRef<HTMLDivElement>(null)

  /* Pointer tilt, written straight to custom properties — no React state, so
     moving the mouse over a card never re-renders it. Mouse only: a tap fires
     one move and no leave, which would park the panel at an angle. */
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = panelRef.current
    if (!el || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width - 0.5
    const py = (e.clientY - r.top) / r.height - 0.5
    el.style.setProperty('--tilt-y', `${(px * 13).toFixed(2)}deg`)
    el.style.setProperty('--tilt-x', `${(-py * 10).toFixed(2)}deg`)
    el.style.setProperty('--spot-x', `${e.clientX - r.left}px`)
    el.style.setProperty('--spot-y', `${e.clientY - r.top}px`)
  }
  const onPointerLeave = () => {
    const el = panelRef.current
    if (!el) return
    el.style.setProperty('--tilt-y', '0deg')
    el.style.setProperty('--tilt-x', '0deg')
  }

  // Swings in from its own edge of the screen, like a panel unfolding.
  const from = side === 'left' ? -1 : 1

  return (
    <div
      className={`service-card-anchor${isTracked ? ' tracked' : ''}`}
      data-position={side}
      // The guard has to be HERE, on the anchor, not on .service-card-motion.
      // The anchor is `position: fixed` and 316px wide, so on a phone it sits
      // over the hero; with only the inner element set to `pointer-events: none`
      // a tap on the gap fell through the child and landed on the anchor
      // itself, which swallowed it. "Explore the Garage" sat underneath, so
      // tapping it did nothing at all — the guided run never started.
      style={{ ...anchorStyle, pointerEvents: visible ? 'auto' : 'none' } as CSSProperties}
      aria-hidden={!visible}
    >
      <div className="service-card-motion">
        <motion.div
          className="service-card-swing"
          initial={false}
          animate={
            visible
              ? { opacity: 1, rotateY: 0, x: 0, scale: 1 }
              : { opacity: 0, rotateY: from * 46, x: from * 46, scale: 0.94 }
          }
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="service-card-float">
            <div
              ref={panelRef}
              className="service-card-3d"
              style={
                {
                  '--accent': service.accentColor,
                  // The panel keeps turning as the scene scrolls past it, the
                  // way a real object would as the camera moves by.
                  '--scroll-ry': `${((0.5 - t) * 16).toFixed(2)}deg`,
                  '--scene': t.toFixed(3),
                } as CSSProperties
              }
              onPointerMove={onPointerMove}
              onPointerLeave={onPointerLeave}
            >
              {/* the glass slab — a sibling of the content, not its parent:
                  backdrop-filter flattens everything inside it, which would
                  squash the content's depth layers back onto the surface */}
              <div className="service-card-plate" aria-hidden="true">
                <BorderBeam color={service.accentColor} duration={7}>
                  <SpotlightCard className="service-card">{null}</SpotlightCard>
                </BorderBeam>
              </div>

              <motion.div
                className="service-card-content"
                variants={contentVariants}
                initial="hidden"
                animate={visible ? 'show' : 'hidden'}
              >
                <motion.div variants={rise(44)} className="service-top">
                  <span className="service-index">
                    {String(index + 1).padStart(2, '0')}
                    <em>/{String(total).padStart(2, '0')}</em>
                  </span>
                  <p className="service-subtitle">{service.subtitle}</p>
                </motion.div>

                <motion.h3 variants={rise(34)} className="service-title">
                  {service.title}
                </motion.h3>
                <motion.span variants={ruleVariants} className="service-rule" aria-hidden="true" />

                <motion.p variants={rise(14)} className="service-description">
                  {service.description}
                </motion.p>

                <motion.ul variants={listVariants} className="service-items">
                  {service.items.map((item) => (
                    <motion.li key={item} variants={itemVariants}>
                      <span style={{ color: service.accentColor }}>—</span>
                      {item}
                    </motion.li>
                  ))}
                </motion.ul>

                {/* how far through this scene you are — fills as you scroll */}
                <motion.div variants={rise(18)} className="service-progress" aria-hidden="true">
                  <span />
                </motion.div>
              </motion.div>

              {/* icon badge: the nearest layer, well in front of the glass */}
              <motion.span
                className="service-badge"
                aria-hidden="true"
                initial={false}
                animate={visible ? { opacity: 1, scale: 1, z: 70 } : { opacity: 0, scale: 0.6, z: 70 }}
                transition={{ duration: 0.45, delay: visible ? 0.32 : 0, ease: 'easeOut' }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path
                    d={ICONS[service.id] ?? ICONS.maintenance}
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </motion.span>

              {/* HUD corner brackets, floating furthest forward */}
              <span className="service-corner service-corner-tl" aria-hidden="true" />
              <span className="service-corner service-corner-br" aria-hidden="true" />
            </div>
          </div>
        </motion.div>
      </div>

      {/* Connector line + pulsing hotspot — desktop only */}
      <svg className="service-connector" width="40" height="2" aria-hidden="true">
        <line
          x1={side === 'right' ? 40 : 0}
          y1="1"
          x2={side === 'right' ? 0 : 40}
          y2="1"
          stroke={service.accentColor}
          strokeWidth="1"
          strokeOpacity="0.5"
          strokeDasharray="4 3"
        />
        <circle
          className="hotspot-ring"
          cx={side === 'right' ? 0 : 40}
          cy="1"
          r="3"
          fill="none"
          stroke={service.accentColor}
          strokeWidth="1"
        />
        <circle
          cx={side === 'right' ? 0 : 40}
          cy="1"
          r="3"
          fill={service.accentColor}
          style={{ filter: `drop-shadow(0 0 4px ${service.accentColor})` }}
        />
      </svg>
    </div>
  )
}
