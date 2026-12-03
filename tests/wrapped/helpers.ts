// Small hand-built WrappedInput pieces for the Wrapped engine tests.
import type {
  WrappedFixture,
  WrappedInput,
  WrappedPick,
  WrappedRound,
  WrappedRoundResult,
} from "../../lib/wrapped-input";
import { buildContext } from "../../lib/wrapped-ledger";

export const WC = "wc";
export const PL = "pl";
export const KICKOFF = "2026-06-15T14:00:00.000Z"; // 19:30 IST, Monday

/** A final cup group fixture (1–0 by default). */
export function fx(fixtureId: string, o: Partial<WrappedFixture> = {}): WrappedFixture {
  return {
    fixtureId,
    competitionId: WC,
    gwNumber: null,
    cupRound: "group",
    isKnockout: false,
    kickoffAt: KICKOFF,
    homeTeamId: `h-${fixtureId}`,
    awayTeamId: `a-${fixtureId}`,
    homeName: `Home ${fixtureId}`,
    homeShort: "HOM",
    awayName: `Away ${fixtureId}`,
    awayShort: "AWY",
    state: "final",
    ftHome: 1,
    ftAway: 0,
    htHome: null,
    htAway: null,
    wentBeyond90: false,
    advancer: null,
    model: null,
    modelTopScore: null,
    xgHome: null,
    xgAway: null,
    goals: null,
    ...o,
  };
}

/** A final league fixture in gameweek `gw`. */
export function lg(fixtureId: string, gw: number, ftHome: number, ftAway: number, o: Partial<WrappedFixture> = {}): WrappedFixture {
  return fx(fixtureId, { competitionId: PL, gwNumber: gw, cupRound: null, ftHome, ftAway, ...o });
}

export function pk(userId: string, fixtureId: string, predHome: number, predAway: number, o: Partial<WrappedPick> = {}): WrappedPick {
  return {
    userId,
    fixtureId,
    roundId: `r-${fixtureId}`,
    predHome,
    predAway,
    outcome: null,
    createdAt: null,
    updatedAt: null,
    lockAt: KICKOFF,
    ...o,
  };
}

export function res(userId: string, netInr: number, o: Partial<WrappedRoundResult> = {}): WrappedRoundResult {
  return { userId, netInr, points: null, exacts: null, isWinner: netInr > 0, ...o };
}

/** A settled cup match round for one fixture. */
export function matchRound(fixtureId: string, playedAt: string, results: WrappedRoundResult[], o: Partial<WrappedRound> = {}): WrappedRound {
  return {
    roundId: `r-${fixtureId}`,
    competitionId: WC,
    kind: "match",
    gwNumber: null,
    fixtureIds: [fixtureId],
    stakeInr: 100,
    potInr: null,
    outcome: "settled",
    tiebreakUsed: null,
    playedAt,
    settledAt: playedAt,
    results,
    ...o,
  };
}

export function gwRound(gw: number, playedAt: string, fixtureIds: string[], results: WrappedRoundResult[], o: Partial<WrappedRound> = {}): WrappedRound {
  return {
    roundId: `gw-${gw}`,
    competitionId: PL,
    kind: "gameweek",
    gwNumber: gw,
    fixtureIds,
    stakeInr: 200,
    potInr: 200 * results.length,
    outcome: "settled",
    tiebreakUsed: "none",
    playedAt,
    settledAt: playedAt,
    results,
    ...o,
  };
}

export function input(o: Partial<WrappedInput> = {}): WrappedInput {
  return {
    year: 2026,
    leagueId: "L",
    leagueSlug: "l",
    leagueName: "L",
    freezeAt: "2026-12-03T00:00:00.000Z",
    timeZone: "Asia/Kolkata",
    competitions: [
      { competitionId: WC, slug: "wc", name: "WC", format: "cup" },
      { competitionId: PL, slug: "pl", name: "PL", format: "league" },
    ],
    members: [
      { userId: "u1", name: "One", clubTeamId: null },
      { userId: "u2", name: "Two", clubTeamId: null },
      { userId: "u3", name: "Three", clubTeamId: null },
    ],
    fixtures: [],
    picks: [],
    rounds: [],
    transfers: [],
    payments: [],
    brackets: [],
    ...o,
  };
}

export const ctxOf = (o: Partial<WrappedInput>) => buildContext(input(o));

/** ISO for 2026-06-(day) at hh:mm UTC. */
export const at = (day: number, hh = 14, mm = 0, month = 6) =>
  `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00.000Z`;

/** n final cup fixtures 6 hours apart from June 1 14:00 UTC, each scored ftHome–ftAway. */
export function fixtures(prefix: string, n: number, ft: [number, number] = [1, 0], o: Partial<WrappedFixture> = {}): WrappedFixture[] {
  const t0 = Date.parse("2026-06-01T14:00:00.000Z");
  return Array.from({ length: n }, (_, i) =>
    fx(`${prefix}${String(i + 1).padStart(2, "0")}`, { kickoffAt: new Date(t0 + i * 6 * 3_600_000).toISOString(), ftHome: ft[0], ftAway: ft[1], ...o }),
  );
}
