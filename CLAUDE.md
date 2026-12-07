# Cashford — repo guide

Score-prediction and settle-up game for friend groups, now run on Premier League gameweeks
(the World Cup 2026 game is kept as an archive). Correct predictors split the others' stakes;
the app tracks net dues per league.

> Inherits `~/AI/projects/CLAUDE.md`. This file adds Cashford-specific facts.

## Repo & deploy
- GitHub: `ananthmenon10/cashford` (private). Prod: **https://cashford.vercel.app**.
- **Push to `main` → Vercel auto-deploys prod.** Branch for safe iteration.
- **Staging:** `vercel deploy --yes` → `vercel alias set <deployment-url> cashford-staging.vercel.app`.
- **Version stamp:** run `node scripts/stamp-version.mjs` before a prod release, commit, then push.
- **Commits:** conventional.
- Only commit/push when asked. **Never `git add .`**: the tree holds untracked ops files
  (for example `scripts/verify-all.sh`, `scripts/set-test-passwords.mjs`, `scripts/demo-seed/`).
  Stage files by name.

## Supabase & migrations
- Project ref **`fwqgyycqnslafpcetjqo`**; schema `cashford`. Migrations in `supabase/migrations/`.
- **Applying DDL:** the CLI is **not linked**, there is **no DB password** in env, and the
  service-role key **cannot run DDL**. Use the **Management API** with the PAT in `.env.local`
  (`SUPABASE_ACCESS_TOKEN`, `sbp_…`):
  ```bash
  SCRATCH=/tmp; PAT=$SUPABASE_ACCESS_TOKEN; REF=fwqgyycqnslafpcetjqo
  python3 -c "import json;open('$SCRATCH/b.json','w').write(json.dumps({'query':open('supabase/migrations/<file>.sql').read()}))"
  curl -s -X POST "https://api.supabase.com/v1/projects/$REF/database/query" \
    -H "Authorization: Bearer $PAT" -H "Content-Type: application/json" --data @"$SCRATCH/b.json"
  ```
  The same endpoint runs read queries for inspection (`{"query":"select …"}`).
- **One shared DB** (no staging DB): additive migrations are safe; destructive ones are not.
- **Don't touch settlement or scoring without strong tests.**
- Reads of `fixture_match_data` must name their columns (`select("*")` there caused the Sept 2026
  egress overage). `tests/fixture-match-data-select.test.ts` checks this.

## Cron
`app/api/cron/tick/route.ts`, driven by Supabase pg_cron every minute (no Vercel cron config). To run
every step by hand: send the header `x-tick-manual: 1` on a Bearer-authorized call (keeps the secret
out of URLs), or use `?secret=` for an ops curl.

## Env vars (`.env.local`, gitignored — names only, never echo values)
`NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_ANON_KEY` · `SUPABASE_SERVICE_ROLE_KEY` ·
`SUPABASE_ACCESS_TOKEN` · `CRON_SECRET` · `API_FOOTBALL_KEY` (legacy) · `CASHFORD_ANANTH_PASSWORD` ·
`CASHFORD_TEST_PASSWORD`.

## Verify before "done"
`npm run verify` (typecheck, vitest, phase 4 safety; offline), then `npm run build`. Authed screens
need a real login: QC on staging via the user's logged-in Chrome (`claude-in-chrome`); a browser
without his login can't reach those screens.

## Leagues & QC safety
- **Real leagues — never write-test (no test picks):** **Solid Yenne Boys**, **KK Bois**, **PES Bois**.
- **Test League** is safe for writes, but uses placeholder teams (Gamma/Delta) with no ESPN ids, so
  it shows no real odds or insights. Members: `test{a,b,c,d}@cashford.internal`, `ananth@cashford.internal`.
- **Viewing** any league's screens is read-only-safe (the match page's insights cold-fill writes
  only to the `fixture_insights` cache, never a user pick).

Design system: `docs/design/Cashford System.dc.html`. Plans: `docs/plans/`.
