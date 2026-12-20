import { useCallback, useRef, useSyncExternalStore } from 'react'
import { haptic, subscribeHaptics, switchTapped, switchToggled } from '@/shared/lib/haptics'

// An iPhone plays a haptic only when a real finger lands on an <input type="checkbox" switch>: a switch clicked from
// code is silent (src/shared/lib/haptics). So a control that plays a haptic on a tap carries a switch over itself, see-through
// and the control's full size, as its last child. The finger lands on the switch, iOS ticks as it toggles, and the
// switch hands the tap to the control: it stops its own click and, once that click has toggled it, clicks the control
// once, which then does what a tap on it always did (its onClick, a form's submit, a link's navigation, a tab's or
// radio's pick). Clicking the control from the switch's change rather than its click keeps the switch in the page for
// the whole of its own click, even when the control's answer takes the control away (an Undo, a menu item).
//
// Only there: a touch screen with no Vibration API, with Haptics on. Android vibrates from the control's own handler
// and a desktop plays nothing, so neither gets a switch. Keyboard activation (Enter, Space) never reaches the switch.
// It is hidden from assistive tech and out of the tab order, takes no room (absolute, over its host's padding box), and
// the host is positioned for it when it is not already (styles/fantasy.css, "Haptic switch").

/** Whether controls carry a switch now: an iPhone with Haptics on (`always`: whatever the setting). */
export const useHapticSwitch = (always = false) =>
  useSyncExternalStore(
    subscribeHaptics,
    () => haptic.switchPath() && (always || haptic.enabled),
    () => false,
  )

// The tap being handed to a control: a click on a switch while one is under way is not a second tap.
let forwarding = false
// The switch that just took a tap, until its click has run its course: the control it covers may re-render as the
// tap lands (the option it picks is now the picked one, a press that disables its button), and the switch stays put
// until then rather than leave the page in the middle of its own click.
let held: HTMLInputElement | null = null
const heldListeners = new Set<() => void>()
const subscribeHeld = (fn: () => void) => {
  heldListeners.add(fn)
  return () => void heldListeners.delete(fn)
}

const FOCUSABLE = 'button, a[href], input, select, textarea, summary, [tabindex]'

// A switch's click is the host's tap, not a click of its own: stopped as it starts out, at the window, so nothing in
// the page hears it (React, a capturing listener, the sound bindings), not even the switch. It still toggles the
// switch (only a cancelled click would not), and the toggle hands the tap on (handOff).
if (typeof window !== 'undefined')
  window.addEventListener(
    'click',
    (e) => {
      const t = e.target
      if (!(t instanceof HTMLInputElement) || !t.classList.contains('ff-haptic-switch')) return
      e.stopPropagation()
      if (!forwarding) switchTapped()
    },
    true,
  )

/**
 * The switch toggled: its click has run its course (with the switch still in the page for all of it, whatever the
 * control then does to the page), so now the control gets its tap, once, and the focus the tap gave the switch. A
 * click something cancelled (a swipe that ended on the control) toggles nothing, and the control gets nothing either.
 */
const handOff = (e: Event) => {
  e.stopPropagation()
  const input = e.currentTarget as HTMLInputElement
  const host = input.parentElement
  if (forwarding || !host) return
  switchToggled()
  forwarding = true
  held = input
  try {
    host.click()
  } finally {
    forwarding = false
    setTimeout(() => {
      if (held !== input) return
      held = null
      heldListeners.forEach((fn) => fn())
    })
  }
  // Where the tap focused the switch (as it would have focused the control), the control takes it, quietly: a roving
  // tab group and a menu's trigger go on from there. Where the control moved focus itself (a dialog it opened), or the
  // tap focused nothing (Safari, or a control that keeps focus in a field), focus stays where it is.
  if (document.activeElement !== input) return
  if (host.isConnected && host.matches(FOCUSABLE) && !host.matches(':disabled')) host.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
  else input.blur()
}
const stop = (e: Event) => e.stopPropagation()

/** Listens natively, on the switch itself, so its toggle is stopped before React (or anything else) sees it. */
const wire = (input: HTMLInputElement) => {
  input.addEventListener('input', stop)
  input.addEventListener('change', handOff)
  return () => {
    input.removeEventListener('input', stop)
    input.removeEventListener('change', handOff)
  }
}

// React has no `switch` prop: set as a plain attribute.
const SWITCH = { switch: '' } as Record<string, string>

/**
 * The switch an iPhone needs under the finger to play a control's haptic: render it as the last child of the
 * control (a button, a link, a role=tab or role=radio element) whose tap plays one. Renders nothing elsewhere.
 */
export const HapticSwitch = ({
  disabled,
  when = true,
  always,
}: {
  /** The control is disabled: no switch, so the tap goes nowhere, as it would. */
  disabled?: boolean
  /** Whether this tap plays a haptic: false for the option already picked, a step past the end. */
  when?: boolean
  /** Felt whatever the Haptics setting says: the setting's own On, so turning it on is felt. */
  always?: boolean
}) => {
  const on = useHapticSwitch(always)
  const el = useRef<HTMLInputElement | null>(null)
  const keep = useSyncExternalStore(subscribeHeld, () => held !== null && held === el.current, () => false)
  const ref = useCallback((input: HTMLInputElement | null) => {
    el.current = input
    if (!input) return
    const unwire = wire(input)
    return () => {
      el.current = null
      unwire()
    }
  }, [])
  if (!on || ((disabled || !when) && !keep)) return null
  return <input ref={ref} type="checkbox" {...SWITCH} tabIndex={-1} aria-hidden className="ff-haptic-switch absolute inset-0 m-0! size-full cursor-[inherit] p-0 opacity-0" />
}
