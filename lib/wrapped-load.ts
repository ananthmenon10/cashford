import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WrappedResult, WrappedSnapshotPayload } from "@/lib/wrapped-view";
import { entryTeaser, teaserFromRow, TEASER_PATHS, type TeaserRow, type WrappedEntryTeaser } from "@/lib/wrapped-cards";
import type { Scorer } from "./espn-summary";
import { mapInsightsView } from "./espn-insights";
import { collapseGameweekFixtures } from "./gw-fixtures";
import { isGameweekResultDirty } from "./net-balance";
import { CLUB_NAME_ALIAS } from "./club-name-alias";
import type {
  WrappedBracket,
  WrappedCompetition,
  WrappedFixture,
  WrappedGoal,
  WrappedInput,
  WrappedMember,
  WrappedOutcome,
  WrappedPayment,
  WrappedPick,
  WrappedRound,
  WrappedRoundResult,
  WrappedTransfer,
} from "./wrapped-input";

// Cashford Wrapped — the database side. Reads one league's year (both money formats) into the
// engine's WrappedInput, and stores / reads the frozen per-member snapshots.
//
// Egress rule: every select names its columns (fixture_match_data especially: fixture_id,
// scorers only). Unbounded reads are paged in 1,000-row ranges and id lists are chunked.

type CashfordClient = SupabaseClient<any, "cashford", any>;

export const WRAPPED_TIME_ZONE = "Asia/Kolkata";
const PAGE_SIZE = 1000;
const IN_CHUNK = 200;
const TOURNAMENT = "wc2026";
const IST_OFFSET_MS = 330 * 60 * 1000;

const CUP_FINAL_STATUSES = ["settled", "void", "cancelled"] as const;
const OUTCOMES = new Set<WrappedOutcome>(["home", "draw", "away"]);
const TIEBREAKS = new Set(["none", "exacts", "goalError", "split"]);

export const WRAPPED_FIXTURE_SELECT =
  "id, competition_id, round, is_knockout, kickoff_at, home_team_id, away_team_id, home_label, away_label, status, status_detail, ht_home, ht_away, ft_home, ft_away, et_home, et_away, pen_home, pen_away, advancer_team_id, home_team:teams!fixtures_home_team_id_fkey(id, name, short_name), away_team:teams!fixtures_away_team_id_fkey(id, name, short_name)";
export const WRAPPED_MATCH_DATA_SELECT = "fixture_id, scorers";
export const WRAPPED_INSIGHTS_SELECT =
  "fixture_id, odds_available, p_home, p_draw, p_away, top_scores";
export const WRAPPED_XG_SELECT = "fixture_id, provider, xg_home, xg_away, xg_ok";

// ---------------------------------------------------------------------------------------------
// small helpers (same conventions as lib/analytics-corpus-load.ts)
// ---------------------------------------------------------------------------------------------

function fail(error: { message?: string } | null, context: string): void {
  if (error) throw new Error(`${context}: ${error?.message ?? "query-failed"}`);
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function chunks<T>(values: readonly T[], size = IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    out.push(values.slice(index, index + size));
  }
  return out;
}

async function readPages<T>(makeQuery: () => any, context: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const query = await makeQuery().range(from, from + PAGE_SIZE - 1);
    fail(query.error, context);
    const page = (query.data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** Page every chunk of an `.in()` id list. */
async function readChunked<T>(
  ids: readonly string[],
  makeQuery: (chunk: string[]) => any,
  context: string,
): Promise<T[]> {
  const unique = [...new Set(ids)].filter(Boolean).sort();
  const rows: T[] = [];
  for (const chunk of chunks(unique)) {
    rows.push(...(await readPages<T>(() => makeQuery(chunk), context)));
  }
  return rows;
}

function ms(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function iso(value: unknown): string | null {
  const parsed = ms(value);
  return parsed == null ? null : new Date(parsed).toISOString();
}

function int(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function finite(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function profileName(profile: any): string | null {
  const value = one<any>(profile);
  return value?.display_name ?? value?.username ?? null;
}

/** Jan 1 of `year`, 00:00 Asia/Kolkata, as an ISO instant. */
export function wrappedYearStart(year: number): string {
  return new Date(Date.UTC(year, 0, 1) - IST_OFFSET_MS).toISOString();
}

/** The Asia/Kolkata calendar date (YYYY-MM-DD) of an instant. */
function istDate(instantMs: number): string {
  return new Date(instantMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------------------------
// goals (fixture_match_data.scorers)
// ---------------------------------------------------------------------------------------------

/** Same acceptance rules as coerceScorerLines in lib/match-detail.ts (not exported there): the
 * stored shape is espn-summary's Scorer[] ({ team, player, minutes[] }), minutes already folded
 * (90+4 → 94) by matchMinute. */
function coerceScorers(value: unknown): Scorer[] | null {
  if (!Array.isArray(value)) return null;
  const rows: Scorer[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
    const row = candidate as Record<string, unknown>;
    const team = row.team === "home" || row.team === "away" ? row.team : null;
    const player =
      typeof row.player === "string" && row.player.trim() ? row.player.trim() : null;
    if (!team || !player || !Array.isArray(row.minutes)) continue;
    const minutes = row.minutes.flatMap((minute) => {
      const parsed = finite(minute);
      return parsed == null ? [] : [parsed];
    });
    if (minutes.length) rows.push({ team, player, minutes });
  }
  return rows;
}

/**
 * Goals in match order, or null when they cannot be trusted. The stored scorer rows carry the
 * side ESPN credited each goal to (own goals are credited to the benefiting side by the summary
 * adapter's team mapping); the per-side count must equal the stored final score exactly, which
 * also rejects any list that swept in penalty-shootout kicks. A regulation 0–0 is [] even when
 * no scorer row exists (the adapter stores null, not [], for a goalless match).
 */
export function wrappedGoals(input: {
  state: "final" | "void";
  ftHome: number | null;
  ftAway: number | null;
  wentBeyond90: boolean;
  scorers: unknown;
  hasMatchData: boolean;
}): WrappedGoal[] | null {
  if (input.state !== "final" || input.ftHome == null || input.ftAway == null) return null;
  if (input.ftHome === 0 && input.ftAway === 0 && !input.wentBeyond90) return [];
  if (!input.hasMatchData) return null;
  const lines = coerceScorers(input.scorers);
  if (!lines) return null;
  const goals: WrappedGoal[] = [];
  for (const line of lines) {
    for (const minute of line.minutes) {
      if (!Number.isFinite(minute) || minute < 0) return null;
      goals.push({ minute, side: line.team, scorer: line.player });
    }
  }
  const home = goals.filter((goal) => goal.side === "home").length;
  const away = goals.length - home;
  if (home !== input.ftHome || away !== input.ftAway) return null;
  return goals.sort((a, b) => a.minute - b.minute);
}

/**
 * Half-time score derived from the goal timeline, for fixtures whose `ht_*` columns were never
 * written. Stored goal minutes fold stoppage time in (45+2 is stored as 47), so a goal between
 * the 46th and 53rd minute could belong to either half: any such goal makes the half-time score
 * unknowable and this returns null rather than guess.
 */
export const HALF_TIME_AMBIGUOUS_FROM = 46;
export const HALF_TIME_AMBIGUOUS_TO = 53;

export function derivedHalfTime(
  goals: readonly WrappedGoal[] | null,
): { home: number; away: number } | null {
  if (!goals) return null;
  let home = 0;
  let away = 0;
  for (const goal of goals) {
    if (goal.minute >= HALF_TIME_AMBIGUOUS_FROM && goal.minute <= HALF_TIME_AMBIGUOUS_TO) return null;
    if (goal.minute > 45) continue;
    if (goal.side === "home") home += 1;
    else away += 1;
  }
  return { home, away };
}

function beyond90(fixture: any): boolean {
  if (
    fixture.et_home != null ||
    fixture.et_away != null ||
    fixture.pen_home != null ||
    fixture.pen_away != null
  ) {
    return true;
  }
  return typeof fixture.status_detail === "string" && /AET|PEN/i.test(fixture.status_detail);
}

function topScore(value: unknown): { home: number; away: number } | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const first = value[0] as any;
  const home = int(first?.h);
  const away = int(first?.a);
  return home != null && away != null && home >= 0 && away >= 0 ? { home, away } : null;
}

function modelProbs(row: any): WrappedFixture["model"] {
  const view = row ? mapInsightsView(row) : null;
  const probs = view?.probs;
  if (!probs) return null;
  const pHome = finite(probs.home);
  const pDraw = finite(probs.draw);
  const pAway = finite(probs.away);
  if (pHome == null || pDraw == null || pAway == null) return null;
  if (pHome + pDraw + pAway <= 0) return null;
  return { pHome, pDraw, pAway };
}

function pickXg(rows: any[] | undefined): { home: number; away: number } | null {
  if (!rows?.length) return null;
  const usable = (provider: string) => {
    const row = rows.find((candidate) => candidate.provider === provider);
    if (!row || row.xg_ok === false) return null;
    const home = finite(row.xg_home);
    const away = finite(row.xg_away);
    return home != null && away != null ? { home, away } : null;
  };
  return usable("understat") ?? usable("fotmob");
}

// ---------------------------------------------------------------------------------------------
// clubs
// ---------------------------------------------------------------------------------------------

export type UnresolvedClub = {
  key: string;
  club: string;
  reason: "unknown_member" | "no_team" | "ambiguous";
};

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

type TeamRow = { id: string; name: string; short_name: string | null };

function resolveClubTeam(club: string, teams: TeamRow[]): string[] {
  const wanted = new Set([normalizeName(club)]);
  for (const [fpl, espn] of Object.entries(CLUB_NAME_ALIAS)) {
    if (normalizeName(fpl) === normalizeName(club)) wanted.add(normalizeName(espn));
    if (normalizeName(espn) === normalizeName(club)) wanted.add(normalizeName(fpl));
  }
  const ids = new Set<string>();
  for (const team of teams) {
    const names = [team.name, team.short_name].filter(
      (name): name is string => typeof name === "string" && name.length > 0,
    );
    if (names.some((name) => wanted.has(normalizeName(name)))) ids.add(team.id);
  }
  return [...ids];
}

// ---------------------------------------------------------------------------------------------
// loadWrappedInput
// ---------------------------------------------------------------------------------------------

export type LoadWrappedOptions = {
  leagueSlug: string;
  year: number;
  freezeAt: string;
  /** Profile username (or user id) → team name. Never stored in the repo. */
  clubs?: Record<string, string>;
  /** Which league-format competition club names resolve against; defaults to every
   * league-format competition this league joined. */
  competitionSlug?: string;
};

export type WrappedLoadReport = {
  input: WrappedInput;
  unresolvedClubs: UnresolvedClub[];
};

type RoundDraft = Omit<WrappedRound, "playedAt" | "results"> & {
  playedAt: string | null;
  lockAt: string;
  results: WrappedRoundResult[];
};

export async function loadWrappedInput(
  service: CashfordClient,
  opts: LoadWrappedOptions,
): Promise<WrappedInput> {
  return (await loadWrappedInputWithReport(service, opts)).input;
}

export async function loadWrappedInputWithReport(
  service: CashfordClient,
  opts: LoadWrappedOptions,
): Promise<WrappedLoadReport> {
  const freezeMs = ms(opts.freezeAt);
  if (freezeMs == null) throw new Error("wrapped-load: invalid freezeAt");
  if (!Number.isInteger(opts.year)) throw new Error("wrapped-load: invalid year");
  const freezeAt = new Date(freezeMs).toISOString();
  const yearStart = wrappedYearStart(opts.year);
  const yearStartMs = Date.parse(yearStart);
  if (freezeMs < yearStartMs) throw new Error("wrapped-load: freezeAt before year start");

  // --- league -------------------------------------------------------------------------------
  const leagueQuery = await service
    .from("leagues")
    .select("id, slug, name")
    .eq("slug", opts.leagueSlug)
    .maybeSingle();
  fail(leagueQuery.error, "wrapped-league");
  const league = leagueQuery.data as { id: string; slug: string; name: string } | null;
  if (!league) throw new Error(`wrapped-league: unknown league ${opts.leagueSlug}`);

  const [membersQuery, leagueCompetitionsQuery] = await Promise.all([
    service.from("league_members").select("user_id").eq("league_id", league.id),
    service
      .from("league_competitions")
      .select("competition_id")
      .eq("league_id", league.id),
  ]);
  fail(membersQuery.error, "wrapped-members");
  fail(leagueCompetitionsQuery.error, "wrapped-league-competitions");

  // --- cup rounds (contests) ----------------------------------------------------------------
  const cupContests = await readPages<any>(
    () =>
      service
        .from("contests")
        .select("id, fixture_id, stake_inr, status, lock_at, settled_at")
        .eq("league_id", league.id)
        .in("status", [...CUP_FINAL_STATUSES])
        .not("settled_at", "is", null)
        .lte("settled_at", freezeAt)
        .order("id", { ascending: true }),
    "wrapped-cup-contests",
  );

  // --- league rounds (gameweek pots) --------------------------------------------------------
  const gwContests = await readPages<any>(
    () =>
      service
        .from("gameweek_contests")
        .select("id, gameweek_id, competition_id, stake_inr, deadline_at, input_version")
        .eq("league_id", league.id)
        .order("id", { ascending: true }),
    "wrapped-gameweek-contests",
  );
  const gwResults = await readChunked<any>(
    gwContests.map((contest) => contest.id),
    (chunk) =>
      service
        .from("gameweek_results")
        .select("gameweek_contest_id, outcome, tiebreak_used, pot_inr, settled_version, settled_at")
        .in("gameweek_contest_id", chunk)
        .order("gameweek_contest_id", { ascending: true }),
    "wrapped-gameweek-results",
  );
  const gameweeks = await readChunked<any>(
    gwContests.map((contest) => contest.gameweek_id),
    (chunk) =>
      service
        .from("gameweeks")
        .select("id, number, competition_id")
        .in("id", chunk)
        .order("id", { ascending: true }),
    "wrapped-gameweeks",
  );
  const gwResultByContest = new Map(gwResults.map((row) => [row.gameweek_contest_id, row]));
  const gameweekById = new Map(gameweeks.map((row) => [row.id, row]));

  const settledGwContests: { contest: any; result: any; gameweek: any }[] = [];
  for (const contest of gwContests) {
    const result = gwResultByContest.get(contest.id);
    const gameweek = gameweekById.get(contest.gameweek_id);
    if (!result || !gameweek) continue;
    if (result.outcome !== "settled" && result.outcome !== "void") continue;
    const settledMs = ms(result.settled_at);
    if (settledMs == null || settledMs > freezeMs) continue;
    if (
      isGameweekResultDirty({
        inputVersion: Number(contest.input_version ?? 0),
        settledVersion: Number(result.settled_version ?? 0),
      })
    ) {
      continue;
    }
    settledGwContests.push({ contest, result, gameweek });
  }

  const gwMemberships = await readChunked<any>(
    settledGwContests.map((row) => row.gameweek.id),
    (chunk) =>
      service
        .from("gameweek_fixtures")
        .select("id, gameweek_id, fixture_id, state")
        .in("gameweek_id", chunk)
        .order("gameweek_id", { ascending: true })
        .order("fixture_id", { ascending: true })
        .order("id", { ascending: true }),
    "wrapped-gameweek-fixtures",
  );
  const membershipsByGameweek = new Map<string, any[]>();
  for (const row of gwMemberships) {
    const list = membershipsByGameweek.get(row.gameweek_id) ?? [];
    list.push({ fixtureId: row.fixture_id, id: row.id, state: row.state });
    membershipsByGameweek.set(row.gameweek_id, list);
  }

  // --- fixtures -----------------------------------------------------------------------------
  const fixtureIds = [
    ...cupContests.map((contest) => contest.fixture_id),
    ...gwMemberships.map((row) => row.fixture_id),
  ];
  const fixtureRows = await readChunked<any>(
    fixtureIds,
    (chunk) =>
      service
        .from("fixtures")
        .select(WRAPPED_FIXTURE_SELECT)
        .in("id", chunk)
        .order("id", { ascending: true }),
    "wrapped-fixtures",
  );
  const fixtureById = new Map(fixtureRows.map((row) => [row.id, row]));

  // --- build round drafts, then apply the year window on playedAt -----------------------------
  const drafts: RoundDraft[] = [];
  const fixtureStates = new Map<string, { state: "final" | "void"; gwNumber: number | null }>();
  const noteFixture = (fixtureId: string, state: "final" | "void", gwNumber: number | null) => {
    const prior = fixtureStates.get(fixtureId);
    if (!prior || (prior.state === "void" && state === "final")) {
      fixtureStates.set(fixtureId, { state, gwNumber });
    }
  };

  for (const contest of cupContests) {
    const fixture = fixtureById.get(contest.fixture_id);
    const settledMs = ms(contest.settled_at);
    if (!fixture || settledMs == null || settledMs > freezeMs) continue;
    if (!CUP_FINAL_STATUSES.includes(contest.status)) continue;
    const kickoff = iso(fixture.kickoff_at) ?? iso(contest.lock_at);
    drafts.push({
      roundId: contest.id,
      competitionId: fixture.competition_id,
      kind: "match",
      gwNumber: null,
      fixtureIds: [fixture.id],
      stakeInr: Number(contest.stake_inr),
      potInr: null,
      outcome: contest.status === "settled" ? "settled" : "void",
      tiebreakUsed: null,
      playedAt: kickoff,
      settledAt: iso(contest.settled_at),
      lockAt: iso(contest.lock_at) ?? kickoff ?? iso(contest.settled_at)!,
      results: [],
    });
  }

  for (const { contest, result, gameweek } of settledGwContests) {
    const effective = collapseGameweekFixtures(membershipsByGameweek.get(gameweek.id) ?? []);
    let lastKickoff: number | null = null;
    for (const row of effective) {
      if (row.state !== "active") continue;
      const kickoff = ms(fixtureById.get(row.fixtureId)?.kickoff_at);
      if (kickoff != null && (lastKickoff == null || kickoff > lastKickoff)) lastKickoff = kickoff;
    }
    const tiebreak = TIEBREAKS.has(result.tiebreak_used) ? result.tiebreak_used : null;
    drafts.push({
      roundId: contest.id,
      competitionId: contest.competition_id,
      kind: "gameweek",
      gwNumber: int(gameweek.number),
      fixtureIds: effective.map((row) => row.fixtureId),
      stakeInr: Number(contest.stake_inr),
      potInr: int(result.pot_inr),
      outcome: result.outcome === "settled" ? "settled" : "void",
      tiebreakUsed: result.outcome === "settled" ? tiebreak : null,
      playedAt: lastKickoff != null ? new Date(lastKickoff).toISOString() : iso(result.settled_at),
      settledAt: iso(result.settled_at),
      lockAt: iso(contest.deadline_at) ?? iso(result.settled_at)!,
      results: [],
    });
  }

  const included = drafts.filter((draft) => {
    const played = ms(draft.playedAt);
    return played != null && played >= yearStartMs && played <= freezeMs;
  });
  const roundById = new Map(included.map((round) => [round.roundId, round]));
  const cupRoundIds = included.filter((round) => round.kind === "match").map((r) => r.roundId);
  const gwRoundIds = included.filter((round) => round.kind === "gameweek").map((r) => r.roundId);

  // fixture state per included round
  const cupContestById = new Map(cupContests.map((contest) => [contest.id, contest]));
  for (const round of included) {
    if (round.kind === "match") {
      const fixture = fixtureById.get(round.fixtureIds[0]);
      const scored = fixture?.ft_home != null && fixture?.ft_away != null;
      const settled = cupContestById.get(round.roundId)?.status === "settled";
      noteFixture(round.fixtureIds[0], settled && scored ? "final" : "void", null);
    } else {
      const gameweekId = gwContests.find((contest) => contest.id === round.roundId)?.gameweek_id;
      for (const row of collapseGameweekFixtures(membershipsByGameweek.get(gameweekId) ?? [])) {
        const fixture = fixtureById.get(row.fixtureId);
        const scored = fixture?.ft_home != null && fixture?.ft_away != null;
        noteFixture(row.fixtureId, row.state === "active" && scored ? "final" : "void", round.gwNumber);
      }
    }
  }
  const includedFixtureIds = [...fixtureStates.keys()].filter((id) => fixtureById.has(id)).sort();

  // --- cup results + picks ------------------------------------------------------------------
  const cupResults = await readChunked<any>(
    cupRoundIds,
    (chunk) =>
      service
        .from("contest_results")
        .select("contest_id, user_id, result, net_inr")
        .in("contest_id", chunk)
        .order("contest_id", { ascending: true })
        .order("user_id", { ascending: true }),
    "wrapped-contest-results",
  );
  for (const row of cupResults) {
    const round = roundById.get(row.contest_id);
    if (!round || row.result === "not_entered") continue;
    const netInr = Number(row.net_inr ?? 0);
    round.results.push({
      userId: row.user_id,
      netInr,
      points: null,
      exacts: null,
      isWinner: netInr > 0,
    });
  }

  const predictions = await readChunked<any>(
    cupRoundIds,
    (chunk) =>
      service
        .from("predictions")
        .select("contest_id, user_id, outcome, pred_home, pred_away, created_at, updated_at")
        .in("contest_id", chunk)
        .order("contest_id", { ascending: true })
        .order("user_id", { ascending: true }),
    "wrapped-predictions",
  );
  const picks: WrappedPick[] = [];
  for (const row of predictions) {
    const round = roundById.get(row.contest_id);
    const predHome = int(row.pred_home);
    const predAway = int(row.pred_away);
    if (!round || predHome == null || predAway == null) continue;
    picks.push({
      userId: row.user_id,
      fixtureId: round.fixtureIds[0],
      roundId: round.roundId,
      predHome,
      predAway,
      outcome: OUTCOMES.has(row.outcome) ? row.outcome : null,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      lockAt: round.lockAt,
    });
  }

  // --- league results + picks ---------------------------------------------------------------
  const entries = await readChunked<any>(
    gwRoundIds,
    (chunk) =>
      service
        .from("gameweek_entries")
        .select("id, gameweek_contest_id, user_id, status")
        .in("gameweek_contest_id", chunk)
        .eq("status", "locked_in")
        .order("id", { ascending: true }),
    "wrapped-gameweek-entries",
  );
  const lockedEntries = entries.filter((entry) => entry.status === "locked_in");
  const entryResults = await readChunked<any>(
    lockedEntries.map((entry) => entry.id),
    (chunk) =>
      service
        .from("gameweek_entry_results")
        .select("entry_id, gameweek_contest_id, points, exacts, net_inr, is_winner")
        .in("entry_id", chunk)
        .order("entry_id", { ascending: true }),
    "wrapped-gameweek-entry-results",
  );
  const entryById = new Map(lockedEntries.map((entry) => [entry.id, entry]));
  const resultedEntryIds = new Set<string>();
  for (const row of entryResults) {
    const entry = entryById.get(row.entry_id);
    if (!entry || entry.gameweek_contest_id !== row.gameweek_contest_id) continue;
    const round = roundById.get(entry.gameweek_contest_id);
    if (!round || round.outcome !== "settled") continue;
    resultedEntryIds.add(entry.id);
    round.results.push({
      userId: entry.user_id,
      netInr: Number(row.net_inr ?? 0),
      points: int(row.points),
      exacts: int(row.exacts),
      isWinner: row.is_winner === true,
    });
  }

  const gwPicks = await readChunked<any>(
    [...resultedEntryIds],
    (chunk) =>
      service
        .from("gameweek_picks")
        .select("entry_id, fixture_id, pred_home, pred_away, updated_at")
        .in("entry_id", chunk)
        .order("entry_id", { ascending: true })
        .order("fixture_id", { ascending: true }),
    "wrapped-gameweek-picks",
  );
  for (const row of gwPicks) {
    const entry = entryById.get(row.entry_id);
    const round = entry ? roundById.get(entry.gameweek_contest_id) : undefined;
    const predHome = int(row.pred_home);
    const predAway = int(row.pred_away);
    if (
      !entry ||
      !round ||
      !round.fixtureIds.includes(row.fixture_id) ||
      predHome == null ||
      predAway == null
    ) {
      continue;
    }
    picks.push({
      userId: entry.user_id,
      fixtureId: row.fixture_id,
      roundId: round.roundId,
      predHome,
      predAway,
      outcome: null,
      createdAt: null,
      updatedAt: iso(row.updated_at),
      lockAt: round.lockAt,
    });
  }

  // --- transfers ----------------------------------------------------------------------------
  const transferRows = await readPages<any>(
    () =>
      service
        .from("transfers")
        .select("id, contest_id, gameweek_contest_id, from_user_id, to_user_id, amount_inr")
        .eq("league_id", league.id)
        .eq("reversed", false)
        .order("id", { ascending: true }),
    "wrapped-transfers",
  );
  const transfers: WrappedTransfer[] = [];
  for (const row of transferRows) {
    const roundId: string | null = row.gameweek_contest_id ?? row.contest_id ?? null;
    const round = roundId ? roundById.get(roundId) : undefined;
    if (!round) continue;
    const expectedKind = row.gameweek_contest_id ? "gameweek" : "match";
    if (round.kind !== expectedKind) continue;
    transfers.push({
      roundId: round.roundId,
      competitionId: round.competitionId,
      fromUserId: row.from_user_id,
      toUserId: row.to_user_id,
      amountInr: Number(row.amount_inr),
    });
  }

  // --- payments -----------------------------------------------------------------------------
  const paymentRows = await readPages<any>(
    () =>
      service
        .from("payments")
        .select(
          "id, kind, payer_user_id, receiver_user_id, amount_inr, paid_on, logged_at, status, confirmed_at, reverses_payment_id",
        )
        .eq("league_id", league.id)
        .order("id", { ascending: true }),
    "wrapped-payments",
  );
  const confirmedByFreeze = (row: any) => {
    if (row.status !== "confirmed") return false;
    const confirmed = ms(row.confirmed_at);
    return confirmed == null || confirmed <= freezeMs;
  };
  const reversedIds = new Set(
    paymentRows
      .filter((row) => row.kind === "reversal" && confirmedByFreeze(row) && row.reverses_payment_id)
      .map((row) => row.reverses_payment_id as string),
  );
  const windowFrom = `${opts.year}-01-01`;
  const windowTo = istDate(freezeMs);
  const payments: WrappedPayment[] = [];
  for (const row of paymentRows) {
    if (row.kind !== "payment" || !confirmedByFreeze(row) || reversedIds.has(row.id)) continue;
    const paidOn = typeof row.paid_on === "string" ? row.paid_on.slice(0, 10) : null;
    if (!paidOn || paidOn < windowFrom || paidOn > windowTo) continue;
    payments.push({
      payerUserId: row.payer_user_id,
      receiverUserId: row.receiver_user_id,
      amountInr: Number(row.amount_inr),
      paidOn,
      loggedAt: iso(row.logged_at) ?? row.logged_at,
      confirmedAt: iso(row.confirmed_at),
    });
  }

  // --- fixture enrichment -------------------------------------------------------------------
  const [insightRows, xgRows, matchDataRows] = await Promise.all([
    readChunked<any>(
      includedFixtureIds,
      (chunk) =>
        service
          .from("fixture_insights")
          .select(WRAPPED_INSIGHTS_SELECT)
          .in("fixture_id", chunk)
          .order("fixture_id", { ascending: true }),
      "wrapped-fixture-insights",
    ),
    readChunked<any>(
      includedFixtureIds,
      (chunk) =>
        service
          .from("fixture_provider_data")
          .select(WRAPPED_XG_SELECT)
          .in("fixture_id", chunk)
          .order("fixture_id", { ascending: true })
          .order("provider", { ascending: true }),
      "wrapped-fixture-xg",
    ),
    readChunked<any>(
      includedFixtureIds,
      (chunk) =>
        service
          .from("fixture_match_data")
          .select(WRAPPED_MATCH_DATA_SELECT)
          .in("fixture_id", chunk)
          .order("fixture_id", { ascending: true }),
      "wrapped-fixture-match-data",
    ),
  ]);
  const insightByFixture = new Map(insightRows.map((row) => [row.fixture_id, row]));
  const matchDataByFixture = new Map(matchDataRows.map((row) => [row.fixture_id, row]));
  const xgByFixture = new Map<string, any[]>();
  for (const row of xgRows) {
    const list = xgByFixture.get(row.fixture_id) ?? [];
    list.push(row);
    xgByFixture.set(row.fixture_id, list);
  }

  const competitionFormat = new Map<string, string>();
  const competitionIds = new Set<string>([
    ...((leagueCompetitionsQuery.data ?? []) as any[]).map((row) => row.competition_id),
    ...included.map((round) => round.competitionId),
  ]);
  const competitionRows = await readChunked<any>(
    [...competitionIds],
    (chunk) =>
      service
        .from("competitions")
        .select("id, slug, name, format")
        .in("id", chunk)
        .order("id", { ascending: true }),
    "wrapped-competitions",
  );
  for (const row of competitionRows) competitionFormat.set(row.id, row.format);

  const fixtures: WrappedFixture[] = [];
  for (const fixtureId of includedFixtureIds) {
    const fixture = fixtureById.get(fixtureId);
    const meta = fixtureStates.get(fixtureId)!;
    const home = one<any>(fixture.home_team);
    const away = one<any>(fixture.away_team);
    const isCup = competitionFormat.get(fixture.competition_id) !== "league" && meta.gwNumber == null;
    const isKnockout = fixture.is_knockout === true;
    const ftHome = int(fixture.ft_home);
    const ftAway = int(fixture.ft_away);
    const wentBeyond90 = isKnockout && beyond90(fixture);
    const advancer =
      isKnockout && fixture.advancer_team_id
        ? fixture.advancer_team_id === fixture.home_team_id
          ? "home"
          : fixture.advancer_team_id === fixture.away_team_id
            ? "away"
            : null
        : null;
    const insight = insightByFixture.get(fixtureId);
    const xg = pickXg(xgByFixture.get(fixtureId));
    const homeName = home?.name ?? fixture.home_label ?? "Home";
    const awayName = away?.name ?? fixture.away_label ?? "Away";
    const matchData = matchDataByFixture.get(fixtureId);
    const goals = wrappedGoals({
      state: meta.state,
      ftHome,
      ftAway,
      wentBeyond90,
      scorers: matchData?.scorers ?? null,
      hasMatchData: matchData != null,
    });
    const htHomeRaw = int(fixture.ht_home);
    const htAwayRaw = int(fixture.ht_away);
    const hasStoredHt = htHomeRaw != null && htAwayRaw != null;
    const storedHtHome = hasStoredHt ? htHomeRaw : null;
    const storedHtAway = hasStoredHt ? htAwayRaw : null;
    const derivedHt = hasStoredHt ? null : derivedHalfTime(goals);
    fixtures.push({
      fixtureId,
      competitionId: fixture.competition_id,
      gwNumber: meta.gwNumber,
      cupRound: isCup && typeof fixture.round === "string" ? fixture.round : null,
      isKnockout,
      kickoffAt:
        iso(fixture.kickoff_at) ??
        included.find((round) => round.fixtureIds.includes(fixtureId))?.lockAt ??
        freezeAt,
      homeTeamId: fixture.home_team_id ?? null,
      awayTeamId: fixture.away_team_id ?? null,
      homeName,
      homeShort: home?.short_name ?? homeName,
      awayName,
      awayShort: away?.short_name ?? awayName,
      state: meta.state,
      ftHome,
      ftAway,
      htHome: storedHtHome ?? derivedHt?.home ?? null,
      htAway: storedHtAway ?? derivedHt?.away ?? null,
      wentBeyond90,
      advancer,
      model: modelProbs(insight),
      modelTopScore: insight ? topScore(insight.top_scores) : null,
      xgHome: xg?.home ?? null,
      xgAway: xg?.away ?? null,
      goals,
    });
  }
  fixtures.sort(
    (a, b) => a.kickoffAt.localeCompare(b.kickoffAt) || a.fixtureId.localeCompare(b.fixtureId),
  );

  const competitionsPlayed = new Set(included.map((round) => round.competitionId));
  const competitions: WrappedCompetition[] = competitionRows
    .filter((row) => competitionsPlayed.has(row.id))
    .filter((row) => row.format === "cup" || row.format === "league")
    .map((row) => ({
      competitionId: row.id,
      slug: row.slug,
      name: row.name,
      format: row.format,
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  // --- members ------------------------------------------------------------------------------
  const memberIds = new Set<string>(((membersQuery.data ?? []) as any[]).map((row) => row.user_id));
  for (const round of included) for (const result of round.results) memberIds.add(result.userId);
  for (const pick of picks) memberIds.add(pick.userId);
  for (const transfer of transfers) {
    memberIds.add(transfer.fromUserId);
    memberIds.add(transfer.toUserId);
  }
  for (const payment of payments) {
    memberIds.add(payment.payerUserId);
    memberIds.add(payment.receiverUserId);
  }
  const profiles = await readChunked<any>(
    [...memberIds],
    (chunk) =>
      service
        .from("profiles")
        .select("id, username, display_name")
        .in("id", chunk)
        .order("id", { ascending: true }),
    "wrapped-profiles",
  );
  const profileById = new Map(profiles.map((row) => [row.id, row]));

  // --- clubs --------------------------------------------------------------------------------
  const clubByUser = new Map<string, string>();
  const unresolvedClubs: UnresolvedClub[] = [];
  const clubEntries = Object.entries(opts.clubs ?? {}).filter(
    ([, club]) => typeof club === "string" && club.trim(),
  );
  if (clubEntries.length) {
    const leagueFormatIds = competitionRows
      .filter((row) => row.format === "league")
      .filter((row) => !opts.competitionSlug || row.slug === opts.competitionSlug)
      .map((row) => row.id as string);
    const teamRows = await loadCompetitionTeams(service, leagueFormatIds);
    const byUsername = new Map<string, string>();
    for (const profile of profiles) {
      if (typeof profile.username === "string") {
        byUsername.set(normalizeName(profile.username), profile.id);
      }
    }
    for (const [key, club] of clubEntries) {
      const userId = memberIds.has(key) ? key : byUsername.get(normalizeName(key));
      if (!userId) {
        unresolvedClubs.push({ key, club, reason: "unknown_member" });
        continue;
      }
      const matches = resolveClubTeam(club, teamRows);
      if (matches.length === 1) clubByUser.set(userId, matches[0]);
      else unresolvedClubs.push({ key, club, reason: matches.length ? "ambiguous" : "no_team" });
    }
  }

  const members: WrappedMember[] = [...memberIds]
    .map((userId) => ({
      userId,
      name: profileName(profileById.get(userId)) ?? "Player",
      clubTeamId: clubByUser.get(userId) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId));

  // --- brackets (World Cup knockout circle) -------------------------------------------------
  const playedWc = competitionRows.some(
    (row) => row.slug === TOURNAMENT && competitionsPlayed.has(row.id),
  );
  const brackets: WrappedBracket[] = playedWc
    ? await loadBrackets(service, [...memberIds], freezeMs)
    : [];

  // --- rounds -------------------------------------------------------------------------------
  const rounds: WrappedRound[] = included
    .map(({ lockAt: _lockAt, ...round }) => ({
      ...round,
      playedAt: round.playedAt!,
      results: round.results.sort((a, b) => a.userId.localeCompare(b.userId)),
    }))
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt) || a.roundId.localeCompare(b.roundId));

  return {
    input: {
      year: opts.year,
      leagueId: league.id,
      leagueSlug: league.slug,
      leagueName: league.name,
      freezeAt,
      timeZone: WRAPPED_TIME_ZONE,
      competitions,
      members,
      fixtures,
      picks: picks.sort(
        (a, b) =>
          a.roundId.localeCompare(b.roundId) ||
          a.userId.localeCompare(b.userId) ||
          a.fixtureId.localeCompare(b.fixtureId),
      ),
      rounds,
      transfers,
      payments: payments.sort(
        (a, b) => a.paidOn.localeCompare(b.paidOn) || a.loggedAt.localeCompare(b.loggedAt),
      ),
      brackets,
    },
    unresolvedClubs,
  };
}

async function loadCompetitionTeams(
  service: CashfordClient,
  competitionIds: string[],
): Promise<TeamRow[]> {
  if (!competitionIds.length) return [];
  const rows = await readChunked<any>(
    competitionIds,
    (chunk) =>
      service
        .from("fixtures")
        .select(
          "id, home_team:teams!fixtures_home_team_id_fkey(id, name, short_name), away_team:teams!fixtures_away_team_id_fkey(id, name, short_name)",
        )
        .in("competition_id", chunk)
        .order("id", { ascending: true }),
    "wrapped-club-teams",
  );
  const teams = new Map<string, TeamRow>();
  for (const row of rows) {
    for (const team of [one<any>(row.home_team), one<any>(row.away_team)]) {
      if (team?.id && typeof team.name === "string") {
        teams.set(team.id, { id: team.id, name: team.name, short_name: team.short_name ?? null });
      }
    }
  }
  return [...teams.values()];
}

async function loadBrackets(
  service: CashfordClient,
  memberIds: string[],
  freezeMs: number,
): Promise<WrappedBracket[]> {
  const rows = await readChunked<any>(
    memberIds,
    (chunk) =>
      service
        .from("knockout_brackets")
        .select("user_id, champion_team_id, correct_picks, total_decided, locked_at")
        .eq("tournament_id", TOURNAMENT)
        .in("user_id", chunk)
        .not("locked_at", "is", null)
        .order("user_id", { ascending: true }),
    "wrapped-brackets",
  );
  const locked = rows.filter((row) => {
    const lockedAt = ms(row.locked_at);
    return lockedAt != null && lockedAt <= freezeMs;
  });
  const championIds = locked.map((row) => row.champion_team_id).filter(Boolean);
  const teams = await readChunked<any>(
    championIds,
    (chunk) =>
      service.from("teams").select("id, name").in("id", chunk).order("id", { ascending: true }),
    "wrapped-bracket-teams",
  );
  const teamName = new Map(teams.map((row) => [row.id, row.name as string]));
  return locked
    .map((row) => ({
      userId: row.user_id as string,
      championName: row.champion_team_id ? teamName.get(row.champion_team_id) ?? null : null,
      correctPicks: Number(row.correct_picks ?? 0),
      totalDecided: Number(row.total_decided ?? 0),
    }))
    .sort((a, b) => a.userId.localeCompare(b.userId));
}

// ---------------------------------------------------------------------------------------------
// freeze resolution for `throughGw`
// ---------------------------------------------------------------------------------------------

export type GameweekFreeze =
  | { ok: true; freezeAt: string }
  | {
      ok: false;
      code: "unknown_league" | "unknown_competition" | "unknown_gameweek" | "not_settled" | "recalculating";
    };

/** The settled_at of this league's gameweek pot for `gwNumber` — the freeze instant for a
 * "through GW n" Wrapped. */
export async function resolveGameweekFreeze(
  service: CashfordClient,
  opts: { leagueSlug: string; gwNumber: number; competitionSlug?: string },
): Promise<GameweekFreeze> {
  const leagueQuery = await service
    .from("leagues")
    .select("id")
    .eq("slug", opts.leagueSlug)
    .maybeSingle();
  fail(leagueQuery.error, "wrapped-freeze-league");
  const leagueId = (leagueQuery.data as { id: string } | null)?.id;
  if (!leagueId) return { ok: false, code: "unknown_league" };

  const linked = await service
    .from("league_competitions")
    .select("competition_id")
    .eq("league_id", leagueId);
  fail(linked.error, "wrapped-freeze-league-competitions");
  const linkedIds = ((linked.data ?? []) as any[]).map((row) => row.competition_id as string);
  if (!linkedIds.length) return { ok: false, code: "unknown_competition" };
  const competitionsQuery = await service
    .from("competitions")
    .select("id, slug, format")
    .in("id", linkedIds);
  fail(competitionsQuery.error, "wrapped-freeze-competitions");
  const candidates = ((competitionsQuery.data ?? []) as any[]).filter(
    (row) =>
      row.format === "league" && (!opts.competitionSlug || row.slug === opts.competitionSlug),
  );
  if (candidates.length !== 1) return { ok: false, code: "unknown_competition" };
  const competitionId = candidates[0].id as string;

  const gameweekQuery = await service
    .from("gameweeks")
    .select("id")
    .eq("competition_id", competitionId)
    .eq("number", opts.gwNumber)
    .maybeSingle();
  fail(gameweekQuery.error, "wrapped-freeze-gameweek");
  const gameweekId = (gameweekQuery.data as { id: string } | null)?.id;
  if (!gameweekId) return { ok: false, code: "unknown_gameweek" };

  const contestQuery = await service
    .from("gameweek_contests")
    .select("id, input_version")
    .eq("league_id", leagueId)
    .eq("gameweek_id", gameweekId)
    .maybeSingle();
  fail(contestQuery.error, "wrapped-freeze-contest");
  const contest = contestQuery.data as { id: string; input_version: number } | null;
  if (!contest) return { ok: false, code: "unknown_gameweek" };

  const resultQuery = await service
    .from("gameweek_results")
    .select("outcome, settled_version, settled_at")
    .eq("gameweek_contest_id", contest.id)
    .maybeSingle();
  fail(resultQuery.error, "wrapped-freeze-result");
  const result = resultQuery.data as
    | { outcome: string; settled_version: number; settled_at: string | null }
    | null;
  const settledAt = iso(result?.settled_at);
  if (!result || !settledAt || (result.outcome !== "settled" && result.outcome !== "void")) {
    return { ok: false, code: "not_settled" };
  }
  if (
    isGameweekResultDirty({
      inputVersion: Number(contest.input_version ?? 0),
      settledVersion: Number(result.settled_version ?? 0),
    })
  ) {
    return { ok: false, code: "recalculating" };
  }
  return { ok: true, freezeAt: settledAt };
}

// ---------------------------------------------------------------------------------------------
// snapshots
// ---------------------------------------------------------------------------------------------

export const WRAPPED_SNAPSHOT_VERSION = 1 as const;

function mintShareToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Upsert one frozen row per member. Existing share tokens survive a re-generation. */
export async function saveWrappedSnapshots(
  service: CashfordClient,
  input: WrappedInput,
  result: WrappedResult,
  generatedAt: string,
): Promise<number> {
  const existing = await readPages<any>(
    () =>
      service
        .from("wrapped_snapshots")
        .select("user_id, share_token")
        .eq("league_id", input.leagueId)
        .eq("year", input.year)
        .order("user_id", { ascending: true }),
    "wrapped-snapshots-existing",
  );
  const tokenByUser = new Map<string, string>();
  for (const row of existing) {
    if (typeof row.share_token === "string" && row.share_token.length >= 32) {
      tokenByUser.set(row.user_id, row.share_token);
    }
  }

  const rows = input.members.flatMap((member) => {
    const person = result.people[member.userId];
    if (!person) return [];
    const payload: WrappedSnapshotPayload = {
      version: WRAPPED_SNAPSHOT_VERSION,
      year: input.year,
      leagueSlug: input.leagueSlug,
      leagueName: input.leagueName,
      freezeAt: input.freezeAt,
      generatedAt,
      userId: member.userId,
      person,
      room: result.room,
    };
    let teaser: WrappedEntryTeaser | null = null;
    try {
      teaser = entryTeaser(payload);
    } catch {
      teaser = null; // a snapshot without the teaser summary simply shows no card
    }
    if (teaser) {
      payload.entry = {
        cards: teaser.cards,
        members: teaser.members.map((m) => ({ userId: m.userId, name: m.name })),
      };
    }
    return [
      {
        league_id: input.leagueId,
        user_id: member.userId,
        year: input.year,
        payload,
        share_token: tokenByUser.get(member.userId) ?? mintShareToken(),
        freeze_at: input.freezeAt,
        generated_at: generatedAt,
      },
    ];
  });
  if (!rows.length) return 0;

  for (const chunk of chunks(rows, 50)) {
    const write = await service
      .from("wrapped_snapshots")
      .upsert(chunk, { onConflict: "league_id,year,user_id" });
    fail(write.error, "wrapped-snapshots-upsert");
  }
  return rows.length;
}

function validPayload(value: unknown): WrappedSnapshotPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (payload.version !== WRAPPED_SNAPSHOT_VERSION) return null;
  if (typeof payload.userId !== "string" || !payload.userId) return null;
  return payload as unknown as WrappedSnapshotPayload;
}

/** RLS read: the viewer must belong to the league. */
export async function loadWrappedSnapshot(
  supabase: CashfordClient,
  leagueId: string,
  year: number,
  userId: string,
): Promise<WrappedSnapshotPayload | null> {
  const query = await supabase
    .from("wrapped_snapshots")
    .select("payload")
    .eq("league_id", leagueId)
    .eq("year", year)
    .eq("user_id", userId)
    .maybeSingle();
  fail(query.error, "wrapped-snapshot");
  return validPayload((query.data as { payload?: unknown } | null)?.payload);
}

/** Public share read by opaque token (service role; no session). */
export async function loadWrappedSnapshotByToken(
  service: CashfordClient,
  token: string,
): Promise<WrappedSnapshotPayload | null> {
  if (typeof token !== "string" || token.length < 32) return null;
  const query = await service
    .from("wrapped_snapshots")
    .select("payload")
    .eq("share_token", token)
    .maybeSingle();
  fail(query.error, "wrapped-snapshot-token");
  return validPayload((query.data as { payload?: unknown } | null)?.payload);
}

export type WrappedMemberLink = { userId: string; name: string; shareToken: string };

function personName(payload: WrappedSnapshotPayload): string | null {
  const person = (payload as unknown as { person?: Record<string, unknown> }).person;
  for (const key of ["name", "displayName"]) {
    const value = person?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/** RLS read: every member with a snapshot for this league/year, for the member switcher. */
export async function listWrappedMembers(
  supabase: CashfordClient,
  leagueId: string,
  year: number,
): Promise<WrappedMemberLink[]> {
  const rows = await readPages<any>(
    () =>
      supabase
        .from("wrapped_snapshots")
        .select("user_id, share_token, payload")
        .eq("league_id", leagueId)
        .eq("year", year)
        .order("user_id", { ascending: true }),
    "wrapped-snapshot-members",
  );
  const members: WrappedMemberLink[] = [];
  for (const row of rows) {
    const payload = validPayload(row.payload);
    if (!payload || payload.userId !== row.user_id || typeof row.share_token !== "string") {
      continue;
    }
    members.push({
      userId: row.user_id,
      name: personName(payload) ?? "Player",
      shareToken: row.share_token,
    });
  }
  return members.sort((a, b) => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId));
}

/** The teaser's one select: the small `entry` summary plus scalar JSON paths (TEASER_PATHS), never
 * the whole ~100 KB payload. */
export const WRAPPED_TEASER_SELECT = [
  "user_id",
  "entry:payload->entry",
  ...Object.entries(TEASER_PATHS).map(([alias, path]) => `${alias}:payload->${path.join("->")}`),
].join(", ");

/**
 * RLS read for the league-home teaser card: the viewer's own snapshot row, reduced by JSON-path
 * selects to the card's model (card count, member names, year net, best stats). Fails closed:
 * any error, a missing row, a malformed entry or a missing net returns null and the league page
 * renders no card. Works on snapshots generated before the teaser grew (no regeneration needed).
 */
export async function loadWrappedTeaser(
  supabase: CashfordClient,
  leagueId: string,
  year: number,
  userId: string,
): Promise<WrappedEntryTeaser | null> {
  try {
    const query = await supabase
      .from("wrapped_snapshots")
      .select(WRAPPED_TEASER_SELECT)
      .eq("league_id", leagueId)
      .eq("year", year)
      .eq("user_id", userId)
      .maybeSingle();
    if (query.error || !query.data) return null;
    const row = query.data as TeaserRow & { user_id?: unknown; entry?: unknown };
    if (row.user_id !== userId) return null;
    const entry = row.entry as { cards?: unknown; members?: unknown } | null;
    if (!entry || typeof entry !== "object") return null;
    const cards = entry.cards;
    if (typeof cards !== "number" || !Number.isInteger(cards) || cards <= 0) return null;
    if (!Array.isArray(entry.members)) return null;
    const members: { userId: string; name: string }[] = [];
    for (const member of entry.members as { userId?: unknown; name?: unknown }[]) {
      if (!member || typeof member.userId !== "string" || typeof member.name !== "string") return null;
      members.push({ userId: member.userId, name: member.name });
    }
    return teaserFromRow(row, userId, cards, members);
  } catch {
    return null;
  }
}

export type WrappedLeagueSnapshot = { userId: string; shareToken: string; payload: WrappedSnapshotPayload };

/** RLS read: every member's snapshot for a league/year in one query (story + full stats pages). */
export async function loadWrappedLeague(
  supabase: CashfordClient,
  leagueId: string,
  year: number,
): Promise<WrappedLeagueSnapshot[]> {
  const rows = await readPages<any>(
    () =>
      supabase
        .from("wrapped_snapshots")
        .select("user_id, share_token, payload")
        .eq("league_id", leagueId)
        .eq("year", year)
        .order("user_id", { ascending: true }),
    "wrapped-snapshot-league",
  );
  const out: WrappedLeagueSnapshot[] = [];
  for (const row of rows) {
    const payload = validPayload(row.payload);
    if (!payload || payload.userId !== row.user_id || typeof row.share_token !== "string") continue;
    out.push({ userId: row.user_id, shareToken: row.share_token, payload });
  }
  return out;
}
