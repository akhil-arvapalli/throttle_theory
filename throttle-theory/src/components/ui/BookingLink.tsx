import type { AnchorHTMLAttributes } from 'react'
import { SITE, HAS_BOOKING_LINK } from '../../config/site'
import { scrollToProgress, SECTIONS } from '../../hooks/useScrollProgress'

interface Props extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'target' | 'rel'> {
  /**
   * Where the button goes while no booking link is configured: scroll to the
   * contact section, or dial the phone line (for the button that already
   * lives in the contact section, where scrolling would be a no-op).
   */
  fallback?: 'contact' | 'phone'
}

/**
 * The booking CTA. Opens WhatsApp once `SITE.whatsappHref` is real; until then
 * it still does something useful instead of being a dead `href="#"`, which
 * jumped the page to the top and left `/#` in the address bar.
 */
export default function BookingLink({ fallback = 'contact', onClick, children, ...rest }: Props) {
  if (HAS_BOOKING_LINK) {
    return (
      <a {...rest} href={SITE.whatsappHref} target="_blank" rel="noopener noreferrer" onClick={onClick}>
        {children}
      </a>
    )
  }

  if (fallback === 'phone') {
    return (
      <a {...rest} href={SITE.phoneHref} onClick={onClick}>
        {children}
      </a>
    )
  }

  return (
    <a
      {...rest}
      href="#contact"
      onClick={(e) => {
        // Native anchor jumps are instant and bypass reduced-motion handling;
        // scrollToProgress does both properly.
        e.preventDefault()
        onClick?.(e)
        scrollToProgress(SECTIONS.contact)
      }}
    >
      {children}
    </a>
  )
}
