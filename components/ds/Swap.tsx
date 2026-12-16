import { type ReactNode, useRef } from 'react'
import { byKeyboard, motionMs, motionToken, reducedMotion, useIsoLayoutEffect } from './hooks'

/**
 * Content that changes with a picker: the new content fades in over a quick beat, so a switch never flashes. The box
 * takes its new height at once: a picker is flipped back and forth far too often for the page to ease around after
 * it, and easing a height lays the page out on every frame. From the keyboard (arrows along the picker) and under
 * reduced motion it swaps with no fade at all.
 */
export const Swap = ({ k, children, className }: { k: string; children: ReactNode; className?: string }) => {
  const inner = useRef<HTMLDivElement>(null)
  const prev = useRef(k)
  useIsoLayoutEffect(() => {
    if (prev.current === k) return
    prev.current = k
    if (reducedMotion() || byKeyboard()) return
    // Children stay mounted (their sort and paging survive); the fade is replayed on the same node.
    inner.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: motionMs('quick'), easing: motionToken('ease-out') })
  }, [k])
  return (
    <div className={className}>
      <div ref={inner}>{children}</div>
    </div>
  )
}
