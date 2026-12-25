// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from '../useTheme'

const css = () => document.getElementById('ff-theme')!.textContent!

describe('useTheme', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })))
  afterEach(() => vi.unstubAllGlobals())

  it('turns the built light-dark() switches with the chosen scheme, not the system', () => {
    const { rerender } = renderHook(({ scheme }) => useTheme('zinc', scheme), { initialProps: { scheme: 'dark' as 'dark' | 'light' } })
    expect(css()).toContain('color-scheme:dark;--lightningcss-light: ;--lightningcss-dark:initial;')
    rerender({ scheme: 'light' })
    expect(css()).toContain('color-scheme:light;--lightningcss-light:initial;--lightningcss-dark: ;')
  })
})
