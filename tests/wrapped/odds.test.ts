import { describe, expect, it } from "vitest";
import {
  bestUpset,
  boldness,
  botPoints,
  botTest,
  buildOdds,
  favouriteFollower,
  modelFavourite,
  robbedByFinishing,
  roomBotTest,
  shock,
  upsetsCalled,
} from "../../lib/wrapped-odds";
import { WRAPPED_MIN } from "../../lib/wrapped-rules";
import type { NullLog } from "../../lib/wrapped-util";
import { ctxOf, fixtures, fx, lg, pk } from "./helpers";

const m = (pHome: number, pDraw: number, pAway: number) => ({ pHome, pDraw, pAway });
const top = (home: number, away: number) => ({ home, away });

function oddsInput() {
  return {
    fixtures: [
      fx("f1", { kickoffAt: "2026-06-11T10:00:00.000Z", model: m(0.6, 0.25, 0.15), modelTopScore: top(1, 0), ftHome: 1, ftAway: 0 }),
      fx("f2", { kickoffAt: "2026-06-12T10:00:00.000Z", model: m(0.2, 0.3, 0.5), modelTopScore: top(0, 1), ftHome: 2, ftAway: 1 }),
      fx("f3", { kickoffAt: "2026-06-13T10:00:00.000Z", model: m(0.45, 0.3, 0.25), modelTopScore: top(1, 1), ftHome: 1, ftAway: 1 }),
      fx("f4", {
        kickoffAt: "2026-06-14T10:00:00.000Z", isKnockout: true, cupRound: "r32", model: m(0.4, 0.35, 0.25), modelTopScore: top(1, 1),
        ftHome: 0, ftAway: 0, wentBeyond90: true, advancer: "away",
      }),
      fx("f5", { kickoffAt: "2026-06-15T10:00:00.000Z", ftHome: 3, ftAway: 0 }),
      fx("f6", { kickoffAt: "2026-06-16T10:00:00.000Z", model: m(0.7, 0.2, 0.1), modelTopScore: top(1, 0), ftHome: 0, ftAway: 1 }),
    ],
    picks: [
      pk("u1", "f1", 2, 0, { outcome: "home" }),
      pk("u1", "f2", 2, 1, { outcome: "home" }),
      pk("u1", "f3", 0, 1, { outcome: "away" }),
      pk("u1", "f4", 0, 0, { outcome: "away" }),
      pk("u1", "f5", 1, 0, { outcome: "home" }),
      pk("u2", "f3", 2, 0, { outcome: "home" }),
      pk("u1", "f6", 1, 0, { outcome: "home" }),
      pk("u2", "f6", 2, 0, { outcome: "home" }),
    ],
  };
}

describe("against the odds (hand-computed)", () => {
  const ctx = ctxOf(oddsInput());
  const u1 = ctx.byUser.get("u1")!.filter((r) => r.fixtureId !== "f6");

  it("model favourite follows the analytics tie order", () => {
    expect(modelFavourite(m(0.4, 0.4, 0.2))).toBe("home");
    expect(modelFavourite(m(0.3, 0.3, 0.4))).toBe("away");
    expect(modelFavourite(m(0.3, 0.4, 0.3))).toBe("draw");
  });

  it("the bot picks modelTopScore; a knockout draw advances the likelier side", () => {
    expect(botPoints(ctx, ctx.fixtures.get("f1")!)).toBe(3);
    expect(botPoints(ctx, ctx.fixtures.get("f2")!)).toBe(0);
    expect(botPoints(ctx, ctx.fixtures.get("f3")!)).toBe(3);
    expect(botPoints(ctx, ctx.fixtures.get("f4")!)).toBe(0); // 1-1 → home advances; away went through
    expect(botPoints(ctx, ctx.fixtures.get("f5")!)).toBeNull();
    expect(botTest(ctx, u1)).toEqual({ fixtures: 4, personPoints: 7, botPoints: 6, margin: 1 });
  });

  it("favourite follower, boldness and upsets", () => {
    expect(favouriteFollower(u1)).toEqual({
      picks: 4,
      rate: 0.25,
      withFavourite: { picks: 1, hits: 1, hitRate: 1 },
      againstFavourite: { picks: 3, hits: 2, hitRate: 2 / 3 },
    });
    expect(boldness(u1).meanProbability).toBeCloseTo((0.6 + 0.2 + 0.25 + 0.25) / 4);
    expect(upsetsCalled(u1)).toBe(2);
    const best = bestUpset(u1)!;
    expect(best.pick.fixture.fixtureId).toBe("f2");
    expect(best).toMatchObject({ outcome: "home", probability: 0.2 });
  });

  it("the shock that fooled everyone: lowest-probability result where every picker scored 0", () => {
    const s = shock(ctx, [])!;
    expect(s.fixture.fixtureId).toBe("f6");
    expect(s).toMatchObject({ outcome: "away", probability: 0.1, pickers: 2 });
  });

  it("room bot test covers distinct fixtures anyone picked", () => {
    const log: NullLog = [];
    expect(roomBotTest(ctx, log)).toBeNull(); // 5 model fixtures < minimum
    expect(log[0]).toMatchObject({ scope: "room", key: "botTest", reason: "thin_sample", sample: 5 });
  });

  it("per-person odds stats are null below the model minimum", () => {
    const log: NullLog = [];
    const o = buildOdds(ctx, "u1", log);
    expect(o.fixturesWithModel).toBe(5);
    expect(o.botTest).toBeNull();
    expect(o.favouriteFollower).toBeNull();
    expect(o.boldness).toBeNull();
    expect(o.bestUpset?.probability).toBe(0.2); // a single upset needs no minimum
    expect(log.filter((n) => n.reason === "thin_sample").map((n) => n.key)).toEqual(["odds.botTest", "odds.favouriteFollower", "odds.boldness"]);
  });

  it("bot test appears at the minimum", () => {
    const fs = fixtures("b", WRAPPED_MIN.model, [1, 0], { model: m(0.5, 0.3, 0.2), modelTopScore: top(1, 0) });
    const c = ctxOf({ fixtures: fs, picks: fs.map((f) => pk("u1", f.fixtureId, 2, 0)) });
    expect(buildOdds(c, "u1", []).botTest).toEqual({ fixtures: WRAPPED_MIN.model, personPoints: WRAPPED_MIN.model, botPoints: 3 * WRAPPED_MIN.model, margin: -2 * WRAPPED_MIN.model });
  });
});

describe("robbed by finishing (league + xG only)", () => {
  it("counts picks equal to the rounded xG scoreline when the real score differed", () => {
    const c = ctxOf({
      fixtures: [
        lg("l1", 1, 1, 1, { xgHome: 1.6, xgAway: 0.4 }),
        lg("l2", 1, 2, 1, { xgHome: 2.4, xgAway: 1.2 }),
        lg("l3", 1, 0, 0),
        fx("c1", { ftHome: 0, ftAway: 0, xgHome: 1.0, xgAway: 0.2 }),
      ],
      picks: [pk("u1", "l1", 2, 0), pk("u1", "l2", 2, 1), pk("u1", "l3", 1, 0), pk("u1", "c1", 1, 0)],
    });
    const r = robbedByFinishing(c.byUser.get("u1")!);
    expect(r.count).toBe(1);
    expect(r.eligible).toBe(2);
    expect(r.examples.map((p) => p.fixture.fixtureId)).toEqual(["l1"]);
  });
});
