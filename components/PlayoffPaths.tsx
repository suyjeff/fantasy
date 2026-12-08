// Your playoff paths sheet, opened from wherever your playoff odds show (PlayoffOddsLink); numbers from lib/playoffPaths.

import React from 'react'
import type { Paths, PathRow, PathRound } from '../lib/playoffPaths'
import { AskGm } from './assistant/AsgmButtons'
import { useFantasy } from './FantasyContext'
import { SheetBody, SheetContent, SheetFooter, SheetHeader, SheetSection, useSheet } from './Sheet'
import { share } from '../lib/format'
import { Avatar, Badge, Button, Stat, cx, odds, simOdds } from './ui'
import { usePaths, usePlayoffPicks } from './usePlayoffOdds'

/** "A", "A and B", "A, B and C". */
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

const rowName = (r: PathRow) => (r.losses === 0 ? 'Win out' : r.wins === 0 ? 'Lose out' : `Win ${r.wins} of ${r.wins + r.losses}`)

const Reg = ({ at }: { at: 'tl' | 'tr' | 'bl' | 'br' }) => (
  <span
    aria-hidden
    className={cx(
      'absolute h-2 w-2 border-ff-text2/60',
      at === 'tl' && 'left-1 top-1 border-l border-t',
      at === 'tr' && 'right-1 top-1 border-r border-t',
      at === 'bl' && 'bottom-1 left-1 border-b border-l',
      at === 'br' && 'bottom-1 right-1 border-b border-r',
    )}
  />
)

/** Your likely bracket, a round a row with your chance to get there on the right; the figcaption says it in words. */
const Bracket = ({ p, certain }: { p: Paths; certain: (r: number) => boolean }) => {
  const reach = (rd: PathRound, r: number) => (certain(r) ? '100%' : odds(rd.reach))
  const { analysis } = useFantasy()
  const name = (id: number) => analysis.teamById[id]?.name ?? '?'
  const me = analysis.teamById[p.me]
  const seed = p.first?.seed
  const live = p.rounds.filter((r) => r.reach > 0)
  // Round one is drawn from your likeliest seed, its opponent from that seed's games only; later rounds from all.
  const across = (rd: PathRound, i: number) =>
    i === 0 && p.first ? { bye: p.first.oppSeed == null, opp: p.first.oppSeed == null ? null : p.first.opp } : { bye: rd.bye, opp: rd.bye ? null : rd.opp }
  const box = (rd: PathRound, i: number) => {
    const { bye, opp } = across(rd, i)
    return (
      <div className="relative min-w-0 flex-1 border border-ff-line bg-ff-panel">
        <div className="flex h-7 items-center gap-1.5 border-b border-ff-line/60 px-2 text-[12px]">
          <span className="num w-5 shrink-0 text-right text-[10px] text-ff-muted">{i === 0 && seed ? `#${seed}` : ''}</span>
          <Avatar src={me?.avatar ?? null} name={me?.name ?? 'You'} size={16} />
          <span className="min-w-0 flex-1 truncate font-medium text-ff-accent">You</span>
        </div>
        <div className="flex h-7 items-center gap-1.5 px-2 text-[12px]">
          <span className="num w-5 shrink-0 text-right text-[10px] text-ff-muted">{i === 0 && !bye && p.first?.oppSeed ? `#${p.first.oppSeed}` : ''}</span>
          {bye ? (
            <span className="font-mono text-[10.5px] text-ff-muted">bye</span>
          ) : opp ? (
            <>
              <Avatar src={analysis.teamById[opp.id]?.avatar ?? null} name={name(opp.id)} size={16} />
              <span className="min-w-0 flex-1 truncate text-ff-text2">{name(opp.id)}</span>
              <span className="num shrink-0 text-[10.5px] text-ff-muted" title="How often it is this team, when you play this round">
                {share(opp.share)}
              </span>
            </>
          ) : (
            <span className="font-mono text-[10.5px] text-ff-muted">to be decided</span>
          )}
        </div>
      </div>
    )
  }
  return (
    <figure className="m-0">
      <div aria-hidden className="ff-rv-grid relative border border-ff-line px-4 pb-4 pt-3">
        <Reg at="tl" />
        <Reg at="tr" />
        <Reg at="bl" />
        <Reg at="br" />
        <ol className="grid gap-0">
          {live.map((rd, i) => (
            <li key={rd.name} className="grid grid-cols-[minmax(0,1fr)_3.25rem] gap-x-2">
              <div className="flex items-baseline justify-between pb-1 font-mono text-[10px] uppercase tracking-[0.06em] text-ff-muted">
                <span>{rd.name}</span>
                {rd.weeks.length > 0 && <span className="num normal-case">wk {rd.weeks.join('–')}</span>}
              </div>
              <div />
              <div className="flex">{box(rd, i)}</div>
              <div className="flex items-center gap-1 border-l border-ff-text2/50 pl-1.5">
                <span className="num text-[12px] text-ff-text">{reach(rd, i)}</span>
              </div>
              <div className="ml-6 h-4 w-px bg-ff-text2/50" />
              <div />
            </li>
          ))}
          <li className="grid grid-cols-[minmax(0,1fr)_3.25rem] gap-x-2">
            <div className="flex h-9 items-center justify-between border border-ff-accent/60 bg-ff-accent/[0.07] px-2">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-ff-accent">Champion</span>
            </div>
            <div className="flex items-center border-l border-ff-text2/50 pl-1.5">
              <span className="num text-[12px] font-medium text-ff-accent">{simOdds(p.odds, 'title')}</span>
            </div>
          </li>
        </ol>
        <div className="mt-2 text-right font-mono text-[10px] uppercase tracking-[0.06em] text-ff-muted">Right: your chance to reach each round</div>
      </div>
      <figcaption className="sr-only">
        <ol>
          {live.map((rd, i) => (
            <li key={rd.name}>
              {rd.name}
              {rd.weeks.length ? `, week ${rd.weeks.join(' to ')}` : ''}: you get there {reach(rd, i)} of the time
              {i === 0 && seed ? `, likeliest as the No. ${seed} seed` : ''}.{' '}
              {across(rd, i).bye ? 'A bye.' : across(rd, i).opp ? `Likeliest opponent ${name(across(rd, i).opp!.id)}, ${share(across(rd, i).opp!.share)} of the time.` : ''}
            </li>
          ))}
          <li>You win the title {simOdds(p.odds, 'title')} of the time.</li>
        </ol>
      </figcaption>
    </figure>
  )
}

const Path = ({ r, p, onPick }: { r: PathRow; p: Paths; onPick: (r: PathRow) => void }) => {
  const { analysis } = useFantasy()
  const name = (id: number) => analysis.teamById[id]?.name ?? '?'
  const clinched = p.odds.clinch === 'in'
  const how =
    r.losses === 0 ? `Beat ${list(r.beat.map(name))}` : r.wins === 0 ? `Lose to ${list(r.lostTo.map(name))}` : `Beat ${list(r.beat.map(name))}, lose to ${list(r.lostTo.map(name))}`
  const value = clinched ? (p.byes > 0 ? odds(r.odds.bye) : r.seed ? `#${r.seed.seed}` : '–') : odds(r.odds.playoffs, r.odds.clinch)
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[13.5px] font-medium text-ff-text">{rowName(r)}</span>
            <span className="num text-[11px] text-ff-muted">{odds(r.chance)} chance</span>
          </div>
          <p className="mt-0.5 text-[12px] leading-[1.45] text-ff-text2">{how}</p>
          {r.alt && (
            <p className="mt-0.5 text-[11.5px] leading-[1.45] text-ff-muted">
              {r.alt.lostTo.length ? `Lose to ${list(r.alt.lostTo.map(name))} instead` : `Beat ${list(r.alt.beat.map(name))} instead`}: <span className="num text-ff-text2">{odds(r.alt.odds)}</span>
            </p>
          )}
          {r.need && (
            <p className="mt-0.5 text-[11.5px] leading-[1.45] text-ff-muted">
              If {name(r.need.winner)} beats {name(r.need.loser)} in week {r.need.week}: <span className="num text-ff-text2">{odds(r.need.odds)}</span>
            </p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <div className={cx('num text-[18px] font-medium leading-none', r.odds.clinch === 'out' ? 'text-ff-neg' : 'text-ff-text')}>{value}</div>
          <div className="mt-1 text-[11px] text-ff-muted">{clinched ? (p.byes > 0 ? 'bye' : 'seed') : r.seed && r.odds.playoffs >= 0.05 ? `likely #${r.seed.seed} seed` : ''}</div>
        </div>
      </div>
      <Button size="sm" className="mt-1.5" onClick={() => onPick(r)} aria-label={`Pick these results: ${rowName(r)}`}>
        Pick these results
      </Button>
    </li>
  )
}

const PlayoffPaths = () => {
  const { data, analysis, models, go } = useFantasy()
  const { close } = useSheet()
  const f = models.forecast
  const me = analysis.myRosterId
  const team = me != null ? analysis.teamById[me] : null
  const nPlayoff = Math.min(models.forecastInput.playoffTeams, analysis.teams.length)
  const { paths, loading } = usePaths(nPlayoff > 0 ? f : undefined, me)
  const s = f && me != null ? f.sim[me] : undefined
  const name = (id: number) => analysis.teamById[id]?.name ?? '?'
  const firstPlayoffWeek = models.forecastInput.playoffWeeks[0]
  const seasonOver = models.forecastInput.schedule.length === 0
  // Underway once the first playoff week has scores or is behind us; until then the seeds are set and the bracket ahead.
  const underway = seasonOver && firstPlayoffWeek != null && (Number(data.state?.week ?? 0) > firstPlayoffWeek || (data.matchupsByWeek[firstPlayoffWeek] ?? []).some((m) => (m.points ?? 0) > 0))

  const [, setPicks] = usePlayoffPicks()
  const pick = (r: PathRow) => {
    setPicks({ locks: r.locks, chaos: 'normal', from: rowName(r) })
    close()
    go('playoffs', 'whatif')
  }

  const header = (
    <SheetHeader
      lead={team ? <Avatar src={team.avatar} name={team.name} size={40} /> : undefined}
      title="Your playoff paths"
      sub={nPlayoff ? <span>Top {nPlayoff} of {analysis.teams.length} make it</span> : undefined}
    />
  )

  if (!f || !s || me == null || !nPlayoff)
    return (
      <SheetContent>
        {header}
        <SheetBody>
          <p className="px-4 pb-4 text-[13px] leading-[1.5] text-ff-text2">
            {me == null ? 'Choose your team in Settings to see your playoff paths.' : 'No playoff odds yet. They need projections for the weeks ahead.'}
          </p>
        </SheetBody>
      </SheetContent>
    )

  const status = s.clinch === 'in' ? 'in' : s.clinch === 'out' ? 'out' : null
  const myLeft = models.forecastInput.schedule.filter((g) => g.a === me || g.b === me)
  // With no games left and a seed every season agrees on, the seed is set.
  const seedSet = seasonOver && status === 'in' && paths?.seed?.share === 1
  const byeLocked = seedSet && seasonOver && status === 'in' && paths?.first?.seed != null && paths.first.seed <= (paths?.byes ?? 0)
  const lead = paths?.rows[0]
  const askPrompt =
    status === 'out'
      ? `I'm out of the playoff race. What should I do with the rest of my season?`
      : status === 'in'
        ? `I've clinched a playoff spot${paths?.seed ? `, likeliest the No. ${paths.seed.seed} seed` : ''}. How do I set up for the playoffs?`
        : `My playoff odds are ${odds(s.playoffs)}${lead ? `; winning out takes them to ${odds(lead.odds.playoffs)}` : ''}. Which games should I root for, and what moves raise my odds?`

  return (
    <SheetContent>
      {header}
      <SheetBody>
        <div className="flex items-baseline gap-3 px-4 pb-3">
          <span className={cx('num text-[34px] font-medium leading-none tracking-[-0.02em]', status === 'out' ? 'text-ff-neg' : 'text-ff-text')}>{simOdds(s, 'playoffs')}</span>
          <span className="min-w-0 text-[12.5px] leading-[1.4] text-ff-text2">
            {status === 'in' ? (
              <>
                <Badge tone="pos">Clinched</Badge> You&apos;re in.
              </>
            ) : status === 'out' ? (
              <>
                <Badge tone="neg">Eliminated</Badge> You can&apos;t make the playoffs.
              </>
            ) : (
              'to make the playoffs'
            )}
          </span>
        </div>
        {status !== 'out' && (
          <div className="grid auto-rows-fr grid-cols-2 gap-px border-y border-ff-line bg-ff-line">
            <Stat
              inset="sheet"
              label={seasonOver ? 'Seed' : 'Likeliest seed'}
              value={paths?.seed ? `#${paths.seed.seed}` : loading ? '…' : '–'}
              sub={paths?.seed && !seasonOver ? `${odds(paths.seed.share)} when you get in` : undefined}
            />
            {(paths?.byes ?? 0) > 0 ? (
              <Stat inset="sheet" label="Bye" value={byeLocked ? 'Locked' : seedSet && paths?.seed && paths.seed.seed > paths.byes ? 'No' : odds(s.bye)} sub={byeLocked ? 'you skip round one' : undefined} />
            ) : (
              <Stat inset="sheet" label="Title" value={simOdds(s, 'title')} />
            )}
            <Stat
              inset="sheet"
              label="To clinch"
              value={status === 'in' ? 'Done' : paths ? (paths.clinch.wins != null ? `Win ${paths.clinch.wins}` : '–') : '…'}
              sub={
                status === 'in' || !paths
                  ? undefined
                  : paths.clinch.wins != null
                    ? `${paths.clinch.exact ? '' : 'at most, '}of ${paths.open.length} left`
                    : paths.clinch.exact
                      ? 'depends on other results'
                      : 'not worked out'
              }
            />
            {(paths?.byes ?? 0) > 0 ? <Stat inset="sheet" label="Title" value={simOdds(s, 'title')} /> : <Stat inset="sheet" label="Final" value={simOdds(s, 'final')} />}
          </div>
        )}

        {status === 'out' && myLeft.length > 0 && (
          <SheetSection title="Your games left">
            <ul className="-my-1 divide-y divide-ff-line/60">
              {myLeft.map((g) => {
                const opp = g.a === me ? g.b : g.a
                return (
                  <li key={`${g.week}-${opp}`} className="flex items-baseline gap-3 py-2 text-[12.5px]">
                    <span className="num w-10 shrink-0 text-[10.5px] text-ff-muted">wk {g.week}</span>
                    <span className="min-w-0 flex-1 truncate text-ff-text" title={name(opp)}>
                      vs {name(opp)}
                    </span>
                    <span className="shrink-0 text-[11.5px] text-ff-muted">
                      their playoff odds <span className="num text-ff-text2">{simOdds(f.sim[opp], 'playoffs')}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </SheetSection>
        )}

        {underway ? (
          <SheetSection title="Playoffs">
            <p className="text-[12.5px] leading-[1.5] text-ff-text2">
              {status === 'out' ? 'The playoffs are underway without you.' : 'The playoffs are underway. Your games are on Gameday.'}
            </p>
          </SheetSection>
        ) : !paths ? (
          <SheetSection title="Your paths">
            <p aria-busy="true" className="ff-pulse font-mono text-[11px] text-ff-muted">
              Working out your paths
            </p>
          </SheetSection>
        ) : (
          <>
            {status !== 'out' && paths.rows.length > 0 && (
              <SheetSection title="Your paths" aside={`${paths.open.length} ${paths.open.length === 1 ? 'game' : 'games'} left`}>
                <ul className="-my-2.5 divide-y divide-ff-line/60">
                  {paths.rows.map((r) => (
                    <Path key={`${r.wins}-${r.losses}`} r={r} p={paths} onPick={pick} />
                  ))}
                </ul>
              </SheetSection>
            )}
            {status !== 'out' && seasonOver && (
              <SheetSection title="Your paths">
                <p className="text-[12.5px] leading-[1.5] text-ff-text2">The regular season is over. Your seed is set.</p>
              </SheetSection>
            )}

            {status !== 'out' && paths.keyGames.length > 0 && (
              <SheetSection title="Games that move your odds" aside="swing, pts">
                <ul className="-my-1 divide-y divide-ff-line/60">
                  {paths.keyGames.map((g) => {
                    const yours = g.a === me || g.b === me
                    const good = g.ifA >= g.ifB ? g.a : g.b
                    const hi = Math.max(g.ifA, g.ifB)
                    const lo = Math.min(g.ifA, g.ifB)
                    return (
                      <li key={g.key} className="flex items-start gap-3 py-2">
                        <span className="num w-10 shrink-0 pt-0.5 text-[10.5px] text-ff-muted">wk {g.week}</span>
                        <span className="min-w-0 flex-1 text-[12.5px] leading-[1.45]">
                          <span className="block truncate text-ff-text">
                            <span className={cx(g.a === me && 'text-ff-accent')}>{g.a === me ? 'You' : name(g.a)}</span>
                            <span className="text-ff-muted"> vs </span>
                            <span className={cx(g.b === me && 'text-ff-accent')}>{g.b === me ? 'You' : name(g.b)}</span>
                          </span>
                          <span className="block text-[11.5px] text-ff-muted">
                            {yours ? (
                              <>
                                Win: <span className="num text-ff-text2">{odds(hi)}</span>, lose: <span className="num text-ff-text2">{odds(lo)}</span>
                              </>
                            ) : (
                              <>
                                Root for {name(good)}: <span className="num text-ff-text2">{odds(hi)}</span>, else <span className="num text-ff-text2">{odds(lo)}</span>
                              </>
                            )}
                          </span>
                        </span>
                        <span className="num shrink-0 text-[12px] text-ff-text">{Math.round(g.swing * 100)}</span>
                      </li>
                    )
                  })}
                </ul>
              </SheetSection>
            )}

            {status !== 'out' && paths.rounds.some((r) => r.reach > 0) && (
              <SheetSection title="Your likely bracket">
                <Bracket p={paths} certain={(r) => status === 'in' && (r === 0 || (r === 1 && byeLocked))} />
              </SheetSection>
            )}
          </>
        )}
      </SheetBody>
      <SheetFooter className="flex items-center gap-2">
        {underway ? (
          <Button
            variant="outline"
            onClick={() => {
              close()
              go('slate')
            }}
          >
            Open Gameday
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() => {
              close()
              go('playoffs', status === 'out' || seasonOver ? 'race' : 'whatif')
            }}
          >
            {status === 'out' || seasonOver ? 'Open the race' : 'Open What if'}
          </Button>
        )}
        <AskGm className="ml-auto" leave={close} prompt={askPrompt} context={{ view: 'playoffs/paths', label: 'Your playoff paths', focus: team ? { kind: 'team', rosterId: me, label: team.name } : undefined }} />
      </SheetFooter>
    </SheetContent>
  )
}

export default PlayoffPaths
