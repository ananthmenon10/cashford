// Cashford Wrapped — the league-home teaser card (jsdom), its pure model `entryTeaser` and the
// happy-stat picker `pickTeaser` / `pickTeaserHighlights`. The card is one link to the viewer's
// story, shows the real visible-card count and the members, and reveals ONE hero number (the
// viewer's best stat, after a one-off shimmer) with up to three highlight chips. Every number it
// shows is a happy one for that person: a loss, a negative net, a zero or a bottom rank never
// reaches the model, so it cannot reach the DOM.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { WrappedTeaserCard } from "../../components/wrapped/entry/WrappedTeaserCard";
import { buildWrapped, snapshotPayload } from "../../lib/wrapped";
import { WRAPPED_INPUT_SAMPLE, blankWrappedPayload } from "../fixtures/wrapped-input";
import {
  entryTeaser,
  pickTeaser,
  pickTeaserHighlights,
  teaserCandidates,
  visibleCards,
  type TeaserFields,
  type TeaserHighlight,
  type WrappedEntryTeaser,
} from "../../lib/wrapped-cards";
import { WRAPPED_ENTRY_COPY as E } from "../../lib/wrapped-copy";
import { inr } from "../../components/ui";
import { WRAPPED_TEASER_SELECT, loadWrappedTeaser } from "../../lib/wrapped-load";
import type { WrappedSnapshotPayload } from "../../lib/wrapped-view";

const RESULT = buildWrapped(WRAPPED_INPUT_SAMPLE);
const IDS = WRAPPED_INPUT_SAMPLE.members.map((m) => m.userId);
const PAYLOADS = IDS.map((id) => snapshotPayload(WRAPPED_INPUT_SAMPLE, RESULT, id, "2026-12-20T00:00:00.000Z")!);
const HREF = "/leagues/sample-league/wrapped";
const NEGATIVE = PAYLOADS.findIndex((p) => p.person.headline.netInr < 0);
const POSITIVE = PAYLOADS.findIndex((p) => p.person.headline.netInr > 0 && p.person.headline.rankByNet === 1);

/** A member last on everything with a net in the red and a thin, mostly-null year. */
function lastOnEverything(p: WrappedSnapshotPayload): WrappedSnapshotPayload {
  const b = blankWrappedPayload(p);
  const n = b.room.members.length;
  const awards = Object.fromEntries(
    Object.entries(b.room.awards).map(([k, v]) => [k, k === "signatureScoreline" ? v : v && v.userId === p.userId ? null : v]),
  ) as typeof b.room.awards;
  return {
    ...b,
    person: {
      ...b.person,
      headline: { ...b.person.headline, netInr: -4750, rankByNet: n, rankByPoints: n },
      totals: { ...b.person.totals, year: { ...b.person.totals.year, netInr: -4750, exactRate: 0.04 } },
      arc: { ...b.person.arc, daysOnTop: 0, bestMonth: { month: "2026-08", rounds: 3, netInr: -100 }, runs: { ...b.person.arc.runs, longestResultStreak: null } },
      money: { ...b.person.money, netInr: -4750, potRecord: null, bestRound: null },
      odds: { ...b.person.odds, upsetsCalled: 0, botTest: { fixtures: 100, personPoints: 80, botPoints: 95, margin: -15 } },
      teams: { ...b.person.teams, bestRead: null },
    },
    room: { ...b.room, awards, soloCalls: { ...b.room.soloCalls, [p.userId]: { onlyRight: 0, onlyWrong: 12, soleWinnerCupInr: 0 } } },
  };
}

function renderTeaser(teaser: WrappedEntryTeaser, league = "Sample League") {
  return render(<WrappedTeaserCard href={HREF} leagueName={league} year={2026} teaser={teaser} />);
}
function renderCard(p: WrappedSnapshotPayload) {
  return renderTeaser(entryTeaser(p)!, p.leagueName);
}

/** Every number-bearing piece of a teaser's text, for the happy-only checks. */
function texts(t: WrappedEntryTeaser): string[] {
  const hero = t.hero ? E.hero(t.hero) : null;
  return [...(hero ? [hero.figure, hero.label, E.highlight(t.hero!)] : []), ...t.highlights.map(E.highlight)];
}
function assertHappy(t: WrappedEntryTeaser) {
  for (const s of texts(t)) {
    expect(s).not.toMatch(/null|NaN|undefined|Infinity/);
    expect(s).not.toMatch(/−|-\d|-₹/); // no negative anywhere
    expect(s).not.toMatch(/(^|\D)0 /); // no "0 pots won"
    expect(s).not.toMatch(/\b(bet|wager|gamble|punt|banker)\b/i);
    expect(s).not.toMatch(/last|worst|behind/i);
  }
  for (const h of [t.hero, ...t.highlights].filter(Boolean) as TeaserHighlight[]) {
    for (const v of Object.values(h.value)) if (typeof v === "number") expect(v).toBeGreaterThan(0);
  }
}

afterEach(() => cleanup());

// ── pickTeaser ───────────────────────────────────────────────────────────────────────────────

const WINNER: TeaserFields = {
  netInr: 6000, memberCount: 5, rankByNet: 1, rankByPoints: 2, points: 210, picks: 240, fixturesCovered: 230, roundsEntered: 30,
  exacts: 32, exactRate: 0.14, longestResultStreak: 10, daysOnTop: 120, bestMonth: { month: "2026-07", netInr: 2500 },
  potsWon: 4, biggestPotInr: 800, bestRoundInr: 700, upsetsCalled: 12, botMargin: 20, soloRight: 9, titles: ["oracle", "banker"],
};
const MID: TeaserFields = {
  netInr: -1250, memberCount: 5, rankByNet: 3, rankByPoints: 3, points: 150, picks: 200, fixturesCovered: 190, roundsEntered: 25,
  exacts: 18, exactRate: 0.09, longestResultStreak: 6, daysOnTop: 0, bestMonth: { month: "2026-09", netInr: 900 },
  potsWon: 2, biggestPotInr: 500, bestRoundInr: 500, upsetsCalled: 4, botMargin: -5, soloRight: 3, titles: [],
};
const LAST_THIN: TeaserFields = {
  netInr: -4750, memberCount: 5, rankByNet: 5, rankByPoints: 5, points: 40, picks: 60, fixturesCovered: 58, roundsEntered: 8,
  exacts: 0, exactRate: 0, longestResultStreak: 1, daysOnTop: 0, bestMonth: { month: "2026-08", netInr: -100 },
  potsWon: 0, biggestPotInr: null, bestRoundInr: null, upsetsCalled: 0, botMargin: -30, soloRight: 0, titles: [],
};
const ALL_NULL: TeaserFields = {
  netInr: null, memberCount: null, rankByNet: null, rankByPoints: null, points: null, picks: null, fixturesCovered: null,
  roundsEntered: null, exacts: null, exactRate: null, longestResultStreak: null, daysOnTop: null, bestMonth: null, potsWon: null,
  biggestPotInr: null, bestRoundInr: null, upsetsCalled: null, botMargin: null, bestRead: null, soloRight: null,
};

const keys = (hs: TeaserHighlight[]) => hs.map((h) => h.key);

describe("pickTeaser — only happy stats, best first", () => {
  it("a winner: the positive net is the hero; 1st on money and titles follow; one money stat at most", () => {
    const { hero, highlights } = pickTeaser(WINNER);
    expect(hero).toEqual({ key: "net", value: { inr: 6000 } });
    expect(keys(highlights)).toEqual(["rankMoney", "titles", "daysOnTop"]);
    expect(pickTeaserHighlights(WINNER)).toEqual(highlights);
  });

  it("a mid-table player in the red: no net, no rank, no bot margin; hero is their best real stat", () => {
    const { hero, highlights } = pickTeaser(MID);
    expect(hero?.key).toBe("exacts");
    expect(keys(highlights)).toEqual(["streak", "pots", "bestMonth"]); // +₹900 in September: money, but positive
    const all = [hero!, ...highlights];
    expect(all.some((h) => h.key === "net" || h.key === "rankMoney" || h.key === "rankPoints" || h.key === "bot")).toBe(false);
  });

  it("last place with a thin year in the red still gets a hero and three chips, all participation positives", () => {
    const { hero, highlights } = pickTeaser(LAST_THIN);
    expect(hero).toEqual({ key: "points", value: { count: 40 } });
    expect(keys(highlights)).toEqual(["fixtures", "picks", "rounds"]);
  });

  it("all-null fields: nothing to show", () => {
    expect(pickTeaser(ALL_NULL)).toEqual({ hero: null, highlights: [] });
    expect(pickTeaser({})).toEqual({ hero: null, highlights: [] });
  });

  it("never admits a zero, a negative, a non-finite or a non-1st rank", () => {
    for (const f of [WINNER, MID, LAST_THIN]) {
      for (const c of teaserCandidates(f)) {
        for (const v of Object.values(c.h.value)) if (typeof v === "number") expect(v).toBeGreaterThan(0);
        if (c.h.key === "rankMoney" || c.h.key === "rankPoints") expect(c.h.value.rank).toBe(1);
      }
    }
    const weird = pickTeaser({ netInr: Number.NaN, exacts: Infinity, points: -3, potsWon: 0.4, memberCount: 1, rankByNet: 1 });
    expect(weird).toEqual({ hero: null, highlights: [] });
  });

  it("variety: never two from one group, never the hero twice; deterministic", () => {
    const a = pickTeaser(WINNER);
    expect(new Set(keys([a.hero!, ...a.highlights])).size).toBe(4);
    const money = [a.hero!, ...a.highlights].filter((h) => ["bestMonth", "biggestPot", "bestRound"].includes(h.key));
    expect(money.length).toBeLessThanOrEqual(1);
    expect(pickTeaser(WINNER)).toEqual(a);
  });
});

// ── entryTeaser over the sample year ─────────────────────────────────────────────────────────

describe("entryTeaser", () => {
  it("carries the viewer's visible-card count and every member, flagging the viewer", () => {
    for (const p of PAYLOADS) {
      const t = entryTeaser(p)!;
      expect(t.cards).toBe(visibleCards(p).length);
      expect(t.members.map((m) => m.userId)).toEqual(p.room.members.map((m) => m.userId));
      expect(t.members.filter((m) => m.isViewer).map((m) => m.userId)).toEqual([p.userId]);
    }
  });

  it("every sample member (and their thin year) gets a hero and three happy highlights", () => {
    for (const p of [...PAYLOADS, ...PAYLOADS.map(blankWrappedPayload)]) {
      const t = entryTeaser(p)!;
      expect(t.hero).not.toBeNull();
      expect(t.highlights).toHaveLength(3);
      assertHappy(t);
    }
  });

  it("money is shown only when > 0: the net-negative member's net is nowhere in the model", () => {
    expect(NEGATIVE).toBeGreaterThanOrEqual(0);
    const t = entryTeaser(PAYLOADS[NEGATIVE])!;
    expect([t.hero, ...t.highlights].some((h) => h?.key === "net")).toBe(false);
    expect(JSON.stringify(t)).not.toContain(String(PAYLOADS[NEGATIVE].person.headline.netInr));
    const w = entryTeaser(PAYLOADS[POSITIVE])!;
    expect(w.hero).toEqual({ key: "net", value: { inr: PAYLOADS[POSITIVE].person.headline.netInr } });
  });

  it("a synthetic member last on everything and in the red still gets a hero and three happy chips", () => {
    const p = lastOnEverything(PAYLOADS[NEGATIVE]);
    const t = entryTeaser(p)!;
    expect(t).not.toBeNull();
    expect(t.hero).not.toBeNull();
    expect(t.highlights).toHaveLength(3);
    assertHappy(t);
    expect(JSON.stringify(t)).not.toContain("4750");
  });

  it("returns null when the story would have no cards", () => {
    const p = blankWrappedPayload(PAYLOADS[0]);
    const empty: WrappedSnapshotPayload = {
      ...p,
      person: {
        ...p.person,
        headline: { ...p.person.headline, picks: 0, roundsEntered: 0 },
        money: { ...p.person.money, roundsEntered: 0 },
      },
      room: { ...p.room, race: { ...p.room.race, steps: [] }, months: [], luckVsSkill: [], awards: { ...p.room.awards, oracle: null, maverick: null, banker: null, lastMinute: null, heartbreaker: null, botBeater: null } },
    };
    const count = visibleCards(empty).length;
    expect(entryTeaser(empty) === null).toBe(count === 0);
  });
});

// ── the card ─────────────────────────────────────────────────────────────────────────────────

describe("WrappedTeaserCard", () => {
  it("is one link to the viewer's story, named with the league, year, hero, chips and card count", () => {
    renderCard(PAYLOADS[POSITIVE]);
    const t = entryTeaser(PAYLOADS[POSITIVE])!;
    const label = E.linkLabel("Sample League", 2026, [E.highlight(t.hero!), ...t.highlights.map(E.highlight)], t.cards);
    const link = screen.getByRole("link", { name: label });
    expect(link).toHaveAttribute("href", HREF);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(label).toContain(inr(PAYLOADS[POSITIVE].person.headline.netInr)); // "+₹1,250 on the year"
    expect(label).toMatch(/^Your 2026 Wrapped for Sample League: \+₹/);
  });

  it("server-renders the hero figure (win colour) and its label in the DOM, under the redaction bar", () => {
    renderCard(PAYLOADS[POSITIVE]);
    const card = screen.getByTestId("wrapped-teaser");
    const hero = screen.getByTestId("wrapped-teaser-hero");
    expect(hero).toHaveTextContent(inr(PAYLOADS[POSITIVE].person.headline.netInr));
    expect(hero).toHaveClass("text-win", "wrapped-entry-num");
    expect(hero.className).not.toContain("text-loss");
    expect(hero.parentElement!.querySelector(".wrapped-entry-redact")).not.toBeNull();
    expect(screen.getByTestId("wrapped-teaser-hero-label")).toHaveTextContent(E.hero(entryTeaser(PAYLOADS[POSITIVE])!.hero!).label);
    expect(card).toHaveTextContent(E.kicker("Sample League", 2026));
    expect(card).toHaveTextContent(E.cards(visibleCards(PAYLOADS[POSITIVE]).length));
    expect(card).toHaveTextContent(E.headlines[0]);
    expect(card).toHaveTextContent(E.cta);
    expect(card.querySelector("svg")).not.toBeNull();
  });

  it("net-negative member: no money and no minus sign anywhere — text, aria or markup", () => {
    const p = PAYLOADS[NEGATIVE];
    const { container } = renderCard(p);
    const html = container.innerHTML;
    const net = p.person.headline.netInr;
    expect(html).not.toContain(inr(net));
    expect(html).not.toContain(Math.abs(net).toLocaleString("en-IN"));
    expect(html).not.toContain("−");
    expect(html).not.toContain("text-loss");
    expect(screen.getByRole("link").getAttribute("aria-label")).not.toContain(String(Math.abs(net)));
    expect(screen.getByTestId("wrapped-teaser-hero")).toHaveClass("text-win");
  });

  it("renders the three highlights as chips with clean text; the old sub line only as the fallback", () => {
    for (const p of PAYLOADS) {
      renderCard(p);
      const t = entryTeaser(p)!;
      const chips = [...screen.getByTestId("wrapped-teaser-highlights").querySelectorAll("[data-key]")].map((el) => el.textContent);
      expect(chips).toEqual(t.highlights.map(E.highlight));
      expect(screen.getByTestId("wrapped-teaser")).not.toHaveTextContent(E.subs[0]);
      cleanup();
    }
    const bare: WrappedEntryTeaser = { ...entryTeaser(PAYLOADS[0])!, hero: null, highlights: [] };
    renderTeaser(bare);
    expect(screen.getByTestId("wrapped-teaser")).toHaveTextContent(E.subs[0]);
    expect(screen.queryByTestId("wrapped-teaser-hero")).toBeNull();
    expect(screen.getByRole("link").getAttribute("aria-label")).toBe(`Your 2026 Wrapped for Sample League. ${E.cards(bare.cards)}.`);
  });

  it("shows one initial per member, the viewer's last (on top of the overlap)", () => {
    renderCard(PAYLOADS[1]);
    const chips = [...screen.getByTestId("wrapped-teaser").querySelectorAll("span.rounded-full.border-2")].map((el) => el.textContent);
    expect(chips).toHaveLength(PAYLOADS[1].room.members.length);
    expect(chips[chips.length - 1]).toBe(PAYLOADS[1].person.name[0].toUpperCase());
  });

  it("the visual number, bar and chips are aria-hidden (the link's name speaks for them)", () => {
    renderCard(PAYLOADS[0]);
    const card = screen.getByTestId("wrapped-teaser");
    expect(card.querySelector(".wrapped-entry-redact")!.closest("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByTestId("wrapped-teaser-hero").closest("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByTestId("wrapped-teaser-highlights")).toHaveAttribute("aria-hidden", "true");
  });

  it("CSS: the shimmer plays once and the reveal is fill-mode forwards (no JS, never stuck); reduced motion shows it at once", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    const redact = css.match(/\.wrapped-entry-redact \{([\s\S]*?)\n\}/)![1];
    expect(redact).not.toContain("infinite");
    expect(redact).toMatch(/wrapped-entry-shine [\d.]+s [^,]* 1 both/);
    expect(redact).toMatch(/wrapped-entry-redactOut [^;]*forwards/);
    expect(css).toMatch(/\.wrapped-entry-num \{ animation: wrapped-entry-numIn [^;]* both/);
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
    for (const cls of ["wrapped-entry-num", "wrapped-entry-hl", "wrapped-entry-label", "wrapped-entry-card", "wrapped-entry-layer"]) {
      expect(reduced).toMatch(new RegExp(`\\.${cls}[^{]*\\{[^}]*animation: none`));
    }
    expect(reduced).toMatch(/\.wrapped-entry-redact[^{]*\{[^}]*display: none/);
  });
});

// ── the loader ───────────────────────────────────────────────────────────────────────────────

/** Evaluate a PostgREST select string (`alias:col->a->b`) against a row, the way the database
 * does — independently of TEASER_PATHS, so it also proves every path exists in the payload. */
function evaluateSelect(select: string, row: Record<string, unknown>): { out: Record<string, unknown>; missing: string[] } {
  const out: Record<string, unknown> = {};
  const missing: string[] = [];
  for (const part of select.split(",").map((s) => s.trim())) {
    const [alias, expr] = part.includes(":") ? part.split(":") : [part, part];
    const [col, ...keys] = expr.split("->");
    let v: unknown = row[col];
    for (const k of keys) {
      if (v && typeof v === "object" && !Array.isArray(v) && k in (v as object)) v = (v as Record<string, unknown>)[k];
      else {
        if (v !== null) missing.push(`${alias}:${expr}`);
        v = null;
        break;
      }
    }
    out[alias] = v ?? null;
  }
  return { out, missing };
}

describe("loadWrappedTeaser — one narrow RLS read of the viewer's row, failing closed", () => {
  function client(result: () => Promise<{ data: unknown; error: unknown }>) {
    const calls: { select?: string; eq: [string, unknown][] } = { eq: [] };
    const chain = {
      select(cols: string) {
        calls.select = cols;
        return chain;
      },
      eq(col: string, value: unknown) {
        calls.eq.push([col, value]);
        return chain;
      },
      maybeSingle: result,
    };
    return { db: { from: (table: string) => (table === "wrapped_snapshots" ? chain : null) }, calls };
  }

  const entryOf = (p: WrappedSnapshotPayload) => {
    const t = entryTeaser(p)!;
    return { cards: t.cards, members: t.members.map((m) => ({ userId: m.userId, name: m.name })) };
  };
  const rowFor = (p: WrappedSnapshotPayload) =>
    evaluateSelect(WRAPPED_TEASER_SELECT, { user_id: p.userId, payload: { ...p, entry: entryOf(p) } });

  it("selects only the entry summary and scalar/small JSON paths — never a large branch", () => {
    expect(WRAPPED_TEASER_SELECT.startsWith("user_id, entry:payload->entry, net:payload->person->headline->netInr")).toBe(true);
    expect(WRAPPED_TEASER_SELECT).not.toMatch(/payload(,|$)|race|monthlyForm|monthlyNet|byMonth|byCompetition|fingerprint|steps|headToHead/);
  });

  it("every selected path exists in the real payload shape, and the loader agrees with entryTeaser for all members", async () => {
    for (const p of PAYLOADS) {
      const { out, missing } = rowFor(p);
      expect(missing).toEqual([]);
      const { db, calls } = client(async () => ({ data: out, error: null }));
      await expect(loadWrappedTeaser(db as never, "league-1", 2026, p.userId)).resolves.toEqual(entryTeaser(p));
      expect(calls.select).toBe(WRAPPED_TEASER_SELECT);
      expect(calls.eq).toEqual([["league_id", "league-1"], ["year", 2026], ["user_id", p.userId]]);
    }
  });

  it("coerces numeric strings and tolerates missing optional fields", async () => {
    const p = PAYLOADS[POSITIVE];
    const { out } = rowFor(p);
    const stringy = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, typeof v === "number" ? String(v) : v]));
    await expect(loadWrappedTeaser(client(async () => ({ data: stringy, error: null })).db as never, "l", 2026, p.userId)).resolves.toEqual(entryTeaser(p));
    const sparse = { user_id: p.userId, entry: out.entry, net: out.net };
    const t = await loadWrappedTeaser(client(async () => ({ data: sparse, error: null })).db as never, "l", 2026, p.userId);
    expect(t?.hero).toEqual({ key: "net", value: { inr: p.person.headline.netInr } });
    expect(t?.highlights).toEqual([]);
  });

  it("returns null on a query error, a thrown error, no row, a malformed entry, a missing net or someone else's row", async () => {
    const good = rowFor(PAYLOADS[0]).out;
    const cases = [
      async () => ({ data: null, error: { message: "boom" } }),
      async () => {
        throw new Error("network");
      },
      async () => ({ data: null, error: null }),
      async () => ({ data: { ...good, entry: null }, error: null }),
      async () => ({ data: { ...good, entry: { cards: 0, members: [] } }, error: null }),
      async () => ({ data: { ...good, entry: { cards: 3, members: [{ userId: 1 }] } }, error: null }),
      async () => ({ data: { ...good, net: null }, error: null }),
      async () => ({ data: { ...good, net: "abc" }, error: null }),
      async () => ({ data: { ...rowFor(PAYLOADS[1]).out }, error: null }),
    ];
    for (const result of cases) {
      await expect(loadWrappedTeaser(client(result).db as never, "league-1", 2026, IDS[0])).resolves.toBeNull();
    }
  });
});
