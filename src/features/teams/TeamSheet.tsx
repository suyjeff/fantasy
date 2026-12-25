import React, { useMemo } from 'react'
import PlayoffOddsLink from '@/shared/ui/PlayoffOddsLink'
import { PlayoffStat } from '@/shared/ui/playoffs/Status'
import { useMatchups, winText } from '@/shared/ui/matchup'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import { useFantasy } from '@/shared/store/fantasy'
import { MoveList, useMoves } from '@/shared/ui/Moves'
import TeamName, { TopMark } from '@/shared/ui/TeamName'
import FreeAgentPick from '@/shared/ui/FreeAgentPick'
import SheetRoster from './SheetRoster'
import { ResultsChart } from '@/shared/ui/charts'
import { Callout, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetSection, useSheet, ArrowIcon, Avatar, Button, Stat, fmt, simOdds, recordText } from '@/shared/ds'
import { scoutPlayers, useScout } from '@/shared/ui/ScoutReport'
import { possessive } from '@/shared/lib/names'
import { MineTag } from '@/shared/ui/AvailabilityChip'
import { mean } from '@/shared/lib/num'

/**
 * One team at a glance, over the page: where it stands, what it projects, how it got here and what it starts this
 * week, with a way through to the full team page. Opens from the Teams index and anywhere a team is named.
 */
const TeamSheet = ({ rosterId }: { rosterId: number }) => {
  const { data, analysis, models, go } = useFantasy('data', 'analysis', 'models', 'go')
  const { close: onClose } = useSheet()
  const team = analysis.teamById[rosterId]
  const season = analysis.seasonById[rosterId]
  const power = analysis.powerById[rosterId]
  const need = analysis.needs[rosterId]
  const sim = models.forecast?.sim[rosterId]
  const po = usePlayoffs()
  const { read, week } = useMatchups()
  const mine = rosterId === analysis.myRosterId
  const scout = useScout(rosterId)
  const aboutPlayers = useMemo(() => scoutPlayers(scout), [scout])
  const moves = useMoves(mine ? rosterId : null, 3)
  const league = useMemo(() => {
    return mean(analysis.teams.map((t) => analysis.needs[t.rosterId]?.lineup ?? 0).filter((x) => x > 0))
  }, [analysis])
  const game = models.forecast?.nextWeek.find((g) => g.a === rosterId || g.b === rosterId)
  if (!team || !season) return null
  const opp = game ? (game.a === rosterId ? game.b : game.a) : null
  // Matchups' own odds when it covers this week.
  const now = game && opp != null && week === game.week ? read(rosterId, opp) : null
  const p = now ? now.p : game ? (game.a === rosterId ? game.pA : 1 - game.pA) : null
  const recent = season.weeks.slice(-8)
  const open = () => {
    onClose()
    go('teams', String(rosterId))
  }

  return (
    <SheetContent>
        <>
          <SheetHeader
            lead={<Avatar src={team.avatar} name={team.name} fill />}
            eyebrow={
              <>
                <span className="num">#{power?.rank ?? '–'} power rank</span>
                {power?.rank === 1 && <TopMark />}
              </>
            }
            title={team.name}
            sub={
              mine || (team.owner && team.owner !== team.name) ? (
                <>
                  {mine && <MineTag />}
                  {team.owner && team.owner !== team.name && <span className="font-mono text-11">@{team.owner}</span>}
                </>
              ) : undefined
            }
          />

          <SheetBody>
            <div className="grid auto-rows-fr grid-cols-2 gap-px border-y border-ff-line bg-ff-line">
              <Stat inset="sheet" label="Record" value={recordText(season)} sub={`${fmt(season.ppg)} pts/game`} />
              {po.set ? <PlayoffStat inset="sheet" rosterId={rosterId} /> : <Stat inset="sheet" label="Playoffs" value={sim ? <PlayoffOddsLink rosterId={rosterId}>{simOdds(sim, 'playoffs')}</PlayoffOddsLink> : '–'} meter={sim?.playoffs} sub={sim ? `title ${simOdds(sim, 'title')}` : 'no forecast'} />}
              <Stat
                inset="sheet"
                label="Power Rank"
                value={power ? `#${power.rank}` : '–'}
                unit={power ? `of ${analysis.teams.length}` : undefined}
                sub={power ? `power ${fmt(power.score, 0)}` : undefined}
                hint={power ? 'Power: the chance to beat an avg team in a week; 50 is avg.' : undefined}
              />
              <Stat
                inset="sheet"
                label="Lineup"
                value={fmt(need?.lineup)}
                unit="pts/wk"
                vs={need && league ? { d: need.lineup - league, ref: 'vs avg', title: `League avg ${fmt(league)}` } : undefined}
                hint={`Best lineup's projected points a week, rest of season.${need?.worstPos ? ` Thinnest at ${need.worstPos}.` : ''}`}
              />
            </div>

            {scout.summary && (
              <Callout kind="insight" variant="bare" className="border-b border-b-ff-line">
                <span className="text-13 text-ff-text">{scout.summary}</span>
              </Callout>
            )}

            {game && opp != null && (
              <SheetSection title={`Week ${game.week}`} aside={now?.started ? undefined : 'projected'}>
                <div className="flex items-center gap-2 text-13">
                  <span className="text-ff-muted">vs</span>
                  <span className="flex min-w-0 flex-1">
                    <TeamName id={opp} size={18} />
                  </span>
                  <span className="num text-ff-text">{winText({ started: !!now?.started }, p)}</span>
                  <span className="text-11.5 text-ff-muted">to win</span>
                </div>
              </SheetSection>
            )}

            {recent.length > 0 && (
              <SheetSection title="Recent results" aside={`last ${recent.length}`}>
                <ResultsChart
                  rows={recent.map((w) => ({ week: w.week, points: w.points, opponentPoints: w.opponentPoints, result: w.result, opponent: w.opponentId != null ? analysis.teamById[w.opponentId]?.name : null }))}
                  avg={season.ppg}
                />
              </SheetSection>
            )}

            {mine && moves.length > 0 && (
              <section className="border-t border-ff-line">
                <h3 className="ff-label px-4 pb-1 pt-3">Moves to make</h3>
                <MoveList moves={moves} compact />
              </section>
            )}

            {/* The roster below shows every player; a slot the best lineup cannot fill gets the free agent to pick up. */}
            {need && need.slots.some((s) => !s.starter) && (
              <SheetSection title={`Empty slots, week ${data.horizon[0]?.week ?? ''}`} aside="best pickup">
                <ul className="divide-y divide-ff-line/60">
                  {need.slots
                    .filter((s) => !s.starter)
                    .map((s) => (
                      <li key={s.index} className="flex h-8 items-center gap-2 text-12.5">
                        <span className="w-8 shrink-0 font-mono text-10.5 text-ff-muted">{s.slot.replace('SUPER_FLEX', 'SF')}</span>
                        <span className="min-w-0 flex-1">
                          <FreeAgentPick eligible={s.eligible} week={data.horizon[0]?.week} size={20} />
                        </span>
                      </li>
                    ))}
                </ul>
              </SheetSection>
            )}

            {team.players.length > 0 && (
              <SheetSection title="Roster" aside={`${team.players.length} players`} flush>
                <SheetRoster rosterId={rosterId} marked={aboutPlayers} />
              </SheetSection>
            )}
          </SheetBody>

          {/* The way through to the full page, said with the team's name: full width on a phone, as the player sheet's
              action is, at the right from md. */}
          <SheetFooter className="flex items-center justify-end">
            <Button variant="primary" onClick={open} title="Every panel for this team, under Teams" className="min-w-0 gap-2 max-md:w-full max-md:justify-between! md:max-w-[360px]">
              <span className="min-w-0 truncate">
                Open <span className="font-medium">{possessive(team.name)}</span> team page
              </span>
              <ArrowIcon size={14} />
            </Button>
          </SheetFooter>
        </>
    </SheetContent>
  )
}

export default TeamSheet
