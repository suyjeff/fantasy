import { describe, expect, it } from 'vitest'
import { terse } from '../GmTake'

describe('the GM’s read, kept short', () => {
  it('keeps three sentences, never splitting a decimal or a name', () => {
    expect(terse('Start Smith. He projects 11.7 to 9.7 for A.J. Brown. Pitts Sr. is out. Risk: none.')).toBe('Start Smith. He projects 11.7 to 9.7 for A.J. Brown. Pitts Sr. is out.')
  })
  it('flattens lists and bold into prose', () => {
    expect(terse('**Start Smith.**\n- He projects more.\n- Softer matchup.')).toBe('Start Smith. He projects more. Softer matchup.')
  })
})
