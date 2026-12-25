// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { loadPrefs, PREFS_KEY } from '../prefs'

afterEach(() => localStorage.clear())

describe('saved settings', () => {
  it('drop the model settings a user once could change, and keep the rest', () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ username: 'kiran', onboarded: true, model: { benchFactor: 0.8, halfLife: 1 }, weights: { points: 1 } }))
    const p = loadPrefs()
    expect(p).toMatchObject({ username: 'kiran', onboarded: true })
    expect(p).not.toHaveProperty('model')
    expect(p).not.toHaveProperty('weights')
  })
})
