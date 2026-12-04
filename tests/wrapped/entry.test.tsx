// Cashford Wrapped — the league-home teaser card (jsdom) and its pure model, `entryTeaser`. The
// card is one link to the viewer's story, shows the real visible-card count and the members, and
// must never carry the year's net (it redacts it), in text, aria or markup.
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { WrappedTeaserCard } from "../../components/wrapped/entry/WrappedTeaserCard";
import { buildWrapped, snapshotPayload } from "../../lib/wrapped";
import { WRAPPED_INPUT_SAMPLE, blankWrappedPayload } from "../fixtures/wrapped-input";
import { entryTeaser, visibleCards } from "../../lib/wrapped-cards";
import { WRAPPED_ENTRY_COPY } from "../../lib/wrapped-copy";
import { inr } from "../../components/ui";
import { loadWrappedTeaser } from "../../lib/wrapped-load";
import type { WrappedSnapshotPayload } from "../../lib/wrapped-view";

const RESULT = buildWrapped(WRAPPED_INPUT_SAMPLE);
const IDS = WRAPPED_INPUT_SAMPLE.members.map((m) => m.userId);
const PAYLOADS = IDS.map((id) => snapshotPayload(WRAPPED_INPUT_SAMPLE, RESULT, id, "2026-12-20T00:00:00.000Z")!);
const HREF = "/leagues/sample-league/wrapped";

function renderCard(p: WrappedSnapshotPayload) {
  const teaser = entryTeaser(p)!;
  return render(<WrappedTeaserCard href={HREF} leagueName={p.leagueName} year={2026} teaser={teaser} />);
}

afterEach(() => cleanup());

describe("entryTeaser", () => {
  it("carries the viewer's visible-card count and every member, flagging the viewer", () => {
    for (const p of PAYLOADS) {
      const t = entryTeaser(p)!;
      expect(t.cards).toBe(visibleCards(p).length);
      expect(t.members.map((m) => m.userId)).toEqual(p.room.members.map((m) => m.userId));
      expect(t.members.filter((m) => m.isViewer).map((m) => m.userId)).toEqual([p.userId]);
    }
  });

  it("carries no money and no year numbers beyond the card count", () => {
    const t = entryTeaser(PAYLOADS[0])!;
    expect(Object.keys(t).sort()).toEqual(["cards", "members"]);
    expect(Object.keys(t.members[0]).sort()).toEqual(["isViewer", "name", "userId"]);
  });

  it("thin year: counts the fewer cards that survive", () => {
    const thin = blankWrappedPayload(PAYLOADS[0]);
    const t = entryTeaser(thin)!;
    expect(t.cards).toBe(visibleCards(thin).length);
    expect(t.cards).toBeGreaterThan(0);
    expect(t.cards).toBeLessThanOrEqual(visibleCards(PAYLOADS[0]).length);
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

describe("WrappedTeaserCard", () => {
  it("is one link to the viewer's story, named with the league, year and card count", () => {
    renderCard(PAYLOADS[0]);
    const cards = visibleCards(PAYLOADS[0]).length;
    const link = screen.getByRole("link", { name: WRAPPED_ENTRY_COPY.linkLabel("Sample League", 2026, cards) });
    expect(link).toHaveAttribute("href", HREF);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("shows the kicker, the card count, the first headline and sub line, and the Reveal pill", () => {
    renderCard(PAYLOADS[0]);
    const card = screen.getByTestId("wrapped-teaser");
    expect(card).toHaveTextContent(WRAPPED_ENTRY_COPY.kicker("Sample League", 2026));
    expect(card).toHaveTextContent(WRAPPED_ENTRY_COPY.cards(visibleCards(PAYLOADS[0]).length));
    expect(card).toHaveTextContent(WRAPPED_ENTRY_COPY.headlines[0]);
    expect(card).toHaveTextContent(WRAPPED_ENTRY_COPY.subs[0]);
    expect(card).toHaveTextContent(WRAPPED_ENTRY_COPY.cta);
    expect(card.querySelector("svg")).not.toBeNull(); // the play glyph is an inline SVG
  });

  it("shows one initial per member, the viewer's last (on top of the overlap)", () => {
    renderCard(PAYLOADS[1]);
    const chips = [...screen.getByTestId("wrapped-teaser").querySelectorAll("span.rounded-full.border-2")].map((el) => el.textContent);
    const viewer = PAYLOADS[1].person.name[0].toUpperCase();
    expect(chips).toHaveLength(PAYLOADS[1].room.members.length);
    expect(chips[chips.length - 1]).toBe(viewer);
  });

  it("never contains any member's net, in text, aria or markup", () => {
    for (const p of PAYLOADS) {
      const { container } = renderCard(p);
      const net = p.person.totals.year.netInr;
      const digits = String(Math.abs(Math.round(net)));
      const html = container.innerHTML;
      const text = `${container.textContent} ${screen.getByRole("link").getAttribute("aria-label")}`;
      expect(html).not.toContain(inr(Math.round(net)));
      expect(html).not.toContain(Math.abs(Math.round(net)).toLocaleString("en-IN"));
      expect(text).not.toContain(digits);
      expect(text.replace(/\D+/g, " ").trim().split(" ")).not.toContain(digits);
      cleanup();
    }
  });

  it("thin year still renders, with the thinner card count", () => {
    const thin = blankWrappedPayload(PAYLOADS[2]);
    renderCard(thin);
    expect(screen.getByTestId("wrapped-teaser")).toHaveTextContent(WRAPPED_ENTRY_COPY.cards(visibleCards(thin).length));
  });

  it("the redacted bar and the decoration are hidden from assistive tech", () => {
    renderCard(PAYLOADS[0]);
    const redact = screen.getByTestId("wrapped-teaser").querySelector(".wrapped-entry-redact")!;
    expect(redact.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("the shimmer and ease-ins are switched off under prefers-reduced-motion", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
    for (const cls of ["wrapped-entry-redact", "wrapped-entry-card", "wrapped-entry-layer"]) {
      expect(reduced).toMatch(new RegExp(`\\.${cls}[^{]*\\{[^}]*animation: none`));
    }
  });
});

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

  const entryOf = (i: number) => {
    const t = entryTeaser(PAYLOADS[i])!;
    return { cards: t.cards, members: t.members.map((m) => ({ userId: m.userId, name: m.name })) };
  };

  it("reads only the small entry summary for the viewer's own row and returns the teaser", async () => {
    const { db, calls } = client(async () => ({ data: { user_id: IDS[0], entry: entryOf(0) }, error: null }));
    await expect(loadWrappedTeaser(db as never, "league-1", 2026, IDS[0])).resolves.toEqual(entryTeaser(PAYLOADS[0]));
    expect(calls.select).toBe("user_id, entry:payload->entry");
    expect(calls.eq).toEqual([["league_id", "league-1"], ["year", 2026], ["user_id", IDS[0]]]);
  });

  it("returns null on a query error, a thrown error, no row, a malformed payload or someone else's payload", async () => {
    const cases = [
      async () => ({ data: null, error: { message: "boom" } }),
      async () => {
        throw new Error("network");
      },
      async () => ({ data: null, error: null }),
      async () => ({ data: { user_id: IDS[0], entry: null }, error: null }),
      async () => ({ data: { user_id: IDS[0], entry: { cards: 0, members: [] } }, error: null }),
      async () => ({ data: { user_id: IDS[0], entry: { cards: 3, members: [{ userId: 1 }] } }, error: null }),
      async () => ({ data: { user_id: IDS[1], entry: entryOf(1) }, error: null }),
    ];
    for (const result of cases) {
      await expect(loadWrappedTeaser(client(result).db as never, "league-1", 2026, IDS[0])).resolves.toBeNull();
    }
  });
});
