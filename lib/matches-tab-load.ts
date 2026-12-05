import {
  resolveContestLifecycle,
  resolveViewerParticipation,
} from "./gw-state";
import { resolveAppGameweek, resolveGameweekFocus } from "./gw-resolve-app";
import {
  buildLeagueRow,
  buildGameweekSwitchOptions,
  sharedHeaderPoints,
  type FixtureRowView,
  type LeagueRef,
  type LeagueRowView,
  type MatchesTabScope,
  type MatchesTabView,
  type WinnersRecapView,
} from "./matches-tab";
import { isEligible } from "./gw-eligibility";
import { buildLiveInput, liveMoney } from "./gw-live-money";
import { collapseGameweekFixtures } from "./gw-fixtures";
import { rankGameweekScores } from "./gw-rank";
import { ordinal } from "./view-format";
import { MATCH_COPY } from "./match-copy";
import { homeCompetitionScopes } from "./gw-home";
import { compareFixtureKickoff } from "./fixture-order";
import { buildPointGrid, pointGridSnapshotFromResult } from "./point-grid";
import { starFixtureIdFromRows, starPickApplies } from "./star-pick";

type Client = Awaited<ReturnType<typeof import("./supabase/server").createClient>>;

function one<T>(value: T | T[]): T {
  return Array.isArray(value) ? value[0] : value;
}

const POINT_GRID_LIFECYCLES = new Set(["CL2", "CL3", "CL4", "CL5", "CL6", "CL7", "CL8", "CL10"]);

function gridName(entry: any): string {
  const profile = one(entry.profiles);
  return profile?.display_name ?? profile?.username ?? MATCH_COPY.pointGridUnknownPlayer;
}

function gridSnapshot(result: any) {
  return pointGridSnapshotFromResult(result);
}

type ScopeCandidate = {
  competitionId: string;
  competitionSlug: string;
  competitionName: string;
  competitionStatus: string;
  competitionSeason?: string | null;
};

export type MatchesTabLoadFlags = {
  strictScope: boolean;
  strictReadErrors: boolean;
};

export type MatchesTabLoadContext = {
  view: MatchesTabView;
  scopeCandidates: ScopeCandidate[];
  competition: {
    id: string;
    slug: string;
    name: string;
    status: string;
  };
  gameweeks: any[];
  contests: any[];
  contestWithCl: any[];
  membershipByGw: Map<string, any[]>;
  gwResults: any[];
  resolution: ReturnType<typeof resolveAppGameweek>;
  focusRef: any;
  focusContests: any[];
  focusEntries: any[];
  focusEntryResults: any[];
  focusPicks: any[];
  leagueRefs: LeagueRef[];
  leagueById: Map<string, LeagueRef>;
  scopeByLeague: Map<string, any>;
  memberScopeByLeague: Map<string, any>;
  boundaryById: Map<string, number>;
  resultByContest: Map<string, any>;
  userId: string;
  now: Date;
};

/**
 * The viewer's active competition scopes, in first-seen order — dedupe/ordering is delegated to
 * homeCompetitionScopes (the same helper the home hub's scope chips use) rather than reimplemented
 * here. league_competitions is RLS-scoped through leagues, so this naturally only ever sees the
 * viewer's own leagues; no explicit league_id filter is needed. A league_competitions row whose
 * link (not the competition itself) is archived is excluded, as is any competition the viewer has
 * fully left (member_competitions.left_at) via every league linking to it, and any non-"league"
 * format competition (cup-format WC2026 has no gameweek/fixtures concept this tab understands).
 */
async function resolveViewerCompetitionScopes(
  session: Client,
  userId: string,
): Promise<ScopeCandidate[]> {
  const { data: leagueCompetitions, error } = await session
    .from("league_competitions")
    .select(
      "league_id, competition_id, status, joined_at, competitions(id, slug, name, status, format, season)",
    )
    .neq("status", "archived")
    .order("joined_at", { ascending: true });
  if (error) throw new Error(`matches scopes: ${error.message}`);

  const { data: memberScopes, error: memberError } = await session
    .from("member_competitions")
    .select("league_id, competition_id, left_at")
    .eq("user_id", userId);
  if (memberError) throw new Error(`matches member scopes: ${memberError.message}`);
  const leftPairs = new Set(
    (memberScopes ?? [])
      .filter((row: any) => row.left_at)
      .map((row: any) => `${row.league_id}:${row.competition_id}`),
  );

  const cards: Array<{
    archived: boolean;
    format: "cup" | "gameweek" | "none";
    competitionSlug: string | null;
    competitionName: string;
    gameweekNumber: number | null;
  }> = [];
  const bySlug = new Map<string, ScopeCandidate>();
  for (const row of leagueCompetitions ?? []) {
    const competition: any = one((row as any).competitions);
    if (!competition || competition.status === "archived") continue;
    if (competition.format !== "league") continue;
    if (leftPairs.has(`${(row as any).league_id}:${(row as any).competition_id}`)) continue;
    cards.push({
      archived: false,
      format: "gameweek",
      competitionSlug: competition.slug,
      competitionName: competition.name,
      gameweekNumber: null,
    });
    if (!bySlug.has(competition.slug)) {
      bySlug.set(competition.slug, {
        competitionId: competition.id,
        competitionSlug: competition.slug,
        competitionName: competition.name,
        competitionStatus: competition.status,
        competitionSeason: competition.season ?? null,
      });
    }
  }
  return homeCompetitionScopes(cards).flatMap((scope) => {
    const candidate = bySlug.get(scope.competitionSlug);
    return candidate ? [candidate] : [];
  });
}

function fixtureState(fixture: any) {
  if (fixture.effective_state === "void" || fixture.state === "void") {
    return { effectiveState: "void" as const };
  }
  return {
    effectiveState: "active" as const,
    status: fixture.fixtures?.status,
    homeScore: fixture.fixtures?.ft_home,
    awayScore: fixture.fixtures?.ft_away,
  };
}

export async function loadMatchesTab(
  session: Client,
  userId: string,
  requestedGw?: number,
  now = new Date(),
  requestedScopeSlug?: string,
): Promise<MatchesTabView | null> {
  const loaded = await loadMatchesTabInternal(
    session,
    userId,
    requestedGw,
    now,
    requestedScopeSlug,
    { strictScope: false, strictReadErrors: false },
  );
  return loaded?.view ?? null;
}

export async function loadMatchesTabInternal(
  session: Client,
  userId: string,
  requestedGw?: number,
  now = new Date(),
  requestedScopeSlug?: string,
  flags: MatchesTabLoadFlags = { strictScope: false, strictReadErrors: false },
): Promise<MatchesTabLoadContext | null> {
  const scopeCandidates = await resolveViewerCompetitionScopes(session, userId);
  // Never leak another competition's fixtures: a viewer with zero active competition scopes
  // (e.g. a Solid Yenne Boys member, whose only link is the archived WC2026) gets nothing here —
  // the caller 404s rather than falling back to some other competition's data.
  if (!scopeCandidates.length) return null;
  const requestedScope = requestedScopeSlug
    ? scopeCandidates.find((scope) => scope.competitionSlug === requestedScopeSlug)
    : undefined;
  if (flags.strictScope && requestedScopeSlug && !requestedScope) return null;
  const activeScope = requestedScope ?? scopeCandidates[0];
  const competition = {
    id: activeScope.competitionId,
    slug: activeScope.competitionSlug,
    name: activeScope.competitionName,
    status: activeScope.competitionStatus,
  };
  const viewerScopes: MatchesTabScope[] = scopeCandidates.map((scope) => ({
    slug: scope.competitionSlug,
    name: scope.competitionName,
  }));

  const [
    { data: leagues, error: leagueError },
    { data: scopes, error: scopeError },
    { data: memberScopes, error: memberScopeError },
  ] = await Promise.all([
      session.from("leagues").select("id, slug, name, status").order("name"),
      session
        .from("league_competitions")
        .select("league_id, status, eligible_from_gameweek_id")
        .eq("competition_id", competition.id),
      session
        .from("member_competitions")
        .select("league_id, eligible_from_gameweek_id, left_at")
        .eq("competition_id", competition.id)
        .eq("user_id", userId),
  ]);
  if (leagueError) throw new Error(`matches leagues: ${leagueError.message}`);
  if (flags.strictReadErrors && scopeError) {
    throw new Error(`matches scope-links: ${scopeError.message}`);
  }
  if (flags.strictReadErrors && memberScopeError) {
    throw new Error(`matches member-scopes: ${memberScopeError.message}`);
  }
  const scopeIds = new Set((scopes ?? []).map((scope: any) => scope.league_id));
  const leagueRefs: LeagueRef[] = (leagues ?? [])
    .filter((league: any) => scopeIds.has(league.id))
    .map((league: any) => ({
      id: league.id,
      slug: league.slug,
      name: league.name,
    }));
  const leagueById = new Map(leagueRefs.map((league) => [league.id, league]));
  const scopeByLeague = new Map(
    (scopes ?? []).map((scope: any) => [scope.league_id, scope]),
  );
  const memberScopeByLeague = new Map(
    (memberScopes ?? []).map((scope: any) => [scope.league_id, scope]),
  );

  const { data: gameweeks, error: gameweekError } = await session
    .from("gameweeks")
    .select("id, number, name, deadline_at, status")
    .eq("competition_id", competition.id)
    .order("number");
  if (gameweekError) {
    throw new Error(`matches gameweeks: ${gameweekError.message}`);
  }
  if (!gameweeks?.length) return null;

  const { data: contests, error: contestError } = leagueRefs.length
    ? await session
        .from("gameweek_contests")
        .select(
          "id, league_id, gameweek_id, stake_inr, deadline_at, status, input_version",
        )
        .eq("competition_id", competition.id)
        .in("league_id", leagueRefs.map((league) => league.id))
    : { data: [], error: null };
  if (contestError) throw new Error(`matches contests: ${contestError.message}`);

  const gwIds = gameweeks.map((gw: any) => gw.id);
  const [
    { data: memberships, error: membershipError },
    { data: gwResults, error: resultError },
  ] = await Promise.all([
    session
      .from("gameweek_fixtures")
      .select(
        "id, gameweek_id, fixture_id, state, fixtures(id,external_id,kickoff_at,status,status_detail,minute,ft_home,ft_away,home:teams!fixtures_home_team_id_fkey(id,name,flag_url),away:teams!fixtures_away_team_id_fkey(id,name,flag_url),fixture_insights(fixture_id))",
      )
      .in("gameweek_id", gwIds),
    contests?.length
      ? session
          .from("gameweek_results")
          .select(
            "gameweek_contest_id, outcome, settled_version, void_reason, tiebreak_used, pot_inr",
          )
          .in("gameweek_contest_id", contests.map((contest: any) => contest.id))
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (membershipError) {
    throw new Error(`matches memberships: ${membershipError.message}`);
  }
  if (resultError) throw new Error(`matches results: ${resultError.message}`);
  const membershipByGw = new Map<string, any[]>();
  for (const gameweek of gameweeks) {
    const history = (memberships ?? [])
      .filter((membership: any) => membership.gameweek_id === gameweek.id)
      .map((membership: any) => ({
        fixtureId: membership.fixture_id,
        membershipId: membership.id,
        state: membership.state,
        fixture: one(membership.fixtures),
      }));
    const effective = collapseGameweekFixtures(history).map((membership) => ({
      id: membership.membershipId,
      gameweek_id: gameweek.id,
      fixture_id: membership.fixtureId,
      state: membership.state,
      effective_state: membership.state,
      fixtures: membership.fixture,
    }));
    membershipByGw.set(gameweek.id, effective);
  }
  const resultByContest = new Map(
    (gwResults ?? []).map((result: any) => [
      result.gameweek_contest_id,
      result,
    ]),
  );
  const contestWithCl = (contests ?? []).map((contest: any) => {
    const result: any = resultByContest.get(contest.id);
    const cl = resolveContestLifecycle(
      {
        status: contest.status,
        deadlineAt: contest.deadline_at,
        inputVersion: contest.input_version,
      },
      null,
      (membershipByGw.get(contest.gameweek_id) ?? []).map(fixtureState),
      result
        ? {
            outcome: result.outcome,
            settledVersion: result.settled_version,
            voidReason: result.void_reason,
          }
        : null,
      now,
    );
    return { ...contest, cl };
  });
  const resolution = resolveAppGameweek({
    competition: {
      id: competition.id,
      archived: competition.status === "archived",
    },
    gameweeks: gameweeks.map((gw: any) => ({
      id: gw.id,
      number: gw.number,
      label: gw.name,
      deadlineAt: gw.deadline_at ? new Date(gw.deadline_at) : null,
    })),
    contests: contestWithCl.map((contest: any) => ({
      gwId: contest.gameweek_id,
      leagueId: contest.league_id,
      status: contest.status,
      deadlineAt: new Date(contest.deadline_at),
      inputVersion: contest.input_version,
      cl: contest.cl,
    })),
    results: (gwResults ?? []).flatMap((result: any) => {
      const contest = (contests ?? []).find(
        (row: any) => row.id === result.gameweek_contest_id,
      );
      return contest
        ? [{
            gwId: contest.gameweek_id,
            leagueId: contest.league_id,
            outcome: result.outcome,
            settledVersion: result.settled_version,
          }]
        : [];
    }),
    viewerLeagueIds: leagueRefs.map((league) => league.id),
    now,
  });
  const requested = requestedGw
    ? gameweeks.find((gw: any) => gw.number === requestedGw)
    : null;
  const focusGw = resolveGameweekFocus(resolution);
  const focusRef =
    requested ??
    (focusGw ? gameweeks.find((gw: any) => gw.id === focusGw.id) : gameweeks[0]);
  if (!focusRef) return null;
  const focusContests = contestWithCl.filter(
    (contest: any) => contest.gameweek_id === focusRef.id,
  );
  const focusDeadline =
    focusRef.deadline_at ?? focusContests[0]?.deadline_at ?? null;
  if (!focusDeadline) return null;
  const contestIds = focusContests.map((contest: any) => contest.id);
  const [
    { data: entries, error: entriesError },
    { data: entryResults, error: entryResultsError },
  ] = contestIds.length
    ? await Promise.all([
        session
          .from("gameweek_entries")
          .select(
            "id, gameweek_contest_id, league_id, user_id, status, profiles(display_name,username)",
          )
          .in("gameweek_contest_id", contestIds),
        session
          .from("gameweek_entry_results")
          .select("*")
          .in("gameweek_contest_id", contestIds),
      ])
    : [{ data: [] }, { data: [] }];
  if (flags.strictReadErrors && entriesError) {
    throw new Error(`matches focus-entries: ${entriesError.message}`);
  }
  if (flags.strictReadErrors && entryResultsError) {
    throw new Error(`matches entry-results: ${entryResultsError.message}`);
  }
  const entryIds = (entries ?? []).map((entry: any) => entry.id);
  const { data: picks, error: picksError } = entryIds.length
    ? await session
        .from("gameweek_picks")
        .select("entry_id, fixture_id, pred_home, pred_away, is_star")
        .in("entry_id", entryIds)
    : { data: [] };
  if (flags.strictReadErrors && picksError) {
    throw new Error(`matches picks: ${picksError.message}`);
  }
  const picksByEntry = new Map<string, any[]>();
  for (const pick of picks ?? []) {
    const rows = picksByEntry.get(pick.entry_id) ?? [];
    rows.push(pick);
    picksByEntry.set(pick.entry_id, rows);
  }
  const entryResultByEntry = new Map(
    (entryResults ?? []).map((result: any) => [result.entry_id, result]),
  );
  const myEntries = (entries ?? []).filter(
    (entry: any) => entry.user_id === userId,
  );
  const myEntryByContest = new Map(
    myEntries.map((entry: any) => [entry.gameweek_contest_id, entry]),
  );
  const myPickByFixture = new Map<string, any[]>();
  for (const pick of picks ?? []) {
    const entry = myEntries.find((row: any) => row.id === pick.entry_id);
    if (!entry) continue;
    const rows = myPickByFixture.get(pick.fixture_id) ?? [];
    rows.push({ ...pick, entry });
    myPickByFixture.set(pick.fixture_id, rows);
  }

  const boundaryById = new Map(
    gameweeks.map((gameweek: any) => [gameweek.id, gameweek.number]),
  );
  const focusMemberships = membershipByGw.get(focusRef.id) ?? [];
  // Star pick for the focus gameweek. Picks are read on the session client, so another member's
  // star (like their scoreline) is only visible after the deadline.
  const starPick = starPickApplies({
    season: activeScope.competitionSeason,
    gameweekNumber: focusRef.number,
  });
  const liveByContest = new Map<string, ReturnType<typeof liveMoney>>();
  for (const contest of focusContests) {
    if (!["CL3", "CL4", "CL6", "CL8"].includes(contest.cl)) continue;
    const lockedEntries = (entries ?? []).filter(
      (entry: any) =>
        entry.gameweek_contest_id === contest.id &&
        entry.status === "locked_in",
    );
    const liveInput = buildLiveInput({
      starPick,
      entries: lockedEntries.map((entry: any) => ({
        userId: entry.user_id,
        picks: (picksByEntry.get(entry.id) ?? []).map((pick: any) => ({
          fixtureId: pick.fixture_id,
          predHome: pick.pred_home,
          predAway: pick.pred_away,
        })),
        ...(starPick ? { starFixtureId: starFixtureIdFromRows(picksByEntry.get(entry.id)) } : {}),
      })),
      fixtures: focusMemberships.map((membership: any) => {
        const fixture = membership.fixtures;
        const voided =
          membership.effective_state === "void" ||
          membership.state === "void";
        return {
          fixtureId: membership.fixture_id,
          state: voided
            ? ("void" as const)
            : fixture?.status === "finished"
              ? ("final" as const)
              : fixture?.status === "live"
                ? ("live" as const)
                : ("upcoming" as const),
          home: fixture?.ft_home ?? null,
          away: fixture?.ft_away ?? null,
        };
      }),
      stakeInr: contest.stake_inr,
    });
    if (!liveInput) {
      liveByContest.set(contest.id, null);
      continue;
    }
    try {
      liveByContest.set(contest.id, liveMoney(liveInput));
    } catch {
      liveByContest.set(contest.id, null);
    }
  }

  const leagueRows = buildLeagueRows({
    contests: focusContests,
    entries: entries ?? [],
    entryResults: entryResults ?? [],
    userId,
    focusRef,
    gameweeks,
    leagueById,
    scopeByLeague,
    memberScopeByLeague,
    boundaryById,
    resultByContest,
    liveByContest,
  });

  const pointGridByLeague = new Map<string, ReturnType<typeof buildPointGrid>>();
  for (const contest of focusContests) {
    if (!POINT_GRID_LIFECYCLES.has(contest.cl)) continue;
    const league = leagueById.get(contest.league_id);
    if (!league) continue;
    const contestEntries = (entries ?? []).filter(
      (entry: any) => entry.gameweek_contest_id === contest.id,
    );
    const snapshots = Object.fromEntries(
      (entryResults ?? [])
        .filter((result: any) => result.gameweek_contest_id === contest.id)
        .map((result: any) => [result.entry_id, gridSnapshot(result)]),
    );
    pointGridByLeague.set(
      league.id,
      buildPointGrid({
        leagueId: league.id,
        leagueName: league.name,
        gameweekNumber: focusRef.number,
        viewerId: userId,
        starPick,
        mode: ["CL5", "CL6", "CL7", "CL8"].includes(contest.cl) ? "settled" : "live",
        entries: contestEntries.map((entry: any) => ({
          entryId: entry.id,
          userId: entry.user_id,
          name: gridName(entry),
          status: entry.status,
          picks: (picksByEntry.get(entry.id) ?? []).map((pick: any) => ({
            fixtureId: pick.fixture_id,
            predHome: pick.pred_home,
            predAway: pick.pred_away,
            ...(starPick && pick.is_star === true ? { isStar: true } : {}),
          })),
        })),
        fixtures: focusMemberships.map((membership: any) => {
          const fixture = membership.fixtures;
          const voided = membership.effective_state === "void" || membership.state === "void";
          const home = one(fixture?.home);
          const away = one(fixture?.away);
          return {
            fixtureId: membership.fixture_id,
            externalId: fixture?.external_id ?? null,
            homeName: home?.name ?? "TBC",
            awayName: away?.name ?? "TBC",
            kickoffAt: fixture?.kickoff_at ?? null,
            status: fixture?.status ?? "scheduled",
            minute: fixture?.minute ?? null,
            homeScore: fixture?.ft_home ?? null,
            awayScore: fixture?.ft_away ?? null,
            state: voided ? "void" as const : "active" as const,
            matchHref: `/m/${membership.fixture_id}`,
          };
        }),
        snapshots,
      }),
    );
  }
  const pointGrids = leagueRows.flatMap((row) => {
    const grid = pointGridByLeague.get(row.league.id);
    return grid ? [grid] : [];
  });

  const fixtureRows: FixtureRowView[] = (membershipByGw.get(focusRef.id) ?? [])
    .filter((membership: any) => membership.fixtures)
    .sort(
      (a: any, b: any) => compareFixtureKickoff(
        {
          id: a.fixtures.id,
          kickoffAt: a.fixtures.kickoff_at,
          externalId: a.fixtures.external_id,
        },
        {
          id: b.fixtures.id,
          kickoffAt: b.fixtures.kickoff_at,
          externalId: b.fixtures.external_id,
        },
      ),
    )
    .map((membership: any) => {
      const fixture = membership.fixtures;
      const membershipVoid =
        membership.effective_state === "void" || membership.state === "void";
      const calls = myPickByFixture.get(fixture.id) ?? [];
      const liveCall = (entry: any) => {
        const live = liveByContest
          .get(entry.gameweek_contest_id)
          ?.find((row) => row.userId === entry.user_id);
        return live?.perFixture.find(
          (score) => score.fixtureId === fixture.id,
        );
      };
      const call: FixtureRowView["yourCall"] =
        calls.length === 0
          ? ({ kind: "none" } as const)
          : calls.every(
                (row) =>
                  row.pred_home === calls[0].pred_home &&
                  row.pred_away === calls[0].pred_away &&
                  (!starPick || (row.is_star === true) === (calls[0].is_star === true)),
              )
            ? {
                kind: "same",
                score: [
                  calls[0].pred_home,
                  calls[0].pred_away,
                ] as [number, number],
                leagues: calls.flatMap((row) => {
                  const league = leagueById.get(row.entry.league_id);
                  return league ? [league] : [];
                }),
                points:
                  liveCall(calls[0].entry)?.pts ??
                  pointsForFixture(
                    calls[0].entry.id,
                    fixture.id,
                    entryResultByEntry,
                  ),
                verdict: displayVerdict(
                  liveCall(calls[0].entry)?.verdict ??
                    verdictForFixture(
                      calls[0].entry.id,
                      fixture.id,
                      entryResultByEntry,
                    ),
                ),
                ...(starPick && calls[0].is_star === true ? { starred: true as const } : {}),
              }
            : {
                kind: "varies",
                calls: calls
                  .flatMap((row) => {
                    const league = leagueById.get(row.entry.league_id);
                    if (!league) return [];
                    const callVerdict = displayVerdict(
                      liveCall(row.entry)?.verdict ??
                        verdictForFixture(
                          row.entry.id,
                          fixture.id,
                          entryResultByEntry,
                        ),
                    );
                    return [{
                      score: [row.pred_home, row.pred_away] as [number, number],
                      league,
                      points:
                        liveCall(row.entry)?.pts ??
                        pointsForFixture(
                          row.entry.id,
                          fixture.id,
                          entryResultByEntry,
                        ),
                      ...(callVerdict ? { verdict: callVerdict } : {}),
                      ...(starPick && row.is_star === true ? { starred: true as const } : {}),
                    }];
                  })
                  .sort((a, b) => b.points - a.points),
              };
      const display = fixtureLabel(fixture, membershipVoid);
      return {
        id: fixture.id,
        externalId: fixture.external_id ?? null,
        state: display.label,
        scheduled: display.scheduled,
        kickoffAt: fixture.kickoff_at ?? null,
        home: {
          name: one(fixture.home)?.name ?? "TBC",
          crest: one(fixture.home)?.flag_url ?? null,
        },
        away: {
          name: one(fixture.away)?.name ?? "TBC",
          crest: one(fixture.away)?.flag_url ?? null,
        },
        score:
          membershipVoid ||
          fixture.status === "scheduled" ||
          fixture.ft_home == null ||
          fixture.ft_away == null
            ? null
            : [fixture.ft_home, fixture.ft_away] as [number, number],
        matchHref: `/m/${fixture.id}`,
        insightsMark: Array.isArray(fixture.fixture_insights)
          ? fixture.fixture_insights.length > 0
          : !!fixture.fixture_insights,
        yourCall: call,
      };
    });
  const gwState: MatchesTabView["gw"]["state"] = focusContests.some(
    (contest: any) => contest.cl === "CL3" || contest.cl === "CL4",
  )
    ? "live"
    : focusContests.every(
          (contest: any) => contest.cl === "CL5" || contest.cl === "CL7",
        ) && focusContests.length > 0
      ? "settled"
      : "pre";
  const recap = buildWinnersRecap(
    focusContests,
    gwResults ?? [],
    entries ?? [],
    entryResults ?? [],
    leagueById,
  );
  const latestSettled = resolution.latestSettledGw;
  const settledRecap =
    !requested &&
    latestSettled &&
    resolution.nextOpenGw?.id === focusRef.id &&
    latestSettled.id !== focusRef.id
      ? {
          gwNumber: latestSettled.number,
          href: `/matches?gw=${latestSettled.number}`,
        }
      : undefined;
  const view: MatchesTabView = {
    competition: {
      id: competition.id,
      slug: competition.slug,
      name: competition.name,
      archived: competition.status === "archived",
    },
    scopes: viewerScopes,
    selectedScope: competition.slug,
    gw: {
      id: focusRef.id,
      number: focusRef.number,
      label: focusRef.name,
      state: gwState,
      deadlineAt: focusDeadline,
      isCurrent: resolution.currentGw?.id === focusRef.id,
    },
    picker: (() => {
      const switcher = buildGameweekSwitchOptions({
        gameweeks: gameweeks.map((gameweek: any) => ({
          id: gameweek.id,
          number: gameweek.number,
          name: gameweek.name,
          deadlineAt: gameweek.deadline_at ?? null,
        })),
        contests: contestWithCl.map((contest: any) => ({
          gameweekId: contest.gameweek_id,
          lifecycle: contest.cl,
        })),
        focusNumber: focusRef.number,
      });
      return {
        prev: switcher.find((option) => option.role === "previous" && !option.disabled)?.number ?? undefined,
        next: switcher.find((option) => option.role === "next" && !option.disabled)?.number ?? undefined,
        switcher,
        range: gameweeks.map((gw: any) => gw.number),
        futureCaveat: gwState === "pre",
      };
    })(),
    yourGw: leagueRows.length
      ? {
          enteredCount: myEntries.length,
          leagueCount: leagueRefs.length,
          toGo: gwState === "pre" ? leagueRefs.length - myEntries.length : null,
          headerPoints: sharedHeaderPoints(leagueRows),
          rows: leagueRows,
          provisional: gwState === "live",
          ...(settledRecap ? { recap: settledRecap } : {}),
        }
      : null,
    ...(pointGrids.length ? { pointGrids } : {}),
    winnersRecap: recap.length ? recap : null,
    fixtures: fixtureRows,
  };
  return {
    view,
    scopeCandidates,
    competition,
    gameweeks,
    contests: contests ?? [],
    contestWithCl,
    membershipByGw,
    gwResults: gwResults ?? [],
    resolution,
    focusRef,
    focusContests,
    focusEntries: entries ?? [],
    focusEntryResults: entryResults ?? [],
    focusPicks: picks ?? [],
    leagueRefs,
    leagueById,
    scopeByLeague,
    memberScopeByLeague,
    boundaryById,
    resultByContest,
    userId,
    now,
  };
}

export function buildLeagueRows(input: {
  contests: any[];
  entries: any[];
  entryResults: any[];
  userId: string;
  focusRef: { number: number };
  gameweeks: any[];
  leagueById: Map<string, LeagueRef>;
  scopeByLeague: Map<string, any>;
  memberScopeByLeague: Map<string, any>;
  boundaryById: Map<string, number>;
  resultByContest: Map<string, any>;
  liveByContest: Map<string, ReturnType<typeof liveMoney>>;
}): LeagueRowView[] {
  const entryResultByEntry = new Map(
    input.entryResults.map((result: any) => [result.entry_id, result]),
  );
  const myEntryByContest = new Map(
    input.entries
      .filter((entry: any) => entry.user_id === input.userId)
      .map((entry: any) => [entry.gameweek_contest_id, entry]),
  );

  return input.contests
    .map((contest: any) => {
      const league = input.leagueById.get(contest.league_id);
      if (!league) return null;
      const entry: any = myEntryByContest.get(contest.id);
      const leagueScope: any = input.scopeByLeague.get(contest.league_id);
      const memberScope: any = input.memberScopeByLeague.get(contest.league_id);
      const participation = resolveViewerParticipation({
        eligible: isEligible(
          {
            leagueEligibleFromNumber: leagueScope?.eligible_from_gameweek_id
              ? input.boundaryById.get(leagueScope.eligible_from_gameweek_id) ?? null
              : null,
            memberEligibleFromNumber: memberScope?.eligible_from_gameweek_id
              ? input.boundaryById.get(memberScope.eligible_from_gameweek_id) ?? null
              : null,
            leftAt: memberScope?.left_at ?? null,
          },
          input.focusRef.number,
        ),
        entryStatus: entry?.status ?? null,
      });
      const result: any = entry ? entryResultByEntry.get(entry.id) : null;
      const live = entry
        ? input.liveByContest
            .get(contest.id)
            ?.find((row) => row.userId === entry.user_id) ?? null
        : null;
      const lockedFieldSize = input.entries.filter(
        (row: any) =>
          row.gameweek_contest_id === contest.id &&
          row.status === "locked_in",
      ).length;
      return buildLeagueRow(contest.cl, participation, {
        league,
        raceHref: `/leagues/${league.slug}`,
        cta:
          contest.cl === "CL1" &&
          ["VP1", "VP2", "VP3"].includes(participation)
            ? {
                label: participation === "VP1" ? MATCH_COPY.enterGw : MATCH_COPY.editPicks,
                href: `/leagues/${league.slug}/enter`,
              }
            : undefined,
        points: live?.points ?? result?.points ?? null,
        netInr: live?.netInr ?? result?.net_inr ?? null,
        fieldSize: live?.fieldSize ?? lockedFieldSize,
        ordinal: live
          ? ordinal(live.rank)
          : result
            ? rankForEntry(
                entry.id,
                input.entryResults.filter(
                  (row: any) => row.gameweek_contest_id === contest.id,
                ),
              )
            : null,
        voidReason: input.resultByContest.get(contest.id)?.void_reason,
      });
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
}

function rankForEntry(entryId: string, results: any[]) {
  const ranked = results.filter(
    (result) =>
      typeof result.points === "number" &&
      typeof result.exacts === "number" &&
      typeof result.goal_error === "number",
  );
  const rank = rankGameweekScores(
    ranked.map((result) => ({
      userId: result.entry_id,
      points: result.points,
      exacts: result.exacts,
      goalError: result.goal_error,
    })),
  ).get(entryId);
  return rank == null ? null : ordinal(rank);
}

function pointsForFixture(
  entryId: string,
  fixtureId: string,
  results: Map<string, any>,
) {
  return (
    results
      .get(entryId)
      ?.per_fixture?.find((row: any) => row.fixtureId === fixtureId)?.pts ?? 0
  );
}

function verdictForFixture(
  entryId: string,
  fixtureId: string,
  results: Map<string, any>,
) {
  return results
    .get(entryId)
    ?.per_fixture?.find((row: any) => row.fixtureId === fixtureId)?.verdict;
}

function displayVerdict(
  value: unknown,
): "exact" | "result" | "miss" | undefined {
  return value === "exact" || value === "result" || value === "miss"
    ? value
    : undefined;
}

export function fixtureLabel(
  fixture: any,
  membershipVoid: boolean,
): { label: string; scheduled: boolean } {
  if (membershipVoid) {
    return {
      label: fixture.status === "postponed" ? "Postponed · Void" : "Void",
      scheduled: false,
    };
  }
  if (fixture.status === "live") {
    // U+2032 (prime), matching MATCH_COPY.liveMinute's glyph on the client — the two must render
    // the same "LIVE 63′" shape, whether it comes off the server label or the client's own
    // minute-based badge.
    return { label: `${fixture.minute ?? ""}′ · LIVE`, scheduled: false };
  }
  if (fixture.status === "finished") return { label: "FT", scheduled: false };
  if (fixture.status === "postponed") {
    return { label: "Postponed", scheduled: false };
  }
  if (fixture.status === "cancelled" || fixture.status === "abandoned") {
    return { label: "Void", scheduled: false };
  }
  return {
    label: fixture.kickoff_at ? "" : MATCH_COPY.dateTbc,
    scheduled: Boolean(fixture.kickoff_at),
  };
}

function buildWinnersRecap(
  contests: any[],
  results: any[],
  entries: any[],
  entryResults: any[],
  leagueById: Map<string, LeagueRef>,
): WinnersRecapView[] {
  const recap: WinnersRecapView[] = [];
  for (const contest of contests) {
    const league = leagueById.get(contest.league_id);
    const result = results.find(
      (row) => row.gameweek_contest_id === contest.id,
    );
    if (!league || !result) continue;
    if (contest.cl === "CL6" || contest.cl === "CL8") {
      recap.push({
        kind: "recalculating",
        league,
        href: `/leagues/${league.slug}`,
      });
      continue;
    }
    if (result.outcome === "void") {
      recap.push({
        kind: "void",
        league,
        voidReason: result.void_reason,
        href: `/leagues/${league.slug}`,
      });
      continue;
    }
    const winners = entryResults
      .filter(
        (row) =>
          row.gameweek_contest_id === contest.id && row.is_winner,
      )
      .flatMap((row) => {
        const entry = entries.find((candidate) => candidate.id === row.entry_id);
        const profile = entry ? one(entry.profiles) : null;
        return entry
          ? [{
              name: profile?.display_name ?? profile?.username ?? "Player",
              points: row.points,
            }]
          : [];
      });
    recap.push({
      kind: "settled",
      league,
      potInr: result.pot_inr ?? 0,
      winners,
      tiebreakUsed: result.tiebreak_used,
      href: `/leagues/${league.slug}`,
    });
  }
  return recap;
}
