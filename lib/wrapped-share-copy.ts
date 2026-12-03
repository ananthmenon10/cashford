// Cashford Wrapped — copy home for the share IMAGES (lib/wrapped-share.ts builds the models,
// lib/wrapped-share-image.tsx draws them). Plain object + small template functions, the same
// convention as lib/analytics-copy.ts. Amounts are never baked in here: rupees are formatted by
// the model (formatInr, identical output to components/ui `inr`) and passed in as strings.
// House rule: no bet/wager/gamble/punt, no emoji.

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const WRAPPED_SHARE_COPY = {
  wordmark: (year: number) => `Cashford Wrapped ${year}`,
  footer: "cashford.vercel.app",
  index: (n: number, total: number) => `${String(n).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const,
  monthsLong: [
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
  ] as const,
  dayMonth: (day: number, month: string) => `${day} ${month}`,
  competitionShort: { cup: "World Cup", league: "Premier League" } as const,
  ordinal: (n: number) => {
    const mod100 = n % 100;
    const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
    return `${n}${suffix}`;
  },
  rankOf: (rank: string, of: number) => `${rank} of ${of}`,
  percent: (pct: number) => `${pct}%`,
  you: "You",

  opener: {
    kicker: "Your year in picks",
    caption: "scorelines called",
    fixtures: "Fixtures covered",
    rounds: "Rounds entered",
    goals: "Goals predicted",
    span: (from: string, to: string) => (from === to ? `${from}, all in one league table.` : `From ${from} to ${to}, one running ledger.`),
    competitions: (names: string) => `${names}.`,
    bracket: (team: string) => `Bracket champion pick: ${team}.`,
    chart: "Picks per month",
  },

  bottomLine: {
    kicker: "The bottom line",
    caption: "net for the year",
    roundsCaption: (rounds: number) => `across ${rounds} ${plural(rounds, "round", "rounds")}`,
    best: (month: string, amount: string) => `Best month: ${month}, ${amount}.`,
    worst: (month: string, amount: string) => `Toughest month: ${month}, ${amount}.`,
    chart: "Net by month",
  },

  race: {
    kicker: "The race",
    caption: (days: number) => `${plural(days, "day", "days")} on top of the table`,
    leadChanges: "Lead changes",
    finish: "Finish on money",
    peak: "Peak",
    changes: (n: number) =>
      n === 0 ? "The lead never changed hands." : `The lead changed hands ${n} ${plural(n, "time", "times")}.`,
    lastChange: (date: string) => `Last change at the top: ${date}.`,
    chart: "Running net, round by round",
  },

  sharp: {
    kicker: "How sharp",
    caption: "of results called right",
    exact: "Exact scores",
    perPick: "Points per pick",
    rank: "Rank on points",
    exactLine: (pct: string, exacts: number) => `Exact scoreline on ${pct} of picks, ${exacts} in all.`,
    compare: "Points per pick, the whole league",
    monthly: "Your points per pick by month",
  },

  signature: {
    kicker: "Your signature",
    caption: "the scoreline you called most",
    called: "Times called",
    hits: "Landed exactly",
    draws: "Draw picks",
    optimism: (predicted: string, scored: string) => `You predicted ${predicted} goals a game. ${scored} arrived.`,
    drawLine: (picked: string, actual: string) => `Draws called on ${picked} of picks; ${actual} finished level.`,
    chartGoals: "Goals per game",
    predicted: "Predicted",
    scored: "Scored",
    chartDraws: "Draws",
    drawsPicked: "Picked",
    drawsHappened: "Happened",
  },

  bot: {
    kicker: "You vs the bot",
    bot: "The bot",
    caption: (fixtures: number) => `points over the same ${fixtures} ${plural(fixtures, "fixture", "fixtures")}`,
    explain: "The bot always picks the model's likeliest score.",
    won: (margin: number) => `You beat the bot by ${margin} ${plural(margin, "point", "points")}.`,
    lost: (margin: number) => `The bot beat you by ${margin} ${plural(margin, "point", "points")}.`,
    level: "You and the bot finished level.",
    margin: "Margin",
    chart: "Everyone vs the bot",
  },

  calledIt: {
    kicker: "Called it",
    caption: "your best upset call",
    homeWin: (team: string) => `${team} win`,
    awayWin: (team: string) => `${team} win`,
    draw: "The draw",
    chance: "Model chance",
    yourPick: "Your pick",
    upsets: "Upsets called",
    context: (competition: string, date: string) => `${competition}, ${date}.`,
    pickLine: (outcome: string, pct: string) => `${outcome}: the model gave it ${pct}.`,
  },

  teams: {
    kicker: "Your teams",
    best: "Best read",
    worst: "Worst read",
    perPick: (ppp: string) => `${ppp} pts a pick`,
    blindFaith: "Blind faith",
    faith: (won: number, picked: number) => `${won} of ${picked}`,
    faithLine: (team: string, won: number, picked: number) =>
      `Backed ${team} to win ${picked} ${plural(picked, "time", "times")}; they won ${won}.`,
    clubLine: (team: string, predicted: string, actual: string) =>
      `${team}: you expected ${predicted} pts a match, they took ${actual}.`,
    chart: (team: string) => `Points per pick: ${team} games vs the rest`,
    elsewhere: "Everything else",
  },

  heartbreak: {
    kicker: "Heartbreak",
    caption: "the latest goal that broke a pick",
    halfTimeCaption: (eligible: number) => `picks right at half time, wrong at full time (of ${eligible})`,
    halfTime: "Right at half time",
    scorer: (scorer: string, team: string) => `${scorer} scored for ${team}.`,
    teamScored: (team: string) => `${team} scored.`,
    yourPick: (pick: string) => `Your pick was ${pick}.`,
    chart: "When it went wrong",
    minute: (m: number) => `${m}'`,
  },

  rivals: {
    kicker: "Your rivals",
    caption: "money between the three of you",
    agree: (name: string) => `Agree with ${name}`,
    edge: (name: string, amount: string) => `${name} up ${amount}`,
    even: "Square",
    agreeLine: (name: string, pct: string) => `Same result as ${name} on ${pct} of shared fixtures.`,
    closest: (name: string) => `Most in sync with ${name}.`,
  },

  habits: {
    kicker: "Your habits",
    bucket: {
      early: "Early bird",
      sameDay: "Same-day planner",
      lastHour: "Last-hour closer",
      lastMinute: "Last-minute artist",
    },
    caption: (gap: string) => `median pick ${gap} before lock`,
    median: "Before lock",
    peak: "Peak hour",
    attendance: "Attendance",
    peakLine: (hour: string) => `Most picks went in around ${hour}.`,
    attendanceLine: (entered: number, available: number) => `Entered ${entered} of ${available} ${plural(available, "round", "rounds")}.`,
    chart: "Picks by hour of day",
    duration: (d: number, h: number, m: number) => (d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`),
    hour: (h: number) => (h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`),
    hourTicks: ["12a", "6a", "12p", "6p"] as const,
  },

  awards: {
    kicker: "Awards night",
    caption: (n: number) => (n === 0 ? "no title this year, next season is open" : `${n} ${plural(n, "title", "titles")} this year`),
    none: "Next season",
    names: {
      oracle: "The Oracle",
      maverick: "The Maverick",
      banker: "The Banker",
      lastMinute: "Last-Minute Artist",
      heartbreaker: "The Heartbreaker",
      botBeater: "Bot Beater",
    },
    detail: {
      oracle: (n: number) => `${n} exact ${plural(n, "score", "scores")}`,
      maverick: (n: number) => `${n} against-the-room ${plural(n, "hit", "hits")}`,
      banker: (pct: string) => `${pct} return on stakes`,
      lastMinute: (gap: string) => `median ${gap} before lock`,
      heartbreaker: (n: number) => `${n} right at half time`,
      botBeater: (margin: string) => `${margin} vs the bot`,
    },
    finish: (money: string, points: string) => `${money} on money, ${points} on points.`,
    chart: "Final table",
    head: ["Member", "Net", "Pts"] as const,
  },
} as const;
