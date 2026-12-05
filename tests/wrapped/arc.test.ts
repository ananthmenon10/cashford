import { describe, expect, it } from "vitest";
import {
  balanceTrail,
  biggestComeback,
  buildArc,
  buildRace,
  competitionSelf,
  extremeBalance,
  extremeMonth,
  monthlyForm,
  pickRuns,
  roundsWonRun,
  yearHalves,
} from "../../lib/wrapped-arc";
import { WRAPPED_MIN } from "../../lib/wrapped-rules";
import type { NullLog } from "../../lib/wrapped-util";
import { ctxOf, fixtures, fx, lg, matchRound, pk, res } from "./helpers";

const raceInput = () => ({
  freezeAt: "2026-06-16T12:00:00.000Z",
  rounds: [
    matchRound("r1", "2026-06-10T10:00:00.000Z", [res("u1", 200), res("u2", -100), res("u3", -100)]),
    matchRound("r2", "2026-06-12T08:00:00.000Z", [res("u1", -150), res("u2", 300), res("u3", -150)]),
    matchRound("r3", "2026-06-12T14:00:00.000Z", [res("u1", 150), res("u2", -150)]),
    matchRound("r4", "2026-06-15T10:00:00.000Z", [res("u1", -75), res("u2", 75)]),
  ],
});

describe("the race", () => {
  it("tracks running balances, sole leaders and lead changes", () => {
    const race = buildRace(ctxOf(raceInput()));
    expect(race.steps.map((s) => s.balances)).toEqual([
      { u1: 200, u2: -100, u3: -100 },
      { u1: 50, u2: 200, u3: -250 },
      { u1: 200, u2: 50, u3: -250 },
      { u1: 125, u2: 125, u3: -250 },
    ]);
    expect(race.steps.map((s) => s.leaderId)).toEqual(["u1", "u2", "u1", null]);
    expect(race.steps.map((s) => s.leadChange)).toEqual([false, true, true, false]);
    expect(race.leadChanges).toBe(2);
    expect(race.lastLeadChangeAt).toBe("2026-06-12T14:00:00.000Z");
  });

  it("counts calendar days (IST) that end with a sole leader, through the freeze day", () => {
    // Jun 10–14 end with u1 on top (Jun 12 ends after r3); Jun 15–16 end tied.
    expect(buildRace(ctxOf(raceInput())).daysOnTop).toEqual({ u1: 5, u2: 0, u3: 0 });
  });

  it("is empty with no rounds", () => {
    const race = buildRace(ctxOf({}));
    expect(race).toEqual({ steps: [], leadChanges: 0, lastLeadChangeAt: null, daysOnTop: { u1: 0, u2: 0, u3: 0 } });
  });

  it("peak, trough and the biggest comeback come from rounds the member entered", () => {
    const ctx = ctxOf(raceInput());
    const race = buildRace(ctx);
    const u1 = balanceTrail(race, ctx, "u1");
    expect(extremeBalance(u1, 1)).toEqual({ netInr: 200, at: "2026-06-10T10:00:00.000Z", roundId: "r-r1" });
    expect(extremeBalance(u1, -1)?.netInr).toBe(50);
    expect(biggestComeback(u1)).toMatchObject({ from: { roundId: "r-r2", netInr: 50 }, to: { roundId: "r-r3", netInr: 200 }, gainInr: 150 });
    const u3 = balanceTrail(race, ctx, "u3");
    expect(u3.map((p) => p.netInr)).toEqual([-100, -250]);
    expect(biggestComeback(u3)).toBeNull();
  });
});

describe("months", () => {
  it("monthly form plots points per pick only above the monthly minimum", () => {
    const june = fixtures("j", WRAPPED_MIN.monthForm); // 1-0 wins
    const july = [fx("x1", { kickoffAt: "2026-07-10T10:00:00.000Z" })];
    const ctx = ctxOf({ fixtures: [...june, ...july], picks: [...june.map((f) => pk("u1", f.fixtureId, 1, 0)), pk("u1", "x1", 1, 0)] });
    const form = monthlyForm(ctx, "u1");
    expect(form[0]).toEqual({ month: "2026-06", graded: WRAPPED_MIN.monthForm, points: 3 * WRAPPED_MIN.monthForm, pointsPerPick: 3 });
    expect(form[1]).toEqual({ month: "2026-07", graded: 1, points: 3, pointsPerPick: null });
  });

  it("best / worst month skip months without rounds; earliest wins a tie", () => {
    const pts = [
      { month: "2026-06", rounds: 2, netInr: 100 },
      { month: "2026-07", rounds: 0, netInr: 0 },
      { month: "2026-08", rounds: 1, netInr: 100 },
      { month: "2026-09", rounds: 1, netInr: -300 },
    ];
    expect(extremeMonth(pts, 1)?.month).toBe("2026-06");
    expect(extremeMonth(pts, -1)?.month).toBe("2026-09");
    expect(extremeMonth([{ month: "2026-06", rounds: 0, netInr: 0 }], 1)).toBeNull();
  });
});

describe("runs across the competition boundary", () => {
  // points in kickoff order: c1 0, c2 1, c3 3 | l1 1, l2 3, l3 0, l4 0
  const fs = [
    fx("c1", { kickoffAt: "2026-07-01T10:00:00.000Z", ftHome: 1, ftAway: 0 }),
    fx("c2", { kickoffAt: "2026-07-02T10:00:00.000Z", ftHome: 1, ftAway: 0 }),
    fx("c3", { kickoffAt: "2026-07-03T10:00:00.000Z", ftHome: 1, ftAway: 0 }),
    lg("l1", 1, 2, 0, { kickoffAt: "2026-08-22T10:00:00.000Z" }),
    lg("l2", 1, 2, 0, { kickoffAt: "2026-08-23T10:00:00.000Z" }),
    lg("l3", 2, 2, 0, { kickoffAt: "2026-08-29T10:00:00.000Z" }),
    lg("l4", 2, 2, 0, { kickoffAt: "2026-08-30T10:00:00.000Z" }),
  ];
  const picks = [
    pk("u1", "c1", 0, 2), pk("u1", "c2", 2, 0), pk("u1", "c3", 1, 0),
    pk("u1", "l1", 1, 0), pk("u1", "l2", 2, 0), pk("u1", "l3", 0, 0), pk("u1", "l4", 1, 1),
  ];

  it("longest result streak, drought and exact gap", () => {
    const runs = pickRuns(ctxOf({ fixtures: fs, picks }).byUser.get("u1")!);
    expect(runs.longestResultStreak).toEqual({ length: 4, fromAt: "2026-07-02T10:00:00.000Z", toAt: "2026-08-23T10:00:00.000Z", fromRef: "c2", toRef: "l2" });
    expect(runs.longestDrought).toMatchObject({ length: 2, fromRef: "l3", toRef: "l4" });
    // non-exact runs: c1–c2 (2), l1 (1), l3–l4 (2) → the earliest wins the tie.
    expect(runs.longestExactGap).toMatchObject({ length: 2, fromRef: "c1", toRef: "c2" });
  });

  it("most rounds won in a row (rounds the member entered)", () => {
    const wins = [true, true, false, true, true, true];
    const rounds = wins.map((w, i) =>
      matchRound(`m${i}`, `2026-06-${10 + i}T10:00:00.000Z`, [res("u1", w ? 100 : -100), res("u2", w ? -100 : 100)]),
    );
    expect(roundsWonRun(ctxOf({ rounds }), "u1")).toMatchObject({ length: 3, fromRef: "r-m3", toRef: "r-m5" });
    expect(roundsWonRun(ctxOf({ rounds }), "u3")).toBeNull();
  });
});

describe("splits", () => {
  it("World Cup self vs Premier League self is gated per competition", () => {
    const cup = fixtures("c", WRAPPED_MIN.competitionSelf);
    const league = [lg("l1", 1, 1, 0, { kickoffAt: "2026-08-22T10:00:00.000Z" })];
    const ctx = ctxOf({
      fixtures: [...cup, ...league],
      picks: [...cup.map((f, i) => pk("u1", f.fixtureId, i % 2 ? 1 : 2, 0)), pk("u1", "l1", 1, 0)],
      rounds: [matchRound("c01", cup[0].kickoffAt, [res("u1", 100), res("u2", -100)])],
    });
    const log: NullLog = [];
    const self = competitionSelf(ctx, "u1", log);
    // half exact (3), half right result (1) → 2 points per pick.
    expect(self.wc).toMatchObject({ graded: WRAPPED_MIN.competitionSelf, rounds: 1, pointsPerPick: 2, resultRate: 1, exactRate: 0.5, netPerRound: 100 });
    expect(self.pl).toBeNull();
    expect(log).toEqual([{ scope: "u1", key: "arc.competitionSelf.pl", reason: "thin_sample", sample: 1, min: WRAPPED_MIN.competitionSelf }]);
  });

  it("year halves split graded picks at the midpoint", () => {
    const fs = fixtures("h", 2 * WRAPPED_MIN.halfSplit);
    const ctx = ctxOf({ fixtures: fs, picks: fs.map((f, i) => pk("u1", f.fixtureId, i < WRAPPED_MIN.halfSplit ? 1 : 0, 0)) });
    const halves = yearHalves(ctx.byUser.get("u1")!)!;
    expect(halves.first).toMatchObject({ graded: WRAPPED_MIN.halfSplit, pointsPerPick: 3, exactRate: 1, fromAt: fs[0].kickoffAt });
    expect(halves.second).toMatchObject({ graded: WRAPPED_MIN.halfSplit, pointsPerPick: 0, resultRate: 0, toAt: fs[fs.length - 1].kickoffAt });
  });

  it("halves are null (and audited) below the minimum", () => {
    const fs = fixtures("h", 2 * WRAPPED_MIN.halfSplit - 1);
    const ctx = ctxOf({ fixtures: fs, picks: fs.map((f) => pk("u1", f.fixtureId, 1, 0)) });
    const log: NullLog = [];
    const arc = buildArc(ctx, buildRace(ctx), "u1", log);
    expect(arc.halves).toBeNull();
    expect(log.find((n) => n.key === "arc.halves")).toMatchObject({ reason: "thin_sample", sample: WRAPPED_MIN.halfSplit - 1 });
  });

  it("a member with zero picks and zero rounds gets an empty but complete arc", () => {
    const ctx = ctxOf({});
    const log: NullLog = [];
    const arc = buildArc(ctx, buildRace(ctx), "u3", log);
    expect(arc).toMatchObject({ bestMonth: null, worstMonth: null, peak: null, trough: null, biggestComeback: null, halves: null, daysOnTop: 0 });
    expect(arc.runs).toEqual({ longestResultStreak: null, longestDrought: null, longestExactGap: null, mostRoundsWonInRow: null });
    expect(log.every((n) => n.scope === "u3")).toBe(true);
  });
});
