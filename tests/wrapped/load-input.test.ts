import { describe, expect, it } from "vitest";
import {
  loadWrappedInput,
  loadWrappedInputWithReport,
  resolveGameweekFreeze,
  wrappedGoals,
  wrappedYearStart,
} from "../../lib/wrapped-load";
import { FREEZE_AT, LEAGUE_ID, PL_ID, TEAMS, WC_ID, fakeDb, seed, type Call } from "./load-fake-db";

async function load(overrides: { freezeAt?: string; clubs?: Record<string, string> } = {}) {
  const calls: Call[] = [];
  const db = fakeDb(seed(), calls);
  const report = await loadWrappedInputWithReport(db as never, {
    leagueSlug: "pes-bois",
    year: 2026,
    freezeAt: overrides.freezeAt ?? FREEZE_AT,
    clubs: overrides.clubs,
  });
  return { ...report, calls };
}

describe("loadWrappedInput — window and freeze", () => {
  it("starts the year at midnight Asia/Kolkata", () => {
    expect(wrappedYearStart(2026)).toBe("2025-12-31T18:30:00.000Z");
  });

  it("keeps settled and void rounds settled by the freeze, inside the IST year", async () => {
    const { input } = await load();
    expect(input.leagueId).toBe(LEAGUE_ID);
    expect(input.timeZone).toBe("Asia/Kolkata");
    expect(input.freezeAt).toBe(FREEZE_AT);
    const ids = input.rounds.map((round) => round.roundId).sort();
    // c2 settled after freeze, c4 kicked off before the IST year, c7 unsettled, cx other league,
    // g2 dirty, g3 unsettled.
    expect(ids).toEqual(["c1", "c3", "c5", "c6", "g1", "g4"]);
    expect(input.rounds.find((round) => round.roundId === "c3")?.outcome).toBe("void");
    expect(input.rounds.find((round) => round.roundId === "g4")?.outcome).toBe("void");
  });

  it("moves the freeze earlier and drops rounds settled after it", async () => {
    const { input } = await load({ freezeAt: "2026-08-01T00:00:00Z" });
    expect(input.rounds.map((round) => round.roundId).sort()).toEqual(["c1", "c3", "c5", "c6"]);
    expect(input.transfers.every((transfer) => transfer.competitionId === WC_ID)).toBe(true);
    expect(input.payments).toEqual([]);
    expect(input.freezeAt).toBe("2026-08-01T00:00:00.000Z");
  });

  it("excludes a dirty (recalculating) gameweek and everything hanging off it", async () => {
    const { input } = await load();
    expect(input.rounds.some((round) => round.roundId === "g2")).toBe(false);
    expect(input.picks.some((pick) => pick.roundId === "g2")).toBe(false);
    expect(input.transfers.some((transfer) => transfer.roundId === "g2")).toBe(false);
    expect(input.fixtures.some((fixture) => fixture.fixtureId === "pf4")).toBe(false);
  });

  it("rejects a freeze before the year starts", async () => {
    await expect(
      loadWrappedInput(fakeDb(seed()) as never, {
        leagueSlug: "pes-bois",
        year: 2026,
        freezeAt: "2025-06-01T00:00:00Z",
      }),
    ).rejects.toThrow(/before year start/);
  });

  it("throws with context for an unknown league", async () => {
    await expect(
      loadWrappedInput(fakeDb(seed()) as never, { leagueSlug: "nope", year: 2026, freezeAt: FREEZE_AT }),
    ).rejects.toThrow(/wrapped-league: unknown league/);
  });
});

describe("loadWrappedInput — cup normalization", () => {
  it("maps one contest to one match round with its stake and kickoff", async () => {
    const { input } = await load();
    const c1 = input.rounds.find((round) => round.roundId === "c1")!;
    expect(c1).toEqual({
      roundId: "c1",
      competitionId: WC_ID,
      kind: "match",
      gwNumber: null,
      fixtureIds: ["f1"],
      stakeInr: 100,
      potInr: null,
      outcome: "settled",
      tiebreakUsed: null,
      playedAt: "2026-06-19T16:00:00.000Z",
      settledAt: "2026-06-19T18:30:00.000Z",
      results: [
        { userId: "u1", netInr: 100, points: null, exacts: null, isWinner: true },
        { userId: "u2", netInr: -100, points: null, exacts: null, isWinner: false },
      ],
    });
  });

  it("drops not_entered rows but keeps push and void entrants", async () => {
    const { input } = await load();
    const c1 = input.rounds.find((round) => round.roundId === "c1")!;
    expect(c1.results.map((result) => result.userId)).not.toContain("u3");
    expect(input.rounds.find((round) => round.roundId === "c5")!.results).toHaveLength(2);
    expect(input.rounds.find((round) => round.roundId === "c3")!.results.map((r) => r.netInr)).toEqual([0, 0]);
  });

  it("maps predictions to picks locked at the contest lock", async () => {
    const { input } = await load();
    const pick = input.picks.find((row) => row.roundId === "c1" && row.userId === "u1");
    expect(pick).toEqual({
      userId: "u1",
      fixtureId: "f1",
      roundId: "c1",
      predHome: 2,
      predAway: 1,
      outcome: "home",
      createdAt: "2026-06-18T10:00:00.000Z",
      updatedAt: "2026-06-19T15:00:00.000Z",
      lockAt: "2026-06-19T16:00:00.000Z",
    });
    expect(input.picks.some((row) => row.roundId === "c2")).toBe(false);
  });

  it("reads knockout extras: beyond 90, advancer, cup round", async () => {
    const { input } = await load();
    const f6 = input.fixtures.find((fixture) => fixture.fixtureId === "f6")!;
    expect(f6).toMatchObject({
      cupRound: "qf",
      isKnockout: true,
      wentBeyond90: true,
      advancer: "away",
      gwNumber: null,
      state: "final",
    });
    const f3 = input.fixtures.find((fixture) => fixture.fixtureId === "f3")!;
    expect(f3.state).toBe("void");
    expect(f3.homeName).toBe("Brazil");
    expect(f3.homeShort).toBe("BRA");
  });

  it("coerces numeric-string model probabilities and takes the top scoreline", async () => {
    const { input } = await load();
    const f1 = input.fixtures.find((fixture) => fixture.fixtureId === "f1")!;
    expect(f1.model).toEqual({ pHome: 0.5, pDraw: 0.3, pAway: 0.2 });
    expect(f1.modelTopScore).toEqual({ home: 1, away: 0 });
    const f3 = input.fixtures.find((fixture) => fixture.fixtureId === "f3")!;
    expect(f3.model).toBeNull();
    expect(f3.modelTopScore).toBeNull();
  });

  it("includes a locked World Cup bracket with its champion name", async () => {
    const { input } = await load();
    expect(input.brackets).toEqual([
      { userId: "u1", championName: "Argentina", correctPicks: 9, totalDecided: 15 },
    ]);
  });
});

describe("loadWrappedInput — league normalization", () => {
  it("maps a gameweek pot to one round with pot, tiebreak and last-fixture playedAt", async () => {
    const { input } = await load();
    const g1 = input.rounds.find((round) => round.roundId === "g1")!;
    expect(g1).toMatchObject({
      competitionId: PL_ID,
      kind: "gameweek",
      gwNumber: 1,
      fixtureIds: ["pf1", "pf2", "pf3"],
      stakeInr: 100,
      potInr: 200,
      outcome: "settled",
      tiebreakUsed: "exacts",
      playedAt: "2026-08-17T14:00:00.000Z",
      settledAt: "2026-08-20T00:00:00.000Z",
    });
    expect(g1.results).toEqual([
      { userId: "u1", netInr: 100, points: 4, exacts: 1, isWinner: true },
      { userId: "u2", netInr: -100, points: 1, exacts: 0, isWinner: false },
    ]);
  });

  it("falls back to settled_at for a void pot with no counted fixture", async () => {
    const { input } = await load();
    const g4 = input.rounds.find((round) => round.roundId === "g4")!;
    expect(g4).toMatchObject({ outcome: "void", tiebreakUsed: null, potInr: null, results: [], fixtureIds: [] });
    expect(g4.playedAt).toBe("2026-09-10T00:00:00.000Z");
  });

  it("maps gameweek picks for locked-in resulted entries, locked at the deadline", async () => {
    const { input } = await load();
    const league = input.picks.filter((pick) => pick.roundId === "g1");
    expect(league).toHaveLength(5);
    expect(league.every((pick) => pick.outcome === null && pick.createdAt === null)).toBe(true);
    expect(league.every((pick) => pick.lockAt === "2026-08-15T10:00:00.000Z")).toBe(true);
    expect(league.some((pick) => pick.userId === "u3")).toBe(false);
  });

  it("keeps void gameweek fixtures and picks xG understat first, fotmob second", async () => {
    const { input } = await load();
    const pf1 = input.fixtures.find((fixture) => fixture.fixtureId === "pf1")!;
    const pf2 = input.fixtures.find((fixture) => fixture.fixtureId === "pf2")!;
    const pf3 = input.fixtures.find((fixture) => fixture.fixtureId === "pf3")!;
    expect(pf1).toMatchObject({ gwNumber: 1, cupRound: null, state: "final", xgHome: 1.21, xgAway: 0.43 });
    expect(pf2).toMatchObject({ gwNumber: 1, state: "void", ftHome: null, goals: null });
    expect(pf2.kickoffAt).toBe("2026-08-15T10:00:00.000Z");
    expect(pf3).toMatchObject({ xgHome: 2.1, xgAway: 1.8 });
  });
});

describe("loadWrappedInput — goals", () => {
  it("orders a list that agrees with the score", async () => {
    const { input } = await load();
    expect(input.fixtures.find((fixture) => fixture.fixtureId === "f1")!.goals).toEqual([
      { minute: 10, side: "home", scorer: "Messi" },
      { minute: 50, side: "away", scorer: "Mbappe" },
      { minute: 94, side: "home", scorer: "Messi" },
    ]);
    expect(input.fixtures.find((fixture) => fixture.fixtureId === "pf3")!.goals!.map((goal) => goal.minute)).toEqual([5, 45, 88, 92]);
  });

  it("returns null when the per-side count disagrees with the score", async () => {
    const { input } = await load();
    expect(input.fixtures.find((fixture) => fixture.fixtureId === "pf1")!.goals).toBeNull();
    // shootout kicks inflate the list → rejected, never included
    expect(input.fixtures.find((fixture) => fixture.fixtureId === "f6")!.goals).toBeNull();
  });

  it("knows a regulation 0–0 is [] without scorer data", async () => {
    const { input } = await load();
    expect(input.fixtures.find((fixture) => fixture.fixtureId === "f5")!.goals).toEqual([]);
  });

  it("is null without match data, for void fixtures, and for malformed rows", () => {
    const base = { state: "final" as const, ftHome: 1, ftAway: 0, wentBeyond90: false };
    expect(wrappedGoals({ ...base, scorers: null, hasMatchData: false })).toBeNull();
    expect(wrappedGoals({ ...base, scorers: "nope", hasMatchData: true })).toBeNull();
    expect(wrappedGoals({ ...base, state: "void", scorers: [], hasMatchData: true })).toBeNull();
    expect(
      wrappedGoals({ ...base, scorers: [{ team: "home", player: "X", minutes: ["90+3"] }], hasMatchData: true }),
    ).toBeNull();
    expect(
      wrappedGoals({ ...base, scorers: [{ team: "home", player: "X", minutes: ["93"] }], hasMatchData: true }),
    ).toEqual([{ minute: 93, side: "home", scorer: "X" }]);
  });
});

describe("loadWrappedInput — money", () => {
  it("maps both transfer kinds to their round and drops reversed / excluded ones", async () => {
    const { input } = await load();
    expect(input.transfers).toEqual([
      { roundId: "c1", competitionId: WC_ID, fromUserId: "u2", toUserId: "u1", amountInr: 100 },
      { roundId: "g1", competitionId: PL_ID, fromUserId: "u2", toUserId: "u1", amountInr: 100 },
      { roundId: "c6", competitionId: WC_ID, fromUserId: "u1", toUserId: "u2", amountInr: 200 },
    ]);
  });

  it("keeps confirmed, unreversed payments paid inside the window", async () => {
    const { input } = await load();
    expect(input.payments).toEqual([
      {
        payerUserId: "u2",
        receiverUserId: "u1",
        amountInr: 150,
        paidOn: "2026-09-01",
        loggedAt: "2026-09-01T10:00:00.000Z",
        confirmedAt: "2026-09-01T12:00:00.000Z",
      },
    ]);
  });
});

describe("loadWrappedInput — members and clubs", () => {
  it("names members from display_name then username", async () => {
    const { input } = await load();
    expect(input.members.map((member) => [member.userId, member.name])).toEqual([
      ["u1", "Alice"],
      ["u2", "bob"],
      ["u3", "Carol"],
    ]);
    expect(input.competitions.map((competition) => competition.slug)).toEqual(["pl-2026-27", "wc2026"]);
  });

  it("resolves clubs by username or id, case-insensitively and through the alias map", async () => {
    const { input, unresolvedClubs } = await load({
      clubs: { ALICE: "manchester city", u2: "arsenal", carol: "Real Madrid", ghost: "Chelsea" },
    });
    const club = Object.fromEntries(input.members.map((member) => [member.userId, member.clubTeamId]));
    expect(club).toEqual({ u1: TEAMS.mci.id, u2: TEAMS.ars.id, u3: null });
    expect(unresolvedClubs).toEqual([
      { key: "carol", club: "Real Madrid", reason: "no_team" },
      { key: "ghost", club: "Chelsea", reason: "unknown_member" },
    ]);
  });

  it("resolves against league-format teams only", async () => {
    const { unresolvedClubs } = await load({ clubs: { alice: "Argentina" } });
    expect(unresolvedClubs).toEqual([{ key: "alice", club: "Argentina", reason: "no_team" }]);
  });
});

describe("loadWrappedInput — egress", () => {
  it("names columns on every select and pages with 1,000-row ranges", async () => {
    const { calls } = await load({ clubs: { alice: "Arsenal" } });
    const selects = calls.filter((call) => call.method === "select");
    expect(selects.length).toBeGreaterThan(10);
    for (const call of selects) {
      expect(typeof call.args[0]).toBe("string");
      expect(call.args[0]).not.toBe("*");
      expect(String(call.args[0])).not.toMatch(/(^|,)\s*\*\s*(,|$)/);
    }
    expect(selects.find((call) => call.table === "fixture_match_data")!.args[0]).toBe("fixture_id, scorers");
    for (const call of calls.filter((row) => row.method === "range")) {
      expect((call.args[1] as number) - (call.args[0] as number)).toBe(999);
    }
  });

  it("chunks large id lists into .in() calls of at most 200", async () => {
    const tables = seed();
    for (let index = 0; index < 450; index++) {
      tables.profiles.push({ id: `x${index}`, username: `x${index}`, display_name: null });
      tables.league_members.push({ league_id: LEAGUE_ID, user_id: `x${index}` });
    }
    const calls: Call[] = [];
    await loadWrappedInput(fakeDb(tables, calls) as never, { leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT });
    const profileIns = calls.filter((call) => call.table === "profiles" && call.method === "in");
    expect(profileIns.length).toBe(3);
    expect(profileIns.every((call) => (call.args[1] as unknown[]).length <= 200)).toBe(true);
  });
});

describe("resolveGameweekFreeze", () => {
  it("returns the pot's settled_at", async () => {
    await expect(
      resolveGameweekFreeze(fakeDb(seed()) as never, { leagueSlug: "pes-bois", gwNumber: 1 }),
    ).resolves.toEqual({ ok: true, freezeAt: "2026-08-20T00:00:00.000Z" });
  });

  it("reports not_settled, recalculating and unknown gameweeks", async () => {
    const db = fakeDb(seed());
    await expect(resolveGameweekFreeze(db as never, { leagueSlug: "pes-bois", gwNumber: 3 })).resolves.toEqual({ ok: false, code: "not_settled" });
    await expect(resolveGameweekFreeze(db as never, { leagueSlug: "pes-bois", gwNumber: 2 })).resolves.toEqual({ ok: false, code: "recalculating" });
    await expect(resolveGameweekFreeze(db as never, { leagueSlug: "pes-bois", gwNumber: 9 })).resolves.toEqual({ ok: false, code: "unknown_gameweek" });
  });
});
