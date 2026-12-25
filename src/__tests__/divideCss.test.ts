// styles/divide.css writes Tailwind 3's dividers out one class at a time. A divide- class the app uses that has no line
// there falls back to Tailwind 4's (the line a pixel off, a child's own border colour winning), so every one in use must
// be covered: cancelled under :where(), and drawn on the top or start edge, inside its breakpoint's @media.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')
const CSS = readFileSync(join(ROOT, 'styles', 'divide.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === '__tests__' ? [] : sources(p)
    return /\.(tsx?|jsx?)$/.test(name) ? [p] : []
  })

/** Every divide- class in the app's markup, variants included (sm:divide-x, divide-ff-line/60). */
const used = () => {
  const out = new Set<string>()
  for (const f of sources(join(ROOT, 'src'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/(?<![\w:/-])((?:[a-z0-9-]+:)*divide-[a-z0-9/.-]+)/g)) out.add(m[1])
  }
  return [...out].sort()
}

const BREAKPOINT: Record<string, string> = {
  sm: '(width >= 640px)',
  md: '(width >= 768px)',
  lg: '(width >= 1024px)',
  'max-sm': '(width < 640px)',
  'max-md': '(width < 768px)',
  'max-lg': '(width < 1024px)',
}
const escape = (c: string) => c.replace(/[:/.]/g, (ch) => `\\${ch}`)

/** The @media query around the character at `at`, or null at the top level. */
const mediaAt = (at: number): string | null => {
  let depth = 0
  for (let i = at; i >= 0; i--) {
    if (CSS[i] === '}') depth++
    else if (CSS[i] === '{') {
      if (depth === 0) {
        const head = CSS.slice(CSS.lastIndexOf('}', i) + 1, i).trim()
        if (head.startsWith('@media')) return head.slice('@media'.length).trim()
      } else depth--
    }
  }
  return null
}

describe('styles/divide.css', () => {
  it('finds the divide- classes the app uses', () => {
    expect(used()).toContain('divide-y')
  })

  it('has no rule for a class the app does not use', () => {
    const inUse = used()
    const ruled = [...CSS.matchAll(/\.((?:[\w-]+\\:)*divide-(?:[\w-]|\\\/)+)/g)].map((m) => m[1].replace(/\\/g, ''))
    expect(ruled).toContain('divide-ff-line/60')
    expect(ruled.filter((c) => !inUse.includes(c))).toEqual([])
  })

  it.each(used())('covers %s', (cls) => {
    const variant = cls.includes(':') ? cls.slice(0, cls.lastIndexOf(':')) : null
    const sel = `.${escape(cls)}`
    // Tailwind 4's rule cancelled, at its own zero specificity.
    const cancel = [...CSS.matchAll(/:where\(([^)]*)\)\s*>\s*\*/g)].some((m) => m[1].split(',').some((s) => s.trim() === sel))
    expect(cancel, `${cls}: add ${sel} to a :where(...) > * rule in styles/divide.css`).toBe(true)
    // Tailwind 3's rule, under the class's breakpoint.
    const rule = `${sel} > :not([hidden]) ~ :not([hidden])`
    const at = CSS.indexOf(rule)
    expect(at, `${cls}: add "${rule} { ... }" to styles/divide.css`).toBeGreaterThanOrEqual(0)
    if (variant) expect(variant in BREAKPOINT, `${cls}: teach this test and styles/divide.css the ${variant}: variant`).toBe(true)
    expect(mediaAt(at), `${cls}: its rule belongs in @media ${variant ? BREAKPOINT[variant] : '(none)'}`).toBe(variant ? BREAKPOINT[variant] : null)
  })
})
