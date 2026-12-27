// What the screens are told, as the phone draws it: every string in ios/Fixtures keeps to the house words. A recording's
// names and ESPN's news are data, not our words, and are left out.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../../ios/Fixtures', import.meta.url))
const files = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json')).sort()

type Found = { at: string; key: string; path: string; text: string }
const NAMES = new Set(['name', 'short', 'owner', 'league', 'user', 'from'])
const NOT_WORDS = new Set(['headline', 'url', 'link', 'avatar', 'id', 'kind', 'sort'])
const names = new Set<string>()
const found: Found[] = []
const walk = (v: unknown, at: string, key: string, path: string) => {
  if (typeof v === 'string') {
    if (NAMES.has(key)) names.add(v)
    else if (!NOT_WORDS.has(key)) found.push({ at, key, path, text: v })
  } else if (Array.isArray(v)) v.forEach((x) => walk(x, at, key, `${path}[]`))
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    // A news item is ESPN's from top to bottom, and its headline is quoted in a sentence of ours.
    if (typeof o.headline === 'string') names.add(o.headline)
    else for (const [k, x] of Object.entries(o)) walk(x, at, k, `${path}.${k}`)
  }
}
for (const file of files) for (const c of [JSON.parse(readFileSync(join(ROOT, file), 'utf8'))].flat()) walk(c.out, file, 'out', 'out')

const longest = [...names].filter((n) => n.length > 2).sort((a, b) => b.length - a.length)
const ourWords = (text: string) => longest.reduce((t, n) => (t.includes(n) ? t.replaceAll(n, 'X') : t), text)
const words = found.map((f) => ({ ...f, text: ourWords(f.text) }))

const BANNED: [string, RegExp][] = [
  ['a dot between facts', /·/],
  ['“wk” in place of “week”', /\bwks? ?\d/i],
  ['a stray unit', /(?<!pts)\/wk|\bper wk\b|^proj$/],
  ['an arrow for a word', /[→⇄]/],
  ['a straight apostrophe', /[A-Za-z]'[a-z]/],
  ['an exclamation mark or em dash', /[A-Za-z][^"]*!|[A-Za-z ]—/],
  ['a word the glossary replaced', /\bchances? (of|to)\b|\bpick(ed|ing)? up\b|\bpickups?\b|\bheading for\b|\bgrab\b|\bwould they\b|\bhorizon\b|\byour reads?\b|\blikeliest\b/i],
  ['“(s)” for a plural', /\(s\)/],
]
const report = (bad: Found[]) => [...new Set(bad.map((f) => `${f.at} ${f.path}: ${f.text}`))].slice(0, 20)

describe('the words the app is sent', () => {
  it('reads the fixtures', () => expect(words.length).toBeGreaterThan(1000))
  it.each(BANNED)('has no %s', (_, pattern) => expect(report(words.filter((f) => pattern.test(f.text)))).toEqual([]))
  it('starts a reason and a tag with a capital', () => {
    expect(report(words.filter((f) => /(\.reasons\[\]\.text|\.note\.label)$/.test(f.path) && /^\p{Ll}/u.test(f.text)))).toEqual([])
  })
})
