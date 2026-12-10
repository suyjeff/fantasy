// The league's champions, season by season: Sleeper links each season to the one before (previous_league_id), and each
// season's bracket names its title game. Read when the list is first shown, and cached like every league read.

import React, { useEffect, useState } from 'react'
import type { SleeperLeague, SleeperRoster, SleeperUser } from '../../lib/types'
import { getBracket, getLeague, getLeagueUsers, getMatchups, getRosters } from '../../lib/sleeper'
import { fantasyPlayoffRounds } from '../../lib/useLeagueData'
import { useFantasy } from '../FantasyContext'
import { Crown } from '../RevealBanner'
import { Avatar, Panel, cx, fmt } from '../ui'

type Finalist = { name: string; owner: string; avatar: string | null; points: number | null; /** This season's team with the same manager. */ now: number | null }
export type Title = { season: string; champion: Finalist; runnerUp: Finalist | null }

const MAX_SEASONS = 8

const finalist = (roster: SleeperRoster | undefined, users: SleeperUser[], points: number | null, nowOf: (owner: string | null) => number | null): Finalist => {
  const u = users.find((x) => x.user_id === roster?.owner_id)
  const meta = (u as (SleeperUser & { metadata?: { team_name?: string } }) | undefined)?.metadata
  return {
    name: meta?.team_name || u?.display_name || 'Unknown',
    owner: u?.display_name ?? '',
    avatar: u?.avatar ? `https://sleepercdn.com/avatars/thumbs/${u.avatar}` : null,
    points,
    now: nowOf(roster?.owner_id ?? null),
  }
}

/** One finished season's title game, or null when it has none. */
const titleOf = async (league: SleeperLeague, nowOf: (owner: string | null) => number | null): Promise<Title | null> => {
  const [bracket, rosters, users] = await Promise.all([getBracket(league.league_id, 'winners', true), getRosters(league.league_id), getLeagueUsers(league.league_id)])
  const final = bracket.find((g) => g.p === 1 && g.w != null)
  if (!final) return null
  const weeks = fantasyPlayoffRounds(league).at(-1) ?? []
  const ms = await Promise.all(weeks.map((w) => getMatchups(league.league_id, w, true).catch(() => [])))
  const pts = (t: number | null) => (t == null || !ms.length ? null : ms.reduce((a, wk) => a + (wk.find((m) => m.roster_id === t)?.points ?? 0), 0))
  const r = (t: number | null) => rosters.find((x) => x.roster_id === t)
  return { season: league.season, champion: finalist(r(final.w), users, pts(final.w), nowOf), runnerUp: final.l != null ? finalist(r(final.l), users, pts(final.l), nowOf) : null }
}

export const useChampions = (on: boolean) => {
  const { data, analysis } = useFantasy()
  const [state, setState] = useState<{ key: string; titles: Title[]; done: boolean } | null>(null)
  const key = `${data.league.league_id}`
  useEffect(() => {
    if (!on || data.provider === 'espn' || state?.key === key) return
    let live = true
    const nowOf = (owner: string | null) => analysis.teams.find((t) => t.userId === owner)?.rosterId ?? null
    ;(async () => {
      const out: Title[] = []
      // This season's own title, once it is decided, then each season before it.
      let league: SleeperLeague | null = data.league
      for (let i = 0; league && i < MAX_SEASONS; i++) {
        const t = await titleOf(league, nowOf).catch(() => null)
        if (!live) return
        if (t) out.push(t)
        const prev: string | null | undefined = league.previous_league_id
        league = prev && prev !== '0' ? await getLeague(prev).catch(() => null) : null
        setState({ key, titles: [...out], done: !league })
      }
      if (live) setState({ key, titles: out, done: true })
    })()
    return () => {
      live = false
    }
  }, [on, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return state?.key === key ? state : null
}

/** Every champion the league has had, newest first. */
export const History = () => {
  const { data, analysis, openTeam } = useFantasy()
  const s = useChampions(true)
  const me = analysis.myRosterId
  if (data.provider === 'espn') return null
  const titles = s?.titles ?? []
  const counts = new Map<string, number>()
  for (const t of titles) counts.set(t.champion.owner, (counts.get(t.champion.owner) ?? 0) + 1)
  return (
    <Panel title="Champions" pad={false} actions={!s?.done ? <span className="ff-pulse">Reading past seasons</span> : undefined}>
      {titles.length === 0 && s?.done ? (
        <p className="px-3 py-4 text-[12.5px] text-ff-muted">No champion yet. The first one is crowned after this season&apos;s final.</p>
      ) : (
        <ol className="divide-y divide-ff-line/60">
          {titles.map((t) => {
            const team = t.champion.now != null ? analysis.teamById[t.champion.now] : null
            const n = counts.get(t.champion.owner) ?? 1
            return (
              <li key={t.season} className={cx('grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 sm:grid-cols-[3rem_minmax(0,26rem)_auto] sm:justify-start', t.champion.now === me && t.champion.now != null && 'bg-ff-accent/[0.05]')}>
                <span className="num text-[12px] text-ff-text2">{t.season}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <Crown size={16} />
                  <Avatar src={team?.avatar ?? t.champion.avatar} name={t.champion.name} size={22} />
                  <span className="min-w-0 leading-tight">
                    {t.champion.now != null ? (
                      <button type="button" onClick={() => openTeam(t.champion.now!)} className={cx('block max-w-full text-left text-[13px] font-medium [overflow-wrap:anywhere] hover:underline', t.champion.now === me ? 'text-ff-accent' : 'text-ff-text')}>
                        {t.champion.name}
                      </button>
                    ) : (
                      <span className="block text-[13px] font-medium [overflow-wrap:anywhere]">{t.champion.name}</span>
                    )}
                    <span className="block truncate text-[11px] text-ff-muted">
                      {t.runnerUp ? `over ${t.runnerUp.name}` : ''}
                      {n > 1 ? ` · ${n} titles` : ''}
                    </span>
                  </span>
                </span>
                <span className="num text-right text-[12px] text-ff-text2">
                  {t.champion.points != null && t.runnerUp?.points != null ? `${fmt(t.champion.points)}–${fmt(t.runnerUp.points)}` : ''}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}
