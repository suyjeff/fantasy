import React, { useEffect, useRef, useState } from 'react'
import type { AsgmContext } from '@/features/assistant/lib/types'
import { feedback } from '@/shared/lib/feedback'
import { Button, HeadsetIcon, TextButton, cx } from '@/shared/ds'
import { AsgmBadge, AsgmName } from '@/features/assistant/AsgmButtons'
import { loadEngine, useAsgmControl, useAsgmMaybe } from '@/features/assistant/AsgmProvider'

// Assistant GM's short read on the comparison, in place. It is asked for, not run on every change: each answer
// spends one of the day's free questions, and a comparison changes with every pick. The engine loads on demand
// (loadEngine); `?asgm=mock` answers from the mock, as everywhere else. Answers are kept for the visit by question,
// so coming back to a comparison shows its read again without asking twice.

type Take = { text: string; at: number }
const taken = new Map<string, Take>()

/** At most three sentences, as plain prose: the model is asked for two or three, and lists or bold read as noise here. */
export const terse = (raw: string, max = 3) => {
  const flat = raw
    .replace(/\*\*|__|`/g, '')
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+\.)\s+/, '').trim())
    .filter(Boolean)
    .join(' ')
  // A sentence ends at a stop, a space and a capital or a digit: never inside 11.7, after an initial (A.J.) or a Jr.
  const sentences = flat
    .split(/(?<=[.!?])(?<!(?:^|[\s.(])[A-Z]\.)(?<!\b(?:Jr|Sr|St|vs)\.)\s+(?=[A-Z0-9“"‘(])/)
    .map((s) => s.trim())
    .filter(Boolean)
  return sentences.slice(0, max).join(' ')
}

/** `kept`: an answer from earlier in the visit, shown whole (it fades in); one just streamed is already on screen. */
type State = { status: 'idle' } | { status: 'running'; step: string | null; text: string } | { status: 'done'; text: string; kept?: boolean } | { status: 'error'; message: string }

export const GmTake = ({ question, context, cacheKey, disabled }: { question: string; context: AsgmContext; cacheKey: string; disabled?: boolean }) => {
  const asgm = useAsgmMaybe()
  const control = useAsgmControl()
  const provider = asgm?.provider ?? 'house'
  const key = `${provider}|${cacheKey}`
  const [state, setState] = useState<State>(() => {
    const hit = taken.get(key)
    return hit ? { status: 'done', text: hit.text } : { status: 'idle' }
  })
  const first = useRef(true)
  const run = useRef<AbortController | null>(null)

  // A different comparison: its own kept answer, or nothing yet. One still being written for the last is stopped.
  useEffect(() => {
    run.current?.abort()
    run.current = null
    const hit = taken.get(key)
    // Not on the first draw: the page arrives with it, nothing to fade.
    setState(hit ? { status: 'done', text: hit.text, kept: !first.current } : { status: 'idle' })
    first.current = false
  }, [key])
  useEffect(() => () => run.current?.abort(), [])

  if (!asgm?.ready || !asgm.league) return null

  const ask = () => {
    const ctl = new AbortController()
    run.current?.abort()
    run.current = ctl
    let text = ''
    setState({ status: 'running', step: null, text: '' })
    loadEngine()
      .then((m) =>
        m.runTurn(
          { history: [], text: question, context, league: asgm.league!, provider },
          (e) => {
            if (ctl.signal.aborted) return
            if (e.type === 'step' && e.status === 'running') setState({ status: 'running', step: e.label, text })
            else if (e.type === 'text') {
              text = e.reset ? e.delta : text + e.delta
              setState({ status: 'running', step: null, text })
            } else if (e.type === 'error') {
              if (e.code !== 'aborted') {
                setState({ status: 'error', message: e.message })
                feedback.error({ late: true, heardOnly: true })
              }
            } else if (e.type === 'done') {
              const short = terse(text)
              taken.set(key, { text: short, at: Date.now() })
              setState({ status: 'done', text: short })
              feedback.ready({ late: true })
            }
          },
          ctl.signal,
        ),
      )
      .catch(() => !ctl.signal.aborted && setState({ status: 'error', message: 'Couldn’t load Assistant GM. Try again.' }))
  }

  const more = () => control?.open({ prompt: `Tell me more about this start/sit call.`, context, send: false })

  return (
    <section aria-label="Assistant GM" className="border border-ff-line bg-ff-panel">
      <header className="flex h-8 items-center justify-between gap-3 border-b border-ff-line px-3">
        <span className="flex min-w-0 items-center gap-2">
          <AsgmBadge size={20} />
          <AsgmName className="truncate text-12.5 font-medium text-ff-text" />
        </span>
        {state.status === 'done' && (
          <TextButton onClick={ask} className="font-mono text-10.5" tone="quiet">
            Ask again
          </TextButton>
        )}
      </header>
      <div className="px-3 py-3" aria-live="polite" aria-busy={state.status === 'running'}>
        {state.status === 'idle' && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="min-w-0 flex-1 text-12.5 leading-[1.45] text-ff-text2">A short read on this call, from the same numbers.</p>
            <Button variant="aqua-soft" size="sm" onClick={ask} disabled={disabled}>
              <HeadsetIcon size={12} />
              Ask GM
            </Button>
          </div>
        )}
        {state.status === 'running' && (
          <div className="min-h-14">
            {state.text ? (
              <p className="text-13 leading-normal text-ff-text">{terse(state.text)}</p>
            ) : (
              <p className="flex items-center gap-2 font-mono text-11 text-ff-muted">
                <span aria-hidden className="ff-breathe inline-block size-1.5 shrink-0 bg-ff-accent" />
                {state.step ?? 'Reading the comparison'}
              </p>
            )}
          </div>
        )}
        {state.status === 'done' && (
          <div className={cx(state.kept && 'ff-fade-in')}>
            <p className={cx('text-13 leading-normal text-ff-text')}>{state.text || 'No read came back. Ask again.'}</p>
            <TextButton onClick={more} className="mt-2 font-mono text-10.5">
              Follow up in Assistant GM
            </TextButton>
          </div>
        )}
        {state.status === 'error' && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-12.5 text-ff-neg">{state.message}</p>
            <TextButton onClick={ask} className="font-mono text-10.5">
              Try again
            </TextButton>
          </div>
        )}
      </div>
    </section>
  )
}
