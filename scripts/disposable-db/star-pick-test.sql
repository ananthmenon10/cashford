-- Star pick proof (migration 20261205000001). Disposable Postgres only — NEVER the live DB.
--
-- Usage (after scripts/disposable-db/up.sh, or any fresh cluster with every migration applied):
--   PGPASSWORD=postgres psql -h localhost -p 55432 -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 -f scripts/disposable-db/star-pick-test.sql
--   node scripts/disposable-db/star-pick-proof.mts      # runs the real TS worker, checks points
--
-- Proves: cut-over keyed on season + number; entry rejected without a star from GW15 and
-- accepted without one for GW14; one star max; legacy (pre-deploy app) writes keep working and
-- keep the star; moving the star before the deadline works and is refused after; the star is
-- hidden by RLS before the deadline exactly like a pick; mirror copies the star; a star can be
-- moved off a called-off match; the claim snapshot carries the star only from GW15.
\set ON_ERROR_STOP on

create or replace function sp_ok(cond boolean, label text) returns void
language plpgsql as $$
begin
  if cond then raise notice 'PASS  %', label;
  else raise exception 'FAIL  %', label; end if;
end $$;

-- Expect a raise whose message matches p_like.
create or replace function sp_raises(p_sql text, p_like text, label text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_like then
      raise notice 'PASS  % (refused: %)', label, sqlerrm;
      return;
    end if;
    raise exception 'FAIL  % — wrong error: %', label, sqlerrm;
  end;
  raise exception 'FAIL  % — it was accepted', label;
end $$;

\echo '=== migration reapply guard ==='
\ir ../../supabase/migrations/20261205000001_star_pick.sql
\ir ../../supabase/migrations/20261205000001_star_pick.sql

create table if not exists sp_ids (k text primary key, v uuid not null);
truncate sp_ids;
grant select on sp_ids to authenticated;

\echo '=== seed: PL 2026-27 with GW14 + GW15 open pots, two leagues, two members ==='
do $$
declare
  c uuid; gw14 uuid; gw15 uuid; l1 uuid; l2 uuid;
  h uuid; a uuid;
  ua uuid := '00000000-0000-0000-0000-00000000a5a1';
  ub uuid := '00000000-0000-0000-0000-00000000a5b2';
  f uuid; m uuid; i int; gw uuid; lg uuid;
begin
  insert into cashford.competitions (slug, name, format, season, fpl_source, status)
  values ('sp-pl-2026-27', 'SP PL', 'league', '2026-27', true, 'active') returning id into c;
  insert into cashford.gameweeks (competition_id, number, name, deadline_at, fpl_event_id, status)
  values (c, 14, 'SP GW14', now() + interval '2 days', 714, 'open') returning id into gw14;
  insert into cashford.gameweeks (competition_id, number, name, deadline_at, fpl_event_id, status)
  values (c, 15, 'SP GW15', now() + interval '9 days', 715, 'upcoming') returning id into gw15;
  insert into cashford.teams (name, short_name) values ('SP Home', 'SPH') returning id into h;
  insert into cashford.teams (name, short_name) values ('SP Away', 'SPA') returning id into a;
  insert into auth.users (id, email) values (ua, 'star-a@t.test'), (ub, 'star-b@t.test');

  foreach gw in array array[gw14, gw15] loop
    for i in 1..3 loop
      insert into cashford.fixtures (competition_id, fpl_fixture_id, kickoff_at, home_team_id, away_team_id, status)
      values (c, (case when gw = gw14 then 71400 else 71500 end) + i, now() + interval '10 days', h, a, 'scheduled')
      returning id into f;
      insert into cashford.gameweek_fixtures (gameweek_id, fixture_id, competition_id, state, is_current)
      values (gw, f, c, 'active', true) returning id into m;
      insert into sp_ids values ((case when gw = gw14 then 'g14f' else 'g15f' end) || i, f);
    end loop;
  end loop;

  for i in 1..2 loop
    insert into cashford.leagues (name, slug, default_stake_inr, created_by)
    values ('SP League ' || i, 'sp-league-' || i, 100, ua) returning id into lg;
    insert into cashford.league_members (league_id, user_id) values (lg, ua), (lg, ub);
    insert into cashford.league_competitions (league_id, competition_id, status, eligible_from_gameweek_id)
    values (lg, c, 'active', gw14);
    insert into cashford.member_competitions (league_id, user_id, competition_id, eligible_from_gameweek_id)
    values (lg, ua, c, gw14), (lg, ub, c, gw14);
    foreach gw in array array[gw14, gw15] loop
      insert into cashford.gameweek_contests (league_id, gameweek_id, competition_id, stake_inr, deadline_at, status)
      values (lg, gw, c, 100, now() + interval '2 days', 'open');
    end loop;
    insert into sp_ids values ('l' || i, lg);
  end loop;
  insert into sp_ids values ('c', c), ('gw14', gw14), ('gw15', gw15), ('ua', ua), ('ub', ub);
end $$;

create or replace function sp(k text) returns uuid language sql stable as $$ select v from sp_ids where sp_ids.k = $1 $$;

-- p_picks builder: three picks for a gameweek, star on fixture index p_star (0 = none),
-- p_protocol false omits the is_star key entirely (what the pre-deploy app sends).
create or replace function sp_picks(p_gw int, p_star int, p_protocol boolean default true, p_h int default 1)
returns jsonb language sql stable as $$
  select jsonb_agg(
           jsonb_build_object('fixture_id', sp('g' || p_gw || 'f' || i), 'pred_home', p_h, 'pred_away', 0)
           || case when p_protocol then jsonb_build_object('is_star', i = p_star) else '{}'::jsonb end
           order by i)
    from generate_series(1, 3) i
$$;

create or replace function sp_as(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', sp(u)::text, false);
$$;

create or replace function sp_star_of(u text, lg text, gw text) returns uuid language sql stable as $$
  select p.fixture_id from cashford.gameweek_picks p
    join cashford.gameweek_entries e on e.id = p.entry_id
   where e.user_id = sp(u) and e.league_id = sp(lg) and e.gameweek_id = sp(gw) and p.is_star
$$;

create or replace function sp_star_count(u text, lg text, gw text) returns int language sql stable as $$
  select count(*)::int from cashford.gameweek_picks p
    join cashford.gameweek_entries e on e.id = p.entry_id
   where e.user_id = sp(u) and e.league_id = sp(lg) and e.gameweek_id = sp(gw) and p.is_star
$$;

\echo '=== (cut-over) keyed on season start year + gameweek number ==='
do $$
declare c2 uuid; c3 uuid; c4 uuid; c5 uuid; g uuid;
begin
  perform sp_ok(not cashford.star_pick_applies(sp('gw14')), '2026-27 GW14: no star');
  perform sp_ok(cashford.star_pick_applies(sp('gw15')), '2026-27 GW15: star');
  insert into cashford.competitions (slug, name, format, season, status) values ('sp-next', 'n', 'league', '2027-28', 'preparing') returning id into c2;
  insert into cashford.gameweeks (competition_id, number, name) values (c2, 1, 'n1') returning id into g;
  perform sp_ok(cashford.star_pick_applies(g), 'next season 2027-28 GW1: star stays on');
  insert into cashford.competitions (slug, name, format, season, status) values ('sp-prev', 'p', 'league', '2025-26', 'archived') returning id into c3;
  insert into cashford.gameweeks (competition_id, number, name) values (c3, 38, 'p38') returning id into g;
  perform sp_ok(not cashford.star_pick_applies(g), 'previous season 2025-26 GW38: no star');
  insert into cashford.competitions (slug, name, format, season, status) values ('sp-cup', 'cup', 'cup', '2026-27', 'archived') returning id into c4;
  insert into cashford.gameweeks (competition_id, number, name) values (c4, 20, 'c20') returning id into g;
  perform sp_ok(not cashford.star_pick_applies(g), 'cup format: no star');
  insert into cashford.competitions (slug, name, format, season, status) values ('sp-odd', 'odd', 'league', 'current', 'preparing') returning id into c5;
  insert into cashford.gameweeks (competition_id, number, name) values (c5, 20, 'o20') returning id into g;
  perform sp_ok(not cashford.star_pick_applies(g), 'season without a year: no star (never guess)');
  perform sp_ok(not cashford.star_pick_applies(gen_random_uuid()), 'unknown gameweek: no star');
end $$;

\echo '=== (e) GW14 entries behave exactly as today ==='
select sp_as('ua');
select sp_ok((cashford.enter_gameweek(sp('l1'), sp('gw14'), sp_picks(14, 0, false)))->>'status' = 'entered',
             'GW14 legacy entry (no is_star key) accepted');
select sp_ok((cashford.update_gameweek_picks(sp('l1'), sp('gw14'), sp_picks(14, 0, true)))->>'status' = 'entered',
             'GW14 star-protocol edit with no star accepted');
select sp_raises(format('select cashford.update_gameweek_picks(%L, %L, %L)', sp('l1'), sp('gw14'), sp_picks(14, 2)),
                 '%starts from Gameweek 15%', 'GW14 edit WITH a star refused');
select sp_ok(sp_star_count('ua', 'l1', 'gw14') = 0, 'GW14 entry has no star');
select sp_raises(format($q$update cashford.gameweek_picks set is_star = true
                          where gameweek_id = %L and fixture_id = %L$q$, sp('gw14'), sp('g14f1')),
                 '%starts from Gameweek 15%', 'backstop trigger: no direct write can star a GW14 pick');

\echo '=== (e) GW15 entries need exactly one star ==='
select sp_raises(format('select cashford.enter_gameweek(%L, %L, %L)', sp('l1'), sp('gw15'), sp_picks(15, 0)),
                 '%Star pick is part of your entry%', 'GW15 star-protocol entry WITHOUT a star refused');
select sp_raises(format('select cashford.enter_gameweek(%L, %L, %L)', sp('l1'), sp('gw15'),
                        (select jsonb_agg(e || '{"is_star": true}') from jsonb_array_elements(sp_picks(15, 0)) e)),
                 '%only one Star pick%', 'GW15 entry with three stars refused');
select sp_raises(format('select cashford.enter_gameweek(%L, %L, %L)', sp('l1'), sp('gw15'),
                        (select jsonb_agg(e || '{"is_star": "yes"}') from jsonb_array_elements(sp_picks(15, 0)) e)),
                 '%is_star must be true or false%', 'non-boolean is_star refused');
select sp_ok(not exists (select 1 from cashford.gameweek_entries where gameweek_id = sp('gw15')),
             'refused GW15 entries wrote nothing');
select sp_ok((cashford.enter_gameweek(sp('l1'), sp('gw15'), sp_picks(15, 2)))->>'star_fixture_id' = sp('g15f2')::text,
             'GW15 entry with one star accepted and returns star_fixture_id');
select sp_ok(sp_star_of('ua', 'l1', 'gw15') = sp('g15f2'), 'star stored on the right pick');

\echo '=== (h) move the star before the deadline ==='
select cashford.update_gameweek_picks(sp('l1'), sp('gw15'), sp_picks(15, 3));
select sp_ok(sp_star_of('ua', 'l1', 'gw15') = sp('g15f3') and sp_star_count('ua', 'l1', 'gw15') = 1,
             'star moved to another match, still exactly one');

\echo '=== legacy (pre-deploy app) writes keep working and keep the star ==='
select sp_ok((cashford.update_gameweek_picks(sp('l1'), sp('gw15'), sp_picks(15, 0, false, 2)))->>'status' = 'entered',
             'GW15 legacy edit (no is_star key) accepted');
select sp_ok(sp_star_of('ua', 'l1', 'gw15') = sp('g15f3'), 'legacy edit preserved the existing star');
select sp_ok((select bool_and(p.pred_home = 2) from cashford.gameweek_picks p join cashford.gameweek_entries e on e.id = p.entry_id
               where e.user_id = sp('ua') and e.league_id = sp('l1') and e.gameweek_id = sp('gw15')),
             'legacy edit still updated the scorelines');
select sp_as('ub');
select sp_ok((cashford.enter_gameweek(sp('l1'), sp('gw15'), sp_picks(15, 0, false, 0)))->>'status' = 'entered',
             'GW15 legacy entry without a star is accepted (scores undoubled; never blocks settlement)');
select sp_ok(sp_star_count('ub', 'l1', 'gw15') = 0, 'that entry is starless');

\echo '=== (f) RLS hides the star before the deadline exactly like the pick ==='
do $$
declare n int; s int;
begin
  perform set_config('request.jwt.claim.sub', sp('ub')::text, true);
  set local role authenticated;
  select count(*), count(*) filter (where is_star) into n, s
    from cashford.gameweek_picks p join cashford.gameweek_entries e on e.id = p.entry_id
   where e.user_id = sp('ua') and e.gameweek_id = sp('gw15');
  perform sp_ok(n = 0 and s = 0, 'member B sees none of A''s GW15 picks or star before the deadline');
  select count(*) filter (where is_star) into s from cashford.gameweek_picks;
  perform sp_ok(s = 0, 'a bare select over gameweek_picks surfaces no other member''s star');
  perform set_config('request.jwt.claim.sub', sp('ua')::text, true);
  select count(*) filter (where is_star) into s
    from cashford.gameweek_picks p join cashford.gameweek_entries e on e.id = p.entry_id
   where e.user_id = sp('ua') and e.league_id = sp('l1') and e.gameweek_id = sp('gw15');
  perform sp_ok(s = 1, 'A sees their own star before the deadline');
  reset role;
end $$;
select sp_ok(not exists (select 1 from information_schema.columns
                          where table_schema = 'cashford' and table_name = 'gameweek_entries' and column_name like '%star%'),
             'no star column on gameweek_entries (that table is readable league-wide before the deadline)');

\echo '=== (g) mirror copies the star ==='
select sp_as('ua');
select sp_ok((cashford.mirror_gameweek_entry(sp('l1'), sp('gw15'),
               jsonb_build_array(jsonb_build_object('league_id', sp('l2'), 'accepted_stake_inr', 100))))->>'ok' = 'true',
             'mirror L1 → L2 succeeded');
select sp_ok(sp_star_of('ua', 'l2', 'gw15') = sp('g15f3') and sp_star_count('ua', 'l2', 'gw15') = 1,
             'mirrored entry carries the same star');
-- Re-mirror after moving the source star: the target's old star is replaced, never doubled up.
select cashford.update_gameweek_picks(sp('l1'), sp('gw15'), sp_picks(15, 1));
select cashford.mirror_gameweek_entry(sp('l1'), sp('gw15'),
         jsonb_build_array(jsonb_build_object('league_id', sp('l2'), 'accepted_stake_inr', 100)));
select sp_ok(sp_star_of('ua', 'l2', 'gw15') = sp('g15f1') and sp_star_count('ua', 'l2', 'gw15') = 1,
             're-mirror moves the target star, still exactly one');
select sp_ok((cashford.mirror_gameweek_entry(sp('l1'), sp('gw14'),
               jsonb_build_array(jsonb_build_object('league_id', sp('l2'), 'accepted_stake_inr', 100))))->>'ok' = 'true'
             and sp_star_count('ua', 'l2', 'gw14') = 0,
             'GW14 mirror still works and copies no star');

\echo '=== a star on a called-off match can be moved before the deadline ==='
update cashford.gameweek_fixtures set state = 'void', is_current = false
 where gameweek_id = sp('gw15') and fixture_id = sp('g15f1');
select sp_ok(sp_star_of('ua', 'l1', 'gw15') = sp('g15f1'), 'the void pick keeps its star until the member moves it');
select cashford.update_gameweek_picks(sp('l1'), sp('gw15'),
         (select jsonb_agg(e) from jsonb_array_elements(sp_picks(15, 2)) e where e->>'fixture_id' <> sp('g15f1')::text));
select sp_ok(sp_star_of('ua', 'l1', 'gw15') = sp('g15f2') and sp_star_count('ua', 'l1', 'gw15') = 1,
             're-starred onto an active match; the void pick lost its flag');
update cashford.gameweek_fixtures set state = 'active', is_current = true
 where gameweek_id = sp('gw15') and fixture_id = sp('g15f1');

\echo '=== (h) moving the star after the deadline is refused ==='
update cashford.gameweek_contests set deadline_at = now() - interval '1 minute'
 where gameweek_id = sp('gw15') and league_id = sp('l1');
select sp_raises(format('select cashford.update_gameweek_picks(%L, %L, %L)', sp('l1'), sp('gw15'), sp_picks(15, 3)),
                 '%deadline has passed%', 'moving the star after the deadline refused');
select sp_ok(sp_star_of('ua', 'l1', 'gw15') = sp('g15f2'), 'star unchanged after the refused move');

\echo '=== (f) after the deadline the star is revealed with the picks ==='
do $$
declare s int;
begin
  perform set_config('request.jwt.claim.sub', sp('ub')::text, true);
  set local role authenticated;
  select count(*) filter (where is_star) into s
    from cashford.gameweek_picks p join cashford.gameweek_entries e on e.id = p.entry_id
   where e.user_id = sp('ua') and e.league_id = sp('l1') and e.gameweek_id = sp('gw15');
  perform sp_ok(s = 1, 'member B sees A''s star once the deadline has passed');
  reset role;
end $$;

\echo '=== claim snapshot: star only from GW15, GW14 pick objects unchanged ==='
-- Lock both L1 pots, finish every fixture: f1 1-0, f2 1-0, f3 0-0.
update cashford.gameweek_contests set status = 'locked', deadline_at = now() - interval '1 minute'
 where league_id = sp('l1');
update cashford.gameweek_entries set status = 'locked_in' where league_id = sp('l1');
-- GW14 needs two entrants; B enters the legacy way (status written directly — the deadline passed).
insert into cashford.gameweek_entries (gameweek_contest_id, league_id, gameweek_id, competition_id, user_id, status)
select gc.id, gc.league_id, gc.gameweek_id, gc.competition_id, sp('ub'), 'locked_in'
  from cashford.gameweek_contests gc where gc.league_id = sp('l1') and gc.gameweek_id = sp('gw14');
insert into cashford.gameweek_picks (entry_id, membership_id, gameweek_id, fixture_id, competition_id, pred_home, pred_away)
select e.id, gf.id, gf.gameweek_id, gf.fixture_id, gf.competition_id, 0, 0
  from cashford.gameweek_entries e join cashford.gameweek_fixtures gf on gf.gameweek_id = e.gameweek_id
 where e.user_id = sp('ub') and e.league_id = sp('l1') and e.gameweek_id = sp('gw14');
update cashford.fixtures f set status = 'finished',
       ft_home = case when f.fpl_fixture_id % 10 = 3 then 0 else 1 end, ft_away = 0
 where f.competition_id = sp('c');

do $$
declare snap jsonb; pot uuid;
begin
  select id into pot from cashford.gameweek_contests where league_id = sp('l1') and gameweek_id = sp('gw14');
  snap := cashford.claim_gameweek_settlement(pot);
  perform sp_ok((snap->>'claimed')::boolean, 'GW14 claimed');
  perform sp_ok(snap->'star_pick' = 'false'::jsonb, 'GW14 snapshot: star_pick false');
  perform sp_ok(not exists (select 1 from jsonb_array_elements(snap->'entries') e, jsonb_array_elements(e->'picks') p
                             where p ? 'is_star'), 'GW14 snapshot: no pick carries is_star');
  perform sp_ok(not exists (select 1 from jsonb_array_elements(snap->'entries') e, jsonb_array_elements(e->'picks') p
                             where (select array_agg(k order by k) from jsonb_object_keys(p) k)
                                   <> array['fixture_id','pred_away','pred_home']),
                'GW14 snapshot: every pick object has exactly the pre-migration keys');
  perform cashford.abort_gameweek_settlement(pot, (snap->>'token')::uuid);

  select id into pot from cashford.gameweek_contests where league_id = sp('l1') and gameweek_id = sp('gw15');
  snap := cashford.claim_gameweek_settlement(pot);
  perform sp_ok((snap->>'claimed')::boolean, 'GW15 claimed');
  perform sp_ok(snap->'star_pick' = 'true'::jsonb, 'GW15 snapshot: star_pick true');
  perform sp_ok((select count(*) from jsonb_array_elements(snap->'entries') e, jsonb_array_elements(e->'picks') p
                  where p->'is_star' = 'true'::jsonb) = 1, 'GW15 snapshot: exactly one starred pick (A''s)');
  perform cashford.abort_gameweek_settlement(pot, (snap->>'token')::uuid);
end $$;

\echo 'ALL STAR PICK SQL CASES PASSED — now run: node scripts/disposable-db/star-pick-proof.mts'
