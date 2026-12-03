// Cashford Wrapped — the INPUT contract between the database loader (lib/wrapped-load.ts) and the
// pure stat engine (lib/wrapped.ts). Plain serializable data only: no I/O, no Supabase types.
//
// One league, one calendar year, every competition the league played (World Cup per-match contests
// and Premier League gameweek pots). The loader normalizes both money formats into `rounds` and
// both pick tables into `picks`, so the engine never branches on table names.

export type WrappedCompetitionFormat = "cup" | "league";

export type WrappedCompetition = {
  competitionId: string;
  slug: string;
  /** Display name, e.g. "World Cup 2026", "Premier League 2026-27". */
  name: string;
  format: WrappedCompetitionFormat;
};

export type WrappedMember = {
  userId: string;
  name: string;
  /** The team this person supports (teams.id), when supplied at generation time. */
  clubTeamId: string | null;
};

export type WrappedOutcome = "home" | "draw" | "away";

export type WrappedGoal = {
  /** Match minute as displayed (stoppage time folded in: 90+4 → 94). */
  minute: number;
  side: "home" | "away";
  scorer: string | null;
};

export type WrappedFixture = {
  fixtureId: string;
  competitionId: string;
  /** Premier League gameweek number; null for cup fixtures. */
  gwNumber: number | null;
  /** Cup round code ('group','r32','r16','qf','sf','final','third'); null for league fixtures. */
  cupRound: string | null;
  isKnockout: boolean;
  kickoffAt: string; // ISO
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeName: string;
  homeShort: string;
  awayName: string;
  awayShort: string;
  /** 'final' fixtures carry scores; 'void' fixtures (postponed out of a gameweek, voided contest)
   * are kept so attendance can be counted but never graded. */
  state: "final" | "void";
  /** Regulation (90-minute) score — the grading scoreline in both formats. */
  ftHome: number | null;
  ftAway: number | null;
  htHome: number | null;
  htAway: number | null;
  /** Knockout tie that needed extra time and/or penalties. */
  wentBeyond90: boolean;
  /** Who went through (knockout only). */
  advancer: "home" | "away" | null;
  /** De-vigged pre-match 1X2 probabilities, when odds existed. */
  model: { pHome: number; pDraw: number; pAway: number } | null;
  /** The model's single most likely scoreline, when odds existed. */
  modelTopScore: { home: number; away: number } | null;
  /** Expected goals, when a provider had them (Premier League era). */
  xgHome: number | null;
  xgAway: number | null;
  /** Goals in match order; null when scorer data is missing (distinct from [] = known 0–0). */
  goals: WrappedGoal[] | null;
};

export type WrappedPick = {
  userId: string;
  fixtureId: string;
  /** The money round this pick was staked in (WrappedRound.roundId). */
  roundId: string;
  predHome: number;
  predAway: number;
  /** Cup picks store an explicit outcome (for knockouts: who advances). League picks: null —
   * derive it from the scoreline. */
  outcome: WrappedOutcome | null;
  /** First save; null when the table does not record it (gameweek_picks has only updated_at). */
  createdAt: string | null;
  /** Last save before lock. */
  updatedAt: string | null;
  /** When this pick locked (cup: kickoff; league: the gameweek deadline). */
  lockAt: string;
};

export type WrappedRoundResult = {
  userId: string;
  netInr: number;
  /** League format only: gameweek points / exacts as settled. Null for cup rounds. */
  points: number | null;
  exacts: number | null;
  /** League: took (or shared) the pot. Cup: netInr > 0. */
  isWinner: boolean;
};

/** One unit of money: a World Cup match contest, or a Premier League gameweek pot. Only rounds
 * settled on or before `freezeAt` are included; members who did not enter have no result row. */
export type WrappedRound = {
  roundId: string;
  competitionId: string;
  kind: "match" | "gameweek";
  gwNumber: number | null;
  fixtureIds: string[];
  /** Per-entrant stake (cup: contest stake; league: gameweek ante). */
  stakeInr: number;
  /** League only: total pot. Null for cup rounds. */
  potInr: number | null;
  outcome: "settled" | "void";
  /** League only. */
  tiebreakUsed: "none" | "exacts" | "goalError" | "split" | null;
  /** The moment used to place this round in time (cup: fixture kickoff; league: last counted
   * fixture's kickoff, falling back to settled_at). ISO. */
  playedAt: string;
  settledAt: string | null;
  results: WrappedRoundResult[];
};

/** A settlement transfer between two members (non-reversed only). */
export type WrappedTransfer = {
  roundId: string;
  competitionId: string;
  fromUserId: string;
  toUserId: string;
  amountInr: number;
};

/** A confirmed real-world payment logged in Dues (kind = 'payment', status = 'confirmed', and
 * not later reversed). */
export type WrappedPayment = {
  payerUserId: string;
  receiverUserId: string;
  amountInr: number;
  paidOn: string; // YYYY-MM-DD
  loggedAt: string;
  confirmedAt: string | null;
};

export type WrappedBracket = {
  userId: string;
  championName: string | null;
  correctPicks: number;
  totalDecided: number;
};

export type WrappedInput = {
  year: number;
  leagueId: string;
  leagueSlug: string;
  leagueName: string;
  /** Data cut-off (ISO). Nothing settled after this instant is in the input. */
  freezeAt: string;
  /** IANA zone used for month / hour-of-day / day-of-week bucketing. Always "Asia/Kolkata". */
  timeZone: string;
  competitions: WrappedCompetition[];
  members: WrappedMember[];
  fixtures: WrappedFixture[];
  picks: WrappedPick[];
  rounds: WrappedRound[];
  transfers: WrappedTransfer[];
  payments: WrappedPayment[];
  brackets: WrappedBracket[];
};
