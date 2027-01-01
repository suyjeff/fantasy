// The league's champions, season by season (src/data/champions.ts), read when the list is first shown.

import { useEffect, useState } from 'react'
import { missedText, readTitles, titlesBySeed, titlesWon, type Title } from '@/data/champions'
import { useFantasy } from '@/shared/store/fantasy'
import { Crown } from '@/shared/ui/RevealBanner'
import { Avatar, Panel, TextButton, cx, fmt } from '@/shared/ds'

const useChampions = () => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const [state, setState] = useState<{ key: string; titles: Title[]; done: boolean; missed: string | null } | null>(null)
  /** Goes up to read them again. */
  const [tries, setTries] = useState(0)
  const key = `${data.league.league_id}`
  useEffect(() => {
    if (state?.key === key) return
    let live = true
    const nowOf = (owner: string | null) => analysis.teams.find((t) => t.userId === owner)?.rosterId ?? null
    ;(async () => {
      const out: Title[] = []
      const missed: string[] = []
      for await (const t of readTitles(data.league, nowOf, (what) => missed.push(what))) {
        if (!live) return
        out.push(t)
        setState({ key, titles: [...out], done: false, missed: null })
      }
      if (live) setState({ key, titles: out, done: true, missed: missedText(missed) })
    })()
    return () => {
      live = false
    }
  }, [key, tries]) // eslint-disable-line react-hooks/exhaustive-deps
  const again = () => {
    setState(null)
    setTries((n) => n + 1)
  }
  return { read: state?.key === key ? state : null, again }
}

/** Every champion the league has had, newest first. */
export const History = () => {
  const { analysis, openTeam } = useFantasy('analysis', 'openTeam')
  const { read: s, again } = useChampions()
  const me = analysis.myRosterId
  const titles = s?.titles ?? []
  const counts = titlesWon(titles)
  const seeds = titlesBySeed(titles)
  return (
    <Panel title="Champions" pad={false} actions={!s?.done ? <span className="ff-pulse">Reading past seasons</span> : undefined}>
      {seeds.length > 0 && titles.length > 1 && (
        <dl aria-label="Title games by seed" className="flex flex-wrap gap-x-5 gap-y-1 border-b border-ff-line px-3 py-2 text-12">
          {seeds.map(([seed, x]) => (
            <div key={seed} className="flex items-baseline gap-1.5">
              <dt className="font-mono text-10 uppercase tracking-[0.06em] text-ff-muted">#{seed} seed</dt>
              <dd className="num text-ff-text2">
                {x.won} {x.won === 1 ? 'title' : 'titles'}
                {x.lost ? <span className="text-ff-muted">, {x.lost} lost final{x.lost === 1 ? '' : 's'}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {titles.length === 0 && s?.missed ? null : titles.length === 0 && s?.done ? (
        <p className="px-3 py-4 text-12.5 text-ff-muted">No champion yet. The first one is crowned after this season&apos;s final.</p>
      ) : (
        <ol className="rule-y rule-ff-line/60">
          {titles.map((t) => {
            const team = t.champion.now != null ? analysis.teamById[t.champion.now] : null
            const n = counts.get(t.champion.owner) ?? 1
            return (
              <li key={t.season} className={cx('grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 sm:grid-cols-[3rem_minmax(0,26rem)_auto] sm:justify-start', t.champion.now === me && t.champion.now != null && 'bg-ff-accent/5')}>
                <span className="num text-12 text-ff-text2">{t.season}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <Crown size={16} />
                  <Avatar src={team?.avatar ?? t.champion.avatar} name={t.champion.name} size={22} />
                  <span className="min-w-0 leading-tight">
                    {t.champion.now != null ? (
                      <button type="button" onClick={() => openTeam(t.champion.now!)} className={cx('block max-w-full text-start text-13 font-medium wrap-anywhere hover:underline', t.champion.now === me ? 'text-ff-accent' : 'text-ff-text')}>
                        {t.champion.name}
                      </button>
                    ) : (
                      <span className="block text-13 font-medium wrap-anywhere">{t.champion.name}</span>
                    )}
                    <span className="block truncate text-11 text-ff-muted">
                      {t.champion.seed ? `#${t.champion.seed} seed · ` : ''}
                      {t.runnerUp ? `over ${t.runnerUp.name}${t.runnerUp.seed ? ` (#${t.runnerUp.seed})` : ''}` : ''}
                      {n > 1 ? ` · ${n} titles` : ''}
                    </span>
                  </span>
                </span>
                <span className="num text-end text-12 text-ff-text2">
                  {t.champion.points != null && t.runnerUp?.points != null ? `${fmt(t.champion.points)}–${fmt(t.runnerUp.points)}` : ''}
                </span>
              </li>
            )
          })}
        </ol>
      )}
      <p role="status" className={cx(s?.missed && 'flex flex-wrap items-baseline gap-x-2 px-3 py-2.5 text-12.5 text-ff-text2', s?.missed && titles.length > 0 && 'border-t border-ff-line')}>
        {s?.missed && (
          <>
            {s.missed}.<TextButton onClick={again}>Try again</TextButton>
          </>
        )}
      </p>
    </Panel>
  )
}
