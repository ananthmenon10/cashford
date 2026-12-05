-- Star pick (owner sign-off Dec 2026). Each member stars ONE prediction per gameweek; its points
-- count double (exact 6 / result 2 / miss 0). Exacts and goal error are not doubled. A starred
-- match that is void scores nothing. From Gameweek 15 of the 2026-27 season onwards, in every
-- league; GW14 and earlier are untouched.
--
-- The scoring MATH stays in lib/gameweek-points.ts. This migration only stores the star, enforces
-- the entry rules, copies it on mirror, and puts it in the settlement snapshot.
--
-- SAFE TO APPLY BEFORE THE NEW APP DEPLOYS — every change is additive or same-signature:
--   * gameweek_picks.is_star is NOT NULL DEFAULT false: a metadata-only add (no rewrite), every
--     existing row reads false, and every existing INSERT that does not name it still works.
--   * NO function gains a parameter, so no overload is created and no PostgREST rpc call can
--     become ambiguous. The star travels INSIDE the existing p_picks jsonb array as an extra
--     "is_star" key, which the old routines' jsonb_to_recordset column lists simply ignored.
--     enter_gameweek / update_gameweek_picks / mirror_gameweek_entry keep their exact signatures,
--     grants and return keys (one key, star_fixture_id, is added to the entry routines' result).
--   * The deployed app never sends "is_star", so the new rule "a star is required from GW15"
--     applies only to callers that send the key (see write_gameweek_entry). Old-app writes keep
--     working for every gameweek, and an old-app edit preserves an existing star.
--   * claim_gameweek_settlement adds 'star_pick' to its snapshot, and "is_star": true on a starred
--     pick only when star_pick is true. The deployed worker ignores unknown keys, so it scores as
--     today; a GW14 snapshot's pick objects are byte-identical to before.
--   * RLS: the star lives on gameweek_picks, so the existing reveal policy (own picks, or anyone's
--     after the deadline) hides it exactly like a scoreline. No policy changes.
--
-- Cut-over: cashford.star_pick_applies(). Mirrors lib/star-pick.ts STAR_PICK_FROM;
-- tests/star-pick/cutover-parity.test.ts fails if the two drift.
--
-- Idempotent: re-running the whole file is a no-op. One transaction.

begin;

-- ============================================================
-- 1. The star column + one star per entry
-- ============================================================
alter table cashford.gameweek_picks
  add column if not exists is_star boolean not null default false;

create unique index if not exists gameweek_picks_one_star_per_entry
  on cashford.gameweek_picks (entry_id) where is_star;

-- ============================================================
-- 2. Cut-over — (season start year, gameweek number), never the number alone, so the next
--    season keeps the star from its GW1. A league-format competition only. A season string
--    without a leading year means "no star" (never guess).
-- ============================================================
create or replace function cashford.star_pick_applies(p_gameweek_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select c.format = 'league'
           and c.season ~ '^[0-9]{4}'
           and (left(c.season, 4)::int > 2026
                or (left(c.season, 4)::int = 2026 and g.number >= 15))
      from cashford.gameweeks g
      join cashford.competitions c on c.id = g.competition_id
     where g.id = p_gameweek_id
  ), false);
$$;

-- ============================================================
-- 3. Backstop: no write path can put a star on a pre-cut-over gameweek. The routines below
--    never try; this catches a future bug loudly instead of letting it double a GW14 pick.
-- ============================================================
create or replace function cashford.guard_gameweek_pick_star()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_star and not cashford.star_pick_applies(new.gameweek_id) then
    raise exception 'Star pick starts from Gameweek 15';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_gameweek_pick_star on cashford.gameweek_picks;
create trigger trg_guard_gameweek_pick_star
  before insert or update of is_star on cashford.gameweek_picks
  for each row when (new.is_star)
  execute function cashford.guard_gameweek_pick_star();

-- ============================================================
-- 4. Entry + edit — same signature (uuid, uuid, jsonb, boolean). Body = 20260727000002 §16
--    plus the STAR PICK blocks.
-- ============================================================
create or replace function cashford.write_gameweek_entry(
  p_league_id        uuid,
  p_gameweek_id      uuid,
  p_picks            jsonb,
  p_require_existing boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_contest  record;
  v_gw       record;
  v_lc       record;
  v_mc       record;
  v_lc_from  int;
  v_mc_from  int;
  v_entry_id uuid;
  v_existing boolean;
  v_active   int;
  v_given    int;
  v_distinct int;
  v_missing  int;
  -- Star pick (this migration)
  v_star_applies  boolean;
  v_star_protocol boolean;
  v_stars         int;
  v_prev_star     uuid;
  v_new_star      uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_league_id is null or p_gameweek_id is null then
    raise exception 'league and gameweek are required';
  end if;
  if p_picks is null or jsonb_typeof(p_picks) <> 'array' then
    raise exception 'picks must be an array';
  end if;

  -- §0.6 step 2. Single-gameweek path, so no competition gate.
  perform cashford.lock_gameweeks(array[p_gameweek_id]);

  -- Step 4: the contest row first.
  select * into v_contest from cashford.gameweek_contests
   where league_id = p_league_id and gameweek_id = p_gameweek_id
   for update;
  if not found then
    raise exception 'no pot for this league and gameweek';
  end if;

  select * into v_gw from cashford.gameweeks where id = p_gameweek_id;
  if v_gw.competition_id <> v_contest.competition_id then
    raise exception 'gameweek does not belong to this pot''s competition';
  end if;

  -- L1: the deadline is checked AFTER the locks, on clock_timestamp() — now() is
  -- transaction-start time, so a request that waited on a lock past the deadline must still
  -- be rejected.
  if v_contest.status <> 'open' then
    raise exception 'this gameweek is closed';
  end if;
  if clock_timestamp() >= v_contest.deadline_at then
    raise exception 'the deadline has passed';
  end if;

  -- L9 + leave/archive serialization: lock the eligibility rows while validating, so an entry
  -- validated as eligible cannot interleave with a concurrent leave or archive.
  -- FOR NO KEY UPDATE, not FOR UPDATE — see the lock-order note at the top of this file.
  select * into v_lc from cashford.league_competitions
   where league_id = p_league_id and competition_id = v_contest.competition_id
   for no key update;
  if not found or v_lc.status <> 'active' then
    raise exception 'this league is not playing this competition';
  end if;

  -- Read AFTER the league_competitions lock: archive_league takes that same lock before it
  -- touches either row, so this cannot see a half-archived league.
  if (select status from cashford.leagues where id = p_league_id) = 'archived' then
    raise exception 'this league is archived';
  end if;

  select * into v_mc from cashford.member_competitions
   where league_id = p_league_id and user_id = v_uid
     and competition_id = v_contest.competition_id
   for no key update;
  if not found then raise exception 'you are not a member of this league'; end if;
  if v_mc.left_at is not null then raise exception 'you have left this league'; end if;

  -- Eligibility compares gameweek NUMBERS within the competition, not uuids. A NULL boundary
  -- at either level is NOT YET ELIGIBLE (pending backfill) — never "eligible from the start".
  select g.number into v_lc_from from cashford.gameweeks g
   where g.id = v_lc.eligible_from_gameweek_id;
  select g.number into v_mc_from from cashford.gameweeks g
   where g.id = v_mc.eligible_from_gameweek_id;
  if v_lc_from is null or v_lc_from > v_gw.number then
    raise exception 'this league is not eligible for this gameweek yet';
  end if;
  if v_mc_from is null or v_mc_from > v_gw.number then
    raise exception 'you joined after this gameweek started';
  end if;

  -- L1 completeness: a pick for EVERY effective-active fixture, and nothing else. Extras are
  -- rejected loudly rather than silently dropped — a pick for an excluded or other-gameweek
  -- fixture means the client is working from a stale fixture list.
  --
  -- p_picks is re-expanded with jsonb_to_recordset in each query below rather than staged in a
  -- temp table: an ON COMMIT DROP temp table invalidates this function's cached plans between
  -- transactions, and pg_temp is not on the (deliberately empty) search_path.
  select count(*), count(distinct (e->>'fixture_id')) into v_given, v_distinct
    from jsonb_array_elements(p_picks) e;
  if v_given <> v_distinct then
    raise exception 'two predictions for the same fixture';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_picks)
                    as x(fixture_id uuid, pred_home int, pred_away int)
     where x.fixture_id is null or x.pred_home is null or x.pred_away is null
        or x.pred_home not between 0 and 99 or x.pred_away not between 0 and 99
  ) then
    raise exception 'every prediction must be a whole number between 0 and 99';
  end if;

  -- STAR PICK (20261205000001). A pick may carry "is_star": true|false. The rule is checked
  -- here, under the locks, because `authenticated` can call this routine directly.
  --   * at most one star, ever;
  --   * a star is refused before the cut-over (cashford.star_pick_applies);
  --   * from the cut-over a star is REQUIRED — but only from a caller that speaks the star
  --     protocol, i.e. sends the "is_star" key at all. The app deployed before this migration
  --     never sends it and must keep working unchanged while this migration is live ahead of
  --     the new app; such a caller writes a starless entry, which scores with no doubling
  --     (the owner's rule for existing GW15 entries) and keeps any star the entry already had.
  if exists (select 1 from jsonb_array_elements(p_picks) e
              where e ? 'is_star' and jsonb_typeof(e->'is_star') <> 'boolean') then
    raise exception 'is_star must be true or false';
  end if;
  v_star_applies  := cashford.star_pick_applies(p_gameweek_id);
  v_star_protocol := exists (select 1 from jsonb_array_elements(p_picks) e where e ? 'is_star');
  select count(*) into v_stars
    from jsonb_array_elements(p_picks) e where (e->>'is_star')::boolean is true;
  if v_stars > 1 then
    raise exception 'only one Star pick per gameweek';
  end if;
  if v_stars = 1 and not v_star_applies then
    raise exception 'Star pick starts from Gameweek 15';
  end if;
  if v_star_applies and v_star_protocol and v_stars = 0 then
    raise exception 'star one of your picks — a Star pick is part of your entry';
  end if;
  select (e->>'fixture_id')::uuid into v_new_star
    from jsonb_array_elements(p_picks) e where (e->>'is_star')::boolean is true;

  select count(*) into v_active
    from cashford.gameweek_effective_fixtures(p_gameweek_id) ef
   where ef.eff_state = 'active';
  if v_active = 0 then
    raise exception 'this gameweek has no fixtures to predict';
  end if;

  select count(*) into v_missing
    from cashford.gameweek_effective_fixtures(p_gameweek_id) ef
   where ef.eff_state = 'active'
     and not exists (select 1 from jsonb_to_recordset(p_picks) as x(fixture_id uuid)
                      where x.fixture_id = ef.fixture_id);
  if v_missing > 0 then
    raise exception 'a prediction is missing for % of % fixtures', v_missing, v_active;
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_picks) as x(fixture_id uuid)
     where not exists (select 1 from cashford.gameweek_effective_fixtures(p_gameweek_id) ef
                        where ef.fixture_id = x.fixture_id and ef.eff_state = 'active')
  ) then
    raise exception 'a prediction refers to a fixture that is not in this gameweek';
  end if;

  select id into v_entry_id from cashford.gameweek_entries
   where gameweek_contest_id = v_contest.id and user_id = v_uid
   for update;
  v_existing := v_entry_id is not null;

  if p_require_existing and not v_existing then
    raise exception 'you have not entered this gameweek yet';
  end if;

  if not v_existing then
    insert into cashford.gameweek_entries
      (gameweek_contest_id, league_id, gameweek_id, competition_id, user_id, status)
    values (v_contest.id, p_league_id, p_gameweek_id, v_contest.competition_id, v_uid, 'entered')
    returning id into v_entry_id;
  else
    -- 'locked_in' and 'invalid' are post-deadline states; the deadline check above already
    -- rules them out, so anything here is 'entered' or 'needs_update' and becomes complete.
    update cashford.gameweek_entries
       set status = 'entered', updated_at = now()
     where id = v_entry_id;
  end if;

  -- L2/L4: replace the picks for the fixtures that are effective-active NOW, and only those.
  -- A pick for a fixture that has since gone void is KEPT: L4 promises that if the fixture
  -- returns before the deadline the original prediction still counts, and deleting it here
  -- would leave the entry incomplete and eventually invalid. The entry row is permanent.
  --
  -- Star pick: a star-protocol write states the star outright, so every flag on the entry is
  -- cleared first — including one on a kept void pick, which is how a member moves a star off a
  -- called-off match before the deadline (one star per entry is a partial unique index). A
  -- legacy write keeps whatever star the entry had: the re-inserted pick for that fixture gets
  -- its flag back, and a kept void pick keeps its own.
  select p.fixture_id into v_prev_star
    from cashford.gameweek_picks p where p.entry_id = v_entry_id and p.is_star;
  if v_star_protocol then
    update cashford.gameweek_picks set is_star = false
     where entry_id = v_entry_id and is_star;
  else
    v_new_star := case when v_star_applies then v_prev_star end;
  end if;

  delete from cashford.gameweek_picks p
   where p.entry_id = v_entry_id
     and exists (select 1 from cashford.gameweek_effective_fixtures(p_gameweek_id) ef
                  where ef.fixture_id = p.fixture_id and ef.eff_state = 'active');
  insert into cashford.gameweek_picks
    (entry_id, membership_id, gameweek_id, fixture_id, competition_id, pred_home, pred_away,
     is_star)
  select v_entry_id, gf.id, p_gameweek_id, x.fixture_id, v_contest.competition_id,
         x.pred_home, x.pred_away,
         v_new_star is not null and x.fixture_id = v_new_star
    from jsonb_to_recordset(p_picks) as x(fixture_id uuid, pred_home int, pred_away int)
    join cashford.gameweek_fixtures gf
      on gf.gameweek_id = p_gameweek_id and gf.fixture_id = x.fixture_id
     and gf.state = 'active';

  -- 'star_fixture_id' is new and only ever extra: callers that read the old keys are unaffected.
  return jsonb_build_object('entry_id', v_entry_id, 'status', 'entered',
                            'picks', v_given, 'created', not v_existing,
                            'gameweek_contest_id', v_contest.id,
                            'star_fixture_id', (select p.fixture_id from cashford.gameweek_picks p
                                                 where p.entry_id = v_entry_id and p.is_star));
end;
$$;


-- ============================================================
-- 5. Mirror — same signature. Body = 20260731000002 plus the star copy.
-- ============================================================
create or replace function cashford.mirror_gameweek_entry(
  p_from_league_id uuid,
  p_gameweek_id uuid,
  p_targets jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_gw        record;
  v_src       record;
  v_target    record;
  v_contest   record;
  v_lc        record;
  v_mc        record;
  v_lc_from   int;
  v_mc_from   int;
  v_errors    jsonb := '[]'::jsonb;
  v_created   jsonb := '[]'::jsonb;
  v_err       text;
  v_entry_id  uuid;
  v_n         int;
  v_distinct  int;
  v_active    int;
  v_copied_active int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_targets is null or jsonb_typeof(p_targets) <> 'array'
     or jsonb_array_length(p_targets) = 0 then
    raise exception 'pick at least one league to mirror into';
  end if;

  perform cashford.lock_gameweeks(array[p_gameweek_id]);
  select * into v_gw from cashford.gameweeks where id = p_gameweek_id;
  if not found then raise exception 'unknown gameweek'; end if;
  if exists (select 1 from cashford.competitions c where c.id = v_gw.competition_id and c.status <> 'active') then
    raise exception 'source competition is archived';
  end if;

  select count(*) into v_active
    from cashford.gameweek_effective_fixtures(p_gameweek_id) ef
   where ef.eff_state = 'active';
  if v_active = 0 then
    raise exception 'this gameweek has no fixtures to predict';
  end if;

  select e.* into v_src
    from cashford.gameweek_entries e
    join cashford.league_competitions lc
      on lc.league_id = e.league_id and lc.competition_id = e.competition_id
    join cashford.league_members lm
      on lm.league_id = e.league_id and lm.user_id = e.user_id and lm.left_at is null
   where e.league_id = p_from_league_id and e.gameweek_id = p_gameweek_id
     and e.user_id = v_uid and e.status = 'entered' and lc.status = 'active';
  if not found then raise exception 'you have not entered this gameweek in that league'; end if;

  select count(*), count(distinct (t->>'league_id')) into v_n, v_distinct
    from jsonb_array_elements(p_targets) t;
  if v_n <> v_distinct then raise exception 'the same league appears twice'; end if;
  if exists (select 1 from jsonb_to_recordset(p_targets) as t(league_id uuid)
              where t.league_id = p_from_league_id) then
    raise exception 'the source league cannot also be a target';
  end if;

  perform 1 from cashford.gameweek_contests gc
    where gc.gameweek_id = p_gameweek_id
      and gc.league_id in (select t.league_id from jsonb_to_recordset(p_targets)
                                                     as t(league_id uuid))
    order by gc.id for update;

  for v_target in
    select t.league_id, t.accepted_stake_inr,
           (select gc.id from cashford.gameweek_contests gc
             where gc.league_id = t.league_id and gc.gameweek_id = p_gameweek_id) as contest_id
      from jsonb_to_recordset(p_targets) as t(league_id uuid, accepted_stake_inr int)
     order by t.league_id
  loop
    v_err := null;
    select * into v_contest from cashford.gameweek_contests where id = v_target.contest_id;
    if v_target.contest_id is null then
      v_err := 'no pot for this league in this gameweek';
    elsif v_contest.status <> 'open' then
      v_err := 'this gameweek is closed';
    elsif clock_timestamp() >= v_contest.deadline_at then
      v_err := 'the deadline has passed';
    elsif v_target.accepted_stake_inr is distinct from v_contest.stake_inr then
      v_err := format('the stake is ₹%s, not ₹%s — reload and try again',
                      v_contest.stake_inr, coalesce(v_target.accepted_stake_inr::text, 'none'));
    end if;

    if v_err is null then
      select * into v_lc from cashford.league_competitions
       where league_id = v_target.league_id and competition_id = v_contest.competition_id
       for no key update;
      if not found or v_lc.status <> 'active' then
        v_err := 'this league is not playing this competition';
      elsif (select status from cashford.leagues where id = v_target.league_id) = 'archived' then
        v_err := 'this league is archived';
      end if;
    end if;

    if v_err is null then
      select * into v_mc from cashford.member_competitions
       where league_id = v_target.league_id and user_id = v_uid
         and competition_id = v_contest.competition_id
       for no key update;
      if not found then
        v_err := 'you are not a member of this league';
      elsif v_mc.left_at is not null then
        v_err := 'you have left this league';
      else
        select g.number into v_lc_from from cashford.gameweeks g
         where g.id = v_lc.eligible_from_gameweek_id;
        select g.number into v_mc_from from cashford.gameweeks g
         where g.id = v_mc.eligible_from_gameweek_id;
        if v_lc_from is null or v_lc_from > v_gw.number then
          v_err := 'this league is not eligible for this gameweek yet';
        elsif v_mc_from is null or v_mc_from > v_gw.number then
          v_err := 'you joined after this gameweek started';
        end if;
      end if;
    end if;

    if v_err is null and exists (
      select 1 from cashford.gameweek_effective_fixtures(p_gameweek_id) ef
       where ef.eff_state = 'active'
         and not exists (select 1 from cashford.gameweek_picks p
                          where p.entry_id = v_src.id and p.fixture_id = ef.fixture_id)
    ) then
      v_err := 'your predictions are out of date — reload and try again';
    end if;
    if v_err is not null then
      v_errors := v_errors || jsonb_build_object('league_id', v_target.league_id, 'error', v_err);
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object('ok', false, 'errors', v_errors);
  end if;

  for v_target in
    select t.league_id,
           (select gc.id from cashford.gameweek_contests gc
             where gc.league_id = t.league_id and gc.gameweek_id = p_gameweek_id) as contest_id
      from jsonb_to_recordset(p_targets) as t(league_id uuid)
     order by t.league_id
  loop
    select * into v_contest from cashford.gameweek_contests where id = v_target.contest_id;
    select id into v_entry_id from cashford.gameweek_entries
     where gameweek_contest_id = v_contest.id and user_id = v_uid;
    if v_entry_id is null then
      insert into cashford.gameweek_entries
        (gameweek_contest_id, league_id, gameweek_id, competition_id, user_id, status)
      values (v_contest.id, v_target.league_id, p_gameweek_id, v_contest.competition_id,
              v_uid, 'entered')
      returning id into v_entry_id;
    else
      update cashford.gameweek_entries set status = 'entered', updated_at = now()
       where id = v_entry_id;
    end if;
    -- Star pick (20261205000001): the mirror copies the star with the scorelines. The target's
    -- own flags are cleared first so the copy cannot collide with a star it already had (one
    -- star per entry); a starless source leaves the target starless, which scores undoubled.
    update cashford.gameweek_picks set is_star = false
     where entry_id = v_entry_id and is_star;
    delete from cashford.gameweek_picks p
     where p.entry_id = v_entry_id
       and exists (select 1 from cashford.gameweek_picks sp
                    where sp.entry_id = v_src.id and sp.fixture_id = p.fixture_id);
    insert into cashford.gameweek_picks
      (entry_id, membership_id, gameweek_id, fixture_id, competition_id, pred_home, pred_away,
       is_star)
    select v_entry_id, sp.membership_id, p_gameweek_id, sp.fixture_id, v_contest.competition_id,
           sp.pred_home, sp.pred_away, sp.is_star and cashford.star_pick_applies(p_gameweek_id)
      from cashford.gameweek_picks sp where sp.entry_id = v_src.id;
    get diagnostics v_n = row_count;
    select count(*) into v_copied_active
      from cashford.gameweek_picks p
      join cashford.gameweek_effective_fixtures(p_gameweek_id) ef
        on ef.fixture_id = p.fixture_id and ef.eff_state = 'active'
     where p.entry_id = v_entry_id;
    if v_copied_active <> v_active then
      raise exception 'mirror wrote % of % predictions for league %',
        v_copied_active, v_active, v_target.league_id;
    end if;
    v_created := v_created || jsonb_build_object('league_id', v_target.league_id,
                                                'entry_id', v_entry_id, 'picks', v_n);
  end loop;
  return jsonb_build_object('ok', true, 'mirrored', v_created);
end;
$$;


-- ============================================================
-- 6. Settlement claim — same signature. Body = 20260727000002 §18 plus star_pick / is_star.
--    finalize_gameweek_settlement is unchanged: it validates money, not points, and stores
--    per_fixture as given (starred rows carry "starred": true and doubled pts).
--    apply_score_update is unchanged: a score change bumps input_version exactly as before.
-- ============================================================
create or replace function cashford.claim_gameweek_settlement(p_contest_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gw_id     uuid;
  gc          record;
  gr          record;
  v_locked_in int;
  v_ready     boolean;
  v_dirty     boolean;
  v_has_result boolean;
  v_expired   boolean;
  v_token     uuid;
  v_prior     text;
  v_cause     text;
  v_entries   jsonb;
  v_results   jsonb;
  v_star      boolean;
begin
  select gameweek_id into v_gw_id from cashford.gameweek_contests where id = p_contest_id;
  if v_gw_id is null then
    return jsonb_build_object('claimed', false, 'reason', 'unknown contest');
  end if;

  -- §0.6 step 2, then step 3: the effective fixture rows, ascending, so no score can move
  -- between the readiness check and the snapshot.
  perform cashford.lock_gameweeks(array[v_gw_id]);
  perform 1 from cashford.fixtures f
    where f.id in (select ef.fixture_id from cashford.gameweek_effective_fixtures(v_gw_id) ef)
    order by f.id for update;

  -- Step 4, and the re-read of everything under the locks.
  select * into gc from cashford.gameweek_contests where id = p_contest_id for update;
  select * into gr from cashford.gameweek_results where gameweek_contest_id = p_contest_id;
  -- Never `gr is null`: for a record that tests whether EVERY field is null, and a settled row
  -- has a null void_reason. The primary key is the only honest presence test.
  v_has_result := gr.gameweek_contest_id is not null;

  select count(*) into v_locked_in from cashford.gameweek_entries
   where gameweek_contest_id = p_contest_id and status = 'locked_in';

  -- A settled or void contest with no result row is corrupt: never claim it, flag it.
  -- Filed ONCE per corrupt row: the row stays corrupt until a human fixes it, and an insert on
  -- every tick would bury the issue list under thousands of copies of the same finding. The
  -- candidate scan reads the same unresolved-issue test, so a flagged row also stops occupying
  -- the bounded queue. Resolving the issue puts the row back in the queue, which is what an
  -- operator who has repaired the data wants.
  if gc.status in ('settled','void') and not v_has_result then
    insert into cashford.sync_issues (source, kind, ref, detail)
    select 'gameweek', 'missing-result-row', p_contest_id::text,
           jsonb_build_object('status', gc.status, 'input_version', gc.input_version)
     where not exists (
       select 1 from cashford.sync_issues si
        where si.source = 'gameweek' and si.kind = 'missing-result-row'
          and si.ref = p_contest_id::text and si.resolved_at is null);
    return jsonb_build_object('claimed', false, 'reason', 'corrupt: no result row');
  end if;

  -- Expiry is decided BEFORE any other validation, because every refusal below has to release
  -- an abandoned claim rather than refuse it (see the release-or-reclaim rule above). A
  -- 'settling' row with no claim stamp cannot have a live worker either — the triad is written
  -- in one statement — so it counts as abandoned too, otherwise it is stuck for good.
  v_expired := gc.status = 'settling'
               and (gc.claim_started_at is null
                    or gc.claim_started_at < now() - interval '10 minutes');

  -- The claim path handles ONLY contests with ≥2 locked-in entries. 0/1-entrant voids are
  -- written by maintenance (L3) and refreshed there when they go dirty.
  if v_locked_in < 2 then
    -- But an abandoned claim on a 0/1-entrant pot still has to come out of 'settling'. Refusing
    -- it here is what left 40 such rows sitting at rank 0 forever. Maintenance owns the void
    -- itself; this only hands the row back.
    if v_expired then
      v_prior := cashford.release_expired_gameweek_claim(p_contest_id, 'expired-under-min-entrants');
      return jsonb_build_object('claimed', false,
                                'reason', 'released expired claim: fewer than 2 locked-in entries',
                                'released', true, 'locked_in', v_locked_in, 'status', v_prior);
    end if;
    return jsonb_build_object('claimed', false, 'reason', 'fewer than 2 locked-in entries',
                              'locked_in', v_locked_in);
  end if;

  -- READINESS applies to initial, dirty and expired claims alike: every effective-ACTIVE
  -- fixture finished with both scores. A finished→live correction makes a dirty contest
  -- unready and it simply waits.
  select not exists (
    select 1 from cashford.gameweek_effective_fixtures(v_gw_id) ef
      join cashford.fixtures f on f.id = ef.fixture_id
     where ef.eff_state = 'active'
       and (f.status <> 'finished' or f.ft_home is null or f.ft_away is null)
  ) into v_ready;

  v_dirty   := v_has_result and gc.input_version > gr.settled_version;

  if not v_ready then
    -- An abandoned claim has to be released even when the data is no longer ready, or a
    -- worker crash followed by a finished→live correction leaves the pot stamped 'settling'
    -- forever: every later tick would return 'not ready' and never reach the reclaim branch.
    if v_expired then
      v_prior := cashford.release_expired_gameweek_claim(p_contest_id, 'expired-unready');
      return jsonb_build_object('claimed', false, 'reason', 'released expired claim: not ready',
                                'released', true, 'status', v_prior);
    end if;
    return jsonb_build_object('claimed', false, 'reason', 'not ready');
  end if;

  if gc.status = 'locked' and not v_has_result then
    v_prior := 'locked';
  elsif gc.status in ('settled','void') and v_dirty then
    v_prior := gc.status;
  elsif v_expired then
    -- Reclaiming an abandoned claim: keep whatever status it must be restored to.
    v_prior := coalesce(gc.claim_prior_status, 'locked');
  else
    return jsonb_build_object('claimed', false, 'reason',
      case when gc.status = 'settling' then 'already settling' else 'nothing to settle' end);
  end if;

  -- The cause finalize will record. A first settle is 'initial' whatever churn the contest saw
  -- while it was still open; only a contest that already has a result can be re-settled.
  v_cause := case when v_has_result then coalesce(gc.pending_cause, 'result_revision')
                  else 'initial' end;

  v_token := gen_random_uuid();
  update cashford.gameweek_contests
     set status = 'settling', claim_token = v_token, claim_started_at = now(),
         claim_input_version = gc.input_version, claim_prior_status = v_prior
   where id = p_contest_id;

  insert into cashford.gameweek_audit_log
    (gameweek_contest_id, action, cause, input_version, detail)
  values (p_contest_id, 'claim', v_cause, gc.input_version,
          jsonb_build_object('prior_status', v_prior, 'locked_in', v_locked_in,
                             'reclaimed', v_expired));

  -- The canonical input snapshot: locked-in entries with their picks, the effective fixture
  -- results per §0b, and the stake. Deterministically ordered.
  -- Star pick (20261205000001): 'star_pick' says whether the gameweek has it, and a starred pick
  -- carries "is_star": true ONLY when it does. Before the cut-over every pick object is exactly
  -- what it was before this migration.
  v_star := cashford.star_pick_applies(v_gw_id);
  select coalesce(jsonb_agg(x order by x->>'user_id'), '[]'::jsonb) into v_entries
    from (
      select jsonb_build_object(
               'entry_id', e.id, 'user_id', e.user_id,
               'picks', coalesce((
                 select jsonb_agg(jsonb_build_object('fixture_id', p.fixture_id,
                                                     'pred_home', p.pred_home,
                                                     'pred_away', p.pred_away)
                                  || case when v_star and p.is_star
                                          then jsonb_build_object('is_star', true)
                                          else '{}'::jsonb end
                                  order by p.fixture_id)
                   from cashford.gameweek_picks p where p.entry_id = e.id
               ), '[]'::jsonb)) as x
        from cashford.gameweek_entries e
       where e.gameweek_contest_id = p_contest_id and e.status = 'locked_in'
    ) s;

  select coalesce(jsonb_agg(x order by x->>'fixture_id'), '[]'::jsonb) into v_results
    from (
      select case when ef.eff_state = 'active'
                  then jsonb_build_object('fixture_id', ef.fixture_id, 'state', 'final',
                                          'home', f.ft_home, 'away', f.ft_away)
                  else jsonb_build_object('fixture_id', ef.fixture_id, 'state', 'void')
             end as x
        from cashford.gameweek_effective_fixtures(v_gw_id) ef
        join cashford.fixtures f on f.id = ef.fixture_id
    ) s;

  return jsonb_build_object(
    'claimed', true, 'token', v_token, 'version', gc.input_version,
    'gameweek_contest_id', p_contest_id, 'league_id', gc.league_id, 'gameweek_id', v_gw_id,
    'stake_inr', gc.stake_inr, 'prior_status', v_prior, 'cause', v_cause,
    'star_pick', v_star,
    'entries', v_entries, 'results', v_results);
end;
$$;


-- ============================================================
-- 7. Privileges — new routines are internal; the replaced ones keep their existing grants
--    (CREATE OR REPLACE preserves them), restated here so a fresh database matches.
-- ============================================================
revoke all on function cashford.star_pick_applies(uuid)         from public, anon, authenticated;
revoke all on function cashford.guard_gameweek_pick_star()       from public, anon, authenticated;
grant execute on function cashford.star_pick_applies(uuid)       to service_role;
revoke all on function cashford.write_gameweek_entry(uuid, uuid, jsonb, boolean)
  from public, anon, authenticated;
revoke all on function cashford.claim_gameweek_settlement(uuid)  from public, anon, authenticated;
grant execute on function cashford.claim_gameweek_settlement(uuid) to service_role;
revoke all on function cashford.mirror_gameweek_entry(uuid, uuid, jsonb) from public, anon;
grant execute on function cashford.mirror_gameweek_entry(uuid, uuid, jsonb) to authenticated, service_role;

commit;
