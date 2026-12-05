// Star pick — the ONE place the cut-over lives (owner sign-off, Dec 2026).
//
// Each member stars exactly one prediction per gameweek; that match's points count double
// (exact 6 / right result 2 / miss 0). Exacts and goal error are NOT doubled, so tiebreakers
// are unchanged. A starred match that ends up void scores nothing, so the star is lost.
//
// Cut-over: every league-format competition from Gameweek 15 of the 2026-27 season, and every
// gameweek of every later season. Keyed on (season start year, gameweek number), never on the
// number alone, so next season's GW1-14 keep the star.
//
// The SQL side mirrors these two numbers in cashford.star_pick_applies() (migration
// 20261205000001_star_pick.sql). tests/star-pick/cutover-parity.test.ts fails if they drift.

export const STAR_PICK_FROM = { seasonStartYear: 2026, gameweek: 15 } as const;

export const STAR_PICK_MULTIPLIER = 2;

/** "2026-27" → 2026, "2026/27" → 2026; anything without a leading year → null. */
export function seasonStartYear(season: string | null | undefined): number | null {
  if (typeof season !== "string") return null;
  const m = /^(\d{4})/.exec(season.trim());
  return m ? Number(m[1]) : null;
}

/**
 * True when Star pick is in force for this gameweek. Unknown season or number → false, so a
 * caller that cannot tell renders and scores exactly as before the feature.
 */
export function starPickApplies(input: {
  season: string | null | undefined;
  gameweekNumber: number | null | undefined;
}): boolean {
  const year = seasonStartYear(input.season);
  const n = input.gameweekNumber;
  if (year == null || typeof n !== "number" || !Number.isInteger(n)) return false;
  if (year > STAR_PICK_FROM.seasonStartYear) return true;
  return year === STAR_PICK_FROM.seasonStartYear && n >= STAR_PICK_FROM.gameweek;
}

/** The starred fixture among DB pick rows (`is_star`), or null. */
export function starFixtureIdFromRows(
  rows: readonly { fixture_id?: string | null; is_star?: boolean | null }[] | null | undefined,
): string | null {
  for (const row of rows ?? []) {
    if (row?.is_star === true && typeof row.fixture_id === "string") return row.fixture_id;
  }
  return null;
}
