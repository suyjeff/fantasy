import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Whether sheets run under Safari's toolbar decides how the page is held; the rest of deviceFit is not needed here.
const fit = { aligned: false }
vi.mock('../../components/deviceFit', () => ({ screenFitNow: () => fit }))

import { lockScroll, pageScrollY, scrollFrozen, scrollHeld, scrollPage } from '../../components/scrollLock'

describe('lockScroll', () => {
  let y = 0
  let x = 0
  const scrollTo = vi.fn((o: ScrollToOptions) => {
    // A fixed body leaves the document nothing to scroll: it sits at 0 whatever is asked.
    const frozen = document.body.style.position === 'fixed'
    y = frozen ? 0 : (o.top ?? y)
    x = frozen ? 0 : (o.left ?? x)
  })
  beforeEach(() => {
    y = 0
    x = 0
    scrollTo.mockClear()
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y })
    Object.defineProperty(window, 'scrollX', { configurable: true, get: () => x })
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo
    document.body.removeAttribute('style')
  })
  afterEach(() => {
    fit.aligned = false
  })

  it('hides the body overflow until the last holder lets go, elsewhere', () => {
    document.body.style.overflow = 'auto'
    const a = lockScroll()
    const b = lockScroll()
    expect(document.body.style.overflow).toBe('hidden')
    a()
    a()
    expect(document.body.style.overflow).toBe('hidden')
    b()
    expect(document.body.style.overflow).toBe('auto')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('under the toolbar, freezes the page at the document origin and puts it back at the same pixel', () => {
    fit.aligned = true
    y = 1234.5
    document.body.style.top = '3px'
    document.body.style.overflow = 'hidden'
    const a = lockScroll()
    expect(document.body.style.position).toBe('fixed')
    expect(document.body.style.top).toBe('-1234.5px')
    expect(document.body.style.left).toBe('0px')
    expect(document.body.style.right).toBe('0px')
    expect(document.body.style.width).toBe('100%')
    expect(document.body.style.overflow).toBe('visible')
    expect(window.scrollY).toBe(0)
    expect(scrollFrozen()).toBe(true)

    // A sheet over the sheet shares the freeze: nothing is measured or moved again.
    const b = lockScroll()
    expect(document.body.style.top).toBe('-1234.5px')
    a()
    expect(document.body.style.position).toBe('fixed')
    expect(window.scrollY).toBe(0)

    b()
    expect(document.body.style.position).toBe('')
    expect(document.body.style.top).toBe('3px')
    expect(document.body.style.width).toBe('')
    expect(document.body.style.overflow).toBe('hidden')
    expect(window.scrollY).toBe(1234.5)
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 1234.5, behavior: 'instant' })
    expect(scrollFrozen()).toBe(false)
    // Releasing again does nothing.
    b()
    expect(window.scrollY).toBe(1234.5)
  })

  it('keeps the way it held the page until everyone has let go, even if the screen changes meanwhile', () => {
    fit.aligned = true
    y = 200
    const a = lockScroll()
    fit.aligned = false
    const b = lockScroll()
    a()
    b()
    expect(document.body.style.position).toBe('')
    expect(document.body.style.overflow).toBe('')
    expect(window.scrollY).toBe(200)
    // The next lock reads the screen afresh.
    const c = lockScroll()
    expect(document.body.style.overflow).toBe('hidden')
    c()
  })

  it('lets a scroll asked for while frozen win over the one it held (a navigation under the drawer)', () => {
    fit.aligned = true
    y = 900
    const release = lockScroll()
    expect(scrollHeld()).toBe(true)
    // Read while frozen, the page's offset is the held one, not the document's 0.
    expect(window.scrollY).toBe(0)
    expect(pageScrollY()).toBe(900)
    scrollPage(0)
    expect(pageScrollY()).toBe(0)
    // The frozen body shows the page where it was asked to be, and the document stays at its origin.
    expect(document.body.style.top).toBe('0px')
    expect(window.scrollY).toBe(0)
    // A tab coming back to where it was left, still under the sheet.
    scrollPage(340)
    expect(document.body.style.top).toBe('-340px')
    expect(pageScrollY()).toBe(340)
    release()
    expect(scrollHeld()).toBe(false)
    expect(window.scrollY).toBe(340)
    expect(pageScrollY()).toBe(340)
  })

  it('scrolls the document itself when the page is only hidden, or not held', () => {
    y = 500
    expect(pageScrollY()).toBe(500)
    scrollPage(0)
    expect(window.scrollY).toBe(0)
    const release = lockScroll()
    scrollPage(120)
    expect(window.scrollY).toBe(120)
    expect(pageScrollY()).toBe(120)
    release()
    expect(window.scrollY).toBe(120)
  })
})
