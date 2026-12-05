import { describe, expect, it } from "vitest";
// Star pick through the Home › Matches tab loader: "You called…" points and the league grid
// double the starred match from GW15 and are unchanged for GW14.
import { loadMatchesTab } from "../../lib/matches-tab-load";

function query(data: unknown[]) {
  const result = { data, error: null };
  return {
    select: () => query(data),
    eq: () => query(data),
    neq: () => query(data),
    in: () => query(data),
    not: () => query(data),
    gt: () => query(data),
    lte: () => query(data),
    order: () => query(data),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
}

function sessionFor(data: Record<string, unknown[]>) {
  return {
    from(table: string) {
      return query(data[table] ?? []);
    },
  } as never;
}

async function load(gwNumber: number) {
    const kickoff = "2026-02-03T15:00:00.000Z";
    const session = sessionFor({
      competitions: [
        { id: "comp", slug: "pl-2026-27", name: "Premier League", status: "active" },
      ],
      leagues: [{ id: "league", slug: "friends", name: "Friends", status: "active" }],
      league_competitions: [
        {
          league_id: "league",
          competition_id: "comp",
          status: "active",
          eligible_from_gameweek_id: "gw3",
          joined_at: "2026-01-01T00:00:00.000Z",
          competitions: {
            id: "comp",
            slug: "pl-2026-27",
            name: "Premier League",
            status: "active",
            format: "league",
            season: "2026-27",
          },
        },
      ],
      member_competitions: [
        {
          league_id: "league",
          competition_id: "comp",
          user_id: "viewer",
          eligible_from_gameweek_id: "gw3",
          left_at: null,
        },
      ],
      gameweeks: [
        {
          id: "gw3",
          number: gwNumber,
          name: "GW 3",
          deadline_at: "2026-02-03T10:00:00.000Z",
          status: "open",
        },
      ],
      gameweek_contests: [
        {
          id: "contest",
          league_id: "league",
          gameweek_id: "gw3",
          stake_inr: 100,
          deadline_at: "2026-02-03T10:00:00.000Z",
          status: "locked",
          input_version: 1,
        },
      ],
      gameweek_fixtures: [
        {
          id: "membership-1",
          gameweek_id: "gw3",
          fixture_id: "fixture-1",
          state: "active",
          fixtures: {
            id: "fixture-1",
            kickoff_at: kickoff,
            status: "finished",
            status_detail: "Full Time",
            minute: null,
            ft_home: 1,
            ft_away: 0,
            home: { id: "home", name: "Arsenal", flag_url: null },
            away: { id: "away", name: "Chelsea", flag_url: null },
            fixture_insights: [],
          },
        },
        {
          id: "membership-2",
          gameweek_id: "gw3",
          fixture_id: "fixture-2",
          state: "active",
          fixtures: {
            id: "fixture-2",
            kickoff_at: "2026-02-04T15:00:00.000Z",
            status: "scheduled",
            status_detail: "Scheduled",
            minute: null,
            ft_home: null,
            ft_away: null,
            home: { id: "home-2", name: "France", flag_url: null },
            away: { id: "away-2", name: "Germany", flag_url: null },
            fixture_insights: [],
          },
        },
      ],
      gameweek_results: [],
      gameweek_entries: [
        { id: "e-v", gameweek_contest_id: "contest", league_id: "league", user_id: "viewer", status: "locked_in", profiles: { display_name: "Viewer" } },
        { id: "e-r", gameweek_contest_id: "contest", league_id: "league", user_id: "rival", status: "locked_in", profiles: { display_name: "Rival" } },
      ],
      gameweek_entry_results: [],
      gameweek_picks: [
        { entry_id: "e-v", fixture_id: "fixture-1", pred_home: 1, pred_away: 0, is_star: true },
        { entry_id: "e-v", fixture_id: "fixture-2", pred_home: 0, pred_away: 0, is_star: false },
        { entry_id: "e-r", fixture_id: "fixture-1", pred_home: 2, pred_away: 0, is_star: false },
        { entry_id: "e-r", fixture_id: "fixture-2", pred_home: 1, pred_away: 1, is_star: true },
      ],
    });

  return loadMatchesTab(session, "viewer", gwNumber, new Date("2026-02-03T12:00:00.000Z"));
}

describe("Star pick on the matches tab", () => {
  it("GW15: the viewer's starred call shows doubled points and the starred flag; the grid doubles it", async () => {
    const view = await load(15);
    const f1 = view!.fixtures.find((f: any) => f.id === "fixture-1")!;
    expect(f1.yourCall).toMatchObject({ kind: "same", points: 6, verdict: "exact", starred: true });
    const grid = view!.pointGrids![0];
    expect(grid.starPick).toBe(true);
    expect(grid.entrants.find((e) => e.userId === "viewer")!.totalPoints).toBe(6);
    expect(grid.entrants.find((e) => e.userId === "rival")!.totalPoints).toBe(1);
  });

  it("GW14: same data, no doubling and no star keys", async () => {
    const view = await load(14);
    const f1 = view!.fixtures.find((f: any) => f.id === "fixture-1")!;
    expect(f1.yourCall).toMatchObject({ kind: "same", points: 3, verdict: "exact" });
    expect(JSON.stringify(view)).not.toContain("starred");
    expect(JSON.stringify(view)).not.toContain("starPick");
  });
});
