import { describe, expect, it } from "vitest";
import { aggBreakdown, aggregate, buildContext, ledgerPoints, ledgerRow } from "../../lib/wrapped-ledger";
import { WRAPPED_MIN } from "../../lib/wrapped-rules";
import { ctxOf, fx, gwRound, input, lg, matchRound, pk, res } from "./helpers";

const TZ = "Asia/Kolkata";

describe("ledger grading — one rule everywhere", () => {
  it("scores 3 / 1 / 0", () => {
    expect(ledgerPoints(true, true)).toBe(3);
    expect(ledgerPoints(false, true)).toBe(1);
    expect(ledgerPoints(false, false)).toBe(0);
  });

  it("group cup fixture: exact 3, right sign 1, wrong 0", () => {
    const f = fx("f", { ftHome: 2, ftAway: 1 });
    expect(ledgerRow(pk("u1", "f", 2, 1, { outcome: "home" }), f, "cup", TZ).points).toBe(3);
    expect(ledgerRow(pk("u1", "f", 1, 0, { outcome: "home" }), f, "cup", TZ).points).toBe(1);
    expect(ledgerRow(pk("u1", "f", 1, 1, { outcome: "draw" }), f, "cup", TZ).points).toBe(0);
  });

  it("cup picks use the stored outcome (analytics convention), not the scoreline sign", () => {
    const f = fx("f", { ftHome: 2, ftAway: 0 });
    // Stored outcome "draw" with a 1-0 scoreline: the stored outcome is graded.
    const r = ledgerRow(pk("u1", "f", 1, 0, { outcome: "draw" }), f, "cup", TZ);
    expect(r.resultCorrect).toBe(false);
    expect(r.points).toBe(0);
  });

  it("knockout: correct result = who advanced (stored outcome); exact = 90' score", () => {
    const f = fx("ko", { isKnockout: true, cupRound: "r16", ftHome: 1, ftAway: 1, wentBeyond90: true, advancer: "away" });
    const row = (h: number, a: number, outcome: "home" | "away" | "draw") => ledgerRow(pk("u1", "ko", h, a, { outcome }), f, "cup", TZ);
    expect(row(1, 1, "away").points).toBe(3);
    // Exact 90' score still earns 3 even if the advancer was wrong.
    expect(row(1, 1, "home").points).toBe(3);
    expect(row(1, 1, "home").resultCorrect).toBe(false);
    expect(row(0, 0, "away").points).toBe(1);
    expect(row(0, 2, "away").points).toBe(1);
    expect(row(2, 1, "home").points).toBe(0);
  });

  it("league picks derive their outcome from the scoreline", () => {
    const f = lg("l", 1, 0, 0);
    const r = ledgerRow(pk("u1", "l", 2, 2), f, "league", TZ);
    expect(r.pickOutcome).toBe("draw");
    expect(r.points).toBe(1);
  });

  it("void fixtures are kept but never graded", () => {
    const f = lg("v", 1, 0, 0, { state: "void", ftHome: null, ftAway: null });
    const r = ledgerRow(pk("u1", "v", 0, 0), f, "league", TZ);
    expect(r.graded).toBe(false);
    expect(r.points).toBeNull();
    expect(r.exact).toBeNull();
  });

  it("buckets months in the league time zone (IST)", () => {
    // 19:00 UTC on 30 June is 00:30 IST on 1 July.
    const f = fx("f", { kickoffAt: "2026-06-30T19:00:00.000Z" });
    expect(ledgerRow(pk("u1", "f", 1, 0), f, "cup", TZ).month).toBe("2026-07");
  });
});

describe("context", () => {
  it("drops orphan picks, orders by kickoff and spans months contiguously", () => {
    const ctx = ctxOf({
      fixtures: [fx("b", { kickoffAt: "2026-09-02T10:00:00.000Z" }), fx("a", { kickoffAt: "2026-06-12T10:00:00.000Z" })],
      picks: [pk("u1", "b", 1, 0), pk("u1", "a", 1, 0), pk("u1", "missing", 1, 0)],
    });
    expect(ctx.orphanPicks).toBe(1);
    expect(ctx.ledger.map((r) => r.fixtureId)).toEqual(["a", "b"]);
    expect(ctx.months).toEqual(["2026-06", "2026-07", "2026-08", "2026-09"]);
    expect(ctx.byUser.get("u2")).toEqual([]);
  });

  it("keeps only settled rounds, ordered by playedAt", () => {
    const ctx = ctxOf({
      rounds: [
        matchRound("x", "2026-06-20T10:00:00.000Z", []),
        matchRound("y", "2026-06-10T10:00:00.000Z", []),
        matchRound("z", "2026-06-01T10:00:00.000Z", [], { outcome: "void" }),
      ],
    });
    expect(ctx.rounds.map((r) => r.roundId)).toEqual(["r-y", "r-x"]);
  });
});

describe("aggregates", () => {
  it("counts picks, points, hits, goals and money; rates null under the minimum", () => {
    const ctx = ctxOf({
      fixtures: [fx("a", { ftHome: 2, ftAway: 1 }), fx("b", { ftHome: 0, ftAway: 0 }), lg("v", 1, 0, 0, { state: "void", ftHome: null, ftAway: null })],
      picks: [pk("u1", "a", 2, 1), pk("u1", "b", 1, 0), pk("u1", "v", 3, 3)],
    });
    const agg = aggregate(ctx.byUser.get("u1")!, [{ netInr: 100 }, { netInr: -40 }]);
    expect(agg).toMatchObject({ picks: 3, graded: 2, points: 3, exacts: 1, hits: 1, goalsPredicted: 4, goalsScored: 3, rounds: 2, netInr: 60 });
    expect(WRAPPED_MIN.rate).toBeGreaterThan(2);
    expect(agg.pointsPerPick).toBeNull();
    expect(agg.resultRate).toBeNull();
  });

  it("rates appear once graded reaches the minimum", () => {
    const fs = Array.from({ length: WRAPPED_MIN.rate }, (_, i) => fx(`f${i}`, { ftHome: 1, ftAway: 0 }));
    const ctx = ctxOf({ fixtures: fs, picks: fs.map((f, i) => pk("u1", f.fixtureId, i === 0 ? 1 : 2, 0)) });
    const agg = aggregate(ctx.byUser.get("u1")!, []);
    expect(agg.points).toBe(3 + 1 * (WRAPPED_MIN.rate - 1));
    expect(agg.pointsPerPick).toBeCloseTo(agg.points / WRAPPED_MIN.rate);
    expect(agg.exactRate).toBeCloseTo(1 / WRAPPED_MIN.rate);
  });

  it("breaks down by month and competition; parts sum to the year", () => {
    const i = input({
      fixtures: [
        fx("c1", { kickoffAt: "2026-06-20T10:00:00.000Z" }),
        fx("c2", { kickoffAt: "2026-07-05T10:00:00.000Z" }),
        lg("l1", 1, 1, 1, { kickoffAt: "2026-08-22T10:00:00.000Z" }),
      ],
      picks: [pk("u1", "c1", 1, 0), pk("u1", "c2", 0, 1), pk("u1", "l1", 1, 1, { roundId: "gw-1" })],
      rounds: [
        matchRound("c1", "2026-06-20T10:00:00.000Z", [res("u1", 100), res("u2", -100)]),
        matchRound("c2", "2026-07-05T10:00:00.000Z", [res("u1", -100), res("u2", 100)]),
        gwRound(1, "2026-08-22T10:00:00.000Z", ["l1"], [res("u1", 200), res("u2", -200)]),
      ],
    });
    const b = aggBreakdown(buildContext(i), "u1");
    expect(Object.keys(b.byMonth)).toEqual(["2026-06", "2026-07", "2026-08"]);
    expect(b.byMonth["2026-06"]).toMatchObject({ picks: 1, points: 3, netInr: 100 });
    expect(b.byMonth["2026-07"]).toMatchObject({ picks: 1, points: 0, netInr: -100 });
    expect(b.byCompetition.wc).toMatchObject({ picks: 2, points: 3, rounds: 2, netInr: 0 });
    expect(b.byCompetition.pl).toMatchObject({ picks: 1, points: 3, rounds: 1, netInr: 200 });
    expect(b.byCompetitionMonth.pl["2026-06"].picks).toBe(0);
    expect(b.year).toMatchObject({ picks: 3, points: 6, netInr: 200, rounds: 3 });
  });
});
