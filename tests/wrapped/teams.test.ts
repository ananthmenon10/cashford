import { describe, expect, it } from "vitest";
import { blindFaith, buildTeams, clubBias, moneyNations, neverBelieved, readTeam, teamReads } from "../../lib/wrapped-teams";
import type { NullLog } from "../../lib/wrapped-util";
import { ctxOf, fx, gwRound, input, lg, matchRound, pk, res } from "./helpers";
import { buildContext } from "../../lib/wrapped-ledger";

const team = (id: string) => ({ teamId: id, name: id.toUpperCase(), short: id.toUpperCase() });
const vs = (fixtureId: string, home: string, away: string, ftHome: number, ftAway: number, day: number) =>
  fx(fixtureId, {
    kickoffAt: `2026-06-${10 + day}T10:00:00.000Z`,
    homeTeamId: home, homeName: home.toUpperCase(), homeShort: home.toUpperCase(),
    awayTeamId: away, awayName: away.toUpperCase(), awayShort: away.toUpperCase(),
    ftHome, ftAway,
  });

function teamsInput() {
  return input({
    fixtures: [
      vs("f1", "ta", "tb", 2, 0, 1),
      vs("f2", "ta", "tc", 1, 1, 2),
      vs("f3", "tb", "ta", 0, 1, 3),
      vs("f4", "tc", "td", 0, 2, 4),
      vs("f5", "td", "ta", 0, 3, 5),
      lg("l1", 1, 0, 0, { homeTeamId: "tb", awayTeamId: "tc", kickoffAt: "2026-08-22T10:00:00.000Z" }),
    ],
    picks: [
      pk("u1", "f1", 2, 0), pk("u1", "f2", 1, 0), pk("u1", "f3", 1, 1), pk("u1", "f4", 0, 1), pk("u1", "f5", 1, 2),
      pk("u1", "l1", 3, 0, { roundId: "gw-1" }),
    ],
    rounds: [
      matchRound("f1", "2026-06-11T10:00:00.000Z", [res("u1", 100), res("u2", -100)]),
      matchRound("f2", "2026-06-12T10:00:00.000Z", [res("u1", -100), res("u2", 100)]),
      matchRound("f3", "2026-06-13T10:00:00.000Z", [res("u1", 200), res("u2", -200)]),
      gwRound(1, "2026-08-22T10:00:00.000Z", ["l1"], [res("u1", -1000), res("u2", 1000)]),
    ],
  });
}

describe("teams (hand-computed)", () => {
  const ctx = buildContext(teamsInput());
  const cup = ctx.byUser.get("u1")!.filter((r) => r.format === "cup");

  it("points per pick by team", () => {
    const reads = Object.fromEntries(teamReads(cup).map((t) => [t.teamKey, [t.picks, t.points]]));
    expect(reads).toEqual({ ta: [4, 4], tb: [2, 3], tc: [2, 1], td: [2, 2] });
    expect(readTeam(cup, 1, 2)).toMatchObject({ ...team("tb"), picks: 2, pointsPerPick: 1.5 });
    expect(readTeam(cup, -1, 2)).toMatchObject({ ...team("tc"), pointsPerPick: 0.5 });
    expect(readTeam(cup, 1, 5)).toBeNull();
  });

  it("blind faith and never believed", () => {
    expect(blindFaith(cup)).toMatchObject({ teamKey: "ta", pickedToWin: 3, won: 2, wonRate: 2 / 3 });
    expect(neverBelieved(cup)).toMatchObject({ teamKey: "ta", doubtedWins: 1 });
  });

  it("money nation uses cup rounds only (league rupees are never apportioned to fixtures)", () => {
    const nations = moneyNations(ctx, "u1");
    expect(nations.map((n) => [n.teamKey, n.rounds, n.netInr])).toEqual([
      ["tb", 2, 300],
      ["ta", 3, 200],
      ["tc", 1, -100],
    ]);
  });

  it("buildTeams applies the minimums and never reports best = worst", () => {
    const log: NullLog = [];
    const t = buildTeams(ctx, "u1", log);
    // Only TA (4 picks) clears the 4-pick minimum; TB has 3 including the league pick.
    expect(t.bestRead?.teamKey).toBe("ta");
    expect(t.worstRead).toBeNull();
    expect(t.blindFaith).toBeNull(); // 3 < minimum
    expect(t.moneyNation).toMatchObject({ teamKey: "tb", netInr: 300 });
    expect(t.clubBias).toBeNull();
    expect(log.find((n) => n.key === "teams.clubBias")?.reason).toBe("no_data");
    expect(log.find((n) => n.key === "teams.blindFaith")).toMatchObject({ reason: "thin_sample", sample: 3 });
  });
});

describe("club bias", () => {
  const club = (fixtureId: string, home: string, away: string, h: number, a: number, day: number) =>
    lg(fixtureId, 1, h, a, { homeTeamId: home, awayTeamId: away, homeName: home, awayName: away, homeShort: home, awayShort: away, kickoffAt: `2026-08-${10 + day}T10:00:00.000Z` });

  const ctx = ctxOf({
    members: [{ userId: "u1", name: "One", clubTeamId: "ars" }],
    fixtures: [
      club("l1", "ars", "x", 2, 0, 1),
      club("l2", "y", "ars", 1, 1, 2),
      club("l3", "ars", "z", 0, 1, 3),
      club("l4", "p", "q", 1, 0, 4),
      club("l5", "p", "q", 2, 0, 5),
      club("l6", "p", "q", 0, 0, 6),
    ],
    picks: [pk("u1", "l1", 1, 1), pk("u1", "l2", 0, 2), pk("u1", "l3", 1, 0), pk("u1", "l4", 1, 0), pk("u1", "l5", 2, 0), pk("u1", "l6", 0, 0)],
  });

  it("compares implied club points and goal difference with reality", () => {
    expect(clubBias(ctx.byUser.get("u1")!, "ars")).toEqual({
      team: { teamKey: "ars", teamId: "ars", name: "ars", short: "ars" },
      fixtures: 3,
      predictedPointsPerMatch: 7 / 3,
      actualPointsPerMatch: 4 / 3,
      predictedGoalDiff: 3,
      actualGoalDiff: 1,
      pointsPerPickClub: 0,
      pointsPerPickElsewhere: 3,
    });
    expect(buildTeams(ctx, "u1", []).clubBias?.fixtures).toBe(3);
  });

  it("is null when the club never appears", () => {
    expect(clubBias(ctx.byUser.get("u1")!, "nobody")).toBeNull();
  });
});
