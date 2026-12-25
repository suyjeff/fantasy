// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { SideStack, useSlot, type StackCard } from '../SideCards'

afterEach(cleanup)
beforeAll(() => {
  // jsdom has no media queries: motion is allowed.
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})

/** A card whose X puts it away, as the real ones do (told to the stack through its slot). */
const Face = ({ name }: { name: string }) => {
  const slot = useSlot()
  return (
    <>
      <button type="button">{name}</button>
      <button type="button" aria-label={`Hide ${name}`} onClick={() => slot?.leave()} />
    </>
  )
}
const card = (key: string): StackCard => ({ key, label: key, node: <Face name={key} /> })
const deck = (...keys: string[]) => keys.map(card)
const depth = (c: HTMLElement, key: string) => c.querySelector<HTMLElement>(`[data-card="${key}"]`)?.dataset.d

describe('SideStack', () => {
  it('brings the card to show first to the front when it changes (the playoffs begin)', () => {
    const { container, rerender } = render(<SideStack cards={deck('power', 'po')} first="power" />)
    expect(depth(container, 'power')).toBe('0')
    rerender(<SideStack cards={deck('power', 'po')} first="po" />)
    expect(depth(container, 'po')).toBe('0')
    expect(depth(container, 'power')).toBe('1')
  })

  it('brings the card to show first to the front when it shows up after the stack', () => {
    const { container, rerender } = render(<SideStack cards={deck('power')} first="po" />)
    expect(depth(container, 'power')).toBe('0')
    rerender(<SideStack cards={deck('power', 'po')} first="po" />)
    expect(depth(container, 'po')).toBe('0')
  })

  it('leaves the order alone once a card has been picked here', () => {
    const { container, getByLabelText, rerender } = render(<SideStack cards={deck('power', 'po')} first="power" />)
    // Arrowing to the next card is a pick.
    fireEvent.keyDown(container.querySelector('.ff-cards')!, { key: 'ArrowRight' })
    expect(depth(container, 'po')).toBe('0')
    fireEvent.click(getByLabelText('Show the power card'))
    expect(depth(container, 'power')).toBe('0')
    rerender(<SideStack cards={deck('power', 'po')} first="po" />)
    expect(depth(container, 'power')).toBe('0')
  })

  it('takes a card that was put away and comes back later as a live card again', () => {
    const { container, getByLabelText, rerender } = render(<SideStack cards={deck('power', 'po')} first="power" />)
    fireEvent.click(getByLabelText('Hide power'))
    const leaving = container.querySelector<HTMLElement>('[data-card="power"]')!
    expect(leaving.dataset.leaving).toBe('true')
    // Its owner drops it, then next week's power rank brings it back.
    act(() => rerender(<SideStack cards={deck('po')} first="power" />))
    act(() => rerender(<SideStack cards={deck('po', 'power')} first="power" />))
    const back = container.querySelector<HTMLElement>('[data-card="power"]')!
    expect(back.dataset.leaving).toBeUndefined()
    expect(back.querySelector('[data-face]')!.hasAttribute('inert')).toBe(false)
    expect(depth(container, 'power')).toBe('0')
  })
})
