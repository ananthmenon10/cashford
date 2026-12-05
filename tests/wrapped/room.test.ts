import { describe, expect, it } from "vitest";
import {
  agreement,
  award,
  consensus,
  headToHead,
  labelTallies,
  modalPick,
  moneyTriangle,
  pairs,
  photoFinishes,
  soloCalls,
} from "../../lib/wrapped-room";
import { buildWrapped } from "../../lib/wrapped";
import { WRAPPED_MIN } from "../../lib/wrapped-rules";
import type { NullLog } from "../../lib/wrapped-util";
import { ctxOf, fixtures, fx, gwRound, input, lg, matchRound, pk, res } from "./helpers";

const day = (d: number) => `2026-06-${String(d).padStart(2, "0")}T10:00:00.000Z`;

// [fixture, ft, picks by u1/u2/u3 (null = skipped)]
type P = [number, number] | null;
const TABLE: [string, [number, number], P, P, P][] = [
  ["f1", [1, 0], [1, 0], [2, 0], [0, 1]],
  ["f2", [0, 2], [1, 0], [1, 1], [0, 2]],
  ["f3", [1, 1], [1, 1], [0, 0], [2, 2]],
  ["f4", [2, 0], [0, 1], [0, 2], null],
  ["f5", [0, 1], [1, 0], [0, 1], [1, 1]],
  ["f6", [0, 1], [1, 0], [2, 1], [0, 2]],
];

function roomInput() {
  const fs = TABLE.map(([id, [h, a]], i) => fx(id, { kickoffAt: day(10 + i), ftHome: h, ftAway: a }));
  const picks = TABLE.flatMap(([id, , ...ps]) =>
    ps.flatMap((p, i) => (p ? [pk(`u${i + 1}`, id, p[0], p[1])] : [])),
  );
  return input({
    fixtures: [...fs, lg("l1", 1, 2, 1, { kickoffAt: "2026-08-22T10:00:00.000Z" })],
    picks: [...picks, pk("u1", "l1", 2, 1, { roundId: "gw-1" }), pk("u2", "l1", 1, 0, { roundId: "gw-1" })],
    rounds: [
      matchRound("f1", day(10), [res("u1", 50), res("u2", 50), res("u3", -100)]),
      matchRound("f2", day(11), [res("u1", -100), res("u2", -100), res("u3", 200)]),
      gwRound(1, "2026-08-22T10:00:00.000Z", ["l1"], [res("u1", 200, { points: 3, exacts: 1 }), res("u2", -200, { points: 1, exacts: 0 })]),
    ],
    transfers: [
      { roundId: "x", competitionId: "wc", fromUserId: "u2", toUserId: "u1", amountInr: 100 },
      { roundId: "x", competitionId: "wc", fromUserId: "u1", toUserId: "u2", amountInr: 30 },
      { roundId: "x", competitionId: "wc", fromUserId: "u3", toUserId: "u1", amountInr: 50 },
    ],
  });
}

describe("the three of them (hand-computed)", () => {
  const i = roomInput();
  const ctx = ctxOf(i);

  it("pairs are sorted and unique", () => {
    expect(pairs(["u3", "u1", "u2"])).toEqual([["u1", "u2"], ["u1", "u3"], ["u2", "u3"]]);
  });

  it("solo calls: only one right, only one wrong, sole-winner cup rupees", () => {
    expect(soloCalls(ctx)).toEqual({
      u1: { onlyRight: 0, onlyWrong: 0, soleWinnerCupInr: 0 },
      u2: { onlyRight: 1, onlyWrong: 0, soleWinnerCupInr: 0 },
      u3: { onlyRight: 2, onlyWrong: 1, soleWinnerCupInr: 200 },
    });
  });

  it("when the room agrees", () => {
    // f3 (all draw, right), f4 (both away, wrong), l1 (both home, right)
    expect(consensus(ctx)).toEqual({ fixtures: 3, correct: 2, rate: 2 / 3 });
  });

  it("money triangle nets transfers per pair", () => {
    expect(moneyTriangle(ctx)).toEqual([
      { a: "u1", b: "u2", aNetInr: 70 },
      { a: "u1", b: "u3", aNetInr: 50 },
      { a: "u2", b: "u3", aNetInr: 0 },
    ]);
  });

  it("month-by-month head-to-head on shared fixtures", () => {
    const h = headToHead(ctx).find((x) => x.a === "u1" && x.b === "u2")!;
    expect(h.months).toEqual([
      { month: "2026-06", shared: 6, aPoints: 6, bPoints: 5, winnerId: "u1" },
      { month: "2026-07", shared: 0, aPoints: 0, bPoints: 0, winnerId: null },
      { month: "2026-08", shared: 1, aPoints: 3, bPoints: 1, winnerId: "u1" },
    ]);
    expect(h.monthsWon).toEqual({ u1: 2, u2: 0 });
  });

  it("modal pick needs a unique mode among at least two pickers", () => {
    const rows = ctx.byFixture.get("f1")!;
    expect(modalPick(rows)).toBe("home");
    expect(modalPick(ctx.byFixture.get("f2")!)).toBeNull();
    expect(modalPick(rows.slice(0, 1))).toBeNull();
  });

  it("year-long weekly labels: oracle, nearly, crowd, maverick", () => {
    expect(labelTallies(ctx)).toEqual({
      u1: { oracle: 1, nearly: 0, crowd: 5, maverick: 0 },
      u2: { oracle: 0, nearly: 1, crowd: 5, maverick: 0 },
      u3: { oracle: 0, nearly: 2, crowd: 1, maverick: 1 },
    });
  });

  it("luck vs skill ranks points and net separately", () => {
    const r = buildWrapped(i);
    // points: u1 6+3=9, u2 5+1=6, u3 0+3+1+0+1=5; net: u1 150, u2 -250, u3 100
    expect(r.room.luckVsSkill).toEqual([
      { userId: "u1", points: 9, netInr: 150, pointsRank: 1, netRank: 1 },
      { userId: "u2", points: 6, netInr: -250, pointsRank: 2, netRank: 3 },
      { userId: "u3", points: 5, netInr: 100, pointsRank: 3, netRank: 2 },
    ]);
    expect(r.people.u1.headline).toMatchObject({ rankByNet: 1, rankByPoints: 1, picks: 7, fixturesCovered: 7, roundsEntered: 3 });
  });
});

describe("agreement", () => {
  it("same-result and same-exact rates over fixtures both picked", () => {
    const fs = fixtures("a", WRAPPED_MIN.agreement);
    const picks = fs.flatMap((f, i) => [
      pk("u1", f.fixtureId, 1, 0),
      pk("u2", f.fixtureId, i < 2 ? 1 : i < 6 ? 2 : 0, i < 2 ? 0 : i < 6 ? 0 : 1),
    ]);
    const log: NullLog = [];
    const a = agreement(ctxOf({ fixtures: fs, picks }), log);
    expect(a[0]).toEqual({ a: "u1", b: "u2", sharedFixtures: WRAPPED_MIN.agreement, sameResultRate: 6 / WRAPPED_MIN.agreement, sameExactRate: 2 / WRAPPED_MIN.agreement });
    expect(a[1]).toEqual({ a: "u1", b: "u3", sharedFixtures: 0, sameResultRate: null, sameExactRate: null });
    expect(log.map((n) => [n.key, n.reason])).toEqual([["agreement.u1.u3", "no_data"], ["agreement.u2.u3", "no_data"]]);
  });
});

describe("photo finishes", () => {
  it("tiebreak, split pots and wins by one point", () => {
    const at = (d: number) => `2026-08-${d}T10:00:00.000Z`;
    const ctx = ctxOf({
      rounds: [
        gwRound(1, at(10), [], [res("u1", 400, { points: 10, isWinner: true }), res("u2", -200, { points: 10 }), res("u3", -200, { points: 4 })], { tiebreakUsed: "exacts" }),
        gwRound(2, at(17), [], [res("u1", 100, { points: 9, isWinner: true }), res("u2", 100, { points: 9, isWinner: true }), res("u3", -200, { points: 5 })], { tiebreakUsed: "split" }),
        gwRound(3, at(24), [], [res("u1", 400, { points: 12, isWinner: true }), res("u2", -200, { points: 11 }), res("u3", -200, { points: 8 })]),
        gwRound(4, at(31), [], [res("u1", 400, { points: 12, isWinner: true }), res("u2", -200, { points: 9 }), res("u3", -200, { points: 8 })]),
      ],
    });
    const p = photoFinishes(ctx);
    expect(p.tiebreak.map((r) => [r.gwNumber, r.winnerIds, r.margin])).toEqual([[1, ["u1"], 0]]);
    expect(p.split.map((r) => [r.gwNumber, r.winnerIds, r.margin])).toEqual([[2, ["u1", "u2"], 4]]);
    expect(p.byOnePoint.map((r) => [r.gwNumber, r.margin])).toEqual([[3, 1]]);
  });
});

describe("awards", () => {
  it("go to exactly one member, or null on a tie / no candidates", () => {
    const log: NullLog = [];
    expect(award(log, "x", [{ id: "u1", value: 3 }, { id: "u2", value: 5 }, { id: "u3", value: null }])).toEqual({ userId: "u2", value: 5, runnerUpValue: 3 });
    expect(award(log, "low", [{ id: "u1", value: 3 }, { id: "u2", value: 5 }], -1)).toEqual({ userId: "u1", value: 3, runnerUpValue: 5 });
    expect(award(log, "tie", [{ id: "u1", value: 5 }, { id: "u2", value: 5 }])).toBeNull();
    expect(award(log, "none", [{ id: "u1", value: null }])).toBeNull();
    expect(award(log, "zero", [{ id: "u1", value: 0 }, { id: "u2", value: -1 }], 1, true)).toBeNull();
    expect(log.map((n) => [n.key, n.reason])).toEqual([["awards.tie", "tie"], ["awards.none", "no_data"], ["awards.zero", "no_data"]]);
  });

  it("buildWrapped fills every award key and a signature scoreline per member", () => {
    const r = buildWrapped(roomInput());
    expect(Object.keys(r.room.awards).sort()).toEqual(["banker", "botBeater", "heartbreaker", "lastMinute", "maverick", "oracle", "signatureScoreline"]);
    expect(r.room.awards.oracle).toEqual({ userId: "u1", value: 3, runnerUpValue: 1 });
    expect(r.room.awards.maverick).toEqual({ userId: "u3", value: 1, runnerUpValue: 0 });
    expect(r.room.awards.signatureScoreline.u1).toEqual({ home: 1, away: 0, called: 4 }); // f1, f2, f5, f6
    // u1 150 / 400 staked, u2 -250 / 400; u3 entered too few rounds for a return on stake.
    expect(r.room.awards.banker).toEqual({ userId: "u1", value: 0.375, runnerUpValue: -0.625 });
    expect(r.people.u3.money.returnOnStake).toBeNull();
  });
});
