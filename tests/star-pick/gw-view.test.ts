// Star pick through the league gameweek loader (lib/gw-view.ts).
// (f) before the deadline the DTO carries only the viewer's own star, never another member's;
// after it, stars are revealed with the picks. Live standings and the grid double only from
// GW15; GW14 renders exactly as before (no star keys anywhere in the DTO).
import { describe, expect, it } from "vitest";
import { loadGameweekView, type LeagueIdentity } from "../../lib/gw-view";

type Row = Record<string, unknown>;

function fakeReader(tables: Record<string, readonly Row[]>) {
  return {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      const rows = () => (tables[table] ?? []).filter((row) => filters.every((m) => m(row)));
      const chain: any = {
        select: () => chain,
        eq: (field: string, value: unknown) => {
          filters.push((row) => row[field] === value);
          return chain;
        },
        in: (field: string, values: readonly unknown[]) => {
          filters.push((row) => values.includes(row[field]));
          return chain;
        },
        order: () => chain,
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown, reject?: (r: unknown) => unknown) =>
          Promise.resolve({ data: rows(), error: null }).then(resolve, reject),
      };
      return chain;
    },
  };
}

const identity = (season: string | undefined): LeagueIdentity => ({
  league: { id: "league-1", name: "Friends", slug: "friends", createdBy: "viewer", status: "active" },
  participation: {
    status: "active",
    format: "gameweek",
    competitionId: "competition-1",
    competitionName: "Premier League",
    competitionSlug: "pl-2026-27",
    ...(season ? { competitionSeason: season } : {}),
    eligibleFromGameweekId: "gw-x",
  },
});

const NOW = new Date("2026-12-10T00:00:00.000Z");

function fixture(id: string, status: string, home: number | null, away: number | null, state = "active"): Row {
  return {
    id: `m-${id}`,
    gameweek_id: "gw-x",
    fixture_id: id,
    state,
    void_reason: state === "void" ? "postponed" : null,
    fixtures: {
      id,
      external_id: null,
      kickoff_at: id === "f1" ? "2026-12-09T12:00:00.000Z" : "2026-12-11T12:00:00.000Z",
      status,
      minute: null,
      ft_home: home,
      ft_away: away,
      home_team: { name: `Home ${id}`, short_name: `H${id}` },
      away_team: { name: `Away ${id}`, short_name: `A${id}` },
    },
  };
}

function pick(entry: string, user: string, fixtureId: string, h: number, a: number, star: boolean): Row {
  return {
    entry_id: entry,
    fixture_id: fixtureId,
    pred_home: h,
    pred_away: a,
    is_star: star,
    "gameweek_entries.gameweek_contest_id": "contest-1",
    gameweek_entries: { user_id: user, gameweek_contest_id: "contest-1" },
  };
}

async function load(opts: {
  gwNumber: number;
  season?: string;
  open: boolean;
  f2State?: "active" | "void";
}) {
  const deadline = opts.open ? "2026-12-12T12:00:00.000Z" : "2026-12-09T11:00:00.000Z";
  const entries = [
    { id: "e-viewer", gameweek_contest_id: "contest-1", user_id: "viewer", status: opts.open ? "entered" : "locked_in", profiles: { display_name: "Viewer", username: "viewer" } },
    { id: "e-rival", gameweek_contest_id: "contest-1", user_id: "rival", status: opts.open ? "entered" : "locked_in", profiles: { display_name: "Rival", username: "rival" } },
  ];
  const reader = fakeReader({
    gameweek_contests: [{
      id: "contest-1", league_id: "league-1", gameweek_id: "gw-x", competition_id: "competition-1",
      status: opts.open ? "open" : "locked", stake_inr: 100, deadline_at: deadline, input_version: 1,
      gameweek_results: [],
    }],
    gameweeks: [{
      id: "gw-x", competition_id: "competition-1", number: opts.gwNumber, name: `Gameweek ${opts.gwNumber}`,
      status: opts.open ? "open" : "locked", deadline_at: deadline,
    }],
    gameweek_fixtures: opts.open
      ? [fixture("f1", "scheduled", null, null), fixture("f2", "scheduled", null, null)]
      : [fixture("f1", "finished", 1, 0), fixture("f2", opts.f2State === "void" ? "postponed" : "scheduled", null, null, opts.f2State ?? "active")],
    gameweek_entry_results: [],
    member_competitions: [
      { user_id: "viewer", left_at: null, eligible_from_gameweek_id: "gw-x" },
      { user_id: "rival", left_at: null, eligible_from_gameweek_id: "gw-x" },
    ],
    gameweek_entries: entries,
    // The fake does not apply RLS: it would hand every pick to any query. So these tests prove
    // the loader's own rule (the reveal query never runs before the deadline); RLS itself is
    // proved against Postgres in scripts/disposable-db/star-pick-test.sql.
    gameweek_picks: [
      pick("e-viewer", "viewer", "f1", 1, 0, true),
      pick("e-viewer", "viewer", "f2", 0, 0, false),
      pick("e-rival", "rival", "f1", 2, 0, false),
      pick("e-rival", "rival", "f2", 1, 1, true),
    ],
    profiles: [],
  });
  return loadGameweekView(reader as never, reader as never, identity(opts.season), "viewer", undefined, NOW, false);
}

describe("Star pick in the gameweek view", () => {
  it("(f) before the deadline: only the viewer's own star, nothing about anyone else's", async () => {
    const view = await load({ gwNumber: 15, season: "2026-27", open: true });
    expect(view.starPick).toBe(true);
    expect(view.viewerStarFixtureId).toBe("f1");
    expect(view.revealedPicks).toEqual([]);
    const json = JSON.stringify(view);
    expect(json).not.toContain("isStar");
    expect(json).not.toContain('"starred"');
    expect(view.pointGrid).toBeUndefined();
  });

  it("after the deadline (GW15): stars revealed, live standings and grid double the starred match only", async () => {
    const view = await load({ gwNumber: 15, season: "2026-27", open: false });
    expect(view.revealedPicks.filter((p) => p.isStar).map((p) => [p.userId, p.fixtureId])).toEqual([
      ["viewer", "f1"],
      ["rival", "f2"],
    ]);
    const viewer = view.standings.find((s) => s.userId === "viewer")!;
    const rival = view.standings.find((s) => s.userId === "rival")!;
    expect([viewer.points, viewer.exacts]).toEqual([6, 1]);
    expect([rival.points, rival.exacts]).toEqual([1, 0]);
    const grid = view.pointGrid!;
    expect(grid.starPick).toBe(true);
    const f1 = grid.rows.find((r) => r.fixture.fixtureId === "f1")!;
    const viewerIdx = grid.entrants.findIndex((e) => e.userId === "viewer");
    expect(f1.cells[viewerIdx]).toEqual({ pick: [1, 0], points: 6, verdict: "exact", starred: true });
    expect(grid.entrants[viewerIdx].totalPoints).toBe(6);
  });

  it("(d) after the deadline, a starred match that is void shows as a lost star with 0 points", async () => {
    const view = await load({ gwNumber: 15, season: "2026-27", open: false, f2State: "void" });
    const grid = view.pointGrid!;
    const rivalIdx = grid.entrants.findIndex((e) => e.userId === "rival");
    const f2 = grid.rows.find((r) => r.fixture.fixtureId === "f2")!;
    expect(f2.cells[rivalIdx]).toEqual({ pick: [1, 1], points: 0, verdict: "void", starred: true });
    expect(view.standings.find((s) => s.userId === "rival")!.points).toBe(1);
  });

  it("(a) GW14: renders exactly as before — no star keys, no doubling, even with star data present", async () => {
    for (const open of [true, false]) {
      const view = await load({ gwNumber: 14, season: "2026-27", open });
      expect(view.starPick).toBe(false);
      expect(view.viewerStarFixtureId).toBeNull();
      const json = JSON.stringify(view);
      expect(json).not.toContain("isStar");
      expect(json).not.toContain('"starred"');
      expect(view.pointGrid?.starPick).toBeUndefined();
      if (!open) expect(view.standings.find((s) => s.userId === "viewer")!.points).toBe(3);
    }
  });

  it("an unknown season never turns the star on", async () => {
    const view = await load({ gwNumber: 20, season: undefined, open: false });
    expect(view.starPick).toBe(false);
    expect(view.standings.find((s) => s.userId === "viewer")!.points).toBe(3);
  });
});
