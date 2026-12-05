// Star pick — golden tests for the money-deciding scoring path.
// (a) pre-cut-over results byte-identical to the frozen pre-feature engine, with or without star data
// (b) doubling for exact / result / miss on the starred match only
// (c) tiebreakers unchanged: a starred exact counts as ONE exact, goal error is not doubled
// (d) a starred match that is void (postponed out) loses the star: nothing doubles
import { describe, expect, it } from "vitest";
import { settleGameweek, type GwOutcome } from "../../lib/gameweek-settle";
import type { Entry, FixtureResult, GwInput } from "../../lib/gameweek-points";
import { settleGameweek as legacySettle } from "./legacy/gameweek-settle";
import { toFinalizePayload, toGwInput, type ClaimSnapshot } from "../../lib/gameweek-db";
import { buildLiveOutcome, provisionalGameweek } from "../../lib/gw-live";
import { buildLiveInput, liveMoney } from "../../lib/gw-live-money";

const final = (fixtureId: string, home: number, away: number): FixtureResult => ({
  fixtureId,
  state: "final",
  home,
  away,
});
const voidFx = (fixtureId: string): FixtureResult => ({ fixtureId, state: "void" });
const p = (fixtureId: string, predHome: number, predAway: number) => ({ fixtureId, predHome, predAway });

function settled(o: GwOutcome) {
  if (o.kind !== "settled") throw new Error(`expected settled, got ${o.kind}`);
  return o;
}
function score(o: GwOutcome, userId: string) {
  const s = settled(o).scores.find((x) => x.userId === userId);
  if (!s) throw new Error(`no score for ${userId}`);
  return s;
}

// Deterministic PRNG (mulberry32) so the corpus is the same on every run.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomGameweek(seed: number): GwInput {
  const r = rng(seed);
  const int = (n: number) => Math.floor(r() * n);
  const nFixtures = 1 + int(12);
  const nEntries = int(7);
  const fixtures = Array.from({ length: nFixtures }, (_, i) => `f${String(i).padStart(2, "0")}`);
  const results: FixtureResult[] = fixtures.map((id) =>
    r() < 0.12 ? voidFx(id) : final(id, int(5), int(5)),
  );
  const entries: Entry[] = Array.from({ length: nEntries }, (_, i) => ({
    userId: `u${i}`,
    picks: fixtures.map((id) => p(id, int(4), int(4))),
  }));
  return { entries, results, stakeInr: 1 + int(1000) };
}

function withStars(input: GwInput, seed: number): GwInput {
  const r = rng(seed ^ 0x9e3779b9);
  const ids = input.results.map((x) => x.fixtureId);
  return {
    ...input,
    entries: input.entries.map((e) => ({
      ...e,
      starFixtureId: ids.length ? ids[Math.floor(r() * ids.length)] : null,
    })),
  };
}

const run = (fn: () => unknown) => {
  try {
    return JSON.stringify(fn());
  } catch (e) {
    return `THROW ${(e as Error).name}: ${(e as Error).message}`;
  }
};

describe("(a) pre-cut-over gameweeks are byte-identical to the frozen pre-Star-pick engine", () => {
  it("600 seeded gameweeks: no star data, star data with starPick false, star data with starPick absent", () => {
    for (let seed = 1; seed <= 600; seed++) {
      const plain = randomGameweek(seed);
      const starred = withStars(plain, seed);
      const oracle = run(() => legacySettle(plain as any));
      expect(run(() => settleGameweek(plain)), `seed ${seed} plain`).toBe(oracle);
      expect(run(() => settleGameweek({ ...starred, starPick: false })), `seed ${seed} starPick=false`).toBe(oracle);
      const { starPick: _drop, ...noFlag } = starred;
      expect(run(() => settleGameweek(noFlag)), `seed ${seed} no flag`).toBe(oracle);
    }
  });

  it("starPick on but nobody starred is also byte-identical (a starless GW15 entry scores like today)", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const plain = randomGameweek(seed);
      expect(run(() => settleGameweek({ ...plain, starPick: true }))).toBe(run(() => legacySettle(plain as any)));
    }
  });

  it("pre-cut-over per_fixture rows never carry a starred key", () => {
    const o = settled(
      settleGameweek({
        entries: [
          { userId: "a", picks: [p("f1", 1, 0)], starFixtureId: "f1" },
          { userId: "b", picks: [p("f1", 0, 0)], starFixtureId: "f1" },
        ],
        results: [final("f1", 1, 0)],
        stakeInr: 100,
        starPick: false,
      }),
    );
    expect(o.scores[0].perFixture).toEqual([{ fixtureId: "f1", verdict: "exact", pts: 3 }]);
    expect(Object.keys(o.scores[0].perFixture[0])).toEqual(["fixtureId", "verdict", "pts"]);
  });

  it("settlement worker: a snapshot without star_pick (or false) ignores is_star entirely", () => {
    const base: ClaimSnapshot = {
      claimed: true,
      token: "t",
      version: 1,
      gameweek_contest_id: "c",
      league_id: "l",
      gameweek_id: "g",
      stake_inr: 100,
      prior_status: "locked",
      cause: "initial",
      entries: [
        { entry_id: "e1", user_id: "a", picks: [{ fixture_id: "f1", pred_home: 2, pred_away: 1, is_star: true }] },
        { entry_id: "e2", user_id: "b", picks: [{ fixture_id: "f1", pred_home: 0, pred_away: 0 }] },
      ],
      results: [{ fixture_id: "f1", state: "final", home: 2, away: 1 }],
    };
    for (const snap of [base, { ...base, star_pick: false }]) {
      const input = toGwInput(snap);
      expect(input).not.toHaveProperty("starPick");
      expect(input.entries[0]).not.toHaveProperty("starFixtureId");
      expect(score(settleGameweek(input), "a").points).toBe(3);
    }
    const on = toGwInput({ ...base, star_pick: true });
    expect(on.starPick).toBe(true);
    expect(on.entries[0].starFixtureId).toBe("f1");
    const payload = toFinalizePayload(settleGameweek(on)) as any;
    expect(payload.entries.find((e: any) => e.user_id === "a")).toMatchObject({
      points: 6,
      exacts: 1,
      per_fixture: [{ fixtureId: "f1", verdict: "exact", pts: 6, starred: true }],
    });
  });

  it("settlement worker: two starred picks in one entry is corrupt input, never guessed", () => {
    expect(() =>
      toGwInput({
        claimed: true, token: "t", version: 1, gameweek_contest_id: "c", league_id: "l", gameweek_id: "g",
        stake_inr: 100, prior_status: "locked", cause: "initial", star_pick: true,
        entries: [{
          entry_id: "e1", user_id: "a",
          picks: [
            { fixture_id: "f1", pred_home: 1, pred_away: 0, is_star: true },
            { fixture_id: "f2", pred_home: 1, pred_away: 0, is_star: true },
          ],
        }],
        results: [],
      }),
    ).toThrow(/2 Star picks/);
  });
});

describe("(b) doubling on the starred match", () => {
  const results = [final("f1", 2, 1), final("f2", 1, 1), final("f3", 0, 2)];
  const picks = [p("f1", 2, 1), p("f2", 2, 2), p("f3", 1, 0)]; // exact, result, miss
  const other = { userId: "z", picks: [p("f1", 0, 0), p("f2", 0, 1), p("f3", 0, 0)] };

  it.each([
    ["exact", "f1", 6, 3 + 1 + 0 + 3],
    ["result", "f2", 2, 3 + 1 + 0 + 1],
    ["miss", "f3", 0, 3 + 1 + 0 + 0],
  ])("starred %s pays %i and the total adds only the extra", (_label, star, starredPts, total) => {
    const o = settleGameweek({
      entries: [{ userId: "a", picks, starFixtureId: star }, other],
      results,
      stakeInr: 100,
      starPick: true,
    });
    const s = score(o, "a");
    expect(s.points).toBe(total);
    const row = s.perFixture.find((r) => r.fixtureId === star)!;
    expect(row).toMatchObject({ pts: starredPts, starred: true });
    for (const r of s.perFixture.filter((r) => r.fixtureId !== star)) {
      expect(r).not.toHaveProperty("starred");
      expect([0, 1, 3]).toContain(r.pts);
    }
  });

  it("the designed example adds up: Utkarsh 14 (3 exacts) beats Ananth 14 (2 exacts), Harsh 11 (2)", () => {
    // Frame 5 of the signed-off designs, ten fixtures.
    const r = [
      final("01", 2, 1), final("02", 3, 0), final("03", 1, 1), final("04", 2, 2), final("05", 1, 0),
      final("06", 2, 0), final("07", 0, 1), final("08", 2, 1), final("09", 0, 0), final("10", 1, 2),
    ];
    const an = { userId: "an", starFixtureId: "02", picks: [
      p("01", 1, 1), p("02", 3, 0), p("03", 2, 1), p("04", 1, 1), p("05", 2, 0),
      p("06", 2, 0), p("07", 1, 1), p("08", 1, 0), p("09", 1, 1), p("10", 0, 1)] };
    const ut = { userId: "ut", starFixtureId: "01", picks: [
      p("01", 1, 0), p("02", 2, 0), p("03", 1, 1), p("04", 2, 1), p("05", 1, 0),
      p("06", 1, 1), p("07", 0, 2), p("08", 2, 1), p("09", 0, 1), p("10", 0, 2)] };
    const ha = { userId: "ha", starFixtureId: "03", picks: [
      p("01", 2, 0), p("02", 1, 0), p("03", 2, 1), p("04", 2, 2), p("05", 0, 0),
      p("06", 3, 1), p("07", 1, 2), p("08", 1, 1), p("09", 0, 0), p("10", 1, 3)] };
    const o = settled(settleGameweek({ entries: [an, ut, ha], results: r, stakeInr: 500, starPick: true }));
    expect(o.scores.map((s) => [s.userId, s.points, s.exacts])).toEqual([
      ["an", 14, 2],
      ["ha", 11, 2],
      ["ut", 14, 3],
    ]);
    expect(o.winners).toEqual(["ut"]);
    expect(o.tiebreakUsed).toBe("exacts");
    expect(o.transfers).toEqual([
      { fromUserId: "an", toUserId: "ut", amountInr: 500 },
      { fromUserId: "ha", toUserId: "ut", amountInr: 500 },
    ]);
  });

  it("a star changes who wins when it is the difference", () => {
    const r = [final("f1", 1, 0), final("f2", 0, 0)];
    const a = { userId: "a", picks: [p("f1", 1, 0), p("f2", 1, 1)] }; // 3 + 1
    const b = { userId: "b", picks: [p("f1", 2, 0), p("f2", 0, 0)] }; // 1 + 3
    const before = settled(settleGameweek({ entries: [a, b], results: r, stakeInr: 100, starPick: true }));
    expect(before.tiebreakUsed).not.toBe("none");
    const after = settled(settleGameweek({
      entries: [{ ...a, starFixtureId: "f2" }, b],
      results: r,
      stakeInr: 100,
      starPick: true,
    }));
    expect(after.winners).toEqual(["a"]);
    expect(after.tiebreakUsed).toBe("none");
    expect(score(after, "a").points).toBe(5);
  });
});

describe("(c) tiebreakers unchanged", () => {
  it("a starred exact counts as one exact, and goal error is not doubled", () => {
    const r = [final("f1", 3, 0), final("f2", 2, 2)];
    const s = score(
      settleGameweek({
        entries: [
          { userId: "a", picks: [p("f1", 3, 0), p("f2", 0, 1)], starFixtureId: "f1" },
          { userId: "b", picks: [p("f1", 0, 0), p("f2", 0, 0)] },
        ],
        results: r,
        stakeInr: 100,
        starPick: true,
      }),
      "a",
    );
    expect(s.exacts).toBe(1);
    expect(s.goalError).toBe(0 + 0 + 2 + 1);
    // Starring the miss instead doubles nothing and still leaves goal error alone.
    const s2 = score(
      settleGameweek({
        entries: [
          { userId: "a", picks: [p("f1", 3, 0), p("f2", 0, 1)], starFixtureId: "f2" },
          { userId: "b", picks: [p("f1", 0, 0), p("f2", 0, 0)] },
        ],
        results: r,
        stakeInr: 100,
        starPick: true,
      }),
      "a",
    );
    expect([s2.points, s2.exacts, s2.goalError]).toEqual([3, 1, 3]);
  });

  it("exacts and goal error equal the frozen engine's for every seeded gameweek with stars on", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const plain = randomGameweek(seed);
      const legacy = legacySettle(plain as any);
      const now = settleGameweek({ ...withStars(plain, seed), starPick: true });
      if (legacy.kind !== "settled" || now.kind !== "settled") {
        expect(now.kind).toBe(legacy.kind);
        continue;
      }
      expect(now.scores.map((s) => [s.userId, s.exacts, s.goalError])).toEqual(
        legacy.scores.map((s) => [s.userId, s.exacts, s.goalError]),
      );
      // Points only ever grow by exactly the starred row's base points.
      for (const s of now.scores) {
        const old = legacy.scores.find((x) => x.userId === s.userId)!;
        const starredRow = s.perFixture.find((r) => r.starred);
        const extra = starredRow && starredRow.verdict !== "void" ? starredRow.pts / 2 : 0;
        expect(s.points).toBe(old.points + extra);
      }
    }
  });

  it("tied on doubled points, exacts decide; then goal error; then split (W4-W6 unchanged)", () => {
    // a: starred result (2) + exact (3) = 5, 1 exact. b: exact (3) + result (1) + result(1) = 5, 1 exact.
    const r = [final("f1", 2, 0), final("f2", 1, 1), final("f3", 0, 1)];
    const o = settled(settleGameweek({
      entries: [
        { userId: "a", picks: [p("f1", 1, 0), p("f2", 1, 1), p("f3", 2, 0)], starFixtureId: "f1" },
        { userId: "b", picks: [p("f1", 2, 0), p("f2", 0, 0), p("f3", 0, 2)] },
      ],
      results: r,
      stakeInr: 100,
      starPick: true,
    }));
    expect(score(o, "a").points).toBe(5);
    expect(score(o, "b").points).toBe(5);
    expect(o.tiebreakUsed).toBe("goalError");
    // a: |1-2|+0 + 0 + |2-0|+|0-1| = 4; b: 0 + 2 + 1 = 3 → b wins.
    expect(o.winners).toEqual(["b"]);
  });
});

describe("(d) a starred match that is postponed / void loses the star", () => {
  it("void starred fixture: nothing doubles, the row is marked starred with 0 pts", () => {
    const o = settleGameweek({
      entries: [
        { userId: "a", picks: [p("f1", 1, 0), p("f2", 2, 2)], starFixtureId: "f2" },
        { userId: "b", picks: [p("f1", 0, 0), p("f2", 0, 0)] },
      ],
      results: [final("f1", 1, 0), voidFx("f2")],
      stakeInr: 100,
      starPick: true,
    });
    const s = score(o, "a");
    expect(s.points).toBe(3);
    expect(s.perFixture).toEqual([
      { fixtureId: "f1", verdict: "exact", pts: 3 },
      { fixtureId: "f2", verdict: "void", pts: 0, starred: true },
    ]);
  });

  it("starred fixture moved out entirely (no result row, stale pick): nothing doubles, no throw", () => {
    const o = settleGameweek({
      entries: [
        { userId: "a", picks: [p("f1", 1, 0), p("gone", 2, 2)], starFixtureId: "gone" },
        { userId: "b", picks: [p("f1", 0, 0)] },
      ],
      results: [final("f1", 1, 0)],
      stakeInr: 100,
      starPick: true,
    });
    expect(score(o, "a").points).toBe(3);
    expect(score(o, "a").perFixture).toEqual([{ fixtureId: "f1", verdict: "exact", pts: 3 }]);
  });

  it("all fixtures void still voids the pot, star or not", () => {
    const o = settleGameweek({
      entries: [
        { userId: "a", picks: [p("f1", 1, 0)], starFixtureId: "f1" },
        { userId: "b", picks: [p("f1", 0, 0)] },
      ],
      results: [voidFx("f1")],
      stakeInr: 100,
      starPick: true,
    });
    expect(o).toEqual({ kind: "void", reason: "all_fixtures_void" });
  });
});

describe("live and provisional paths carry the star only when the gameweek has it", () => {
  const entries = [
    { userId: "a", picks: [p("f1", 1, 0), p("f2", 0, 0)], starFixtureId: "f1" },
    { userId: "b", picks: [p("f1", 0, 0), p("f2", 0, 0)] },
  ];
  it("buildLiveInput + liveMoney double with starPick and not without", () => {
    const fixtures = [
      { fixtureId: "f1", state: "final" as const, home: 1, away: 0 },
      { fixtureId: "f2", state: "upcoming" as const, home: null, away: null },
    ];
    const on = liveMoney(buildLiveInput({ entries, fixtures, stakeInr: 100, starPick: true })!)!;
    expect(on.find((r) => r.userId === "a")!.points).toBe(6);
    const off = buildLiveInput({ entries, fixtures, stakeInr: 100 })!;
    expect(off.entries[0]).not.toHaveProperty("starFixtureId");
    expect(liveMoney(off)!.find((r) => r.userId === "a")!.points).toBe(3);
  });

  it("provisionalGameweek and buildLiveOutcome double with starPick and not without", () => {
    const fixtures = [
      { fixtureId: "f1", state: "active" as const, status: "finished", homeScore: 1, awayScore: 0 },
      { fixtureId: "f2", state: "active" as const, status: "scheduled", homeScore: null, awayScore: null },
    ];
    const on = provisionalGameweek({ entries, fixtures, stakeInr: 100, starPick: true });
    const off = provisionalGameweek({ entries, fixtures, stakeInr: 100 });
    if (on.state !== "available" || off.state !== "available") throw new Error("unavailable");
    expect(on.standings.find((r) => r.userId === "a")!.points).toBe(6);
    expect(off.standings.find((r) => r.userId === "a")!.points).toBe(3);
    const live = buildLiveOutcome({
      activeFixtures: [{ fixtureId: "f1", final: true, home: 1, away: 0 }, { fixtureId: "f2", final: false }],
      voidFixtures: [],
      entries,
      stakeInr: 100,
      starPick: true,
    });
    if (live.kind !== "settled") throw new Error("expected settled");
    expect(live.scores.find((s) => s.userId === "a")!.points).toBe(6);
  });
});

describe("input validation", () => {
  it("rejects a non-boolean starPick and a malformed star id", () => {
    const base = {
      entries: [
        { userId: "a", picks: [p("f1", 1, 0)] },
        { userId: "b", picks: [p("f1", 0, 0)] },
      ],
      results: [final("f1", 1, 0)],
      stakeInr: 100,
    };
    expect(() => settleGameweek({ ...base, starPick: "yes" as any })).toThrow(/starPick must be a boolean/);
    expect(() =>
      settleGameweek({ ...base, starPick: true, entries: [{ ...base.entries[0], starFixtureId: 7 as any }, base.entries[1]] }),
    ).toThrow(/malformed starFixtureId/);
  });
});
