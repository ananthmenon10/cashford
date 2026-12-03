import { describe, expect, it } from "vitest";
import {
  bellGoal,
  buildDrama,
  goalFest,
  heartbreakGoal,
  latestHeartbreak,
  rateBlock,
  regulationGoals,
  rightAtHalfTime,
  savedByTheBell,
} from "../../lib/wrapped-drama";
import type { WrappedGoal } from "../../lib/wrapped-input";
import { WRAPPED_MIN } from "../../lib/wrapped-rules";
import type { NullLog } from "../../lib/wrapped-util";
import { ctxOf, fx, lg, pk } from "./helpers";

const g = (minute: number, side: "home" | "away", scorer: string | null = `S${minute}`): WrappedGoal => ({ minute, side, scorer });

describe("goal timelines", () => {
  it("keeps regulation goals only (extra time dropped) and sorts by minute", () => {
    const f = fx("ko", { isKnockout: true, ftHome: 1, ftAway: 1, wentBeyond90: true, advancer: "home", goals: [g(88, "home"), g(30, "away"), g(105, "home")] });
    expect(regulationGoals(f)).toEqual([g(30, "away"), g(88, "home")]);
  });

  it("is null when the timeline cannot account for the 90' score", () => {
    expect(regulationGoals(fx("x", { ftHome: 2, ftAway: 0, goals: [g(10, "home")] }))).toBeNull();
    expect(regulationGoals(fx("x", { ftHome: 2, ftAway: 0, goals: null }))).toBeNull();
    expect(regulationGoals(fx("x", { ftHome: 0, ftAway: 0, goals: [] }))).toEqual([]);
  });
});

describe("heartbreak and the bell", () => {
  const ctx = ctxOf({
    fixtures: [
      lg("a", 1, 1, 2, { kickoffAt: "2026-08-22T10:00:00.000Z", goals: [g(20, "home"), g(60, "away"), g(89, "away", "Late")] }),
      lg("b", 1, 2, 1, { kickoffAt: "2026-08-23T10:00:00.000Z", goals: [g(10, "home"), g(50, "away"), g(93, "home", "Stoppage")] }),
      lg("c", 1, 1, 0, { kickoffAt: "2026-08-24T10:00:00.000Z", goals: null }),
    ],
    picks: [
      pk("u1", "a", 1, 1), // exact at 60', broken at 89'
      pk("u1", "b", 1, 1), // exact at 50', broken at 93'
      pk("u1", "c", 0, 0), // no timeline
      pk("u2", "b", 2, 1), // exact made at 93'
      pk("u2", "a", 0, 1), // right result made at 89'
      pk("u3", "a", 0, 0), // exact broken at 20'
    ],
  });
  const rows = (u: string) => ctx.byUser.get(u)!;

  it("finds the goal that broke an exact-so-far pick", () => {
    expect(heartbreakGoal(rows("u1")[0])?.minute).toBe(89);
    expect(heartbreakGoal(rows("u3")[0])?.minute).toBe(20);
    expect(heartbreakGoal(rows("u2")[0])).toBeNull(); // exact at full time is no heartbreak
    const h = latestHeartbreak(rows("u1"))!;
    expect(h).toMatchObject({ minute: 93, scorer: "Stoppage", side: "home" });
    expect(h.pick.fixture.fixtureId).toBe("b");
  });

  it("finds the latest goal that made a pick exact, or the right result", () => {
    const byFixture = (u: string, id: string) => rows(u).find((r) => r.fixtureId === id)!;
    expect(bellGoal(byFixture("u2", "b"))).toMatchObject({ kind: "exact", goal: { minute: 93 } });
    expect(bellGoal(byFixture("u2", "a"))).toMatchObject({ kind: "result", goal: { minute: 89 } });
    expect(savedByTheBell(rows("u2"))).toMatchObject({ minute: 93, kind: "exact", scorer: "Stoppage" });
    expect(savedByTheBell(rows("u1"))).toBeNull();
  });

  it("knockouts graded by who advanced never count as a 'result' save", () => {
    const k = ctxOf({
      fixtures: [fx("k", { isKnockout: true, ftHome: 2, ftAway: 1, advancer: "home", goals: [g(10, "home"), g(80, "away"), g(90, "home")] })],
      picks: [pk("u1", "k", 1, 0, { outcome: "home" })],
    });
    expect(bellGoal(k.byUser.get("u1")![0])).toBeNull();
  });
});

describe("half-time, ninety minutes, goal-fests", () => {
  it("right at half-time: pick equalled the HT score but not the FT score", () => {
    const c = ctxOf({
      fixtures: [
        fx("h1", { htHome: 1, htAway: 0, ftHome: 2, ftAway: 0 }),
        fx("h2", { htHome: 0, htAway: 0, ftHome: 0, ftAway: 0 }),
        fx("h3", { htHome: null, htAway: null, ftHome: 1, ftAway: 0 }),
      ],
      picks: [pk("u1", "h1", 1, 0), pk("u1", "h2", 0, 0), pk("u1", "h3", 0, 0)],
    });
    const ht = rightAtHalfTime(c.byUser.get("u1")!);
    expect(ht.count).toBe(1);
    expect(ht.eligible).toBe(2);
    expect(ht.examples.map((p) => p.fixture.fixtureId)).toEqual(["h1"]);
  });

  it("rate blocks and the goal-fest / bore-draw split", () => {
    const c = ctxOf({
      fixtures: [
        fx("f1", { ftHome: 3, ftAway: 1 }), fx("f2", { ftHome: 2, ftAway: 2 }), fx("f3", { ftHome: 4, ftAway: 0 }),
        fx("b1", { ftHome: 0, ftAway: 0 }), fx("b2", { ftHome: 1, ftAway: 0 }), fx("m1", { ftHome: 2, ftAway: 1 }),
      ],
      picks: [
        pk("u1", "f1", 3, 1), pk("u1", "f2", 1, 0), pk("u1", "f3", 1, 0),
        pk("u1", "b1", 0, 0), pk("u1", "b2", 2, 2), pk("u1", "m1", 2, 1),
      ],
    });
    const fest = goalFest(c.byUser.get("u1")!);
    expect(fest.fest).toEqual({ graded: 3, pointsPerPick: 4 / 3, resultRate: 2 / 3, exactRate: 1 / 3 });
    expect(fest.bore).toEqual({ graded: 2, pointsPerPick: null, resultRate: null, exactRate: null }); // under the bucket minimum
    expect(rateBlock([], 1)).toEqual({ graded: 0, pointsPerPick: null, resultRate: null, exactRate: null });
  });

  it("ninety minutes only: knockouts that went beyond 90", () => {
    const n = WRAPPED_MIN.bucket;
    const fs = Array.from({ length: n }, (_, i) =>
      fx(`k${i}`, { isKnockout: true, ftHome: 1, ftAway: 1, wentBeyond90: true, advancer: "home", kickoffAt: `2026-07-0${i + 1}T10:00:00.000Z` }),
    );
    const c = ctxOf({ fixtures: fs, picks: fs.map((f, i) => pk("u1", f.fixtureId, i === 0 ? 1 : 2, i === 0 ? 1 : 0, { outcome: "home" })) });
    const log: NullLog = [];
    const d = buildDrama(c, "u1", log);
    expect(d.ninetyMinutesOnly).toEqual({ graded: n, pointsPerPick: (3 + (n - 1)) / n, resultRate: 1, exactRate: 1 / n });
    expect(d.rightAtHalfTime).toBeNull();
    expect(log.map((x) => x.key)).toContain("drama.rightAtHalfTime");
  });
});
