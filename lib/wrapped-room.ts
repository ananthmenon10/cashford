// Cashford Wrapped — the three of them: agreement, solo calls, consensus, the money triangle,
// monthly head-to-heads, photo finishes, luck vs skill, the year-long weekly labels, awards.

import type { WrappedOutcome } from "./wrapped-input";
import type {
  AwardWinner,
  HeadToHead,
  MoneyEdge,
  PairAgreement,
  PersonWrapped,
  PhotoFinishRound,
  RoomWrapped,
  SoloCalls,
  WrappedAwards,
  WrappedLabelTallies,
} from "./wrapped-view";
import { WRAPPED_MIN } from "./wrapped-rules";
import { isOneGoalAway } from "./wrapped-dna";
import { graded, pointsOf, roundRef, type LedgerRow, type WrappedCtx } from "./wrapped-ledger";
import { cmpStr, competitionRank, median, noteNull, rate, uniqueBest, type NullLog } from "./wrapped-util";
import { confirmHours } from "./wrapped-money";

export function pairs(ids: readonly string[]): [string, string][] {
  const s = [...ids].sort(cmpStr);
  const out: [string, string][] = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) out.push([s[i], s[j]]);
  return out;
}

/** Fixtures both members picked, as [aRow, bRow]. */
function shared(ctx: WrappedCtx, a: string, b: string): [LedgerRow, LedgerRow][] {
  const out: [LedgerRow, LedgerRow][] = [];
  for (const rows of ctx.byFixture.values()) {
    const ra = rows.find((r) => r.userId === a);
    const rb = rows.find((r) => r.userId === b);
    if (ra && rb) out.push([ra, rb]);
  }
  return out.sort((x, y) => x[0].kickoffMs - y[0].kickoffMs || cmpStr(x[0].fixtureId, y[0].fixtureId));
}

export function agreement(ctx: WrappedCtx, log: NullLog): PairAgreement[] {
  return pairs(ctx.memberIds).map(([a, b]) => {
    const s = shared(ctx, a, b);
    const sameResult = s.filter(([x, y]) => x.pickOutcome === y.pickOutcome).length;
    const sameExact = s.filter(([x, y]) => x.predHome === y.predHome && x.predAway === y.predAway).length;
    if (s.length < WRAPPED_MIN.agreement) noteNull(log, "room", `agreement.${a}.${b}`, s.length ? "thin_sample" : "no_data", s.length, WRAPPED_MIN.agreement);
    return {
      a,
      b,
      sharedFixtures: s.length,
      sameResultRate: rate(sameResult, s.length, WRAPPED_MIN.agreement),
      sameExactRate: rate(sameExact, s.length, WRAPPED_MIN.agreement),
    };
  });
}

/** Graded fixtures with at least two pickers, in kickoff order. */
function contested(ctx: WrappedCtx): LedgerRow[][] {
  return [...ctx.byFixture.values()]
    .map((rows) => graded(rows))
    .filter((rows) => rows.length >= 2)
    .sort((x, y) => x[0].kickoffMs - y[0].kickoffMs || cmpStr(x[0].fixtureId, y[0].fixtureId));
}

export function soloCalls(ctx: WrappedCtx): Record<string, SoloCalls> {
  const out: Record<string, SoloCalls> = Object.fromEntries(ctx.memberIds.map((id) => [id, { onlyRight: 0, onlyWrong: 0, soleWinnerCupInr: 0 }]));
  for (const rows of contested(ctx)) {
    const right = rows.filter((r) => r.points! > 0);
    const wrong = rows.filter((r) => r.points === 0);
    if (right.length === 1 && out[right[0].userId]) out[right[0].userId].onlyRight++;
    if (wrong.length === 1 && out[wrong[0].userId]) out[wrong[0].userId].onlyWrong++;
  }
  for (const round of ctx.rounds) {
    if (round.format !== "cup") continue;
    const winners = round.results.filter((r) => r.isWinner);
    if (winners.length === 1 && out[winners[0].userId]) out[winners[0].userId].soleWinnerCupInr += winners[0].netInr;
  }
  return out;
}

export function consensus(ctx: WrappedCtx): RoomWrapped["consensus"] {
  let fixtures = 0, correct = 0;
  for (const rows of contested(ctx)) {
    if (!rows.every((r) => r.pickOutcome === rows[0].pickOutcome)) continue;
    fixtures++;
    if (rows[0].resultCorrect) correct++;
  }
  return { fixtures, correct, rate: rate(correct, fixtures, WRAPPED_MIN.rate) };
}

export function moneyTriangle(ctx: WrappedCtx): MoneyEdge[] {
  return pairs(ctx.memberIds).map(([a, b]) => {
    let aNetInr = 0;
    for (const t of ctx.input.transfers) {
      if (t.fromUserId === b && t.toUserId === a) aNetInr += t.amountInr;
      if (t.fromUserId === a && t.toUserId === b) aNetInr -= t.amountInr;
    }
    return { a, b, aNetInr };
  });
}

export function headToHead(ctx: WrappedCtx): HeadToHead[] {
  return pairs(ctx.memberIds).map(([a, b]) => {
    const s = shared(ctx, a, b).filter(([x]) => x.graded);
    const monthsWon: Record<string, number> = { [a]: 0, [b]: 0 };
    const months = ctx.months.map((month) => {
      const m = s.filter(([x]) => x.month === month);
      const aPoints = pointsOf(m.map(([x]) => x));
      const bPoints = pointsOf(m.map(([, y]) => y));
      const winnerId = !m.length || aPoints === bPoints ? null : aPoints > bPoints ? a : b;
      if (winnerId) monthsWon[winnerId]++;
      return { month, shared: m.length, aPoints, bPoints, winnerId };
    });
    return { a, b, months, monthsWon };
  });
}

export function photoFinishes(ctx: WrappedCtx): RoomWrapped["photoFinishes"] {
  const tiebreak: PhotoFinishRound[] = [];
  const split: PhotoFinishRound[] = [];
  const byOnePoint: PhotoFinishRound[] = [];
  for (const round of ctx.rounds) {
    if (round.format !== "league") continue;
    const winners = round.results.filter((r) => r.isWinner);
    const others = round.results.filter((r) => !r.isWinner && r.points != null);
    const winPts = winners.length && winners.every((w) => w.points != null) ? Math.max(...winners.map((w) => w.points!)) : null;
    const margin = winPts != null && others.length ? winPts - Math.max(...others.map((o) => o.points!)) : null;
    const ref: PhotoFinishRound = { ...roundRef(ctx, round), winnerIds: winners.map((w) => w.userId).sort(cmpStr), margin };
    if (round.tiebreakUsed === "exacts" || round.tiebreakUsed === "goalError") tiebreak.push(ref);
    if (round.tiebreakUsed === "split" || winners.length > 1) split.push(ref);
    if (margin === 1 && winners.length === 1) byOnePoint.push(ref);
  }
  return { tiebreak, split, byOnePoint };
}

export function luckVsSkill(ctx: WrappedCtx, people: Record<string, PersonWrapped>): RoomWrapped["luckVsSkill"] {
  const points = Object.fromEntries(ctx.memberIds.map((id) => [id, people[id].totals.year.points]));
  const net = Object.fromEntries(ctx.memberIds.map((id) => [id, people[id].totals.year.netInr]));
  const pr = competitionRank(points);
  const nr = competitionRank(net);
  return ctx.memberIds.map((userId) => ({ userId, points: points[userId], netInr: net[userId], pointsRank: pr[userId], netRank: nr[userId] }));
}

export function roomSettling(ctx: WrappedCtx, log: NullLog): RoomWrapped["settling"] {
  const p = ctx.input.payments;
  const medians: { id: string; value: number }[] = [];
  for (const id of ctx.memberIds) {
    const hours = p.filter((x) => x.receiverUserId === id).map(confirmHours).filter((h): h is number => h != null);
    if (hours.length >= WRAPPED_MIN.confirms) medians.push({ id, value: median(hours)! });
  }
  const best = uniqueBest(medians, -1);
  if (!best) noteNull(log, "room", "settling.fastestConfirmer", medians.length ? "tie" : "no_data", medians.length);
  return {
    payments: p.length,
    totalInr: p.reduce((t, x) => t + x.amountInr, 0),
    fastestConfirmer: best ? { userId: best.id, value: best.value, runnerUpValue: best.runnerUp } : null,
  };
}

// ── Weekly labels, year-long ────────────────────────────────────────────────────────────────

/** The unique most-picked outcome among a fixture's pickers (null on a tie or < 2 pickers). */
export function modalPick(rows: readonly LedgerRow[]): WrappedOutcome | null {
  if (rows.length < 2) return null;
  const counts = new Map<WrappedOutcome, number>();
  for (const r of rows) counts.set(r.pickOutcome, (counts.get(r.pickOutcome) ?? 0) + 1);
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return sorted.length > 1 && sorted[1][1] === sorted[0][1] ? null : sorted[0][0];
}

export function labelTallies(ctx: WrappedCtx): Record<string, WrappedLabelTallies> {
  const out: Record<string, WrappedLabelTallies> = Object.fromEntries(
    ctx.memberIds.map((id) => [id, { oracle: 0, nearly: 0, crowd: 0, maverick: 0 }]),
  );
  for (const r of ctx.ledger) if (out[r.userId] && isOneGoalAway(r)) out[r.userId].nearly++;
  for (const rows of contested(ctx)) {
    const modal = modalPick(rows);
    if (!modal) continue;
    for (const r of rows) {
      if (!out[r.userId]) continue;
      if (r.pickOutcome === modal) out[r.userId].crowd++;
      else if (r.points! > 0) out[r.userId].maverick++;
    }
  }
  for (const round of ctx.rounds) {
    if (round.format !== "league") continue;
    const exacts = new Map<string, number>();
    for (const r of ctx.ledger) {
      if (r.roundId !== round.roundId || !r.graded) continue;
      exacts.set(r.userId, (exacts.get(r.userId) ?? 0) + (r.exact ? 1 : 0));
    }
    const best = uniqueBest([...exacts.entries()].map(([id, value]) => ({ id, value })));
    if (best && best.value > 0 && out[best.id]) out[best.id].oracle++;
  }
  return out;
}

// ── Awards ──────────────────────────────────────────────────────────────────────────────────

/** Award to the unique best value (dir 1 highest, -1 lowest); null on a tie or no candidates. */
export function award(
  log: NullLog,
  key: string,
  candidates: { id: string; value: number | null }[],
  dir: 1 | -1 = 1,
  requirePositive = false,
): AwardWinner | null {
  const vals = candidates.filter((c): c is { id: string; value: number } => c.value != null);
  if (!vals.length || (requirePositive && !vals.some((c) => c.value > 0))) return noteNull(log, "room", `awards.${key}`, "no_data", vals.length);
  const best = uniqueBest(vals, dir);
  if (!best) return noteNull(log, "room", `awards.${key}`, "tie", vals.length);
  return { userId: best.id, value: best.value, runnerUpValue: best.runnerUp };
}

export function awards(ctx: WrappedCtx, people: Record<string, PersonWrapped>, log: NullLog): WrappedAwards {
  const ids = ctx.memberIds;
  const pick = (f: (p: PersonWrapped) => number | null) => ids.map((id) => ({ id, value: f(people[id]) }));
  return {
    oracle: award(log, "oracle", pick((p) => p.totals.year.exacts), 1, true),
    maverick: award(log, "maverick", pick((p) => p.labels.maverick), 1, true),
    banker: award(log, "banker", pick((p) => p.money.returnOnStake)),
    lastMinute: award(log, "lastMinute", pick((p) => p.habits.deadline?.medianMinutesBeforeLock ?? null), -1),
    heartbreaker: award(log, "heartbreaker", pick((p) => p.drama.rightAtHalfTime?.count ?? null), 1, true),
    botBeater: award(log, "botBeater", pick((p) => p.odds.botTest?.margin ?? null), 1, true),
    signatureScoreline: Object.fromEntries(
      ids.map((id) => {
        const mc = people[id].dna.mostCalled;
        return [id, mc ? { home: mc.home, away: mc.away, called: mc.called } : null];
      }),
    ),
  };
}
