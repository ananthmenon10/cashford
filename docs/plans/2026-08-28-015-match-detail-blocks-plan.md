# Plan 015 — Match detail page: replace raw JSON blocks

Bug report (Ananth, 28 Aug): /m/<fixtureId> shows JSON objects, incl. the Team news section of upcoming matches.
Cause: components/Phase4MatchDetailPage.tsx `JsonRows` (JSON.stringify placeholder) is used by `Block` for every
insight that never got a real renderer. Only odds/model/form/H2H/table have real modules
(components/matches/MatchInsightModules.tsx). Only this route is affected.

## Fix
Delete `JsonRows`. Every block gets a real rendering or is not shown. Shapes come from lib/match-detail.ts
(`MatchDetailView`) and the pollers that fill `fixture_insights` / match data — read the actual row shapes
before rendering, never guess field names; where a shape is loose (`unknown[]`), inspect a real row via the
Supabase Management API read query (CLAUDE.md) and type it at the DTO boundary.

Render:
- Header scorers (`header.scorers.lines`): one line under the score, home scorers left, away right, minute in mono.
- Team news (`teamNews.home/away`: {player, reason, status}): two club columns; status badge (out/doubtful/suspended
  from the FPL status letter), player name, reason in muted text. Empty club column says "No news".
- Commentary (`{minute, text}`): minute-stamped lines, newest first for live, oldest first for finished.
- Timeline (`keyEvents.timeline`): minute · icon/label (goal, card, sub, VAR) · player · club side.
- Match stats (`teamStats.rows`): label row with home value left, away value right, and a two-tone bar.
- Expected goals (`xg`): two big numbers home/away + provider/model line.
- Player of the match (`ratings.potm`, `others`): name + rating card, then a short list.
- Retrospective (`retrospective.line`): plain paragraph (it is already a string).
Hide until designed (no JSON fallback, log under Deviations): predicted XI, player stats, shot map, momentum, lineups.
Keep the `Source` footer (source · age) on every block. Use existing tokens and MATCH_COPY for all strings
(copy-scan manifest). Same treatment in pre / live / post states.

## Tests
Component tests per block with realistic rows; a test asserting the page never renders a `<pre>`; typecheck, vitest, build.

## Execution
Luna (high effort) codes, Sonnet verifies, Opus manages. Branch feature/cashford-2 (already carries Plan 014,
uncommitted nothing). Commit on branch, deploy + alias staging. Do not push main.
