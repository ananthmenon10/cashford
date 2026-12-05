// Invariants over the synthetic year the UI renders from (tests/fixtures/wrapped-input.ts).
import { describe, expect, it } from "vitest";
import { buildWrapped, snapshotPayload } from "../../lib/wrapped";
import { buildContext } from "../../lib/wrapped-ledger";
import { makeWrappedInput, WRAPPED_INPUT_SAMPLE } from "../fixtures/wrapped-input";

const I = WRAPPED_INPUT_SAMPLE;
const R = buildWrapped(I);
const ids = I.members.map((m) => m.userId);

describe("synthetic input shape", () => {
  const wc = I.fixtures.filter((f) => f.competitionId === "comp-wc");
  const pl = I.fixtures.filter((f) => f.competitionId === "comp-pl");

  it("a full World Cup, June 11 – July 19, with knockouts beyond 90", () => {
    expect(wc).toHaveLength(104);
    expect(wc.filter((f) => f.cupRound === "group")).toHaveLength(72);
    expect(wc.filter((f) => f.isKnockout)).toHaveLength(32);
    expect(wc.some((f) => f.wentBeyond90)).toBe(true);
    expect(wc.every((f) => !f.wentBeyond90 || f.ftHome === f.ftAway)).toBe(true);
    expect(wc.every((f) => !f.isKnockout || f.advancer)).toBe(true);
    const kicks = wc.map((f) => f.kickoffAt).sort();
    expect(kicks[0] >= "2026-06-11").toBe(true);
    expect(kicks[kicks.length - 1] < "2026-07-20").toBe(true);
  });

  it("14 Premier League gameweeks of 10 from Aug 21 into December", () => {
    expect(pl).toHaveLength(140);
    expect(new Set(pl.map((f) => f.gwNumber)).size).toBe(14);
    const kicks = pl.map((f) => f.kickoffAt).sort();
    expect(kicks[0] >= "2026-08-21").toBe(true);
    expect(kicks[kicks.length - 1] >= "2026-12-01").toBe(true);
  });

  it("odds on most fixtures; xG and goals only on league fixtures, some missing", () => {
    expect(I.fixtures.filter((f) => f.model).length / I.fixtures.length).toBeGreaterThan(0.8);
    expect(wc.every((f) => f.xgHome == null && f.goals == null)).toBe(true);
    expect(pl.some((f) => f.xgHome == null && f.state === "final")).toBe(true);
    expect(pl.some((f) => f.goals == null && f.state === "final")).toBe(true);
    expect(pl.filter((f) => f.goals).length).toBeGreaterThan(100);
  });

  it("one member skipped rounds; clubs set; payments present", () => {
    const entered = R.audit.members.map((m) => m.roundsEntered);
    expect(new Set(entered).size).toBeGreaterThan(1);
    expect(I.members.every((m) => m.clubTeamId)).toBe(true);
    expect(I.payments.length).toBeGreaterThanOrEqual(2);
  });

  it("is deterministic per seed", () => {
    expect(makeWrappedInput()).toEqual(I);
    expect(makeWrappedInput({ seed: 7 })).not.toEqual(I);
  });
});

describe("money invariants", () => {
  it("every settled round nets to zero across members", () => {
    for (const r of I.rounds.filter((x) => x.outcome === "settled")) {
      expect(r.results.reduce((t, x) => t + x.netInr, 0), r.roundId).toBe(0);
    }
    expect(R.audit.unbalancedRoundIds).toEqual([]);
  });

  it("transfers reconcile exactly with round nets, per round and per member", () => {
    for (const r of I.rounds.filter((x) => x.outcome === "settled")) {
      for (const res of r.results) {
        const flow = I.transfers
          .filter((t) => t.roundId === r.roundId)
          .reduce((t, x) => t + (x.toUserId === res.userId ? x.amountInr : 0) - (x.fromUserId === res.userId ? x.amountInr : 0), 0);
        expect(flow, `${r.roundId}/${res.userId}`).toBe(res.netInr);
      }
    }
    expect(R.audit.transferMismatchUserIds).toEqual([]);
  });

  it("money is integer rupees", () => {
    for (const r of I.rounds) for (const x of r.results) expect(Number.isInteger(x.netInr)).toBe(true);
    for (const id of ids) expect(Number.isInteger(R.people[id].money.netInr)).toBe(true);
  });

  it("year nets sum to zero across the room; the race ends at each member's net", () => {
    expect(ids.reduce((t, id) => t + R.people[id].totals.year.netInr, 0)).toBe(0);
    const last = R.room.race.steps[R.room.race.steps.length - 1];
    for (const id of ids) expect(last.balances[id]).toBe(R.people[id].totals.year.netInr);
  });

  it("money triangle edges sum to each member's transfer net", () => {
    for (const id of ids) {
      const fromEdges = R.room.moneyTriangle.reduce((t, e) => t + (e.a === id ? e.aNetInr : e.b === id ? -e.aNetInr : 0), 0);
      expect(fromEdges).toBe(R.people[id].totals.year.netInr);
    }
  });
});

describe("breakdown invariants", () => {
  for (const id of ids) {
    it(`monthly and competition parts sum to the year (${id})`, () => {
      const t = R.people[id].totals;
      const sum = (xs: { [k: string]: number | null }[], k: string) => xs.reduce((a, x) => a + (x[k] as number), 0);
      for (const k of ["picks", "graded", "points", "exacts", "hits", "goalsPredicted", "goalsScored", "rounds", "netInr"]) {
        expect(sum(Object.values(t.byMonth), k), `byMonth.${k}`).toBe((t.year as Record<string, number | null>)[k]);
        expect(sum(Object.values(t.byCompetition), k), `byCompetition.${k}`).toBe((t.year as Record<string, number | null>)[k]);
        for (const c of Object.keys(t.byCompetition)) {
          expect(sum(Object.values(t.byCompetitionMonth[c]), k)).toBe((t.byCompetition[c] as Record<string, number | null>)[k]);
        }
      }
      expect(R.people[id].arc.monthlyNet.reduce((a, m) => a + m.netInr, 0)).toBe(t.year.netInr);
      expect(R.people[id].headline.netInr).toBe(t.year.netInr);
      expect(R.people[id].money.netInr).toBe(t.year.netInr);
    });
  }

  it("the ledger's league points match each settled gameweek's points", () => {
    const ctx = buildContext(I);
    for (const r of ctx.rounds.filter((x) => x.kind === "gameweek")) {
      for (const res of r.results) {
        const pts = ctx.ledger.filter((l) => l.roundId === r.roundId && l.userId === res.userId).reduce((t, l) => t + (l.points ?? 0), 0);
        expect(pts, `${r.roundId}/${res.userId}`).toBe(res.points);
      }
    }
  });

  it("days on top never exceed the span of the race", () => {
    const days = Object.values(R.room.race.daysOnTop).reduce((a, b) => a + b, 0);
    expect(days).toBeGreaterThan(0);
    expect(days).toBeLessThanOrEqual(176);
  });

  it("audit coverage matches the input", () => {
    expect(R.audit.coverage.fixtures).toBe(244);
    expect(R.audit.coverage.void).toBe(1);
    expect(R.audit.coverageByCompetition["comp-wc"].withXg).toBe(0);
    expect(R.audit.orphanPicks).toBe(0);
    const picks = R.audit.members.reduce((t, m) => t + m.picks, 0);
    expect(picks).toBe(I.picks.length);
  });

  it("the sample year renders the headline stats (no null headline cards)", () => {
    for (const id of ids) {
      const p = R.people[id];
      expect(p.arc.halves).not.toBeNull();
      expect(p.dna.mostCalled).not.toBeNull();
      expect(p.odds.botTest).not.toBeNull();
      expect(p.teams.clubBias).not.toBeNull();
      expect(p.money.potRecord).not.toBeNull();
      expect(p.habits.deadline).not.toBeNull();
    }
    expect(R.room.race.leadChanges).toBeGreaterThan(0);
  });
});

describe("serialization", () => {
  it("JSON round-trips to an equal value", () => {
    expect(JSON.parse(JSON.stringify(R))).toEqual(R);
  });

  it("contains no undefined, NaN or Infinity anywhere", () => {
    const bad: string[] = [];
    const walk = (v: unknown, path: string) => {
      if (v === undefined) bad.push(path);
      else if (typeof v === "number" && !Number.isFinite(v)) bad.push(path);
      else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    };
    walk(R, "R");
    expect(bad).toEqual([]);
  });

  it("carries no English copy: strings with spaces appear only in data-label fields", () => {
    const LABEL_KEYS = new Set(["homeName", "awayName", "name", "leagueName", "scorer", "championName"]);
    const offenders: string[] = [];
    const walk = (v: unknown, key: string) => {
      if (typeof v === "string" && /\s/.test(v) && !LABEL_KEYS.has(key)) offenders.push(`${key}=${v}`);
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    walk(R, "");
    expect(offenders).toEqual([]);
  });

  it("is deterministic", () => {
    expect(buildWrapped(makeWrappedInput())).toEqual(R);
  });

  it("builds a snapshot payload per member", () => {
    const s = snapshotPayload(I, R, "user-a", "2026-12-03T00:00:00.000Z")!;
    expect(s).toMatchObject({ version: 1, year: 2026, leagueSlug: I.leagueSlug, userId: "user-a" });
    expect(s.person).toBe(R.people["user-a"]);
    expect(snapshotPayload(I, R, "nobody", "2026-12-03T00:00:00.000Z")).toBeNull();
  });
});

describe("edge years", () => {
  it("a league with no picks, rounds or payments still builds a complete result", () => {
    const empty = { ...I, fixtures: [], picks: [], rounds: [], transfers: [], payments: [], brackets: [] };
    const r = buildWrapped(empty);
    expect(Object.keys(r.people)).toEqual(ids);
    expect(r.room.months).toEqual([]);
    expect(r.room.race.steps).toEqual([]);
    expect(r.people["user-a"].headline).toMatchObject({ picks: 0, netInr: 0, rankByNet: 1, rankByPoints: 1, bracket: null });
    expect(r.room.awards.oracle).toBeNull();
    expect(r.audit.nulls.length).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it("a competition with zero rounds yields zero aggregates for it", () => {
    const cupOnly = {
      ...I,
      fixtures: I.fixtures.filter((f) => f.competitionId === "comp-wc"),
      picks: I.picks.filter((p) => p.fixtureId.startsWith("wc-")),
      rounds: I.rounds.filter((r) => r.competitionId === "comp-wc"),
      transfers: I.transfers.filter((t) => t.competitionId === "comp-wc"),
    };
    const r = buildWrapped(cupOnly);
    expect(r.people["user-a"].totals.byCompetition["comp-pl"]).toMatchObject({ picks: 0, rounds: 0, netInr: 0, pointsPerPick: null });
    expect(r.people["user-a"].money.potRecord).toBeNull();
    expect(r.room.photoFinishes).toEqual({ tiebreak: [], split: [], byOnePoint: [] });
    expect(r.room.months).toEqual(["2026-06", "2026-07"]);
  });
});
