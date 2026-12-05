// In-memory stand-in for the Supabase query builder used by lib/wrapped-load.ts. Unlike the
// phase6 corpus fake it APPLIES the filters (eq / neq / in / is / not-is / lt / lte / gt / gte)
// so window and freeze rules are exercised end to end. Embedded rows are stored pre-joined.

export type Row = Record<string, any>;
export type Call = { table: string; method: string; args: unknown[] };

function comparable(value: unknown): number | string | null {
  if (value == null) return null;
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return value as string;
}

function compare(a: unknown, b: unknown): number | null {
  const left = comparable(a);
  const right = comparable(b);
  if (left == null || right == null) return null;
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left) < String(right) ? -1 : String(left) > String(right) ? 1 : 0;
}

export function fakeDb(tables: Record<string, Row[]>, calls: Call[] = []) {
  const db = {
    calls,
    tables,
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      let range: [number, number] | null = null;
      let mode: "select" | "upsert" = "select";
      let single = false;
      const log = (method: string, args: unknown[]) => calls.push({ table, method, args });
      const rows = () => (tables[table] ?? []).filter((row) => filters.every((fn) => fn(row)));
      const run = () => {
        if (mode === "upsert") return { data: null, error: null };
        let data = rows();
        if (range) data = data.slice(range[0], range[1] + 1);
        if (single) return { data: data[0] ?? null, error: null };
        return { data, error: null };
      };
      const query: any = {
        select: (...args: unknown[]) => {
          log("select", args);
          return query;
        },
        eq: (column: string, value: unknown) => {
          log("eq", [column, value]);
          filters.push((row) => row[column] === value);
          return query;
        },
        neq: (column: string, value: unknown) => {
          log("neq", [column, value]);
          filters.push((row) => row[column] !== value);
          return query;
        },
        in: (column: string, values: unknown[]) => {
          log("in", [column, values]);
          filters.push((row) => values.includes(row[column]));
          return query;
        },
        is: (column: string, value: unknown) => {
          log("is", [column, value]);
          filters.push((row) => (row[column] ?? null) === value);
          return query;
        },
        not: (column: string, operator: string, value: unknown) => {
          log("not", [column, operator, value]);
          if (operator === "is") filters.push((row) => (row[column] ?? null) !== value);
          return query;
        },
        lte: (column: string, value: unknown) => {
          log("lte", [column, value]);
          filters.push((row) => (compare(row[column], value) ?? 1) <= 0);
          return query;
        },
        lt: (column: string, value: unknown) => {
          log("lt", [column, value]);
          filters.push((row) => (compare(row[column], value) ?? 1) < 0);
          return query;
        },
        gte: (column: string, value: unknown) => {
          log("gte", [column, value]);
          filters.push((row) => (compare(row[column], value) ?? -1) >= 0);
          return query;
        },
        gt: (column: string, value: unknown) => {
          log("gt", [column, value]);
          filters.push((row) => (compare(row[column], value) ?? -1) > 0);
          return query;
        },
        order: (...args: unknown[]) => {
          log("order", args);
          return query;
        },
        range: (from: number, to: number) => {
          log("range", [from, to]);
          range = [from, to];
          return query;
        },
        maybeSingle: () => {
          log("maybeSingle", []);
          single = true;
          return Promise.resolve(run());
        },
        upsert: (values: Row[], options?: { onConflict?: string }) => {
          log("upsert", [values, options]);
          mode = "upsert";
          const keys = (options?.onConflict ?? "id").split(",");
          const list = (tables[table] ??= []);
          for (const value of values) {
            const index = list.findIndex((row) => keys.every((key) => row[key] === value[key]));
            if (index >= 0) list[index] = { ...list[index], ...value };
            else list.push({ ...value });
          }
          return query;
        },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(run()).then(resolve, reject),
      };
      return query;
    },
  };
  return db;
}

export const LEAGUE_ID = "league-1";
export const WC_ID = "comp-wc";
export const PL_ID = "comp-pl";

const team = (id: string, name: string, short_name: string) => ({ id, name, short_name });
export const TEAMS = {
  arg: team("t-arg", "Argentina", "ARG"),
  fra: team("t-fra", "France", "FRA"),
  bra: team("t-bra", "Brazil", "BRA"),
  ger: team("t-ger", "Germany", "GER"),
  mci: team("t-mci", "Man City", "MCI"),
  ars: team("t-ars", "Arsenal", "ARS"),
  che: team("t-che", "Chelsea", "CHE"),
  liv: team("t-liv", "Liverpool", "LIV"),
};

function fixture(id: string, overrides: Row): Row {
  const home = overrides.home ?? TEAMS.arg;
  const away = overrides.away ?? TEAMS.fra;
  const { home: _h, away: _a, ...rest } = overrides;
  return {
    id,
    competition_id: WC_ID,
    round: "group",
    is_knockout: false,
    kickoff_at: "2026-06-19T16:00:00+00:00",
    home_team_id: home.id,
    away_team_id: away.id,
    home_label: home.name,
    away_label: away.name,
    status: "finished",
    status_detail: "STATUS_FULL_TIME",
    ht_home: 1,
    ht_away: 0,
    ft_home: 2,
    ft_away: 1,
    et_home: null,
    et_away: null,
    pen_home: null,
    pen_away: null,
    advancer_team_id: null,
    home_team: home,
    away_team: away,
    ...rest,
  };
}

/** One league that played both formats, with every exclusion case represented once. */
export function seed(): Record<string, Row[]> {
  return {
    leagues: [{ id: LEAGUE_ID, slug: "pes-bois", name: "PES Bois" }],
    league_members: [
      { league_id: LEAGUE_ID, user_id: "u1" },
      { league_id: LEAGUE_ID, user_id: "u2" },
      { league_id: LEAGUE_ID, user_id: "u3" },
    ],
    profiles: [
      { id: "u1", username: "alice", display_name: "Alice" },
      { id: "u2", username: "bob", display_name: null },
      { id: "u3", username: "carol", display_name: "Carol" },
    ],
    league_competitions: [
      { league_id: LEAGUE_ID, competition_id: WC_ID },
      { league_id: LEAGUE_ID, competition_id: PL_ID },
    ],
    competitions: [
      { id: WC_ID, slug: "wc2026", name: "World Cup 2026", format: "cup" },
      { id: PL_ID, slug: "pl-2026-27", name: "Premier League 2026-27", format: "league" },
    ],
    contests: [
      // settled inside the window
      { id: "c1", league_id: LEAGUE_ID, fixture_id: "f1", stake_inr: 100, status: "settled", lock_at: "2026-06-19T16:00:00+00:00", settled_at: "2026-06-19T18:30:00+00:00" },
      // settled after freeze → out
      { id: "c2", league_id: LEAGUE_ID, fixture_id: "f2", stake_inr: 100, status: "settled", lock_at: "2026-06-20T16:00:00+00:00", settled_at: "2026-12-10T00:00:00+00:00" },
      // void at settlement → kept as void
      { id: "c3", league_id: LEAGUE_ID, fixture_id: "f3", stake_inr: 100, status: "void", lock_at: "2026-06-21T16:00:00+00:00", settled_at: "2026-06-21T18:30:00+00:00" },
      // kickoff 23:30 IST on 31 Dec 2025 → before the year window
      { id: "c4", league_id: LEAGUE_ID, fixture_id: "f4", stake_inr: 100, status: "settled", lock_at: "2025-12-31T18:00:00+00:00", settled_at: "2026-01-01T02:00:00+00:00" },
      // kickoff 00:15 IST on 1 Jan 2026 → inside
      { id: "c5", league_id: LEAGUE_ID, fixture_id: "f5", stake_inr: 100, status: "settled", lock_at: "2025-12-31T18:45:00+00:00", settled_at: "2026-01-01T03:00:00+00:00" },
      // knockout decided on penalties
      { id: "c6", league_id: LEAGUE_ID, fixture_id: "f6", stake_inr: 200, status: "settled", lock_at: "2026-07-10T16:00:00+00:00", settled_at: "2026-07-10T19:00:00+00:00" },
      // still open → out
      { id: "c7", league_id: LEAGUE_ID, fixture_id: "f7", stake_inr: 100, status: "locked", lock_at: "2026-07-11T16:00:00+00:00", settled_at: null },
      // another league → out
      { id: "cx", league_id: "league-2", fixture_id: "f1", stake_inr: 100, status: "settled", lock_at: "2026-06-19T16:00:00+00:00", settled_at: "2026-06-19T18:30:00+00:00" },
    ],
    fixtures: [
      fixture("f1", {}),
      fixture("f2", { kickoff_at: "2026-06-20T16:00:00+00:00" }),
      fixture("f3", { kickoff_at: "2026-06-21T16:00:00+00:00", home: TEAMS.bra, away: TEAMS.ger }),
      fixture("f4", { kickoff_at: "2025-12-31T18:00:00+00:00" }),
      fixture("f5", { kickoff_at: "2025-12-31T18:45:00+00:00", ft_home: 0, ft_away: 0, ht_home: 0 }),
      fixture("f6", {
        kickoff_at: "2026-07-10T16:00:00+00:00",
        round: "qf",
        is_knockout: true,
        ft_home: 1,
        ft_away: 1,
        pen_home: 3,
        pen_away: 4,
        status_detail: "STATUS_FINAL_PEN",
        advancer_team_id: TEAMS.fra.id,
      }),
      fixture("f7", { kickoff_at: "2026-07-11T16:00:00+00:00" }),
      fixture("pf1", { competition_id: PL_ID, round: null, kickoff_at: "2026-08-16T14:00:00+00:00", home: TEAMS.mci, away: TEAMS.ars, ft_home: 1, ft_away: 0 }),
      fixture("pf2", { competition_id: PL_ID, round: null, kickoff_at: null, home: TEAMS.che, away: TEAMS.liv, ft_home: null, ft_away: null, ht_home: null, ht_away: null, status: "postponed" }),
      fixture("pf3", { competition_id: PL_ID, round: null, kickoff_at: "2026-08-17T14:00:00+00:00", home: TEAMS.liv, away: TEAMS.mci, ft_home: 2, ft_away: 2 }),
      fixture("pf4", { competition_id: PL_ID, round: null, kickoff_at: "2026-08-23T14:00:00+00:00", home: TEAMS.ars, away: TEAMS.che, ft_home: 3, ft_away: 0 }),
    ],
    contest_results: [
      { contest_id: "c1", user_id: "u1", result: "win", net_inr: 100 },
      { contest_id: "c1", user_id: "u2", result: "loss", net_inr: -100 },
      { contest_id: "c1", user_id: "u3", result: "not_entered", net_inr: 0 },
      { contest_id: "c3", user_id: "u1", result: "void", net_inr: 0 },
      { contest_id: "c3", user_id: "u2", result: "void", net_inr: 0 },
      { contest_id: "c5", user_id: "u1", result: "push", net_inr: 0 },
      { contest_id: "c5", user_id: "u2", result: "push", net_inr: 0 },
      { contest_id: "c6", user_id: "u1", result: "loss", net_inr: -200 },
      { contest_id: "c6", user_id: "u2", result: "win", net_inr: 200 },
    ],
    predictions: [
      { contest_id: "c1", user_id: "u1", outcome: "home", pred_home: 2, pred_away: 1, created_at: "2026-06-18T10:00:00+00:00", updated_at: "2026-06-19T15:00:00+00:00" },
      { contest_id: "c1", user_id: "u2", outcome: "away", pred_home: 0, pred_away: 1, created_at: "2026-06-18T11:00:00+00:00", updated_at: "2026-06-18T11:00:00+00:00" },
      { contest_id: "c2", user_id: "u1", outcome: "home", pred_home: 1, pred_away: 0, created_at: "2026-06-20T10:00:00+00:00", updated_at: "2026-06-20T10:00:00+00:00" },
      { contest_id: "c6", user_id: "u1", outcome: "home", pred_home: 1, pred_away: 1, created_at: "2026-07-09T10:00:00+00:00", updated_at: "2026-07-09T10:00:00+00:00" },
    ],
    gameweek_contests: [
      { id: "g1", league_id: LEAGUE_ID, gameweek_id: "gw1", competition_id: PL_ID, stake_inr: 100, deadline_at: "2026-08-15T10:00:00+00:00", input_version: 1 },
      { id: "g2", league_id: LEAGUE_ID, gameweek_id: "gw2", competition_id: PL_ID, stake_inr: 100, deadline_at: "2026-08-22T10:00:00+00:00", input_version: 3 },
      { id: "g3", league_id: LEAGUE_ID, gameweek_id: "gw3", competition_id: PL_ID, stake_inr: 100, deadline_at: "2026-08-29T10:00:00+00:00", input_version: 0 },
      { id: "g4", league_id: LEAGUE_ID, gameweek_id: "gw4", competition_id: PL_ID, stake_inr: 100, deadline_at: "2026-09-05T10:00:00+00:00", input_version: 1 },
    ],
    gameweeks: [
      { id: "gw1", number: 1, competition_id: PL_ID },
      { id: "gw2", number: 2, competition_id: PL_ID },
      { id: "gw3", number: 3, competition_id: PL_ID },
      { id: "gw4", number: 4, competition_id: PL_ID },
    ],
    gameweek_results: [
      { gameweek_contest_id: "g1", outcome: "settled", tiebreak_used: "exacts", pot_inr: 200, settled_version: 1, settled_at: "2026-08-20T00:00:00+00:00" },
      // dirty: input_version 3 > settled_version 2
      { gameweek_contest_id: "g2", outcome: "settled", tiebreak_used: "none", pot_inr: 200, settled_version: 2, settled_at: "2026-08-27T00:00:00+00:00" },
      { gameweek_contest_id: "g4", outcome: "void", tiebreak_used: null, pot_inr: null, settled_version: 1, settled_at: "2026-09-10T00:00:00+00:00" },
    ],
    gameweek_fixtures: [
      { id: "m1", gameweek_id: "gw1", fixture_id: "pf1", state: "active" },
      { id: "m2", gameweek_id: "gw1", fixture_id: "pf2", state: "void" },
      { id: "m3", gameweek_id: "gw1", fixture_id: "pf3", state: "active" },
      { id: "m4", gameweek_id: "gw2", fixture_id: "pf4", state: "active" },
      { id: "m5", gameweek_id: "gw4", fixture_id: "pf2", state: "excluded" },
    ],
    gameweek_entries: [
      { id: "e1", gameweek_contest_id: "g1", user_id: "u1", status: "locked_in" },
      { id: "e2", gameweek_contest_id: "g1", user_id: "u2", status: "locked_in" },
      { id: "e3", gameweek_contest_id: "g1", user_id: "u3", status: "invalid" },
      { id: "e4", gameweek_contest_id: "g2", user_id: "u1", status: "locked_in" },
    ],
    gameweek_entry_results: [
      { entry_id: "e1", gameweek_contest_id: "g1", points: 4, exacts: 1, net_inr: 100, is_winner: true },
      { entry_id: "e2", gameweek_contest_id: "g1", points: 1, exacts: 0, net_inr: -100, is_winner: false },
      { entry_id: "e4", gameweek_contest_id: "g2", points: 3, exacts: 1, net_inr: 100, is_winner: true },
    ],
    gameweek_picks: [
      { entry_id: "e1", fixture_id: "pf1", pred_home: 1, pred_away: 0, updated_at: "2026-08-14T09:00:00+00:00" },
      { entry_id: "e1", fixture_id: "pf2", pred_home: 2, pred_away: 2, updated_at: "2026-08-14T09:00:00+00:00" },
      { entry_id: "e1", fixture_id: "pf3", pred_home: 1, pred_away: 1, updated_at: "2026-08-14T09:00:00+00:00" },
      { entry_id: "e2", fixture_id: "pf1", pred_home: 0, pred_away: 2, updated_at: "2026-08-15T09:59:00+00:00" },
      { entry_id: "e2", fixture_id: "pf3", pred_home: 2, pred_away: 1, updated_at: "2026-08-15T09:59:00+00:00" },
      { entry_id: "e4", fixture_id: "pf4", pred_home: 3, pred_away: 0, updated_at: "2026-08-21T09:00:00+00:00" },
    ],
    transfers: [
      { id: "t1", league_id: LEAGUE_ID, contest_id: "c1", gameweek_contest_id: null, from_user_id: "u2", to_user_id: "u1", amount_inr: 100, reversed: false },
      { id: "t2", league_id: LEAGUE_ID, contest_id: null, gameweek_contest_id: "g1", from_user_id: "u2", to_user_id: "u1", amount_inr: 100, reversed: false },
      { id: "t3", league_id: LEAGUE_ID, contest_id: null, gameweek_contest_id: "g2", from_user_id: "u3", to_user_id: "u1", amount_inr: 100, reversed: false },
      { id: "t4", league_id: LEAGUE_ID, contest_id: "c1", gameweek_contest_id: null, from_user_id: "u1", to_user_id: "u2", amount_inr: 50, reversed: true },
      { id: "t5", league_id: LEAGUE_ID, contest_id: "c2", gameweek_contest_id: null, from_user_id: "u2", to_user_id: "u1", amount_inr: 100, reversed: false },
      { id: "t6", league_id: LEAGUE_ID, contest_id: "c6", gameweek_contest_id: null, from_user_id: "u1", to_user_id: "u2", amount_inr: 200, reversed: false },
    ],
    payments: [
      { id: "p1", league_id: LEAGUE_ID, kind: "payment", payer_user_id: "u2", receiver_user_id: "u1", amount_inr: 150, paid_on: "2026-09-01", logged_at: "2026-09-01T10:00:00+00:00", status: "confirmed", confirmed_at: "2026-09-01T12:00:00+00:00", reverses_payment_id: null },
      { id: "p2", league_id: LEAGUE_ID, kind: "payment", payer_user_id: "u2", receiver_user_id: "u1", amount_inr: 70, paid_on: "2026-09-02", logged_at: "2026-09-02T10:00:00+00:00", status: "confirmed", confirmed_at: "2026-09-02T12:00:00+00:00", reverses_payment_id: null },
      { id: "r2", league_id: LEAGUE_ID, kind: "reversal", payer_user_id: "u2", receiver_user_id: "u1", amount_inr: 70, paid_on: "2026-09-02", logged_at: "2026-09-03T10:00:00+00:00", status: "confirmed", confirmed_at: "2026-09-03T12:00:00+00:00", reverses_payment_id: "p2" },
      { id: "p3", league_id: LEAGUE_ID, kind: "payment", payer_user_id: "u3", receiver_user_id: "u1", amount_inr: 30, paid_on: "2026-09-04", logged_at: "2026-09-04T10:00:00+00:00", status: "pending", confirmed_at: null, reverses_payment_id: null },
      { id: "p4", league_id: LEAGUE_ID, kind: "payment", payer_user_id: "u3", receiver_user_id: "u1", amount_inr: 40, paid_on: "2025-12-30", logged_at: "2025-12-30T10:00:00+00:00", status: "confirmed", confirmed_at: "2025-12-30T12:00:00+00:00", reverses_payment_id: null },
      { id: "p5", league_id: LEAGUE_ID, kind: "payment", payer_user_id: "u3", receiver_user_id: "u1", amount_inr: 60, paid_on: "2026-12-02", logged_at: "2026-12-02T10:00:00+00:00", status: "confirmed", confirmed_at: "2026-12-02T12:00:00+00:00", reverses_payment_id: null },
    ],
    fixture_insights: [
      { fixture_id: "f1", odds_available: true, p_home: "0.5", p_draw: "0.3", p_away: "0.2", top_scores: [{ h: 1, a: 0, p: 0.12 }, { h: 1, a: 1, p: 0.1 }] },
      { fixture_id: "f3", odds_available: false, p_home: null, p_draw: null, p_away: null, top_scores: null },
    ],
    fixture_provider_data: [
      { fixture_id: "pf1", provider: "fotmob", xg_home: "1.5", xg_away: "0.5", xg_ok: true },
      { fixture_id: "pf1", provider: "understat", xg_home: "1.21", xg_away: "0.43", xg_ok: true },
      { fixture_id: "pf3", provider: "understat", xg_home: null, xg_away: null, xg_ok: false },
      { fixture_id: "pf3", provider: "fotmob", xg_home: 2.1, xg_away: 1.8, xg_ok: true },
    ],
    fixture_match_data: [
      { fixture_id: "f1", scorers: [{ team: "home", player: "Messi", minutes: [10, 94] }, { team: "away", player: "Mbappe", minutes: [50] }] },
      // two home goals recorded for a 1–0 → untrustworthy
      { fixture_id: "pf1", scorers: [{ team: "home", player: "Haaland", minutes: [12, 70] }] },
      // a 1–1 knockout whose list also swept in shootout kicks
      { fixture_id: "f6", scorers: [{ team: "home", player: "A", minutes: [30, 120] }, { team: "away", player: "B", minutes: [60, 120, 120] }] },
      { fixture_id: "pf3", scorers: [{ team: "home", player: "Salah", minutes: [5] }, { team: "away", player: "Foden", minutes: [45, 92] }, { team: "home", player: "Gakpo", minutes: [88] }] },
    ],
    knockout_brackets: [
      { user_id: "u1", tournament_id: "wc2026", champion_team_id: TEAMS.arg.id, correct_picks: 9, total_decided: 15, locked_at: "2026-06-28T00:00:00+00:00" },
      { user_id: "u2", tournament_id: "wc2026", champion_team_id: null, correct_picks: 0, total_decided: 0, locked_at: null },
    ],
    teams: Object.values(TEAMS),
    wrapped_snapshots: [],
  };
}

export const FREEZE_AT = "2026-12-01T00:00:00.000Z";
