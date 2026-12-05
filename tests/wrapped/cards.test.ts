// Cashford Wrapped — the story-card view models (lib/wrapped-cards.ts), the filter helpers behind
// the full stats page, the chart geometry and the copy module's formatting. Rendered from the
// synthetic sample year, plus a thin-sample variant with every nullable stat blanked.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildWrapped, snapshotPayload } from "../../lib/wrapped";
import { WRAPPED_INPUT_SAMPLE, blankWrappedPayload } from "../fixtures/wrapped-input";
import type { WrappedSnapshotPayload } from "../../lib/wrapped-view";
import {
  EMPTY_AGG,
  WRAPPED_CARD_KEYS,
  awardsCard,
  bottomLineCard,
  cardIndexFromHash,
  cardModels,
  competitionIdFor,
  filteredAgg,
  filteredFormSeries,
  filteredMonthlyNet,
  isWrappedCardKey,
  moneyFlows,
  openerCard,
  parseStatsFilter,
  raceCard,
  rivalsCard,
  scorelineGrid,
  sharpCard,
  slimPayload,
  statsSearchString,
  visibleCards,
  worstExample,
  wrappedShareImagePath,
} from "../../lib/wrapped-cards";
import { linearScale, segmentPaths, spreadLabels, stepPath } from "../../lib/wrapped-charts";
import { WRAPPED_COPY, wrappedFmt } from "../../lib/wrapped-copy";
import { WRAPPED_MIN } from "../../lib/wrapped-rules";

const GENERATED_AT = "2026-12-20T00:00:00.000Z";
const RESULT = buildWrapped(WRAPPED_INPUT_SAMPLE);
const IDS = WRAPPED_INPUT_SAMPLE.members.map((m) => m.userId);
const payloadFor = (userId: string) => snapshotPayload(WRAPPED_INPUT_SAMPLE, RESULT, userId, GENERATED_AT)!;
const PAYLOADS = IDS.map(payloadFor);

/** Every number reachable in a value is finite (no NaN / Infinity leaking into a card). */
function nonFiniteNumbers(value: unknown, path = "$"): string[] {
  if (typeof value === "number") return Number.isFinite(value) ? [] : [path];
  if (Array.isArray(value)) return value.flatMap((v, i) => nonFiniteNumbers(v, `${path}[${i}]`));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => nonFiniteNumbers(v, `${path}.${k}`));
  return [];
}

describe("card keys", () => {
  it("are the twelve stable keys, in story order", () => {
    expect(WRAPPED_CARD_KEYS).toEqual([
      "opener", "bottom-line", "race", "sharp", "signature", "bot",
      "called-it", "teams", "heartbreak", "rivals", "habits", "awards",
    ]);
    expect(isWrappedCardKey("race")).toBe(true);
    expect(isWrappedCardKey("nope")).toBe(false);
  });

  it("every key has a title in the copy module", () => {
    for (const k of WRAPPED_CARD_KEYS) expect(WRAPPED_COPY.titles[k].length).toBeGreaterThan(0);
  });
});

describe("view models over the sample year", () => {
  it("shows all twelve cards for every member, with only finite numbers", () => {
    for (const p of PAYLOADS) {
      expect(visibleCards(p)).toEqual([...WRAPPED_CARD_KEYS]);
      expect(nonFiniteNumbers(cardModels(p))).toEqual([]);
    }
  });

  it("opener mirrors the headline", () => {
    const p = PAYLOADS[0];
    const m = openerCard(p)!;
    expect(m.picks).toBe(p.person.headline.picks);
    expect(m.roundsEntered).toBe(p.person.headline.roundsEntered);
    expect(m.exacts).toBe(p.person.totals.year.exacts);
    expect(m.competitions).toBe(2);
  });

  it("bottom line: the competition split sums to the year net and best ≠ worst month", () => {
    for (const p of PAYLOADS) {
      const m = bottomLineCard(p)!;
      expect(m.split.reduce((t, x) => t + x.netInr, 0)).toBe(m.netInr);
      if (m.bestMonth && m.worstMonth) expect(m.worstMonth.month).not.toBe(m.bestMonth.month);
    }
  });

  it("race: three series from ₹0 to each member's last balance; one marker per lead change", () => {
    const p = PAYLOADS[2];
    const m = raceCard(p)!;
    const last = p.room.race.steps[p.room.race.steps.length - 1];
    expect(m.series).toHaveLength(3);
    for (const s of m.series) {
      expect(s.points[0].net).toBe(0);
      expect(s.final).toBe(last.balances[s.userId]);
    }
    expect(m.markers).toHaveLength(p.room.race.steps.filter((s) => s.leadChange && s.leaderId).length);
    expect(m.daysOnTop).toBe(p.person.arc.daysOnTop);
    expect(m.series.filter((s) => s.isSelf).map((s) => s.userId)).toEqual([p.person.userId]);
  });

  it("sharp: own points per pick from totals, the others' from their monthly form sums", () => {
    const p = PAYLOADS[0];
    const m = sharpCard(p)!;
    const self = m.compare.find((c) => c.isSelf)!;
    expect(self.pointsPerPick).toBe(p.person.totals.year.pointsPerPick);
    for (const other of m.compare.filter((c) => !c.isSelf)) {
      const rows = p.room.monthlyForm[other.userId];
      const graded = rows.reduce((t, r) => t + r.graded, 0);
      expect(other.pointsPerPick).toBeCloseTo(rows.reduce((t, r) => t + r.points, 0) / graded, 10);
    }
    expect(m.form).toHaveLength(3);
    expect(m.form[0].points.map((x) => x.month)).toEqual(p.room.months);
  });

  it("rivals: flows run payer → receiver with positive amounts, and agree with each rival's net", () => {
    const p = PAYLOADS[1];
    const flows = moneyFlows(p.room, p.person.userId);
    for (const f of flows) expect(f.amountInr).toBeGreaterThan(0);
    const m = rivalsCard(p)!;
    for (const r of m.rivals) {
      if (r.netWithSelf == null || r.netWithSelf === 0) continue;
      const f = flows.find((x) => [x.from.userId, x.to.userId].sort().join() === [r.userId, p.person.userId].sort().join())!;
      expect(f.to.userId).toBe(r.netWithSelf > 0 ? p.person.userId : r.userId);
      expect(f.amountInr).toBe(Math.abs(r.netWithSelf));
    }
    expect(m.rivals.map((r) => r.userId)).not.toContain(p.person.userId);
  });

  it("awards: titles are the viewer's wins; tables sorted by rank", () => {
    for (const p of PAYLOADS) {
      const m = awardsCard(p)!;
      expect(m.titles).toEqual(m.awards.filter((a) => a.winner.userId === p.person.userId).map((a) => a.key));
      expect(m.byMoney.map((r) => r.netRank)).toEqual([...m.byMoney.map((r) => r.netRank)].sort((a, b) => a - b));
      expect(m.byPoints.map((r) => r.pointsRank)).toEqual([...m.byPoints.map((r) => r.pointsRank)].sort((a, b) => a - b));
      expect(m.self?.userId).toBe(p.person.userId);
    }
  });

  it("scoreline grid accounts for every call", () => {
    for (const p of PAYLOADS) {
      const g = scorelineGrid(p.person, 4);
      expect(g.cells).toHaveLength(16);
      expect(g.cells.reduce((t, c) => t + c.called, 0) + g.outside).toBe(g.total);
      expect(g.total).toBe(p.person.dna.fingerprint.reduce((t, f) => t + f.called, 0));
    }
  });

  it("worst example: fewest points, then the latest kickoff", () => {
    const ex = PAYLOADS[0].person.drama.rightAtHalfTime!.examples;
    const w = worstExample(ex)!;
    expect(ex.every((e) => (e.points ?? 0) >= (w.points ?? 0))).toBe(true);
    expect(worstExample([])).toBeNull();
  });

  it("slimPayload drops race fixture refs but keeps balances and times", () => {
    const slim = slimPayload(PAYLOADS[0]);
    expect(slim.room.race.steps.every((s) => s.round.fixture === null)).toBe(true);
    expect(slim.room.race.steps.map((s) => s.balances)).toEqual(PAYLOADS[0].room.race.steps.map((s) => s.balances));
    expect(raceCard(slim)).toEqual(raceCard(PAYLOADS[0]));
    expect(PAYLOADS[0].room.race.steps.some((s) => s.round.fixture !== null)).toBe(true); // input untouched
  });
});

describe("null handling", () => {
  it("a thin-sample payload skips the cards whose essential stats are all null", () => {
    const thin = blankWrappedPayload(PAYLOADS[0]);
    expect(visibleCards(thin)).toEqual(["opener", "bottom-line", "race", "sharp", "rivals", "awards"]);
    const models = cardModels(thin);
    expect(nonFiniteNumbers(models)).toEqual([]);
    expect(models.opener!.bracket).toBeNull();
    expect(models["bottom-line"]!.bestMonth).toBeNull();
    expect(models.sharp!.resultRate).toBeNull();
    expect(models.sharp!.cup).toBeNull();
    expect(models.rivals!.rivals.every((r) => r.sameResultRate === null)).toBe(true);
    expect(models.awards!.awards).toEqual([]);
  });

  it("a member with no picks and no rounds gets no opener / bottom line / sharp", () => {
    const empty: WrappedSnapshotPayload = blankWrappedPayload(PAYLOADS[2]);
    empty.person.headline = { ...empty.person.headline, picks: 0, roundsEntered: 0, fixturesCovered: 0, goalsPredicted: 0 };
    empty.person.money = { ...empty.person.money, roundsEntered: 0 };
    empty.person.totals.year = { ...EMPTY_AGG };
    const keys = visibleCards(empty);
    expect(keys).not.toContain("opener");
    expect(keys).not.toContain("bottom-line");
    expect(keys).not.toContain("sharp");
    expect(keys).toContain("awards");
  });

  it("a one-member room has no race and no rivals", () => {
    const solo = blankWrappedPayload(PAYLOADS[0]);
    solo.room.members = solo.room.members.filter((m) => m.userId === solo.person.userId);
    solo.room.race = { ...solo.room.race, steps: solo.room.race.steps.slice(0, 1) };
    expect(visibleCards(solo)).not.toContain("race");
    expect(visibleCards(solo)).not.toContain("rivals");
  });

  it("only the share-image path and hash helpers build strings — and they carry the token and card key", () => {
    expect(wrappedShareImagePath("tok_ABC-123", "called-it")).toBe("/api/wrapped/card/tok_ABC-123/called-it");
    const keys = visibleCards(PAYLOADS[0]);
    expect(cardIndexFromHash("#3", keys)).toBe(2);
    expect(cardIndexFromHash("#bottom-line", keys)).toBe(1);
    expect(cardIndexFromHash("#99", keys)).toBe(0);
    expect(cardIndexFromHash("", keys)).toBe(0);
    expect(cardIndexFromHash("#signature", ["opener", "awards"])).toBe(0);
  });
});

describe("stats page filters", () => {
  const p = PAYLOADS[0];
  const { room, person } = p;
  const cup = competitionIdFor(room, "cup")!;
  const league = competitionIdFor(room, "league")!;

  it("parses only known values", () => {
    expect(parseStatsFilter(room, { comp: "cup", month: "2026-07" })).toEqual({ competition: "cup", month: "2026-07" });
    expect(parseStatsFilter(room, { comp: "nba", month: "2031-01" })).toEqual({ competition: "all", month: "all" });
    expect(statsSearchString(null, { competition: "all", month: "all" })).toBe("");
    expect(statsSearchString("user-b", { competition: "league", month: "2026-10" })).toBe("?as=user-b&comp=league&month=2026-10");
  });

  it("reads the engine's own breakdowns for each filter", () => {
    expect(filteredAgg(person.totals, room, { competition: "all", month: "all" })).toBe(person.totals.year);
    expect(filteredAgg(person.totals, room, { competition: "cup", month: "all" })).toBe(person.totals.byCompetition[cup]);
    expect(filteredAgg(person.totals, room, { competition: "all", month: "2026-09" })).toBe(person.totals.byMonth["2026-09"]);
    expect(filteredAgg(person.totals, room, { competition: "league", month: "2026-09" })).toBe(person.totals.byCompetitionMonth[league]["2026-09"]);
    // no World Cup in October: an honest zero, never a borrowed number
    expect(filteredAgg(person.totals, room, { competition: "cup", month: "2026-10" }).picks).toBe(0);
  });

  it("form series per competition plots only months with enough graded picks", () => {
    const series = filteredFormSeries(RESULT.people, room, person.userId, "league");
    expect(series).toHaveLength(3);
    for (const s of series) {
      for (const pt of s.points) {
        const agg = RESULT.people[s.userId].totals.byCompetitionMonth[league]?.[pt.month];
        if (!agg || agg.graded < WRAPPED_MIN.monthForm) expect(pt.value).toBeNull();
        else expect(pt.value).toBe(agg.pointsPerPick);
      }
    }
    // World Cup months only in June/July
    const cupSeries = filteredFormSeries(RESULT.people, room, person.userId, "cup")[0];
    expect(cupSeries.points.filter((x) => x.value != null).map((x) => x.month)).toEqual(["2026-06", "2026-07"]);
  });

  it("monthly net per competition sums to that competition's net", () => {
    const net = filteredMonthlyNet(person, room, "league");
    expect(net.reduce((t, m) => t + m.netInr, 0)).toBe(person.totals.byCompetition[league].netInr);
  });
});

describe("chart geometry", () => {
  it("scales linearly and survives a flat domain", () => {
    const s = linearScale(0, 10, 0, 100);
    expect(s(5)).toBe(50);
    expect(linearScale(3, 3, 0, 100)(3)).toBe(50);
  });

  it("breaks lines at nulls and keeps a lone point drawable", () => {
    const id = (v: number) => v;
    const paths = segmentPaths([{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: null }, { x: 3, y: 4 }], id, id);
    expect(paths).toEqual(["M0 1 L1 2", "M3 4 l0.01 0"]);
    expect(stepPath([{ x: 0, y: 0 }, { x: 2, y: 5 }], id, id)).toBe("M0 0 H2 V5");
  });

  it("spreads direct labels at least the minimum gap apart, inside the bounds", () => {
    const ys = spreadLabels([50, 52, 51], 12, 0, 200);
    const sorted = [...ys].sort((a, b) => a - b);
    expect(sorted[1] - sorted[0]).toBeGreaterThanOrEqual(12);
    expect(sorted[2] - sorted[1]).toBeGreaterThanOrEqual(12);
    const clamped = spreadLabels([195, 198, 199], 12, 0, 200);
    expect(Math.max(...clamped)).toBeLessThanOrEqual(200);
  });
});

describe("copy", () => {
  it("formats money with the app's inr helper and rates as whole percentages", () => {
    expect(wrappedFmt.money(1250)).toBe("+₹1,250");
    expect(wrappedFmt.money(-1400)).toBe("−₹1,400");
    expect(wrappedFmt.pct(0.5545)).toBe("55%");
    expect(wrappedFmt.ppp(0.8957)).toBe("0.90");
    expect(wrappedFmt.duration(35)).toBe("35 min");
    expect(wrappedFmt.duration(489)).toBe("8 h 9 min");
    expect(wrappedFmt.hour(0)).toBe("12 am");
    expect(wrappedFmt.hour(18)).toBe("6 pm");
    expect(wrappedFmt.monthShort("2026-09")).toBe("Sep");
  });

  it("never uses the words the app avoids", () => {
    const src = readFileSync(fileURLToPath(new URL("../../lib/wrapped-copy.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/\b(bet|bets|betting|wager\w*|gambl\w*|punt\w*)\b/i);
  });
});
