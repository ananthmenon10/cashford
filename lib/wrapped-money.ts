// Cashford Wrapped — money (rupees are real per ROUND only) and habits (deadline personality,
// body clock, attendance, second guesses, kickoff slots).

import type { WrappedPayment } from "./wrapped-input";
import type { DeadlineBucket, RoundNet, RunRef, WrappedHabits, WrappedMoney } from "./wrapped-view";
import { DEADLINE_BUCKETS, KICKOFF_BANDS, SECOND_GUESS_MS, WRAPPED_MIN } from "./wrapped-rules";
import { graded, memberRounds, pointsOf, roundRef, type LedgerRow, type WrappedCtx } from "./wrapped-ledger";
import { gate, longestRun, mean, median, noteNull, rate, zonedParts, type NullLog } from "./wrapped-util";

// ── Money ───────────────────────────────────────────────────────────────────────────────────

export function returnOnStake(netInr: number, stakedInr: number): number | null {
  return stakedInr > 0 ? netInr / stakedInr : null;
}

export function potRecord(ctx: WrappedCtx, userId: string): WrappedMoney["potRecord"] {
  const league = memberRounds(ctx, userId).filter((x) => x.round.format === "league");
  if (!league.length) return null;
  const won = league.filter((x) => x.isWinner);
  let biggest: (typeof won)[number] | null = null;
  for (const x of won) {
    const pot = x.round.potInr ?? 0;
    if (!biggest || pot > (biggest.round.potInr ?? 0) || (pot === (biggest.round.potInr ?? 0) && x.netInr > biggest.netInr)) biggest = x;
  }
  const pots = league.map((x) => x.round.potInr).filter((p): p is number => p != null);
  return {
    entered: league.length,
    won: won.length,
    biggestPotWon: biggest ? { ...roundRef(ctx, biggest.round), potInr: biggest.round.potInr ?? 0, netInr: biggest.netInr } : null,
    averagePotInr: mean(pots),
  };
}

/** Best (dir 1) or worst (dir -1) single round; the earliest wins a tie. */
export function extremeRound(ctx: WrappedCtx, userId: string, dir: 1 | -1): RoundNet | null {
  let best: ReturnType<typeof memberRounds>[number] | null = null;
  for (const x of memberRounds(ctx, userId)) if (!best || dir * (x.netInr - best.netInr) > 0) best = x;
  return best ? { ...roundRef(ctx, best.round), netInr: best.netInr } : null;
}

const HOUR_MS = 3_600_000;

export function confirmHours(p: WrappedPayment): number | null {
  if (!p.confirmedAt) return null;
  return (Date.parse(p.confirmedAt) - Date.parse(p.loggedAt)) / HOUR_MS;
}

export function settling(payments: readonly WrappedPayment[], userId: string): WrappedMoney["settling"] {
  const paid = payments.filter((p) => p.payerUserId === userId);
  const received = payments.filter((p) => p.receiverUserId === userId);
  const hours = received.map(confirmHours).filter((h): h is number => h != null);
  return {
    paidInr: paid.reduce((t, p) => t + p.amountInr, 0),
    paidCount: paid.length,
    receivedInr: received.reduce((t, p) => t + p.amountInr, 0),
    receivedCount: received.length,
    medianConfirmHours: hours.length >= WRAPPED_MIN.confirms ? median(hours) : null,
  };
}

export function buildMoney(ctx: WrappedCtx, userId: string, log: NullLog): WrappedMoney {
  const rounds = memberRounds(ctx, userId);
  const staked = rounds.reduce((t, x) => t + x.round.stakeInr, 0);
  const net = rounds.reduce((t, x) => t + x.netInr, 0);
  const pots = potRecord(ctx, userId);
  if (!pots) noteNull(log, userId, "money.potRecord", "no_data");
  const best = extremeRound(ctx, userId, 1);
  if (!best) noteNull(log, userId, "money.bestRound", "no_data");
  return {
    roundsEntered: rounds.length,
    stakedInr: staked,
    netInr: net,
    returnOnStake: gate(log, userId, "money.returnOnStake", rounds.length, WRAPPED_MIN.roundsForReturn, () => returnOnStake(net, staked)),
    potRecord: pots,
    bestRound: best,
    worstRound: extremeRound(ctx, userId, -1),
    settling: settling(ctx.input.payments, userId),
  };
}

// ── Habits ──────────────────────────────────────────────────────────────────────────────────

export function deadlineBucket(minutesBeforeLock: number): DeadlineBucket {
  if (minutesBeforeLock >= DEADLINE_BUCKETS.early) return "early";
  if (minutesBeforeLock >= DEADLINE_BUCKETS.sameDay) return "sameDay";
  if (minutesBeforeLock >= DEADLINE_BUCKETS.lastHour) return "lastHour";
  return "lastMinute";
}

/** Minutes between the last save and lock (null when the save time is unknown). */
export function minutesBeforeLock(r: LedgerRow): number | null {
  if (!r.pick.updatedAt) return null;
  return (Date.parse(r.pick.lockAt) - Date.parse(r.pick.updatedAt)) / 60_000;
}

export function deadline(ctx: WrappedCtx, rows: readonly LedgerRow[]) {
  const timed = rows.map((r) => ({ r, m: minutesBeforeLock(r) })).filter((x): x is { r: LedgerRow; m: number } => x.m != null);
  const med = median(timed.map((x) => x.m))!;
  return {
    samples: timed.length,
    medianMinutesBeforeLock: med,
    bucket: deadlineBucket(med),
    byMonth: ctx.months.map((month) => {
      const ms = timed.filter((x) => x.r.month === month).map((x) => x.m);
      return { month, samples: ms.length, medianMinutesBeforeLock: ms.length >= WRAPPED_MIN.timing ? median(ms) : null };
    }),
  };
}

export function bodyClock(ctx: WrappedCtx, rows: readonly LedgerRow[]) {
  const hours = new Array<number>(24).fill(0);
  let samples = 0;
  for (const r of rows) {
    const at = r.pick.updatedAt ?? r.pick.createdAt;
    if (!at) continue;
    hours[zonedParts(at, ctx.tz).hour]++;
    samples++;
  }
  const peakHour = hours.indexOf(Math.max(...hours));
  return { samples, hours, peakHour };
}

export function attendance(ctx: WrappedCtx, userId: string): WrappedHabits["attendance"] {
  const entered = new Set(memberRounds(ctx, userId).map((x) => x.round.roundId));
  const byCompetition: WrappedHabits["attendance"]["byCompetition"] = {};
  for (const c of ctx.input.competitions) {
    const avail = ctx.rounds.filter((r) => r.competitionId === c.competitionId);
    const n = avail.filter((r) => entered.has(r.roundId)).length;
    byCompetition[c.competitionId] = { entered: n, available: avail.length, rate: rate(n, avail.length) };
  }
  const run = longestRun(ctx.rounds, (r) => entered.has(r.roundId));
  const longestRunRef: RunRef | null = run
    ? {
        length: run.length,
        fromAt: ctx.rounds[run.start].playedAt,
        toAt: ctx.rounds[run.end].playedAt,
        fromRef: ctx.rounds[run.start].roundId,
        toRef: ctx.rounds[run.end].roundId,
      }
    : null;
  return { byCompetition, longestRun: longestRunRef };
}

export function secondGuesser(rows: readonly LedgerRow[]) {
  const cup = rows.filter((r) => r.format === "cup" && r.pick.createdAt && r.pick.updatedAt);
  const changed = cup.filter((r) => Date.parse(r.pick.updatedAt!) - Date.parse(r.pick.createdAt!) > SECOND_GUESS_MS).length;
  return { cupPicks: cup.length, changed, rate: cup.length ? changed / cup.length : 0 };
}

export function kickoffBand(hour: number): string {
  return KICKOFF_BANDS.find(([, from, to]) => hour >= from && hour < to)?.[0] ?? KICKOFF_BANDS[0][0];
}

export function kickoffSlots(ctx: WrappedCtx, rows: readonly LedgerRow[]): WrappedHabits["kickoffSlots"] {
  const g = graded(rows).map((r) => ({ r, p: zonedParts(r.kickoffAt, ctx.tz) }));
  const ppp = (xs: LedgerRow[]) => rate(pointsOf(xs), xs.length, WRAPPED_MIN.kickoffSlot);
  return {
    byWeekday: [0, 1, 2, 3, 4, 5, 6].map((weekday) => {
      const xs = g.filter((x) => x.p.weekday === weekday).map((x) => x.r);
      return { weekday, graded: xs.length, pointsPerPick: ppp(xs) };
    }),
    byBand: KICKOFF_BANDS.map(([band]) => {
      const xs = g.filter((x) => kickoffBand(x.p.hour) === band).map((x) => x.r);
      return { band, graded: xs.length, pointsPerPick: ppp(xs) };
    }),
  };
}

export function buildHabits(ctx: WrappedCtx, userId: string, log: NullLog): WrappedHabits {
  const rows = ctx.byUser.get(userId) ?? [];
  const timed = rows.filter((r) => r.pick.updatedAt).length;
  const clocked = rows.filter((r) => r.pick.updatedAt ?? r.pick.createdAt).length;
  const sg = secondGuesser(rows);
  return {
    deadline: gate(log, userId, "habits.deadline", timed, WRAPPED_MIN.timing, () => deadline(ctx, rows)),
    bodyClock: gate(log, userId, "habits.bodyClock", clocked, WRAPPED_MIN.timing, () => bodyClock(ctx, rows)),
    attendance: attendance(ctx, userId),
    secondGuesser: gate(log, userId, "habits.secondGuesser", sg.cupPicks, WRAPPED_MIN.secondGuess, () => sg),
    kickoffSlots: kickoffSlots(ctx, rows),
  };
}
