import React, { useMemo } from 'react'
import { ProjectionChart } from '@/shared/ui/charts'
import AdjustControl from '@/shared/ui/AdjustControl'
import { ContextNotes } from '@/shared/ui/ContextNotes'
import { useFantasy } from '@/shared/store/fantasy'
import LinesBlock from '@/shared/ui/LinesBlock'
import PlayerNews from '@/shared/ui/PlayerNews'
import {
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetSection,
  useSheet,
  TradeIcon,
  PlayerAvatar,
  PosTag,
  Pts,
  ScoreDelta,
  ScoreState,
  Stat,
  cx,
  fmt,
  fmtSigned,
  isOut,
  pct,
} from '@/shared/ds'
import { useTradeDock } from '@/features/trades/TradeDock'
import { dealFromIdea } from '@/engine/deal'
import { pronouns, tradeForLabel } from '@/shared/lib/pronoun'
import { AskGm } from '@/features/assistant/AsgmButtons'
import { useSlate } from '@/shared/hooks/useSlate'
import { boxParts, useWeekNow, type PlayerWeek } from '@/shared/hooks/useWeekNow'
import { useAvailability } from '@/shared/hooks/useAvailability'
import { AvailabilityChip, InjuryChip } from '@/shared/ui/AvailabilityChip'
import { injuryLabel } from '@/shared/lib/labels'
import { aquaSound } from '@/shared/lib/sound'

/**
 * His game this week once it has kicked off, apart from what was expected of him: the score in solid ink with its
 * state, how far it is from his projection, the game's score from his side, and his box score.
 */
const ThisWeek = ({ week, w, pos, loaded }: { week: number; w: PlayerWeek; pos: string; loaded: boolean }) => {
  const d = w.value - w.proj
  const g = w.game
  const result = g && g.us != null && g.them != null ? (w.kind === 'final' ? (g.us > g.them ? 'W' : g.us < g.them ? 'L' : 'T') : null) : null
  const parts = boxParts(w.line, pos)
  const snaps = w.line?.off_snp && w.line?.tm_off_snp ? w.line.off_snp / w.line.tm_off_snp : null
  return (
    <section aria-label={`Week ${week}, as played`} className="border-t border-ff-line px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="ff-label">Week {week}</span>
        {g && (
          <span className="font-mono text-11 text-ff-muted">
            {result && <span className={cx('font-semibold', result === 'W' ? 'text-ff-pos' : result === 'L' ? 'text-ff-neg' : 'text-ff-text2')}>{result} </span>}
            {g.us != null && g.them != null && (
              <span className="num text-ff-text2">
                {g.us}–{g.them}{' '}
              </span>
            )}
            {g.home ? 'vs' : '@'} {g.opp}
          </span>
        )}
      </div>
      <div className="mt-2 flex items-end gap-3">
        <Pts value={w.value} kind={w.kind} quiet className="text-30 font-medium leading-none tracking-[-0.03em]" />
        <span className="flex flex-col items-start gap-1 pb-px">
          <ScoreState kind={w.kind} clock={w.clock} />
          <span className="font-mono text-11 text-ff-muted">
            {w.kind === 'final' ? (
              <>
                <ScoreDelta d={d} /> against{' '}
                <span className="ff-proj num">{fmt(w.proj)}</span> projected
              </>
            ) : (
              <>
                of <span className="ff-proj num">{fmt(w.proj)}</span> projected
                {w.heading != null && (
                  <>
                    , on pace for <span className="num text-ff-text2">{fmt(w.heading)}</span>
                  </>
                )}
              </>
            )}
          </span>
        </span>
      </div>
      {parts.length || snaps != null ? (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-12.5">
          {parts.map((p) => (
            <React.Fragment key={p.label}>
              <dt className="ff-label self-center">{p.label}</dt>
              <dd className="num text-ff-text">{p.text}</dd>
            </React.Fragment>
          ))}
          {snaps != null && (
            <>
              <dt className="ff-label self-center">Snaps</dt>
              <dd className="num text-ff-text">
                {pct(snaps)} <span className="text-ff-muted">({Math.round(w.line!.off_snp)} of {Math.round(w.line!.tm_off_snp)})</span>
              </dd>
            </>
          )}
        </dl>
      ) : loaded ? (
        <p className="mt-2 text-12 text-ff-muted">{w.kind === 'final' ? 'No stats recorded in this game.' : 'No stats yet.'}</p>
      ) : null}
    </section>
  )
}

/**
 * Everything about one player, over the page: a sheet from the right on wide
 * screens, from the bottom on phones. Opens from any player name.
 */
const PlayerSheet = ({ id }: { id: string }) => {
  const { data, analysis, core } = useFantasy('data', 'analysis', 'core')
  const { close, dismiss } = useSheet()
  const dock = useTradeDock()
  const p = data.players[id]
  const ctx = data.context[id]
  const owner = analysis.rosteredBy[id]
  const standing = useAvailability(data, analysis).status(id)
  const ecr = data.consensus?.byId[id]
  const usage = data.usage[id]
  const perWeek = analysis.horizon.perWeek[id]
  const market = analysis.market[id]
  // This week as played, once his game has kicked off.
  const { slate, proj } = useSlate(data, core)
  const now = useWeekNow(slate, proj)
  const thisWeek = now.of(id)
  const posRank = useMemo(() => {
    if (!p || market == null) return null
    const same = Object.keys(analysis.market)
      .filter((x) => data.players[x]?.pos === p.pos)
      .sort((a, b) => analysis.market[b] - analysis.market[a])
    return same.indexOf(id) + 1 || null
  }, [p, id, market, analysis.market, data.players])

  // Scored against projected, week by week, with the weeks ahead dashed.
  const chart = useMemo(() => {
    const own = !data.pointsSource.startsWith('proxy')
    const past = own ? data.valueWeeks : []
    const ahead = data.horizonSource === 'projections' ? data.horizon.map((h) => h.week).filter((w) => !past.includes(w)) : []
    const weeks = [...past, ...ahead]
    return {
      weeks,
      // This week's column fills in once his game is final, before the week itself closes.
      actual: weeks.map((w) => (past.includes(w) ? (data.weekPoints[w]?.[id] ?? null) : w === slate.week && thisWeek?.kind === 'final' ? thisWeek.value : null)),
      // Sleeper's projection in league scoring, past and ahead alike: the same number "projected" means everywhere.
      projected: weeks.map((w) => (past.includes(w) ? (data.pastProjections[w]?.[id] ?? null) : (data.projectionsByWeek[w]?.[id] ?? null))),
      // His current team's opponent each week, for the readout; a traded player's old games read against his new team's.
      labels: weeks.map((w) => {
        const opp = data.schedule?.opp[data.players[id]?.team ?? '']?.[w]
        return opp ? `vs ${opp}` : null
      }),
    }
  }, [data, id, slate.week, thisWeek?.kind, thisWeek?.value])

  // Another manager's player can be traded for, in the trade builder; yours and free agents cannot.
  const tradable = !!dock && owner != null && analysis.myRosterId != null && owner !== analysis.myRosterId && !!p
  // The builder takes the sheet's place: him coming to you from his team, your roster open to pick what to send. The
  // sheet goes at once (no exit under the builder's entrance), so focus is back on what opened it before the builder
  // takes it, and goes back there when the builder closes.
  const tradeFor = () => {
    const me = analysis.myRosterId
    if (!tradable || me == null) return
    ;(dismiss ?? close)()
    dock!.open(dealFromIdea(me, owner!, [], [id]), 'pick', me)
  }

  if (!p) return null
  const out = isOut(p.injury)

  return (
    <SheetContent>
        <>
          <SheetHeader
            lead={<PlayerAvatar id={id} player={p} fill />}
            eyebrow={
              <>
                <PosTag pos={p.pos} />
                <span>{p.team ?? 'FA'}</span>
                {p.injury && <InjuryChip status={p.injury} />}
                {ctx?.byes.length ? <span>bye wk {ctx.byes.join(', ')}</span> : null}
              </>
            }
            title={p.name}
            sub={<AvailabilityChip a={standing} />}
          />

          <SheetBody>
            {thisWeek && thisWeek.kind !== 'proj' && <ThisWeek week={slate.week} w={thisWeek} pos={p.pos} loaded={now.hasLines} />}
            <div className="grid auto-rows-fr grid-cols-2 gap-px border-y border-ff-line bg-ff-line">
              <Stat inset="sheet" label="Projected" value={fmt(perWeek)} unit="pts/wk" hint="Points a week, rest of season." />
              <Stat
                inset="sheet"
                label="Value"
                value={market != null ? fmtSigned(market, 1) : '–'}
                sub={posRank ? `${p.pos}${posRank} by value` : undefined}
                hint="Points a week over a waiver pickup."
                tone={market != null && market > 0 ? 'pos' : undefined}
              />
              <Stat
                inset="sheet"
                label="Experts"
                value={ecr?.posRank != null ? `${p.pos}${Math.round(ecr.posRank)}` : '–'}
                sub={ecr?.weekRank != null ? `${p.pos}${Math.round(ecr.weekRank)} this week` : undefined}
                hint="FantasyPros expert consensus rank, rest of season."
              />
              <Stat
                inset="sheet"
                label="Plays"
                value={ctx?.play != null ? pct(ctx.play) : '–'}
                meter={ctx?.play ?? undefined}
                hint={`The share of the games ahead ${pronouns(p.pos).he} is expected to play.`}
                tone={ctx?.play != null && ctx.play < 0.75 ? 'neg' : ctx?.play != null && ctx.play < 0.9 ? 'warn' : undefined}
              />
            </div>

            {(() => {
              // Assistant GM for the calls a sheet raises: one of yours on the edge of the roster (little value over
              // a free agent, or hurt without much), or a free agent worth a claim. Not for a stud or another team's
              // player.
              const fringe = standing.kind === 'mine' && ((market ?? 0) < 2.5 || (out && (market ?? 0) < 5))
              const claim = (standing.kind === 'fa' || standing.kind === 'waivers') && (market ?? 0) > 0.5
              if (!fringe && !claim) return null
              const why = fringe ? (out ? `${injuryLabel(p.injury ?? '')}: hold him or move on?` : `${fmtSigned(market ?? 0, 1)} value, on the edge of your roster`) : `${fmtSigned(market, 1)} value, ${standing.kind === 'waivers' ? 'on waivers' : 'free to add'}`
              const prompt = fringe
                ? `Keep, trade or drop ${p.name}? He's ${fmt(perWeek)} pts/wk ahead, ${market != null ? `${fmtSigned(market, 1)} value` : 'no value read'}${p.injury ? `, ${p.injury}` : ''}.`
                : `Is ${p.name} worth a claim, and who would I drop for him? He's ${fmt(perWeek)} pts/wk ahead, ${fmtSigned(market, 1)} value.`
              return (
                <div className="flex items-center justify-between gap-3 border-b border-ff-line px-4 py-2">
                  <span className="min-w-0 truncate text-12 text-ff-text2">{why}</span>
                  <AskGm prompt={prompt} leave={close} context={{ view: 'sheet/player', label: p.name, focus: { kind: 'player', id, label: p.name } }} />
                </div>
              )
            })()}
            <section className="px-4 py-3">
              <AdjustControl id={id} />
            </section>

            {/* What has been reported on him, when ESPN has anything: nothing shows otherwise. */}
            <PlayerNews id={id} max={3} section />

            {chart.weeks.length > 0 && (
              <SheetSection title="By week" aside="scored vs projected">
                <ProjectionChart weeks={chart.weeks} actual={chart.actual} projected={chart.projected} labels={chart.labels} highlight={data.playoffWeeks} height={190} />
              </SheetSection>
            )}

            {ctx?.notes.length ? (
              <SheetSection title="Context">
                <ContextNotes context={ctx} players={data.players} max={8} />
              </SheetSection>
            ) : null}

            {usage && usage.games > 0 && (
              <SheetSection title="Usage" aside={`${usage.games} games`}>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <div className="ff-label">Snaps</div>
                    <div className="num mt-0.5 text-15 text-ff-text">{pct(usage.snaps)}</div>
                    <div className="text-10.5 text-ff-muted">last {pct(usage.lastSnaps)}</div>
                  </div>
                  <div>
                    <div className="ff-label" title="Carries and targets">Touches</div>
                    <div className="num mt-0.5 text-15 text-ff-text">{fmt(usage.opps)}</div>
                    <div className="text-10.5 text-ff-muted">a game</div>
                  </div>
                  <div>
                    <div className="ff-label">Last game</div>
                    <div
                      className={cx(
                        'num mt-0.5 text-15',
                        usage.lastOpps > usage.priorOpps + 3 ? 'text-ff-pos' : usage.lastOpps < usage.priorOpps - 3 ? 'text-ff-neg' : 'text-ff-text',
                      )}
                    >
                      {usage.lastOpps}
                    </div>
                    <div className="text-10.5 text-ff-muted">{fmt(usage.priorOpps)} before</div>
                  </div>
                </div>
              </SheetSection>
            )}

            {ctx?.schedule && ctx.schedule.length > 0 && (
              <SheetSection title="Schedule ahead" aside={data.playoffWeeks.length ? 'playoff weeks highlighted' : undefined}>
                {/* Up to seven weeks a row; fewer left, as many columns as weeks, so no empty cell shows the hairline fill. */}
                <div className="grid gap-px border border-ff-line bg-ff-line" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(7, ctx.schedule.slice(0, 14).length))}, minmax(0, 1fr))` }}>
                  {ctx.schedule.slice(0, 14).map((s) => (
                    <span
                      key={s.week}
                      className={cx('bg-ff-panel py-1 text-center font-mono text-10 leading-tight', s.playoff ? 'text-ff-accent' : s.opp ? 'text-ff-text2' : 'text-ff-muted')}
                      title={s.playoff ? `Week ${s.week}, fantasy playoffs` : `Week ${s.week}`}
                    >
                      <span className="block text-8.5 text-ff-muted">{s.week}</span>
                      {s.opp ?? 'BYE'}
                    </span>
                  ))}
                  {Array.from({ length: ctx.schedule.length > 7 ? (7 - (Math.min(14, ctx.schedule.length) % 7)) % 7 : 0 }, (_, i) => (
                    <span key={`pad-${i}`} aria-hidden className="bg-ff-panel" />
                  ))}
                </div>
              </SheetSection>
            )}

            {data.market?.byId[id] && (
              <section className="border-t border-ff-line px-4 py-3">
                <LinesBlock id={id} />
              </section>
            )}
          </SheetBody>
          {tradable && (
            <SheetFooter className="flex items-center justify-end gap-3">
              <button type="button" onClick={tradeFor} {...aquaSound} className="ff-aqua ff-aqua-fab h-ctl-lg! max-md:w-full md:text-13!">
                <TradeIcon size={14} />
                {tradeForLabel(p.pos)}
              </button>
            </SheetFooter>
          )}
        </>
    </SheetContent>
  )
}

export default PlayerSheet
