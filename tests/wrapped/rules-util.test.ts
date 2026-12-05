import { describe, expect, it } from "vitest";
import { DEADLINE_BUCKETS, KICKOFF_BANDS, WRAPPED_MIN } from "../../lib/wrapped-rules";
import {
  competitionRank,
  dayKey,
  gate,
  longestRun,
  median,
  monthKey,
  monthSpan,
  nextDay,
  rate,
  uniqueBest,
  zonedParts,
  type NullLog,
} from "../../lib/wrapped-util";

describe("minimum-sample constants", () => {
  it("are positive integers", () => {
    for (const [k, v] of Object.entries(WRAPPED_MIN)) {
      expect(Number.isInteger(v), k).toBe(true);
      expect(v, k).toBeGreaterThan(0);
    }
  });

  it("deadline buckets descend and kickoff bands tile the day", () => {
    expect(DEADLINE_BUCKETS.early).toBeGreaterThan(DEADLINE_BUCKETS.sameDay);
    expect(DEADLINE_BUCKETS.sameDay).toBeGreaterThan(DEADLINE_BUCKETS.lastHour);
    expect(KICKOFF_BANDS[0][1]).toBe(0);
    expect(KICKOFF_BANDS[KICKOFF_BANDS.length - 1][2]).toBe(24);
    for (let i = 1; i < KICKOFF_BANDS.length; i++) expect(KICKOFF_BANDS[i][1]).toBe(KICKOFF_BANDS[i - 1][2]);
  });

  it("gate builds at the minimum, records thin_sample below it and no_data at zero", () => {
    const log: NullLog = [];
    expect(gate(log, "u1", "k", 5, 5, () => "ok")).toBe("ok");
    expect(gate(log, "u1", "k", 4, 5, () => "ok")).toBeNull();
    expect(gate(log, "u1", "k", 0, 5, () => "ok")).toBeNull();
    expect(log).toEqual([
      { scope: "u1", key: "k", reason: "thin_sample", sample: 4, min: 5 },
      { scope: "u1", key: "k", reason: "no_data", sample: 0, min: 5 },
    ]);
  });
});

describe("time zone helpers (IST)", () => {
  const TZ = "Asia/Kolkata";
  it("parts, month and day keys", () => {
    expect(zonedParts("2026-06-30T19:00:00.000Z", TZ)).toEqual({ year: 2026, month: 7, day: 1, hour: 0, minute: 30, weekday: 2 });
    expect(monthKey("2026-12-31T18:29:00.000Z", TZ)).toBe("2026-12");
    expect(monthKey("2026-12-31T18:30:00.000Z", TZ)).toBe("2027-01");
    expect(dayKey("2026-06-15T14:00:00.000Z", TZ)).toBe("2026-06-15");
  });

  it("month spans and day stepping", () => {
    expect(monthSpan("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(nextDay("2026-06-30")).toBe("2026-07-01");
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
  });
});

describe("numbers and tie-breaks", () => {
  it("rate / median", () => {
    expect(rate(1, 0)).toBeNull();
    expect(rate(1, 2, 3)).toBeNull();
    expect(rate(1, 4, 3)).toBe(0.25);
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it("competition ranking shares ranks on ties", () => {
    expect(competitionRank({ b: 10, a: 10, c: 3 })).toEqual({ a: 1, b: 1, c: 3 });
  });

  it("uniqueBest is null on a tie at the top", () => {
    expect(uniqueBest([{ id: "a", value: 2 }, { id: "b", value: 2 }])).toBeNull();
    expect(uniqueBest([{ id: "a", value: 2 }, { id: "b", value: 1 }], -1)).toEqual({ id: "b", value: 1, runnerUp: 2 });
    expect(uniqueBest([{ id: "a", value: 2 }])).toEqual({ id: "a", value: 2, runnerUp: null });
    expect(uniqueBest([])).toBeNull();
  });

  it("longestRun picks the earliest of equal runs", () => {
    expect(longestRun([1, 1, 0, 1, 1, 0], (x) => x === 1)).toEqual({ start: 0, end: 1, length: 2 });
    expect(longestRun([0, 0], (x) => x === 1)).toBeNull();
  });
});
