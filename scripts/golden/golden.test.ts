// The golden check: README.md beside this file.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { setKernel } from '@/engine/kernelHost'
import { testKernel } from '@/__tests__/testKernel'
import { canon, hash } from './canon'
import { LEAGUES } from './leagues'
import { sections } from './sections'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = process.env.GOLDEN_OUT ?? join(HERE, 'out')
const BASE = process.env.GOLDEN_BASE ?? join(HERE, 'base')
const only = process.env.GOLDEN_ONLY?.split(',')
const names = Object.keys(LEAGUES).filter((n) => !only || only.includes(n))

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  if (process.env.GOLDEN_KERNEL) setKernel(testKernel())
  for (const d of [OUT, BASE]) mkdirSync(d, { recursive: true })
})
afterAll(() => vi.useRealTimers())

describe.each(names)('%s', (name) => {
  it('computes what it did before', async () => {
    const t0 = performance.now()
    const data = await LEAGUES[name].load()
    const t1 = performance.now()
    const got = Object.fromEntries(Object.entries(sections(data, Date.now())).map(([k, v]) => [k, canon(v)]))
    const hashes = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, hash(v)]))
    writeFileSync(join(OUT, `${name}.json.gz`), gzipSync(`{${Object.entries(got).map(([k, v]) => `${JSON.stringify(k)}:${v}`).join(',')}}`, { level: 1 }))
    writeFileSync(join(OUT, `${name}.hashes.json`), JSON.stringify(hashes, null, 1))
    console.log(`${name}: load ${Math.round(t1 - t0)} ms, compute ${Math.round(performance.now() - t1)} ms`)
    const base = join(BASE, `${name}.hashes.json`)
    if (process.env.GOLDEN_RECORD) {
      writeFileSync(base, JSON.stringify(hashes, null, 1))
      writeFileSync(join(BASE, `${name}.json.gz`), readFileSync(join(OUT, `${name}.json.gz`)))
      return
    }
    if (process.env.GOLDEN_NOCHECK) return
    expect(existsSync(base), `no baseline for ${name}: run once with GOLDEN_RECORD=1`).toBe(true)
    expect(hashes).toEqual(JSON.parse(readFileSync(base, 'utf8')))
  })
})
