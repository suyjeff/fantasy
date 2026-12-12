import { describe, expect, it } from 'vitest'
import { possessive } from '../names'

describe('possessive', () => {
  it('adds an apostrophe alone after a final s', () => {
    expect(possessive('Kisma Nuts')).toBe("Kisma Nuts'")
    expect(possessive('The Kenneth Walkers')).toBe("The Kenneth Walkers'")
  })
  it('trims the name first', () => {
    expect(possessive('Bars ')).toBe("Bars'")
    expect(possessive('  James')).toBe("James'")
  })
  it('leaves a name that is already a possessive as it is', () => {
    expect(possessive("Bob's")).toBe("Bob's")
    expect(possessive('Bob’s')).toBe('Bob’s')
    expect(possessive("Bob's Team")).toBe("Bob's Team's")
  })
  it('handles the plain cases', () => {
    expect(possessive('Kisma Nuts')).toBe("Kisma Nuts'")
    expect(possessive('James')).toBe("James'")
  })
  it("adds 's otherwise, whatever the case", () => {
    expect(possessive('Gibby & Bibby')).toBe("Gibby & Bibby's")
    expect(possessive('FUCK THE BEARS FUCK')).toBe("FUCK THE BEARS FUCK's")
    expect(possessive('lildeesh')).toBe("lildeesh's")
  })
})
