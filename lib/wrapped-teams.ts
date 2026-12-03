// Cashford Wrapped — teams: best and worst read, blind faith, never believed, money nation
// (cup rounds only — rupees are never apportioned to league fixtures), club bias.

import type { WrappedFixture } from "./wrapped-input";
import type { TeamKey, TeamRead, WrappedTeams } from "./wrapped-view";
import { WRAPPED_MIN } from "./wrapped-rules";
import { actualOutcome, graded, memberRounds, type LedgerRow, type WrappedCtx } from "./wrapped-ledger";
import { cmpStr, gate, noteNull, rate, type NullLog } from "./wrapped-util";

type Side = "home" | "away";

export function teamKey(f: WrappedFixture, side: Side): TeamKey {
  const teamId = side === "home" ? f.homeTeamId : f.awayTeamId;
  const name = side === "home" ? f.homeName : f.awayName;
  const short = side === "home" ? f.homeShort : f.awayShort;
  return { teamKey: teamId ?? `name:${name}`, teamId, name, short };
}

const SIDES: Side[] = ["home", "away"];

export function teamReads(rows: readonly LedgerRow[]): TeamRead[] {
  const m = new Map<string, TeamRead>();
  for (const r of graded(rows)) {
    for (const side of SIDES) {
      const k = teamKey(r.fixture, side);
      const cur = m.get(k.teamKey) ?? { ...k, picks: 0, points: 0, pointsPerPick: 0 };
      cur.picks++;
      cur.points += r.points!;
      cur.pointsPerPick = cur.points / cur.picks;
      m.set(k.teamKey, cur);
    }
  }
  return [...m.values()];
}

/** Best (dir 1) or worst (dir -1) read team among teams with at least `min` picks. More picks, then key, break ties. */
export function readTeam(rows: readonly LedgerRow[], dir: 1 | -1, min: number = WRAPPED_MIN.team): TeamRead | null {
  const eligible = teamReads(rows).filter((t) => t.picks >= min);
  eligible.sort((a, b) => dir * (b.pointsPerPick - a.pointsPerPick) || b.picks - a.picks || cmpStr(a.teamKey, b.teamKey));
  return eligible[0] ?? null;
}

export function blindFaith(rows: readonly LedgerRow[]) {
  const m = new Map<string, TeamKey & { pickedToWin: number; won: number; wonRate: number }>();
  for (const r of graded(rows)) {
    if (r.pickOutcome === "draw") continue;
    const k = teamKey(r.fixture, r.pickOutcome);
    const cur = m.get(k.teamKey) ?? { ...k, pickedToWin: 0, won: 0, wonRate: 0 };
    cur.pickedToWin++;
    if (actualOutcome(r.fixture) === r.pickOutcome) cur.won++;
    cur.wonRate = cur.won / cur.pickedToWin;
    m.set(k.teamKey, cur);
  }
  return [...m.values()].sort((a, b) => b.pickedToWin - a.pickedToWin || b.won - a.won || cmpStr(a.teamKey, b.teamKey))[0] ?? null;
}

/** The team this member picked against most often in fixtures that team won. */
export function neverBelieved(rows: readonly LedgerRow[]) {
  const m = new Map<string, TeamKey & { doubtedWins: number }>();
  for (const r of graded(rows)) {
    const won = actualOutcome(r.fixture);
    if (won !== "home" && won !== "away") continue;
    if (r.pickOutcome === won) continue;
    const k = teamKey(r.fixture, won);
    const cur = m.get(k.teamKey) ?? { ...k, doubtedWins: 0 };
    cur.doubtedWins++;
    m.set(k.teamKey, cur);
  }
  return [...m.values()].sort((a, b) => b.doubtedWins - a.doubtedWins || cmpStr(a.teamKey, b.teamKey))[0] ?? null;
}

/** Cup rounds only: summed round net per team that played in the round's fixture(s). */
export function moneyNations(ctx: WrappedCtx, userId: string): (TeamKey & { rounds: number; netInr: number })[] {
  const m = new Map<string, TeamKey & { rounds: number; netInr: number }>();
  for (const x of memberRounds(ctx, userId)) {
    if (x.round.format !== "cup") continue;
    for (const fid of x.round.fixtureIds) {
      const f = ctx.fixtures.get(fid);
      if (!f) continue;
      for (const side of SIDES) {
        const k = teamKey(f, side);
        const cur = m.get(k.teamKey) ?? { ...k, rounds: 0, netInr: 0 };
        cur.rounds++;
        cur.netInr += x.netInr;
        m.set(k.teamKey, cur);
      }
    }
  }
  return [...m.values()].sort((a, b) => b.netInr - a.netInr || b.rounds - a.rounds || cmpStr(a.teamKey, b.teamKey));
}

const leaguePts = (gf: number, ga: number) => (gf > ga ? 3 : gf === ga ? 1 : 0);

export function clubBias(rows: readonly LedgerRow[], clubTeamId: string) {
  const g = graded(rows);
  const club = g.filter((r) => r.fixture.homeTeamId === clubTeamId || r.fixture.awayTeamId === clubTeamId);
  if (!club.length) return null;
  const rest = g.filter((r) => !club.includes(r));
  let predPts = 0, realPts = 0, predGd = 0, realGd = 0, pts = 0;
  for (const r of club) {
    const home = r.fixture.homeTeamId === clubTeamId;
    const [pf, pa] = home ? [r.predHome, r.predAway] : [r.predAway, r.predHome];
    const [rf, ra] = home ? [r.ftHome!, r.ftAway!] : [r.ftAway!, r.ftHome!];
    predPts += leaguePts(pf, pa);
    realPts += leaguePts(rf, ra);
    predGd += pf - pa;
    realGd += rf - ra;
    pts += r.points!;
  }
  const first = club[0].fixture;
  return {
    team: teamKey(first, first.homeTeamId === clubTeamId ? "home" : "away"),
    fixtures: club.length,
    predictedPointsPerMatch: predPts / club.length,
    actualPointsPerMatch: realPts / club.length,
    predictedGoalDiff: predGd,
    actualGoalDiff: realGd,
    pointsPerPickClub: pts / club.length,
    pointsPerPickElsewhere: rate(rest.reduce((t, r) => t + r.points!, 0), rest.length, WRAPPED_MIN.rate),
  };
}

export function buildTeams(ctx: WrappedCtx, userId: string, log: NullLog): WrappedTeams {
  const rows = ctx.byUser.get(userId) ?? [];
  const best = readTeam(rows, 1);
  const worst = readTeam(rows, -1);
  const maxTeamPicks = Math.max(0, ...teamReads(rows).map((t) => t.picks));
  if (!best) noteNull(log, userId, "teams.bestRead", maxTeamPicks ? "thin_sample" : "no_data", maxTeamPicks, WRAPPED_MIN.team);
  const faith = blindFaith(rows);
  const doubt = neverBelieved(rows);
  const nation = moneyNations(ctx, userId).filter((t) => t.rounds >= WRAPPED_MIN.moneyNation)[0] ?? null;
  if (!nation) noteNull(log, userId, "teams.moneyNation", "no_data");
  const member = ctx.input.members.find((m) => m.userId === userId);
  let club: WrappedTeams["clubBias"] = null;
  if (!member?.clubTeamId) noteNull(log, userId, "teams.clubBias", "no_data");
  else {
    const cb = clubBias(rows, member.clubTeamId);
    club = gate(log, userId, "teams.clubBias", cb?.fixtures ?? 0, WRAPPED_MIN.club, () => cb!);
  }
  return {
    bestRead: best,
    worstRead: worst && best && worst.teamKey === best.teamKey ? null : worst,
    blindFaith: gate(log, userId, "teams.blindFaith", faith?.pickedToWin ?? 0, WRAPPED_MIN.team, () => faith!),
    neverBelieved: gate(log, userId, "teams.neverBelieved", doubt?.doubtedWins ?? 0, WRAPPED_MIN.team, () => doubt!),
    moneyNation: nation,
    clubBias: club,
  };
}
