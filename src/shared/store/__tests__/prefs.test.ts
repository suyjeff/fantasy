// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_MODEL } from '@/engine/war'
import { loadPrefs, PREFS_KEY } from '../prefs'

afterEach(() => localStorage.clear())

describe('saved settings', () => {
  it('load with a model setting the app no longer has, and keep the rest', () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ username: 'kiran', onboarded: true, model: { benchFactor: 0.8, riskAversion: 0.5 } }))
    expect(loadPrefs()).toMatchObject({ username: 'kiran', onboarded: true, model: { benchFactor: 0.8, halfLife: DEFAULT_MODEL.halfLife } })
  })
})
