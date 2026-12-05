import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { WrappedInput } from "../../lib/wrapped-input";
import {
  listWrappedMembers,
  loadWrappedSnapshot,
  loadWrappedSnapshotByToken,
  saveWrappedSnapshots,
} from "../../lib/wrapped-load";
import { LEAGUE_ID, fakeDb, type Call, type Row } from "./load-fake-db";

const input = {
  year: 2026,
  leagueId: LEAGUE_ID,
  leagueSlug: "pes-bois",
  leagueName: "PES Bois",
  freezeAt: "2026-12-01T00:00:00.000Z",
  timeZone: "Asia/Kolkata",
  competitions: [],
  members: [
    { userId: "u1", name: "Alice", clubTeamId: null },
    { userId: "u2", name: "Bob", clubTeamId: null },
    { userId: "u3", name: "Carol", clubTeamId: null },
  ],
  fixtures: [],
  picks: [],
  rounds: [],
  transfers: [],
  payments: [],
  brackets: [],
} satisfies WrappedInput;

const result = {
  people: {
    u1: { name: "Alice", headline: "one" },
    u2: { name: "Bob", headline: "two" },
  },
  room: { title: "room" },
  audit: { checks: [] },
} as never;

const KEPT = "k".repeat(43);

function snapshotRow(userId: string, payload: unknown, token: string): Row {
  return { league_id: LEAGUE_ID, year: 2026, user_id: userId, payload, share_token: token, freeze_at: "2026-11-01T00:00:00Z", generated_at: "2026-11-01T00:00:00Z" };
}

describe("saveWrappedSnapshots", () => {
  it("upserts one row per member with a result, keeping an existing token", async () => {
    const tables: Record<string, Row[]> = {
      wrapped_snapshots: [snapshotRow("u1", { version: 1, userId: "u1" }, KEPT)],
    };
    const calls: Call[] = [];
    const saved = await saveWrappedSnapshots(fakeDb(tables, calls) as never, input, result, "2026-12-04T00:00:00.000Z");
    expect(saved).toBe(2);

    const rows = tables.wrapped_snapshots;
    expect(rows).toHaveLength(2);
    const u1 = rows.find((row) => row.user_id === "u1")!;
    const u2 = rows.find((row) => row.user_id === "u2")!;
    expect(u1.share_token).toBe(KEPT);
    expect(u2.share_token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(u1.payload).toEqual({
      version: 1,
      year: 2026,
      leagueSlug: "pes-bois",
      leagueName: "PES Bois",
      freezeAt: "2026-12-01T00:00:00.000Z",
      generatedAt: "2026-12-04T00:00:00.000Z",
      userId: "u1",
      person: { name: "Alice", headline: "one" },
      room: { title: "room" },
    });
    expect(u1.freeze_at).toBe("2026-12-01T00:00:00.000Z");

    const upsert = calls.find((call) => call.method === "upsert")!;
    expect(upsert.args[1]).toEqual({ onConflict: "league_id,year,user_id" });
  });

  it("keeps every token stable across two generations", async () => {
    const tables: Record<string, Row[]> = { wrapped_snapshots: [] };
    const db = fakeDb(tables);
    await saveWrappedSnapshots(db as never, input, result, "2026-12-04T00:00:00.000Z");
    const first = Object.fromEntries(tables.wrapped_snapshots.map((row) => [row.user_id, row.share_token]));
    await saveWrappedSnapshots(db as never, input, result, "2026-12-05T00:00:00.000Z");
    const second = Object.fromEntries(tables.wrapped_snapshots.map((row) => [row.user_id, row.share_token]));
    expect(second).toEqual(first);
    expect(new Set(Object.values(first)).size).toBe(2);
    expect(tables.wrapped_snapshots.every((row) => row.payload.generatedAt === "2026-12-05T00:00:00.000Z")).toBe(true);
  });
});

describe("snapshot reads", () => {
  const tables = () => ({
    wrapped_snapshots: [
      snapshotRow("u1", { version: 1, userId: "u1", person: { name: "Alice" } }, KEPT),
      snapshotRow("u2", { version: 1, userId: "u2", person: { name: "Bob" } }, "b".repeat(32)),
      snapshotRow("u3", { version: 2, userId: "u3", person: { name: "Carol" } }, "c".repeat(32)),
    ],
  });

  it("returns a validated payload or null", async () => {
    const db = fakeDb(tables());
    await expect(loadWrappedSnapshot(db as never, LEAGUE_ID, 2026, "u1")).resolves.toMatchObject({ userId: "u1" });
    await expect(loadWrappedSnapshot(db as never, LEAGUE_ID, 2026, "u3")).resolves.toBeNull();
    await expect(loadWrappedSnapshot(db as never, LEAGUE_ID, 2025, "u1")).resolves.toBeNull();
  });

  it("reads by share token and ignores short tokens", async () => {
    const db = fakeDb(tables());
    await expect(loadWrappedSnapshotByToken(db as never, "b".repeat(32))).resolves.toMatchObject({ userId: "u2" });
    await expect(loadWrappedSnapshotByToken(db as never, "short")).resolves.toBeNull();
    await expect(loadWrappedSnapshotByToken(db as never, "c".repeat(32))).resolves.toBeNull();
  });

  it("lists valid members with names and tokens", async () => {
    await expect(listWrappedMembers(fakeDb(tables()) as never, LEAGUE_ID, 2026)).resolves.toEqual([
      { userId: "u1", name: "Alice", shareToken: KEPT },
      { userId: "u2", name: "Bob", shareToken: "b".repeat(32) },
    ]);
  });
});

describe("lib/wrapped-load.ts egress guard", () => {
  it("never selects * and never calls a bare .select()", () => {
    const source = readFileSync(
      fileURLToPath(new URL("../../lib/wrapped-load.ts", import.meta.url)),
      "utf8",
    );
    expect(source).not.toContain('select("*")');
    expect(source).not.toContain("select('*')");
    expect(source).not.toContain("select(`*`)");
    expect(source).not.toMatch(/\.select\(\s*\)/);
  });
});
