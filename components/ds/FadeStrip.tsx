import React, { useEffect, useRef, useState } from 'react'
import { cx } from './cx'

/** A horizontally scrolling strip that fades its right edge on phones while more sits beyond it. `trailingOnly` keeps
 *  the leading edge crisp, for a table whose first column sticks there. */
export const FadeStrip = ({
  className,
  children,
  trailingOnly,
  scrollRef,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { trailingOnly?: boolean; /** The strip itself, for a caller that watches its scroll too. */ scrollRef?: React.MutableRefObject<HTMLDivElement | null> }) => {
  const own = useRef<HTMLDivElement>(null)
  const ref = scrollRef ?? own
  const [more, setMore] = useState(false)
  const [before, setBefore] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      setMore(el.scrollWidth - el.scrollLeft - el.clientWidth > 2)
      setBefore(el.scrollLeft > 2)
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', measure)
      ro.disconnect()
    }
  }, [])
  return (
    <div
      ref={ref}
      {...rest}
      // Each edge fades only while something sits beyond it, so a strip at rest shows no fade and one mid-scroll hints both ways.
      className={cx(
        'ff-scroll-x',
        className,
        more && before && !trailingOnly && 'max-md:[mask-image:linear-gradient(to_right,transparent,black_10%,black_88%,transparent)]',
        more && (!before || trailingOnly) && 'max-md:[mask-image:linear-gradient(to_right,black_88%,transparent)]',
        !more && before && !trailingOnly && 'max-md:[mask-image:linear-gradient(to_right,transparent,black_10%)]',
      )}
    >
      {children}
    </div>
  )
}
