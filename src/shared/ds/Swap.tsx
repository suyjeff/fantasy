import { type ReactNode, useRef } from 'react'
import { byKeyboard, motionMs, motionToken, reducedMotion, useIsoLayoutEffect } from './hooks'

/**
 * Content that changes with a picker fades in over a quick beat. The box takes its new height at once: easing a height
 * lays the page out on every frame. From the keyboard and under reduced motion there is no fade.
 */
export const Swap = ({ k, children }: { k: string; children: ReactNode }) => {
  const inner = useRef<HTMLDivElement>(null)
  const prev = useRef(k)
  useIsoLayoutEffect(() => {
    if (prev.current === k) return
    prev.current = k
    if (reducedMotion() || byKeyboard()) return
    // Children stay mounted (their sort and paging survive); the fade is replayed on the same node.
    inner.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: motionMs('quick'), easing: motionToken('ease-out') })
  }, [k])
  return <div ref={inner}>{children}</div>
}
