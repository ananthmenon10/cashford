// Cashford Wrapped — the pick ledger: one row per member per fixture picked, across both
// competitions, graded by ONE rule (exact 3 / correct result 1 / else 0; void ungraded). The
// "correct result" test reuses lib/analytics.ts (knockout → who advanced via the pick's stored
// outcome; otherwise the 90' sign). Every other stat family reads from this module's context.

import { gradeOutcome, isCorrect, isExact, type Entry } from "./analytics";
import type {
  WrappedCompetitionFormat,
  WrappedFixture,
  WrappedInput,
  WrappedOutcome,
  WrappedPick,
  WrappedRound,
} from "./wrapped-input";
import type { FixtureRef, PickRef, RoundRef, WrappedAgg, WrappedAggBreakdown } from "./wrapped-view";
import { WRAPPED_MIN } from "./wrapped-rules";
import { cmpStr, monthKey, monthSpan, rate } from "./wrapped-util";

export type LedgerRow = {
  userId: string;
  fixtureId: string;
  roundId: string;
  competitionId: string;
  format: WrappedCompetitionFormat;
  month: string;
  kickoffAt: string;
  kickoffMs: number;
  predHome: number;
  predAway: number;
  /** The pick's outcome: stored (cup) or derived from the scoreline (league / missing). */
  pickOutcome: WrappedOutcome;
  graded: boolean;
  ftHome: number | null;
  ftAway: number | null;
  /** analytics.isCorrect on graded rows, else null. */
  resultCorrect: boolean | null;
  exact: boolean | null;
  points: 0 | 1 | 3 | null;
  fixture: WrappedFixture;
  pick: WrappedPick;
};

export type RoundRow = WrappedRound & { month: string; playedMs: number; format: WrappedCompetitionFormat };

export type WrappedCtx = {
  input: WrappedInput;
  tz: string;
  memberIds: string[];
  months: string[];
  formatOf: Map<string, WrappedCompetitionFormat>;
  fixtures: Map<string, WrappedFixture>;
  ledger: LedgerRow[];
  byUser: Map<string, LedgerRow[]>;
  byFixture: Map<string, LedgerRow[]>;
  /** Settled rounds (outcome 'settled'), ordered by playedAt then roundId. */
  rounds: RoundRow[];
  orphanPicks: number;
};

export const scoreSign = (h: number, a: number): WrappedOutcome => (h > a ? "home" : h < a ? "away" : "draw");

/** 3 / 1 / 0 — the one scoring rule for every pick in Wrapped. */
export function ledgerPoints(exact: boolean, resultCorrect: boolean): 0 | 1 | 3 {
  return exact ? 3 : resultCorrect ? 1 : 0;
}

export function isGradedFixture(f: WrappedFixture): boolean {
  return f.state === "final" && f.ftHome != null && f.ftAway != null;
}

/** The graded outcome of a final fixture (knockout → advancer), or null. */
export function actualOutcome(f: WrappedFixture): WrappedOutcome | null {
  if (!isGradedFixture(f)) return null;
  return gradeOutcome({ ftHome: f.ftHome!, ftAway: f.ftAway!, isKnockout: f.isKnockout, advancer: f.advancer });
}

export function ledgerRow(pick: WrappedPick, fixture: WrappedFixture, format: WrappedCompetitionFormat, tz: string): LedgerRow {
  const pickOutcome: WrappedOutcome = pick.outcome ?? scoreSign(pick.predHome, pick.predAway);
  const graded = isGradedFixture(fixture);
  let resultCorrect: boolean | null = null;
  let exact: boolean | null = null;
  let points: 0 | 1 | 3 | null = null;
  if (graded) {
    const entry: Entry = {
      outcome: pickOutcome,
      predHome: pick.predHome,
      predAway: pick.predAway,
      ftHome: fixture.ftHome!,
      ftAway: fixture.ftAway!,
      isKnockout: fixture.isKnockout,
      advancer: fixture.advancer,
      net: null,
      kickoffMs: Date.parse(fixture.kickoffAt),
      homeLabel: fixture.homeName,
      awayLabel: fixture.awayName,
    };
    resultCorrect = isCorrect(entry);
    exact = isExact(entry);
    points = ledgerPoints(exact, resultCorrect);
  }
  return {
    userId: pick.userId,
    fixtureId: fixture.fixtureId,
    roundId: pick.roundId,
    competitionId: fixture.competitionId,
    format,
    month: monthKey(fixture.kickoffAt, tz),
    kickoffAt: fixture.kickoffAt,
    kickoffMs: Date.parse(fixture.kickoffAt),
    predHome: pick.predHome,
    predAway: pick.predAway,
    pickOutcome,
    graded,
    ftHome: graded ? fixture.ftHome : null,
    ftAway: graded ? fixture.ftAway : null,
    resultCorrect,
    exact,
    points,
    fixture,
    pick,
  };
}

export const byKickoff = (a: LedgerRow, b: LedgerRow): number =>
  a.kickoffMs - b.kickoffMs || cmpStr(a.fixtureId, b.fixtureId) || cmpStr(a.userId, b.userId);

export const byPlayed = (a: RoundRow, b: RoundRow): number => a.playedMs - b.playedMs || cmpStr(a.roundId, b.roundId);

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const cur = m.get(k);
  if (cur) cur.push(v);
  else m.set(k, [v]);
}

export function buildContext(input: WrappedInput): WrappedCtx {
  const tz = input.timeZone;
  const formatOf = new Map(input.competitions.map((c) => [c.competitionId, c.format] as const));
  const fixtures = new Map(input.fixtures.map((f) => [f.fixtureId, f] as const));
  const memberIds = input.members.map((m) => m.userId).sort(cmpStr);
  const ledger: LedgerRow[] = [];
  let orphanPicks = 0;
  for (const p of input.picks) {
    const f = fixtures.get(p.fixtureId);
    if (!f) { orphanPicks++; continue; }
    ledger.push(ledgerRow(p, f, formatOf.get(f.competitionId) ?? (f.gwNumber != null ? "league" : "cup"), tz));
  }
  ledger.sort(byKickoff);
  const byUser = new Map<string, LedgerRow[]>(memberIds.map((id) => [id, []]));
  const byFixture = new Map<string, LedgerRow[]>();
  for (const r of ledger) {
    push(byUser, r.userId, r);
    push(byFixture, r.fixtureId, r);
  }
  const rounds: RoundRow[] = input.rounds
    .filter((r) => r.outcome === "settled")
    .map((r) => ({
      ...r,
      month: monthKey(r.playedAt, tz),
      playedMs: Date.parse(r.playedAt),
      format: formatOf.get(r.competitionId) ?? (r.kind === "gameweek" ? "league" : "cup"),
    }))
    .sort(byPlayed);
  const monthKeys = [...ledger.map((r) => r.month), ...rounds.map((r) => r.month)].sort(cmpStr);
  const months = monthKeys.length ? monthSpan(monthKeys[0], monthKeys[monthKeys.length - 1]) : [];
  return { input, tz, memberIds, months, formatOf, fixtures, ledger, byUser, byFixture, rounds, orphanPicks };
}

// ── Refs ────────────────────────────────────────────────────────────────────────────────────

export function fixtureRef(f: WrappedFixture): FixtureRef {
  const graded = isGradedFixture(f);
  return {
    fixtureId: f.fixtureId,
    competitionId: f.competitionId,
    kickoffAt: f.kickoffAt,
    gwNumber: f.gwNumber,
    cupRound: f.cupRound,
    homeTeamId: f.homeTeamId,
    awayTeamId: f.awayTeamId,
    homeName: f.homeName,
    homeShort: f.homeShort,
    awayName: f.awayName,
    awayShort: f.awayShort,
    ftHome: graded ? f.ftHome : null,
    ftAway: graded ? f.ftAway : null,
  };
}

export const pickRef = (r: LedgerRow): PickRef => ({
  fixture: fixtureRef(r.fixture),
  predHome: r.predHome,
  predAway: r.predAway,
  points: r.points,
});

export function roundRef(ctx: WrappedCtx, r: WrappedRound): RoundRef {
  const f = r.kind === "match" && r.fixtureIds.length ? ctx.fixtures.get(r.fixtureIds[0]) : undefined;
  return {
    roundId: r.roundId,
    competitionId: r.competitionId,
    kind: r.kind,
    gwNumber: r.gwNumber,
    playedAt: r.playedAt,
    fixture: f ? fixtureRef(f) : null,
  };
}

// ── Aggregates ──────────────────────────────────────────────────────────────────────────────

export const graded = (rows: readonly LedgerRow[]): LedgerRow[] => rows.filter((r) => r.graded);

/** Sum of ledger points (ungraded rows count 0). */
export const pointsOf = (rows: readonly LedgerRow[]): number => rows.reduce((t, r) => t + (r.points ?? 0), 0);

export function memberRounds(ctx: WrappedCtx, userId: string): { round: RoundRow; netInr: number; isWinner: boolean }[] {
  const out: { round: RoundRow; netInr: number; isWinner: boolean }[] = [];
  for (const round of ctx.rounds) {
    const res = round.results.find((x) => x.userId === userId);
    if (res) out.push({ round, netInr: res.netInr, isWinner: res.isWinner });
  }
  return out;
}

export function aggregate(rows: readonly LedgerRow[], rounds: readonly { netInr: number }[]): WrappedAgg {
  let g = 0, points = 0, exacts = 0, hits = 0, gp = 0, gs = 0;
  for (const r of rows) {
    if (!r.graded) continue;
    g++;
    points += r.points!;
    if (r.exact) exacts++;
    if (r.points! > 0) hits++;
    gp += r.predHome + r.predAway;
    gs += r.ftHome! + r.ftAway!;
  }
  return {
    picks: rows.length,
    graded: g,
    points,
    exacts,
    hits,
    pointsPerPick: rate(points, g, WRAPPED_MIN.rate),
    resultRate: rate(hits, g, WRAPPED_MIN.rate),
    exactRate: rate(exacts, g, WRAPPED_MIN.rate),
    goalsPredicted: gp,
    goalsScored: gs,
    rounds: rounds.length,
    netInr: rounds.reduce((t, r) => t + r.netInr, 0),
  };
}

export function aggBreakdown(ctx: WrappedCtx, userId: string): WrappedAggBreakdown {
  const rows = ctx.byUser.get(userId) ?? [];
  const rounds = memberRounds(ctx, userId).map((x) => ({ ...x, month: x.round.month, comp: x.round.competitionId }));
  const comps = ctx.input.competitions.map((c) => c.competitionId);
  const byMonth: Record<string, WrappedAgg> = {};
  for (const m of ctx.months) byMonth[m] = aggregate(rows.filter((r) => r.month === m), rounds.filter((x) => x.month === m));
  const byCompetition: Record<string, WrappedAgg> = {};
  const byCompetitionMonth: Record<string, Record<string, WrappedAgg>> = {};
  for (const c of comps) {
    const cr = rows.filter((r) => r.competitionId === c);
    const cx = rounds.filter((x) => x.comp === c);
    byCompetition[c] = aggregate(cr, cx);
    byCompetitionMonth[c] = {};
    for (const m of ctx.months) {
      byCompetitionMonth[c][m] = aggregate(cr.filter((r) => r.month === m), cx.filter((x) => x.month === m));
    }
  }
  return { year: aggregate(rows, rounds), byMonth, byCompetition, byCompetitionMonth };
}
