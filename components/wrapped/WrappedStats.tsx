"use client";

// Cashford Wrapped — the full stats page: one scrollable page per member with everything the
// engine computed, grouped into eight sections. Follows the app's normal light/dark theme.
//
// Filters (member, competition, month) are client state mirrored into the query string. The core
// aggregate tiles and the form / net charts honour them through the engine's own breakdowns
// (person.totals.byMonth / byCompetition / byCompetitionMonth); every stat that only exists for the
// whole year stays visible and carries a small "whole year" marker while a filter is active — a
// filtered value is never faked.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { PersonWrapped, RoomWrapped, PickRef, FixtureRef, RateBlock, RunRef } from "@/lib/wrapped-view";
import {
  competitionOptions,
  filteredAgg,
  filteredFormSeries,
  filteredMonthlyNet,
  isFiltered,
  memberRefs,
  moneyFlows,
  raceSeries,
  rivalLines,
  scorelineGrid,
  statsSearchString,
  type CompetitionFilter,
  type MemberRef,
  type StatsFilter,
} from "@/lib/wrapped-cards";
import { WRAPPED_COPY, WRAPPED_STATS_COPY, wrappedFmt } from "@/lib/wrapped-copy";
import {
  AgreementMatrix,
  BodyClock,
  CompareBars,
  FormLines,
  Measured,
  MoneyTriangle,
  NetBars,
  RaceLines,
  ScorelineGridChart,
  memberColor,
  memberLabel,
} from "./WrappedCharts";

const S = WRAPPED_STATS_COPY;
const C = WRAPPED_COPY;

// ── building blocks ─────────────────────────────────────────────────────────────────────────

function WholeYear({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span className="shrink-0 rounded-pill border border-cs2-line px-2 py-[3px] text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-cs2-ink-3">
      {S.wholeYear}
    </span>
  );
}

function Card({
  title,
  wholeYear = false,
  children,
  wide = false,
}: {
  title: string;
  wholeYear?: boolean;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <section className={`min-w-0 rounded-cs2-md border border-cs2-line bg-cs2-paper p-4 ${wide ? "md:col-span-2" : ""}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <h3 className="text-[13.5px] font-extrabold tracking-[-0.01em] text-cs2-ink">{title}</h3>
        <WholeYear show={wholeYear} />
      </div>
      {children}
    </section>
  );
}

function Row({ label, value, tone = "ink" }: { label: ReactNode; value: ReactNode; tone?: "green" | "red" | "ink" }) {
  const color = tone === "green" ? "text-cs2-green" : tone === "red" ? "text-cs2-red" : "text-cs2-ink";
  // numbers in Geist Mono; a value that reads as a phrase stays in the text face
  const mono = typeof value === "number" || (typeof value === "string" && !/[A-Za-z]{3,}/.test(value));
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-cs2-line-2 py-2 first:border-t-0 first:pt-0 last:pb-0">
      <span className="min-w-[38%] flex-1 text-[12.5px] font-semibold text-cs2-ink-2">{label}</span>
      <span className={`min-w-0 text-right text-[12.5px] font-bold tabular ${mono ? "font-mono" : ""} ${color}`}>{value}</span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="mb-3 text-[19px] font-extrabold tracking-[-0.025em] text-cs2-ink">{title}</h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}

function Tile({ label, value, tone = "ink" }: { label: string; value: string; tone?: "green" | "red" | "ink" }) {
  const color = tone === "green" ? "text-cs2-green" : tone === "red" ? "text-cs2-red" : "text-cs2-ink";
  return (
    <div className="min-w-0 rounded-cs2-sm border border-cs2-line bg-cs2-paper px-3 py-3">
      <div className="truncate text-[11px] font-semibold text-cs2-ink-3">{label}</div>
      <div className={`mt-1.5 truncate font-mono text-[16px] font-bold leading-none tracking-[-0.04em] tabular sm:text-[19px] ${color}`}>{value}</div>
    </div>
  );
}

function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: ReactNode; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`cf-press shrink-0 rounded-pill border px-3 py-1.5 text-[12px] font-bold ${
        active ? "border-cs2-ink bg-cs2-ink text-cs2-paper" : "border-cs2-line bg-cs2-paper text-cs2-ink-2"
      }`}
    >
      {color ? (
        <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: color }} />
      ) : null}
      {children}
    </button>
  );
}

const tone = (n: number): "green" | "red" | "ink" => (n > 0 ? "green" : n < 0 ? "red" : "ink");

function fixtureText(f: FixtureRef): string {
  return f.ftHome != null && f.ftAway != null
    ? C.calledIt.fixture(f.homeShort, f.ftHome, f.ftAway, f.awayShort)
    : `${f.homeShort} ${f.awayShort}`;
}

function rateBlock(r: RateBlock | null): string | null {
  return r && r.pointsPerPick != null ? S.drama.rateValue(wrappedFmt.ppp(r.pointsPerPick), r.graded) : null;
}

// ── page ────────────────────────────────────────────────────────────────────────────────────

export function WrappedStats({
  people,
  room,
  viewerId,
  initialMemberId,
  initialFilter,
  storyHrefs,
}: {
  people: Record<string, PersonWrapped>;
  room: RoomWrapped;
  viewerId: string;
  initialMemberId: string;
  initialFilter: StatsFilter;
  /** Story link per member id (absent: no back link for that member). */
  storyHrefs: Record<string, string>;
}) {
  const [memberId, setMemberId] = useState(people[initialMemberId] ? initialMemberId : viewerId);
  const [filter, setFilter] = useState<StatsFilter>(initialFilter);

  useEffect(() => {
    try {
      const qs = statsSearchString(memberId === viewerId ? null : memberId, filter);
      const url = `${window.location.pathname}${qs}${window.location.hash}`;
      window.history.replaceState(null, "", url);
    } catch {
      // history can be unavailable in a sandboxed preview; the filters still apply
    }
  }, [memberId, filter, viewerId]);

  const person = people[memberId];
  const members = useMemo(() => memberRefs(room, memberId), [room, memberId]);
  const tz = room.timeZone;
  const filtered = isFiltered(filter);
  const agg = useMemo(() => filteredAgg(person.totals, room, filter), [person, room, filter]);
  const form = useMemo(() => filteredFormSeries(people, room, memberId, filter.competition), [people, room, memberId, filter.competition]);
  const net = useMemo(() => filteredMonthlyNet(person, room, filter.competition), [person, room, filter.competition]);
  const race = useMemo(() => raceSeries(room, memberId), [room, memberId]);
  const rivals = useMemo(() => rivalLines(room, memberId), [room, memberId]);
  const flows = useMemo(() => moneyFlows(room, memberId), [room, memberId]);
  const grid = useMemo(() => scorelineGrid(person, 5), [person]);
  const comps = competitionOptions(room);
  const story = storyHrefs[memberId] ?? null;
  const date = (iso: string) => wrappedFmt.date(iso, tz);
  const run = (r: RunRef | null) => (r ? S.arc.run(r.length, date(r.fromAt), date(r.toAt)) : null);

  const { arc, dna, odds, teams, drama, money, habits } = person;
  const bodyClock = habits.bodyClock;
  const W = filtered; // whole-year marker shows only while a filter is active

  return (
    <main className="min-h-screen bg-cs2-canvas pb-16 text-cs2-ink">
      <header className="border-b border-cs2-line-2 bg-cs2-paper">
        <div className="mx-auto flex max-w-[1080px] items-center gap-3 px-4 py-3">
          {story ? (
            <a
              href={story}
              className="cf-press flex h-9 items-center gap-1.5 rounded-pill border border-cs2-line px-3 text-[12px] font-bold text-cs2-ink-2"
            >
              <span aria-hidden="true" className="font-mono">
                ←
              </span>
              <span>{C.toStory}</span>
            </a>
          ) : null}
          <div className="min-w-0 flex-1 text-right">
            <h1 className="truncate text-[17px] font-extrabold leading-[1.1] tracking-[-0.02em]">{S.title(room.year)}</h1>
            <p className="truncate text-[11px] font-semibold text-cs2-ink-3">{S.sub(room.leagueName)}</p>
          </div>
        </div>
      </header>

      <div className="sticky top-0 z-10 border-b border-cs2-line-2 bg-cs2-canvas/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-2 px-4 py-2.5 lg:flex-row lg:items-center lg:gap-5">
          <div role="group" aria-label={S.member} className="flex gap-1.5 overflow-x-auto">
            {memberRefs(room, viewerId).map((m) => (
              <Chip
                key={m.userId}
                active={m.userId === memberId}
                onClick={() => setMemberId(m.userId)}
                color={memberColor(members.find((x) => x.userId === m.userId) ?? m, members)}
              >
                {m.name}
              </Chip>
            ))}
          </div>
          <div role="group" aria-label={S.competition} className="flex gap-1.5 overflow-x-auto">
            {(["all", ...comps] as CompetitionFilter[]).map((c) => (
              <Chip key={c} active={filter.competition === c} onClick={() => setFilter((f) => ({ ...f, competition: c }))}>
                {c === "all" ? S.allCompetitions : C.competition[c]}
              </Chip>
            ))}
          </div>
          <div role="group" aria-label={S.month} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:px-0">
            {["all", ...room.months].map((m) => (
              <Chip key={m} active={filter.month === m} onClick={() => setFilter((f) => ({ ...f, month: m }))}>
                {m === "all" ? S.all : wrappedFmt.monthShort(m)}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1080px] px-4">
        <div className="mt-5 flex items-baseline justify-between gap-3">
          <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{person.name}</h2>
          <p className="text-right text-[12px] font-semibold text-cs2-ink-3">
            {S.filterNote(filter.competition, filter.month === "all" ? null : filter.month)}
          </p>
        </div>

        {agg.picks === 0 && agg.rounds === 0 ? (
          <p className="mt-3 rounded-cs2-sm border border-cs2-line bg-cs2-paper px-3 py-3 text-[13px] text-cs2-ink-2">{S.noData}</p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2 lg:grid-cols-5" data-testid="wrapped-tiles">
            <Tile label={S.tiles.picks} value={wrappedFmt.num(agg.picks)} />
            <Tile label={S.tiles.points} value={wrappedFmt.num(agg.points)} />
            <Tile label={S.tiles.ppp} value={agg.pointsPerPick != null ? wrappedFmt.ppp(agg.pointsPerPick) : S.thin} />
            <Tile label={S.tiles.resultRate} value={agg.resultRate != null ? wrappedFmt.pct(agg.resultRate) : S.thin} />
            <Tile label={S.tiles.exactRate} value={agg.exactRate != null ? wrappedFmt.pct(agg.exactRate) : S.thin} />
            <Tile label={S.tiles.exacts} value={wrappedFmt.num(agg.exacts)} />
            <Tile label={S.tiles.goals} value={S.tiles.goalsValue(agg.goalsPredicted, agg.goalsScored)} />
            <Tile label={S.tiles.rounds} value={wrappedFmt.num(agg.rounds)} />
            <Tile label={S.tiles.net} value={wrappedFmt.money(agg.netInr)} tone={tone(agg.netInr)} />
          </div>
        )}

        {/* ── Arc of the year ── */}
        <Section title={S.sections.arc}>
          <Card title={S.charts.form} wide>
            <Measured>
              {(w) => (
                <FormLines
                  series={form}
                  months={room.months}
                  members={members}
                  animate={false}
                  width={w}
                  height={w > 500 ? 230 : 180}
                  highlightMonth={filter.month === "all" ? null : filter.month}
                  ariaLabel={C.sharp.formAria(form.map((s) => memberLabel(s)).join(", "))}
                />
              )}
            </Measured>
          </Card>
          <Card title={S.charts.net}>
            <Measured>
              {(w) => (
                <NetBars
                  months={net}
                  highlight={filter.month === "all" ? null : filter.month}
                  animate={false}
                  width={w}
                  height={180}
                  ariaLabel={C.bottomLine.barsAria(
                    net.map((x) => `${wrappedFmt.monthShort(x.month)} ${wrappedFmt.money(x.netInr)}`).join(", "),
                  )}
                />
              )}
            </Measured>
          </Card>
          {room.race.steps.length > 1 ? (
            <Card title={S.charts.race} wholeYear={W} wide>
              <Measured>
                {(w) => (
                  <RaceLines
                    series={race.series}
                    markers={race.markers}
                    months={room.months}
                    animate={false}
                    width={w}
                    height={w > 500 ? 250 : 200}
                    ariaLabel={C.race.chartAria(race.series.map((s) => `${memberLabel(s)} ${wrappedFmt.money(s.final)}`).join(", "))}
                  />
                )}
              </Measured>
              <div className="mt-2">
                <Row label={C.race.leadChangesLabel} value={room.race.leadChanges} />
                {room.race.lastLeadChangeAt ? <Row label={C.race.lastChange} value={date(room.race.lastLeadChangeAt)} /> : null}
              </div>
            </Card>
          ) : null}
          <Card title={S.cards.highs} wholeYear={W}>
            <Row label={S.arc.daysOnTop} value={arc.daysOnTop} />
            {arc.peak ? (
              <Row label={S.arc.peak} value={`${wrappedFmt.money(arc.peak.netInr)} · ${date(arc.peak.at)}`} tone={tone(arc.peak.netInr)} />
            ) : null}
            {arc.trough ? (
              <Row
                label={S.arc.trough}
                value={`${wrappedFmt.money(arc.trough.netInr)} · ${date(arc.trough.at)}`}
                tone={tone(arc.trough.netInr)}
              />
            ) : null}
            {arc.biggestComeback ? (
              <Row
                label={S.arc.comeback}
                value={S.arc.comebackValue(
                  wrappedFmt.money(arc.biggestComeback.gainInr),
                  date(arc.biggestComeback.from.at),
                  date(arc.biggestComeback.to.at),
                )}
              />
            ) : null}
            {arc.halves && arc.halves.first.pointsPerPick != null && arc.halves.second.pointsPerPick != null ? (
              <Row
                label={S.arc.halves}
                value={S.arc.halvesValue(wrappedFmt.ppp(arc.halves.first.pointsPerPick), wrappedFmt.ppp(arc.halves.second.pointsPerPick))}
              />
            ) : null}
          </Card>
          {arc.runs.longestResultStreak || arc.runs.longestDrought || arc.runs.longestExactGap || arc.runs.mostRoundsWonInRow ? (
            <Card title={S.cards.runs} wholeYear={W}>
              {arc.runs.longestResultStreak ? <Row label={S.arc.resultStreak} value={run(arc.runs.longestResultStreak)} /> : null}
              {arc.runs.longestDrought ? <Row label={S.arc.drought} value={run(arc.runs.longestDrought)} /> : null}
              {arc.runs.longestExactGap ? <Row label={S.arc.exactGap} value={run(arc.runs.longestExactGap)} /> : null}
              {arc.runs.mostRoundsWonInRow ? <Row label={S.arc.roundsWon} value={run(arc.runs.mostRoundsWonInRow)} /> : null}
            </Card>
          ) : null}
          {Object.values(arc.competitionSelf).some((c) => c && c.pointsPerPick != null) ? (
            <Card title={S.cards.selves} wholeYear={W}>
              {room.competitions.map((c) => {
                const self = arc.competitionSelf[c.competitionId];
                if (!self || self.pointsPerPick == null) return null;
                return (
                  <Row
                    key={c.competitionId}
                    label={C.sharp.selfLabel(c.format === "cup" ? "cup" : "league")}
                    value={C.sharp.selfValue(wrappedFmt.ppp(self.pointsPerPick), self.graded)}
                  />
                );
              })}
            </Card>
          ) : null}
        </Section>

        {/* ── Prediction DNA ── */}
        <Section title={S.sections.dna}>
          {grid.total > 0 ? (
            <Card title={S.charts.fingerprint} wholeYear={W}>
              <div className="flex flex-col items-start gap-3 sm:flex-row">
                <div className="w-full max-w-[240px]">
                  <ScorelineGridChart size={grid.size} cells={grid.cells} max={grid.max} highlight={dna.mostCalled} />
                </div>
                <div className="text-[11px] leading-[1.5] text-cs2-ink-3">
                  <p>
                    <span aria-hidden="true">↓ </span>
                    {C.signature.gridHome}
                  </p>
                  <p>
                    <span aria-hidden="true">→ </span>
                    {C.signature.gridAway}
                  </p>
                  <p className="mt-2">{S.charts.fingerprintNote}</p>
                  {grid.outside > 0 ? <p className="mt-2">{C.signature.gridOutside(grid.outside)}</p> : null}
                </div>
              </div>
            </Card>
          ) : null}
          <Card title={S.cards.scorelines} wholeYear={W}>
            {dna.mostCalled ? (
              <Row
                label={S.dna.mostCalled}
                value={S.dna.mostCalledValue(
                  wrappedFmt.score(dna.mostCalled.home, dna.mostCalled.away),
                  dna.mostCalled.called,
                  dna.mostCalled.hits,
                )}
              />
            ) : null}
            {dna.wastedFavourite ? (
              <Row
                label={S.dna.wasted}
                value={S.dna.wastedValue(
                  wrappedFmt.score(dna.wastedFavourite.home, dna.wastedFavourite.away),
                  dna.wastedFavourite.called,
                  dna.wastedFavourite.hits,
                )}
              />
            ) : null}
            {dna.bestReturning ? (
              <Row
                label={S.dna.bestReturning}
                value={S.dna.bestReturningValue(
                  wrappedFmt.score(dna.bestReturning.home, dna.bestReturning.away),
                  wrappedFmt.ppp(dna.bestReturning.pointsPerCall),
                )}
              />
            ) : null}
            <Row label={S.dna.range} value={dna.range} />
            <Row label={S.dna.rightMargin} value={dna.rightMarginWrongScore} />
            <Row label={S.dna.oneGoalAway} value={dna.oneGoalAway} />
          </Card>
          <Card title={S.cards.tendencies} wholeYear={W}>
            {dna.drawCourage ? (
              <Row
                label={S.dna.drawCourage}
                value={`${wrappedFmt.pct(dna.drawCourage.drawPickRate)} · ${wrappedFmt.pct(dna.drawCourage.actualDrawRate)}`}
              />
            ) : null}
            {dna.homeLean ? (
              <>
                <Row
                  label={S.dna.homeLean}
                  value={S.dna.triple(
                    wrappedFmt.pct(dna.homeLean.pick.home),
                    wrappedFmt.pct(dna.homeLean.pick.draw),
                    wrappedFmt.pct(dna.homeLean.pick.away),
                  )}
                />
                <Row
                  label=""
                  value={S.dna.triple(
                    wrappedFmt.pct(dna.homeLean.actual.home),
                    wrappedFmt.pct(dna.homeLean.actual.draw),
                    wrappedFmt.pct(dna.homeLean.actual.away),
                  )}
                />
              </>
            ) : null}
            {dna.cleanSheetBelief ? (
              <Row
                label={S.dna.cleanSheets}
                value={S.dna.cleanSheetsValue(dna.cleanSheetBelief.zeroHeld, dna.cleanSheetBelief.zeroSides)}
              />
            ) : null}
            {dna.halfRight ? (
              <Row
                label={S.dna.halfRight}
                value={`${wrappedFmt.pct(dna.halfRight.homeGoalsRate)} · ${wrappedFmt.pct(dna.halfRight.awayGoalsRate)}`}
              />
            ) : null}
            {dna.goalOptimism ? (
              <Row
                label={C.signature.goals}
                value={C.signature.goalsValue(
                  wrappedFmt.oneDp(dna.goalOptimism.predictedPerPick),
                  wrappedFmt.oneDp(dna.goalOptimism.scoredPerPick),
                )}
              />
            ) : null}
          </Card>
          {dna.goalOptimism && dna.goalOptimism.byMonth.some((m) => m.predictedPerPick != null) ? (
            <Card title={S.dna.goalsByMonth} wholeYear={W}>
              {dna.goalOptimism.byMonth
                .filter((m) => m.predictedPerPick != null && m.scoredPerPick != null)
                .map((m) => (
                  <Row
                    key={m.month}
                    label={wrappedFmt.monthShort(m.month)}
                    value={`${wrappedFmt.oneDp(m.predictedPerPick!)} · ${wrappedFmt.oneDp(m.scoredPerPick!)}`}
                  />
                ))}
            </Card>
          ) : null}
        </Section>

        {/* ── Against the odds ── */}
        <Section title={S.sections.odds}>
          <Card title={S.cards.model} wholeYear={W}>
            {odds.botTest ? (
              <Row
                label={S.odds.bot}
                value={S.odds.botValue(odds.botTest.personPoints, odds.botTest.botPoints, odds.botTest.fixtures)}
                tone={tone(odds.botTest.margin)}
              />
            ) : null}
            {odds.favouriteFollower ? (
              <>
                <Row
                  label={S.odds.favourite}
                  value={S.odds.favouriteValue(
                    wrappedFmt.pct(odds.favouriteFollower.rate),
                    odds.favouriteFollower.withFavourite.hitRate != null
                      ? wrappedFmt.pct(odds.favouriteFollower.withFavourite.hitRate)
                      : S.thin,
                  )}
                />
                <Row
                  label={S.odds.against}
                  value={S.odds.againstValue(
                    odds.favouriteFollower.againstFavourite.picks,
                    odds.favouriteFollower.againstFavourite.hitRate != null
                      ? wrappedFmt.pct(odds.favouriteFollower.againstFavourite.hitRate)
                      : S.thin,
                  )}
                />
              </>
            ) : null}
            {odds.boldness ? <Row label={S.odds.boldness} value={wrappedFmt.pct(odds.boldness.meanProbability)} /> : null}
            {!odds.botTest && !odds.favouriteFollower && !odds.boldness ? <p className="text-[12.5px] text-cs2-ink-3">{S.thin}</p> : null}
          </Card>
          <Card title={S.cards.upsets} wholeYear={W}>
            {odds.bestUpset ? (
              <Row
                label={S.odds.bestUpset}
                value={S.odds.upsetValue(fixtureText(odds.bestUpset.pick.fixture), wrappedFmt.pct(odds.bestUpset.probability))}
              />
            ) : null}
            <Row label={S.odds.upsets} value={odds.upsetsCalled} />
            {odds.robbedByFinishing ? (
              <Row label={S.odds.robbed} value={S.odds.robbedValue(odds.robbedByFinishing.count, odds.robbedByFinishing.eligible)} />
            ) : null}
            {room.shock ? (
              <Row
                label={S.odds.shock}
                value={S.odds.upsetValue(fixtureText(room.shock.fixture), wrappedFmt.pct(room.shock.probability))}
              />
            ) : null}
          </Card>
          {room.botTest ? (
            <Card title={S.cards.botRoom} wholeYear={W}>
              <CompareBars
                rows={members.map((m) => ({ ...m, value: room.botTest!.perMember[m.userId]?.margin ?? null }))}
                members={members}
                format={(v) => `${v > 0 ? "+" : ""}${v}`}
                thinLabel={S.thin}
              />
            </Card>
          ) : null}
        </Section>

        {/* ── Teams ── */}
        {teams.bestRead || teams.worstRead || teams.blindFaith || teams.neverBelieved || teams.moneyNation || teams.clubBias ? (
          <Section title={S.sections.teams}>
            <Card title={S.cards.reads} wholeYear={W}>
              {teams.bestRead ? (
                <Row
                  label={`${S.teams.bestRead} · ${teams.bestRead.name}`}
                  value={C.teams.readValue(wrappedFmt.ppp(teams.bestRead.pointsPerPick), teams.bestRead.picks)}
                />
              ) : null}
              {teams.worstRead ? (
                <Row
                  label={`${S.teams.worstRead} · ${teams.worstRead.name}`}
                  value={C.teams.readValue(wrappedFmt.ppp(teams.worstRead.pointsPerPick), teams.worstRead.picks)}
                />
              ) : null}
              {teams.moneyNation ? (
                <Row
                  label={`${S.teams.moneyNation} · ${teams.moneyNation.name}`}
                  value={C.teams.moneyNationValue(wrappedFmt.money(teams.moneyNation.netInr), teams.moneyNation.rounds)}
                  tone={tone(teams.moneyNation.netInr)}
                />
              ) : null}
            </Card>
            {teams.blindFaith || teams.neverBelieved || teams.clubBias ? (
              <Card title={S.cards.loyalties} wholeYear={W}>
                {teams.blindFaith ? (
                  <Row
                    label={`${S.teams.blindFaith} · ${teams.blindFaith.name}`}
                    value={C.teams.blindFaithValue(teams.blindFaith.pickedToWin, teams.blindFaith.won)}
                  />
                ) : null}
                {teams.neverBelieved ? (
                  <Row
                    label={`${S.teams.neverBelieved} · ${teams.neverBelieved.name}`}
                    value={C.teams.neverBelievedValue(teams.neverBelieved.doubtedWins)}
                  />
                ) : null}
                {teams.clubBias ? (
                  <>
                    <Row
                      label={`${S.teams.clubBias} · ${teams.clubBias.team.name}`}
                      value={`${wrappedFmt.ppp(teams.clubBias.predictedPointsPerMatch)} · ${wrappedFmt.ppp(teams.clubBias.actualPointsPerMatch)}`}
                    />
                    {teams.clubBias.pointsPerPickElsewhere != null ? (
                      <p className="mt-1 text-[12px] text-cs2-ink-3">
                        {C.teams.clubBiasSplit(
                          wrappedFmt.ppp(teams.clubBias.pointsPerPickClub),
                          wrappedFmt.ppp(teams.clubBias.pointsPerPickElsewhere),
                        )}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </Card>
            ) : null}
          </Section>
        ) : null}

        {/* ── The three of you ── */}
        <Section title={S.sections.room}>
          {flows.length ? (
            <Card title={S.charts.triangle} wholeYear={W}>
              <div className="mx-auto max-w-[360px]">
                <MoneyTriangle
                  members={members}
                  flows={flows}
                  animate={false}
                  ariaLabel={C.rivals.flowsAria(
                    flows.map((f) => C.rivals.flow(memberLabel(f.from), memberLabel(f.to), wrappedFmt.amount(f.amountInr))).join(". "),
                  )}
                />
              </div>
            </Card>
          ) : null}
          {room.agreement.length ? (
            <Card title={S.charts.agreement} wholeYear={W}>
              <AgreementMatrix members={members} pairs={room.agreement} thinLabel="—" />
              <p className="mt-2 text-[11px] text-cs2-ink-3">{S.charts.agreementNote}</p>
            </Card>
          ) : null}
          <Card title={S.cards.headToHead} wholeYear={W}>
            {rivals.map((r) => (
              <Row key={r.userId} label={`${S.room.h2h} · ${r.name}`} value={C.rivals.monthsWonValue(r.monthsWonSelf, r.monthsWonThem)} />
            ))}
            {rivals.map((r) =>
              r.netWithSelf != null ? (
                <Row
                  key={`n${r.userId}`}
                  label={`${C.rivals.netWithYou} · ${r.name}`}
                  value={wrappedFmt.money(r.netWithSelf)}
                  tone={tone(r.netWithSelf)}
                />
              ) : null,
            )}
          </Card>
          <Card title={S.cards.solo} wholeYear={W}>
            {room.soloCalls[memberId] ? (
              <>
                <Row label={S.room.soloRight} value={room.soloCalls[memberId].onlyRight} />
                <Row label={S.room.soloWrong} value={room.soloCalls[memberId].onlyWrong} />
                <Row label={S.room.soleWinner} value={wrappedFmt.amount(room.soloCalls[memberId].soleWinnerCupInr)} />
              </>
            ) : null}
            {room.consensus.fixtures > 0 ? (
              <Row label={S.room.consensus} value={S.room.consensusValue(room.consensus.correct, room.consensus.fixtures)} />
            ) : null}
            <Row
              label={S.room.photoFinishes}
              value={S.room.photoValue(
                room.photoFinishes.tiebreak.length,
                room.photoFinishes.split.length,
                room.photoFinishes.byOnePoint.length,
              )}
            />
          </Card>
        </Section>

        {/* ── Drama ── */}
        <Section title={S.sections.drama}>
          <Card title={S.cards.late} wholeYear={W}>
            {drama.rightAtHalfTime ? (
              <Row
                label={S.drama.rightAtHalfTime}
                value={S.drama.rightAtHalfTimeValue(drama.rightAtHalfTime.count, drama.rightAtHalfTime.eligible)}
              />
            ) : null}
            {drama.latestHeartbreak ? (
              <Row
                label={S.drama.latest}
                value={S.drama.moment(
                  drama.latestHeartbreak.scorer,
                  drama.latestHeartbreak.minute,
                  fixtureText(drama.latestHeartbreak.pick.fixture),
                )}
              />
            ) : null}
            {drama.savedByTheBell ? (
              <Row
                label={S.drama.saved}
                value={S.drama.moment(
                  drama.savedByTheBell.scorer,
                  drama.savedByTheBell.minute,
                  fixtureText(drama.savedByTheBell.pick.fixture),
                )}
              />
            ) : null}
            {!drama.rightAtHalfTime && !drama.latestHeartbreak && !drama.savedByTheBell ? (
              <p className="text-[12.5px] text-cs2-ink-3">{S.thin}</p>
            ) : null}
          </Card>
          {rateBlock(drama.ninetyMinutesOnly) || drama.goalFest ? (
            <Card title={S.cards.gameType} wholeYear={W}>
              {rateBlock(drama.ninetyMinutesOnly) ? <Row label={S.drama.ninety} value={rateBlock(drama.ninetyMinutesOnly)} /> : null}
              {drama.goalFest && rateBlock(drama.goalFest.fest) ? (
                <Row label={S.drama.fest} value={rateBlock(drama.goalFest.fest)} />
              ) : null}
              {drama.goalFest && rateBlock(drama.goalFest.bore) ? (
                <Row label={S.drama.bore} value={rateBlock(drama.goalFest.bore)} />
              ) : null}
            </Card>
          ) : null}
          {drama.rightAtHalfTime && drama.rightAtHalfTime.examples.length ? (
            <Card title={S.drama.rightAtHalfTime} wholeYear={W}>
              {drama.rightAtHalfTime.examples.map((p: PickRef) => (
                <Row key={p.fixture.fixtureId} label={fixtureText(p.fixture)} value={wrappedFmt.score(p.predHome, p.predAway)} />
              ))}
            </Card>
          ) : null}
        </Section>

        {/* ── Money ── */}
        <Section title={S.sections.money}>
          <Card title={S.cards.ledger} wholeYear={W}>
            <Row label={S.tiles.net} value={wrappedFmt.money(money.netInr)} tone={tone(money.netInr)} />
            <Row label={S.money.staked} value={wrappedFmt.amount(money.stakedInr)} />
            {money.returnOnStake != null ? (
              <Row label={S.money.returnOnStake} value={wrappedFmt.signedPct(money.returnOnStake)} tone={tone(money.returnOnStake)} />
            ) : null}
            {money.bestRound ? (
              <Row label={S.money.bestRound} value={roundLabel(money.bestRound, date)} tone={tone(money.bestRound.netInr)} />
            ) : null}
            {money.worstRound ? (
              <Row label={S.money.worstRound} value={roundLabel(money.worstRound, date)} tone={tone(money.worstRound.netInr)} />
            ) : null}
          </Card>
          <Card title={S.cards.pots} wholeYear={W}>
            {money.potRecord ? (
              <>
                <Row label={S.money.pots} value={S.money.potsValue(money.potRecord.won, money.potRecord.entered)} />
                {money.potRecord.biggestPotWon ? (
                  <Row
                    label={S.money.biggestPot}
                    value={`${money.potRecord.biggestPotWon.gwNumber != null ? S.money.gameweek(money.potRecord.biggestPotWon.gwNumber) : ""} · ${wrappedFmt.amount(money.potRecord.biggestPotWon.potInr)}`}
                  />
                ) : null}
              </>
            ) : null}
            <Row label={S.money.paid} value={S.money.settleValue(wrappedFmt.amount(money.settling.paidInr), money.settling.paidCount)} />
            <Row
              label={S.money.received}
              value={S.money.settleValue(wrappedFmt.amount(money.settling.receivedInr), money.settling.receivedCount)}
            />
            {money.settling.medianConfirmHours != null ? (
              <Row label={S.money.confirm} value={S.money.hours(money.settling.medianConfirmHours)} />
            ) : null}
          </Card>
        </Section>

        {/* ── Habits ── */}
        <Section title={S.sections.habits}>
          {bodyClock ? (
            <Card title={S.charts.bodyClock} wholeYear={W}>
              <Measured>
                {(w) => (
                  <BodyClock
                    hours={bodyClock.hours}
                    peakHour={bodyClock.peakHour}
                    animate={false}
                    width={w}
                    height={110}
                    ariaLabel={C.habits.bodyClockAria(C.habits.bodyClockPeak(wrappedFmt.hour(bodyClock.peakHour)))}
                  />
                )}
              </Measured>
              <p className="mt-2 text-[12px] font-semibold text-cs2-ink-2">{C.habits.bodyClockPeak(wrappedFmt.hour(bodyClock.peakHour))}</p>
            </Card>
          ) : null}
          <Card title={S.cards.clock} wholeYear={W}>
            {habits.deadline ? (
              <Row
                label={S.habits.deadline}
                value={S.habits.deadlineValue(
                  C.habits.bucket[habits.deadline.bucket],
                  wrappedFmt.duration(habits.deadline.medianMinutesBeforeLock),
                )}
              />
            ) : null}
            {room.competitions.map((c) => {
              const a = habits.attendance.byCompetition[c.competitionId];
              if (!a || a.available === 0) return null;
              return (
                <Row
                  key={c.competitionId}
                  label={C.habits.attendance(C.competition[c.format === "cup" ? "cup" : "league"])}
                  value={C.habits.attendanceValue(a.entered, a.available)}
                />
              );
            })}
            {habits.attendance.longestRun ? <Row label={S.habits.longestRun} value={run(habits.attendance.longestRun)} /> : null}
            {habits.secondGuesser ? (
              <Row
                label={S.habits.secondGuesser}
                value={S.habits.secondGuesserValue(habits.secondGuesser.changed, habits.secondGuesser.cupPicks)}
              />
            ) : null}
          </Card>
          <Card title={S.habits.byBand} wholeYear={W}>
            {habits.kickoffSlots.byBand.map((b) => (
              <Row
                key={b.band}
                label={C.habits.bands[b.band] ?? b.band}
                value={b.pointsPerPick != null ? `${wrappedFmt.ppp(b.pointsPerPick)} · ${b.graded}` : S.thin}
              />
            ))}
          </Card>
          <Card title={S.habits.byWeekday} wholeYear={W}>
            {habits.kickoffSlots.byWeekday.map((d) => (
              <Row
                key={d.weekday}
                label={C.habits.weekday(d.weekday)}
                value={d.pointsPerPick != null ? `${wrappedFmt.ppp(d.pointsPerPick)} · ${d.graded}` : S.thin}
              />
            ))}
          </Card>
        </Section>
      </div>
    </main>
  );
}

function roundLabel(
  r: { kind: "match" | "gameweek"; gwNumber: number | null; playedAt: string; fixture: FixtureRef | null; netInr: number },
  date: (iso: string) => string,
): string {
  const what =
    r.kind === "gameweek" && r.gwNumber != null ? S.money.gameweek(r.gwNumber) : r.fixture ? fixtureText(r.fixture) : date(r.playedAt);
  return `${wrappedFmt.money(r.netInr)} · ${what}`;
}
