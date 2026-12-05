// Cashford Wrapped — every user-visible string for the story (components/wrapped/WrappedStory.tsx),
// the full stats page (components/wrapped/WrappedStats.tsx), the league-home banner and the dev
// preview. Plain object + small template functions, the lib/analytics-copy.ts / lib/match-copy.ts
// convention. Numbers are formatted here too (rupees via the shared components/ui `inr`, rates as
// whole percentages, points per pick to two places) so the story, the stats page and the share
// images all say the same thing the same way. Dates use lib/datetime in the league's time zone.

import { inr } from "@/components/ui";
import { formatFriendlyDate } from "@/lib/datetime";
import { ordinalCopy } from "@/lib/gw-copy";
import type { WrappedCardKey, CompetitionKind, WrappedAwardKey, CompetitionFilter, TeaserHighlight } from "@/lib/wrapped-cards";
import type { DeadlineBucket } from "@/lib/wrapped-view";

const s = (n: number, one: string, many: string) => (n === 1 ? one : many);

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// ── formatting (shared by the story, the stats page and the share images) ───────────────────

export const wrappedFmt = {
  money: (n: number) => inr(Math.round(n)),
  /** Unsigned rupees, for a flow whose direction is said in words. */
  amount: (n: number) => `₹${Math.abs(Math.round(n)).toLocaleString("en-IN")}`,
  pct: (rate: number) => `${Math.round(rate * 100)}%`,
  signedPct: (rate: number) => `${rate > 0 ? "+" : rate < 0 ? "−" : ""}${Math.abs(Math.round(rate * 1000) / 10)}%`,
  ppp: (n: number) => n.toFixed(2),
  num: (n: number) => n.toLocaleString("en-IN"),
  oneDp: (n: number) => n.toFixed(1),
  score: (home: number, away: number) => `${home}–${away}`,
  monthShort: (month: string) => MONTHS_SHORT[Number(month.slice(5, 7)) - 1] ?? month,
  monthLong: (month: string) => `${MONTHS_LONG[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`,
  date: (iso: string, timeZone: string) => formatFriendlyDate(iso, { timeZone, includeYear: false }),
  hour: (h: number) => (h === 0 ? "12 am" : h < 12 ? `${h} am` : h === 12 ? "12 pm" : `${h - 12} pm`),
  ordinal: (n: number) => ordinalCopy(n),
  /** Minutes before lock, in the largest sensible unit. */
  duration: (minutes: number) => {
    const m = Math.max(0, Math.round(minutes));
    if (m < 60) return `${m} min`;
    if (m < 24 * 60) {
      const h = Math.floor(m / 60);
      const r = m % 60;
      return r ? `${h} h ${r} min` : `${h} h`;
    }
    const d = m / (24 * 60);
    return `${d >= 10 ? Math.round(d) : d.toFixed(1)} days`;
  },
};

// ── the story ───────────────────────────────────────────────────────────────────────────────

export const WRAPPED_COPY = {
  brand: (year: number) => `Cashford ${year} Wrapped`,
  storyLabel: (name: string, year: number) => `${name}’s ${year} Wrapped`,
  viewingAs: (name: string) => `${name}’s year`,
  progressLabel: (index: number, total: number) => `Card ${index} of ${total}`,
  cardCount: (index: number, total: number) => `${index} / ${total}`,
  close: "Back to the league",
  previous: "Previous card",
  next: "Next card",
  share: "Share",
  shareLabel: (title: string) => `Share the ${title} card as an image`,
  shareTitle: (name: string, year: number) => `${name} · Cashford ${year} Wrapped`,
  toStats: "Every number, in full",
  toStory: "Back to the story",
  you: "You",
  thin: "Too few picks to say",
  empty: "Nothing to show for this year yet.",
  storyRole: "story",

  competition: {
    cup: "World Cup",
    league: "Premier League",
  } satisfies Record<CompetitionKind, string>,

  titles: {
    opener: "The year in picks",
    "bottom-line": "The bottom line",
    race: "The race",
    sharp: "How sharp",
    signature: "Your signature",
    bot: "You vs the bot",
    "called-it": "Called it",
    teams: "Teams",
    heartbreak: "Heartbreak",
    rivals: "The other two",
    habits: "Habits",
    awards: "The awards",
  } satisfies Record<WrappedCardKey, string>,

  // 1 · opener
  opener: {
    headline: (name: string, year: number) => `${name}, this was your ${year}.`,
    sub: (leagueName: string, competitions: number) =>
      competitions > 1
        ? `${leagueName}. A World Cup and a Premier League season, one rupee ledger.`
        : `${leagueName}. One competition, one rupee ledger.`,
    exacts: "scorelines called exactly",
    picks: "picks made",
    fixtures: "fixtures covered",
    rounds: "rounds entered",
    goals: "goals predicted",
    bracket: (correct: number, total: number) => `Bracket: ${correct} of ${total} knockout calls right.`,
    champion: (name: string) => `You had ${name} lifting the trophy.`,
  },

  // 2 · bottom line
  bottomLine: {
    headline: (net: number) =>
      net > 0 ? "You finished the year up." : net < 0 ? "You finished the year down." : "You finished the year level.",
    rank: (rank: number, count: number) => `${ordinalCopy(rank)} of ${count} on money`,
    rounds: (n: number) => `${n} ${s(n, "round", "rounds")}`,
    bestMonth: "Best month",
    worstMonth: "Worst month",
    barsLabel: "Net by month",
    barsAria: (summary: string) => `Net by month: ${summary}`,
  },

  // 3 · race
  race: {
    headline: (days: number) => (days > 0 ? `${days} ${s(days, "day", "days")} on top of the league.` : "Not a single day on top."),
    leadChanges: (n: number) => `${n} ${s(n, "change", "changes")} of lead all year`,
    lastChange: "Last change of lead",
    leadChangesLabel: "Changes of lead",
    noChange: "The lead never changed hands.",
    leaderNow: (name: string) => `${name} led at the freeze.`,
    youLeadNow: "You led at the freeze.",
    tiedNow: "Level at the top at the freeze.",
    daysOnTop: (name: string, days: number) => `${name}: ${days} ${s(days, "day", "days")} on top`,
    chartAria: (summary: string) => `Running net through the year. ${summary}`,
    leadChangeMark: "Lead change",
  },

  // 4 · sharp
  sharp: {
    headline: (ppp: string) => `${ppp} points per pick.`,
    sub: "3 for the exact score, 1 for the right result. One measure across both competitions.",
    resultRate: "Right result",
    exactRate: "Exact score",
    ppp: "Points per pick",
    compareHead: "Points per pick, all three",
    formHead: "Month by month",
    formAria: (summary: string) => `Points per pick by month. ${summary}`,
    selfLabel: (kind: CompetitionKind) => (kind === "cup" ? "World Cup you" : "Premier League you"),
    selfValue: (ppp: string, graded: number) => `${ppp} a pick over ${graded}`,
    selfLine: (kind: CompetitionKind, graded: number) => `${kind === "cup" ? "World Cup you" : "Premier League you"} · ${graded} picks`,
    selfVerdict: (cup: number, league: number) =>
      Math.abs(cup - league) < 0.05 ? "Same picker in both." : cup > league ? "Sharper in the summer." : "Sharper once the league started.",
  },

  // 5 · signature
  signature: {
    headline: (score: string, n: number) => `${score}, ${n} ${s(n, "time", "times")}.`,
    sub: (hits: number) =>
      hits > 0
        ? `Your most-called scoreline. It landed ${hits} ${s(hits, "time", "times")}.`
        : "Your most-called scoreline. It never landed.",
    gridHead: "Every scoreline you called",
    gridHome: "Home goals",
    gridAway: "Away goals",
    gridCell: (score: string, n: number) => `${score}: ${n} ${s(n, "call", "calls")}`,
    gridOutside: (n: number) => `${n} ${s(n, "call", "calls")} with four goals or more on one side`,
    drawsCalled: "Draws called",
    drawsHappened: "Draws that happened",
    goals: "Goals a game",
    goalsValue: (pred: string, real: string) => `you ${pred} · real ${real}`,
    optimist: "An optimist about goals.",
    pessimist: "A pessimist about goals.",
    realist: "A realist about goals.",
    oneGoalAway: "Picks one goal from exact",
  },

  // 6 · bot
  bot: {
    explainer: "The bot always picks the model’s likeliest score.",
    headline: (margin: number) =>
      margin > 0
        ? `You beat the bot by ${margin} ${s(margin, "point", "points")}.`
        : margin < 0
          ? `The bot beat you by ${-margin} ${s(-margin, "point", "points")}.`
          : "Dead level with the bot.",
    bot: "Bot",
    points: (n: number) => `${n} pts`,
    fixtures: (n: number) => `Over ${n} fixtures with pre-match odds`,
    favourite: (pct: string) => `Sided with the favourite ${pct} of the time.`,
    against: (pct: string, n: number) => `Against it: right ${pct} of ${n}.`,
    boldness: (pct: string) => `Your average pick had a ${pct} chance.`,
    roomBest: (name: string) => `Best in the room against the bot: ${name}.`,
    roomBestYou: "Nobody in the room beat it by more.",
  },

  // 7 · called it
  calledIt: {
    head: "Best upset called",
    fixture: (home: string, ftHome: number, ftAway: number, away: string) => `${home} ${ftHome}–${ftAway} ${away}`,
    probability: "the pre-match chance of that result",
    pick: (score: string, exact: boolean) => (exact ? `Your pick: ${score}. Exactly.` : `Your pick: ${score}.`),
    upsets: "Upsets called in all",
    shockHead: "The room’s shock",
    shockLine: (pct: string, pickers: number, count: number) =>
      pickers > 0 ? `${pct} pre-match. ${pickers} of ${count} saw it coming.` : `${pct} pre-match. Nobody saw it coming.`,
    noUpset: "No upset called this year.",
  },

  // 8 · teams
  teams: {
    headline: (name: string) => `You read ${name} best.`,
    headlineFallback: "The teams that shaped it.",
    bestRead: "Best read",
    worstRead: "Worst read",
    readValue: (ppp: string, n: number) => `${ppp} a pick over ${n}`,
    blindFaith: "Blind faith",
    blindFaithValue: (picked: number, won: number) => `Picked to win ${picked} times. Won ${won}.`,
    neverBelieved: "Never believed",
    neverBelievedValue: (n: number) => `Won ${n} ${s(n, "time", "times")} you said they wouldn’t.`,
    moneyNation: "Money team",
    moneyNationValue: (amount: string, n: number) => `${amount} over ${n} ${s(n, "round", "rounds")}`,
    clubBias: (own: boolean) => (own ? "Your club" : "Club bias"),
    clubBiasValue: (pred: string, actual: string) => `You gave them ${pred} points a game. They took ${actual}.`,
    clubBiasSplit: (club: string, elsewhere: string) => `${club} a pick on them, ${elsewhere} elsewhere.`,
  },

  // 9 · heartbreak
  heartbreak: {
    headline: (n: number) => `${n} ${s(n, "time", "times")} spot on at half-time.`,
    sub: (eligible: number) => `Your exact score at the break, then the second half happened. Out of ${eligible} picks with a half-time score.`,
    headlineFallback: "The ones that got away.",
    example: (fixture: string, pick: string, final: string) => `${fixture}: you had ${pick}, it finished ${final}.`,
    latestHead: "Latest heartbreak",
    latest: (scorer: string | null) => (scorer ? `${scorer} scored it. It cost you the call.` : "A late goal. It cost you the call."),
    yourPick: (fixture: string, pick: string) => `${fixture} · you had ${pick}`,
    savedHead: "Saved by the bell",
    saved: (scorer: string | null, minute: number, exact: boolean) =>
      `${scorer ?? "A late goal"}, ${minute}′, for the ${exact ? "exact score" : "right result"}.`,
  },

  // 10 · rivals
  rivals: {
    headline: "Three of you. One ledger.",
    flowsHead: "Who funded whom",
    flow: (from: string, to: string, amount: string) => `${from} paid ${to} ${amount}`,
    flowsAria: (summary: string) => `Money between the three of you over the year. ${summary}`,
    netWithYou: "Net with you",
    sameResult: "Same result",
    sameScore: "Same score",
    monthsWon: "Months won",
    monthsWonValue: (you: number, them: number) => `${you}–${them}`,
    onlyRight: "Calls only you got right",
    onlyWrong: "Calls only you got wrong",
    soleWinner: (amount: string) => `${amount} from World Cup matches you won alone`,
  },

  // 11 · habits
  habits: {
    headline: {
      early: "You pick days ahead.",
      sameDay: "You pick on the day.",
      lastHour: "You pick in the last hour.",
      lastMinute: "You pick at the whistle.",
    } satisfies Record<DeadlineBucket, string>,
    headlineFallback: "How you went about it.",
    bucket: {
      early: "Planner",
      sameDay: "Same-day",
      lastHour: "Last hour",
      lastMinute: "Last minute",
    } satisfies Record<DeadlineBucket, string>,
    median: (duration: string) => `Median last save: ${duration} before lock`,
    bodyClockHead: "Body clock",
    bodyClockPeak: (hour: string) => `Most picks saved around ${hour}`,
    bodyClockAria: (summary: string) => `Picks saved by hour of day. ${summary}`,
    attendance: (comp: string) => `${comp} rounds entered`,
    attendanceValue: (entered: number, available: number) => `${entered} of ${available}`,
    secondGuesser: "World Cup picks changed after saving",
    bestSlot: "Best kick-off slot",
    bestSlotValue: (slot: string, ppp: string) => `${slot} · ${ppp}`,
    bands: {
      lateNight: "Late night",
      morning: "Morning",
      afternoon: "Afternoon",
      evening: "Evening",
      night: "Night",
    } as Record<string, string>,
    weekday: (i: number) => WEEKDAYS[i] ?? "",
  },

  // 12 · awards
  awards: {
    headline: (n: number) => (n > 0 ? `${n} ${s(n, "title", "titles")} to your name.` : "No titles this year."),
    headlineNoAwards: "The final table.",
    names: {
      oracle: "The Oracle",
      maverick: "The Maverick",
      banker: "The Banker",
      lastMinute: "Last-Minute Merchant",
      heartbreaker: "The Heartbreaker",
      botBeater: "Bot Beater",
    } satisfies Record<WrappedAwardKey, string>,
    value: (key: WrappedAwardKey, v: number) => {
      switch (key) {
        case "oracle":
          return `${v} exact ${s(v, "score", "scores")}`;
        case "maverick":
          return `${v} right ${s(v, "call", "calls")} against the room`;
        case "banker":
          return `${wrappedFmt.signedPct(v)} return on stakes`;
        case "lastMinute":
          return `${wrappedFmt.duration(v)} before lock, median`;
        case "heartbreaker":
          return `${v} exact at half-time, not at full time`;
        case "botBeater":
          return `+${v} on the bot`;
      }
    },
    yours: "Yours",
    byMoney: "By money",
    byPoints: "By points",
    points: (n: number) => `${n} pts`,
    luck: (pointsRank: number, netRank: number) =>
      netRank < pointsRank
        ? "Your money ran ahead of your picks. Some of that was luck."
        : netRank > pointsRank
          ? "Your picks deserved more money than they made."
          : "Money and picks agreed on you.",
  },
} as const;

// ── the full stats page ─────────────────────────────────────────────────────────────────────

export const WRAPPED_STATS_COPY = {
  title: (year: number) => `${year} in full`,
  sub: (leagueName: string) => `${leagueName} · every number from the year`,
  member: "Member",
  competition: "Competition",
  month: "Month",
  all: "All",
  allCompetitions: "All",
  filterNote: (comp: CompetitionFilter, month: string | null) => {
    const c = comp === "all" ? "Both competitions" : WRAPPED_COPY.competition[comp];
    return month ? `${c} · ${wrappedFmt.monthLong(month)}` : `${c} · the whole year`;
  },
  wholeYear: "whole year",
  noData: "No picks under this filter.",
  thin: "Too few picks",
  sections: {
    arc: "Arc of the year",
    dna: "Prediction DNA",
    odds: "Against the odds",
    teams: "Teams",
    room: "The three of you",
    drama: "Drama",
    money: "Money",
    habits: "Habits",
  },
  tiles: {
    picks: "Picks",
    points: "Points",
    ppp: "Points per pick",
    resultRate: "Right result",
    exactRate: "Exact score",
    exacts: "Exact scores",
    goals: "Goals, you vs real",
    goalsValue: (pred: number, real: number) => `${pred} · ${real}`,
    rounds: "Rounds",
    net: "Net",
  },
  charts: {
    form: "Points per pick by month",
    net: "Net by month",
    race: "The race",
    fingerprint: "Scoreline fingerprint",
    fingerprintNote: "Darker means called more often. A ring marks a scoreline you hit at least once.",
    bodyClock: "Body clock",
    agreement: "How often you agreed",
    agreementNote: "Same result on shared fixtures. Same exact score below it.",
    triangle: "Who funded whom",
    hours: (from: string, to: string) => `${from} to ${to}`,
  },
  cards: {
    highs: "Highs and lows",
    runs: "Runs",
    selves: "World Cup you vs Premier League you",
    scorelines: "Scorelines",
    tendencies: "Tendencies",
    model: "The model and the favourite",
    upsets: "Upsets",
    botRoom: "Margin over the bot, all three",
    reads: "Reads",
    loyalties: "Loyalties",
    headToHead: "Head to head",
    solo: "Solo calls and photo finishes",
    late: "Late goals",
    gameType: "By type of game",
    ledger: "Ledger",
    pots: "Pots and payments",
    clock: "Deadlines and attendance",
  },
  arc: {
    peak: "Peak",
    trough: "Trough",
    comeback: "Biggest comeback",
    comebackValue: (gain: string, from: string, to: string) => `${gain}, ${from} to ${to}`,
    daysOnTop: "Days on top",
    resultStreak: "Longest right-result run",
    drought: "Longest run without a point",
    exactGap: "Longest wait for an exact",
    roundsWon: "Most rounds won in a row",
    run: (n: number, from: string, to: string) => `${n} · ${from} to ${to}`,
    halves: "First half vs second half",
    halvesValue: (first: string, second: string) => `${first} → ${second} a pick`,
  },
  dna: {
    mostCalled: "Most-called scoreline",
    mostCalledValue: (score: string, n: number, hits: number) => `${score} · ${n} calls, ${hits} hit`,
    wasted: "Wasted favourite",
    wastedValue: (score: string, n: number, hits: number) => `${score} · ${n} calls, ${hits} hit`,
    bestReturning: "Best-returning scoreline",
    bestReturningValue: (score: string, ppc: string) => `${score} · ${ppc} pts a call`,
    range: "Different scorelines called",
    drawCourage: "Draws called vs happened",
    homeLean: "Home · draw · away, you vs real",
    triple: (h: string, d: string, a: string) => `${h} · ${d} · ${a}`,
    cleanSheets: "Clean sheets that held",
    cleanSheetsValue: (held: number, sides: number) => `${held} of ${sides}`,
    rightMargin: "Right margin, wrong score",
    oneGoalAway: "One goal from exact",
    halfRight: "Home goals right · away goals right",
    goalsByMonth: "Goals a game by month, you vs real",
  },
  odds: {
    bot: "You vs the bot",
    botValue: (you: number, bot: number, n: number) => `${you} vs ${bot} over ${n}`,
    favourite: "With the favourite",
    favouriteValue: (rate: string, hit: string) => `${rate} of picks · right ${hit}`,
    against: "Against the favourite",
    againstValue: (n: number, hit: string) => `${n} picks · right ${hit}`,
    boldness: "Average chance of your pick",
    bestUpset: "Best upset called",
    upsetValue: (fixture: string, pct: string) => `${fixture} · ${pct}`,
    upsets: "Upsets called",
    robbed: "Robbed by finishing",
    robbedValue: (n: number, eligible: number) => `${n} of ${eligible} where xG agreed with you`,
    shock: "The room’s shock",
  },
  teams: {
    bestRead: "Best read",
    worstRead: "Worst read",
    blindFaith: "Blind faith",
    neverBelieved: "Never believed",
    moneyNation: "Money team",
    clubBias: "Club bias",
  },
  room: {
    soloRight: "Only you right",
    soloWrong: "Only you wrong",
    soleWinner: "World Cup matches won alone",
    consensus: "When all three agreed",
    consensusValue: (correct: number, n: number) => `right ${correct} of ${n}`,
    h2h: "Head-to-head months",
    photoFinishes: "Photo finishes",
    photoValue: (tiebreak: number, split: number, onePoint: number) =>
      `${tiebreak} on tiebreak · ${split} split · ${onePoint} by one point`,
  },
  drama: {
    rightAtHalfTime: "Exact at half-time, not at full time",
    rightAtHalfTimeValue: (n: number, eligible: number) => `${n} of ${eligible}`,
    latest: "Latest heartbreak",
    saved: "Saved by the bell",
    moment: (scorer: string | null, minute: number, fixture: string) => `${scorer ?? "A goal"} ${minute}′ · ${fixture}`,
    ninety: "Picks decided after 90 minutes",
    fest: "Goal-fests (4+)",
    bore: "Tight games (1 or fewer)",
    rateValue: (ppp: string, n: number) => `${ppp} a pick over ${n}`,
  },
  money: {
    staked: "Staked",
    returnOnStake: "Return on stakes",
    bestRound: "Best round",
    worstRound: "Worst round",
    pots: "Gameweek pots won",
    potsValue: (won: number, entered: number) => `${won} of ${entered}`,
    biggestPot: "Biggest pot won",
    gameweek: (n: number) => `GW${n}`,
    paid: "Paid out",
    received: "Received",
    settleValue: (amount: string, n: number) => `${amount} in ${n} ${s(n, "payment", "payments")}`,
    confirm: "Median time to confirm",
    hours: (h: number) => `${h < 10 ? h.toFixed(1) : Math.round(h)} h`,
  },
  habits: {
    deadline: "Deadline personality",
    deadlineValue: (bucket: string, duration: string) => `${bucket} · median ${duration} before lock`,
    attendance: "Attendance",
    longestRun: "Longest run of rounds entered",
    secondGuesser: "Second-guesser",
    secondGuesserValue: (changed: number, n: number) => `${changed} of ${n} World Cup picks changed`,
    byBand: "Points per pick by kick-off slot",
    byWeekday: "Points per pick by weekday",
  },
} as const;

// ── entry points ────────────────────────────────────────────────────────────────────────────

type HighlightCopy = { [K in TeaserHighlight["key"]]: (v: Extract<TeaserHighlight, { key: K }>["value"]) => string };

const TEASER_TITLE: Record<WrappedAwardKey, string> = {
  oracle: "Oracle of the year",
  maverick: "Maverick of the year",
  banker: "Best return of the year",
  lastMinute: "Last-minute merchant",
  heartbreaker: "Heartbreaker of the year",
  botBeater: "Bot Beater of the year",
};

const ENTRY_HIGHLIGHTS: HighlightCopy = {
  net: ({ inr: amount }) => `${inr(amount)} on the year`,
  rankMoney: () => "1st on money",
  rankPoints: () => "1st on points",
  titles: ({ count }) => `${count} titles won`,
  title: ({ award }) => TEASER_TITLE[award],
  exacts: ({ count }) => `${count} exact ${s(count, "score", "scores")}`,
  exactRate: ({ rate }) => `Exact ${wrappedFmt.pct(rate)} of the time`,
  points: ({ count }) => `${count} ${s(count, "point", "points")}`,
  streak: ({ count }) => `${count} right in a row`,
  daysOnTop: ({ count }) => `${count} ${s(count, "day", "days")} on top`,
  pots: ({ count }) => `${count} ${s(count, "pot", "pots")} won`,
  biggestPot: ({ inr: amount }) => `Took a ${wrappedFmt.amount(amount)} pot`,
  bestRound: ({ inr: amount }) => `${inr(amount)} in one round`,
  bestMonth: ({ inr: amount, month }) => `${inr(amount)} in ${MONTHS_LONG[Number(month.slice(5, 7)) - 1] ?? month}`,
  upsets: ({ count }) => `${count} ${s(count, "upset", "upsets")} called`,
  bot: ({ margin }) => `Beat the bot by ${margin}`,
  solo: ({ count }) => `${count} ${s(count, "call", "calls")} nobody else got`,
  bestRead: ({ team }) => `Read ${team} best`,
  picks: ({ count }) => `${count} ${s(count, "pick", "picks")} made`,
  fixtures: ({ count }) => `${count} ${s(count, "match", "matches")} called`,
  rounds: ({ count }) => `${count} ${s(count, "round", "rounds")} played`,
};

type HeroCopy = { [K in TeaserHighlight["key"]]: (v: Extract<TeaserHighlight, { key: K }>["value"]) => { figure: string; label: string } };

/** The hero: one big figure and a short label under it. Only ever a happy number. */
const ENTRY_HERO: HeroCopy = {
  net: ({ inr: amount }) => ({ figure: inr(amount), label: "up on the year" }),
  rankMoney: ({ of }) => ({ figure: "1st", label: `on money, of ${of}` }),
  rankPoints: ({ of }) => ({ figure: "1st", label: `on points, of ${of}` }),
  titles: ({ count }) => ({ figure: String(count), label: "titles won" }),
  title: ({ award }) => ({ figure: "1", label: TEASER_TITLE[award] }),
  exacts: ({ count }) => ({ figure: String(count), label: `exact ${s(count, "score", "scores")} called` }),
  exactRate: ({ rate }) => ({ figure: wrappedFmt.pct(rate), label: "of your calls exact" }),
  points: ({ count }) => ({ figure: String(count), label: s(count, "point", "points") }),
  streak: ({ count }) => ({ figure: String(count), label: "results right in a row" }),
  daysOnTop: ({ count }) => ({ figure: String(count), label: `${s(count, "day", "days")} top of the league` }),
  pots: ({ count }) => ({ figure: String(count), label: `${s(count, "pot", "pots")} won` }),
  biggestPot: ({ inr: amount }) => ({ figure: wrappedFmt.amount(amount), label: "your biggest pot" }),
  bestRound: ({ inr: amount }) => ({ figure: inr(amount), label: "your best single round" }),
  bestMonth: ({ inr: amount, month }) => ({ figure: inr(amount), label: `in ${MONTHS_LONG[Number(month.slice(5, 7)) - 1] ?? month}, your best month` }),
  upsets: ({ count }) => ({ figure: String(count), label: `${s(count, "upset", "upsets")} called` }),
  bot: ({ margin }) => ({ figure: `+${margin}`, label: "points ahead of the bot" }),
  solo: ({ count }) => ({ figure: String(count), label: `${s(count, "call", "calls")} nobody else got` }),
  bestRead: ({ team }) => ({ figure: team, label: "your best-read team" }),
  picks: ({ count }) => ({ figure: String(count), label: `${s(count, "pick", "picks")} made` }),
  fixtures: ({ count }) => ({ figure: String(count), label: `${s(count, "match", "matches")} called` }),
  rounds: ({ count }) => ({ figure: String(count), label: `${s(count, "round", "rounds")} played` }),
};

export const WRAPPED_ENTRY_COPY = {
  // The league-home teaser card (components/wrapped/entry/WrappedTeaserCard.tsx). The card
  // renders the first headline; the others are alternates to swap in. The sub lines are the
  // fallback when the viewer has no highlights to show.
  kicker: (league: string, year: number) => `${league} · ${year} Wrapped`,
  cards: (n: number) => `${n} ${s(n, "card", "cards")}`,
  headlines: [
    "Your year in one number:",
    "The number you'll want to bring up:",
    "Your best one, to start:",
  ],
  subs: [
    "Who read the room. Who paid for it. Who called the 1–0 nobody else saw.",
    "Who was right, who was early, and who funded the whole thing.",
    "The calls, the near misses, the late goals and the bill at the end.",
  ],
  /** The widest plausible hero figure, rendered invisibly to reserve its width. */
  heroReserve: "+₹1,00,000",
  highlights: ENTRY_HIGHLIGHTS,
  highlight: (h: TeaserHighlight) => (ENTRY_HIGHLIGHTS[h.key] as (v: TeaserHighlight["value"]) => string)(h.value),
  heroes: ENTRY_HERO,
  hero: (h: TeaserHighlight) => (ENTRY_HERO[h.key] as (v: TeaserHighlight["value"]) => { figure: string; label: string })(h.value),
  cta: "Reveal it",
  /** The card is one link; this is its accessible name (the hero and chips, never a loss). */
  linkLabel: (league: string, year: number, stats: string[], cards: number) =>
    `Your ${year} Wrapped for ${league}${stats.length ? `: ${stats.join(", ")}` : ""}. ${cards} ${s(cards, "card", "cards")}.`,
  // the dev preview (app/dev/wrapped/entry)
  devCompetition: "Premier League 2026/27",
} as const;
