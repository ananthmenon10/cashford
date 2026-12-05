// Deterministic synthetic WrappedInput for Cashford Wrapped — the year the UI team renders from
// (buildWrapped(WRAPPED_INPUT_SAMPLE)) and the invariant tests run over.
//
// Three members, the full 104-match World Cup (June 11 – July 19 2026, knockouts incl. ties that
// went beyond 90), 14 Premier League gameweeks of 10 fixtures (Aug 21 → Dec 2), odds on most
// fixtures, xG and goal timelines only on league fixtures (some missing), one member who skipped
// some rounds, a voided cup contest, a postponed league fixture, transfers that reconcile exactly
// with round nets, a few confirmed payments, clubs set. Seeded PRNG — no Math.random.

import type {
  WrappedBracket,
  WrappedFixture,
  WrappedGoal,
  WrappedInput,
  WrappedOutcome,
  WrappedPayment,
  WrappedPick,
  WrappedRound,
  WrappedRoundResult,
  WrappedTransfer,
} from "./wrapped-input";

// ── PRNG ────────────────────────────────────────────────────────────────────────────────────

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

function poisson(rng: Rng, lambda: number): number {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rng(); } while (p > L && k < 12);
  return Math.min(k - 1, 6);
}

function shuffle<T>(rng: Rng, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pmf = (l: number, k: number) => { let f = 1; for (let i = 2; i <= k; i++) f *= i; return (Math.exp(-l) * l ** k) / f; };

function modelFor(lh: number, la: number) {
  let pHome = 0, pDraw = 0, pAway = 0, top = { home: 0, away: 0 }, topP = -1;
  for (let h = 0; h <= 8; h++) for (let a = 0; a <= 8; a++) {
    const p = pmf(lh, h) * pmf(la, a);
    if (h > a) pHome += p; else if (h < a) pAway += p; else pDraw += p;
    if (p > topP) { topP = p; top = { home: h, away: a }; }
  }
  const s = pHome + pDraw + pAway;
  const r = (x: number) => Math.round((x / s) * 1000) / 1000;
  return { model: { pHome: r(pHome), pDraw: r(pDraw), pAway: r(pAway) }, top };
}

const sign = (h: number, a: number): WrappedOutcome => (h > a ? "home" : h < a ? "away" : "draw");

// ── Cast ────────────────────────────────────────────────────────────────────────────────────

export const WRAPPED_MEMBERS = [
  { userId: "user-a", name: "Asha", clubTeamId: "pl-ars" },
  { userId: "user-b", name: "Bharat", clubTeamId: "pl-liv" },
  { userId: "user-c", name: "Chitra", clubTeamId: "pl-mci" },
] as const;

type Style = { exact: number; result: number; bias: number; minutesBefore: [number, number]; secondGuess: number };

const STYLES: Record<string, Style> = {
  "user-a": { exact: 0.07, result: 0.24, bias: 1.0, minutesBefore: [300, 4000], secondGuess: 0.15 },
  "user-b": { exact: 0.05, result: 0.28, bias: 1.3, minutesBefore: [1, 75], secondGuess: 0.45 },
  "user-c": { exact: 0.06, result: 0.2, bias: 0.85, minutesBefore: [30, 900], secondGuess: 0.25 },
};

const NATIONS: [string, string][] = [
  ["Argentina", "ARG"], ["Brazil", "BRA"], ["France", "FRA"], ["England", "ENG"], ["Spain", "ESP"], ["Germany", "GER"],
  ["Portugal", "POR"], ["Netherlands", "NED"], ["Belgium", "BEL"], ["Croatia", "CRO"], ["Uruguay", "URU"], ["Colombia", "COL"],
  ["Mexico", "MEX"], ["United States", "USA"], ["Canada", "CAN"], ["Japan", "JPN"], ["South Korea", "KOR"], ["Morocco", "MAR"],
  ["Senegal", "SEN"], ["Switzerland", "SUI"], ["Denmark", "DEN"], ["Austria", "AUT"], ["Ecuador", "ECU"], ["Australia", "AUS"],
  ["Iran", "IRN"], ["Norway", "NOR"], ["Egypt", "EGY"], ["Ivory Coast", "CIV"], ["Algeria", "ALG"], ["Tunisia", "TUN"],
  ["Paraguay", "PAR"], ["Scotland", "SCO"], ["Ghana", "GHA"], ["Saudi Arabia", "KSA"], ["Qatar", "QAT"], ["Panama", "PAN"],
  ["Jordan", "JOR"], ["Uzbekistan", "UZB"], ["New Zealand", "NZL"], ["Cape Verde", "CPV"], ["South Africa", "RSA"], ["Haiti", "HAI"],
  ["Curacao", "CUW"], ["Turkey", "TUR"], ["Italy", "ITA"], ["Poland", "POL"], ["Sweden", "SWE"], ["Ukraine", "UKR"],
];

const CLUBS: [string, string, string][] = [
  ["pl-ars", "Arsenal", "ARS"], ["pl-liv", "Liverpool", "LIV"], ["pl-mci", "Manchester City", "MCI"], ["pl-che", "Chelsea", "CHE"],
  ["pl-avl", "Aston Villa", "AVL"], ["pl-new", "Newcastle", "NEW"], ["pl-tot", "Tottenham", "TOT"], ["pl-mun", "Manchester United", "MUN"],
  ["pl-bha", "Brighton", "BHA"], ["pl-nfo", "Nottingham Forest", "NFO"], ["pl-bou", "Bournemouth", "BOU"], ["pl-bre", "Brentford", "BRE"],
  ["pl-ful", "Fulham", "FUL"], ["pl-cry", "Crystal Palace", "CRY"], ["pl-eve", "Everton", "EVE"], ["pl-whu", "West Ham", "WHU"],
  ["pl-wol", "Wolves", "WOL"], ["pl-lee", "Leeds", "LEE"], ["pl-bur", "Burnley", "BUR"], ["pl-sun", "Sunderland", "SUN"],
];

const SCORERS = ["Silva", "Kane", "Mbappe", "Salah", "Haaland", "Saka", "Palmer", "Watkins", "Isak", "Son", "Fernandes", "Rice", "Gordon", "Wood", "Mateta"];

type Team = { id: string; name: string; short: string; rating: number };

// ── Builders ────────────────────────────────────────────────────────────────────────────────

const iso = (ms: number) => new Date(ms).toISOString();
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

type Sim = { lh: number; la: number };

function makeFixture(
  rng: Rng,
  base: Omit<WrappedFixture, "state" | "ftHome" | "ftAway" | "htHome" | "htAway" | "wentBeyond90" | "advancer" | "model" | "modelTopScore" | "xgHome" | "xgAway" | "goals">,
  home: Team,
  away: Team,
  opts: { homeAdv: number; withXgGoals: boolean; forceDrawChance: number },
): { fixture: WrappedFixture; sim: Sim } {
  const lh = 1.15 * (home.rating / away.rating) ** 0.8 * opts.homeAdv;
  const la = 1.05 * (away.rating / home.rating) ** 0.8;
  let ftHome = poisson(rng, lh), ftAway = poisson(rng, la);
  if (base.isKnockout && ftHome !== ftAway && rng() < opts.forceDrawChance) ftAway = ftHome;
  const { model, top } = modelFor(lh, la);
  const hasModel = rng() > 0.08;
  // Half-time split and (league) goal timeline.
  const goals: WrappedGoal[] = [];
  let htHome = 0, htAway = 0;
  for (const side of ["home", "away"] as const) {
    const n = side === "home" ? ftHome : ftAway;
    for (let i = 0; i < n; i++) {
      const first = rng() < 0.45;
      if (first) side === "home" ? htHome++ : htAway++;
      const minute = first ? (rng() < 0.1 ? int(rng, 46, 47) : int(rng, 1, 45)) : rng() < 0.15 ? int(rng, 91, 97) : int(rng, 46, 90);
      goals.push({ minute, side, scorer: rng() < 0.06 ? null : SCORERS[int(rng, 0, SCORERS.length - 1)] });
    }
  }
  goals.sort((a, b) => a.minute - b.minute);
  const wentBeyond90 = base.isKnockout && ftHome === ftAway;
  const advancer: WrappedFixture["advancer"] = base.isKnockout
    ? ftHome > ftAway ? "home" : ftHome < ftAway ? "away" : rng() < model.pHome / (model.pHome + model.pAway) ? "home" : "away"
    : null;
  const hasHt = rng() > 0.05;
  const hasXg = opts.withXgGoals && rng() > 0.15;
  const hasGoals = opts.withXgGoals && rng() > 0.15;
  const xg = (l: number) => Math.round(l * (0.6 + 0.8 * rng()) * 100) / 100;
  return {
    sim: { lh, la },
    fixture: {
      ...base,
      state: "final",
      ftHome,
      ftAway,
      htHome: hasHt ? htHome : null,
      htAway: hasHt ? htAway : null,
      wentBeyond90,
      advancer,
      model: hasModel ? model : null,
      modelTopScore: hasModel ? top : null,
      xgHome: hasXg ? xg(lh) : null,
      xgAway: hasXg ? xg(la) : null,
      goals: hasGoals ? goals : null,
    },
  };
}

function makePick(rng: Rng, userId: string, f: WrappedFixture, sim: Sim, roundId: string, lockMs: number, cup: boolean): WrappedPick {
  const st = STYLES[userId];
  const sample = () => [poisson(rng, sim.lh * st.bias), poisson(rng, sim.la * st.bias)] as const;
  let [ph, pa] = sample();
  if (f.state === "final") {
    const r = rng();
    if (r < st.exact) [ph, pa] = [f.ftHome!, f.ftAway!];
    else if (r < st.exact + st.result) {
      const want = sign(f.ftHome!, f.ftAway!);
      for (let i = 0; i < 25 && sign(ph, pa) !== want; i++) [ph, pa] = sample();
    }
  }
  let outcome: WrappedOutcome | null = null;
  if (cup) {
    outcome = sign(ph, pa);
    if (f.isKnockout && outcome === "draw") {
      const right = f.advancer ?? "home";
      outcome = rng() < 0.6 ? right : right === "home" ? "away" : "home";
    }
  }
  const updatedMs = lockMs - int(rng, st.minutesBefore[0], st.minutesBefore[1]) * MIN;
  const createdMs = rng() < st.secondGuess ? updatedMs - int(rng, 5, 2000) * MIN : updatedMs - int(rng, 0, 30) * 1000;
  return {
    userId,
    fixtureId: f.fixtureId,
    roundId,
    predHome: ph,
    predAway: pa,
    outcome,
    createdAt: cup ? iso(createdMs) : null,
    updatedAt: iso(updatedMs),
    lockAt: iso(lockMs),
  };
}

/** Cup contest: correct predictors (analytics convention: knockout → advancer) split losers' stakes. */
function settleCup(picks: WrappedPick[], f: WrappedFixture, stake: number) {
  const actual = f.isKnockout ? f.advancer! : sign(f.ftHome!, f.ftAway!);
  const winners = picks.filter((p) => p.outcome === actual).map((p) => p.userId);
  const losers = picks.filter((p) => p.outcome !== actual).map((p) => p.userId);
  const results: WrappedRoundResult[] = [];
  const transfers: { from: string; to: string; amount: number }[] = [];
  const paying = winners.length > 0 && losers.length > 0;
  for (const p of picks) {
    const w = winners.includes(p.userId);
    const net = !paying ? 0 : w ? (losers.length * stake) / winners.length : -stake;
    results.push({ userId: p.userId, netInr: net, points: null, exacts: null, isWinner: net > 0 });
  }
  if (paying) for (const l of losers) for (const w of winners) transfers.push({ from: l, to: w, amount: stake / winners.length });
  return { results, transfers };
}

/** Gameweek pot: most points wins; ties → exacts → goal error → split. */
function settleGameweek(picks: WrappedPick[], fixtures: Map<string, WrappedFixture>, entrants: string[], ante: number) {
  const score = entrants.map((userId) => {
    let points = 0, exacts = 0, goalError = 0;
    for (const p of picks.filter((x) => x.userId === userId)) {
      const f = fixtures.get(p.fixtureId)!;
      if (f.state !== "final") continue;
      const exact = p.predHome === f.ftHome && p.predAway === f.ftAway;
      points += exact ? 3 : sign(p.predHome, p.predAway) === sign(f.ftHome!, f.ftAway!) ? 1 : 0;
      if (exact) exacts++;
      goalError += Math.abs(p.predHome + p.predAway - f.ftHome! - f.ftAway!);
    }
    return { userId, points, exacts, goalError };
  });
  let top = score.filter((s) => s.points === Math.max(...score.map((x) => x.points)));
  let tiebreakUsed: WrappedRound["tiebreakUsed"] = "none";
  if (top.length > 1) {
    const ex = Math.max(...top.map((x) => x.exacts));
    const byEx = top.filter((x) => x.exacts === ex);
    if (byEx.length === 1) { top = byEx; tiebreakUsed = "exacts"; }
    else {
      const ge = Math.min(...byEx.map((x) => x.goalError));
      const byGe = byEx.filter((x) => x.goalError === ge);
      if (byGe.length === 1) { top = byGe; tiebreakUsed = "goalError"; }
      else { top = byGe; tiebreakUsed = "split"; }
    }
  }
  const winners = top.map((t) => t.userId);
  const pot = ante * entrants.length;
  const results: WrappedRoundResult[] = score.map((s) => {
    const w = winners.includes(s.userId);
    return { userId: s.userId, netInr: w ? pot / winners.length - ante : -ante, points: s.points, exacts: s.exacts, isWinner: w };
  });
  const transfers: { from: string; to: string; amount: number }[] = [];
  for (const s of score) if (!winners.includes(s.userId)) for (const w of winners) transfers.push({ from: s.userId, to: w, amount: ante / winners.length });
  return { results, transfers, tiebreakUsed, pot };
}

// ── The year ────────────────────────────────────────────────────────────────────────────────

/** Chosen for a lively sample: a lead-changing race, a split pot, money rank ≠ points rank. */
export const WRAPPED_SAMPLE_SEED = 2023;

export type WrappedSampleOptions = { seed?: number };

const WC = "comp-wc";
const PL = "comp-pl";
const SLOT_HOURS = [16, 19, 22, 25]; // UTC hour offsets from the match day (25 = 01:00 next day)

const GW_STARTS = [
  "2026-08-21", "2026-08-28", "2026-09-11", "2026-09-18", "2026-09-25", "2026-10-02", "2026-10-16",
  "2026-10-23", "2026-10-30", "2026-11-06", "2026-11-20", "2026-11-24", "2026-11-27", "2026-12-01",
];
/** Hour offsets (UTC) from the gameweek start date. Weekend GW starts Friday; midweek starts Tuesday. */
const GW_WEEKEND = [19, 35.5, 38, 38, 38, 38, 40.5, 61, 63.5, 91];
const GW_MIDWEEK = [18.75, 19.5, 19.5, 19.5, 19.5, 42.75, 43.5, 43.5, 43.5, 43.5];

/** Member who skipped rounds, the cup fixtures (by index) and gameweeks they missed. */
const SKIPPER = "user-c";
const SKIPPED_CUP = new Set(Array.from({ length: 12 }, (_, i) => 30 + i));
const SKIPPED_GW = new Set([5, 9]);
const VOID_CONTEST_INDEX = 50;
const POSTPONED = { gw: 7, index: 9 };

export function makeWrappedInput(opts: WrappedSampleOptions = {}): WrappedInput {
  const rng = mulberry32(opts.seed ?? WRAPPED_SAMPLE_SEED);
  const fixtures: WrappedFixture[] = [];
  const picks: WrappedPick[] = [];
  const rounds: WrappedRound[] = [];
  const transfers: WrappedTransfer[] = [];
  const memberIds = WRAPPED_MEMBERS.map((m) => m.userId);
  const fixtureById = new Map<string, WrappedFixture>();

  const addRoundTransfers = (roundId: string, competitionId: string, ts: { from: string; to: string; amount: number }[]) => {
    for (const t of ts) transfers.push({ roundId, competitionId, fromUserId: t.from, toUserId: t.to, amountInr: t.amount });
  };

  // ── World Cup ──
  const nations: Team[] = NATIONS.map(([name, short], i) => ({ id: `wc-${short.toLowerCase()}`, name, short, rating: 2.0 - i * 0.025 + rng() * 0.3 }));
  const drawn = shuffle(rng, nations);
  const groups = Array.from({ length: 12 }, (_, g) => drawn.slice(g * 4, g * 4 + 4));
  const groupPairs: [Team, Team][] = [];
  for (const md of [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]]) {
    for (const grp of groups) {
      groupPairs.push([grp[md[0]], grp[md[1]]]);
      groupPairs.push([grp[md[2]], grp[md[3]]]);
    }
  }
  const schedule: { at: number; round: string }[] = [];
  const day0 = Date.parse("2026-06-11T00:00:00Z");
  for (let i = 0; i < 72; i++) schedule.push({ at: day0 + Math.floor(i / 4) * DAY + SLOT_HOURS[i % 4] * HOUR, round: "group" });
  const koDays: [string, string[]][] = [
    ["r32", ["2026-06-29", "2026-06-30", "2026-07-01", "2026-07-02", "2026-07-03"]],
    ["r16", ["2026-07-04", "2026-07-05", "2026-07-06", "2026-07-07"]],
    ["qf", ["2026-07-09", "2026-07-10", "2026-07-11"]],
    ["sf", ["2026-07-14", "2026-07-15"]],
    ["third", ["2026-07-18"]],
    ["final", ["2026-07-19"]],
  ];
  const koCounts: Record<string, number> = { r32: 16, r16: 8, qf: 4, sf: 2, third: 1, final: 1 };
  for (const [round, days] of koDays) {
    for (let i = 0; i < koCounts[round]; i++) {
      const d = days[i % days.length];
      const slot = Math.floor(i / days.length);
      schedule.push({ at: Date.parse(`${d}T00:00:00Z`) + [19, 23, 16, 21][slot % 4] * HOUR, round });
    }
  }

  let cupIndex = 0;
  const ranked = [...nations].sort((x, y) => y.rating - x.rating);
  const r32Field = shuffle(rng, ranked.slice(0, 26).concat(shuffle(rng, ranked.slice(26)).slice(0, 6)));
  const koResults: Record<string, { winners: Team[]; losers: Team[] }> = {};
  const koFeed: Record<string, (r: typeof koResults) => Team[]> = {
    r32: () => r32Field,
    r16: (r) => r.r32.winners,
    qf: (r) => r.r16.winners,
    sf: (r) => r.qf.winners,
    third: (r) => r.sf.losers,
    final: (r) => r.sf.winners,
  };
  const koIndexInRound: Record<string, number> = {};
  for (const slot of schedule) {
    let home: Team, away: Team;
    if (slot.round === "group") [home, away] = groupPairs[cupIndex];
    else {
      const i = (koIndexInRound[slot.round] = (koIndexInRound[slot.round] ?? -1) + 1);
      const field = koFeed[slot.round](koResults);
      [home, away] = [field[i * 2], field[i * 2 + 1]];
    }
    const fixtureId = `wc-${String(cupIndex + 1).padStart(3, "0")}`;
    const { fixture: f, sim } = makeFixture(
      rng,
      {
        fixtureId,
        competitionId: WC,
        gwNumber: null,
        cupRound: slot.round,
        isKnockout: slot.round !== "group",
        kickoffAt: iso(slot.at),
        homeTeamId: home.id,
        awayTeamId: away.id,
        homeName: home.name,
        homeShort: home.short,
        awayName: away.name,
        awayShort: away.short,
      },
      home,
      away,
      { homeAdv: 1, withXgGoals: false, forceDrawChance: 0.08 },
    );
    fixtures.push(f);
    fixtureById.set(fixtureId, f);
    if (f.isKnockout) {
      const homeWon = f.advancer === "home";
      const res = (koResults[slot.round] ??= { winners: [], losers: [] });
      res.winners.push(homeWon ? home : away);
      res.losers.push(homeWon ? away : home);
    }

    const roundId = `round-${fixtureId}`;
    const entrants = memberIds.filter((id) => !(id === SKIPPER && SKIPPED_CUP.has(cupIndex)));
    const rp = entrants.map((id) => makePick(rng, id, f, sim, roundId, slot.at, true));
    picks.push(...rp);
    const stake = f.isKnockout ? 200 : 100;
    const voided = cupIndex === VOID_CONTEST_INDEX;
    const settled = voided ? { results: [], transfers: [] } : settleCup(rp, f, stake);
    rounds.push({
      roundId,
      competitionId: WC,
      kind: "match",
      gwNumber: null,
      fixtureIds: [fixtureId],
      stakeInr: stake,
      potInr: null,
      outcome: voided ? "void" : "settled",
      tiebreakUsed: null,
      playedAt: f.kickoffAt,
      settledAt: iso(slot.at + (f.wentBeyond90 ? 3.5 : 2.25) * HOUR),
      results: settled.results,
    });
    addRoundTransfers(roundId, WC, settled.transfers);
    cupIndex++;
  }

  // ── Premier League ──
  const clubs: Team[] = CLUBS.map(([id, name, short], i) => ({ id, name, short, rating: 1.9 - i * 0.05 + rng() * 0.25 }));
  GW_STARTS.forEach((start, gi) => {
    const gw = gi + 1;
    const startMs = Date.parse(`${start}T00:00:00Z`);
    const offsets = new Date(startMs).getUTCDay() === 2 ? GW_MIDWEEK : GW_WEEKEND;
    const order = shuffle(rng, clubs);
    const gwFixtures: { f: WrappedFixture; sim: Sim }[] = [];
    for (let i = 0; i < 10; i++) {
      const [home, away] = [order[i * 2], order[i * 2 + 1]];
      const fixtureId = `pl-gw${String(gw).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
      const built = makeFixture(
        rng,
        {
          fixtureId,
          competitionId: PL,
          gwNumber: gw,
          cupRound: null,
          isKnockout: false,
          kickoffAt: iso(startMs + offsets[i] * HOUR),
          homeTeamId: home.id,
          awayTeamId: away.id,
          homeName: home.name,
          homeShort: home.short,
          awayName: away.name,
          awayShort: away.short,
        },
        home,
        away,
        { homeAdv: 1.12, withXgGoals: true, forceDrawChance: 0 },
      );
      if (gw === POSTPONED.gw && i === POSTPONED.index) {
        Object.assign(built.fixture, { state: "void", ftHome: null, ftAway: null, htHome: null, htAway: null, xgHome: null, xgAway: null, goals: null });
      }
      gwFixtures.push({ f: built.fixture, sim: built.sim });
      fixtures.push(built.fixture);
      fixtureById.set(fixtureId, built.fixture);
    }
    const roundId = `round-gw-${gw}`;
    const lockMs = Math.min(...gwFixtures.map((x) => Date.parse(x.f.kickoffAt))) - 90 * MIN;
    const entrants = memberIds.filter((id) => !(id === SKIPPER && SKIPPED_GW.has(gw)));
    const gp: WrappedPick[] = [];
    for (const id of entrants) for (const { f, sim } of gwFixtures) gp.push(makePick(rng, id, f, sim, roundId, lockMs, false));
    picks.push(...gp);
    const ante = 200;
    const s = settleGameweek(gp, fixtureById, entrants, ante);
    const counted = gwFixtures.filter((x) => x.f.state === "final").map((x) => Date.parse(x.f.kickoffAt));
    const playedMs = Math.max(...counted);
    rounds.push({
      roundId,
      competitionId: PL,
      kind: "gameweek",
      gwNumber: gw,
      fixtureIds: gwFixtures.map((x) => x.f.fixtureId),
      stakeInr: ante,
      potInr: s.pot,
      outcome: "settled",
      tiebreakUsed: s.tiebreakUsed,
      playedAt: iso(playedMs),
      settledAt: iso(playedMs + 2 * HOUR),
      results: s.results,
    });
    addRoundTransfers(roundId, PL, s.transfers);
  });

  const payments: WrappedPayment[] = [
    { payerUserId: "user-c", receiverUserId: "user-a", amountInr: 1500, paidOn: "2026-07-25", loggedAt: "2026-07-25T10:00:00.000Z", confirmedAt: "2026-07-25T14:00:00.000Z" },
    { payerUserId: "user-b", receiverUserId: "user-a", amountInr: 800, paidOn: "2026-08-02", loggedAt: "2026-08-02T06:30:00.000Z", confirmedAt: "2026-08-03T12:30:00.000Z" },
    { payerUserId: "user-c", receiverUserId: "user-b", amountInr: 600, paidOn: "2026-10-10", loggedAt: "2026-10-10T15:00:00.000Z", confirmedAt: "2026-10-10T17:00:00.000Z" },
  ];
  const brackets: WrappedBracket[] = [
    { userId: "user-a", championName: "Argentina", correctPicks: 19, totalDecided: 31 },
    { userId: "user-b", championName: "France", correctPicks: 22, totalDecided: 31 },
    { userId: "user-c", championName: "Spain", correctPicks: 17, totalDecided: 31 },
  ];

  return {
    year: 2026,
    leagueId: "league-sample",
    leagueSlug: "sample-league",
    leagueName: "Sample League",
    freezeAt: "2026-12-03T00:00:00.000Z",
    timeZone: "Asia/Kolkata",
    competitions: [
      { competitionId: WC, slug: "wc-2026", name: "World Cup 2026", format: "cup" },
      { competitionId: PL, slug: "pl-2026-27", name: "Premier League 2026-27", format: "league" },
    ],
    members: WRAPPED_MEMBERS.map((m) => ({ ...m })),
    fixtures,
    picks,
    rounds,
    transfers,
    payments,
    brackets,
  };
}

export const WRAPPED_INPUT_SAMPLE: WrappedInput = makeWrappedInput();

/** A thin-sample variant of a snapshot: every nullable stat blanked, as a brand-new member with a
 * handful of picks would see it. Used by the dev preview (`?thin=1`) and the null-handling tests. */
export function blankWrappedPayload<T extends { person: any; room: any }>(payload: T): T {
  const p = JSON.parse(JSON.stringify(payload)) as T & { person: any; room: any };
  const person = p.person;
  person.headline.bracket = null;
  person.arc.bestMonth = null;
  person.arc.worstMonth = null;
  person.arc.peak = null;
  person.arc.trough = null;
  person.arc.biggestComeback = null;
  person.arc.halves = null;
  person.arc.runs = { longestResultStreak: null, longestDrought: null, longestExactGap: null, mostRoundsWonInRow: null };
  for (const k of Object.keys(person.arc.competitionSelf)) person.arc.competitionSelf[k] = null;
  person.dna = {
    ...person.dna,
    mostCalled: null,
    wastedFavourite: null,
    bestReturning: null,
    goalOptimism: null,
    drawCourage: null,
    homeLean: null,
    cleanSheetBelief: null,
    halfRight: null,
  };
  person.odds = { ...person.odds, botTest: null, favouriteFollower: null, boldness: null, bestUpset: null, upsetsCalled: 0, robbedByFinishing: null };
  person.teams = { bestRead: null, worstRead: null, blindFaith: null, neverBelieved: null, moneyNation: null, clubBias: null };
  person.drama = { rightAtHalfTime: null, latestHeartbreak: null, savedByTheBell: null, ninetyMinutesOnly: null, goalFest: null };
  person.money = { ...person.money, returnOnStake: null, potRecord: null, bestRound: null, worstRound: null };
  person.habits = {
    ...person.habits,
    deadline: null,
    bodyClock: null,
    secondGuesser: null,
    kickoffSlots: {
      byWeekday: person.habits.kickoffSlots.byWeekday.map((d: any) => ({ ...d, pointsPerPick: null })),
      byBand: person.habits.kickoffSlots.byBand.map((b: any) => ({ ...b, pointsPerPick: null })),
    },
  };
  for (const k of ["year", ...Object.keys(person.totals.byMonth)]) {
    const agg = k === "year" ? person.totals.year : person.totals.byMonth[k];
    agg.resultRate = null;
    agg.exactRate = null;
  }
  const room = p.room;
  room.shock = null;
  room.botTest = null;
  room.agreement = room.agreement.map((a: any) => ({ ...a, sameResultRate: null, sameExactRate: null }));
  room.awards = { ...room.awards, oracle: null, maverick: null, banker: null, lastMinute: null, heartbreaker: null, botBeater: null };
  return p;
}
