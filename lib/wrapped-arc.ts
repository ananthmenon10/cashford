// Cashford Wrapped — arc of the year: monthly form and money, the race, peaks and troughs,
// runs across the competition boundary, World Cup self vs Premier League self, year halves.

import type {
  BalancePoint,
  Comeback,
  CompetitionSelf,
  HalfSplit,
  MonthFormPoint,
  MonthNetPoint,
  RaceStep,
  RunRef,
  WrappedArc,
  WrappedRace,
} from "./wrapped-view";
import { WRAPPED_MIN } from "./wrapped-rules";
import { graded, memberRounds, pointsOf, roundRef, type LedgerRow, type WrappedCtx } from "./wrapped-ledger";
import { dayKey, gate, longestRun, nextDay, noteNull, rate, type NullLog } from "./wrapped-util";

export function monthlyForm(ctx: WrappedCtx, userId: string): MonthFormPoint[] {
  const rows = graded(ctx.byUser.get(userId) ?? []);
  return ctx.months.map((month) => {
    const m = rows.filter((r) => r.month === month);
    const points = pointsOf(m);
    return { month, graded: m.length, points, pointsPerPick: rate(points, m.length, WRAPPED_MIN.monthForm) };
  });
}

export function monthlyNet(ctx: WrappedCtx, userId: string): MonthNetPoint[] {
  const rounds = memberRounds(ctx, userId);
  return ctx.months.map((month) => {
    const m = rounds.filter((x) => x.round.month === month);
    return { month, rounds: m.length, netInr: m.reduce((t, x) => t + x.netInr, 0) };
  });
}

/** Best (dir 1) or worst (dir -1) month among months with at least one round; earliest wins ties. */
export function extremeMonth(points: readonly MonthNetPoint[], dir: 1 | -1): MonthNetPoint | null {
  let best: MonthNetPoint | null = null;
  for (const p of points) {
    if (!p.rounds) continue;
    if (!best || dir * (p.netInr - best.netInr) > 0) best = p;
  }
  return best;
}

// ── The race (room) ─────────────────────────────────────────────────────────────────────────

function soleLeader(balances: Record<string, number>, ids: readonly string[]): string | null {
  let top: string | null = null;
  let tie = false;
  for (const id of ids) {
    if (top == null || balances[id] > balances[top]) { top = id; tie = false; }
    else if (balances[id] === balances[top]) tie = true;
  }
  return tie ? null : top;
}

export function buildRace(ctx: WrappedCtx): WrappedRace {
  const ids = ctx.memberIds;
  const bal: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  const steps: RaceStep[] = [];
  let lastLeader: string | null = null;
  let leadChanges = 0;
  let lastLeadChangeAt: string | null = null;
  for (const round of ctx.rounds) {
    for (const res of round.results) if (res.userId in bal) bal[res.userId] += res.netInr;
    const leaderId = soleLeader(bal, ids);
    const leadChange = leaderId != null && lastLeader != null && leaderId !== lastLeader;
    if (leadChange) { leadChanges++; lastLeadChangeAt = round.playedAt; }
    if (leaderId != null) lastLeader = leaderId;
    steps.push({ round: roundRef(ctx, round), balances: { ...bal }, leaderId, leadChange });
  }
  return { steps, leadChanges, lastLeadChangeAt, daysOnTop: daysOnTop(ctx, steps) };
}

/** Calendar days (in tz) that END with each member as sole leader, from the first round's day to the freeze day. */
export function daysOnTop(ctx: WrappedCtx, steps: readonly RaceStep[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(ctx.memberIds.map((id) => [id, 0]));
  if (!steps.length) return out;
  const stepDays = steps.map((s) => dayKey(s.round.playedAt, ctx.tz));
  const lastStepDay = stepDays[stepDays.length - 1];
  const freezeDay = dayKey(ctx.input.freezeAt, ctx.tz);
  const endDay = freezeDay > lastStepDay ? freezeDay : lastStepDay;
  let i = -1;
  for (let d = stepDays[0]; d <= endDay; d = nextDay(d)) {
    while (i + 1 < steps.length && stepDays[i + 1] <= d) i++;
    const leader = i >= 0 ? steps[i].leaderId : null;
    if (leader) out[leader] += 1;
  }
  return out;
}

/** The member's balance after every round they entered. */
export function balanceTrail(race: WrappedRace, ctx: WrappedCtx, userId: string): BalancePoint[] {
  const entered = new Set(memberRounds(ctx, userId).map((x) => x.round.roundId));
  return race.steps
    .filter((s) => entered.has(s.round.roundId))
    .map((s) => ({ netInr: s.balances[userId] ?? 0, at: s.round.playedAt, roundId: s.round.roundId }));
}

export function extremeBalance(trail: readonly BalancePoint[], dir: 1 | -1): BalancePoint | null {
  let best: BalancePoint | null = null;
  for (const p of trail) if (!best || dir * (p.netInr - best.netInr) > 0) best = p;
  return best;
}

/** Largest rise from a running low to a later balance. Null when the balance never rose. */
export function biggestComeback(trail: readonly BalancePoint[]): Comeback | null {
  let low: BalancePoint | null = null;
  let best: Comeback | null = null;
  for (const p of trail) {
    if (low && p.netInr - low.netInr > (best?.gainInr ?? 0)) best = { from: low, to: p, gainInr: p.netInr - low.netInr };
    if (!low || p.netInr < low.netInr) low = p;
  }
  return best;
}

// ── Runs ────────────────────────────────────────────────────────────────────────────────────

function pickRun(rows: readonly LedgerRow[], pred: (r: LedgerRow) => boolean): RunRef | null {
  const run = longestRun(rows, pred);
  if (!run) return null;
  const a = rows[run.start], b = rows[run.end];
  return { length: run.length, fromAt: a.kickoffAt, toAt: b.kickoffAt, fromRef: a.fixtureId, toRef: b.fixtureId };
}

export function pickRuns(rows: readonly LedgerRow[]) {
  const g = graded(rows);
  return {
    longestResultStreak: pickRun(g, (r) => r.points! > 0),
    longestDrought: pickRun(g, (r) => r.points === 0),
    longestExactGap: pickRun(g, (r) => !r.exact),
  };
}

export function roundsWonRun(ctx: WrappedCtx, userId: string): RunRef | null {
  const rounds = memberRounds(ctx, userId);
  const run = longestRun(rounds, (x) => x.isWinner);
  if (!run) return null;
  const a = rounds[run.start].round, b = rounds[run.end].round;
  return { length: run.length, fromAt: a.playedAt, toAt: b.playedAt, fromRef: a.roundId, toRef: b.roundId };
}

// ── Splits ──────────────────────────────────────────────────────────────────────────────────

export function competitionSelf(ctx: WrappedCtx, userId: string, log: NullLog): Record<string, CompetitionSelf | null> {
  const rows = graded(ctx.byUser.get(userId) ?? []);
  const rounds = memberRounds(ctx, userId);
  const out: Record<string, CompetitionSelf | null> = {};
  for (const c of ctx.input.competitions) {
    const cr = rows.filter((r) => r.competitionId === c.competitionId);
    const cx = rounds.filter((x) => x.round.competitionId === c.competitionId);
    out[c.competitionId] = gate(log, userId, `arc.competitionSelf.${c.competitionId}`, cr.length, WRAPPED_MIN.competitionSelf, () => ({
      competitionId: c.competitionId,
      graded: cr.length,
      rounds: cx.length,
      pointsPerPick: rate(pointsOf(cr), cr.length),
      resultRate: rate(cr.filter((r) => r.points! > 0).length, cr.length),
      exactRate: rate(cr.filter((r) => r.exact).length, cr.length),
      netPerRound: rate(cx.reduce((t, x) => t + x.netInr, 0), cx.length),
    }));
  }
  return out;
}

function halfOf(rows: readonly LedgerRow[]): HalfSplit {
  return {
    graded: rows.length,
    fromAt: rows[0].kickoffAt,
    toAt: rows[rows.length - 1].kickoffAt,
    pointsPerPick: rate(pointsOf(rows), rows.length),
    resultRate: rate(rows.filter((r) => r.points! > 0).length, rows.length),
    exactRate: rate(rows.filter((r) => r.exact).length, rows.length),
  };
}

/** Split graded picks (kickoff order) at the midpoint; the first half takes floor(n/2). */
export function yearHalves(rows: readonly LedgerRow[]): { first: HalfSplit; second: HalfSplit } | null {
  const g = graded(rows);
  const mid = Math.floor(g.length / 2);
  if (mid < 1) return null;
  return { first: halfOf(g.slice(0, mid)), second: halfOf(g.slice(mid)) };
}

// ── Assemble ────────────────────────────────────────────────────────────────────────────────

export function buildArc(ctx: WrappedCtx, race: WrappedRace, userId: string, log: NullLog): WrappedArc {
  const rows = ctx.byUser.get(userId) ?? [];
  const net = monthlyNet(ctx, userId);
  const trail = balanceTrail(race, ctx, userId);
  const g = graded(rows).length;
  const bestMonth = extremeMonth(net, 1);
  if (!bestMonth) noteNull(log, userId, "arc.bestMonth", "no_data");
  const runs = { ...pickRuns(rows), mostRoundsWonInRow: roundsWonRun(ctx, userId) };
  for (const [k, v] of Object.entries(runs)) if (!v) noteNull(log, userId, `arc.runs.${k}`, "no_data");
  const comeback = biggestComeback(trail);
  if (!comeback) noteNull(log, userId, "arc.biggestComeback", "no_data", trail.length);
  return {
    monthlyForm: monthlyForm(ctx, userId),
    monthlyNet: net,
    bestMonth,
    worstMonth: extremeMonth(net, -1),
    daysOnTop: race.daysOnTop[userId] ?? 0,
    peak: extremeBalance(trail, 1),
    trough: extremeBalance(trail, -1),
    biggestComeback: comeback,
    runs,
    competitionSelf: competitionSelf(ctx, userId, log),
    halves: gate(log, userId, "arc.halves", Math.floor(g / 2), WRAPPED_MIN.halfSplit, () => yearHalves(rows)),
  };
}
