import { act, cleanup, render } from '@testing-library/react'
import React, { useState } from 'react'
import { WebHaptics } from 'web-haptics'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HapticSwitch } from '../../components/HapticSwitch'
import { haptic, resetHaptics } from '../haptics'
import { Segmented } from '../../components/ui'

// The switch an iPhone needs under the finger: when a control carries one, and how a tap on it becomes one tap on the
// control. jsdom has no Vibration API, so this is the iPhone's path unless a test gives it one.

let coarse = true
const setVibrate = (on: boolean) => ((WebHaptics as unknown as { isSupported: boolean }).isSupported = on)

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  coarse = true
  window.matchMedia = ((q: string) => ({ matches: q === '(pointer: coarse)' && coarse, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  resetHaptics()
  setVibrate(false)
})
afterEach(() => {
  cleanup()
  setVibrate(false)
})

const sw = (root: ParentNode = document) => root.querySelector<HTMLInputElement>('input.ff-haptic-switch')

describe('when a control carries a switch', () => {
  it('on a touch screen with no Vibration API and Haptics on', () => {
    const { container } = render(<button type="button">Go<HapticSwitch /></button>)
    const input = sw(container)!
    expect(input).toBeTruthy()
    expect(input.type).toBe('checkbox')
    expect(input.hasAttribute('switch')).toBe(true)
    expect(input.tabIndex).toBe(-1)
    expect(input.getAttribute('aria-hidden')).toBe('true')
    expect(input.className).toMatch(/\babsolute\b/)
    expect(input.className).toMatch(/\binset-0\b/)
    expect(input.className).toMatch(/\bopacity-0\b/)
    // The last child, so it paints over the control's own content.
    expect(container.querySelector('button')!.lastElementChild).toBe(input)
  })

  it('not on a fine pointer, nor where the Vibration API is (Android)', () => {
    coarse = false
    resetHaptics()
    const a = render(<button type="button">Go<HapticSwitch /></button>)
    expect(sw(a.container)).toBeNull()
    a.unmount()
    coarse = true
    resetHaptics()
    setVibrate(true)
    const b = render(<button type="button">Go<HapticSwitch /></button>)
    expect(sw(b.container)).toBeNull()
  })

  it('not with Haptics off, and again once they are on', () => {
    haptic.setEnabled(false)
    const { container } = render(<button type="button">Go<HapticSwitch /></button>)
    expect(sw(container)).toBeNull()
    act(() => haptic.setEnabled(true))
    expect(sw(container)).toBeTruthy()
  })

  it('on the setting’s own On whatever the setting says', () => {
    haptic.setEnabled(false)
    const { container } = render(<button type="button">On<HapticSwitch always /></button>)
    expect(sw(container)).toBeTruthy()
  })

  it('not on a disabled control, nor where the tap plays nothing', () => {
    const { container } = render(
      <>
        <button type="button" disabled>
          A<HapticSwitch disabled />
        </button>
        <button type="button">
          B<HapticSwitch when={false} />
        </button>
      </>,
    )
    expect(sw(container)).toBeNull()
  })
})

describe('a tap on the switch', () => {
  it('clicks the control once, as itself, and nothing above hears the switch', () => {
    const onClick = vi.fn((e: React.MouseEvent) => e.target)
    const heard: EventTarget[] = []
    const changes = vi.fn()
    const listen = (e: Event) => heard.push(e.target!)
    document.addEventListener('click', listen)
    document.addEventListener('change', changes)
    const { container } = render(
      <button type="button" onClick={onClick}>
        Go
        <HapticSwitch />
      </button>,
    )
    const button = container.querySelector('button')!
    sw(container)!.click()
    document.removeEventListener('click', listen)
    document.removeEventListener('change', changes)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClick.mock.results[0].value).toBe(button)
    expect(heard).toEqual([button])
    expect(changes).not.toHaveBeenCalled()
  })

  it('is heard by nothing in the page, a capturing listener included', () => {
    const captured: EventTarget[] = []
    const listen = (e: Event) => captured.push(e.target!)
    document.addEventListener('click', listen, true)
    const { container } = render(
      <button type="button">
        Go
        <HapticSwitch />
      </button>,
    )
    sw(container)!.click()
    document.removeEventListener('click', listen, true)
    expect(captured).toEqual([container.querySelector('button')])
  })

  it('does not recurse when the control clicks its own switch', () => {
    let n = 0
    const Self = () => (
      <button
        type="button"
        onClick={(e) => {
          n++
          e.currentTarget.querySelector<HTMLInputElement>('input')?.click()
        }}
      >
        Go
        <HapticSwitch />
      </button>
    )
    const { container } = render(<Self />)
    sw(container)!.click()
    expect(n).toBe(1)
  })

  it('submits a form from its submit button, once', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    const { container } = render(
      <form onSubmit={onSubmit}>
        <input name="q" defaultValue="hi" />
        <button type="submit">
          Send
          <HapticSwitch />
        </button>
      </form>,
    )
    sw(container)!.click()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    // The switch has no name: the form sends what it always did.
    expect([...new FormData(container.querySelector('form')!).keys()]).toEqual(['q'])
  })

  it('follows a link, and a router link’s own handler runs once', async () => {
    const route = vi.fn((e: React.MouseEvent) => e.preventDefault())
    const { container } = render(
      <>
        <a href="#there" id="plain">
          There
          <HapticSwitch />
        </a>
        <a href="/elsewhere" id="routed" onClick={route}>
          Elsewhere
          <HapticSwitch />
        </a>
      </>,
    )
    sw(container.querySelector('#plain')!)!.click()
    await new Promise((r) => setTimeout(r, 10))
    expect(window.location.hash).toBe('#there')
    sw(container.querySelector('#routed')!)!.click()
    expect(route).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).not.toBe('/elsewhere')
  })

  it('picks a tab (role=tab on a div) and gives it the focus the tap gave the switch', () => {
    const Strip = () => {
      const [on, setOn] = useState('a')
      return (
        <div role="tablist">
          {['a', 'b'].map((k) => (
            <div key={k} role="tab" tabIndex={on === k ? 0 : -1} aria-selected={on === k} data-k={k} onClick={() => setOn(k)}>
              {k}
              <HapticSwitch when={on !== k} />
            </div>
          ))}
        </div>
      )
    }
    const { container } = render(<Strip />)
    const b = container.querySelector<HTMLElement>('[data-k="b"]')!
    const input = sw(b)!
    input.focus()
    act(() => input.click())
    expect(b.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(b)
  })

  it('stays under the finger through its own click when the option it picks becomes the picked one', async () => {
    const Pick = () => {
      const [v, setV] = useState<'x' | 'y'>('x')
      return (
        <Segmented
          label="Pick"
          value={v}
          onChange={setV}
          options={[
            { key: 'x', label: 'X' },
            { key: 'y', label: 'Y' },
          ]}
        />
      )
    }
    const { container } = render(<Pick />)
    const [x, y] = container.querySelectorAll('button')
    // The picked option carries none: a tap there plays nothing.
    expect(sw(x)).toBeNull()
    const input = sw(y)!
    act(() => input.click())
    expect(y.getAttribute('aria-checked')).toBe('true')
    expect(sw(y)).toBe(input)
    await act(() => new Promise((r) => setTimeout(r, 5)))
    expect(sw(y)).toBeNull()
    expect(sw(x)).toBeTruthy()
  })

  it('gives nothing to the control when something cancels the tap (a swipe that ended on it)', () => {
    const onClick = vi.fn()
    // As the swipeable card stack does: a click that ends a swipe is caught on its way down and goes no further.
    const { container } = render(
      <div
        onClickCapture={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <button type="button" onClick={onClick}>
          Go
          <HapticSwitch />
        </button>
      </div>,
    )
    sw(container)!.click()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('stays in the page through its own click when the control takes itself away (an Undo)', () => {
    let connectedAtClick: boolean | null = null
    const Undo = () => {
      const [shown, setShown] = useState(true)
      return shown ? (
        <button
          type="button"
          onClick={(e) => {
            connectedAtClick = e.currentTarget.isConnected
            setShown(false)
          }}
        >
          Undo
          <HapticSwitch />
        </button>
      ) : (
        <p>Put back</p>
      )
    }
    const { container } = render(<Undo />)
    const input = sw(container)!
    let toggledWhileIn = false
    const seen = (e: Event) => e.target === input && (toggledWhileIn = input.isConnected && input.checked)
    window.addEventListener('change', seen, true)
    act(() => input.click())
    window.removeEventListener('change', seen, true)
    expect(toggledWhileIn).toBe(true)
    expect(connectedAtClick).toBe(true)
    expect(container.textContent).toBe('Put back')
  })

  it('leaves keyboard activation to the control', () => {
    const onClick = vi.fn()
    const { container } = render(
      <button type="button" onClick={onClick}>
        Go
        <HapticSwitch />
      </button>,
    )
    const input = sw(container)!
    const toggled = vi.fn()
    input.addEventListener('change', toggled)
    // Enter or Space on a focused button is a click on the button itself.
    container.querySelector('button')!.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(toggled).not.toHaveBeenCalled()
  })
})
