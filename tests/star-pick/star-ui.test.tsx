// @vitest-environment jsdom
// Star pick UI: the entry sheet requires and moves the star (GW15+) and is unchanged for GW14;
// the Picks card, the grid and the lost-star note render only for a Star pick gameweek.
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EntrySheet } from "../../components/gw/EntrySheet";
import { EntryCard } from "../../components/gw/EntryCard";
import { PointGrid } from "../../components/matches/PointGrid";
import { buildPointGrid } from "../../lib/point-grid";
import type { GameweekViewDTO } from "../../lib/gw-view";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

function fixture(id: string, overrides: Partial<GameweekViewDTO["fixtures"][number]> = {}) {
  return {
    fixtureId: id,
    membershipId: `m-${id}`,
    state: "active" as const,
    voidReason: null,
    kickoffAt: "2026-12-12T12:30:00.000Z",
    status: "scheduled",
    minute: null,
    homeScore: null,
    awayScore: null,
    homeName: `Home ${id}`,
    awayName: `Away ${id}`,
    homeShort: `H${id}`,
    awayShort: `A${id}`,
    ...overrides,
  };
}

function view(overrides: Partial<GameweekViewDTO> = {}): GameweekViewDTO {
  return {
    league: { id: "l1", name: "Test League", slug: "test-league", createdBy: "u1", status: "active" },
    participation: { format: "gameweek" } as GameweekViewDTO["participation"],
    competition: { id: "c1", name: "Premier League", format: "league" },
    gameweek: { id: "gw15", number: 15, name: "Gameweek 15", status: "open", deadlineAt: "2026-12-12T12:30:00.000Z" },
    hasSettledHistory: false,
    gameweekAccess: { now: null, last: null },
    adjacentGameweeks: [],
    contest: { id: "contest15", status: "open", stakeInr: 500, deadlineAt: "2026-12-12T12:30:00.000Z", inputVersion: 1 },
    lifecycle: "CL1" as GameweekViewDTO["lifecycle"],
    viewerParticipation: "VP1" as GameweekViewDTO["viewerParticipation"],
    render: {} as GameweekViewDTO["render"],
    fixtures: [fixture("f1"), fixture("f2")],
    viewerEntry: null,
    viewerPicks: [],
    starPick: true,
    viewerStarFixtureId: null,
    revealedPicks: [],
    standings: [],
    result: null,
    enteredCount: 0,
    eligibleCount: 3,
    potInr: 0,
    isDoubleGameweek: false,
    viewerEligibleFromGameweekNumber: 1,
    nudge: null,
    ...overrides,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response);
  vi.stubGlobal("fetch", fetchMock);
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

const touchAll = () => {
  for (const chip of screen.getAllByRole("button", { name: "1-0" })) fireEvent.click(chip);
};

describe("entry sheet — Star pick gameweek", () => {
  it("(e) with no star: helper line, REQUIRED box, Enter disabled and nothing posted", () => {
    render(<EntrySheet viewerId="v" view={view()} mirrorTargets={[]} />);
    touchAll();
    expect(screen.getByTestId("star-pick-helper")).toHaveTextContent("Star one match. Its points count double.");
    expect(screen.getByTestId("star-pick-required")).toHaveTextContent("No Star pick yet");
    const enter = screen.getByRole("button", { name: /Enter for ₹500/ });
    expect(enter).toBeDisabled();
    fireEvent.click(enter);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starring enables Enter and posts starFixtureId; tapping another star moves it (h)", async () => {
    render(<EntrySheet viewerId="v" view={view()} mirrorTargets={[]} />);
    touchAll();
    fireEvent.click(screen.getByRole("button", { name: "Make Home f1 v Away f1 your Star pick" }));
    expect(screen.getByTestId("star-pick-helper")).toHaveTextContent("Star pick: Home f1 v Away f1 · points x2");
    fireEvent.click(screen.getByRole("button", { name: "Make Home f2 v Away f2 your Star pick" }));
    expect(screen.getByRole("button", { name: /Home f2 v Away f2 is your Star pick/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Make Home f1 v Away f1 your Star pick" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("star-pick-required")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Enter for ₹500/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/gw/enter");
    expect(JSON.parse(String(init.body)).starFixtureId).toBe("f2");
  });

  it("edit picks starts from the saved star and keeps a star on a called-off match out (must re-star)", () => {
    const saved = view({
      viewerEntry: { id: "e1", status: "entered" },
      viewerPicks: [
        { fixtureId: "f1", predHome: 1, predAway: 0 },
        { fixtureId: "f2", predHome: 0, predAway: 0 },
      ],
      viewerStarFixtureId: "f2",
    });
    const { unmount } = render(<EntrySheet viewerId="v" view={saved} mirrorTargets={[]} />);
    expect(screen.getByTestId("star-pick-helper")).toHaveTextContent("Star pick: Home f2 v Away f2");
    unmount();
    render(
      <EntrySheet
        viewerId="v"
        view={{ ...saved, fixtures: [fixture("f1"), fixture("f2", { state: "void" })] }}
        mirrorTargets={[]}
      />,
    );
    expect(screen.getByTestId("star-pick-required")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save picks" })).toBeDisabled();
  });

  it("(a) GW14: no star control, no helper, no REQUIRED box; payload has no starFixtureId", async () => {
    render(<EntrySheet viewerId="v" view={view({ starPick: false, gameweek: { id: "gw14", number: 14, name: "Gameweek 14", status: "open", deadlineAt: "2026-12-05T12:30:00.000Z" } })} mirrorTargets={[]} />);
    touchAll();
    expect(screen.queryByTestId("star-pick-helper")).toBeNull();
    expect(screen.queryByTestId("star-pick-required")).toBeNull();
    expect(screen.queryByRole("button", { name: /Star pick/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Enter for ₹500/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body))).not.toHaveProperty("starFixtureId");
  });
});

describe("Picks card", () => {
  const fixtures = [fixture("f1"), fixture("f2")];
  const picks = [
    { fixtureId: "f1", predHome: 1, predAway: 1 },
    { fixtureId: "f2", predHome: 3, predAway: 0 },
  ];
  it("shows the starred chip with x2 and the private line", () => {
    const { container } = render(<EntryCard fixtures={fixtures} picks={picks} starPick starFixtureId="f2" />);
    expect(container.querySelector('[data-star-pick="true"]')).toHaveTextContent("Hf2 3–0 Af2x2");
    expect(screen.getByText("Star pick: Home f2 v Away f2. Only you can see it until the deadline.")).toBeInTheDocument();
  });
  it("prompts a starless Star pick entry to add one, and is unchanged for GW14", () => {
    const { container, unmount } = render(<EntryCard fixtures={fixtures} picks={picks} starPick starFixtureId={null} />);
    expect(container.querySelector("[data-star-pick-missing]")).toHaveTextContent("No Star pick yet");
    unmount();
    const before = render(<EntryCard fixtures={fixtures} picks={picks} />).container.innerHTML;
    cleanup();
    const after = render(<EntryCard fixtures={fixtures} picks={picks} starPick={false} starFixtureId="f2" />).container.innerHTML;
    expect(after).toBe(before);
  });
});

describe("prediction grid", () => {
  const base = {
    leagueId: "l1",
    leagueName: "L",
    gameweekNumber: 15,
    viewerId: "a",
    mode: "live" as const,
    entries: [
      { entryId: "ea", userId: "a", name: "An", status: "locked_in", picks: [
        { fixtureId: "f1", predHome: 3, predAway: 0, isStar: true },
        { fixtureId: "f2", predHome: 1, predAway: 1 },
      ] },
      { entryId: "eb", userId: "b", name: "Ut", status: "locked_in", picks: [
        { fixtureId: "f1", predHome: 2, predAway: 0 },
        { fixtureId: "f2", predHome: 0, predAway: 0, isStar: true },
      ] },
    ],
    fixtures: [
      { ...fixture("f1", { status: "finished", homeScore: 3, awayScore: 0 }), matchHref: "/m/f1" },
      { ...fixture("f2", { state: "void", status: "postponed" }), matchHref: "/m/f2" },
    ],
  };

  it("starred cell: ring, corner star, +6 x2; lost star on a void match; key line", () => {
    const grid = buildPointGrid({ ...base, starPick: true });
    expect(grid.entrants.map((e) => e.totalPoints)).toEqual([6, 1]);
    const { container } = render(<PointGrid grid={grid} />);
    const starred = container.querySelector('[data-star-pick="true"]')!;
    expect(starred).toHaveTextContent("3–0+6x2");
    expect(starred).toHaveAttribute("aria-label", "Star pick, points doubled");
    const lost = container.querySelector('[data-star-pick="lost"]')!;
    expect(lost).toHaveTextContent("0–0lost");
    expect(screen.getByTestId("point-grid-star-key")).toHaveTextContent("Star pick · points count double");
  });

  it("(a) without starPick the grid is byte-identical to a grid built with no star data", () => {
    const stripped = {
      ...base,
      entries: base.entries.map((e) => ({ ...e, picks: e.picks.map(({ isStar: _s, ...p }) => p) })),
    };
    expect(buildPointGrid(base)).toEqual(buildPointGrid(stripped));
    expect(JSON.stringify(buildPointGrid(base))).not.toContain("star");
    const a = render(<PointGrid grid={buildPointGrid(base)} />).container.innerHTML;
    cleanup();
    const b = render(<PointGrid grid={buildPointGrid(stripped)} />).container.innerHTML;
    expect(a).toBe(b);
    expect(a).not.toContain("data-star-pick");
  });

  it("settled mode reads doubled and starred rows from the stored snapshot", () => {
    const grid = buildPointGrid({
      ...base,
      starPick: true,
      mode: "settled",
      snapshots: {
        ea: { totalPoints: 6, cells: { f1: { points: 6, verdict: "exact", starred: true }, f2: { points: 0, verdict: "void" } } },
        eb: { totalPoints: 1, cells: { f1: { points: 1, verdict: "result" }, f2: { points: 0, verdict: "void", starred: true } } },
      },
    });
    expect(grid.rows[0].cells[0]).toEqual({ pick: [3, 0], points: 6, verdict: "exact", starred: true });
    expect(grid.rows[1].cells[1]).toEqual({ pick: [0, 0], points: 0, verdict: "void", starred: true });
  });
});
