// Cashford Wrapped — against the odds: the bot test, favourite following, boldness, upsets,
// the shock that fooled everyone, and picks robbed by finishing (xG).

import type { WrappedFixture, WrappedOutcome } from "./wrapped-input";
import type { BotTest, PickRef, RoomWrapped, WrappedOdds } from "./wrapped-view";
import { MAX_EXAMPLES, WRAPPED_MIN } from "./wrapped-rules";
import {
  actualOutcome,
  fixtureRef,
  graded,
  ledgerRow,
  pickRef,
  scoreSign,
  type LedgerRow,
  type WrappedCtx,
} from "./wrapped-ledger";
import { cmpStr, gate, mean, noteNull, type NullLog } from "./wrapped-util";

type Model = NonNullable<WrappedFixture["model"]>;

/** The model favourite (same tie order as lib/analytics.ts: home, then away, then draw). */
export function modelFavourite(m: Model): WrappedOutcome {
  if (m.pHome >= m.pDraw && m.pHome >= m.pAway) return "home";
  if (m.pAway >= m.pDraw && m.pAway >= m.pHome) return "away";
  return "draw";
}

export function probabilityOf(m: Model, o: WrappedOutcome): number {
  return o === "home" ? m.pHome : o === "away" ? m.pAway : m.pDraw;
}

const withModel = (rows: readonly LedgerRow[]) => graded(rows).filter((r) => r.fixture.model);

/** Ledger points a bot earns picking `modelTopScore` (knockout draws advance the likelier side). */
export function botPoints(ctx: WrappedCtx, f: WrappedFixture): number | null {
  if (!f.model || !f.modelTopScore || f.state !== "final") return null;
  const { home, away } = f.modelTopScore;
  let outcome = scoreSign(home, away);
  if (f.isKnockout && outcome === "draw") outcome = f.model.pHome >= f.model.pAway ? "home" : "away";
  const row = ledgerRow(
    { userId: "__bot", fixtureId: f.fixtureId, roundId: "", predHome: home, predAway: away, outcome, createdAt: null, updatedAt: null, lockAt: f.kickoffAt },
    f,
    ctx.formatOf.get(f.competitionId) ?? "cup",
    ctx.tz,
  );
  return row.points;
}

export function botTest(ctx: WrappedCtx, rows: readonly LedgerRow[]): BotTest {
  let fixtures = 0, personPoints = 0, bot = 0;
  for (const r of graded(rows)) {
    const b = botPoints(ctx, r.fixture);
    if (b == null) continue;
    fixtures++;
    personPoints += r.points!;
    bot += b;
  }
  return { fixtures, personPoints, botPoints: bot, margin: personPoints - bot };
}

export function favouriteFollower(rows: readonly LedgerRow[]) {
  const m = withModel(rows);
  const w = m.filter((r) => r.pickOutcome === modelFavourite(r.fixture.model!));
  const a = m.filter((r) => r.pickOutcome !== modelFavourite(r.fixture.model!));
  const block = (xs: LedgerRow[]) => {
    const hits = xs.filter((r) => r.points! > 0).length;
    return { picks: xs.length, hits, hitRate: xs.length ? hits / xs.length : null };
  };
  return { picks: m.length, rate: w.length / m.length, withFavourite: block(w), againstFavourite: block(a) };
}

export function boldness(rows: readonly LedgerRow[]) {
  const m = withModel(rows);
  return { picks: m.length, meanProbability: mean(m.map((r) => probabilityOf(r.fixture.model!, r.pickOutcome)))! };
}

/** Correct-result picks whose picked outcome was not the model favourite. */
export function upsetsCalled(rows: readonly LedgerRow[]): number {
  return withModel(rows).filter((r) => r.resultCorrect && r.pickOutcome !== modelFavourite(r.fixture.model!)).length;
}

export function bestUpset(rows: readonly LedgerRow[]): { pick: PickRef; outcome: WrappedOutcome; probability: number } | null {
  let best: { row: LedgerRow; p: number } | null = null;
  for (const r of withModel(rows)) {
    if (!r.resultCorrect) continue;
    const p = probabilityOf(r.fixture.model!, r.pickOutcome);
    if (!best || p < best.p) best = { row: r, p };
  }
  return best ? { pick: pickRef(best.row), outcome: best.row.pickOutcome, probability: best.p } : null;
}

/** League picks with xG whose rounded xG scoreline equalled the pick while the real score did not. */
export function robbedByFinishing(rows: readonly LedgerRow[]) {
  const eligible = graded(rows).filter((r) => r.format === "league" && r.fixture.xgHome != null && r.fixture.xgAway != null);
  const robbed = eligible.filter(
    (r) => !r.exact && Math.round(r.fixture.xgHome!) === r.predHome && Math.round(r.fixture.xgAway!) === r.predAway,
  );
  return {
    count: robbed.length,
    eligible: eligible.length,
    examples: [...robbed].reverse().slice(0, MAX_EXAMPLES).map(pickRef),
  };
}

export function buildOdds(ctx: WrappedCtx, userId: string, log: NullLog): WrappedOdds {
  const rows = ctx.byUser.get(userId) ?? [];
  const m = withModel(rows).length;
  const bt = botTest(ctx, rows);
  const xgEligible = robbedByFinishing(rows).eligible;
  const upset = bestUpset(rows);
  if (!upset) noteNull(log, userId, "odds.bestUpset", "no_data", m);
  return {
    fixturesWithModel: m,
    botTest: gate(log, userId, "odds.botTest", bt.fixtures, WRAPPED_MIN.model, () => bt),
    favouriteFollower: gate(log, userId, "odds.favouriteFollower", m, WRAPPED_MIN.model, () => favouriteFollower(rows)),
    boldness: gate(log, userId, "odds.boldness", m, WRAPPED_MIN.model, () => boldness(rows)),
    bestUpset: upset,
    upsetsCalled: upsetsCalled(rows),
    robbedByFinishing: gate(log, userId, "odds.robbedByFinishing", xgEligible, WRAPPED_MIN.xg, () => robbedByFinishing(rows)),
  };
}

// ── Room ────────────────────────────────────────────────────────────────────────────────────

export function roomBotTest(ctx: WrappedCtx, log: NullLog): RoomWrapped["botTest"] {
  let fixtures = 0, bot = 0;
  for (const [fixtureId, rows] of [...ctx.byFixture.entries()].sort((a, b) => cmpStr(a[0], b[0]))) {
    if (!rows.length) continue;
    const b = botPoints(ctx, ctx.fixtures.get(fixtureId)!);
    if (b == null) continue;
    fixtures++;
    bot += b;
  }
  const perMember: Record<string, BotTest | null> = {};
  for (const id of ctx.memberIds) {
    const bt = botTest(ctx, ctx.byUser.get(id) ?? []);
    perMember[id] = bt.fixtures >= WRAPPED_MIN.model ? bt : null;
  }
  return gate(log, "room", "botTest", fixtures, WRAPPED_MIN.model, () => ({ fixtures, botPoints: bot, perMember }));
}

/** The lowest-probability actual result in a fixture where every picker scored 0. */
export function shock(ctx: WrappedCtx, log: NullLog): RoomWrapped["shock"] {
  let best: { f: WrappedFixture; o: WrappedOutcome; p: number; pickers: number } | null = null;
  for (const [fixtureId, rows] of ctx.byFixture) {
    const f = ctx.fixtures.get(fixtureId)!;
    const o = actualOutcome(f);
    if (!f.model || !o || !rows.length || rows.some((r) => r.points !== 0)) continue;
    const p = probabilityOf(f.model, o);
    if (!best || p < best.p || (p === best.p && (f.kickoffAt < best.f.kickoffAt || (f.kickoffAt === best.f.kickoffAt && f.fixtureId < best.f.fixtureId)))) {
      best = { f, o, p, pickers: rows.length };
    }
  }
  if (!best) return noteNull(log, "room", "shock", "no_data");
  return { fixture: fixtureRef(best.f), outcome: best.o, probability: best.p, pickers: best.pickers };
}
