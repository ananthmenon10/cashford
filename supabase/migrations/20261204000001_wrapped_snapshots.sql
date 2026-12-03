-- Cashford 2026 Wrapped — frozen year-in-review snapshots, one row per (league, year, member).
-- Plan: docs/plans/2026-12-04-020-wrapped-plan.md
--
-- Additive and idempotent: re-running the whole file is a no-op. Nothing here touches an
-- existing table. Rows are written once per generation by the service role
-- (app/api/wrapped/generate → lib/wrapped-load.ts saveWrappedSnapshots); members read their
-- league's rows through RLS; the public share page reads by share_token with the service role.
--
-- NOT APPLIED by the authoring agent. Apply via the Management API (see CLAUDE.md):
--   SCRATCH=/tmp; PAT=$SUPABASE_ACCESS_TOKEN; REF=fwqgyycqnslafpcetjqo
--   python3 -c "import json;open('$SCRATCH/b.json','w').write(json.dumps({'query':open('supabase/migrations/20261204000001_wrapped_snapshots.sql').read()}))"
--   curl -s -X POST "https://api.supabase.com/v1/projects/$REF/database/query" \
--     -H "Authorization: Bearer $PAT" -H "Content-Type: application/json" --data @"$SCRATCH/b.json"

begin;

create table if not exists cashford.wrapped_snapshots (
  league_id    uuid not null references cashford.leagues(id)  on delete restrict,
  user_id      uuid not null references cashford.profiles(id) on delete restrict,
  year         int  not null,
  payload      jsonb not null,
  -- Opaque, unguessable public link id (app mints randomBytes(24).base64url = 32 chars) and
  -- kept stable across re-generations. Same DB backstop as knockout_brackets.share_token.
  share_token  text unique not null,
  freeze_at    timestamptz not null,
  generated_at timestamptz not null default now(),
  primary key (league_id, year, user_id),
  constraint chk_wrapped_share_token_len check (length(share_token) >= 32)
);

create index if not exists idx_wrapped_snapshots_league_year
  on cashford.wrapped_snapshots (league_id, year);

-- ============================================================
-- RLS — league members read their league's snapshots; writes are service-role only.
-- ============================================================
alter table cashford.wrapped_snapshots enable row level security;

drop policy if exists wrapped_snapshots_select on cashford.wrapped_snapshots;
create policy wrapped_snapshots_select on cashford.wrapped_snapshots
  for select to authenticated
  using (league_id in (select cashford.my_league_ids()));
-- No insert/update/delete policies: generation is service-role only.

-- ============================================================
-- REALTIME: never broadcast snapshots (Realtime bypasses read RLS and rows carry share tokens).
-- ============================================================
do $$
begin
  if exists (select 1 from pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = 'cashford'
               and tablename = 'wrapped_snapshots') then
    execute 'alter publication supabase_realtime drop table cashford.wrapped_snapshots';
  end if;
end;
$$;

-- ============================================================
-- GRANTS — the schema's default privileges (20260618000001) grant all to anon/authenticated on
-- new tables; match the posture to intent (read-only for members, nothing for anon), as
-- fixture_insights (20260620000005) and the gameweek tables (20260727000002) do.
-- ============================================================
revoke all                    on cashford.wrapped_snapshots from anon;
revoke insert, update, delete on cashford.wrapped_snapshots from authenticated;
grant select                  on cashford.wrapped_snapshots to authenticated;
grant all                     on cashford.wrapped_snapshots to service_role;

commit;
