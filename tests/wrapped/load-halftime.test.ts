import { describe, expect, it } from "vitest";
import { derivedHalfTime } from "@/lib/wrapped-load";

const g = (minute: number, side: "home" | "away") => ({ minute, side, scorer: null });

describe("derivedHalfTime", () => {
  it("is null without a goal timeline", () => {
    expect(derivedHalfTime(null)).toBeNull();
  });

  it("is 0-0 for a known goalless match", () => {
    expect(derivedHalfTime([])).toEqual({ home: 0, away: 0 });
  });

  it("counts goals up to the 45th minute per side and ignores later ones", () => {
    expect(derivedHalfTime([g(12, "home"), g(45, "away"), g(60, "home"), g(94, "away")])).toEqual({
      home: 1,
      away: 1,
    });
  });

  it("refuses to guess when a goal sits in the folded stoppage-time band", () => {
    expect(derivedHalfTime([g(12, "home"), g(47, "away")])).toBeNull();
    expect(derivedHalfTime([g(46, "home")])).toBeNull();
    expect(derivedHalfTime([g(53, "home")])).toBeNull();
    expect(derivedHalfTime([g(54, "home")])).toEqual({ home: 0, away: 0 });
  });
});
