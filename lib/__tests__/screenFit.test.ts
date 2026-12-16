import { describe, expect, it } from 'vitest'
import { cornerProfile, derivedLayout, documentTopInset, isSafari, safariVersion, sameFit, screenFit, simulatedMetrics, toolbarMode, type ScreenMetrics } from '../../components/ds/deviceFit'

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

// Every measured model, with its measured Compact origin (iphone-geometry's safari-screen-offsets.csv).
const MEASURED: Record<string, number> = {
  '375:667:2': 20,
  '375:812:3': 50,
  '390:844:3': 47,
  '393:852:3': 59,
  '402:874:3': 62,
  '414:896:2': 48,
  '414:896:3': 44,
  '420:912:3': 68,
  '428:926:3': 47,
  '430:932:3': 59,
  '440:956:3': 62,
}
/** The same tab as `tab`, on a screen the tables have never seen: one pixel narrower, so no key matches. */
const unseen = (spec: string, patch: Partial<ScreenMetrics> = {}) => {
  const m = tab(spec, patch)
  return { ...m, width: m.width - 1, viewportWidth: m.viewportWidth - 1 }
}

describe('derived detection, for a model the tables miss', () => {
  it('derives every measured model\'s origin and layout from its viewport bounds alone', () => {
    for (const [key, origin] of Object.entries(MEASURED)) {
      for (const mode of ['compact', 'bottom', 'top'] as const) {
        const m = unseen(`${key}:${mode}`)
        expect(derivedLayout(m), `${key} ${mode}`).toEqual({ mode, origin })
        // The table's answer for the real key, and the derived one for the unseen key, agree on everything but the corner.
        const measured = screenFit(tab(`${key}:${mode}`))
        const derived = screenFit(m)
        expect(measured.source).toBe('table')
        expect(derived.source).toBe('derived')
        expect(derived, `${key} ${mode}`).toMatchObject({ aligned: true, mode, topInset: measured.topInset, screenBottom: measured.screenBottom, visibleBottom: measured.visibleBottom })
      }
    }
  })
  it('matches the Air as measured on the device (Safari 27, Compact)', () => {
    const air: ScreenMetrics = { ...tab('420:912:3:compact'), userAgent: SAFARI_26.replace('Version/26.1', 'Version/27.2'), smallViewportHeight: 746, largeViewportHeight: 786, visualViewportHeight: 746 }
    expect(screenFit(air)).toMatchObject({ aligned: true, mode: 'compact', source: 'table', topInset: 68, screenBottom: 844, visibleBottom: 746 })
    // 912 - 786 - 58: the derived origin is the measured one.
    expect(derivedLayout({ ...air, width: 421, viewportWidth: 421 })).toEqual({ mode: 'compact', origin: 68 })
  })
  it('keeps the measured value where there is one, even where the bounds say otherwise', () => {
    // A measured model whose bounds match none of its layouts is not re-derived: it stays in the viewport.
    expect(derivedLayout(tab('402:874:3:compact'))).toBeNull()
    expect(screenFit(tab('402:874:3:compact', { largeViewportHeight: 800 })).aligned).toBe(false)
  })
  it('runs a future size to its foot, with the nearest model\'s corners', () => {
    // A 410x890 phone in Compact with a 64px origin: large 890-64-58 = 768, small 728.
    const m = tab('402:874:3:compact', { width: 410, height: 890, viewportWidth: 410, largeViewportHeight: 768, smallViewportHeight: 728, visualViewportHeight: 728 })
    const fit = screenFit(m)
    expect(fit).toMatchObject({ aligned: true, mode: 'compact', source: 'derived', topInset: 64, screenBottom: 826, visibleBottom: 728 })
    // The largest corner among the models nearest by width (414, then 402 and 420 within 8px of it): the Air's, so the
    // display never clips the sheet's foot.
    expect(fit.profile).toBe(cornerProfile('420:912:3').profile)
    expect(cornerProfile('400:868:3').profile).toBe(cornerProfile('402:874:3').profile)
    expect(cornerProfile('450:980:3').profile).toBe(cornerProfile('440:956:3').profile)
    // Bottom, with either toolbar height; Top, from the small viewport.
    expect(screenFit({ ...m, smallViewportHeight: 668, visualViewportHeight: 668 })).toMatchObject({ aligned: true, mode: 'bottom', topInset: 64 })
    expect(screenFit({ ...m, smallViewportHeight: 674, visualViewportHeight: 674 })).toMatchObject({ aligned: true, mode: 'bottom', topInset: 64 })
    expect(screenFit({ ...m, largeViewportHeight: 890, smallViewportHeight: 890 - 64 - 152, visualViewportHeight: 890 - 64 - 152 })).toMatchObject({ aligned: true, mode: 'top', topInset: 124, screenBottom: 766 })
    // The override reaches it too, with the origin given.
    expect(screenFit(simulatedMetrics('410:890:3:compact:64')!)).toMatchObject({ aligned: true, source: 'derived', topInset: 64 })
  })
  it('gives a home-button shape square corners', () => {
    expect(cornerProfile('360:640:2')).toEqual({ profile: null, known: false })
    const m = tab('375:667:2:compact', { width: 360, height: 640, viewportWidth: 360, largeViewportHeight: 640 - 20 - 58, smallViewportHeight: 640 - 20 - 98, visualViewportHeight: 640 - 20 - 98 })
    expect(screenFit(m)).toMatchObject({ aligned: true, source: 'derived', profile: null, topInset: 20 })
  })
  it('stays in the viewport wherever the derivation is unsafe', () => {
    const m = unseen('402:874:3:compact')
    expect(screenFit({ ...m, smallViewportHeight: m.largeViewportHeight - 60 }).aligned).toBe(false) // no layout's gap
    expect(screenFit({ ...m, largeViewportHeight: 874 - 120 - 58, smallViewportHeight: 874 - 120 - 98 }).aligned).toBe(false) // origin past 80
    expect(screenFit({ ...m, largeViewportHeight: 874 - 5 - 58, smallViewportHeight: 874 - 5 - 98 }).aligned).toBe(false) // origin under 16
    expect(screenFit({ ...m, scale: 1.1 }).aligned).toBe(false)
    expect(screenFit({ ...m, standalone: true }).aligned).toBe(false)
    expect(screenFit({ ...m, portrait: false }).aligned).toBe(false)
    expect(screenFit({ ...m, viewportWidth: 980 }).aligned).toBe(false)
    expect(screenFit({ ...m, userAgent: SAFARI_18 }).aligned).toBe(false)
    expect(screenFit({ ...m, userAgent: CHROME_IOS }).aligned).toBe(false)
    const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36'
    expect(screenFit({ ...m, userAgent: android })).toMatchObject({ aligned: false, mode: 'unknown', source: null })
  })
})
