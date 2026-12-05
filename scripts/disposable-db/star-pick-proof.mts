// Star pick: runs the REAL TypeScript settlement worker against the population left by
// star-pick-test.sql, then checks the persisted points. Disposable Postgres only.
//   node scripts/disposable-db/star-pick-proof.mts   (PGDATABASE defaults to postgres)
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec)) {
      const url = new URL(spec + ".ts", ctx.parentURL);
      if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
    }
    return next(spec, ctx);
  },
});

const { settleGameweekContest } = await import("../../lib/gameweek-db.ts");

const client = new pg.Client({
  host: "localhost",
  port: 55432,
  user: "postgres",
  password: "postgres",
  database: process.env.PGDATABASE ?? "postgres",
});
await client.connect();

const toParam = (v: unknown) => (typeof v === "object" && v !== null ? JSON.stringify(v) : v);
const admin: any = {
  from: (table: string) => ({
    insert: async (row: Record<string, unknown>) => {
      const keys = Object.keys(row);
      try {
        await client.query(
          `insert into cashford.${table} (${keys.join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")})`,
          keys.map((k) => toParam(row[k])),
        );
        return { data: null, error: null };
      } catch (error) {
        return { data: null, error: { message: String(error) } };
      }
    },
  }),
  async rpc(name: string, args: Record<string, unknown>) {
    const keys = Object.keys(args);
    try {
      const r = await client.query(
        `select cashford.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(",")}) as value`,
        keys.map((k) => toParam(args[k])),
      );
      return { data: r.rows[0].value, error: null };
    } catch (error) {
      return { data: null, error: { message: String(error) } };
    }
  },
};

function check(cond: boolean, label: string) {
  if (!cond) throw new Error(`FAIL  ${label}`);
  console.log(`PASS  ${label}`);
}

try {
  const ids = Object.fromEntries((await client.query("select k, v from sp_ids")).rows.map((r) => [r.k, r.v]));
  const pots = await client.query(
    "select id, gameweek_id from cashford.gameweek_contests where league_id = $1 order by gameweek_id = $2",
    [ids.l1, ids.gw15],
  );
  for (const pot of pots.rows) {
    const r = await settleGameweekContest(admin, pot.id);
    const label = pot.gameweek_id === ids.gw15 ? "GW15" : "GW14";
    check(r.outcome === "settled", `real worker settled ${label} (${r.outcome} ${r.reason ?? ""})`);
  }
  const rows = async (gw: string) =>
    (
      await client.query(
        `select e.user_id, r.points, r.exacts, r.goal_error, r.is_winner, r.net_inr, r.per_fixture
           from cashford.gameweek_entry_results r join cashford.gameweek_entries e on e.id = r.entry_id
          where e.league_id = $1 and e.gameweek_id = $2`,
        [ids.l1, gw],
      )
    ).rows;
  const g14 = await rows(ids.gw14);
  const a14 = g14.find((x) => x.user_id === ids.ua);
  const b14 = g14.find((x) => x.user_id === ids.ub);
  check(a14.points === 6 && a14.exacts === 2 && b14.points === 3, "GW14 scored 3/1/0 with no doubling (A 6, B 3)");
  check(
    a14.per_fixture.every((r: any) => Object.keys(r).sort().join() === "fixtureId,pts,verdict"),
    "GW14 per_fixture rows keep the pre-Star-pick shape",
  );
  const g15 = await rows(ids.gw15);
  const a15 = g15.find((x) => x.user_id === ids.ua);
  const b15 = g15.find((x) => x.user_id === ids.ub);
  check(a15.points === 9, `GW15 A: exact 3 + starred exact 6 + miss 0 = 9 (got ${a15.points})`);
  check(a15.exacts === 2, "GW15 A: the starred exact still counts as ONE exact (2 total)");
  check(a15.goal_error === 1, "GW15 A: goal error not doubled (1)");
  const starred = a15.per_fixture.filter((r: any) => r.starred);
  check(
    starred.length === 1 && starred[0].fixtureId === ids.g15f2 && starred[0].pts === 6,
    "GW15 A: the stored snapshot marks the starred row with 6 pts",
  );
  check(
    b15.points === 3 && b15.per_fixture.every((r: any) => !("starred" in r)),
    "GW15 B (starless legacy entry): scored undoubled, settlement not blocked",
  );
  check(a15.is_winner && a15.net_inr === 100 && b15.net_inr === -100, "GW15 money: A wins B's 100");
  console.log("ALL STAR PICK WORKER CASES PASSED");
} finally {
  await client.end();
}
