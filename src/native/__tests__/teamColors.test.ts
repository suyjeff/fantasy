// The app has its own copy of the teams' colours (Design can't ask the engine for them): it says what src/data/nfl.ts says.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { teamColor } from '@/data/nfl'

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
const swift = [...read('ios/Packages/Design/Sources/DesignCore/TeamColor.swift').matchAll(/"([A-Z]{2,3})": \("[^"]+", 0x([0-9A-F]{6})\)/g)]
// nfl.ts keeps its table to itself: its keys are read as they are written.
const ours = [...read('src/data/nfl.ts').matchAll(/^ {2}([A-Z]{2,3}): '#[0-9A-F]{6}',$/gm)].map((m) => m[1])

describe('the app’s team colours', () => {
  it('lists the same 32 teams', () => {
    expect(ours).toHaveLength(32)
    expect(swift.map((m) => m[1]).sort()).toEqual([...ours].sort())
  })
  it('gives each team the colour the web does', () => {
    expect(Object.fromEntries(swift.map(([, team, hex]) => [team, `#${hex}`]))).toEqual(Object.fromEntries(ours.map((team) => [team, teamColor(team)])))
  })
})
