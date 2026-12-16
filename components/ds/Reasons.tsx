import type { ReactNode } from 'react'
import { cx } from './cx'

export type Reason = {
  text: ReactNode
  tone?: 'pos' | 'neg' | 'warn' | 'neutral' | 'accent'
  /** A short claim shown on its own line above the text, which then reads as the explanation. */
  label?: ReactNode
}

// A tint of the tone with the glyph in its ink and a hairline in the tone, so the square marks a line without outweighing
// the words beside it. The glyph carries the meaning as well as the colour (1.4.1). The tone inks clear 4.5:1 on the
// panel, and the glyph needs only 3:1 on its tint. The news cards on My team use the same squares.
export const REASON_MARK: Record<NonNullable<Reason['tone']>, { glyph: string; sr: string; cls: string }> = {
  pos: { glyph: '+', sr: 'Helps: ', cls: 'bg-ff-pos/12 text-ff-pos ring-1 ring-inset ring-ff-pos/30' },
  neg: { glyph: '−', sr: 'Hurts: ', cls: 'bg-ff-neg/12 text-ff-neg ring-1 ring-inset ring-ff-neg/30' },
  warn: { glyph: '!', sr: 'Caution: ', cls: 'bg-ff-warn/15 text-ff-warn ring-1 ring-inset ring-ff-warn/35' },
  accent: { glyph: '›', sr: '', cls: 'bg-ff-accent/12 text-ff-accent ring-1 ring-inset ring-ff-accent/30' },
  neutral: { glyph: 'i', sr: '', cls: 'bg-ff-sunken text-ff-muted ring-1 ring-inset ring-ff-line' },
}

/**
 * The case for something, one line per reason, each led by a square in its tone: green helps,
 * red hurts, amber is a caution. Sits in a table's expanded row or anywhere a justification goes.
 * It has no fill of its own: it takes its surface from where it sits, and hairlines between the lines
 * start at the mark, so they never reach past the text they divide. Inside a table, `--ff-reason-pl`
 * (set by the open band) lines the mark up under the name's portrait and the words under his name.
 */
export const Reasons = ({ items, title, columns = 2 }: { items: Reason[]; title?: ReactNode; columns?: 1 | 2 }) => {
  // Two columns only when there are enough lines to need them; a short list reads down one edge.
  const two = columns === 2 && items.length > 3
  return (
    <div className="min-w-0">
      {title && <div className="ff-label pb-1 ps-[var(--ff-reason-pl,0.75rem)] pe-3 pt-2.5">{title}</div>}
      <ul className={cx('grid min-w-0 ps-[var(--ff-reason-pl,0.75rem)] pe-3 text-12.5 leading-[1.45]', two && 'md:grid-cols-2 md:gap-x-6')}>
        {items.map((r, i) => {
          const m = REASON_MARK[r.tone ?? 'neutral']
          return (
            <li key={i} className={cx('flex min-w-0 items-start gap-3 py-2', i > (two ? 1 : 0) && 'border-t border-ff-line/60')}>
              {/* A square per tone with a glyph, so the shape carries it too, not colour alone. */}
              <span className={cx('flex size-[18px] shrink-0 items-center justify-center font-mono text-12 font-semibold leading-none', m.cls)}>
                <span aria-hidden>{m.glyph}</span>
                {m.sr && <span className="sr-only">{m.sr}</span>}
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {r.label != null ? (
                  <>
                    <span className="block font-medium leading-18 text-ff-text">{r.label}</span>
                    <span className="mt-0.5 block text-12 text-ff-text2">{r.text}</span>
                  </>
                ) : (
                  <span className="text-ff-text2">{r.text}</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
