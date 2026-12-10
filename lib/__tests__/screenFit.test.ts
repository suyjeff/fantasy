import { describe, expect, it } from 'vitest'
import { documentTopInset, isSafari, safariVersion, sameFit, screenFit, simulatedMetrics, toolbarMode, type ScreenMetrics } from '../../components/deviceFit'

const SAFARI_26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'
const SAFARI_18 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1'

/** A Safari tab on a model in a layout, as the browser would report it (the same numbers the debug override uses). */
const tab = (spec: string, patch: Partial<ScreenMetrics> = {}): ScreenMetrics => ({ ...simulatedMetrics(spec)!, userAgent: SAFARI_26, ...patch })

describe('Safari identification', () => {
  it('reads Safari 26 from its own version, not the frozen iPhone OS token', () => {
    expect(isSafari(SAFARI_26)).toBe(true)
    expect(safariVersion(SAFARI_26)).toBe(26)
    expect(safariVersion(SAFARI_18)).toBe(18)
    expect(isSafari(CHROME_IOS)).toBe(false)
  })
})

describe('toolbarMode', () => {
  it('tells the three measured layouts apart by their viewport bounds', () => {
    expect(toolbarMode(tab('402:874:3:compact'))).toBe('compact')
    expect(toolbarMode(tab('402:874:3:bottom'))).toBe('bottom')
    expect(toolbarMode(tab('402:874:3:top'))).toBe('top')
    expect(toolbarMode(tab('390:844:3:bottom'))).toBe('bottom')
    expect(toolbarMode(tab('393:852:3:compact'))).toBe('compact')
  })
  it('uses the 94px Bottom toolbar on models without the Dynamic Island, 100px on the rest', () => {
    // 390x844: origin 47, large 844-47-58 = 739, small 739-94 = 645.
    expect(toolbarMode(tab('390:844:3:compact', { smallViewportHeight: 645 }))).toBe('bottom')
    expect(toolbarMode(tab('390:844:3:compact', { smallViewportHeight: 639 }))).toBe('unknown')
    // 402x874: origin 62, large 754, small 754-100 = 654.
    expect(toolbarMode(tab('402:874:3:compact', { smallViewportHeight: 654 }))).toBe('bottom')
  })
  it('is unknown when zoomed, at home-screen, at another width or with unmatched bounds', () => {
    expect(toolbarMode(tab('402:874:3:compact', { scale: 1.2 }))).toBe('unknown')
    expect(toolbarMode(tab('402:874:3:compact', { standalone: true }))).toBe('unknown')
    expect(toolbarMode(tab('402:874:3:compact', { viewportWidth: 980 }))).toBe('unknown')
    expect(toolbarMode(tab('402:874:3:compact', { largeViewportHeight: 700 }))).toBe('unknown')
    expect(toolbarMode(tab('402:874:3:compact', { portrait: false }))).toBe('unknown')
  })
  it('takes the 11 Pro (44px origin) from the 13 mini (50px) by the large viewport', () => {
    expect(toolbarMode(tab('375:812:3:compact'))).toBe('compact')
    expect(toolbarMode(tab('375:812:3:compact', { largeViewportHeight: 710, smallViewportHeight: 670 }))).toBe('compact')
  })
})

describe('documentTopInset', () => {
  it('is the measured Compact origin in Compact and Bottom', () => {
    expect(documentTopInset(tab('402:874:3:compact'), 'compact')).toBe(62)
    expect(documentTopInset(tab('402:874:3:bottom'), 'bottom')).toBe(62)
    expect(documentTopInset(tab('393:852:3:bottom'), 'bottom')).toBe(59)
    expect(documentTopInset(tab('390:844:3:compact'), 'compact')).toBe(47)
    expect(documentTopInset(tab('375:812:3:compact', { largeViewportHeight: 710 }), 'compact')).toBe(44)
  })
  it('moves with the upper bar in Top: 60px lower expanded, 16px less once collapsed', () => {
    const top = tab('402:874:3:top')
    expect(documentTopInset(top, 'top')).toBe(62 + 60)
    expect(documentTopInset({ ...top, visualViewportHeight: top.smallViewportHeight + 108 }, 'top')).toBe(62 + 44)
    expect(documentTopInset({ ...top, visualViewportHeight: top.smallViewportHeight + 54 }, 'top')).toBe(62 + 52)
  })
  it('has no origin for a model that was never measured, or before Safari 26', () => {
    expect(documentTopInset(tab('402:874:3:compact', { width: 400 }), 'compact')).toBeNull()
    expect(documentTopInset(tab('402:874:3:compact', { userAgent: SAFARI_18 }), 'compact')).toBeNull()
  })
})

describe('screenFit', () => {
  it('runs sheets to the screen foot in each layout, with the toolbar top as the visible foot', () => {
    // 16 Pro, Bottom: origin 62, so the screen foot is 874-62 = 812; the toolbar's top is the small viewport's, 654.
    expect(screenFit(tab('402:874:3:bottom'))).toMatchObject({ aligned: true, mode: 'bottom', topInset: 62, screenBottom: 812, visibleBottom: 654 })
    // 15, Compact: origin 59, foot 793; the pill's top 40px above the large viewport's 735.
    expect(screenFit(tab('393:852:3:compact'))).toMatchObject({ aligned: true, mode: 'compact', topInset: 59, screenBottom: 793, visibleBottom: 695 })
    // 14, Top: origin 47+60 with the bar expanded; the lower toolbar's top is the small viewport's.
    expect(screenFit(tab('390:844:3:top'))).toMatchObject({ aligned: true, mode: 'top', topInset: 107, screenBottom: 737, visibleBottom: 645 })
    // Pro Max, Compact.
    expect(screenFit(tab('440:956:3:compact'))).toMatchObject({ aligned: true, screenBottom: 894, visibleBottom: 796 })
  })
  it('follows the visual viewport: the keyboard raises the visible foot', () => {
    expect(screenFit(tab('402:874:3:compact', { visualViewportHeight: 400, visualViewportOffsetTop: 20 })).visibleBottom).toBe(420)
  })
  it('carries the display corner, or none for a square-cornered model', () => {
    expect(screenFit(tab('402:874:3:compact')).profile?.[0]).toBeCloseTo(74.896)
    const se = screenFit(tab('375:667:2:compact'))
    expect(se).toMatchObject({ aligned: true, profile: null, screenBottom: 647 })
  })
  it('stays in the viewport anywhere a number is missing', () => {
    expect(screenFit(tab('402:874:3:compact', { userAgent: SAFARI_18 })).aligned).toBe(false)
    expect(screenFit(tab('402:874:3:compact', { userAgent: CHROME_IOS })).aligned).toBe(false)
    expect(screenFit(tab('402:874:3:compact', { standalone: true })).aligned).toBe(false)
    expect(screenFit(tab('402:874:3:compact', { portrait: false })).aligned).toBe(false)
    expect(screenFit(tab('402:874:3:compact', { scale: 1.5 })).aligned).toBe(false)
    expect(screenFit(tab('402:874:3:compact', { userAgent: SAFARI_26.replace('iPhone;', 'iPad;').replace(/iPhone OS/, 'CPU OS') })).aligned).toBe(false)
    const off = screenFit(tab('402:874:3:compact', { largeViewportHeight: 800 }))
    expect(off).toMatchObject({ aligned: false, mode: 'unknown', screenBottom: null, visibleBottom: null })
  })
})

describe('simulatedMetrics', () => {
  it('reads model:mode, Compact by default, and refuses unmeasured models and junk', () => {
    expect(simulatedMetrics('402:874:3')).toMatchObject({ largeViewportHeight: 754, smallViewportHeight: 714 })
    expect(simulatedMetrics('402:874:3:bottom')).toMatchObject({ largeViewportHeight: 754, smallViewportHeight: 654 })
    expect(simulatedMetrics('402:874:3:top')).toMatchObject({ largeViewportHeight: 874, smallViewportHeight: 660 })
    expect(simulatedMetrics('400:800:3')).toBeNull()
    expect(simulatedMetrics('402:874:3:side')).toBeNull()
    expect(simulatedMetrics('nope')).toBeNull()
  })
})

describe('sameFit', () => {
  it('ignores the visual viewport foot, which moves every frame of the keyboard, but not the layout', () => {
    const a = screenFit(tab('402:874:3:bottom'))
    expect(sameFit(a, screenFit(tab('402:874:3:bottom', { visualViewportHeight: 380 })))).toBe(true)
    expect(sameFit(a, screenFit(tab('402:874:3:compact')))).toBe(false)
    expect(sameFit(a, screenFit(tab('402:874:3:bottom', { portrait: false })))).toBe(false)
    expect(sameFit(null, a)).toBe(false)
  })
})
