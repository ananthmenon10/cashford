// Cashford Wrapped — the pure stat engine. buildWrapped(input) → per-person stories, the room's
// shared stats and an audit for the human who publishes it. No I/O, no clock, deterministic:
// every tie breaks by userId / fixtureId / kickoff. The families live in lib/wrapped-*.ts; this
// file assembles them, the headline and the audit.

import type { WrappedFixture, WrappedInput } from "./wrapped-input";
import type {
  Coverage,
  PersonWrapped,
  RoomWrapped,
  WrappedAudit,
  WrappedHeadline,
  WrappedResult,
  WrappedSnapshotPayload,
} from "./wrapped-view";
import { aggBreakdown, buildContext, isGradedFixture, memberRounds, type WrappedCtx } from "./wrapped-ledger";
import { buildArc, buildRace, monthlyForm, monthlyNet } from "./wrapped-arc";
import { buildDna } from "./wrapped-dna";
import { buildOdds, roomBotTest, shock } from "./wrapped-odds";
import { buildTeams } from "./wrapped-teams";
import { buildDrama } from "./wrapped-drama";
import { buildHabits, buildMoney } from "./wrapped-money";
import {
  agreement,
  awards,
  consensus,
  headToHead,
  labelTallies,
  luckVsSkill,
  moneyTriangle,
  photoFinishes,
  roomSettling,
  soloCalls,
} from "./wrapped-room";
import { competitionRank, noteNull, type NullLog } from "./wrapped-util";

export { buildContext } from "./wrapped-ledger";

export function headline(ctx: WrappedCtx, userId: string, ranks: { net: Record<string, number>; points: Record<string, number> }, person: Pick<PersonWrapped, "totals">, log: NullLog): WrappedHeadline {
  const rows = ctx.byUser.get(userId) ?? [];
  const b = ctx.input.brackets.find((x) => x.userId === userId) ?? null;
  if (!b) noteNull(log, userId, "headline.bracket", "no_data");
  return {
    picks: rows.length,
    fixturesCovered: new Set(rows.map((r) => r.fixtureId)).size,
    roundsEntered: memberRounds(ctx, userId).length,
    goalsPredicted: rows.reduce((t, r) => t + r.predHome + r.predAway, 0),
    points: person.totals.year.points,
    netInr: person.totals.year.netInr,
    memberCount: ctx.memberIds.length,
    rankByNet: ranks.net[userId],
    rankByPoints: ranks.points[userId],
    bracket: b
      ? { championName: b.championName, correctPicks: b.correctPicks, totalDecided: b.totalDecided, rate: b.totalDecided > 0 ? b.correctPicks / b.totalDecided : null }
      : null,
  };
}

export function coverage(fixtures: readonly WrappedFixture[]): Coverage {
  return {
    fixtures: fixtures.length,
    final: fixtures.filter(isGradedFixture).length,
    void: fixtures.filter((f) => f.state === "void").length,
    withModel: fixtures.filter((f) => f.model).length,
    withXg: fixtures.filter((f) => f.xgHome != null && f.xgAway != null).length,
    withGoals: fixtures.filter((f) => f.goals != null).length,
    withHalfTime: fixtures.filter((f) => f.htHome != null && f.htAway != null).length,
  };
}

/** Settled rounds whose member nets do not sum to zero. */
export function unbalancedRounds(ctx: WrappedCtx): string[] {
  return ctx.rounds.filter((r) => r.results.reduce((t, x) => t + x.netInr, 0) !== 0).map((r) => r.roundId);
}

/** Members whose transfer flow (in − out) differs from their summed settled round nets. */
export function transferMismatches(ctx: WrappedCtx): string[] {
  return ctx.memberIds.filter((id) => {
    const net = memberRounds(ctx, id).reduce((t, x) => t + x.netInr, 0);
    const flow = ctx.input.transfers.reduce((t, x) => t + (x.toUserId === id ? x.amountInr : 0) - (x.fromUserId === id ? x.amountInr : 0), 0);
    return net !== flow;
  });
}

export function buildAudit(ctx: WrappedCtx, nulls: NullLog): WrappedAudit {
  const members = ctx.memberIds.map((userId) => {
    const rows = ctx.byUser.get(userId) ?? [];
    const rounds = memberRounds(ctx, userId);
    const byCompetition: WrappedAudit["members"][number]["byCompetition"] = {};
    for (const c of ctx.input.competitions) {
      const cr = rows.filter((r) => r.competitionId === c.competitionId);
      byCompetition[c.competitionId] = {
        picks: cr.length,
        graded: cr.filter((r) => r.graded).length,
        roundsEntered: rounds.filter((x) => x.round.competitionId === c.competitionId).length,
      };
    }
    return { userId, picks: rows.length, graded: rows.filter((r) => r.graded).length, roundsEntered: rounds.length, byCompetition };
  });
  const coverageByCompetition: Record<string, Coverage> = {};
  for (const c of ctx.input.competitions) {
    coverageByCompetition[c.competitionId] = coverage(ctx.input.fixtures.filter((f) => f.competitionId === c.competitionId));
  }
  return {
    members,
    coverage: coverage(ctx.input.fixtures),
    coverageByCompetition,
    orphanPicks: ctx.orphanPicks,
    unbalancedRoundIds: unbalancedRounds(ctx),
    transferMismatchUserIds: transferMismatches(ctx),
    nulls,
  };
}

export function buildWrapped(input: WrappedInput): WrappedResult {
  const ctx = buildContext(input);
  const log: NullLog = [];
  const race = buildRace(ctx);
  const labels = labelTallies(ctx);

  const totals = Object.fromEntries(ctx.memberIds.map((id) => [id, aggBreakdown(ctx, id)]));
  const ranks = {
    net: competitionRank(Object.fromEntries(ctx.memberIds.map((id) => [id, totals[id].year.netInr]))),
    points: competitionRank(Object.fromEntries(ctx.memberIds.map((id) => [id, totals[id].year.points]))),
  };

  const people: Record<string, PersonWrapped> = {};
  for (const userId of ctx.memberIds) {
    const member = input.members.find((m) => m.userId === userId)!;
    people[userId] = {
      userId,
      name: member.name,
      clubTeamId: member.clubTeamId,
      headline: headline(ctx, userId, ranks, { totals: totals[userId] }, log),
      totals: totals[userId],
      arc: buildArc(ctx, race, userId, log),
      dna: buildDna(ctx, userId, log),
      odds: buildOdds(ctx, userId, log),
      teams: buildTeams(ctx, userId, log),
      drama: buildDrama(ctx, userId, log),
      money: buildMoney(ctx, userId, log),
      habits: buildHabits(ctx, userId, log),
      labels: labels[userId],
    };
  }

  const room: RoomWrapped = {
    year: input.year,
    leagueSlug: input.leagueSlug,
    leagueName: input.leagueName,
    freezeAt: input.freezeAt,
    timeZone: input.timeZone,
    members: ctx.memberIds.map((id) => ({ userId: id, name: people[id].name })),
    competitions: input.competitions.map((c) => ({
      competitionId: c.competitionId,
      slug: c.slug,
      name: c.name,
      format: c.format,
      fixtures: input.fixtures.filter((f) => f.competitionId === c.competitionId).length,
      rounds: ctx.rounds.filter((r) => r.competitionId === c.competitionId).length,
    })),
    months: ctx.months,
    monthlyForm: Object.fromEntries(ctx.memberIds.map((id) => [id, monthlyForm(ctx, id)])),
    monthlyNet: Object.fromEntries(ctx.memberIds.map((id) => [id, monthlyNet(ctx, id)])),
    race,
    botTest: roomBotTest(ctx, log),
    shock: shock(ctx, log),
    agreement: agreement(ctx, log),
    soloCalls: soloCalls(ctx),
    consensus: consensus(ctx),
    moneyTriangle: moneyTriangle(ctx),
    headToHead: headToHead(ctx),
    photoFinishes: photoFinishes(ctx),
    luckVsSkill: luckVsSkill(ctx, people),
    settling: roomSettling(ctx, log),
    awards: awards(ctx, people, log),
  };

  return { people, room, audit: buildAudit(ctx, log) };
}

/** The per-viewer snapshot stored for publishing (generatedAt is supplied by the caller). */
export function snapshotPayload(input: WrappedInput, result: WrappedResult, userId: string, generatedAt: string): WrappedSnapshotPayload | null {
  const person = result.people[userId];
  if (!person) return null;
  return {
    version: 1,
    year: input.year,
    leagueSlug: input.leagueSlug,
    leagueName: input.leagueName,
    freezeAt: input.freezeAt,
    generatedAt,
    userId,
    person,
    room: result.room,
  };
}
