import { useEffect, useState, type RefObject } from 'react'

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)

interface FooterPressure {
  /** 0 = footer is clear, 1 = overlay must be gone. */
  overlap: number
  /** Px to raise the overlay so it sits centred in the space above the footer. */
  lift: number
}

const IDLE: FooterPressure = { overlap: 0, lift: 0 }

/**
 * Keeps a fixed overlay clear of the footer, on every viewport.
 *
 * The footer is not a fixed height — it reflows with the viewport, the zoom
 * level and text wrapping, and on a phone it eats 77-88% of the screen. Two
 * things follow from measuring it rather than assuming it:
 *
 *   lift    — the overlay is re-centred in whatever space the footer has left,
 *             so it rides up instead of being buried. Zero on desktop, where
 *             the footer never reaches it, so nothing moves there.
 *   overlap — rises to 1 as the footer closes the last of the gap, and the
 *             caller fades out. The fade runs over half an element-height of
 *             scroll, so it completes before the two ever share a pixel.
 *
 * Scaling the fade to the element's own height keeps that true for a 200px
 * headline and a 42px button alike.
 *
 * rAF-throttled to at most one layout read per frame, and fully reversible —
 * the overlay settles back the moment you scroll up.
 */
export function useFooterOverlap(
  ref: RefObject<Element | null>,
  /**
   * Px at the top of the viewport that are already taken (the fixed navbar).
   * The overlay is centred in the space BELOW this and above the footer.
   * Without it the "free space" was measured from the very top of the screen,
   * so on a phone — where the footer leaves little room — the booking headline
   * was lifted up underneath the navbar while still half visible.
   */
  topInset = 0
): FooterPressure {
  const [state, setState] = useState<FooterPressure>(IDLE)

  useEffect(() => {
    const el = ref.current
    const footer = document.querySelector('.footer')
    if (!el || !footer) return

    let frame = 0
    let lastOverlap = 0
    let lastLift = 0
    /** Extra frames to keep measuring after a change — see below. */
    let settle = 0

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }

    const measure = () => {
      frame = 0
      const elRect = el.getBoundingClientRect()
      const footRect = footer.getBoundingClientRect()
      const vh = window.innerHeight
      const h = elRect.height

      // Centred in the viewport is the resting position; raise it only as far
      // as it takes to centre in the gap above the footer, never off-screen.
      const resting = (vh - h) / 2
      const inFreeSpace = topInset + Math.max(0, (footRect.top - topInset - h) / 2)
      const lift = Math.min(Math.max(0, resting - inFreeSpace), resting)

      // Overlap is measured against the rect as it is actually rendered —
      // getBoundingClientRect already includes the transform, so re-adding
      // `lift` here would count the shift twice. Reading the live rect keeps
      // this correct for any element, lifted or bottom-anchored.
      const gap = footRect.top - elRect.bottom
      const band = h * 0.5
      const overlap = h > 0 ? clamp01((band - gap) / band) : 0

      if (Math.abs(lastOverlap - overlap) > 0.01 || Math.abs(lastLift - lift) > 0.5) {
        lastOverlap = overlap
        lastLift = lift
        setState({ overlap, lift })
        settle = 3
      }

      /* The rect read above still carries the PREVIOUS lift — the new one is
         only on screen after React commits it. During a continuous scroll the
         next scroll event corrects that within a frame, but a single jump
         (reduced-motion navigation, a scrollbar click, End) fires exactly one
         event: the overlap was then computed against where the overlay used
         to be and never revisited, leaving it hidden or half-faded at rest.
         So after any change, keep measuring for a few frames until it holds. */
      if (settle > 0) {
        settle--
        schedule()
      }
    }

    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [ref, topInset])

  return state
}