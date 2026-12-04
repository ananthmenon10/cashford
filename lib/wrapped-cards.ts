// Cashford Wrapped — the view models behind the story cards and the full stats page.
//
// Pure functions over a WrappedSnapshotPayload (no I/O, no clock, no copy). Each `xxxCard(payload)`
// decides what one story card shows; `visibleCards(payload)` drops a card whose essential stats are
// all null (thin sample), so the UI never renders an empty card. The share-image routes import the
// same functions, so a card and its PNG always agree. Wording lives in lib/wrapped-copy.ts.

import type {
  CompetitionSelf,
  DeadlineBucket,
  FixtureRef,
  GoalMoment,
  MonthNetPoint,
  PersonWrapped,
  PickRef,
  RoomWrapped,
  SoloCalls,
  WrappedAgg,
  WrappedAggBreakdown,
  WrappedSnapshotPayload,
} from "./wrapped-view";
import type { WrappedOutcome } from "./wrapped-input";
import { WRAPPED_MIN } from "./wrapped-rules";

export const WRAPPED_CARD_KEYS = ["opener","bottom-line","race","sharp","signature","bot","called-it","teams","heartbreak","rivals","habits","awards"] as const;
export type WrappedCardKey = (typeof WRAPPED_CARD_KEYS)[number];

/** The Wrapped year the league home banner and the story routes read. */
export const WRAPPED_STORY_YEAR = 2026;

export function isWrappedCardKey(value: unknown): value is WrappedCardKey {
  return typeof value === "string" && (WRAPPED_CARD_KEYS as readonly string[]).includes(value);
}

// ── shared helpers ──────────────────────────────────────────────────────────────────────────

export type CompetitionKind = "cup" | "league";

export type MemberRef = {
  userId: string;
  name: string;
  isSelf: boolean;
  /** Stable 0..n-1 position in room.members — drives the per-member series colour. */
  colorIndex: number;
};

export function memberRefs(room: RoomWrapped, selfId: string): MemberRef[] {
  return room.members.map((m, i) => ({ userId: m.userId, name: m.name, isSelf: m.userId === selfId, colorIndex: i }));
}

export function memberRef(room: RoomWrapped, selfId: string, userId: string): MemberRef | null {
  return memberRefs(room, selfId).find((m) => m.userId === userId) ?? null;
}

export function competitionKind(room: RoomWrapped, competitionId: string): CompetitionKind | null {
  const c = room.competitions.find((x) => x.competitionId === competitionId);
  if (!c) return null;
  return c.format === "cup" ? "cup" : "league";
}

export function competitionIdFor(room: RoomWrapped, kind: CompetitionKind): string | null {
  const c = room.competitions.find((x) => (kind === "cup" ? x.format === "cup" : x.format !== "cup"));
  return c?.competitionId ?? null;
}

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function rate(points: number, graded: number): number | null {
  return graded >= WRAPPED_MIN.rate ? points / graded : null;
}

/** Slim the room for the client: race steps keep balances and times, not full fixture refs. */
export function slimRoom(room: RoomWrapped): RoomWrapped {
  return {
    ...room,
    race: {
      ...room.race,
      steps: room.race.steps.map((s) => ({ ...s, round: { ...s.round, fixture: null } })),
    },
  };
}

export function slimPayload(payload: WrappedSnapshotPayload): WrappedSnapshotPayload {
  return { ...payload, room: slimRoom(payload.room) };
}

// ── 1. opener ───────────────────────────────────────────────────────────────────────────────

export type OpenerCard = {
  name: string;
  leagueName: string;
  year: number;
  picks: number;
  fixturesCovered: number;
  roundsEntered: number;
  goalsPredicted: number;
  exacts: number;
  competitions: number;
  bracket: { championName: string | null; correctPicks: number; totalDecided: number } | null;
};

export function openerCard(p: WrappedSnapshotPayload): OpenerCard | null {
  const h = p.person.headline;
  if (h.picks === 0 && h.roundsEntered === 0) return null;
  const b = h.bracket;
  return {
    name: p.person.name,
    leagueName: p.leagueName,
    year: p.year,
    picks: h.picks,
    fixturesCovered: h.fixturesCovered,
    roundsEntered: h.roundsEntered,
    goalsPredicted: h.goalsPredicted,
    exacts: p.person.totals.year.exacts,
    competitions: p.room.competitions.filter((c) => (p.person.totals.byCompetition[c.competitionId]?.picks ?? 0) > 0).length,
    bracket:
      b && (b.totalDecided > 0 || b.championName)
        ? { championName: b.championName, correctPicks: b.correctPicks, totalDecided: b.totalDecided }
        : null,
  };
}

// ── 2. bottom line ──────────────────────────────────────────────────────────────────────────

export type BottomLineCard = {
  netInr: number;
  rankByNet: number;
  memberCount: number;
  split: { kind: CompetitionKind; competitionId: string; netInr: number; rounds: number }[];
  bestMonth: MonthNetPoint | null;
  worstMonth: MonthNetPoint | null;
  months: MonthNetPoint[];
};

export function bottomLineCard(p: WrappedSnapshotPayload): BottomLineCard | null {
  const { person, room } = p;
  if (person.money.roundsEntered === 0) return null;
  const split = room.competitions.flatMap((c) => {
    const agg = person.totals.byCompetition[c.competitionId];
    if (!agg || agg.rounds === 0) return [];
    return [{ kind: competitionKind(room, c.competitionId)!, competitionId: c.competitionId, netInr: agg.netInr, rounds: agg.rounds }];
  });
  const best = person.arc.bestMonth;
  const worst = person.arc.worstMonth;
  return {
    netInr: person.totals.year.netInr,
    rankByNet: person.headline.rankByNet,
    memberCount: person.headline.memberCount,
    split,
    bestMonth: best,
    worstMonth: worst && (!best || worst.month !== best.month) ? worst : null,
    months: person.arc.monthlyNet,
  };
}

// ── 3. race ─────────────────────────────────────────────────────────────────────────────────

export type RaceSeries = MemberRef & { points: { t: number; net: number }[]; final: number };
export type RaceMarker = { t: number; net: number; leaderId: string };

export type RaceCard = {
  series: RaceSeries[];
  markers: RaceMarker[];
  leadChanges: number;
  lastLeadChangeAt: string | null;
  daysOnTop: number;
  daysOnTopByMember: (MemberRef & { days: number })[];
  leaderNow: MemberRef | null;
};

export function raceSeries(room: RoomWrapped, selfId: string): { series: RaceSeries[]; markers: RaceMarker[] } {
  const steps = room.race.steps.filter((s) => finite(Date.parse(s.round.playedAt)));
  const members = memberRefs(room, selfId);
  const series = members.map((m) => {
    const points: { t: number; net: number }[] = [];
    if (steps.length) points.push({ t: Date.parse(steps[0].round.playedAt), net: 0 });
    for (const s of steps)
      points.push({ t: Date.parse(s.round.playedAt), net: s.balances[m.userId] ?? points[points.length - 1]?.net ?? 0 });
    return { ...m, points, final: points[points.length - 1]?.net ?? 0 };
  });
  const markers = steps
    .filter((s) => s.leadChange && s.leaderId)
    .map((s) => ({ t: Date.parse(s.round.playedAt), net: s.balances[s.leaderId!] ?? 0, leaderId: s.leaderId! }));
  return { series, markers };
}

export function raceCard(p: WrappedSnapshotPayload): RaceCard | null {
  const { room, person } = p;
  if (room.race.steps.length < 2) return null;
  const { series, markers } = raceSeries(room, person.userId);
  const last = room.race.steps[room.race.steps.length - 1];
  const members = memberRefs(room, person.userId);
  return {
    series,
    markers,
    leadChanges: room.race.leadChanges,
    lastLeadChangeAt: room.race.lastLeadChangeAt,
    daysOnTop: person.arc.daysOnTop,
    daysOnTopByMember: members.map((m) => ({ ...m, days: room.race.daysOnTop[m.userId] ?? 0 })),
    leaderNow: last.leaderId ? memberRef(room, person.userId, last.leaderId) : null,
  };
}

// ── 4. sharp ────────────────────────────────────────────────────────────────────────────────

export type FormSeries = MemberRef & { points: { month: string; value: number | null }[] };

export type SharpCard = {
  graded: number;
  pointsPerPick: number;
  resultRate: number | null;
  exactRate: number | null;
  /** Year points per pick for each member (the one skill measure every payload carries for all three). */
  compare: (MemberRef & { pointsPerPick: number | null; graded: number })[];
  form: FormSeries[];
  months: string[];
  cup: CompetitionSelf | null;
  league: CompetitionSelf | null;
};

export function roomFormSeries(room: RoomWrapped, selfId: string): FormSeries[] {
  return memberRefs(room, selfId).map((m) => {
    const byMonth = new Map((room.monthlyForm[m.userId] ?? []).map((x) => [x.month, x]));
    return {
      ...m,
      points: room.months.map((month) => {
        const v = byMonth.get(month)?.pointsPerPick;
        return { month, value: finite(v) ? v : null };
      }),
    };
  });
}

export function sharpCard(p: WrappedSnapshotPayload): SharpCard | null {
  const { person, room } = p;
  const y = person.totals.year;
  if (!finite(y.pointsPerPick)) return null;
  const compare = memberRefs(room, person.userId).map((m) => {
    const rows = room.monthlyForm[m.userId] ?? [];
    const graded = rows.reduce((t, r) => t + r.graded, 0);
    const points = rows.reduce((t, r) => t + r.points, 0);
    return { ...m, graded, pointsPerPick: m.isSelf ? y.pointsPerPick : rate(points, graded) };
  });
  const cupId = competitionIdFor(room, "cup");
  const leagueId = competitionIdFor(room, "league");
  const self = (id: string | null) => {
    const c = id ? person.arc.competitionSelf[id] : null;
    return c && finite(c.pointsPerPick) ? c : null;
  };
  return {
    graded: y.graded,
    pointsPerPick: y.pointsPerPick,
    resultRate: finite(y.resultRate) ? y.resultRate : null,
    exactRate: finite(y.exactRate) ? y.exactRate : null,
    compare,
    form: roomFormSeries(room, person.userId),
    months: room.months,
    cup: self(cupId),
    league: self(leagueId),
  };
}

// ── 5. signature ────────────────────────────────────────────────────────────────────────────

export type GridCell = { home: number; away: number; called: number; hits: number; occurred: number };

export type ScorelineGrid = { size: number; cells: GridCell[]; max: number; outside: number; total: number };

/** Square home × away grid 0..size-1; calls beyond it are counted in `outside`. */
export function scorelineGrid(person: PersonWrapped, size = 4): ScorelineGrid {
  const cells: GridCell[] = [];
  for (let h = 0; h < size; h++) {
    for (let a = 0; a < size; a++) cells.push({ home: h, away: a, called: 0, hits: 0, occurred: 0 });
  }
  let outside = 0;
  let total = 0;
  for (const f of person.dna.fingerprint) {
    total += f.called;
    if (f.home >= size || f.away >= size) {
      outside += f.called;
      continue;
    }
    const cell = cells[f.home * size + f.away];
    cell.called += f.called;
    cell.hits += f.hits;
    cell.occurred += f.occurred;
  }
  return { size, cells, max: Math.max(0, ...cells.map((c) => c.called)), outside, total };
}

export type SignatureCard = {
  mostCalled: { home: number; away: number; called: number; hits: number };
  picks: number;
  grid: ScorelineGrid;
  drawCourage: { drawPickRate: number; actualDrawRate: number } | null;
  goalOptimism: { predictedPerPick: number; scoredPerPick: number; diffPerPick: number } | null;
  oneGoalAway: number;
};

export function signatureCard(p: WrappedSnapshotPayload): SignatureCard | null {
  const { dna } = p.person;
  if (!dna.mostCalled) return null;
  return {
    mostCalled: dna.mostCalled,
    picks: p.person.headline.picks,
    grid: scorelineGrid(p.person, 4),
    drawCourage: dna.drawCourage ? { drawPickRate: dna.drawCourage.drawPickRate, actualDrawRate: dna.drawCourage.actualDrawRate } : null,
    goalOptimism: dna.goalOptimism
      ? {
          predictedPerPick: dna.goalOptimism.predictedPerPick,
          scoredPerPick: dna.goalOptimism.scoredPerPick,
          diffPerPick: dna.goalOptimism.diffPerPick,
        }
      : null,
    oneGoalAway: dna.oneGoalAway,
  };
}

// ── 6. bot ──────────────────────────────────────────────────────────────────────────────────

export type BotCard = {
  fixtures: number;
  personPoints: number;
  botPoints: number;
  margin: number;
  favouriteFollower: { rate: number; withHitRate: number | null; againstHitRate: number | null; againstPicks: number } | null;
  boldness: { meanProbability: number } | null;
  roomBest: MemberRef | null;
};

export function botCard(p: WrappedSnapshotPayload): BotCard | null {
  const { odds } = p.person;
  if (!odds.botTest || odds.botTest.fixtures === 0) return null;
  const ff = odds.favouriteFollower;
  const best = p.room.awards.botBeater;
  return {
    fixtures: odds.botTest.fixtures,
    personPoints: odds.botTest.personPoints,
    botPoints: odds.botTest.botPoints,
    margin: odds.botTest.margin,
    favouriteFollower: ff
      ? {
          rate: ff.rate,
          withHitRate: ff.withFavourite.hitRate,
          againstHitRate: ff.againstFavourite.hitRate,
          againstPicks: ff.againstFavourite.picks,
        }
      : null,
    boldness: odds.boldness ? { meanProbability: odds.boldness.meanProbability } : null,
    roomBest: best ? memberRef(p.room, p.person.userId, best.userId) : null,
  };
}

// ── 7. called it ────────────────────────────────────────────────────────────────────────────

export type CalledItCard = {
  bestUpset: {
    fixture: FixtureRef;
    predHome: number;
    predAway: number;
    outcome: WrappedOutcome;
    probability: number;
    exact: boolean;
  } | null;
  upsetsCalled: number;
  shock: { fixture: FixtureRef; outcome: WrappedOutcome; probability: number; pickers: number; memberCount: number } | null;
};

export function calledItCard(p: WrappedSnapshotPayload): CalledItCard | null {
  const { odds } = p.person;
  const shock = p.room.shock;
  if (!odds.bestUpset && !shock) return null;
  const u = odds.bestUpset;
  return {
    bestUpset: u
      ? {
          fixture: u.pick.fixture,
          predHome: u.pick.predHome,
          predAway: u.pick.predAway,
          outcome: u.outcome,
          probability: u.probability,
          exact: u.pick.points === 3,
        }
      : null,
    upsetsCalled: odds.upsetsCalled,
    shock: shock ? { ...shock, memberCount: p.room.members.length } : null,
  };
}

// ── 8. teams ────────────────────────────────────────────────────────────────────────────────

export type TeamsCard = PersonWrapped["teams"] & { clubIsOwn: boolean };

export function teamsCard(p: WrappedSnapshotPayload): TeamsCard | null {
  const t = p.person.teams;
  if (!t.bestRead && !t.worstRead && !t.blindFaith && !t.neverBelieved && !t.moneyNation && !t.clubBias) return null;
  return { ...t, clubIsOwn: !!t.clubBias && t.clubBias.team.teamId === p.person.clubTeamId };
}

// ── 9. heartbreak ───────────────────────────────────────────────────────────────────────────

export type HeartbreakCard = {
  rightAtHalfTime: { count: number; eligible: number; example: PickRef | null } | null;
  latest: GoalMoment | null;
  saved: (GoalMoment & { kind: "exact" | "result" }) | null;
};

/** The example that hurt most: fewest points, then the latest kickoff. */
export function worstExample(examples: readonly PickRef[]): PickRef | null {
  if (!examples.length) return null;
  return [...examples].sort((a, b) => (a.points ?? 0) - (b.points ?? 0) || b.fixture.kickoffAt.localeCompare(a.fixture.kickoffAt))[0];
}

export function heartbreakCard(p: WrappedSnapshotPayload): HeartbreakCard | null {
  const d = p.person.drama;
  const ht = d.rightAtHalfTime && d.rightAtHalfTime.count > 0 ? d.rightAtHalfTime : null;
  if (!ht && !d.latestHeartbreak && !d.savedByTheBell) return null;
  return {
    rightAtHalfTime: ht ? { count: ht.count, eligible: ht.eligible, example: worstExample(ht.examples) } : null,
    latest: d.latestHeartbreak,
    saved: d.savedByTheBell,
  };
}

// ── 10. rivals ──────────────────────────────────────────────────────────────────────────────

export type RivalLine = MemberRef & {
  /** Net rupees self received from this member across the year (negative: self paid them). */
  netWithSelf: number | null;
  sharedFixtures: number;
  sameResultRate: number | null;
  sameExactRate: number | null;
  monthsWonSelf: number;
  monthsWonThem: number;
  monthsShared: number;
};

export type MoneyFlow = { from: MemberRef; to: MemberRef; amountInr: number };

export type RivalsCard = {
  rivals: RivalLine[];
  flows: MoneyFlow[];
  solo: SoloCalls | null;
};

/** Who funded whom: each pair's year net as one directed flow (payer → receiver). */
export function moneyFlows(room: RoomWrapped, selfId: string): MoneyFlow[] {
  return room.moneyTriangle.flatMap((e) => {
    const a = memberRef(room, selfId, e.a);
    const b = memberRef(room, selfId, e.b);
    if (!a || !b || !finite(e.aNetInr) || e.aNetInr === 0) return [];
    return [e.aNetInr > 0 ? { from: b, to: a, amountInr: e.aNetInr } : { from: a, to: b, amountInr: -e.aNetInr }];
  });
}

export function rivalLines(room: RoomWrapped, selfId: string): RivalLine[] {
  return memberRefs(room, selfId)
    .filter((m) => !m.isSelf)
    .map((m) => {
      const edge = room.moneyTriangle.find((e) => (e.a === selfId && e.b === m.userId) || (e.b === selfId && e.a === m.userId));
      const netWithSelf = edge ? (edge.a === selfId ? edge.aNetInr : -edge.aNetInr) : null;
      const ag = room.agreement.find((x) => (x.a === selfId && x.b === m.userId) || (x.b === selfId && x.a === m.userId));
      const h2h = room.headToHead.find((x) => (x.a === selfId && x.b === m.userId) || (x.b === selfId && x.a === m.userId));
      return {
        ...m,
        netWithSelf,
        sharedFixtures: ag?.sharedFixtures ?? 0,
        sameResultRate: ag && finite(ag.sameResultRate) ? ag.sameResultRate : null,
        sameExactRate: ag && finite(ag.sameExactRate) ? ag.sameExactRate : null,
        monthsWonSelf: h2h?.monthsWon[selfId] ?? 0,
        monthsWonThem: h2h?.monthsWon[m.userId] ?? 0,
        monthsShared: h2h?.months.filter((x) => x.shared > 0).length ?? 0,
      };
    });
}

export function rivalsCard(p: WrappedSnapshotPayload): RivalsCard | null {
  const { room, person } = p;
  if (room.members.length < 2) return null;
  const rivals = rivalLines(room, person.userId);
  const solo = room.soloCalls[person.userId] ?? null;
  const any = rivals.some((r) => r.netWithSelf != null || r.sameResultRate != null || r.monthsShared > 0);
  if (!any && !solo) return null;
  return { rivals, flows: moneyFlows(room, person.userId), solo };
}

// ── 11. habits ──────────────────────────────────────────────────────────────────────────────

export type KickoffSlot =
  | { kind: "band"; band: string; graded: number; pointsPerPick: number }
  | { kind: "weekday"; weekday: number; graded: number; pointsPerPick: number };

export type HabitsCard = {
  deadline: { bucket: DeadlineBucket; medianMinutesBeforeLock: number; samples: number } | null;
  bodyClock: { hours: number[]; peakHour: number; samples: number } | null;
  attendance: { kind: CompetitionKind; competitionId: string; entered: number; available: number; rate: number }[];
  secondGuesser: { rate: number; changed: number; cupPicks: number } | null;
  bestSlot: KickoffSlot | null;
};

export function bestKickoffSlot(person: PersonWrapped): KickoffSlot | null {
  const bands = person.habits.kickoffSlots.byBand
    .filter((b) => finite(b.pointsPerPick))
    .map((b): KickoffSlot => ({ kind: "band", band: b.band, graded: b.graded, pointsPerPick: b.pointsPerPick! }));
  if (bands.length < 2) return null;
  return bands.sort((a, b) => b.pointsPerPick - a.pointsPerPick || b.graded - a.graded)[0];
}

export function habitsCard(p: WrappedSnapshotPayload): HabitsCard | null {
  const { person, room } = p;
  const h = person.habits;
  const attendance = room.competitions.flatMap((c) => {
    const a = h.attendance.byCompetition[c.competitionId];
    if (!a || a.available === 0 || !finite(a.rate)) return [];
    return [
      {
        kind: competitionKind(room, c.competitionId)!,
        competitionId: c.competitionId,
        entered: a.entered,
        available: a.available,
        rate: a.rate,
      },
    ];
  });
  const card: HabitsCard = {
    deadline: h.deadline
      ? { bucket: h.deadline.bucket, medianMinutesBeforeLock: h.deadline.medianMinutesBeforeLock, samples: h.deadline.samples }
      : null,
    bodyClock:
      h.bodyClock && h.bodyClock.hours.length === 24
        ? { hours: h.bodyClock.hours, peakHour: h.bodyClock.peakHour, samples: h.bodyClock.samples }
        : null,
    attendance,
    secondGuesser: h.secondGuesser
      ? { rate: h.secondGuesser.rate, changed: h.secondGuesser.changed, cupPicks: h.secondGuesser.cupPicks }
      : null,
    bestSlot: bestKickoffSlot(person),
  };
  if (!card.deadline && !card.bodyClock && !card.secondGuesser && !card.bestSlot) return null;
  return card;
}

// ── 12. awards ──────────────────────────────────────────────────────────────────────────────

export const WRAPPED_AWARD_KEYS = ["oracle", "maverick", "banker", "lastMinute", "heartbreaker", "botBeater"] as const;
export type WrappedAwardKey = (typeof WRAPPED_AWARD_KEYS)[number];

export type AwardLine = { key: WrappedAwardKey; winner: MemberRef; value: number; runnerUpValue: number | null };

export type TableRow = MemberRef & { points: number; netInr: number; pointsRank: number; netRank: number };

export type AwardsCard = {
  awards: AwardLine[];
  titles: WrappedAwardKey[];
  byMoney: TableRow[];
  byPoints: TableRow[];
  self: TableRow | null;
};

export function awardLines(room: RoomWrapped, selfId: string): AwardLine[] {
  return WRAPPED_AWARD_KEYS.flatMap((key) => {
    const a = room.awards[key];
    const winner = a ? memberRef(room, selfId, a.userId) : null;
    if (!a || !winner || !finite(a.value)) return [];
    return [{ key, winner, value: a.value, runnerUpValue: finite(a.runnerUpValue) ? a.runnerUpValue : null }];
  });
}

export function finalTable(room: RoomWrapped, selfId: string): TableRow[] {
  return room.luckVsSkill.flatMap((r) => {
    const m = memberRef(room, selfId, r.userId);
    return m ? [{ ...m, points: r.points, netInr: r.netInr, pointsRank: r.pointsRank, netRank: r.netRank }] : [];
  });
}

export function awardsCard(p: WrappedSnapshotPayload): AwardsCard | null {
  const { room, person } = p;
  const awards = awardLines(room, person.userId);
  const rows = finalTable(room, person.userId);
  if (!awards.length && !rows.length) return null;
  return {
    awards,
    titles: awards.filter((a) => a.winner.isSelf).map((a) => a.key),
    byMoney: [...rows].sort((a, b) => a.netRank - b.netRank || b.netInr - a.netInr || a.name.localeCompare(b.name)),
    byPoints: [...rows].sort((a, b) => a.pointsRank - b.pointsRank || b.points - a.points || a.name.localeCompare(b.name)),
    self: rows.find((r) => r.isSelf) ?? null,
  };
}

// ── visibility ──────────────────────────────────────────────────────────────────────────────

export type WrappedCardModels = {
  opener: OpenerCard | null;
  "bottom-line": BottomLineCard | null;
  race: RaceCard | null;
  sharp: SharpCard | null;
  signature: SignatureCard | null;
  bot: BotCard | null;
  "called-it": CalledItCard | null;
  teams: TeamsCard | null;
  heartbreak: HeartbreakCard | null;
  rivals: RivalsCard | null;
  habits: HabitsCard | null;
  awards: AwardsCard | null;
};

export function cardModels(p: WrappedSnapshotPayload): WrappedCardModels {
  return {
    opener: openerCard(p),
    "bottom-line": bottomLineCard(p),
    race: raceCard(p),
    sharp: sharpCard(p),
    signature: signatureCard(p),
    bot: botCard(p),
    "called-it": calledItCard(p),
    teams: teamsCard(p),
    heartbreak: heartbreakCard(p),
    rivals: rivalsCard(p),
    habits: habitsCard(p),
    awards: awardsCard(p),
  };
}

export function visibleCards(p: WrappedSnapshotPayload): WrappedCardKey[] {
  const models = cardModels(p);
  return WRAPPED_CARD_KEYS.filter((k) => models[k] != null);
}

// ── league-home entry teaser ────────────────────────────────────────────────────────────────

/**
 * What the league-home teaser card may show before the story opens: how many cards the viewer's
 * story has and who is in it. Deliberately no numbers from the year itself — the card redacts
 * the net, so the model never carries it. Null when the story would have no cards to show.
 */
export type WrappedEntryTeaser = {
  cards: number;
  members: { userId: string; name: string; isViewer: boolean }[];
};

export function entryTeaser(p: WrappedSnapshotPayload): WrappedEntryTeaser | null {
  const cards = visibleCards(p).length;
  if (cards === 0) return null;
  return {
    cards,
    members: p.room.members.map((m) => ({ userId: m.userId, name: m.name, isViewer: m.userId === p.userId })),
  };
}

/** Hash ↔ position: "#3" (1-based) or "#bottom-line"; falls back to the first card. */
export function cardIndexFromHash(hash: string, keys: readonly WrappedCardKey[]): number {
  const raw = decodeURIComponent(hash.replace(/^#/, "")).trim();
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw) - 1;
    return n >= 0 && n < keys.length ? n : 0;
  }
  const i = keys.indexOf(raw as WrappedCardKey);
  return i >= 0 ? i : 0;
}

export function wrappedShareImagePath(token: string, card: WrappedCardKey): string {
  return `/api/wrapped/card/${encodeURIComponent(token)}/${card}`;
}

// ── full stats page: filters ────────────────────────────────────────────────────────────────

export type CompetitionFilter = "all" | CompetitionKind;
export type StatsFilter = { competition: CompetitionFilter; month: string | "all" };

export const EMPTY_AGG: WrappedAgg = {
  picks: 0,
  graded: 0,
  points: 0,
  exacts: 0,
  hits: 0,
  pointsPerPick: null,
  resultRate: null,
  exactRate: null,
  goalsPredicted: 0,
  goalsScored: 0,
  rounds: 0,
  netInr: 0,
};

export function parseStatsFilter(room: RoomWrapped, query: { comp?: string | null; month?: string | null }): StatsFilter {
  const competition: CompetitionFilter = query.comp === "cup" || query.comp === "league" ? query.comp : "all";
  const month = query.month && room.months.includes(query.month) ? query.month : "all";
  return { competition, month };
}

export function isFiltered(f: StatsFilter): boolean {
  return f.competition !== "all" || f.month !== "all";
}

/** The core aggregate for a filter, straight from the engine's breakdowns (never re-derived). */
export function filteredAgg(totals: WrappedAggBreakdown, room: RoomWrapped, f: StatsFilter): WrappedAgg {
  const compId = f.competition === "all" ? null : competitionIdFor(room, f.competition);
  if (f.competition !== "all" && !compId) return EMPTY_AGG;
  if (compId && f.month !== "all") return totals.byCompetitionMonth[compId]?.[f.month] ?? EMPTY_AGG;
  if (compId) return totals.byCompetition[compId] ?? EMPTY_AGG;
  if (f.month !== "all") return totals.byMonth[f.month] ?? EMPTY_AGG;
  return totals.year;
}

/** Monthly points-per-pick for each member under a competition filter (thin months are gaps). */
export function filteredFormSeries(
  people: Record<string, PersonWrapped>,
  room: RoomWrapped,
  selfId: string,
  competition: CompetitionFilter,
): FormSeries[] {
  const compId = competition === "all" ? null : competitionIdFor(room, competition);
  return memberRefs(room, selfId).map((m) => {
    const totals = people[m.userId]?.totals;
    return {
      ...m,
      points: room.months.map((month) => {
        const agg = !totals ? null : compId ? totals.byCompetitionMonth[compId]?.[month] : totals.byMonth[month];
        const ok = agg && agg.graded >= WRAPPED_MIN.monthForm && finite(agg.pointsPerPick);
        return { month, value: ok ? agg!.pointsPerPick : null };
      }),
    };
  });
}

/** Monthly rounds net for one member under a competition filter. */
export function filteredMonthlyNet(person: PersonWrapped, room: RoomWrapped, competition: CompetitionFilter): MonthNetPoint[] {
  const compId = competition === "all" ? null : competitionIdFor(room, competition);
  return room.months.map((month) => {
    const agg = compId ? person.totals.byCompetitionMonth[compId]?.[month] : person.totals.byMonth[month];
    return { month, rounds: agg?.rounds ?? 0, netInr: agg?.netInr ?? 0 };
  });
}

/** Competitions present in the data, in room order, as filter options. */
export function competitionOptions(room: RoomWrapped): CompetitionKind[] {
  const kinds = room.competitions.map((c) => (c.format === "cup" ? "cup" : "league") as CompetitionKind);
  return [...new Set(kinds)];
}

export type StatsSearch = { as?: string | null; comp?: string | null; month?: string | null };

export function statsSearchString(memberId: string | null, f: StatsFilter): string {
  const q = new URLSearchParams();
  if (memberId) q.set("as", memberId);
  if (f.competition !== "all") q.set("comp", f.competition);
  if (f.month !== "all") q.set("month", f.month);
  const s = q.toString();
  return s ? `?${s}` : "";
}
