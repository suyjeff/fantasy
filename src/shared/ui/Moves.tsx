import { useMemo, useRef } from 'react'
import { slotName } from '@/engine/lineup'
import { findMoves, type Move } from '@/engine/moves'
import { useFantasy } from '@/shared/store/fantasy'
import { providerName } from '@/data/loadLeague'
import { useNews } from '@/shared/hooks/useNews'
import { ChevronIcon, Empty, Panel, PlayerAvatar, ago, cx, fmt, fmtSigned, pct, useHitSpread } from '@/shared/ds'

/** A player inside a sentence: his face and name, opening his sheet. */
const Who = ({ id }: { id: string | null | undefined }) => {
  const { data, openPlayer } = useFantasy('data', 'openPlayer')
  if (!id) return <span className="text-ff-muted">nobody</span>
  const p = data.players[id]
  return (
    <button type="button" onClick={() => openPlayer(id)} className="ff-hit-spread inline-flex max-w-full items-baseline gap-1 align-baseline font-medium text-ff-text hover:underline">
      {p && <PlayerAvatar player={p} id={id} size={16} className="translate-y-0.5 self-start" />}
      <span className="truncate">{p?.name ?? id}</span>
    </button>
  )
}

/** Where the league lives, where its news is read: Sleeper or ESPN. */
const Platform = () => <>{providerName(useFantasy('data').data.provider)}</>

const Pts = ({ v }: { v: number | undefined }) => (v != null ? <span className="num text-ff-muted"> {fmt(v)}</span> : null)

/**
 * News on a starter, in one short sentence. ESPN's headline when it has a recent one; otherwise only that the league's
 * platform flagged him, which is all that is known here, so it says where the news is rather than asking anyone to go
 * and check.
 */
const NewsSentence = ({ m }: { m: Move }) => {
  const { data } = useFantasy('data')
  const ids = useMemo(() => (m.outId ? [m.outId] : []), [m.outId])
  const latest = useNews(ids, data.players)[m.outId ?? '']?.[0]
  // The same day the news panel counts as fresh; an older story is not what Sleeper just flagged.
  const story = latest && latest.at > Date.now() - 24 * 3600_000 ? latest : null
  if (story)
    return (
      <>
        <Who id={m.outId} />: {story.headline} <span className="text-ff-muted">({ago(story.at)} ago, ESPN)</span>
      </>
    )
  return (
    <>
      <Who id={m.outId} /> has new news on <Platform />
      <span className="text-ff-muted"> ({m.at ? `${ago(m.at)} ago` : 'today'})</span>.
    </>
  )
}

/** One sentence per move: what to do, then the fact that makes it worth doing. */
const Sentence = ({ m }: { m: Move }) => {
  switch (m.kind) {
    case 'start':
      return (
        <>
          Start <Who id={m.inId} />
          <Pts v={m.inPts} />{' '}
          {m.outId ? (
            <>
              over <Who id={m.outId} />
              <Pts v={m.outPts} />
            </>
          ) : (
            <>in the empty spot</>
          )}
          {m.slot && <span className="text-ff-muted"> at {m.slot}</span>}
          {m.play != null && (
            <>
              . <span className="num">{pct(m.play)}</span> to play
              {m.backup && (
                <>
                  ; if not, start <Who id={m.backup} />
                </>
              )}
            </>
          )}
        </>
      )
    case 'fill':
      return (
        <>
          Pick up <Who id={m.inId} />
          <Pts v={m.inPts} />{' '}
          {m.outId ? (
            <>
              for <Who id={m.outId} />, who can&apos;t score this week
            </>
          ) : (
            <>for the empty {m.slot} slot</>
          )}
        </>
      )
    case 'cover':
      return (
        <>
          <Who id={m.outId} /> is {m.status}, <span className="num">{pct(m.play ?? 0)}</span> to play.{' '}
          {m.inId ? (
            <>
              {m.backup ? (
                <>
                  Your {m.slot} backup is <Who id={m.backup} />
                  <Pts v={m.benchPts} />. Pick up <Who id={m.inId} />
                </>
              ) : (
                <>
                  No {m.slot} on your bench. Pick up <Who id={m.inId} />
                </>
              )}
              <Pts v={m.inPts} />
            </>
          ) : (
            <>
              If he sits, start <Who id={m.backup} />
              <Pts v={m.inPts} />
            </>
          )}
        </>
      )
    case 'bye':
      return (
        <>
          Week {m.week}:{' '}
          {m.outId ? (
            <>
              <Who id={m.outId} /> is off
            </>
          ) : (
            <>{m.slot} is empty</>
          )}{' '}
          with no {m.slot} on your bench. Pick up <Who id={m.inId} />
          <Pts v={m.inPts} />
        </>
      )
    case 'add':
      return (
        <>
          Add <Who id={m.inId} />
          {m.outId && (
            <>
              , drop <Who id={m.outId} />
            </>
          )}
          {m.slot && <span className="text-ff-muted">: starts at {slotName(m.slot)}</span>}
        </>
      )
    case 'role':
      return m.inId ? (
        <>
          <Who id={m.inId} />
          &apos;s work jumped{' '}
          <span className="num">
            {fmt(m.prior, 0)}→{m.last}
          </span>{' '}
          touches last game. Consider starting him.
        </>
      ) : (
        <>
          <Who id={m.outId} />
          &apos;s work fell{' '}
          <span className="num">
            {fmt(m.prior, 0)}→{m.last}
          </span>{' '}
          touches last game. Check why before you start him.
        </>
      )
    case 'news':
      return <NewsSentence m={m} />
  }
}

/** The number a move is ranked by, and what it counts. */
const Worth = ({ m }: { m: Move }) => {
  if (m.kind === 'news') return null
  if (m.kind === 'role')
    return (
      <span className="text-end leading-none">
        <span className={cx('num block text-15 font-medium', m.inId ? 'text-ff-pos' : 'text-ff-warn')}>{fmtSigned((m.last ?? 0) - (m.prior ?? 0), 0)}</span>
        <span className="mt-0.5 block font-mono text-10 text-ff-muted">touches</span>
      </span>
    )
  return (
    <span className="text-end leading-none" title={m.week != null ? `Points this adds in week ${m.week}` : 'Points a week this adds to your best lineup'}>
      <span className="num block text-15 font-medium text-ff-pos">{fmtSigned(m.gain, 1)}</span>
      <span className="mt-0.5 block font-mono text-10 text-ff-muted">{m.week != null ? `wk ${m.week}` : 'per wk'}</span>
    </span>
  )
}

export const useMoves = (rosterId: number | null, limit?: number) => {
  const { data, analysis, models } = useFantasy('data', 'analysis', 'models')
  return useMemo(() => (rosterId == null ? [] : findMoves(data, analysis, rosterId, { perceived: models.perceived, limit })), [data, analysis, models.perceived, rosterId, limit])
}

/**
 * One sentence per move, starting with what to do, and the points it is worth at the right. Every sentence starts on
 * the list's own left edge, under the heading above it. In a sheet the heading sits a step further in, and so do the rows.
 */
export const MoveList = ({ moves, compact }: { moves: Move[]; compact?: boolean }) => {
  // The names in each sentence are buttons a line tall; on phones their targets reach out as far as they can.
  const list = useRef<HTMLOListElement>(null)
  useHitSpread(list)
  return (
  <ol ref={list} className="rule-y rule-ff-line/70">
    {moves.map((m) => (
      <li key={m.key} className={cx('grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-3 [[data-sheet]_&]:px-4', compact ? 'py-2 text-12' : 'py-2.5 text-13')}>
        <p className="min-w-0 leading-[1.45] text-ff-text2">
          <Sentence m={m} />
        </p>
        <Worth m={m} />
      </li>
    ))}
  </ol>
  )
}

/**
 * The few moves worth making on a roster, ahead of everything else on the page: the lineup fixes that lock at kickoff,
 * cover for starters who may sit, the hole next week's byes open, the best adds, and changes easy to miss.
 */
const MovesPanel = ({ rosterId }: { rosterId: number }) => {
  const { go, analysis } = useFantasy('go', 'analysis')
  const moves = useMoves(rosterId)
  const now = moves.filter((m) => m.urgency === 2).length
  const mine = rosterId === analysis.myRosterId
  return (
    <Panel
      title="Moves to make"
      pad={false}
      actions={
        <span>
          {now > 0 && (
            <span className="text-ff-warn">
              {now} due before kickoff
            </span>
          )}
        </span>
      }
    >
      {moves.length === 0 ? (
        <div className="p-3">
          <Empty title="Nothing to do">Your lineup is set and no pickup is worth it.</Empty>
        </div>
      ) : (
        <MoveList moves={moves} />
      )}
      {mine && (
        <div className="flex items-center justify-end gap-3 border-t border-ff-line px-3 py-1.5 text-11.5 text-ff-muted">
          <button type="button" onClick={() => go('waivers', 'moves')} className="ff-hit inline-flex shrink-0 items-center gap-1 font-mono text-11 text-ff-text2 hover:text-ff-text">
            Waivers <ChevronIcon dir="right" size={10} />
          </button>
        </div>
      )}
    </Panel>
  )
}

export default MovesPanel
