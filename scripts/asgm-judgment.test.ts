// The Assistant GM's judgment battery, offline: for each judgment question in scripts/asgm-questions.ts (the ones with
// `judge`), the first payload holds the app's Call and the reasons tagged + / − behind it; each canned wrong answer is
// caught by the answer check (src/features/assistant/lib/validate.ts) with the issues named; the right one passes untouched; and a
// whole turn against a mocked model repairs the wrong answer before the manager sees it.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { runTurn } from '../src/features/assistant/lib'
import { firstPayload } from '../src/features/assistant/lib/loop'
import { resetHouseVersion } from '../src/features/assistant/lib/providers'
import type { AsgmEvent } from '../src/features/assistant/lib/types'
import { checkAnswer } from '../src/features/assistant/lib/validate'
import { fixtureLeague } from '../src/__tests__/assistantFixture'
import { QUESTIONS } from './asgm-questions'

const lg = fixtureLeague()
const JUDGED = QUESTIONS.filter((q) => q.judge)

const reply = (content: string) => new Response(JSON.stringify({ message: { content, tool_calls: [] }, provider: 'workers-ai', model: 'mock', remaining: 10 }), { status: 200, headers: { 'content-type': 'application/json' } })
const shown = (events: AsgmEvent[]) => events.reduce((acc, e) => (e.type === 'text' ? (e.reset ? '' : acc) + e.delta : acc), '')

beforeAll(() => {
  process.env.VITE_FF_GRADES_URL = 'https://worker.test'
})
afterAll(() => {
  delete process.env.VITE_FF_GRADES_URL
  resetHouseVersion()
  vi.unstubAllGlobals()
})

describe('judgment battery', () => {
  it('covers each kind of call', () => {
    expect(JUDGED.map((q) => q.id)).toEqual(['j-soft-trailer', 'j-tough-leader', 'j-questionable', 'j-bye', 'j-matchup-soft', 'j-matchup-tough', 'j-playoff-schedule', 'j-trade'])
  })

  for (const q of JUDGED) {
    describe(q.id, () => {
      it('pre-runs a payload with an unambiguous Call and direction-tagged reasons', async () => {
        const p = await firstPayload({ history: [], text: q.q, context: q.context, league: lg, provider: 'house' })
        expect(p.quick, 'a judgment is never a lookup').toBeNull()
        expect(p.judgment).toBe(true)
        for (const t of q.pre ?? []) expect(p.plan.map((x) => x.tool)).toContain(t)
        const user = p.messages[p.messages.length - 1].content
        expect(user).toMatch(q.judge!.call)
        for (const re of q.judge!.reasons) expect(user, `${q.id} reasons ${re}`).toMatch(re)
        // No bare defense rank anywhere the model reads.
        expect(user).not.toMatch(/#\d+\/32|pts allowed to \w+, (soft|tough|neutral)\)/)
        expect(p.facts.calls.length).toBeGreaterThan(0)
      }, 60_000)

      it('catches each wrong answer, names the issue, and lets the right one through', async () => {
        const p = await firstPayload({ history: [], text: q.q, context: q.context, league: lg, provider: 'house' })
        const sent = p.messages.map((m) => m.content).join('\n')
        for (const w of q.judge!.wrong) {
          const issues = checkAnswer(lg, w.answer, p.facts, sent)
          expect(issues.map((i) => i.kind), `${q.id}: ${w.answer}`).toEqual(w.catches)
          for (const i of issues) expect(i.fix).toMatch(/^Correction: /)
        }
        expect(checkAnswer(lg, q.judge!.right, p.facts, sent), `${q.id} right answer`).toEqual([])
      }, 60_000)

      it('repairs the first wrong answer in a whole turn against a mocked model', async () => {
        let n = 0
        const bodies: { step: number; messages: { content: string }[] }[] = []
        vi.stubGlobal(
          'fetch',
          vi.fn(async (_url: string, init: RequestInit = {}) => {
            bodies.push(JSON.parse(String(init.body)))
            return reply(n++ === 0 ? q.judge!.wrong[0].answer : q.judge!.right)
          }),
        )
        const events: AsgmEvent[] = []
        await runTurn({ history: [], text: q.q, context: q.context, league: lg, provider: 'house' }, (e) => events.push(e), new AbortController().signal)
        expect(bodies).toHaveLength(2)
        expect(bodies[1].step).toBe(1)
        expect(bodies[1].messages[bodies[1].messages.length - 1].content).toMatch(/^Your answer contradicts the app's data:/)
        expect(events.some((e) => e.type === 'text' && e.reset)).toBe(true)
        expect(shown(events)).toBe(q.judge!.right)
        expect(events[events.length - 1]).toMatchObject({ type: 'done' })
      }, 60_000)
    })
  }
})
