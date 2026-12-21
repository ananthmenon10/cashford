// Turns the pure Root for engine (lib/root-for.ts) into the plain, serialisable shape the league
// gameweek page renders: names, badges and kickoff data joined on, numbers as 0–1 chances.
import {
  computeRootFor,
  type RootForEntrant,
  type RootForFixture,
  type RootForRow,
  type Score,
} from "./root-for";

export const ROOT_FOR_LIFECYCLES = new Set(["CL2", "CL3", "CL4"]);

export type RootForViewFixture = {
  fixtureId: string;
  homeName: string;
  awayName: string;
  homeBadge: string | null;
  awayBadge: string | null;
  kickoffAt: string | null;
  status: string;
  minute: number | null;
  homeScore: number | null;
  awayScore: number | null;
};

// Star keys appear only when true, so a gameweek without Star pick carries no star data at all.
export type RootForViewRow = Omit<RootForRow, "starred"> & {
  starred?: true;
  fixture: RootForViewFixture;
  rivals: { name: string; pick: Score; starred?: true }[];
};

export type RootForViewDread = {
  fixture: RootForViewFixture;
  score: Score;
  names: string[];
  starred?: true;
};

export type RootForView = {
  /** Chance (0–1) for the viewer, or null when the viewer has no locked entry. */
  viewerWin: number | null;
  winChance: Record<string, number>;
  rows: RootForViewRow[];
  dread: RootForViewDread[];
  levelFixtureIds: string[];
  bigSwingFixtureIds: string[];
};

export type RootForViewInput = {
  viewerId: string;
  starPick: boolean;
  fixtures: (RootForViewFixture & { state: "active" | "void"; lambdaHome: number | null; lambdaAway: number | null })[];
  entrants: { userId: string; name: string; picks: { fixtureId: string; predHome: number; predAway: number; isStar?: boolean }[] }[];
};

export function buildRootForView(input: RootForViewInput): RootForView | null {
  if (input.entrants.length < 2) return null;
  const engineEntrants: RootForEntrant[] = input.entrants.map((e) => ({
    userId: e.userId,
    picks: Object.fromEntries(e.picks.map((p) => [p.fixtureId, [p.predHome, p.predAway] as Score])),
    starFixtureId: input.starPick ? e.picks.find((p) => p.isStar)?.fixtureId ?? null : null,
  }));
  const engineFixtures: RootForFixture[] = input.fixtures.map((f) => ({
    fixtureId: f.fixtureId,
    state: f.state,
    status: f.status,
    minute: f.minute,
    homeScore: f.homeScore,
    awayScore: f.awayScore,
    lambdaHome: f.lambdaHome,
    lambdaAway: f.lambdaAway,
  }));
  const result = computeRootFor({
    viewerId: input.viewerId,
    starPick: input.starPick,
    fixtures: engineFixtures,
    entrants: engineEntrants,
  });
  if (!result) return null;

  const fixtureById = new Map(
    input.fixtures.map((f) => [
      f.fixtureId,
      {
        fixtureId: f.fixtureId,
        homeName: f.homeName,
        awayName: f.awayName,
        homeBadge: f.homeBadge,
        awayBadge: f.awayBadge,
        kickoffAt: f.kickoffAt,
        status: f.status,
        minute: f.minute,
        homeScore: f.homeScore,
        awayScore: f.awayScore,
      } satisfies RootForViewFixture,
    ]),
  );
  const nameOf = new Map(input.entrants.map((e) => [e.userId, e.name]));
  const rivals = engineEntrants.filter((e) => e.userId !== input.viewerId);

  return {
    viewerWin: input.viewerId in result.winChance ? result.winChance[input.viewerId] : null,
    winChance: result.winChance,
    rows: result.rows.map(({ starred, ...row }) => ({
      ...row,
      ...(starred ? { starred: true as const } : {}),
      fixture: fixtureById.get(row.fixtureId)!,
      rivals: rivals
        .filter((r) => r.picks[row.fixtureId])
        .map((r) => ({
          name: nameOf.get(r.userId) ?? "",
          pick: r.picks[row.fixtureId],
          ...(input.starPick && r.starFixtureId === row.fixtureId ? { starred: true as const } : {}),
        })),
    })),
    dread: result.dread.map((d) => ({
      fixture: fixtureById.get(d.fixtureId)!,
      score: d.score,
      names: d.userIds.map((id) => nameOf.get(id) ?? ""),
      ...(d.starredBy.length > 0 ? { starred: true as const } : {}),
    })),
    levelFixtureIds: result.levelFixtureIds,
    bigSwingFixtureIds: result.bigSwingFixtureIds,
  };
}
