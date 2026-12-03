import { describe, expect, it } from "vitest";
import {
  attendance,
  bodyClock,
  buildHabits,
  buildMoney,
  deadline,
  deadlineBucket,
  kickoffBand,
  kickoffSlots,
  potRecord,
  returnOnStake,
  secondGuesser,
  settling,
} from "../../lib/wrapped-money";
import { roomSettling } from "../../lib/wrapped-room";
import { DEADLINE_BUCKETS, WRAPPED_MIN } from "../../lib/wrapped-rules";
import type { WrappedPayment } from "../../lib/wrapped-input";
import type { NullLog } from "../../lib/wrapped-util";
import { ctxOf, fixtures, fx, gwRound, lg, matchRound, pk, res } from "./helpers";

describe("money (per round only)", () => {
  const ctx = ctxOf({
    rounds: [
      matchRound("c1", "2026-06-10T10:00:00.000Z", [res("u1", 200), res("u2", -100), res("u3", -100)]),
      matchRound("c2", "2026-06-11T10:00:00.000Z", [res("u1", -100), res("u2", 100)]),
      gwRound(1, "2026-08-24T10:00:00.000Z", [], [res("u1", 400, { isWinner: true }), res("u2", -200), res("u3", -200)]),
      gwRound(2, "2026-08-31T10:00:00.000Z", [], [res("u1", -200), res("u2", 200, { isWinner: true })]),
      gwRound(3, "2026-09-07T10:00:00.000Z", [], [res("u1", 100, { isWinner: true }), res("u2", 100, { isWinner: true }), res("u3", -200)], { tiebreakUsed: "split" }),
    ],
  });

  it("return on stake = net / staked over entered settled rounds", () => {
    const m = buildMoney(ctx, "u1", []);
    expect(m).toMatchObject({ roundsEntered: 5, stakedInr: 800, netInr: 400, returnOnStake: 0.5 });
    expect(returnOnStake(0, 0)).toBeNull();
  });

  it("pot record: biggest pot won (higher net breaks a pot tie) and the average pot", () => {
    const p = potRecord(ctx, "u1")!;
    expect(p).toMatchObject({ entered: 3, won: 2, averagePotInr: 1600 / 3 });
    expect(p.biggestPotWon).toMatchObject({ roundId: "gw-1", gwNumber: 1, potInr: 600, netInr: 400, fixture: null });
    expect(potRecord(ctxOf({}), "u1")).toBeNull();
  });

  it("best and worst single round carry a label-able reference", () => {
    const m = buildMoney(ctx, "u1", []);
    expect(m.bestRound).toMatchObject({ roundId: "gw-1", kind: "gameweek", netInr: 400 });
    expect(m.worstRound).toMatchObject({ roundId: "gw-2", netInr: -200 });
    const cupOnly = ctxOf({
      fixtures: [fx("c9")],
      rounds: [matchRound("c9", "2026-06-10T10:00:00.000Z", [res("u1", -100), res("u2", 100)])],
    });
    expect(buildMoney(cupOnly, "u1", []).worstRound?.fixture?.fixtureId).toBe("c9");
  });

  it("return on stake is null under the round minimum", () => {
    const log: NullLog = [];
    const c = ctxOf({ rounds: [matchRound("c1", "2026-06-10T10:00:00.000Z", [res("u1", 100), res("u2", -100)])] });
    expect(buildMoney(c, "u1", log).returnOnStake).toBeNull();
    expect(log.find((n) => n.key === "money.returnOnStake")).toMatchObject({ reason: "thin_sample", sample: 1, min: WRAPPED_MIN.roundsForReturn });
  });
});

describe("settling up", () => {
  const t0 = "2026-07-20T10:00:00.000Z";
  const plus = (h: number) => new Date(Date.parse(t0) + h * 3_600_000).toISOString();
  const pay = (payer: string, receiver: string, amountInr: number, hours: number | null): WrappedPayment => ({
    payerUserId: payer, receiverUserId: receiver, amountInr, paidOn: "2026-07-20", loggedAt: t0, confirmedAt: hours == null ? null : plus(hours),
  });
  const payments = [pay("u2", "u1", 500, 4), pay("u3", "u1", 300, 10), pay("u1", "u2", 200, 1), pay("u3", "u2", 100, null)];

  it("per person totals and median confirm hours", () => {
    expect(settling(payments, "u1")).toEqual({ paidInr: 200, paidCount: 1, receivedInr: 800, receivedCount: 2, medianConfirmHours: 7 });
    expect(settling(payments, "u2")).toMatchObject({ receivedInr: 300, receivedCount: 2, medianConfirmHours: 1 });
    expect(settling(payments, "u3")).toMatchObject({ paidInr: 400, paidCount: 2, receivedCount: 0, medianConfirmHours: null });
  });

  it("room: fastest confirmer by median hours", () => {
    expect(roomSettling(ctxOf({ payments }), [])).toEqual({
      payments: 4,
      totalInr: 1100,
      fastestConfirmer: { userId: "u2", value: 1, runnerUpValue: 7 },
    });
  });
});

describe("habits", () => {
  it("deadline buckets at the thresholds", () => {
    expect(deadlineBucket(DEADLINE_BUCKETS.early)).toBe("early");
    expect(deadlineBucket(DEADLINE_BUCKETS.early - 1)).toBe("sameDay");
    expect(deadlineBucket(DEADLINE_BUCKETS.sameDay)).toBe("sameDay");
    expect(deadlineBucket(DEADLINE_BUCKETS.sameDay - 0.1)).toBe("lastHour");
    expect(deadlineBucket(DEADLINE_BUCKETS.lastHour)).toBe("lastHour");
    expect(deadlineBucket(DEADLINE_BUCKETS.lastHour - 0.1)).toBe("lastMinute");
  });

  it("deadline personality: median minutes between last save and lock", () => {
    const lock = Date.parse("2026-06-15T14:00:00.000Z");
    const before = (m: number) => new Date(lock - m * 60_000).toISOString();
    const fs = fixtures("d", 3);
    const c = ctxOf({ fixtures: fs, picks: [10, 30, 2000].map((m, i) => pk("u1", fs[i].fixtureId, 1, 0, { updatedAt: before(m) })) });
    const d = deadline(c, c.byUser.get("u1")!);
    expect(d).toMatchObject({ samples: 3, medianMinutesBeforeLock: 30, bucket: "lastHour" });
    expect(d.byMonth).toEqual([{ month: "2026-06", samples: 3, medianMinutesBeforeLock: null }]); // under the timing minimum
  });

  it("body clock buckets submit hours in IST", () => {
    const fs = fixtures("b", 3);
    const c = ctxOf({
      fixtures: fs,
      picks: [
        pk("u1", fs[0].fixtureId, 1, 0, { updatedAt: "2026-06-10T18:45:00.000Z" }), // 00:15 IST
        pk("u1", fs[1].fixtureId, 1, 0, { updatedAt: "2026-06-10T19:00:00.000Z" }), // 00:30 IST
        pk("u1", fs[2].fixtureId, 1, 0, { updatedAt: "2026-06-10T04:00:00.000Z" }), // 09:30 IST
      ],
    });
    const b = bodyClock(c, c.byUser.get("u1")!);
    expect(b.samples).toBe(3);
    expect(b.hours[0]).toBe(2);
    expect(b.hours[9]).toBe(1);
    expect(b.peakHour).toBe(0);
  });

  it("attendance per competition and the longest run across competitions", () => {
    const c = ctxOf({
      rounds: [
        matchRound("r1", "2026-06-10T10:00:00.000Z", [res("u1", 0), res("u3", 0)]),
        matchRound("r2", "2026-06-11T10:00:00.000Z", [res("u1", 0), res("u2", 0)]),
        matchRound("r3", "2026-06-12T10:00:00.000Z", [res("u1", 0), res("u3", 0)]),
        gwRound(1, "2026-08-24T10:00:00.000Z", [], [res("u1", 0), res("u3", 0)]),
        gwRound(2, "2026-08-31T10:00:00.000Z", [], [res("u1", 0), res("u3", 0)]),
      ],
    });
    const a = attendance(c, "u3");
    expect(a.byCompetition).toEqual({ wc: { entered: 2, available: 3, rate: 2 / 3 }, pl: { entered: 2, available: 2, rate: 1 } });
    expect(a.longestRun).toMatchObject({ length: 3, fromRef: "r-r3", toRef: "gw-2" });
    expect(attendance(ctxOf({}), "u3")).toEqual({ byCompetition: { wc: { entered: 0, available: 0, rate: null }, pl: { entered: 0, available: 0, rate: null } }, longestRun: null });
  });

  it("second-guesser: cup picks changed more than a minute after the first save", () => {
    const fs = fixtures("s", 4);
    const created = "2026-06-01T10:00:00.000Z";
    const after = (s: number) => new Date(Date.parse(created) + s * 1000).toISOString();
    const c = ctxOf({
      fixtures: [...fs, lg("l1", 1, 1, 0)],
      picks: [
        pk("u1", fs[0].fixtureId, 1, 0, { createdAt: created, updatedAt: after(30) }),
        pk("u1", fs[1].fixtureId, 1, 0, { createdAt: created, updatedAt: after(61) }),
        pk("u1", fs[2].fixtureId, 1, 0, { createdAt: created, updatedAt: after(7200) }),
        pk("u1", fs[3].fixtureId, 1, 0, { createdAt: null, updatedAt: after(7200) }),
        pk("u1", "l1", 1, 0, { createdAt: created, updatedAt: after(7200) }),
      ],
    });
    expect(secondGuesser(c.byUser.get("u1")!)).toEqual({ cupPicks: 3, changed: 2, rate: 2 / 3 });
    expect(buildHabits(c, "u1", []).secondGuesser).toBeNull(); // 3 < minimum
  });

  it("kickoff slots by IST weekday and hour band", () => {
    expect(kickoffBand(0)).toBe("lateNight");
    expect(kickoffBand(19)).toBe("evening");
    expect(kickoffBand(23)).toBe("night");
    const fs = Array.from({ length: WRAPPED_MIN.kickoffSlot }, (_, i) => fx(`k${i}`)); // Mon 19:30 IST
    const c = ctxOf({ fixtures: fs, picks: fs.map((f) => pk("u1", f.fixtureId, 1, 0)) });
    const s = kickoffSlots(c, c.byUser.get("u1")!);
    expect(s.byWeekday[0]).toEqual({ weekday: 0, graded: WRAPPED_MIN.kickoffSlot, pointsPerPick: 3 });
    expect(s.byWeekday[1]).toEqual({ weekday: 1, graded: 0, pointsPerPick: null });
    expect(s.byBand.find((b) => b.band === "evening")).toEqual({ band: "evening", graded: WRAPPED_MIN.kickoffSlot, pointsPerPick: 3 });
  });
});
