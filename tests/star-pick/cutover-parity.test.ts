// The Star pick cut-over lives in lib/star-pick.ts and is mirrored once in SQL
// (cashford.star_pick_applies). This test fails if the two drift apart.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STAR_PICK_FROM, seasonStartYear, starPickApplies } from "../../lib/star-pick";

const sql = readFileSync(new URL("../../supabase/migrations/20261205000001_star_pick.sql", import.meta.url), "utf8");

describe("Star pick cut-over", () => {
  it("SQL star_pick_applies uses the same season year and gameweek as STAR_PICK_FROM", () => {
    const start = sql.indexOf("function cashford.star_pick_applies");
    const fn = sql.slice(start, sql.indexOf("\n$$;", start));
    const y = STAR_PICK_FROM.seasonStartYear;
    const n = STAR_PICK_FROM.gameweek;
    expect(fn).toContain(`left(c.season, 4)::int > ${y}`);
    expect(fn).toContain(`left(c.season, 4)::int = ${y} and g.number >= ${n}`);
    expect(fn).toContain("c.format = 'league'");
    // The only other numeric literals allowed in the function are the year-shape regex and left(…, 4).
    const literals = [...fn.matchAll(/\b\d+\b/g)].map((m) => Number(m[0]));
    expect(new Set(literals)).toEqual(new Set([0, 9, 4, y, n]));
  });

  it("is keyed on season + number, not number alone", () => {
    expect(STAR_PICK_FROM).toEqual({ seasonStartYear: 2026, gameweek: 15 });
    expect(starPickApplies({ season: "2026-27", gameweekNumber: 14 })).toBe(false);
    expect(starPickApplies({ season: "2026-27", gameweekNumber: 15 })).toBe(true);
    expect(starPickApplies({ season: "2026-27", gameweekNumber: 38 })).toBe(true);
    expect(starPickApplies({ season: "2027-28", gameweekNumber: 1 })).toBe(true);
    expect(starPickApplies({ season: "2025-26", gameweekNumber: 38 })).toBe(false);
    expect(starPickApplies({ season: "2026/27", gameweekNumber: 15 })).toBe(true);
  });

  it("unknown season or number never turns the star on", () => {
    expect(starPickApplies({ season: null, gameweekNumber: 20 })).toBe(false);
    expect(starPickApplies({ season: undefined, gameweekNumber: 20 })).toBe(false);
    expect(starPickApplies({ season: "current", gameweekNumber: 20 })).toBe(false);
    expect(starPickApplies({ season: "2026-27", gameweekNumber: null })).toBe(false);
    expect(starPickApplies({ season: "2026-27", gameweekNumber: 15.5 })).toBe(false);
    expect(seasonStartYear(" 2026-27")).toBe(2026);
  });
});
