import { describe, expect, it } from 'vitest'
import { DARK, LIGHT } from '../shareCards'
import { themeById, themeVars } from '@/shared/lib/themes'

describe('the share cards’ light and dark colours', () => {
  it('are the default theme’s', () => {
    for (const [card, mode] of [[LIGHT, 'light'], [DARK, 'dark']] as const) {
      const v = themeVars(themeById(null), mode)
      const rgb = (t: string) => t.split(/[\s,]+/).join(' ')
      expect({ pos: rgb(card.pos), neg: rgb(card.neg), text: rgb(card.text), panel: rgb(card.panel), muted: rgb(card.muted) }).toEqual({ pos: v['--ff-pos'], neg: v['--ff-neg'], text: v['--ff-text'], panel: v['--ff-panel'], muted: v['--ff-muted'] })
    }
  })
})
