import { describe, expect, it } from "vitest";
import {
  bestReturning,
  buildDna,
  cleanSheetBelief,
  drawCourage,
  fingerprint,
  goalOptimism,
  halfRight,
  homeLean,
  mostCalled,
  oneGoalAway,
  rightMarginWrongScore,
  wastedFavourite,
} from "../../lib/wrapped-dna";
import { WRAPPED_MIN } from "../../lib/wrapped-rules";
import type { NullLog } from "../../lib/wrapped-util";
import { ctxOf, fx, pk } from "./helpers";

// [pick, 90' result]
const CASES: [[number, number], [number, number]][] = [
  [[1, 0], [1, 0]], // exact
  [[1, 0], [2, 0]], // result, one goal away
  [[1, 0], [2, 1]], // result, right margin
  [[1, 1], [0, 0]], // draw pick, result, right margin
  [[1, 1], [2, 1]], // draw pick, miss, one goal away
  [[0, 2], [1, 0]], // miss
  [[2, 2], [2, 2]], // exact draw
];

function sample() {
  const fixtures = CASES.map(([, [h, a]], i) => fx(`f${i + 1}`, { kickoffAt: `2026-06-${10 + i}T10:00:00.000Z`, ftHome: h, ftAway: a }));
  const picks = CASES.map(([[h, a]], i) => pk("u1", `f${i + 1}`, h, a));
  const ctx = ctxOf({ fixtures, picks });
  return { ctx, rows: ctx.byUser.get("u1")! };
}

describe("prediction DNA (hand-computed)", () => {
  const { ctx, rows } = sample();

  it("fingerprint: called vs occurred vs hits", () => {
    expect(fingerprint(rows)).toEqual([
      { home: 1, away: 0, called: 3, occurred: 2, hits: 1 },
      { home: 1, away: 1, called: 2, occurred: 0, hits: 0 },
      { home: 2, away: 2, called: 1, occurred: 1, hits: 1 },
      { home: 0, away: 2, called: 1, occurred: 0, hits: 0 },
      { home: 2, away: 1, called: 0, occurred: 2, hits: 0 },
      { home: 0, away: 0, called: 0, occurred: 1, hits: 0 },
      { home: 2, away: 0, called: 0, occurred: 1, hits: 0 },
    ]);
  });

  it("most called, wasted favourite and best returning", () => {
    expect(mostCalled(rows)).toEqual({ home: 1, away: 0, called: 3, hits: 1 });
    expect(wastedFavourite(rows, 2)).toEqual({ home: 1, away: 1, called: 2, hits: 0, hitRate: 0 });
    expect(bestReturning(rows, 2)).toEqual({ home: 1, away: 0, called: 3, points: 5, pointsPerCall: 5 / 3 });
    expect(wastedFavourite(rows, 4)).toBeNull();
  });

  it("goal optimism", () => {
    const g = goalOptimism(ctx, rows);
    expect(g.predictedPerPick).toBeCloseTo(13 / 7);
    expect(g.scoredPerPick).toBeCloseTo(14 / 7);
    expect(g.diffPerPick).toBeCloseTo(-1 / 7);
    expect(g.byMonth).toEqual([{ month: "2026-06", graded: 7, predictedPerPick: 13 / 7, scoredPerPick: 2 }]);
  });

  it("draw courage", () => {
    expect(drawCourage(rows)).toEqual({ graded: 7, drawPicks: 3, drawPickRate: 3 / 7, actualDrawRate: 2 / 7, drawPickHitRate: 2 / 3 });
  });

  it("home lean", () => {
    expect(homeLean(rows)).toEqual({ graded: 7, pick: { home: 3 / 7, draw: 3 / 7, away: 1 / 7 }, actual: { home: 5 / 7, draw: 2 / 7, away: 0 } });
  });

  it("clean-sheet belief", () => {
    expect(cleanSheetBelief(rows)).toEqual({ picks: 7, zeroPicks: 4, zeroPickRate: 4 / 7, zeroSides: 4, zeroHeld: 2, zeroHeldRate: 0.5 });
  });

  it("near misses", () => {
    expect(rightMarginWrongScore(rows)).toBe(2);
    expect(oneGoalAway(rows)).toBe(2);
    expect(halfRight(rows)).toEqual({ graded: 7, homeGoalsRate: 2 / 7, awayGoalsRate: 4 / 7 });
  });

  it("buildDna nulls the rate stats on a thin sample and audits why", () => {
    const log: NullLog = [];
    const dna = buildDna(ctx, "u1", log);
    expect(dna.range).toBe(4);
    expect(dna.mostCalled).toEqual({ home: 1, away: 0, called: 3, hits: 1 });
    expect(dna.drawCourage).toBeNull();
    expect(dna.wastedFavourite).toBeNull();
    expect(dna.rightMarginWrongScore).toBe(2);
    expect(log.map((n) => n.key).sort()).toEqual(
      ["dna.bestReturning", "dna.cleanSheetBelief", "dna.drawCourage", "dna.goalOptimism", "dna.halfRight", "dna.homeLean", "dna.wastedFavourite"],
    );
    expect(log.find((n) => n.key === "dna.drawCourage")).toEqual({ scope: "u1", key: "dna.drawCourage", reason: "thin_sample", sample: 7, min: WRAPPED_MIN.dna });
  });

  it("a member with no picks has an empty fingerprint and no_data nulls", () => {
    const log: NullLog = [];
    const dna = buildDna(ctx, "u2", log);
    expect(dna.fingerprint).toEqual([]);
    expect(dna.range).toBe(0);
    expect(dna.mostCalled).toBeNull();
    expect(log.every((n) => n.reason === "no_data")).toBe(true);
  });
});
