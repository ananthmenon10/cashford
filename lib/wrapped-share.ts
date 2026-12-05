// Cashford Wrapped — share-image MODELS. Pure: payload + card key → a small, render-ready model
// (every string pre-formatted, truncated and given a deterministic font size), or null when the
// card's essential stats are null. lib/wrapped-share-image.tsx draws the model; the route at
// app/api/wrapped/card/[token]/[card] serves it. All English lives in lib/wrapped-share-copy.ts.
//
// Text fitting is estimated, not measured (Satori has no measure step we can call cheaply): each
// font gets a conservative average advance in em, and a string's width is chars × size × em. The
// fit helpers below pick the largest size that keeps that estimate inside the slot, and truncate
// with an ellipsis when even the minimum size would overflow — so long team names and large rupee
// values can never spill out of their slot.

import { WRAPPED_CARD_KEYS, type WrappedCardKey } from "@/lib/wrapped-cards";
import { WRAPPED_SHARE_COPY as COPY } from "@/lib/wrapped-share-copy";
import type { FixtureRef, MonthFormPoint, WrappedSnapshotPayload } from "@/lib/wrapped-view";
import { zonedParts } from "@/lib/wrapped-util";

// ── Canvas + fitting ────────────────────────────────────────────────────────────────────────

export const SHARE_CANVAS = { width: 1080, height: 1920, padX: 80 } as const;
export const SHARE_CONTENT_WIDTH = SHARE_CANVAS.width - SHARE_CANVAS.padX * 2;

/** Average advance width in em. Geist Mono is exactly 0.6; Hanken Grotesk bold averages well
 * under 0.62 for mixed case, so 0.62 is a safe upper bound for display text. */
export const MONO_EM = 0.6;
export const SANS_EM = 0.62;

const ELLIPSIS = "…";

function chars(text: string): string[] {
  return Array.from(text);
}

export function estimateWidth(text: string, size: number, em: number): number {
  return chars(text).length * size * em;
}

/** Largest integer size in [min, max] whose estimated width fits `maxWidth` (min if none fits). */
export function fitFontSize(text: string, maxWidth: number, max: number, min: number, em: number): number {
  const len = Math.max(1, chars(text).length);
  const size = Math.floor(maxWidth / (len * em));
  return Math.max(min, Math.min(max, size));
}

/** Truncate to at most `max` characters, ending in an ellipsis when cut. */
export function truncate(text: string, max: number): string {
  const c = chars(text.trim());
  if (c.length <= max) return c.join("");
  return c.slice(0, Math.max(1, max - 1)).join("").trimEnd() + ELLIPSIS;
}

/** A display string fitted to a slot: size chosen in [min, max], truncated if min still overflows. */
export type ShareFit = { text: string; size: number };

export function fitText(text: string, maxWidth: number, max: number, min: number, em: number): ShareFit {
  const size = fitFontSize(text, maxWidth, max, min, em);
  if (estimateWidth(text, size, em) <= maxWidth) return { text, size };
  const maxChars = Math.max(1, Math.floor(maxWidth / (size * em)));
  return { text: truncate(text, maxChars), size };
}

// ── Formatting ──────────────────────────────────────────────────────────────────────────────

/** Same output as components/ui `inr` (signed, U+2212 minus, en-IN grouping). */
export function formatInr(n: number): string {
  return `${n < 0 ? "−" : n > 0 ? "+" : ""}₹${Math.abs(n).toLocaleString("en-IN")}`;
}

/** Unsigned rupees (an amount, not a net). */
export function formatInrAmount(n: number): string {
  return `₹${Math.abs(n).toLocaleString("en-IN")}`;
}

export function formatPct(rate: number): string {
  return COPY.percent(Math.round(rate * 100));
}

function formatDec(n: number, digits = 2): string {
  return n.toFixed(digits);
}

function formatSigned(n: number): string {
  return `${n < 0 ? "−" : n > 0 ? "+" : ""}${Math.abs(n)}`;
}

function monthIndex(month: string): number {
  const m = Number(month.slice(5, 7));
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m - 1 : 0;
}

function monthShort(month: string): string {
  return COPY.months[monthIndex(month)];
}

function monthLong(month: string): string {
  return COPY.monthsLong[monthIndex(month)];
}

function dayMonth(iso: string, timeZone: string): string {
  const p = zonedParts(iso, timeZone);
  return COPY.dayMonth(p.day, COPY.months[p.month - 1] ?? COPY.months[0]);
}

function scoreline(home: number, away: number): string {
  return `${home}–${away}`;
}

function minutesGap(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  return COPY.habits.duration(d, h, m);
}

function toneOf(n: number): ShareTone {
  return n > 0 ? "win" : n < 0 ? "loss" : "muted";
}

function isNum(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

// ── Model ───────────────────────────────────────────────────────────────────────────────────

export type ShareTone = "win" | "loss" | "accent" | "gold" | "text" | "muted";

export type ShareStat = { label: string; value: string; tone: ShareTone };

export type ShareHero =
  | { kind: "figure"; value: ShareFit; tone: ShareTone; caption: string; font: "mono" | "sans" }
  | { kind: "scoreline"; home: string; away: string; caption: string }
  | { kind: "versus"; left: { name: string; value: string; tone: ShareTone }; right: { name: string; value: string; tone: ShareTone }; caption: string }
  | { kind: "fixture"; homeShort: string; awayShort: string; homeName: string; awayName: string; score: string; badge: string; badgeLabel: string; caption: string }
  | { kind: "teams"; rows: { label: string; name: ShareFit; short: string; value: string; tone: ShareTone }[] }
  | {
      kind: "rivals";
      caption: string;
      me: string;
      rivals: { name: string; money: string; tone: ShareTone }[];
      /** The edge between the two rivals (only when there are exactly two). */
      between: string | null;
    }
  | { kind: "titles"; caption: string; titles: { name: string; detail: string }[]; empty: string | null };

export type ShareBar = { label: string; value: number; display: string; tone: ShareTone; highlight: boolean };

export type ShareChart =
  | { kind: "bars"; caption: string; signed: boolean; bars: ShareBar[]; ticks: string[] | null }
  | {
      kind: "lines";
      caption: string;
      min: number;
      max: number;
      series: { name: string; final: string; tone: ShareTone; values: number[]; highlight: boolean }[];
    }
  | { kind: "compare"; caption: string; rows: { name: string; ratio: number; display: string; highlight: boolean; tone: ShareTone }[] }
  | { kind: "timeline"; caption: string; minute: number; max: number; label: string }
  | {
      kind: "table";
      caption: string;
      head: readonly [string, string, string];
      rows: { rank: string; name: string; money: string; moneyTone: ShareTone; points: string; highlight: boolean }[];
    };

export type ShareCardModel = {
  card: WrappedCardKey;
  index: string;
  wordmark: string;
  league: string;
  member: string;
  kicker: string;
  hero: ShareHero;
  /** At most 3 stat tiles. */
  stats: ShareStat[];
  /** At most 3 supporting lines. */
  lines: string[];
  /** At most 2 small charts. */
  charts: ShareChart[];
  footer: string;
};

// Slot widths used by lib/wrapped-share-image.tsx (kept here so the fit is testable).
export const SHARE_SLOTS = {
  heroFigure: SHARE_CONTENT_WIDTH,
  heroWord: SHARE_CONTENT_WIDTH,
  teamName: 560,
  member: 600,
  league: SHARE_CONTENT_WIDTH,
  line: 88,
  statValue: 13,
  barDisplay: 8,
  name: 14,
  fixtureName: 18,
} as const;


type Body = Omit<ShareCardModel, "card" | "index" | "wordmark" | "league" | "member" | "footer">;

type Ctx = {
  p: WrappedSnapshotPayload;
  me: string;
  names: Map<string, string>;
  tz: string;
};

function nameOf(ctx: Ctx, userId: string): string {
  return truncate(ctx.names.get(userId) ?? COPY.you, SHARE_SLOTS.name);
}

function stat(label: string, value: string, tone: ShareTone = "text"): ShareStat {
  return { label, value: truncate(value, SHARE_SLOTS.statValue), tone };
}

function line(text: string): string {
  return truncate(text, SHARE_SLOTS.line);
}

function heroFigure(value: string, tone: ShareTone, caption: string, font: "mono" | "sans" = "mono", sansMax = 150): ShareHero {
  const em = font === "mono" ? MONO_EM : SANS_EM;
  const fit = font === "mono" ? fitText(value, SHARE_SLOTS.heroFigure, 300, 72, em) : fitText(value, SHARE_SLOTS.heroWord, sansMax, 64, em);
  return { kind: "figure", value: fit, tone, caption, font };
}

function competitionLabel(ctx: Ctx, competitionId: string): string {
  const comp = ctx.p.room.competitions.find((c) => c.competitionId === competitionId);
  if (!comp) return truncate(competitionId, 14);
  const sameFormat = ctx.p.room.competitions.filter((c) => c.format === comp.format).length;
  return sameFormat === 1 ? COPY.competitionShort[comp.format] : truncate(comp.name, 14);
}

function fixtureLine(f: FixtureRef): string {
  const home = truncate(f.homeName, SHARE_SLOTS.fixtureName);
  const away = truncate(f.awayName, SHARE_SLOTS.fixtureName);
  return isNum(f.ftHome) && isNum(f.ftAway) ? `${home} ${scoreline(f.ftHome, f.ftAway)} ${away}` : `${home} v ${away}`;
}

function sumForm(points: MonthFormPoint[] | undefined): number | null {
  if (!points) return null;
  const graded = points.reduce((t, x) => t + x.graded, 0);
  const pts = points.reduce((t, x) => t + x.points, 0);
  return graded > 0 ? pts / graded : null;
}

function downsample(values: number[], max: number): number[] {
  if (values.length <= max) return values;
  const out: number[] = [];
  for (let i = 0; i < max; i++) out.push(values[Math.round((i * (values.length - 1)) / (max - 1))]);
  return out;
}

// ── Cards ───────────────────────────────────────────────────────────────────────────────────

function opener(ctx: Ctx): Body | null {
  const h = ctx.p.person.headline;
  if (!h || !isNum(h.picks) || h.picks <= 0) return null;
  const months = ctx.p.room.months ?? [];
  const lines: string[] = [];
  if (months.length) lines.push(line(COPY.opener.span(monthLong(months[0]), monthLong(months[months.length - 1]))));
  const comps = ctx.p.room.competitions.map((c) => competitionLabel(ctx, c.competitionId));
  if (comps.length) lines.push(line(COPY.opener.competitions(comps.join(" + "))));
  if (h.bracket?.championName) lines.push(line(COPY.opener.bracket(truncate(h.bracket.championName, SHARE_SLOTS.fixtureName))));
  const byMonth = ctx.p.person.totals?.byMonth ?? {};
  const bars: ShareBar[] = months.map((m) => {
    const picks = byMonth[m]?.picks ?? 0;
    return { label: monthShort(m), value: picks, display: String(picks), tone: "accent", highlight: false };
  });
  const peak = bars.reduce((best, b, i) => (b.value > (bars[best]?.value ?? -1) ? i : best), 0);
  if (bars[peak]) bars[peak].highlight = true;
  return {
    kicker: COPY.opener.kicker,
    hero: heroFigure(String(h.picks), "accent", COPY.opener.caption),
    stats: [
      stat(COPY.opener.fixtures, String(h.fixturesCovered)),
      stat(COPY.opener.rounds, String(h.roundsEntered)),
      stat(COPY.opener.goals, String(h.goalsPredicted)),
    ],
    lines,
    charts: bars.some((b) => b.value > 0) ? [{ kind: "bars", caption: COPY.opener.chart, signed: false, bars, ticks: null }] : [],
  };
}

function bottomLine(ctx: Ctx): Body | null {
  const money = ctx.p.person.money;
  const net = ctx.p.person.headline?.netInr;
  if (!money || money.roundsEntered <= 0 || !isNum(net)) return null;
  const byComp = ctx.p.person.totals?.byCompetition ?? {};
  const stats = ctx.p.room.competitions.slice(0, 3).map((c) => {
    const v = byComp[c.competitionId]?.netInr ?? 0;
    return stat(competitionLabel(ctx, c.competitionId), formatInr(v), toneOf(v));
  });
  const arc = ctx.p.person.arc;
  const lines: string[] = [];
  if (arc?.bestMonth && arc.bestMonth.netInr > 0) lines.push(line(COPY.bottomLine.best(monthLong(arc.bestMonth.month), formatInr(arc.bestMonth.netInr))));
  if (arc?.worstMonth && arc.worstMonth.netInr < 0) lines.push(line(COPY.bottomLine.worst(monthLong(arc.worstMonth.month), formatInr(arc.worstMonth.netInr))));
  const bars: ShareBar[] = (arc?.monthlyNet ?? []).map((m) => ({
    label: monthShort(m.month),
    value: m.netInr,
    display: truncate(formatInr(m.netInr), SHARE_SLOTS.barDisplay),
    tone: toneOf(m.netInr),
    highlight: m.month === arc?.bestMonth?.month || m.month === arc?.worstMonth?.month,
  }));
  return {
    kicker: COPY.bottomLine.kicker,
    hero: heroFigure(formatInr(net), toneOf(net), `${COPY.bottomLine.caption} ${COPY.bottomLine.roundsCaption(money.roundsEntered)}`),
    stats,
    lines,
    charts: bars.length ? [{ kind: "bars", caption: COPY.bottomLine.chart, signed: true, bars, ticks: null }] : [],
  };
}

function race(ctx: Ctx): Body | null {
  const r = ctx.p.room.race;
  if (!r || r.steps.length < 2) return null;
  const members = ctx.p.room.members;
  const days = r.daysOnTop?.[ctx.me] ?? 0;
  const all: number[] = [0];
  const series = members.map((m) => {
    const values = downsample([0, ...r.steps.map((s) => s.balances[m.userId] ?? 0)], 120);
    all.push(...values);
    const final = r.steps[r.steps.length - 1].balances[m.userId] ?? 0;
    return { name: nameOf(ctx, m.userId), final: formatInr(final), tone: toneOf(final), values, highlight: m.userId === ctx.me };
  });
  // Draw the viewer last so their line sits on top.
  series.sort((a, b) => Number(a.highlight) - Number(b.highlight));
  const lines = [line(COPY.race.changes(r.leadChanges))];
  if (r.lastLeadChangeAt && r.leadChanges > 0) lines.push(line(COPY.race.lastChange(dayMonth(r.lastLeadChangeAt, ctx.tz))));
  const h = ctx.p.person.headline;
  const stats = [stat(COPY.race.leadChanges, String(r.leadChanges))];
  if (h && isNum(h.rankByNet)) stats.push(stat(COPY.race.finish, COPY.rankOf(COPY.ordinal(h.rankByNet), h.memberCount), h.rankByNet === 1 ? "accent" : "text"));
  const peak = ctx.p.person.arc?.peak;
  if (peak && isNum(peak.netInr)) stats.push(stat(COPY.race.peak, formatInr(peak.netInr), toneOf(peak.netInr)));
  return {
    kicker: COPY.race.kicker,
    hero: heroFigure(String(days), "accent", COPY.race.caption(days)),
    stats,
    lines,
    charts: [{ kind: "lines", caption: COPY.race.chart, min: Math.min(...all), max: Math.max(...all), series }],
  };
}

function sharp(ctx: Ctx): Body | null {
  const y = ctx.p.person.totals?.year;
  if (!y || !isNum(y.resultRate)) return null;
  const stats: ShareStat[] = [];
  if (isNum(y.exactRate)) stats.push(stat(COPY.sharp.exact, formatPct(y.exactRate)));
  if (isNum(y.pointsPerPick)) stats.push(stat(COPY.sharp.perPick, formatDec(y.pointsPerPick)));
  const h = ctx.p.person.headline;
  if (h && isNum(h.rankByPoints)) stats.push(stat(COPY.sharp.rank, COPY.rankOf(COPY.ordinal(h.rankByPoints), h.memberCount), h.rankByPoints === 1 ? "accent" : "text"));
  const lines: string[] = [];
  if (isNum(y.exactRate)) lines.push(line(COPY.sharp.exactLine(formatPct(y.exactRate), y.exacts)));
  const charts: ShareChart[] = [];
  const form = ctx.p.room.monthlyForm ?? {};
  const ppp = ctx.p.room.members
    .map((m) => ({ id: m.userId, v: sumForm(form[m.userId]) }))
    .filter((x): x is { id: string; v: number } => isNum(x.v));
  if (ppp.length >= 2) {
    const max = Math.max(...ppp.map((x) => x.v), 0.01);
    charts.push({
      kind: "compare",
      caption: COPY.sharp.compare,
      rows: ppp.map((x) => ({ name: nameOf(ctx, x.id), ratio: x.v / max, display: formatDec(x.v), highlight: x.id === ctx.me, tone: "accent" as ShareTone })),
    });
  }
  const monthly = (ctx.p.person.arc?.monthlyForm ?? []).filter((m) => isNum(m.pointsPerPick));
  if (monthly.length >= 2) {
    const best = monthly.reduce((b, m) => (m.pointsPerPick! > b.pointsPerPick! ? m : b), monthly[0]);
    charts.push({
      kind: "bars",
      caption: COPY.sharp.monthly,
      signed: false,
      ticks: null,
      bars: monthly.map((m) => ({ label: monthShort(m.month), value: m.pointsPerPick!, display: formatDec(m.pointsPerPick!), tone: "accent", highlight: m === best })),
    });
  }
  return {
    kicker: COPY.sharp.kicker,
    hero: heroFigure(formatPct(y.resultRate), "accent", COPY.sharp.caption),
    stats,
    lines,
    charts,
  };
}

function signature(ctx: Ctx): Body | null {
  const dna = ctx.p.person.dna;
  const mc = dna?.mostCalled;
  if (!mc) return null;
  const stats = [stat(COPY.signature.called, String(mc.called)), stat(COPY.signature.hits, String(mc.hits), mc.hits > 0 ? "win" : "muted")];
  const lines: string[] = [];
  const charts: ShareChart[] = [];
  const go = dna.goalOptimism;
  if (go && isNum(go.predictedPerPick) && isNum(go.scoredPerPick)) {
    lines.push(line(COPY.signature.optimism(formatDec(go.predictedPerPick), formatDec(go.scoredPerPick))));
    const max = Math.max(go.predictedPerPick, go.scoredPerPick, 0.01);
    charts.push({
      kind: "compare",
      caption: COPY.signature.chartGoals,
      rows: [
        { name: COPY.signature.predicted, ratio: go.predictedPerPick / max, display: formatDec(go.predictedPerPick), highlight: true, tone: "accent" },
        { name: COPY.signature.scored, ratio: go.scoredPerPick / max, display: formatDec(go.scoredPerPick), highlight: false, tone: "muted" },
      ],
    });
  }
  const dc = dna.drawCourage;
  if (dc && isNum(dc.drawPickRate) && isNum(dc.actualDrawRate)) {
    stats.push(stat(COPY.signature.draws, formatPct(dc.drawPickRate)));
    lines.push(line(COPY.signature.drawLine(formatPct(dc.drawPickRate), formatPct(dc.actualDrawRate))));
    const max = Math.max(dc.drawPickRate, dc.actualDrawRate, 0.01);
    charts.push({
      kind: "compare",
      caption: COPY.signature.chartDraws,
      rows: [
        { name: COPY.signature.drawsPicked, ratio: dc.drawPickRate / max, display: formatPct(dc.drawPickRate), highlight: true, tone: "accent" },
        { name: COPY.signature.drawsHappened, ratio: dc.actualDrawRate / max, display: formatPct(dc.actualDrawRate), highlight: false, tone: "muted" },
      ],
    });
  }
  return {
    kicker: COPY.signature.kicker,
    hero: { kind: "scoreline", home: String(mc.home), away: String(mc.away), caption: COPY.signature.caption },
    stats,
    lines,
    charts,
  };
}

function bot(ctx: Ctx): Body | null {
  const b = ctx.p.person.odds?.botTest;
  if (!b) return null;
  const verdict = b.margin > 0 ? COPY.bot.won(b.margin) : b.margin < 0 ? COPY.bot.lost(-b.margin) : COPY.bot.level;
  const per = ctx.p.room.botTest?.perMember ?? {};
  const rows = ctx.p.room.members
    .map((m) => ({ id: m.userId, t: per[m.userId] }))
    .filter((x): x is { id: string; t: NonNullable<typeof x.t> } => !!x.t && isNum(x.t.margin));
  const maxAbs = Math.max(...rows.map((x) => Math.abs(x.t.margin)), 1);
  const charts: ShareChart[] =
    rows.length >= 2
      ? [
          {
            kind: "compare",
            caption: COPY.bot.chart,
            rows: rows.map((x) => ({
              name: nameOf(ctx, x.id),
              ratio: Math.abs(x.t.margin) / maxAbs,
              display: formatSigned(x.t.margin),
              highlight: x.id === ctx.me,
              tone: toneOf(x.t.margin),
            })),
          },
        ]
      : [];
  return {
    kicker: COPY.bot.kicker,
    hero: {
      kind: "versus",
      left: { name: truncate(ctx.p.person.name || COPY.you, SHARE_SLOTS.name), value: String(b.personPoints), tone: b.margin >= 0 ? "accent" : "text" },
      right: { name: COPY.bot.bot, value: String(b.botPoints), tone: b.margin < 0 ? "loss" : "muted" },
      caption: COPY.bot.caption(b.fixtures),
    },
    stats: [stat(COPY.bot.margin, formatSigned(b.margin), toneOf(b.margin))],
    lines: [line(verdict), line(COPY.bot.explain)],
    charts,
  };
}

function calledIt(ctx: Ctx): Body | null {
  const odds = ctx.p.person.odds;
  const up = odds?.bestUpset;
  if (!up || !isNum(up.probability)) return null;
  const f = up.pick.fixture;
  const homeName = truncate(f.homeName, SHARE_SLOTS.fixtureName);
  const awayName = truncate(f.awayName, SHARE_SLOTS.fixtureName);
  const outcome = up.outcome === "home" ? COPY.calledIt.homeWin(homeName) : up.outcome === "away" ? COPY.calledIt.awayWin(awayName) : COPY.calledIt.draw;
  const pct = formatPct(up.probability);
  const stats = [stat(COPY.calledIt.yourPick, scoreline(up.pick.predHome, up.pick.predAway))];
  if (isNum(odds.upsetsCalled)) stats.push(stat(COPY.calledIt.upsets, String(odds.upsetsCalled)));
  return {
    kicker: COPY.calledIt.kicker,
    hero: {
      kind: "fixture",
      homeShort: truncate(f.homeShort, 4),
      awayShort: truncate(f.awayShort, 4),
      homeName,
      awayName,
      score: isNum(f.ftHome) && isNum(f.ftAway) ? scoreline(f.ftHome, f.ftAway) : scoreline(up.pick.predHome, up.pick.predAway),
      badge: pct,
      badgeLabel: COPY.calledIt.chance,
      caption: COPY.calledIt.caption,
    },
    stats,
    lines: [line(COPY.calledIt.pickLine(outcome, pct)), line(COPY.calledIt.context(competitionLabel(ctx, f.competitionId), dayMonth(f.kickoffAt, ctx.tz)))],
    charts: [],
  };
}

function teams(ctx: Ctx): Body | null {
  const t = ctx.p.person.teams;
  if (!t || (!t.bestRead && !t.worstRead)) return null;
  const rows: Extract<ShareHero, { kind: "teams" }>["rows"] = [];
  if (t.bestRead) {
    rows.push({ label: COPY.teams.best, name: fitText(t.bestRead.name, SHARE_SLOTS.teamName, 84, 48, SANS_EM), short: truncate(t.bestRead.short, 4), value: COPY.teams.perPick(formatDec(t.bestRead.pointsPerPick)), tone: "win" });
  }
  if (t.worstRead) {
    rows.push({ label: COPY.teams.worst, name: fitText(t.worstRead.name, SHARE_SLOTS.teamName, 84, 48, SANS_EM), short: truncate(t.worstRead.short, 4), value: COPY.teams.perPick(formatDec(t.worstRead.pointsPerPick)), tone: "loss" });
  }
  const stats: ShareStat[] = [];
  const lines: string[] = [];
  if (t.blindFaith) {
    stats.push(stat(COPY.teams.blindFaith, COPY.teams.faith(t.blindFaith.won, t.blindFaith.pickedToWin)));
    lines.push(line(COPY.teams.faithLine(truncate(t.blindFaith.name, SHARE_SLOTS.fixtureName), t.blindFaith.won, t.blindFaith.pickedToWin)));
  }
  const charts: ShareChart[] = [];
  const cb = t.clubBias;
  if (cb) {
    const club = truncate(cb.team.name, SHARE_SLOTS.fixtureName);
    lines.push(line(COPY.teams.clubLine(club, formatDec(cb.predictedPointsPerMatch), formatDec(cb.actualPointsPerMatch))));
    if (isNum(cb.pointsPerPickElsewhere)) {
      const max = Math.max(cb.pointsPerPickClub, cb.pointsPerPickElsewhere, 0.01);
      charts.push({
        kind: "compare",
        caption: COPY.teams.chart(truncate(cb.team.short, 4)),
        rows: [
          { name: truncate(cb.team.name, SHARE_SLOTS.name), ratio: cb.pointsPerPickClub / max, display: formatDec(cb.pointsPerPickClub), highlight: true, tone: "accent" },
          { name: COPY.teams.elsewhere, ratio: cb.pointsPerPickElsewhere / max, display: formatDec(cb.pointsPerPickElsewhere), highlight: false, tone: "muted" },
        ],
      });
    }
  }
  return { kicker: COPY.teams.kicker, hero: { kind: "teams", rows }, stats, lines, charts };
}

function heartbreak(ctx: Ctx): Body | null {
  const d = ctx.p.person.drama;
  const hb = d?.latestHeartbreak ?? null;
  const rah = d?.rightAtHalfTime ?? null;
  if (!hb && !rah) return null;
  const stats: ShareStat[] = [];
  const lines: string[] = [];
  const charts: ShareChart[] = [];
  let hero: ShareHero;
  if (hb && isNum(hb.minute)) {
    const f = hb.pick.fixture;
    const team = truncate(hb.side === "home" ? f.homeName : f.awayName, SHARE_SLOTS.fixtureName);
    hero = heroFigure(COPY.heartbreak.minute(hb.minute), "loss", COPY.heartbreak.caption, "sans", 320);
    lines.push(line(hb.scorer ? COPY.heartbreak.scorer(truncate(hb.scorer, SHARE_SLOTS.fixtureName), team) : COPY.heartbreak.teamScored(team)));
    lines.push(line(fixtureLine(f)));
    lines.push(line(COPY.heartbreak.yourPick(scoreline(hb.pick.predHome, hb.pick.predAway))));
    charts.push({ kind: "timeline", caption: COPY.heartbreak.chart, minute: hb.minute, max: Math.max(90, hb.minute), label: COPY.heartbreak.minute(hb.minute) });
    if (rah) stats.push(stat(COPY.heartbreak.halfTime, String(rah.count)));
  } else {
    hero = heroFigure(String(rah!.count), "loss", COPY.heartbreak.halfTimeCaption(rah!.eligible));
  }
  return { kicker: COPY.heartbreak.kicker, hero, stats, lines, charts };
}

function rivals(ctx: Ctx): Body | null {
  const room = ctx.p.room;
  const others = room.members.filter((m) => m.userId !== ctx.me);
  if (!others.length) return null;
  const edges = room.moneyTriangle ?? [];
  const agreement = room.agreement ?? [];
  const netWith = (a: string, b: string): number | null => {
    const e = edges.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    if (!e || !isNum(e.aNetInr)) return null;
    return e.a === a ? e.aNetInr : -e.aNetInr;
  };
  const agreeWith = (b: string): number | null => {
    const x = agreement.find((p) => (p.a === ctx.me && p.b === b) || (p.a === b && p.b === ctx.me));
    return x && isNum(x.sameResultRate) ? x.sameResultRate : null;
  };
  const shown = others.slice(0, 3);
  const rows = shown.map((o) => {
    const net = netWith(ctx.me, o.userId);
    return { id: o.userId, name: nameOf(ctx, o.userId), net, agree: agreeWith(o.userId) };
  });
  if (rows.every((r) => r.net === null) && rows.every((r) => r.agree === null)) return null;
  let between: string | null = null;
  if (shown.length === 2) {
    const n = netWith(shown[0].userId, shown[1].userId);
    if (n !== null) between = n === 0 ? COPY.rivals.even : COPY.rivals.edge(n > 0 ? rows[0].name : rows[1].name, formatInrAmount(n));
  }
  const stats = rows.filter((r) => r.agree !== null).map((r) => stat(COPY.rivals.agree(r.name), formatPct(r.agree!)));
  const lines = rows.filter((r) => r.agree !== null).map((r) => line(COPY.rivals.agreeLine(r.name, formatPct(r.agree!))));
  const agreed = rows.filter((r) => r.agree !== null);
  if (agreed.length >= 2) {
    const closest = agreed.reduce((b, r) => (r.agree! > b.agree! ? r : b), agreed[0]);
    lines.push(line(COPY.rivals.closest(closest.name)));
  }
  return {
    kicker: COPY.rivals.kicker,
    hero: {
      kind: "rivals",
      caption: COPY.rivals.caption,
      me: truncate(ctx.p.person.name || COPY.you, SHARE_SLOTS.name),
      rivals: rows.map((r) => ({ name: r.name, money: r.net === null ? COPY.rivals.even : r.net === 0 ? COPY.rivals.even : formatInr(r.net), tone: r.net === null ? "muted" : toneOf(r.net) })),
      between,
    },
    stats: stats.slice(0, 3),
    lines: lines.slice(0, 3),
    charts: [],
  };
}

function habits(ctx: Ctx): Body | null {
  const h = ctx.p.person.habits;
  if (!h || (!h.deadline && !h.bodyClock)) return null;
  const stats: ShareStat[] = [];
  const lines: string[] = [];
  const charts: ShareChart[] = [];
  let hero: ShareHero;
  if (h.deadline) {
    const gap = minutesGap(h.deadline.medianMinutesBeforeLock);
    hero = heroFigure(COPY.habits.bucket[h.deadline.bucket], "accent", COPY.habits.caption(gap), "sans");
    stats.push(stat(COPY.habits.median, gap));
  } else {
    hero = heroFigure(COPY.habits.hour(h.bodyClock!.peakHour), "accent", COPY.habits.peak, "sans", 260);
  }
  if (h.bodyClock) {
    const hour = COPY.habits.hour(h.bodyClock.peakHour);
    if (h.deadline) stats.push(stat(COPY.habits.peak, hour));
    lines.push(line(COPY.habits.peakLine(hour)));
    charts.push({
      kind: "bars",
      caption: COPY.habits.chart,
      signed: false,
      ticks: [...COPY.habits.hourTicks],
      bars: h.bodyClock.hours.map((v, i) => ({ label: String(i), value: v, display: String(v), tone: "accent" as ShareTone, highlight: i === h.bodyClock!.peakHour })),
    });
  }
  const att = Object.values(h.attendance?.byCompetition ?? {});
  const entered = att.reduce((t, x) => t + x.entered, 0);
  const available = att.reduce((t, x) => t + x.available, 0);
  if (available > 0) {
    stats.push(stat(COPY.habits.attendance, formatPct(entered / available), entered === available ? "win" : "text"));
    lines.push(line(COPY.habits.attendanceLine(entered, available)));
  }
  return { kicker: COPY.habits.kicker, hero, stats: stats.slice(0, 3), lines: lines.slice(0, 3), charts };
}

const AWARD_KEYS = ["oracle", "maverick", "banker", "lastMinute", "heartbreaker", "botBeater"] as const;

function awards(ctx: Ctx): Body | null {
  const room = ctx.p.room;
  const table = room.luckVsSkill ?? [];
  if (!table.length || !room.awards) return null;
  const titles: { name: string; detail: string }[] = [];
  for (const key of AWARD_KEYS) {
    const w = room.awards[key];
    if (!w || w.userId !== ctx.me || !isNum(w.value)) continue;
    const detail =
      key === "banker"
        ? COPY.awards.detail.banker(formatPct(w.value))
        : key === "lastMinute"
          ? COPY.awards.detail.lastMinute(minutesGap(w.value))
          : key === "botBeater"
            ? COPY.awards.detail.botBeater(formatSigned(w.value))
            : COPY.awards.detail[key](w.value);
    titles.push({ name: COPY.awards.names[key], detail });
  }
  const rows = [...table]
    .sort((a, b) => a.netRank - b.netRank || b.points - a.points || a.userId.localeCompare(b.userId))
    .slice(0, 6)
    .map((r) => ({
      rank: String(r.netRank),
      name: nameOf(ctx, r.userId),
      money: truncate(formatInr(r.netInr), 12),
      moneyTone: toneOf(r.netInr),
      points: String(r.points),
      highlight: r.userId === ctx.me,
    }));
  const mine = table.find((r) => r.userId === ctx.me);
  const lines = mine ? [line(COPY.awards.finish(COPY.ordinal(mine.netRank), COPY.ordinal(mine.pointsRank)))] : [];
  return {
    kicker: COPY.awards.kicker,
    hero: { kind: "titles", caption: COPY.awards.caption(titles.length), titles: titles.slice(0, 3), empty: titles.length ? null : COPY.awards.none },
    stats: [],
    lines,
    charts: [{ kind: "table", caption: COPY.awards.chart, head: COPY.awards.head, rows }],
  };
}

const BUILDERS: Record<WrappedCardKey, (ctx: Ctx) => Body | null> = {
  opener,
  "bottom-line": bottomLine,
  race,
  sharp,
  signature,
  bot,
  "called-it": calledIt,
  teams,
  heartbreak,
  rivals,
  habits,
  awards,
};

export function shareCardModel(payload: WrappedSnapshotPayload, card: WrappedCardKey): ShareCardModel | null {
  const build = BUILDERS[card];
  if (!build || !payload?.person || !payload.room) return null;
  const names = new Map<string, string>((payload.room.members ?? []).map((m) => [m.userId, m.name]));
  if (payload.person.name) names.set(payload.userId, payload.person.name);
  const ctx: Ctx = { p: payload, me: payload.userId, names, tz: payload.room.timeZone || "Asia/Kolkata" };
  let body: Body | null;
  try {
    body = build(ctx);
  } catch {
    // A malformed snapshot (a stat shaped unlike the contract) renders no card rather than a 500.
    body = null;
  }
  if (!body) return null;
  const position = WRAPPED_CARD_KEYS.indexOf(card) + 1;
  return {
    card,
    index: COPY.index(position, WRAPPED_CARD_KEYS.length),
    wordmark: COPY.wordmark(payload.year),
    league: fitText(payload.leagueName || payload.room.leagueName || "", SHARE_SLOTS.league, 34, 34, SANS_EM).text,
    member: truncate(payload.person.name || COPY.you, 22),
    footer: COPY.footer,
    ...body,
    stats: body.stats.slice(0, 3),
    lines: body.lines.slice(0, 3),
    charts: body.charts.slice(0, 2),
  };
}
