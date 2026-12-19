import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Whether sheets run under Safari's toolbar decides how the page is held; the rest of deviceFit is not needed here.
const fit = { aligned: false }
vi.mock('../../components/ds/deviceFit', () => ({ screenFitNow: () => fit }))

import { lockScroll, pageScrollY, scrollFrozen, scrollHeld, scrollPage } from '../../components/ds/scrollLock'

describe('lockScroll', () => {
  let y = 0
  let x = 0
  // The app's root (#root), which a freeze holds; body is where the sheets go, and is never touched by one.
  let root: HTMLElement
  const scrollTo = vi.fn((o: ScrollToOptions) => {
    // A frozen root leaves the document nothing to scroll: it sits at 0 whatever is asked.
    const frozen = root.style.position === 'absolute'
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
    document.documentElement.removeAttribute('style')
    document.body.innerHTML = '<div id="root"></div>'
    root = document.getElementById('root')!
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

  it('under the toolbar, freezes the app root at the document origin and puts it back at the same pixel', () => {
    fit.aligned = true
    y = 1234.5
    root.style.top = '3px'
    root.style.overflow = 'auto'
    document.documentElement.style.overflow = 'scroll'
    const a = lockScroll(true)
    // The root is taken out of the flow where it was; absolute, not fixed, so it is no stacking context and nothing
    // in body (the sheets) is placed against it.
    expect(root.style.position).toBe('absolute')
    expect(root.style.top).toBe('-1234.5px')
    expect(root.style.left).toBe('0px')
    expect(root.style.right).toBe('0px')
    expect(root.style.overflow).toBe('clip')
    expect(root.style.height).toContain('1234.5px')
    // The document stops scrolling; body is left alone.
    // The root element is never clipped: Safari would stop painting under its toolbar.
    expect(document.documentElement.style.overflow).toBe('scroll')
    expect(document.body.getAttribute('style')).toBeNull()
    expect(window.scrollY).toBe(0)
    expect(scrollFrozen()).toBe(true)

    // A sheet over the sheet shares the freeze: nothing is measured or moved again.
    const b = lockScroll()
    expect(root.style.top).toBe('-1234.5px')
    a()
    expect(root.style.position).toBe('absolute')
    expect(window.scrollY).toBe(0)

    b()
    expect(root.style.position).toBe('')
    expect(root.style.top).toBe('3px')
    expect(root.style.height).toBe('')
    expect(root.style.overflow).toBe('auto')
    expect(document.documentElement.style.overflow).toBe('scroll')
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
    const a = lockScroll(true)
    fit.aligned = false
    const b = lockScroll()
    a()
    b()
    expect(root.style.position).toBe('')
    expect(document.documentElement.style.overflow).toBe('')
    expect(document.body.style.overflow).toBe('')
    expect(window.scrollY).toBe(200)
    // The next lock reads the screen afresh.
    const c = lockScroll(true)
    expect(document.body.style.overflow).toBe('hidden')
    c()
  })

  it('lets a scroll asked for while frozen win over the one it held (a navigation under the drawer)', () => {
    fit.aligned = true
    y = 900
    const release = lockScroll(true)
    expect(scrollHeld()).toBe(true)
    // Read while frozen, the page's offset is the held one, not the document's 0.
    expect(window.scrollY).toBe(0)
    expect(pageScrollY()).toBe(900)
    scrollPage(0)
    expect(pageScrollY()).toBe(0)
    // The frozen root shows the page where it was asked to be, and the document stays at its origin.
    expect(root.style.top).toBe('0px')
    expect(window.scrollY).toBe(0)
    // A tab coming back to where it was left, still under the sheet.
    scrollPage(340)
    expect(root.style.top).toBe('-340px')
    expect(root.style.height).toContain('340px')
    expect(pageScrollY()).toBe(340)
    release()
    expect(scrollHeld()).toBe(false)
    expect(window.scrollY).toBe(340)
    expect(pageScrollY()).toBe(340)
  })

  it('only freezes for a sheet under the toolbar; the drawer and side sheets just hold the page', () => {
    fit.aligned = true
    y = 300
    const release = lockScroll()
    expect(root.style.position).toBe('')
    expect(document.body.style.overflow).toBe('hidden')
    expect(y).toBe(300)
    release()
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

  it('hides the overflow instead where there is no app root to freeze', () => {
    fit.aligned = true
    root.remove()
    y = 300
    const release = lockScroll(true)
    expect(scrollFrozen()).toBe(false)
    expect(document.body.style.overflow).toBe('hidden')
    expect(window.scrollY).toBe(300)
    release()
    expect(document.body.style.overflow).toBe('')
  })

  it('holds the fixed bars in place as absolute boxes while frozen, and gives them back', () => {
    fit.aligned = true
    y = 200
    const bar = document.createElement('nav')
    bar.setAttribute('data-ff-pin', '')
    bar.setAttribute('style', 'grid-template-columns: 1fr')
    root.append(bar)
    const release = lockScroll(true)
    expect(document.documentElement.hasAttribute('data-ff-frozen')).toBe(true)
    expect(bar.style.position).toBe('absolute')
    release()
    expect(document.documentElement.hasAttribute('data-ff-frozen')).toBe(false)
    expect(bar.getAttribute('style')).toBe('grid-template-columns: 1fr')
  })
})
