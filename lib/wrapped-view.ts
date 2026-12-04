// Cashford Wrapped — the OUTPUT contract of the pure stat engine (lib/wrapped.ts).
//
// Everything here is plain JSON: no Date, no Map, no undefined. A stat that has no data, or too
// thin a sample to say anything honest, is `null` (the reason is recorded in WrappedAudit.nulls).
// No English copy lives here — only keys, numbers, ISO dates and data labels (team names, shorts,
// scores, gameweek numbers). Copy is written in lib/wrapped-copy.ts.
//
// Conventions:
//   • money is integer rupees (netInr / stakeInr / …)
//   • rates are 0..1 or null
//   • months are "YYYY-MM" bucketed in WrappedInput.timeZone
//   • "points" are ledger points: exact scoreline 3, correct result 1, else 0 (one rule, both
//     competitions); "pointsPerPick" is the only skill measure that spans both competitions.

import type { WrappedCompetitionFormat, WrappedOutcome } from "./wrapped-input";

export type WrappedNullReason = "thin_sample" | "no_data" | "tie";

export type Scoreline = { home: number; away: number };

/** A fixture as a renderable reference (labels are data, not copy). */
export type FixtureRef = {
  fixtureId: string;
  competitionId: string;
  kickoffAt: string;
  gwNumber: number | null;
  cupRound: string | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeName: string;
  homeShort: string;
  awayName: string;
  awayShort: string;
  /** 90-minute score; null on a void fixture. */
  ftHome: number | null;
  ftAway: number | null;
};

/** One pick on one fixture, as a renderable reference. */
export type PickRef = {
  fixture: FixtureRef;
  predHome: number;
  predAway: number;
  /** Ledger points (3/1/0), null when ungraded. */
  points: number | null;
};

/** A money round: a cup match contest (fixture set) or a league gameweek (gwNumber set). */
export type RoundRef = {
  roundId: string;
  competitionId: string;
  kind: "match" | "gameweek";
  gwNumber: number | null;
  playedAt: string;
  fixture: FixtureRef | null;
};

/** Core aggregate used for the year, each month, each competition and month × competition. */
export type WrappedAgg = {
  picks: number;
  graded: number;
  points: number;
  exacts: number;
  /** Graded picks that scored (points > 0). */
  hits: number;
  pointsPerPick: number | null;
  resultRate: number | null;
  exactRate: number | null;
  /** Over graded picks. */
  goalsPredicted: number;
  goalsScored: number;
  /** Rounds entered (settled) and their summed net. In byMonth, rounds are bucketed by the round's
   * playedAt (a gameweek straddling two months counts in the month it finished), picks by kickoff. */
  rounds: number;
  netInr: number;
};

export type WrappedAggBreakdown = {
  year: WrappedAgg;
  byMonth: Record<string, WrappedAgg>;
  byCompetition: Record<string, WrappedAgg>;
  byCompetitionMonth: Record<string, Record<string, WrappedAgg>>;
};

// ── Headline ────────────────────────────────────────────────────────────────────────────────

export type WrappedHeadline = {
  picks: number;
  fixturesCovered: number;
  roundsEntered: number;
  goalsPredicted: number;
  points: number;
  netInr: number;
  memberCount: number;
  /** Competition ranking (ties share a rank: 1, 1, 3). */
  rankByNet: number;
  rankByPoints: number;
  bracket: {
    championName: string | null;
    correctPicks: number;
    totalDecided: number;
    rate: number | null;
  } | null;
};

// ── Arc of the year ─────────────────────────────────────────────────────────────────────────

export type MonthFormPoint = { month: string; graded: number; points: number; pointsPerPick: number | null };
export type MonthNetPoint = { month: string; rounds: number; netInr: number };

export type BalancePoint = { netInr: number; at: string; roundId: string };

export type Comeback = { from: BalancePoint; to: BalancePoint; gainInr: number };

/** A run of consecutive items. `fromRef`/`toRef` are fixtureIds (pick runs) or roundIds. */
export type RunRef = { length: number; fromAt: string; toAt: string; fromRef: string; toRef: string };

export type CompetitionSelf = {
  competitionId: string;
  graded: number;
  rounds: number;
  pointsPerPick: number | null;
  resultRate: number | null;
  exactRate: number | null;
  netPerRound: number | null;
};

export type HalfSplit = {
  graded: number;
  fromAt: string;
  toAt: string;
  pointsPerPick: number | null;
  resultRate: number | null;
  exactRate: number | null;
};

export type WrappedArc = {
  monthlyForm: MonthFormPoint[];
  monthlyNet: MonthNetPoint[];
  bestMonth: MonthNetPoint | null;
  worstMonth: MonthNetPoint | null;
  /** Calendar days (timeZone) ending with this member as the sole leader of the race. */
  daysOnTop: number;
  peak: BalancePoint | null;
  trough: BalancePoint | null;
  biggestComeback: Comeback | null;
  runs: {
    longestResultStreak: RunRef | null;
    longestDrought: RunRef | null;
    longestExactGap: RunRef | null;
    mostRoundsWonInRow: RunRef | null;
  };
  /** Keyed by competitionId; a value is null when that competition's sample is thin. */
  competitionSelf: Record<string, CompetitionSelf | null>;
  halves: { first: HalfSplit; second: HalfSplit } | null;
};

// ── Prediction DNA ──────────────────────────────────────────────────────────────────────────

export type FingerprintCell = {
  home: number;
  away: number;
  /** Times this member called this scoreline. */
  called: number;
  /** Times it was the real 90' score in fixtures this member picked (graded). */
  occurred: number;
  /** Times the call was exact. */
  hits: number;
};

export type WrappedDna = {
  fingerprint: FingerprintCell[];
  range: number;
  mostCalled: { home: number; away: number; called: number; hits: number } | null;
  wastedFavourite: { home: number; away: number; called: number; hits: number; hitRate: number } | null;
  bestReturning: { home: number; away: number; called: number; points: number; pointsPerCall: number } | null;
  goalOptimism: {
    graded: number;
    predictedPerPick: number;
    scoredPerPick: number;
    diffPerPick: number;
    byMonth: { month: string; graded: number; predictedPerPick: number | null; scoredPerPick: number | null }[];
  } | null;
  drawCourage: {
    graded: number;
    drawPicks: number;
    drawPickRate: number;
    actualDrawRate: number;
    drawPickHitRate: number | null;
  } | null;
  homeLean: {
    graded: number;
    pick: { home: number; draw: number; away: number };
    actual: { home: number; draw: number; away: number };
  } | null;
  cleanSheetBelief: {
    picks: number;
    zeroPicks: number;
    zeroPickRate: number;
    /** Predicted-zero sides (a 0-0 counts twice) and how many really scored 0. */
    zeroSides: number;
    zeroHeld: number;
    zeroHeldRate: number | null;
  } | null;
  rightMarginWrongScore: number;
  oneGoalAway: number;
  halfRight: { graded: number; homeGoalsRate: number; awayGoalsRate: number } | null;
};

// ── Against the odds ────────────────────────────────────────────────────────────────────────

export type BotTest = { fixtures: number; personPoints: number; botPoints: number; margin: number };

export type WrappedOdds = {
  fixturesWithModel: number;
  botTest: BotTest | null;
  favouriteFollower: {
    picks: number;
    rate: number;
    withFavourite: { picks: number; hits: number; hitRate: number | null };
    againstFavourite: { picks: number; hits: number; hitRate: number | null };
  } | null;
  boldness: { picks: number; meanProbability: number } | null;
  bestUpset: { pick: PickRef; outcome: WrappedOutcome; probability: number } | null;
  upsetsCalled: number;
  /** League fixtures with xG where the rounded xG scoreline equalled the pick but the real score did not. */
  robbedByFinishing: { count: number; eligible: number; examples: PickRef[] } | null;
};

// ── Teams ───────────────────────────────────────────────────────────────────────────────────

export type TeamKey = { teamKey: string; teamId: string | null; name: string; short: string };

export type TeamRead = TeamKey & { picks: number; points: number; pointsPerPick: number };

export type WrappedTeams = {
  bestRead: TeamRead | null;
  worstRead: TeamRead | null;
  blindFaith: (TeamKey & { pickedToWin: number; won: number; wonRate: number }) | null;
  neverBelieved: (TeamKey & { doubtedWins: number }) | null;
  moneyNation: (TeamKey & { rounds: number; netInr: number }) | null;
  clubBias: {
    team: TeamKey;
    fixtures: number;
    predictedPointsPerMatch: number;
    actualPointsPerMatch: number;
    predictedGoalDiff: number;
    actualGoalDiff: number;
    pointsPerPickClub: number;
    pointsPerPickElsewhere: number | null;
  } | null;
};

// ── Drama ───────────────────────────────────────────────────────────────────────────────────

export type GoalMoment = {
  minute: number;
  scorer: string | null;
  side: "home" | "away";
  pick: PickRef;
};

export type RateBlock = { graded: number; pointsPerPick: number | null; resultRate: number | null; exactRate: number | null };

export type WrappedDrama = {
  rightAtHalfTime: { count: number; eligible: number; examples: PickRef[] } | null;
  latestHeartbreak: GoalMoment | null;
  savedByTheBell: (GoalMoment & { kind: "exact" | "result" }) | null;
  ninetyMinutesOnly: RateBlock | null;
  goalFest: { fest: RateBlock; bore: RateBlock } | null;
};

// ── Money ───────────────────────────────────────────────────────────────────────────────────

export type RoundNet = RoundRef & { netInr: number };

export type WrappedMoney = {
  roundsEntered: number;
  stakedInr: number;
  netInr: number;
  returnOnStake: number | null;
  potRecord: {
    entered: number;
    won: number;
    biggestPotWon: (RoundRef & { potInr: number; netInr: number }) | null;
    averagePotInr: number | null;
  } | null;
  bestRound: RoundNet | null;
  worstRound: RoundNet | null;
  settling: {
    paidInr: number;
    paidCount: number;
    receivedInr: number;
    receivedCount: number;
    /** Median hours loggedAt → confirmedAt on payments this member received (confirmed). */
    medianConfirmHours: number | null;
  };
};

// ── Habits ──────────────────────────────────────────────────────────────────────────────────

export type DeadlineBucket = "early" | "sameDay" | "lastHour" | "lastMinute";

export type WrappedHabits = {
  deadline: {
    samples: number;
    medianMinutesBeforeLock: number;
    bucket: DeadlineBucket;
    byMonth: { month: string; samples: number; medianMinutesBeforeLock: number | null }[];
  } | null;
  bodyClock: { samples: number; hours: number[]; peakHour: number } | null;
  attendance: {
    byCompetition: Record<string, { entered: number; available: number; rate: number | null }>;
    longestRun: RunRef | null;
  };
  secondGuesser: { cupPicks: number; changed: number; rate: number } | null;
  kickoffSlots: {
    /** 0 = Monday … 6 = Sunday, in timeZone. */
    byWeekday: { weekday: number; graded: number; pointsPerPick: number | null }[];
    byBand: { band: string; graded: number; pointsPerPick: number | null }[];
  };
};

export type WrappedLabelTallies = { oracle: number; nearly: number; crowd: number; maverick: number };

// ── Person ──────────────────────────────────────────────────────────────────────────────────

export type PersonWrapped = {
  userId: string;
  name: string;
  clubTeamId: string | null;
  headline: WrappedHeadline;
  totals: WrappedAggBreakdown;
  arc: WrappedArc;
  dna: WrappedDna;
  odds: WrappedOdds;
  teams: WrappedTeams;
  drama: WrappedDrama;
  money: WrappedMoney;
  habits: WrappedHabits;
  labels: WrappedLabelTallies;
};

// ── Room ────────────────────────────────────────────────────────────────────────────────────

export type RaceStep = {
  round: RoundRef;
  balances: Record<string, number>;
  /** The sole leader after this round (null when tied at the top). */
  leaderId: string | null;
  leadChange: boolean;
};

export type WrappedRace = {
  steps: RaceStep[];
  leadChanges: number;
  lastLeadChangeAt: string | null;
  daysOnTop: Record<string, number>;
};

export type PairAgreement = {
  a: string;
  b: string;
  sharedFixtures: number;
  sameResultRate: number | null;
  sameExactRate: number | null;
};

export type SoloCalls = { onlyRight: number; onlyWrong: number; soleWinnerCupInr: number };

export type MoneyEdge = { a: string; b: string; /** Net rupees a received from b (negative: a paid b). */ aNetInr: number };

export type HeadToHeadMonth = { month: string; shared: number; aPoints: number; bPoints: number; winnerId: string | null };

export type HeadToHead = { a: string; b: string; months: HeadToHeadMonth[]; monthsWon: Record<string, number> };

export type PhotoFinishRound = RoundRef & { winnerIds: string[]; margin: number | null };

export type AwardWinner = { userId: string; value: number; runnerUpValue: number | null };

export type WrappedAwards = {
  oracle: AwardWinner | null;
  maverick: AwardWinner | null;
  banker: AwardWinner | null;
  lastMinute: AwardWinner | null;
  heartbreaker: AwardWinner | null;
  botBeater: AwardWinner | null;
  signatureScoreline: Record<string, { home: number; away: number; called: number } | null>;
};

export type RoomCompetition = {
  competitionId: string;
  slug: string;
  name: string;
  format: WrappedCompetitionFormat;
  fixtures: number;
  rounds: number;
};

export type RoomWrapped = {
  year: number;
  leagueSlug: string;
  leagueName: string;
  freezeAt: string;
  timeZone: string;
  members: { userId: string; name: string }[];
  competitions: RoomCompetition[];
  /** Contiguous "YYYY-MM" span covered by the data. */
  months: string[];
  monthlyForm: Record<string, MonthFormPoint[]>;
  monthlyNet: Record<string, MonthNetPoint[]>;
  race: WrappedRace;
  botTest: { fixtures: number; botPoints: number; perMember: Record<string, BotTest | null> } | null;
  shock: { fixture: FixtureRef; outcome: WrappedOutcome; probability: number; pickers: number } | null;
  agreement: PairAgreement[];
  soloCalls: Record<string, SoloCalls>;
  consensus: { fixtures: number; correct: number; rate: number | null };
  moneyTriangle: MoneyEdge[];
  headToHead: HeadToHead[];
  photoFinishes: { tiebreak: PhotoFinishRound[]; split: PhotoFinishRound[]; byOnePoint: PhotoFinishRound[] };
  luckVsSkill: { userId: string; points: number; netInr: number; pointsRank: number; netRank: number }[];
  settling: { payments: number; totalInr: number; fastestConfirmer: AwardWinner | null };
  awards: WrappedAwards;
};

// ── Audit ───────────────────────────────────────────────────────────────────────────────────

export type NullNote = {
  /** "room" or a userId. */
  scope: string;
  /** Dotted stat path, e.g. "dna.wastedFavourite". */
  key: string;
  reason: WrappedNullReason;
  sample: number;
  min: number;
};

export type Coverage = {
  fixtures: number;
  final: number;
  void: number;
  withModel: number;
  withXg: number;
  withGoals: number;
  withHalfTime: number;
};

export type WrappedAudit = {
  members: {
    userId: string;
    picks: number;
    graded: number;
    roundsEntered: number;
    byCompetition: Record<string, { picks: number; graded: number; roundsEntered: number }>;
  }[];
  coverage: Coverage;
  coverageByCompetition: Record<string, Coverage>;
  /** Picks whose fixture is not in the input (dropped from the ledger). */
  orphanPicks: number;
  /** Settled rounds whose member nets do not sum to 0. */
  unbalancedRoundIds: string[];
  /** Members whose transfer flow differs from their summed round nets. */
  transferMismatchUserIds: string[];
  nulls: NullNote[];
};

export type WrappedResult = {
  people: Record<string, PersonWrapped>;
  room: RoomWrapped;
  audit: WrappedAudit;
};

export type WrappedSnapshotPayload = {
  version: 1;
  year: number;
  leagueSlug: string;
  leagueName: string;
  freezeAt: string;
  generatedAt: string;
  userId: string;
  person: PersonWrapped;
  room: RoomWrapped;
  /** Tiny summary for the league-page teaser card, written at generation so that page can
   * select `payload->entry` instead of the whole snapshot. No numbers from the year. */
  entry?: { cards: number; members: { userId: string; name: string }[] };
};
