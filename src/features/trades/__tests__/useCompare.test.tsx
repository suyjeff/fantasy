// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { appStore } from '@/shared/store/appStore'
import type { FantasyCtx } from '@/shared/store/fantasy'
import { dealFromIdea } from '@/engine/deal'
import { CompareProvider, useCompare } from '../useCompare'

const league = (id: string) => appStore.set({ fantasy: { data: { league: { league_id: id } } } as unknown as FantasyCtx })
const open = () => renderHook(() => useCompare()!, { wrapper: CompareProvider })
const deal = (n: number) => dealFromIdea(1, 2, [`a${n}`], [`b${n}`])
const gives = (r: ReturnType<typeof open>) => r.result.current.items.map((i) => i.deal.moves[0].player)

describe('the saved comparison', () => {
  beforeEach(() => {
    localStorage.clear()
    league('A')
  })

  it('is there on the first render, keeps to its league, and takes another tab’s changes', () => {
    const first = open()
    act(() => void first.result.current.add(deal(1)))
    act(() => void first.result.current.add(deal(2)))
    first.unmount()
    const r = open()
    expect(gives(r)).toEqual(['a1', 'a2'])
    act(() => league('B'))
    expect(gives(r)).toEqual([])
    act(() => void r.result.current.add(deal(3)))
    act(() => league('A'))
    expect(gives(r)).toEqual(['a1', 'a2'])
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'ff:compare:A', newValue: null })))
    expect(gives(r)).toEqual([])
    act(() => league('B'))
    expect(gives(r)).toEqual(['a3'])
  })
})
