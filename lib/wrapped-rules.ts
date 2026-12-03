// Cashford Wrapped — every threshold the stat engine uses, in one place.
// A stat whose sample is below its minimum comes out null (and is listed in WrappedAudit.nulls).

export const WRAPPED_MIN = {
  /** Graded picks before an aggregate rate (resultRate / exactRate / pointsPerPick) is shown. */
  rate: 3,
  /** Graded picks in a month before that month's form point is plotted. */
  monthForm: 5,
  /** Graded picks per competition for "World Cup self vs Premier League self". */
  competitionSelf: 10,
  /** Graded picks in EACH half of the year for the first-half / second-half split. */
  halfSplit: 10,
  /** Calls of one scoreline before its hit rate / return counts (wasted favourite, best returning). */
  scorelineCalls: 5,
  /** Graded picks for the DNA rates (draw courage, home lean, half right, goal optimism, clean sheets). */
  dna: 10,
  /** Fixtures with a model for the bot test, favourite follower and boldness. */
  model: 10,
  /** Picks on (or against) one team for best/worst read, blind faith, never believed. */
  team: 4,
  /** Cup rounds involving a team for money nation. */
  moneyNation: 2,
  /** Club fixtures picked for club bias. */
  club: 3,
  /** League picks with xG for robbed-by-finishing. */
  xg: 5,
  /** Picks with a half-time score for right-at-half-time. */
  halfTime: 10,
  /** Picks in a bucket (ninety-minutes-only, goal-fest, bore draw). */
  bucket: 3,
  /** Picks with timestamps for the deadline personality / body clock. */
  timing: 5,
  /** Cup picks with both createdAt and updatedAt for the second-guesser. */
  secondGuess: 5,
  /** Graded picks in a weekday / kickoff band before its points per pick is shown. */
  kickoffSlot: 5,
  /** Settled rounds entered for return on stake. */
  roundsForReturn: 3,
  /** Shared fixtures for a pair's agreement rates. */
  agreement: 10,
  /** Confirmed payments received before a median confirm time is reported. */
  confirms: 1,
} as const;

/** Deadline personality buckets: minutes between the last save and lock (lower bound, inclusive). */
export const DEADLINE_BUCKETS = {
  early: 24 * 60,
  sameDay: 60,
  lastHour: 5,
  // below lastHour → "lastMinute"
} as const;

/** Kickoff-hour bands in the league time zone: [band, fromHour inclusive, toHour exclusive]. */
export const KICKOFF_BANDS: readonly (readonly [string, number, number])[] = [
  ["lateNight", 0, 6],
  ["morning", 6, 12],
  ["afternoon", 12, 17],
  ["evening", 17, 21],
  ["night", 21, 24],
] as const;

/** How many example picks a list stat carries. */
export const MAX_EXAMPLES = 3;

/** Second-guesser: createdAt → updatedAt gap that counts as a change of mind. */
export const SECOND_GUESS_MS = 60_000;

/** Goal-fest: 90' total goals at or above this; bore draw: at or below BORE_MAX. */
export const FEST_MIN_GOALS = 4;
export const BORE_MAX_GOALS = 1;
