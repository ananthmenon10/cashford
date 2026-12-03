// Cashford Wrapped — drama: right at half-time, the latest heartbreak and the save at the bell
// (from goal timelines), ninety-minutes-only knockouts, goal-fests vs bore draws.

import type { WrappedFixture, WrappedGoal } from "./wrapped-input";
import type { GoalMoment, RateBlock, WrappedDrama } from "./wrapped-view";
import { BORE_MAX_GOALS, FEST_MIN_GOALS, MAX_EXAMPLES, WRAPPED_MIN } from "./wrapped-rules";
import { graded, pickRef, pointsOf, scoreSign, type LedgerRow, type WrappedCtx } from "./wrapped-ledger";
import { gate, noteNull, rate, type NullLog } from "./wrapped-util";

/** Regulation goals in match order: the first ftHome home goals and ftAway away goals (extra-time
 * goals dropped). Null when the timeline is missing or cannot account for the 90' score. */
export function regulationGoals(f: WrappedFixture): WrappedGoal[] | null {
  if (!f.goals || f.ftHome == null || f.ftAway == null) return null;
  const ordered = f.goals.map((g, i) => ({ g, i })).sort((a, b) => a.g.minute - b.g.minute || a.i - b.i).map((x) => x.g);
  let h = 0, a = 0;
  const out: WrappedGoal[] = [];
  for (const g of ordered) {
    if (g.side === "home" && h < f.ftHome) { h++; out.push(g); }
    else if (g.side === "away" && a < f.ftAway) { a++; out.push(g); }
  }
  return h === f.ftHome && a === f.ftAway ? out : null;
}

type State = { h: number; a: number };

function states(goals: readonly WrappedGoal[]): State[] {
  const out: State[] = [{ h: 0, a: 0 }];
  for (const g of goals) {
    const p = out[out.length - 1];
    out.push(g.side === "home" ? { h: p.h + 1, a: p.a } : { h: p.h, a: p.a + 1 });
  }
  return out;
}

/** The goal that broke a pick which was exact up to then and not exact at full time (latest such). */
export function heartbreakGoal(r: LedgerRow): WrappedGoal | null {
  if (!r.graded || r.exact) return null;
  const goals = regulationGoals(r.fixture);
  if (!goals) return null;
  const s = states(goals);
  let hit: WrappedGoal | null = null;
  for (let i = 0; i < goals.length; i++) {
    const wasExact = s[i].h === r.predHome && s[i].a === r.predAway;
    const isExact = s[i + 1].h === r.predHome && s[i + 1].a === r.predAway;
    if (wasExact && !isExact) hit = goals[i];
  }
  return hit;
}

/** The goal that made the pick exact (or, outside knockouts, the right result) for good. */
export function bellGoal(r: LedgerRow): { goal: WrappedGoal; kind: "exact" | "result" } | null {
  if (!r.graded || !r.points) return null;
  const goals = regulationGoals(r.fixture);
  if (!goals || !goals.length) return null;
  const s = states(goals);
  if (r.exact) return { goal: goals[goals.length - 1], kind: "exact" };
  if (r.fixture.isKnockout) return null;
  const finalSign = scoreSign(r.ftHome!, r.ftAway!);
  let hit: WrappedGoal | null = null;
  for (let i = 0; i < goals.length; i++) {
    if (scoreSign(s[i].h, s[i].a) !== finalSign && scoreSign(s[i + 1].h, s[i + 1].a) === finalSign) hit = goals[i];
  }
  return hit ? { goal: hit, kind: "result" } : null;
}

const later = (a: LedgerRow, b: LedgerRow) => a.kickoffMs > b.kickoffMs || (a.kickoffMs === b.kickoffMs && a.fixtureId > b.fixtureId);

export function latestHeartbreak(rows: readonly LedgerRow[]): GoalMoment | null {
  let best: { r: LedgerRow; g: WrappedGoal } | null = null;
  for (const r of rows) {
    const g = heartbreakGoal(r);
    if (g && (!best || g.minute > best.g.minute || (g.minute === best.g.minute && later(r, best.r)))) best = { r, g };
  }
  return best ? { minute: best.g.minute, scorer: best.g.scorer, side: best.g.side, pick: pickRef(best.r) } : null;
}

export function savedByTheBell(rows: readonly LedgerRow[]): (GoalMoment & { kind: "exact" | "result" }) | null {
  let best: { r: LedgerRow; g: WrappedGoal; kind: "exact" | "result" } | null = null;
  for (const r of rows) {
    const b = bellGoal(r);
    if (!b) continue;
    const better =
      !best ||
      b.goal.minute > best.g.minute ||
      (b.goal.minute === best.g.minute && b.kind === "exact" && best.kind === "result") ||
      (b.goal.minute === best.g.minute && b.kind === best.kind && later(r, best.r));
    if (better) best = { r, g: b.goal, kind: b.kind };
  }
  return best ? { minute: best.g.minute, scorer: best.g.scorer, side: best.g.side, pick: pickRef(best.r), kind: best.kind } : null;
}

export function rightAtHalfTime(rows: readonly LedgerRow[]) {
  const eligible = graded(rows).filter((r) => r.fixture.htHome != null && r.fixture.htAway != null);
  const hits = eligible.filter((r) => !r.exact && r.predHome === r.fixture.htHome && r.predAway === r.fixture.htAway);
  return { count: hits.length, eligible: eligible.length, examples: [...hits].reverse().slice(0, MAX_EXAMPLES).map(pickRef) };
}

export function rateBlock(rows: readonly LedgerRow[], min: number = WRAPPED_MIN.bucket): RateBlock {
  const g = graded(rows);
  return {
    graded: g.length,
    pointsPerPick: rate(pointsOf(g), g.length, min),
    resultRate: rate(g.filter((r) => r.points! > 0).length, g.length, min),
    exactRate: rate(g.filter((r) => r.exact).length, g.length, min),
  };
}

export function goalFest(rows: readonly LedgerRow[]) {
  const g = graded(rows);
  const total = (r: LedgerRow) => r.ftHome! + r.ftAway!;
  return { fest: rateBlock(g.filter((r) => total(r) >= FEST_MIN_GOALS)), bore: rateBlock(g.filter((r) => total(r) <= BORE_MAX_GOALS)) };
}

export function buildDrama(ctx: WrappedCtx, userId: string, log: NullLog): WrappedDrama {
  const rows = ctx.byUser.get(userId) ?? [];
  const ht = rightAtHalfTime(rows);
  const ninety = graded(rows).filter((r) => r.fixture.wentBeyond90);
  const heartbreak = latestHeartbreak(rows);
  if (!heartbreak) noteNull(log, userId, "drama.latestHeartbreak", "no_data");
  const bell = savedByTheBell(rows);
  if (!bell) noteNull(log, userId, "drama.savedByTheBell", "no_data");
  const fest = goalFest(rows);
  return {
    rightAtHalfTime: gate(log, userId, "drama.rightAtHalfTime", ht.eligible, WRAPPED_MIN.halfTime, () => ht),
    latestHeartbreak: heartbreak,
    savedByTheBell: bell,
    ninetyMinutesOnly: gate(log, userId, "drama.ninetyMinutesOnly", ninety.length, WRAPPED_MIN.bucket, () => rateBlock(ninety)),
    goalFest: gate(log, userId, "drama.goalFest", Math.max(fest.fest.graded, fest.bore.graded), WRAPPED_MIN.bucket, () => fest),
  };
}
