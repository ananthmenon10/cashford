// Small club badges for gameweek screens. Premier League clubs use the badge the Fantasy Premier
// League site serves (keyed by the club's stable FPL "code", not the per-season team id). Anything
// else falls back to the crest stored on the team row (ESPN), then to no image at all.

const FPL_BADGE_BASE = "https://resources.premierleague.com/premierleague/badges/50/t";

// Normalised club name → FPL code. Both the FPL spelling and the full club name are listed, so a
// team row created by either data source resolves. Codes verified against bootstrap-static
// (2026-27) and checked by eye on 2026-12-21.
const FPL_CODES: Record<string, number> = {
  arsenal: 3,
  "aston villa": 7,
  villa: 7,
  bournemouth: 91,
  "afc bournemouth": 91,
  brentford: 94,
  brighton: 36,
  "brighton and hove albion": 36,
  "brighton hove albion": 36,
  chelsea: 8,
  coventry: 9,
  "coventry city": 9,
  "crystal palace": 31,
  palace: 31,
  everton: 11,
  fulham: 54,
  hull: 88,
  "hull city": 88,
  ipswich: 40,
  "ipswich town": 40,
  leeds: 2,
  "leeds united": 2,
  liverpool: 14,
  "man city": 43,
  "manchester city": 43,
  "man utd": 1,
  "man united": 1,
  "manchester united": 1,
  newcastle: 4,
  "newcastle united": 4,
  "nottm forest": 17,
  "nottingham forest": 17,
  forest: 17,
  spurs: 6,
  tottenham: 6,
  "tottenham hotspur": 6,
  sunderland: 56,
};

export function normaliseClubName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/\bfc\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function fplBadgeUrl(name: string | null | undefined): string | null {
  if (!name) return null;
  const code = FPL_CODES[normaliseClubName(name)];
  return code ? `${FPL_BADGE_BASE}${code}.png` : null;
}

/** Badge for a club: FPL first, then the stored crest, else null (the UI draws initials). */
export function teamBadgeUrl(name: string | null | undefined, storedCrest?: string | null): string | null {
  return fplBadgeUrl(name) ?? (storedCrest && /^https:\/\//.test(storedCrest) ? storedCrest : null);
}
