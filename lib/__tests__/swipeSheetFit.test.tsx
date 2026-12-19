import { cleanup, render } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Whether the screen is one where sheets run under Safari's toolbar, as a test sets it; the rest of deviceFit is real.
const screen = { fit: null as { aligned: boolean; profile: null } | null }
vi.mock('../../components/ds/deviceFit', async (real) => {
  const m = await real<typeof import('../../components/ds/deviceFit')>()
  return { ...m, useScreenFit: () => screen.fit, screenFitNow: () => screen.fit, belowViewport: () => 0 }
})

import SwipeSheet from '../../components/ds/SwipeSheet'
import { lockScroll, scrollFrozen } from '../../components/ds/scrollLock'

beforeAll(() => {
  // jsdom has neither observer nor media queries; the sheet needs them only to move.
  class Observer {
    observe() {}
    disconnect() {}
  }
  globalThis.ResizeObserver ??= Observer as unknown as typeof ResizeObserver
  globalThis.IntersectionObserver ??= Observer as unknown as typeof IntersectionObserver
  window.matchMedia ??= ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  window.scrollTo = (() => {}) as typeof window.scrollTo
})
beforeEach(() => {
  screen.fit = null
  document.body.removeAttribute('style')
  document.documentElement.removeAttribute('style')
  // The app's root (#root), which the page freeze holds (the sheets themselves go into body).
  if (!document.getElementById('root')) document.body.prepend(Object.assign(document.createElement('div'), { id: 'root' }))
})
afterEach(cleanup)

const sheet = () => (
  <SwipeSheet side="bottom" fit="square" onDismissed={() => {}} backdropClassName="" panelClassName="">
    <p>Settings</p>
  </SwipeSheet>
)
// Under the toolbar the layer is in body, not where it was rendered; elsewhere in place.
const layer = (_c?: HTMLElement) => document.querySelector<HTMLElement>('.ff-swipe')!

describe('SwipeSheet layout under the toolbar', () => {
  it('keeps the layout it mounted with while the screen changes under it', () => {
    screen.fit = { aligned: true, profile: null }
    const { container, rerender } = render(sheet())
    expect(layer(container).dataset.aligned).toBe('true')
    expect(scrollFrozen()).toBe(true)
    // A rotation: the screen is no longer one it runs under the toolbar on, but the page is still frozen for it.
    screen.fit = { aligned: false, profile: null }
    rerender(sheet())
    expect(layer(container).dataset.aligned).toBe('true')
    expect(layer(container).style.position).toBe('absolute')
    expect(scrollFrozen()).toBe(true)
    cleanup()
    expect(scrollFrozen()).toBe(false)
    expect(document.getElementById('root')!.style.position).toBe('')
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('renders an aligned layer into body, inside a copy of the .ff root it was rendered in', () => {
    screen.fit = { aligned: true, profile: null }
    const { container } = render(
      <div className="ff text-ff-text antialiased" data-sidebar="open" data-x="1">
        {sheet()}
      </div>,
    )
    const el = layer()
    // Not inside where it was rendered: in body, against the initial containing block.
    expect(container.contains(el)).toBe(false)
    const scope = el.parentElement!
    expect(scope.parentElement).toBe(document.body)
    expect(scope.className).toBe('ff text-ff-text antialiased')
    expect(scope.dataset.sidebar).toBe('open')
    expect(scope.dataset.x).toBe('1')
    expect(scope.style.display).toBe('contents')
    expect(el.style.position).toBe('absolute')
    expect(el.style.top).toBe('0px')
    // Nothing above it is a containing block, a stacking context or a clip the freeze made.
    for (let a: HTMLElement | null = scope; a; a = a.parentElement) expect(a.style.position).not.toBe('fixed')
    expect(document.body.getAttribute('style')).toBeNull()
  })

  it('keeps a layer that is not under the toolbar where it was rendered', () => {
    const { container } = render(<div className="ff">{sheet()}</div>)
    expect(container.contains(layer())).toBe(true)
  })

  it('stays in the viewport on a page already held without a freeze, though the screen has since become aligned', () => {
    // Something was up (the page hidden, not frozen) before the screen became aligned.
    const release = lockScroll()
    expect(scrollFrozen()).toBe(false)
    screen.fit = { aligned: true, profile: null }
    const { container } = render(sheet())
    expect(layer(container).dataset.aligned).toBeUndefined()
    expect(layer(container).className).toContain('fixed')
    expect(scrollFrozen()).toBe(false)
    cleanup()
    release()
    expect(document.body.style.overflow).toBe('')
  })

  it('does not take up the toolbar layout after mounting in the viewport', () => {
    const { container, rerender } = render(sheet())
    expect(layer(container).dataset.aligned).toBeUndefined()
    screen.fit = { aligned: true, profile: null }
    rerender(sheet())
    expect(layer(container).dataset.aligned).toBeUndefined()
    expect(scrollFrozen()).toBe(false)
  })
})
