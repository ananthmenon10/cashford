import { describe, expect, it } from "vitest";
import {
  computeRootFor,
  levelFixtureIds,
  potShares,
  selectRowFixtures,
  swingFor,
  type RootForEntrant,
  type RootForFixture,
  type Score,
} from "./root-for";

// Real PES Bois GW15 (2026-27) picks and stored expected goals, at the deadline.
const FX: [string, number, number][] = [
  ["IPS", 1.187, 1.639], ["FUL", 1.328, 1.498], ["LIV", 1.727, 1.277], ["MCI", 2.103, 1.209],
  ["SUN", 0.919, 1.322], ["BHA", 1.809, 1.017], ["ARS", 1.908, 0.961], ["COV", 1.241, 1.749],
  ["CRY", 1.421, 1.669], ["HUL", 0.938, 1.631],
];
const P: Record<string, Score[]> = {
  // [A, H, U]
  IPS: [[0, 1], [1, 2], [1, 2]], FUL: [[1, 1], [1, 2], [1, 1]], LIV: [[2, 1], [2, 1], [2, 1]],
  MCI: [[2, 1], [2, 1], [3, 2]], SUN: [[1, 0], [1, 1], [0, 0]], BHA: [[2, 1], [2, 0], [2, 0]],
  ARS: [[1, 0], [1, 0], [2, 0]], COV: [[1, 2], [1, 2], [1, 3]], CRY: [[1, 2], [1, 1], [2, 2]],
  HUL: [[0, 1], [1, 1], [0, 1]],
};
const fixtures = (over: Partial<Record<string, Partial<RootForFixture>>> = {}): RootForFixture[] =>
  FX.map(([id, lh, la]) => ({
    fixtureId: id, state: "active", status: "scheduled", minute: null, homeScore: null, awayScore: null,
    lambdaHome: lh, lambdaAway: la, ...(over[id] ?? {}),
  }));
const entrant = (userId: string, col: number, star: string): RootForEntrant => ({
  userId,
  starFixtureId: star,
  picks: Object.fromEntries(Object.entries(P).map(([id, picks]) => [id, picks[col]])),
});
const A = entrant("A", 0, "ARS");
const H = entrant("H", 1, "ARS");
const U = entrant("U", 2, "COV");

describe("potShares (W3–W6)", () => {
  const e = (userId: string, pick: Score): RootForEntrant => ({ userId, picks: { f: pick } });
  it("most points wins", () => {
    expect(potShares([e("a", [1, 0]), e("b", [0, 1])], ["f"], [[1, 0]], false)).toEqual([1, 0]);
  });
  it("equal points: lower goal error wins", () => {
    expect(potShares([e("a", [2, 0]), e("b", [4, 0])], ["f"], [[1, 0]], false)).toEqual([1, 0]);
  });
  it("full tie splits", () => {
    expect(potShares([e("a", [1, 0]), e("b", [1, 0])], ["f"], [[1, 0]], false)).toEqual([0.5, 0.5]);
  });
  it("a star doubles points but an exact counts once", () => {
    const a = { userId: "a", picks: { f: [1, 0] as Score, g: [0, 0] as Score }, starFixtureId: "f" };
    const b = { userId: "b", picks: { f: [9, 0] as Score, g: [1, 1] as Score } };
    // a: 2 (starred result) + 0 ; b: 1 + 1 → a wins on points
    expect(potShares([a, b], ["f", "g"], [[2, 0], [1, 2]], true)).toEqual([1, 0]);
  });
});

describe("row selection", () => {
  it("the GW15 example: 2–1 against two 1–0s is +2, not +3", () => {
    const me = { userId: "me", picks: { f: [2, 1] as Score } };
    const r = [{ userId: "x", picks: { f: [1, 0] as Score } }, { userId: "y", picks: { f: [1, 0] as Score } }];
    expect(swingFor(me, r, "f", [2, 1], false)).toBe(2);
  });
  it("GW15 rows per player match the canvas boards", () => {
    const fx = fixtures();
    expect(selectRowFixtures(A, [H, U], fx, true).map((r) => r.fixtureId)).toEqual(["IPS", "SUN", "BHA", "CRY"]);
    expect(selectRowFixtures(H, [A, U], fx, true).map((r) => r.fixtureId)).toEqual(["FUL", "SUN", "CRY", "HUL"]);
    expect(selectRowFixtures(U, [A, H], fx, true).map((r) => r.fixtureId)).toEqual(["MCI", "SUN", "COV", "CRY"]);
  });
  it("caps at 6 rows and 3 at +2", () => {
    const ids = Array.from({ length: 10 }, (_, i) => `f${i}`);
    const fx = ids.map((fixtureId) => ({ fixtureId, state: "active" as const, status: "scheduled", minute: null, homeScore: null, awayScore: null, lambdaHome: null, lambdaAway: null }));
    const me = { userId: "me", picks: Object.fromEntries(ids.map((id) => [id, [2, 1] as Score])) };
    const twos = { userId: "x", picks: Object.fromEntries(ids.map((id) => [id, [1, 0] as Score])) };
    expect(selectRowFixtures(me, [twos], fx, false)).toHaveLength(3);
    const threes = { userId: "y", picks: Object.fromEntries(ids.map((id) => [id, [0, 1] as Score])) };
    expect(selectRowFixtures(me, [threes], fx, false)).toHaveLength(6);
  });
  it("level fixtures: everyone on the same score (and same star status)", () => {
    expect(levelFixtureIds({ fixtures: fixtures(), entrants: [A, H, U], starPick: true })).toEqual(["LIV"]);
  });
});

describe("computeRootFor on GW15 at the deadline", () => {
  const result = computeRootFor({ viewerId: "A", starPick: true, fixtures: fixtures(), entrants: [A, H, U] })!;
  it("win chances sum to 1 and match the simulation shown on the canvas (±4 points)", () => {
    const w = result.winChance;
    expect(w.A + w.H + w.U).toBeCloseTo(1, 6);
    expect(Math.abs(w.A - 0.39)).toBeLessThan(0.04);
    expect(Math.abs(w.H - 0.36)).toBeLessThan(0.04);
    expect(Math.abs(w.U - 0.25)).toBeLessThan(0.04);
  });
  it("each row's chance if it lands is above the current chance", () => {
    for (const row of result.rows) expect(row.winIfPick!).toBeGreaterThan(result.winChance.A);
  });
  it("is deterministic for the same state", () => {
    const again = computeRootFor({ viewerId: "A", starPick: true, fixtures: fixtures(), entrants: [A, H, U] })!;
    expect(again.winChance).toEqual(result.winChance);
  });
  it("dread lists Utki's starred Coventry 1–3 first", () => {
    expect(result.dread[0]).toMatchObject({ fixtureId: "COV", score: [1, 3], starredBy: ["U"] });
  });
  it("a live row whose exact score is gone falls back to the result", () => {
    const live = computeRootFor({
      viewerId: "A", starPick: true, entrants: [A, H, U],
      fixtures: fixtures({ SUN: { status: "live", minute: 60, homeScore: 2, awayScore: 0 } }),
    })!;
    const sun = live.rows.find((r) => r.fixtureId === "SUN")!;
    expect(sun).toMatchObject({ state: "live", exactGone: true, liveVerdict: "result", winIfPick: null });
    expect(sun.winIfResult).not.toBeNull();
    expect(live.rows[0].fixtureId).toBe("SUN");
  });
  it("finished: an exact hit stays as landed, a miss leaves", () => {
    const done = computeRootFor({
      viewerId: "A", starPick: true, entrants: [A, H, U],
      fixtures: fixtures({
        SUN: { status: "finished", homeScore: 1, awayScore: 0 },
        IPS: { status: "finished", homeScore: 0, awayScore: 3 },
      }),
    })!;
    expect(done.rows.find((r) => r.fixtureId === "SUN")?.state).toBe("landed");
    expect(done.rows.find((r) => r.fixtureId === "IPS")).toBeUndefined();
  });
});
