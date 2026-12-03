# Match-blocks golden sample — Plan 018

**Provenance: captured live.** `sample-data.json` is real Tottenham v Newcastle match data
(`shots`, `lineups`, `player_stats`) that Plan 018 used as its golden sample. The coercer,
derived-stat and render tests in `tests/phase7/` read it.

It used to live at `docs/design/throwaway/match-blocks-sample-data.json`, which was never
committed, so those four test files failed on every fresh clone. Keep it here, under version
control.
