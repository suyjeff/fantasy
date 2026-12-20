import { describe, expect, it } from 'vitest'
import { STICK_MIN, columnEnters, stickCut, stickMax } from '../stickyScroll'

describe('stickMax', () => {
  it('is what the column has beyond the minimum', () => {
    expect(stickMax(200)).toBe(200 - STICK_MIN)
    expect(stickMax(150, 100)).toBe(50)
  })
  it('is nothing for a column already at or under it', () => {
    expect(stickMax(STICK_MIN)).toBe(0)
    expect(stickMax(40)).toBe(0)
  })
})

describe('stickCut', () => {
  it('follows the scroll one for one up to the max', () => {
    expect(stickCut(0, 80)).toBe(0)
    expect(stickCut(30.4, 80)).toBe(30)
    expect(stickCut(80, 80)).toBe(80)
    expect(stickCut(400, 80)).toBe(80)
  })
  it('ignores overscroll before the start', () => {
    expect(stickCut(-12, 80)).toBe(0)
  })
  it('never cuts a column with nothing to give', () => {
    expect(stickCut(120, 0)).toBe(0)
  })
})

describe('columnEnters', () => {
  it('reports nothing for the columns in view when the table first draws', () => {
    const track = columnEnters()
    expect(track([{ key: 'bye', visible: true }, { key: 'semis', visible: true }, { key: 'final', visible: false }])).toEqual([])
  })
  it('reports a column once as it comes into view, again only after it has left', () => {
    const track = columnEnters()
    track([{ key: 'bye', visible: true }, { key: 'final', visible: false }])
    expect(track([{ key: 'final', visible: true }])).toEqual(['final'])
    expect(track([{ key: 'final', visible: true }])).toEqual([])
    expect(track([{ key: 'final', visible: false }])).toEqual([])
    expect(track([{ key: 'final', visible: true }, { key: 'bye', visible: false }])).toEqual(['final'])
  })
  it('reports a column first seen after the first batch when it is in view', () => {
    const track = columnEnters()
    track([])
    expect(track([{ key: 'title', visible: true }])).toEqual(['title'])
  })
})
