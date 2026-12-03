# Plan 014 — Matches list as a point grid (A2)

Queued behind Plan 013 (L1 + H3 + kickoff ordering). Start once 013 is live on prod.
Mockup: docs/design/throwaway/matches-list-variants.html, variant A2.

## What changes
- Home Matches tab and league Matches list, for a **locked** gameweek (live or settled), render a grid:
  rows = fixtures in kickoff order; left block = teams, kickoff/minute, actual score (dash before kickoff);
  one column per player who **submitted an entry** for that gameweek; cell = pick + points (0/1/3, colour by verdict).
- Column header: initials, full name on tap; player's gameweek total in the header.
- Same grid stays after all fixtures settle. No separate "complete" treatment.
- Open gameweek (before lock) is unchanged.

## Layout rules
- Largest type that fits; readability over density.
- ≤4 entrants: all columns fit at 390px, no scroll.
- ≥5 entrants: pin the fixture/score block and the viewer's own column; other columns scroll horizontally with a visible edge cue.
- Rows not yet kicked off show picks with no points shown.

## Execution
Luna (high effort) codes, Sonnet verifies (typecheck, vitest, build, review), Opus manages; staging QC by Ananth before prod.
Points come from lib/gameweek-points.ts per-fixture verdicts — do not change scoring files.
