// "Root for": which of the viewer's picks matter most this gameweek, and each entrant's chance
// to win the pot. Pure and deterministic (seeded), so a page refresh with the same fixture state
// shows the same numbers.
//
// Scoring mirrors lib/gameweek-points.ts (exact 3, result 1, miss 0; a Star pick doubles points
// only; void fixtures count for nothing). Winner rules mirror lib/gameweek-settle.ts W3–W6: most
// points, then most exacts, then lowest goal error, then the pot is split. Keep them in step.
//
// Win chance is a Monte Carlo over the fixtures still to finish: Poisson goals from the stored
// pre-match expected goals (fixture_insights.lambda_*). A live match keeps its current score and
// plays the remaining minutes at the same rate. No odds → a generic league-average rate.

export type Score = [number, number];

export type RootForFixture = {
  fixtureId: string;
  state: "active" | "void";
  status: string;
  minute: number | null;
  homeScore: number | null;
  awayScore: number | null;
  lambdaHome: number | null;
  lambdaAway: number | null;
};

export type RootForEntrant = {
  userId: string;
  picks: Record<string, Score>;
  starFixtureId?: string | null;
};

export type RootForInput = {
  viewerId: string;
  starPick: boolean;
  fixtures: RootForFixture[];
  entrants: RootForEntrant[];
  sims?: number;
};

export type RootForRowState = "pre" | "live" | "landed";
export type RootForVerdict = "exact" | "result" | "miss";

export type RootForRow = {
  fixtureId: string;
  pick: Score;
  starred: boolean;
  /** Viewer's points minus the best rival's if it ends exactly on the viewer's pick. */
  swing: number;
  state: RootForRowState;
  /** Live only: how the viewer's pick grades against the current score. */
  liveVerdict: RootForVerdict | null;
  /** Live only: the exact pick can no longer happen (a side already scored more). */
  exactGone: boolean;
  /** Chance (0–1) to win the pot if this match ends on the viewer's score. */
  winIfPick: number | null;
  /** When the exact score is gone: chance if it ends on the viewer's result instead. */
  winIfResult: number | null;
};

export type RootForDread = {
  fixtureId: string;
  score: Score;
  userIds: string[];
  starredBy: string[];
  swing: number;
};

export type RootForResult = {
  winChance: Record<string, number>;
  rows: RootForRow[];
  dread: RootForDread[];
  levelFixtureIds: string[];
  bigSwingFixtureIds: string[];
};

const DEFAULT_LAMBDA: Score = [1.45, 1.15];
const MATCH_MINUTES = 90;
const DEFAULT_SIMS = 3000;
export const ROW_LIMIT = 6;
export const TWO_POINT_LIMIT = 3;

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

export function gradePoints(pick: Score, home: number, away: number): 0 | 1 | 3 {
  if (pick[0] === home && pick[1] === away) return 3;
  return sign(pick[0] - pick[1]) === sign(home - away) ? 1 : 0;
}

export function isFinished(f: RootForFixture): boolean {
  return f.status === "finished" && f.homeScore != null && f.awayScore != null;
}

export function isLive(f: RootForFixture): boolean {
  return f.status === "live";
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function poisson(lambda: number, rand: () => number): number {
  if (lambda <= 0) return 0;
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rand();
  while (p > limit && k < 20) {
    k += 1;
    p *= rand();
  }
  return k;
}

type Sampler = (rand: () => number) => Score;

function samplerFor(f: RootForFixture): Sampler {
  if (isFinished(f)) {
    const fixed: Score = [f.homeScore!, f.awayScore!];
    return () => fixed;
  }
  const lh = f.lambdaHome != null && f.lambdaHome > 0 ? f.lambdaHome : DEFAULT_LAMBDA[0];
  const la = f.lambdaAway != null && f.lambdaAway > 0 ? f.lambdaAway : DEFAULT_LAMBDA[1];
  if (isLive(f)) {
    const minute = Math.min(Math.max(f.minute ?? 45, 0), MATCH_MINUTES);
    const left = (MATCH_MINUTES - minute) / MATCH_MINUTES;
    const base: Score = [f.homeScore ?? 0, f.awayScore ?? 0];
    return (rand) => [base[0] + poisson(lh * left, rand), base[1] + poisson(la * left, rand)];
  }
  return (rand) => [poisson(lh, rand), poisson(la, rand)];
}

/** Pot shares for one complete set of final scores (W3–W6). */
export function potShares(
  entrants: RootForEntrant[],
  fixtureIds: string[],
  scores: Score[],
  starPick: boolean,
): number[] {
  const totals = entrants.map((e) => {
    let points = 0;
    let exacts = 0;
    let goalError = 0;
    for (let i = 0; i < fixtureIds.length; i += 1) {
      const pick = e.picks[fixtureIds[i]];
      if (!pick) continue;
      const [h, a] = scores[i];
      const pts = gradePoints(pick, h, a);
      points += starPick && e.starFixtureId === fixtureIds[i] ? pts * 2 : pts;
      if (pts === 3) exacts += 1;
      goalError += Math.abs(pick[0] - h) + Math.abs(pick[1] - a);
    }
    return { points, exacts, goalError };
  });
  let pool = totals.map((_, i) => i);
  const keep = (value: (i: number) => number, dir: 1 | -1) => {
    const best = Math.max(...pool.map((i) => dir * value(i)));
    pool = pool.filter((i) => dir * value(i) === best);
  };
  keep((i) => totals[i].points, 1);
  if (pool.length > 1) keep((i) => totals[i].exacts, 1);
  if (pool.length > 1) keep((i) => totals[i].goalError, -1);
  const shares = totals.map(() => 0);
  for (const i of pool) shares[i] = 1 / pool.length;
  return shares;
}

type SimOptions = {
  force?: { index: number; score: Score };
  keepIf?: (scores: Score[]) => boolean;
};

function simulate(
  entrants: RootForEntrant[],
  fixtures: RootForFixture[],
  samplers: Sampler[],
  starPick: boolean,
  sims: number,
  seed: number,
  options: SimOptions = {},
): number[] | null {
  const rand = mulberry32(seed);
  const ids = fixtures.map((f) => f.fixtureId);
  const sums = entrants.map(() => 0);
  let kept = 0;
  const scores: Score[] = new Array(fixtures.length);
  for (let s = 0; s < sims; s += 1) {
    for (let i = 0; i < fixtures.length; i += 1) {
      scores[i] = options.force && options.force.index === i ? options.force.score : samplers[i](rand);
    }
    if (options.keepIf && !options.keepIf(scores)) continue;
    kept += 1;
    const shares = potShares(entrants, ids, scores, starPick);
    for (let e = 0; e < shares.length; e += 1) sums[e] += shares[e];
  }
  if (kept < Math.max(30, sims * 0.01)) return null;
  return sums.map((v) => v / kept);
}

function pointsFor(e: RootForEntrant, fixtureId: string, score: Score, starPick: boolean): number {
  const pick = e.picks[fixtureId];
  if (!pick) return 0;
  const pts = gradePoints(pick, score[0], score[1]);
  return starPick && e.starFixtureId === fixtureId ? pts * 2 : pts;
}

/** Viewer's points minus the best rival's, if this fixture ends on `score`. */
export function swingFor(
  viewer: RootForEntrant,
  rivals: RootForEntrant[],
  fixtureId: string,
  score: Score,
  starPick: boolean,
): number {
  const mine = pointsFor(viewer, fixtureId, score, starPick);
  const best = rivals.length ? Math.max(...rivals.map((r) => pointsFor(r, fixtureId, score, starPick))) : 0;
  return mine - best;
}

const sameScore = (a: Score, b: Score) => a[0] === b[0] && a[1] === b[1];

export function levelFixtureIds(input: Pick<RootForInput, "fixtures" | "entrants" | "starPick">): string[] {
  if (input.entrants.length < 2) return [];
  return input.fixtures
    .filter((f) => f.state === "active")
    .filter((f) => {
      const first = input.entrants[0].picks[f.fixtureId];
      if (!first) return false;
      const starred = (e: RootForEntrant) => input.starPick && e.starFixtureId === f.fixtureId;
      return input.entrants.every((e) => {
        const p = e.picks[f.fixtureId];
        return p && sameScore(p, first) && starred(e) === starred(input.entrants[0]);
      });
    })
    .map((f) => f.fixtureId);
}

/**
 * Row rule (Ananth, 2026-12-21): every fixture worth +3 or more, then at most 3 at +2, 6 rows at
 * most. Chosen from the picks alone, so the set is fixed at the deadline; a finished miss drops out.
 */
export function selectRowFixtures(
  viewer: RootForEntrant,
  rivals: RootForEntrant[],
  fixtures: RootForFixture[],
  starPick: boolean,
): { fixtureId: string; swing: number }[] {
  const candidates = fixtures
    .filter((f) => f.state === "active" && viewer.picks[f.fixtureId])
    .map((f, order) => ({
      fixtureId: f.fixtureId,
      order,
      swing: swingFor(viewer, rivals, f.fixtureId, viewer.picks[f.fixtureId], starPick),
    }));
  const big = candidates.filter((c) => c.swing >= 3).sort((a, b) => b.swing - a.swing || a.order - b.order);
  const two = candidates.filter((c) => c.swing === 2).sort((a, b) => a.order - b.order).slice(0, TWO_POINT_LIMIT);
  return [...big, ...two]
    .slice(0, ROW_LIMIT)
    .sort((a, b) => a.order - b.order)
    .map(({ fixtureId, swing }) => ({ fixtureId, swing }));
}

export function computeRootFor(input: RootForInput): RootForResult | null {
  const sims = input.sims ?? DEFAULT_SIMS;
  const viewer = input.entrants.find((e) => e.userId === input.viewerId);
  const fixtures = input.fixtures.filter((f) => f.state === "active");
  if (input.entrants.length === 0) return null;

  const samplers = fixtures.map(samplerFor);
  const seed = hashString(
    fixtures.map((f) => `${f.fixtureId}:${f.status}:${f.minute ?? ""}:${f.homeScore ?? ""}-${f.awayScore ?? ""}`).join("|"),
  );
  const base = simulate(input.entrants, fixtures, samplers, input.starPick, sims, seed) ?? input.entrants.map(() => 0);
  const winChance: Record<string, number> = {};
  input.entrants.forEach((e, i) => {
    winChance[e.userId] = base[i];
  });

  const level = levelFixtureIds({ fixtures, entrants: input.entrants, starPick: input.starPick });
  if (!viewer) {
    return { winChance, rows: [], dread: [], levelFixtureIds: level, bigSwingFixtureIds: [] };
  }
  const viewerIndex = input.entrants.indexOf(viewer);
  const rivals = input.entrants.filter((e) => e !== viewer);

  const selected = selectRowFixtures(viewer, rivals, fixtures, input.starPick);
  const rows: RootForRow[] = [];
  for (const { fixtureId, swing } of selected) {
    const index = fixtures.findIndex((f) => f.fixtureId === fixtureId);
    const f = fixtures[index];
    const pick = viewer.picks[fixtureId];
    const starred = input.starPick && viewer.starFixtureId === fixtureId;
    if (isFinished(f)) {
      if (!sameScore(pick, [f.homeScore!, f.awayScore!])) continue;
      rows.push({ fixtureId, pick, starred, swing, state: "landed", liveVerdict: "exact", exactGone: false, winIfPick: null, winIfResult: null });
      continue;
    }
    const live = isLive(f) && f.homeScore != null && f.awayScore != null;
    const exactGone = live && (f.homeScore! > pick[0] || f.awayScore! > pick[1]);
    const liveVerdict: RootForVerdict | null = live
      ? (["miss", "result", "", "exact"][gradePoints(pick, f.homeScore!, f.awayScore!)] as RootForVerdict)
      : null;
    const rowSeed = seed ^ hashString(fixtureId);
    const forced = exactGone
      ? null
      : simulate(input.entrants, fixtures, samplers, input.starPick, sims, rowSeed, { force: { index, score: pick } });
    const byResult = exactGone
      ? simulate(input.entrants, fixtures, samplers, input.starPick, sims, rowSeed, {
          keepIf: (scores) => sign(scores[index][0] - scores[index][1]) === sign(pick[0] - pick[1]),
        })
      : null;
    rows.push({
      fixtureId,
      pick,
      starred,
      swing,
      state: live ? "live" : "pre",
      liveVerdict,
      exactGone,
      winIfPick: forced ? forced[viewerIndex] : null,
      winIfResult: byResult ? byResult[viewerIndex] : null,
    });
  }
  const order = (r: RootForRow) => (r.state === "live" ? 0 : r.state === "pre" ? 1 : 2);
  rows.sort((a, b) => order(a) - order(b));

  // Dread: per unfinished fixture, the rival-picked score that hurts the viewer most.
  const dread: RootForDread[] = [];
  for (const f of fixtures) {
    if (isFinished(f)) continue;
    let worst: RootForDread | null = null;
    for (const r of rivals) {
      const score = r.picks[f.fixtureId];
      if (!score) continue;
      const swing = swingFor(viewer, rivals, f.fixtureId, score, input.starPick);
      if (swing > -2 || (worst && swing >= worst.swing)) continue;
      const backers = rivals.filter((x) => x.picks[f.fixtureId] && sameScore(x.picks[f.fixtureId], score));
      worst = {
        fixtureId: f.fixtureId,
        score,
        userIds: backers.map((x) => x.userId),
        starredBy: backers.filter((x) => input.starPick && x.starFixtureId === f.fixtureId).map((x) => x.userId),
        swing,
      };
    }
    if (worst) dread.push(worst);
  }
  dread.sort((a, b) => a.swing - b.swing);

  return {
    winChance,
    rows,
    dread: dread.slice(0, 2),
    levelFixtureIds: level,
    bigSwingFixtureIds: rows.filter((r) => r.state !== "landed").map((r) => r.fixtureId),
  };
}
