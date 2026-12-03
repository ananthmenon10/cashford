import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inr } from "@/components/ui";
import { WRAPPED_CARD_KEYS } from "@/lib/wrapped-cards";
import {
  MONO_EM,
  SANS_EM,
  SHARE_CONTENT_WIDTH,
  SHARE_SLOTS,
  estimateWidth,
  fitText,
  formatInr,
  shareCardModel,
  truncate,
  type ShareCardModel,
} from "@/lib/wrapped-share";
import { WRAPPED_SHARE_COPY } from "@/lib/wrapped-share-copy";
import { emptyPayload, samplePayloads, sparsePayload } from "./share-fixtures";

const MEMBERS = ["user-a", "user-b", "user-c"] as const;

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
}

function numbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => numbers(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => numbers(v, out));
  return out;
}

function allModels(): ShareCardModel[] {
  const payloads = [...Object.values(samplePayloads()), sparsePayload("user-c"), sparsePayload("user-a")];
  return payloads.flatMap((p) => WRAPPED_CARD_KEYS.map((c) => shareCardModel(p, c)).filter((m): m is ShareCardModel => m !== null));
}

describe("formatInr — same output as components/ui inr", () => {
  it("matches inr across signs, zero and large values", () => {
    for (const n of [0, 1, -1, 50, -550, 1250, -1400, 100000, -1234567, 98765432]) expect(formatInr(n)).toBe(inr(n));
  });
  it("uses a real minus and en-IN grouping", () => {
    expect(formatInr(-1400)).toBe("−₹1,400");
    expect(formatInr(1234567)).toBe("+₹12,34,567");
    expect(formatInr(0)).toBe("₹0");
  });
});

describe("fitting and truncation", () => {
  it("truncate keeps short text and ellipsises long text to the limit", () => {
    expect(truncate("Arsenal", 14)).toBe("Arsenal");
    const cut = truncate("Wolverhampton Wanderers Football Club", 14);
    expect(Array.from(cut).length).toBe(14);
    expect(cut.endsWith("…")).toBe(true);
  });

  it("a huge rupee value scales down inside the hero slot, deterministically", () => {
    const value = formatInr(-123456789012);
    const a = fitText(value, SHARE_CONTENT_WIDTH, 300, 72, MONO_EM);
    expect(a).toEqual(fitText(value, SHARE_CONTENT_WIDTH, 300, 72, MONO_EM));
    expect(a.size).toBeLessThan(300);
    expect(estimateWidth(a.text, a.size, MONO_EM)).toBeLessThanOrEqual(SHARE_CONTENT_WIDTH);
  });

  it("text that cannot fit even at min size is truncated to fit", () => {
    const long = "A".repeat(200);
    const f = fitText(long, SHARE_SLOTS.teamName, 84, 48, SANS_EM);
    expect(f.size).toBe(48);
    expect(f.text.endsWith("…")).toBe(true);
    expect(estimateWidth(f.text, f.size, SANS_EM)).toBeLessThanOrEqual(SHARE_SLOTS.teamName);
  });

  it("long team names and large money in a payload never overflow their slots", () => {
    const p = samplePayloads()["user-a"];
    p.person.teams.bestRead!.name = "Borussia Mönchengladbach Fußball-Club Extraordinary";
    p.person.headline.netInr = 987654321;
    p.person.odds.bestUpset!.pick.fixture.homeName = "Bosnia and Herzegovina National Football Team";
    const teams = shareCardModel(p, "teams")!;
    if (teams.hero.kind !== "teams") throw new Error("teams hero");
    for (const r of teams.hero.rows) expect(estimateWidth(r.name.text, r.name.size, SANS_EM)).toBeLessThanOrEqual(SHARE_SLOTS.teamName);
    const bottom = shareCardModel(p, "bottom-line")!;
    if (bottom.hero.kind !== "figure") throw new Error("figure hero");
    expect(bottom.hero.value.text).toBe("+₹98,76,54,321");
    expect(estimateWidth(bottom.hero.value.text, bottom.hero.value.size, MONO_EM)).toBeLessThanOrEqual(SHARE_CONTENT_WIDTH);
    const called = shareCardModel(p, "called-it")!;
    if (called.hero.kind !== "fixture") throw new Error("fixture hero");
    expect(Array.from(called.hero.homeName).length).toBeLessThanOrEqual(SHARE_SLOTS.fixtureName);
  });
});

describe("shareCardModel — every card from the sample", () => {
  it("builds all 12 cards for every sample member", () => {
    const payloads = samplePayloads();
    for (const id of MEMBERS) {
      for (const card of WRAPPED_CARD_KEYS) {
        const m = shareCardModel(payloads[id], card);
        expect(m, `${id}/${card}`).not.toBeNull();
        expect(m!.card).toBe(card);
        expect(m!.wordmark).toBe("Cashford Wrapped 2026");
        expect(m!.stats.length).toBeLessThanOrEqual(3);
        expect(m!.lines.length).toBeLessThanOrEqual(3);
        expect(m!.charts.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it("opener: scorelines called, fixtures, rounds, goals predicted", () => {
    const m = shareCardModel(samplePayloads()["user-a"], "opener")!;
    expect(m.hero).toMatchObject({ kind: "figure", value: { text: "244" } });
    expect(m.stats.map((s) => s.value)).toEqual(["244", "117", "552"]);
    expect(m.charts[0].kind).toBe("bars");
  });

  it("bottom-line: signed year net, World Cup / Premier League split, best and worst month, monthly bars", () => {
    const m = shareCardModel(samplePayloads()["user-c"], "bottom-line")!;
    expect(m.hero).toMatchObject({ kind: "figure", tone: "loss", value: { text: "−₹1,400" } });
    expect(m.stats).toEqual([
      { label: "World Cup", value: "−₹1,400", tone: "loss" },
      { label: "Premier League", value: "₹0", tone: "muted" },
    ]);
    expect(m.lines).toEqual(["Best month: September, +₹600.", "Toughest month: July, −₹1,900."]);
    const bars = m.charts[0];
    expect(bars.kind === "bars" && bars.signed && bars.bars.length).toBe(7);
  });

  it("race: days on top, lead changes, three running-net lines with the viewer highlighted", () => {
    const m = shareCardModel(samplePayloads()["user-a"], "race")!;
    expect(m.hero).toMatchObject({ kind: "figure", value: { text: "140" } });
    expect(m.stats[0]).toMatchObject({ value: "5" });
    const chart = m.charts[0];
    if (chart.kind !== "lines") throw new Error("lines");
    expect(chart.series).toHaveLength(3);
    expect(chart.series.filter((s) => s.highlight).map((s) => s.name)).toEqual(["Asha"]);
    expect(chart.series.every((s) => s.values.length <= 120)).toBe(true);
  });

  it("sharp: result rate hero, exact rate, league points-per-pick compare and monthly form", () => {
    const m = shareCardModel(samplePayloads()["user-b"], "sharp")!;
    expect(m.hero).toMatchObject({ value: { text: "57%" } });
    expect(m.stats[0]).toMatchObject({ value: "16%" });
    expect(m.charts.map((c) => c.kind)).toEqual(["compare", "bars"]);
  });

  it("signature: most-called scoreline with hits and draw courage", () => {
    const m = shareCardModel(samplePayloads()["user-b"], "signature")!;
    expect(m.hero).toMatchObject({ kind: "scoreline", home: "1", away: "1" });
    expect(m.stats.map((s) => s.value)).toEqual(["29", "10", "23%"]);
  });

  it("bot: person vs bot points and margin", () => {
    const m = shareCardModel(samplePayloads()["user-a"], "bot")!;
    expect(m.hero).toMatchObject({ kind: "versus", left: { value: "170" }, right: { value: "150" } });
    expect(m.lines[0]).toBe("You beat the bot by 20 points.");
  });

  it("called-it: fixture, real score, pick and pre-match probability", () => {
    const m = shareCardModel(samplePayloads()["user-a"], "called-it")!;
    expect(m.hero).toMatchObject({ kind: "fixture", homeShort: "ITA", awayShort: "ARG", score: "3–2", badge: "10%" });
    expect(m.stats[0]).toMatchObject({ value: "1–0" });
  });

  it("teams: best and worst read, blind faith, club bias", () => {
    const m = shareCardModel(samplePayloads()["user-a"], "teams")!;
    if (m.hero.kind !== "teams") throw new Error("teams");
    expect(m.hero.rows.map((r) => r.name.text)).toEqual(["Uruguay", "Netherlands"]);
    expect(m.stats[0]).toMatchObject({ value: "6 of 9" });
    expect(m.charts[0].kind).toBe("compare");
  });

  it("heartbreak: minute, scorer, fixture and the right-at-half-time count", () => {
    const m = shareCardModel(samplePayloads()["user-a"], "heartbreak")!;
    expect(m.hero).toMatchObject({ kind: "figure", value: { text: "97'" } });
    expect(m.lines).toEqual(["Gordon scored for Brentford.", "Crystal Palace 0–1 Brentford", "Your pick was 0–0."]);
    expect(m.stats[0]).toMatchObject({ value: "8" });
  });

  it("rivals: money triangle from the viewer's side and agreement with each", () => {
    const m = shareCardModel(samplePayloads()["user-c"], "rivals")!;
    if (m.hero.kind !== "rivals") throw new Error("rivals");
    expect(m.hero.rivals).toEqual([
      { name: "Asha", money: "−₹850", tone: "loss" },
      { name: "Bharat", money: "−₹550", tone: "loss" },
    ]);
    expect(m.hero.between).toBe("Asha up ₹400");
    expect(m.stats.map((s) => s.value)).toEqual(["42%", "47%"]);
  });

  it("habits: deadline bucket, median gap, peak hour, attendance (member who skipped rounds)", () => {
    const m = shareCardModel(samplePayloads()["user-c"], "habits")!;
    expect(m.hero).toMatchObject({ value: { text: "Same-day planner" } });
    expect(m.stats.map((s) => s.value)).toEqual(["8h 9m", "6 PM", "88%"]);
    expect(m.lines).toContain("Entered 103 of 117 rounds.");
  });

  it("awards: this member's titles and the final table by money and points", () => {
    const m = shareCardModel(samplePayloads()["user-a"], "awards")!;
    if (m.hero.kind !== "titles") throw new Error("titles");
    expect(m.hero.titles.map((t) => t.name)).toEqual(["The Maverick", "The Banker"]);
    const table = m.charts[0];
    if (table.kind !== "table") throw new Error("table");
    expect(table.rows.map((r) => [r.rank, r.name, r.money, r.points])).toEqual([
      ["1", "Asha", "+₹1,250", "191"],
      ["2", "Bharat", "+₹150", "215"],
      ["3", "Chitra", "−₹1,400", "189"],
    ]);
  });
});

describe("null handling", () => {
  it("a sparse payload still renders the cards whose essentials exist, and drops the rest", () => {
    const p = sparsePayload("user-c");
    expect(shareCardModel(p, "bot")).toBeNull();
    expect(shareCardModel(p, "called-it")).toBeNull();
    const heart = shareCardModel(p, "heartbreak")!;
    expect(heart.hero).toMatchObject({ value: { text: "15" } });
    const awards = shareCardModel(p, "awards")!;
    expect(awards.hero).toMatchObject({ kind: "titles", titles: [] });
    const habits = shareCardModel(p, "habits")!;
    expect(habits.hero).toMatchObject({ value: { text: "6 PM" } });
  });

  it("every card is null when its essential stats are null", () => {
    const p = emptyPayload();
    for (const card of WRAPPED_CARD_KEYS) expect(shareCardModel(p, card), card).toBeNull();
  });
});

describe("copy safety across every model", () => {
  const models = allModels();
  it("covers many models", () => expect(models.length).toBeGreaterThan(40));

  it("no string contains null / NaN / undefined / Infinity / [object", () => {
    for (const m of models) for (const s of strings(m)) expect(s, `${m.card}: ${s}`).not.toMatch(/null|NaN|undefined|Infinity|\[object/);
  });

  it("every number is finite", () => {
    for (const m of models) for (const n of numbers(m)) expect(Number.isFinite(n), m.card).toBe(true);
  });

  it("no banned words and no emoji in models or the copy module", () => {
    const banned = /\b(bet|bets|wager|gamble|gambling|punt)\b/i;
    const emoji = /\p{Extended_Pictographic}/u;
    const copyStrings = [...strings(WRAPPED_SHARE_COPY), readFileSync("lib/wrapped-share-copy.ts", "utf8").replace(/^\s*\/\/.*$/gm, "")];
    for (const s of [...models.flatMap((m) => strings(m)), ...copyStrings]) {
      expect(s).not.toMatch(banned);
      expect(s).not.toMatch(emoji);
    }
  });
});
