import { useRef, type PointerEvent, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** 0–1 — how far the content follows the cursor. */
  strength?: number
  className?: string
}

/**
 * Magnetic hover (React Bits "Magnet" style): the child is gently pulled
 * toward the cursor while hovered and springs back on leave.
 */
export default function Magnet({ children, strength = 0.3, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  // Pointer events, mouse only: a tap also fires a synthetic mousemove but no
  // mouseleave until the next tap elsewhere, so on a phone the button stayed
  // parked off-centre wherever the finger landed.
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el || e.pointerType !== 'mouse') return
    const rect = el.getBoundingClientRect()
    const x = e.clientX - (rect.left + rect.width / 2)
    const y = e.clientY - (rect.top + rect.height / 2)
    el.style.transform = `translate(${x * strength}px, ${y * strength}px)`
  }

  const onPointerLeave = () => {
    const el = ref.current
    if (el) el.style.transform = 'translate(0px, 0px)'
  }

  return (
    <div ref={ref} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave} className={`magnet ${className}`}>
      {children}
    </div>
  )
}
