"use client";

// Cashford Wrapped — the twelve story card bodies. Dumb by design: every "what does this card
// show" decision is made in lib/wrapped-cards.ts (the same view models the share images use) and
// every string comes from lib/wrapped-copy.ts. A sub-stat that is null is simply left out.

import type { ReactNode } from "react";
import { CountUp } from "@/components/motion";
import type {
  AwardsCard,
  BotCard,
  BottomLineCard,
  CalledItCard,
  HabitsCard,
  HeartbreakCard,
  MemberRef,
  OpenerCard,
  RaceCard,
  RivalsCard,
  SharpCard,
  SignatureCard,
  TeamsCard,
  WrappedCardKey,
  WrappedCardModels,
} from "@/lib/wrapped-cards";
import type { FixtureRef, PickRef } from "@/lib/wrapped-view";
import { WRAPPED_COPY, wrappedFmt } from "@/lib/wrapped-copy";
import {
  BodyClock,
  CompareBars,
  FormLines,
  MoneyTriangle,
  NetBars,
  RaceLines,
  ScorelineGridChart,
  memberColor,
  memberLabel,
} from "./WrappedCharts";

export type CardCtx = { timeZone: string; members: MemberRef[]; months: string[]; year: number };

const C = WRAPPED_COPY;

// ── building blocks ─────────────────────────────────────────────────────────────────────────

export function CardHeading({ id, title, headline, sub }: { id: string; title: string; headline: ReactNode; sub?: ReactNode }) {
  return (
    <header>
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-cs2-green">{title}</p>
      <h2 id={id} tabIndex={-1} className="mt-2 text-[27px] font-extrabold leading-[1.08] tracking-[-0.03em] text-cs2-ink outline-none">
        {headline}
      </h2>
      {sub ? <p className="mt-2 text-[13.5px] font-medium leading-[1.4] text-cs2-ink-2">{sub}</p> : null}
    </header>
  );
}

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-cs2-md border border-cs2-line bg-cs2-paper p-3.5 ${className}`}>{children}</div>;
}

function PanelHead({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-cs2-ink-3">{children}</p>;
}

function Stat({ value, label, tone = "ink" }: { value: ReactNode; label: string; tone?: "ink" | "green" | "red" }) {
  const color = tone === "green" ? "text-cs2-green" : tone === "red" ? "text-cs2-red" : "text-cs2-ink";
  return (
    <div className="min-w-0">
      <div className={`font-mono text-[24px] font-bold leading-none tracking-[-0.04em] tabular ${color}`}>{value}</div>
      <div className="mt-1.5 text-[11.5px] font-semibold leading-[1.25] text-cs2-ink-3">{label}</div>
    </div>
  );
}

function Line({ label, value, mono = true }: { label: ReactNode; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-cs2-line-2 py-2 first:border-t-0 first:pt-0 last:pb-0">
      <span className="min-w-0 text-[12.5px] font-semibold text-cs2-ink-2">{label}</span>
      <span className={`shrink-0 text-right text-[13px] font-bold text-cs2-ink ${mono ? "font-mono tabular" : ""}`}>{value}</span>
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-[12.5px] font-medium leading-[1.45] text-cs2-ink-2">{children}</p>;
}

const toneOf = (n: number): "green" | "red" | "ink" => (n > 0 ? "green" : n < 0 ? "red" : "ink");

function fixtureLine(f: FixtureRef): string {
  return f.ftHome != null && f.ftAway != null
    ? C.calledIt.fixture(f.homeShort, f.ftHome, f.ftAway, f.awayShort)
    : `${f.homeShort} ${f.awayShort}`;
}

function finalScore(f: FixtureRef): string {
  return f.ftHome != null && f.ftAway != null ? wrappedFmt.score(f.ftHome, f.ftAway) : "";
}

// ── 1 · opener ──────────────────────────────────────────────────────────────────────────────

function Opener({ m, headingId }: { m: OpenerCard; headingId: string }) {
  return (
    <>
      <CardHeading
        id={headingId}
        title={C.titles.opener}
        headline={C.opener.headline(m.name, m.year)}
        sub={C.opener.sub(m.leagueName, m.competitions)}
      />
      <div className="mt-1">
        <div className="font-mono text-[76px] font-bold leading-none tracking-[-0.06em] text-cs2-green tabular">
          <CountUp value={m.exacts} />
        </div>
        <p className="mt-2 text-[14px] font-bold text-cs2-ink">{C.opener.exacts}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5">
        <Stat value={<CountUp value={m.picks} />} label={C.opener.picks} />
        <Stat value={<CountUp value={m.fixturesCovered} />} label={C.opener.fixtures} />
        <Stat value={<CountUp value={m.roundsEntered} />} label={C.opener.rounds} />
        <Stat value={<CountUp value={m.goalsPredicted} />} label={C.opener.goals} />
      </div>
      {m.bracket ? (
        <Panel>
          {m.bracket.totalDecided > 0 ? <Note>{C.opener.bracket(m.bracket.correctPicks, m.bracket.totalDecided)}</Note> : null}
          {m.bracket.championName ? <Note>{C.opener.champion(m.bracket.championName)}</Note> : null}
        </Panel>
      ) : null}
    </>
  );
}

// ── 2 · bottom line ─────────────────────────────────────────────────────────────────────────

function BottomLine({ m, headingId }: { m: BottomLineCard; headingId: string }) {
  return (
    <>
      <CardHeading id={headingId} title={C.titles["bottom-line"]} headline={C.bottomLine.headline(m.netInr)} />
      <div>
        <div
          className={`font-mono text-[60px] font-bold leading-none tracking-[-0.06em] tabular ${m.netInr > 0 ? "text-cs2-green" : m.netInr < 0 ? "text-cs2-red" : "text-cs2-ink"}`}
        >
          <CountUp value={m.netInr} kind="inr" />
        </div>
        <p className="mt-2 text-[13px] font-semibold text-cs2-ink-2">{C.bottomLine.rank(m.rankByNet, m.memberCount)}</p>
      </div>
      {m.split.length > 1 ? (
        <div className="grid grid-cols-2 gap-3">
          {m.split.map((x) => (
            <Panel key={x.competitionId}>
              <p className="text-[11.5px] font-bold text-cs2-ink-2">{C.competition[x.kind]}</p>
              <p
                className={`mt-1 font-mono text-[20px] font-bold tracking-[-0.04em] tabular ${x.netInr > 0 ? "text-cs2-green" : x.netInr < 0 ? "text-cs2-red" : "text-cs2-ink"}`}
              >
                {wrappedFmt.money(x.netInr)}
              </p>
              <p className="mt-0.5 text-[11px] text-cs2-ink-3">{C.bottomLine.rounds(x.rounds)}</p>
            </Panel>
          ))}
        </div>
      ) : null}
      <Panel>
        <PanelHead>{C.bottomLine.barsLabel}</PanelHead>
        <NetBars
          months={m.months}
          height={150}
          ariaLabel={C.bottomLine.barsAria(
            m.months.map((x) => `${wrappedFmt.monthShort(x.month)} ${wrappedFmt.money(x.netInr)}`).join(", "),
          )}
        />
        <div className="mt-2">
          {m.bestMonth ? (
            <Line
              label={C.bottomLine.bestMonth}
              value={`${wrappedFmt.monthShort(m.bestMonth.month)} · ${wrappedFmt.money(m.bestMonth.netInr)}`}
            />
          ) : null}
          {m.worstMonth ? (
            <Line
              label={C.bottomLine.worstMonth}
              value={`${wrappedFmt.monthShort(m.worstMonth.month)} · ${wrappedFmt.money(m.worstMonth.netInr)}`}
            />
          ) : null}
        </div>
      </Panel>
    </>
  );
}

// ── 3 · race ────────────────────────────────────────────────────────────────────────────────

function Race({ m, headingId, ctx }: { m: RaceCard; headingId: string; ctx: CardCtx }) {
  const leader = m.leaderNow ? (m.leaderNow.isSelf ? C.race.youLeadNow : C.race.leaderNow(m.leaderNow.name)) : C.race.tiedNow;
  const summary = m.series.map((s) => `${memberLabel(s)} ${wrappedFmt.money(s.final)}`).join(", ");
  return (
    <>
      <CardHeading id={headingId} title={C.titles.race} headline={C.race.headline(m.daysOnTop)} sub={leader} />
      <Panel className="px-2.5">
        <RaceLines series={m.series} markers={m.markers} months={ctx.months} ariaLabel={C.race.chartAria(summary)} />
      </Panel>
      <div className="grid grid-cols-3 gap-2">
        {m.daysOnTopByMember.map((d) => (
          <div key={d.userId} className="rounded-cs2-sm border border-cs2-line bg-cs2-paper px-2.5 py-2">
            <div className="truncate text-[11px] font-bold" style={{ color: memberColor(d, m.daysOnTopByMember) }}>
              {memberLabel(d)}
            </div>
            <div className="mt-1 font-mono text-[18px] font-bold tabular text-cs2-ink">
              <CountUp value={d.days} />
            </div>
          </div>
        ))}
      </div>
      <Panel>
        <Line label={C.race.leadChangesLabel} value={<CountUp value={m.leadChanges} />} />
        {m.lastLeadChangeAt ? (
          <Line label={C.race.lastChange} value={wrappedFmt.date(m.lastLeadChangeAt, ctx.timeZone)} />
        ) : (
          <Note>{C.race.noChange}</Note>
        )}
      </Panel>
    </>
  );
}

// ── 4 · sharp ───────────────────────────────────────────────────────────────────────────────

function Sharp({ m, headingId, ctx }: { m: SharpCard; headingId: string; ctx: CardCtx }) {
  const summary = m.form
    .map(
      (s) =>
        `${memberLabel(s)}: ${s.points
          .map((p) => (p.value == null ? "" : `${wrappedFmt.monthShort(p.month)} ${wrappedFmt.ppp(p.value)}`))
          .filter(Boolean)
          .join(", ")}`,
    )
    .join(". ");
  const verdict = m.cup && m.league ? C.sharp.selfVerdict(m.cup.pointsPerPick!, m.league.pointsPerPick!) : null;
  return (
    <>
      <CardHeading id={headingId} title={C.titles.sharp} headline={C.sharp.headline(wrappedFmt.ppp(m.pointsPerPick))} sub={C.sharp.sub} />
      <div className="grid grid-cols-2 gap-3">
        {m.resultRate != null ? <Stat value={<CountUp value={m.resultRate * 100} kind="pct" />} label={C.sharp.resultRate} /> : null}
        {m.exactRate != null ? <Stat value={<CountUp value={m.exactRate * 100} kind="pct" />} label={C.sharp.exactRate} /> : null}
      </div>
      <Panel>
        <PanelHead>{C.sharp.compareHead}</PanelHead>
        <CompareBars
          rows={m.compare.map((r) => ({ ...r, value: r.pointsPerPick }))}
          members={ctx.members}
          format={wrappedFmt.ppp}
          thinLabel={C.thin}
        />
      </Panel>
      <Panel className="px-2.5">
        <div className="px-1">
          <PanelHead>{C.sharp.formHead}</PanelHead>
        </div>
        <FormLines series={m.form} months={m.months} members={ctx.members} ariaLabel={C.sharp.formAria(summary)} height={150} />
      </Panel>
      {m.cup || m.league ? (
        <Panel>
          {m.cup ? <Line label={C.sharp.selfLine("cup", m.cup.graded)} value={wrappedFmt.ppp(m.cup.pointsPerPick!)} /> : null}
          {m.league ? <Line label={C.sharp.selfLine("league", m.league.graded)} value={wrappedFmt.ppp(m.league.pointsPerPick!)} /> : null}
          {verdict ? <p className="mt-2 text-[12.5px] font-semibold text-cs2-ink">{verdict}</p> : null}
        </Panel>
      ) : null}
    </>
  );
}

// ── 5 · signature ───────────────────────────────────────────────────────────────────────────

function Signature({ m, headingId }: { m: SignatureCard; headingId: string }) {
  const score = wrappedFmt.score(m.mostCalled.home, m.mostCalled.away);
  const g = m.goalOptimism;
  const optimism = g
    ? g.diffPerPick > 0.15
      ? C.signature.optimist
      : g.diffPerPick < -0.15
        ? C.signature.pessimist
        : C.signature.realist
    : null;
  return (
    <>
      <CardHeading
        id={headingId}
        title={C.titles.signature}
        headline={C.signature.headline(score, m.mostCalled.called)}
        sub={C.signature.sub(m.mostCalled.hits)}
      />
      <Panel>
        <PanelHead>{C.signature.gridHead}</PanelHead>
        <div className="flex items-start gap-3">
          <div className="w-[208px] shrink-0">
            <ScorelineGridChart size={m.grid.size} cells={m.grid.cells} max={m.grid.max} highlight={m.mostCalled} />
          </div>
          <div className="min-w-0 pt-4 text-[11px] leading-[1.5] text-cs2-ink-3">
            <p>
              <span aria-hidden="true">↓ </span>
              {C.signature.gridHome}
            </p>
            <p>
              <span aria-hidden="true">→ </span>
              {C.signature.gridAway}
            </p>
            {m.grid.outside > 0 ? <p className="mt-2">{C.signature.gridOutside(m.grid.outside)}</p> : null}
          </div>
        </div>
      </Panel>
      <Panel>
        {m.drawCourage ? (
          <>
            <Line label={C.signature.drawsCalled} value={wrappedFmt.pct(m.drawCourage.drawPickRate)} />
            <Line label={C.signature.drawsHappened} value={wrappedFmt.pct(m.drawCourage.actualDrawRate)} />
          </>
        ) : null}
        {g ? (
          <Line
            label={C.signature.goals}
            mono={false}
            value={C.signature.goalsValue(wrappedFmt.oneDp(g.predictedPerPick), wrappedFmt.oneDp(g.scoredPerPick))}
          />
        ) : null}
        <Line label={C.signature.oneGoalAway} value={<CountUp value={m.oneGoalAway} />} />
        {optimism ? <p className="mt-2 text-[12.5px] font-semibold text-cs2-ink">{optimism}</p> : null}
      </Panel>
    </>
  );
}

// ── 6 · bot ─────────────────────────────────────────────────────────────────────────────────

function Bot({ m, headingId }: { m: BotCard; headingId: string }) {
  const max = Math.max(1, m.personPoints, m.botPoints);
  return (
    <>
      <CardHeading id={headingId} title={C.titles.bot} headline={C.bot.headline(m.margin)} sub={C.bot.explainer} />
      <Panel>
        <div className="flex h-[150px] items-end justify-center gap-8">
          {[
            { label: C.you, value: m.personPoints, color: "var(--color-cs2-green)" },
            { label: C.bot.bot, value: m.botPoints, color: "var(--color-cs2-ink-3)" },
          ].map((b, i) => (
            <div key={b.label} className="flex w-[84px] flex-col items-center gap-1.5">
              <span className="font-mono text-[20px] font-bold tabular text-cs2-ink">
                <CountUp value={b.value} />
              </span>
              <span
                className="cf-wr-grow cf-bar-up block w-full rounded-t-[8px]"
                style={{ height: `${Math.max(4, (b.value / max) * 96)}px`, background: b.color, ["--bar-i" as string]: i * 3 }}
              />
              <span className="text-[12px] font-bold text-cs2-ink-2">{b.label}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-center text-[11.5px] text-cs2-ink-3">{C.bot.fixtures(m.fixtures)}</p>
      </Panel>
      <div className="flex flex-col gap-2">
        {m.favouriteFollower ? <Note>{C.bot.favourite(wrappedFmt.pct(m.favouriteFollower.rate))}</Note> : null}
        {m.favouriteFollower && m.favouriteFollower.againstHitRate != null ? (
          <Note>{C.bot.against(wrappedFmt.pct(m.favouriteFollower.againstHitRate), m.favouriteFollower.againstPicks)}</Note>
        ) : null}
        {m.boldness ? <Note>{C.bot.boldness(wrappedFmt.pct(m.boldness.meanProbability))}</Note> : null}
        {m.roomBest ? <Note>{m.roomBest.isSelf ? C.bot.roomBestYou : C.bot.roomBest(m.roomBest.name)}</Note> : null}
      </div>
    </>
  );
}

// ── 7 · called it ───────────────────────────────────────────────────────────────────────────

function CalledIt({ m, headingId, ctx }: { m: CalledItCard; headingId: string; ctx: CardCtx }) {
  const u = m.bestUpset;
  return (
    <>
      <CardHeading
        id={headingId}
        title={C.titles["called-it"]}
        headline={u ? fixtureLine(u.fixture) : C.calledIt.noUpset}
        sub={u ? `${C.calledIt.head} · ${wrappedFmt.date(u.fixture.kickoffAt, ctx.timeZone)}` : undefined}
      />
      {u ? (
        <div>
          <div className="font-mono text-[64px] font-bold leading-none tracking-[-0.06em] text-cs2-green tabular">
            <CountUp value={u.probability * 100} kind="pct" />
          </div>
          <p className="mt-2 text-[13px] font-semibold text-cs2-ink-2">{C.calledIt.probability}</p>
          <p className="mt-3 text-[15px] font-bold text-cs2-ink">{C.calledIt.pick(wrappedFmt.score(u.predHome, u.predAway), u.exact)}</p>
        </div>
      ) : null}
      {m.upsetsCalled > 0 ? (
        <Panel>
          <Line label={C.calledIt.upsets} value={<CountUp value={m.upsetsCalled} />} />
        </Panel>
      ) : null}
      {m.shock ? (
        <Panel>
          <PanelHead>{C.calledIt.shockHead}</PanelHead>
          <p className="font-mono text-[17px] font-bold tabular text-cs2-ink">{fixtureLine(m.shock.fixture)}</p>
          <p className="mt-1 text-[12.5px] text-cs2-ink-2">
            {C.calledIt.shockLine(wrappedFmt.pct(m.shock.probability), m.shock.pickers, m.shock.memberCount)}
          </p>
        </Panel>
      ) : null}
    </>
  );
}

// ── 8 · teams ───────────────────────────────────────────────────────────────────────────────

function TeamBlock({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <div className="border-t border-cs2-line-2 py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-cs2-ink-3">{label}</span>
        <span className="truncate text-[14px] font-extrabold text-cs2-ink">{name}</span>
      </div>
      <p className="mt-0.5 text-right text-[12px] text-cs2-ink-2">{value}</p>
    </div>
  );
}

function Teams({ m, headingId }: { m: TeamsCard; headingId: string }) {
  const T = C.teams;
  return (
    <>
      <CardHeading id={headingId} title={C.titles.teams} headline={m.bestRead ? T.headline(m.bestRead.name) : T.headlineFallback} />
      <Panel>
        {m.bestRead ? (
          <TeamBlock
            label={T.bestRead}
            name={m.bestRead.name}
            value={T.readValue(wrappedFmt.ppp(m.bestRead.pointsPerPick), m.bestRead.picks)}
          />
        ) : null}
        {m.worstRead ? (
          <TeamBlock
            label={T.worstRead}
            name={m.worstRead.name}
            value={T.readValue(wrappedFmt.ppp(m.worstRead.pointsPerPick), m.worstRead.picks)}
          />
        ) : null}
        {m.blindFaith ? (
          <TeamBlock label={T.blindFaith} name={m.blindFaith.name} value={T.blindFaithValue(m.blindFaith.pickedToWin, m.blindFaith.won)} />
        ) : null}
        {m.neverBelieved ? (
          <TeamBlock label={T.neverBelieved} name={m.neverBelieved.name} value={T.neverBelievedValue(m.neverBelieved.doubtedWins)} />
        ) : null}
        {m.moneyNation ? (
          <TeamBlock
            label={T.moneyNation}
            name={m.moneyNation.name}
            value={T.moneyNationValue(wrappedFmt.money(m.moneyNation.netInr), m.moneyNation.rounds)}
          />
        ) : null}
      </Panel>
      {m.clubBias ? (
        <Panel>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-cs2-ink-3">{T.clubBias(m.clubIsOwn)}</span>
            <span className="truncate text-[14px] font-extrabold text-cs2-ink">{m.clubBias.team.name}</span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-cs2-ink-2">
            {T.clubBiasValue(wrappedFmt.ppp(m.clubBias.predictedPointsPerMatch), wrappedFmt.ppp(m.clubBias.actualPointsPerMatch))}
          </p>
          {m.clubBias.pointsPerPickElsewhere != null ? (
            <p className="mt-1 text-[12.5px] text-cs2-ink-2">
              {T.clubBiasSplit(wrappedFmt.ppp(m.clubBias.pointsPerPickClub), wrappedFmt.ppp(m.clubBias.pointsPerPickElsewhere))}
            </p>
          ) : null}
        </Panel>
      ) : null}
    </>
  );
}

// ── 9 · heartbreak ──────────────────────────────────────────────────────────────────────────

function pickFixture(p: PickRef): string {
  return `${p.fixture.homeShort}–${p.fixture.awayShort}`;
}

function Heartbreak({ m, headingId, ctx }: { m: HeartbreakCard; headingId: string; ctx: CardCtx }) {
  const H = C.heartbreak;
  const ht = m.rightAtHalfTime;
  return (
    <>
      <CardHeading
        id={headingId}
        title={C.titles.heartbreak}
        headline={ht ? H.headline(ht.count) : H.headlineFallback}
        sub={ht ? H.sub(ht.eligible) : undefined}
      />
      {ht?.example ? (
        <Panel>
          <p className="text-[13px] font-semibold leading-[1.45] text-cs2-ink">
            {H.example(pickFixture(ht.example), wrappedFmt.score(ht.example.predHome, ht.example.predAway), finalScore(ht.example.fixture))}
          </p>
          <p className="mt-1 text-[11.5px] text-cs2-ink-3">{wrappedFmt.date(ht.example.fixture.kickoffAt, ctx.timeZone)}</p>
        </Panel>
      ) : null}
      {m.latest ? (
        <Panel>
          <PanelHead>{H.latestHead}</PanelHead>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[40px] font-bold leading-none tracking-[-0.05em] text-cs2-red tabular">
              <CountUp value={m.latest.minute} />
              <span className="-ml-[0.1em]">′</span>
            </span>
            <span className="min-w-0 text-[13px] font-semibold text-cs2-ink">{H.latest(m.latest.scorer)}</span>
          </div>
          <p className="mt-2 font-mono text-[12.5px] text-cs2-ink-2 tabular">
            {H.yourPick(fixtureLine(m.latest.pick.fixture), wrappedFmt.score(m.latest.pick.predHome, m.latest.pick.predAway))}
          </p>
        </Panel>
      ) : null}
      {m.saved ? (
        <Panel>
          <PanelHead>{H.savedHead}</PanelHead>
          <p className="text-[13px] font-semibold text-cs2-ink">{H.saved(m.saved.scorer, m.saved.minute, m.saved.kind === "exact")}</p>
          <p className="mt-1 font-mono text-[12.5px] text-cs2-ink-2 tabular">{fixtureLine(m.saved.pick.fixture)}</p>
        </Panel>
      ) : null}
    </>
  );
}

// ── 10 · rivals ─────────────────────────────────────────────────────────────────────────────

function Rivals({ m, headingId, ctx }: { m: RivalsCard; headingId: string; ctx: CardCtx }) {
  const R = C.rivals;
  const flowSummary = m.flows.map((f) => R.flow(memberLabel(f.from), memberLabel(f.to), wrappedFmt.amount(f.amountInr))).join(". ");
  return (
    <>
      <CardHeading id={headingId} title={C.titles.rivals} headline={R.headline} />
      {m.flows.length ? (
        <Panel className="px-2">
          <div className="px-1.5">
            <PanelHead>{R.flowsHead}</PanelHead>
          </div>
          <MoneyTriangle members={ctx.members} flows={m.flows} ariaLabel={R.flowsAria(flowSummary)} />
        </Panel>
      ) : null}
      <div className="grid grid-cols-2 gap-2.5">
        {m.rivals.map((r) => (
          <Panel key={r.userId} className="p-3">
            <p className="truncate text-[13px] font-extrabold" style={{ color: memberColor(r, ctx.members) }}>
              {r.name}
            </p>
            <div className="mt-1.5 flex flex-col gap-1">
              {r.netWithSelf != null ? (
                <MiniLine label={R.netWithYou} value={wrappedFmt.money(r.netWithSelf)} tone={toneOf(r.netWithSelf)} />
              ) : null}
              {r.sameResultRate != null ? <MiniLine label={R.sameResult} value={wrappedFmt.pct(r.sameResultRate)} /> : null}
              {r.sameExactRate != null ? <MiniLine label={R.sameScore} value={wrappedFmt.pct(r.sameExactRate)} /> : null}
              {r.monthsShared > 0 ? <MiniLine label={R.monthsWon} value={R.monthsWonValue(r.monthsWonSelf, r.monthsWonThem)} /> : null}
            </div>
          </Panel>
        ))}
      </div>
      {m.solo ? (
        <Panel>
          <Line label={R.onlyRight} value={m.solo.onlyRight} />
          <Line label={R.onlyWrong} value={m.solo.onlyWrong} />
          {m.solo.soleWinnerCupInr > 0 ? <Note>{R.soleWinner(wrappedFmt.amount(m.solo.soleWinnerCupInr))}</Note> : null}
        </Panel>
      ) : null}
    </>
  );
}

function MiniLine({ label, value, tone = "ink" }: { label: string; value: string; tone?: "green" | "red" | "ink" }) {
  const color = tone === "green" ? "text-cs2-green" : tone === "red" ? "text-cs2-red" : "text-cs2-ink";
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="truncate text-[11px] text-cs2-ink-3">{label}</span>
      <span className={`font-mono text-[12.5px] font-bold tabular ${color}`}>{value}</span>
    </div>
  );
}

// ── 11 · habits ─────────────────────────────────────────────────────────────────────────────

function Habits({ m, headingId }: { m: HabitsCard; headingId: string }) {
  const H = C.habits;
  const slot = m.bestSlot
    ? m.bestSlot.kind === "band"
      ? (H.bands[m.bestSlot.band] ?? m.bestSlot.band)
      : H.weekday(m.bestSlot.weekday)
    : null;
  return (
    <>
      <CardHeading
        id={headingId}
        title={C.titles.habits}
        headline={m.deadline ? H.headline[m.deadline.bucket] : H.headlineFallback}
        sub={m.deadline ? H.median(wrappedFmt.duration(m.deadline.medianMinutesBeforeLock)) : undefined}
      />
      {m.deadline ? (
        <div>
          <span className="inline-flex rounded-pill border border-cs2-green-line bg-cs2-green-soft px-3 py-1 text-[12px] font-extrabold text-cs2-green">
            {H.bucket[m.deadline.bucket]}
          </span>
        </div>
      ) : null}
      {m.bodyClock ? (
        <Panel>
          <PanelHead>{H.bodyClockHead}</PanelHead>
          <BodyClock
            hours={m.bodyClock.hours}
            peakHour={m.bodyClock.peakHour}
            ariaLabel={H.bodyClockAria(H.bodyClockPeak(wrappedFmt.hour(m.bodyClock.peakHour)))}
          />
          <p className="mt-2 text-[12.5px] font-semibold text-cs2-ink">{H.bodyClockPeak(wrappedFmt.hour(m.bodyClock.peakHour))}</p>
        </Panel>
      ) : null}
      <Panel>
        {m.attendance.map((a) => (
          <Line
            key={a.competitionId}
            mono={false}
            label={H.attendance(C.competition[a.kind])}
            value={H.attendanceValue(a.entered, a.available)}
          />
        ))}
        {m.secondGuesser ? <Line label={H.secondGuesser} value={wrappedFmt.pct(m.secondGuesser.rate)} /> : null}
        {m.bestSlot && slot ? (
          <Line label={H.bestSlot} mono={false} value={H.bestSlotValue(slot, wrappedFmt.ppp(m.bestSlot.pointsPerPick))} />
        ) : null}
      </Panel>
    </>
  );
}

// ── 12 · awards ─────────────────────────────────────────────────────────────────────────────

function Awards({ m, headingId, ctx, statsHref }: { m: AwardsCard; headingId: string; ctx: CardCtx; statsHref: string | null }) {
  const A = C.awards;
  return (
    <>
      <CardHeading id={headingId} title={C.titles.awards} headline={m.awards.length ? A.headline(m.titles.length) : A.headlineNoAwards} />
      <ul className="flex flex-col gap-1">
        {m.awards.map((a) => (
          <li
            key={a.key}
            className={`flex items-center justify-between gap-3 rounded-cs2-sm border px-3 py-1.5 ${
              a.winner.isSelf ? "border-cs2-green-line bg-cs2-green-soft" : "border-cs2-line bg-cs2-paper"
            }`}
          >
            <div className="min-w-0">
              <p className={`text-[13px] font-extrabold ${a.winner.isSelf ? "text-cs2-green" : "text-cs2-ink"}`}>{A.names[a.key]}</p>
              <p className="truncate text-[11px] text-cs2-ink-3">{A.value(a.key, a.value)}</p>
            </div>
            <span className="shrink-0 text-[12.5px] font-bold" style={{ color: memberColor(a.winner, ctx.members) }}>
              {a.winner.isSelf ? A.yours : a.winner.name}
            </span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2.5">
        <Panel className="p-3">
          <PanelHead>{A.byMoney}</PanelHead>
          {m.byMoney.map((r) => (
            <TableLine key={r.userId} rank={r.netRank} name={memberLabel(r)} self={r.isSelf} value={wrappedFmt.money(r.netInr)} />
          ))}
        </Panel>
        <Panel className="p-3">
          <PanelHead>{A.byPoints}</PanelHead>
          {m.byPoints.map((r) => (
            <TableLine key={r.userId} rank={r.pointsRank} name={memberLabel(r)} self={r.isSelf} value={A.points(r.points)} />
          ))}
        </Panel>
      </div>
      {m.self ? <Note>{A.luck(m.self.pointsRank, m.self.netRank)}</Note> : null}
      {statsHref ? (
        <a
          href={statsHref}
          className="cf-press flex items-center justify-between rounded-cs2-sm border border-cs2-green-line bg-cs2-paper px-3.5 py-3 text-[13.5px] font-extrabold text-cs2-green"
        >
          <span>{C.toStats}</span>
          <span aria-hidden="true" className="font-mono">
            →
          </span>
        </a>
      ) : null}
    </>
  );
}

function TableLine({ rank, name, value, self }: { rank: number; name: string; value: string; self: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5 py-0.5">
      <span className="w-3 font-mono text-[11px] text-cs2-ink-3 tabular">{rank}</span>
      <span className={`min-w-0 flex-1 truncate text-[12px] ${self ? "font-extrabold text-cs2-ink" : "font-semibold text-cs2-ink-2"}`}>
        {name}
      </span>
      <span className={`font-mono text-[11.5px] font-bold tabular ${self ? "text-cs2-ink" : "text-cs2-ink-2"}`}>{value}</span>
    </div>
  );
}

// ── dispatcher ──────────────────────────────────────────────────────────────────────────────

export function WrappedCardBody({
  cardKey,
  models,
  ctx,
  headingId,
  statsHref,
}: {
  cardKey: WrappedCardKey;
  models: WrappedCardModels;
  ctx: CardCtx;
  headingId: string;
  statsHref: string | null;
}) {
  switch (cardKey) {
    case "opener":
      return models.opener ? <Opener m={models.opener} headingId={headingId} /> : null;
    case "bottom-line":
      return models["bottom-line"] ? <BottomLine m={models["bottom-line"]} headingId={headingId} /> : null;
    case "race":
      return models.race ? <Race m={models.race} headingId={headingId} ctx={ctx} /> : null;
    case "sharp":
      return models.sharp ? <Sharp m={models.sharp} headingId={headingId} ctx={ctx} /> : null;
    case "signature":
      return models.signature ? <Signature m={models.signature} headingId={headingId} /> : null;
    case "bot":
      return models.bot ? <Bot m={models.bot} headingId={headingId} /> : null;
    case "called-it":
      return models["called-it"] ? <CalledIt m={models["called-it"]} headingId={headingId} ctx={ctx} /> : null;
    case "teams":
      return models.teams ? <Teams m={models.teams} headingId={headingId} /> : null;
    case "heartbreak":
      return models.heartbreak ? <Heartbreak m={models.heartbreak} headingId={headingId} ctx={ctx} /> : null;
    case "rivals":
      return models.rivals ? <Rivals m={models.rivals} headingId={headingId} ctx={ctx} /> : null;
    case "habits":
      return models.habits ? <Habits m={models.habits} headingId={headingId} /> : null;
    case "awards":
      return models.awards ? <Awards m={models.awards} headingId={headingId} ctx={ctx} statsHref={statsHref} /> : null;
  }
}
