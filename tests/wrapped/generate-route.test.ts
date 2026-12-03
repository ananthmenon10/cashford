import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FREEZE_AT, fakeDb, seed, type Call, type Row } from "./load-fake-db";

const { createServiceRoleClient, buildWrapped } = vi.hoisted(() => ({
  createServiceRoleClient: vi.fn(),
  buildWrapped: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient }));
vi.mock("@/lib/wrapped", () => ({ buildWrapped }));

import { POST } from "../../app/api/wrapped/generate/route";

const SECRET = "test-cron-secret-value";
let tables: Record<string, Row[]>;
let calls: Call[];

function request(body: unknown, auth: string | null = `Bearer ${SECRET}`) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (auth !== null) headers.authorization = auth;
  return new NextRequest("http://localhost/api/wrapped/generate", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  tables = seed();
  calls = [];
  createServiceRoleClient.mockReturnValue(fakeDb(tables, calls));
  buildWrapped.mockImplementation((input: any) => ({
    people: Object.fromEntries(input.members.map((member: any) => [member.userId, { name: member.name }])),
    room: { members: input.members.length },
    audit: { rounds: input.rounds.length },
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("POST /api/wrapped/generate — auth", () => {
  it("401s without, or with a wrong, bearer and never touches the database", async () => {
    for (const auth of [null, "Bearer nope", SECRET, `bearer ${SECRET}`]) {
      const response = await POST(request({ leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT }, auth));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "unauthorized" });
    }
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it("401s when CRON_SECRET is unset, and ignores ?secret=", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await POST(request({ leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT }))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", SECRET);
    const viaQuery = new NextRequest(`http://localhost/api/wrapped/generate?secret=${SECRET}`, {
      method: "POST",
      body: JSON.stringify({ leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT }),
    });
    expect((await POST(viaQuery)).status).toBe(401);
  });
});

describe("POST /api/wrapped/generate — validation", () => {
  it.each([
    ["not json", "{"],
    ["missing year", { leagueSlug: "pes-bois", freezeAt: FREEZE_AT }],
    ["neither freeze nor gw", { leagueSlug: "pes-bois", year: 2026 }],
    ["both freeze and gw", { leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT, throughGw: 1 }],
    ["bad freezeAt", { leagueSlug: "pes-bois", year: 2026, freezeAt: "yesterday" }],
    ["unknown key", { leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT, extra: 1 }],
    ["non-string club", { leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT, clubs: { alice: 3 } }],
  ])("400s on %s", async (_label, body) => {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toMatch(/^[a-z_]+$/);
    expect(buildWrapped).not.toHaveBeenCalled();
  });
});

describe("POST /api/wrapped/generate — flow", () => {
  it("dryRun builds and reports without writing", async () => {
    const response = await POST(
      request({ leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT, dryRun: true, clubs: { alice: "Arsenal", ghost: "Chelsea" } }),
    );
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({
      dryRun: true,
      freezeAt: FREEZE_AT,
      counts: { members: 3, fixtures: 7, picks: 8, rounds: 6, transfers: 3, payments: 1 },
      unresolvedClubs: [{ key: "ghost", club: "Chelsea", reason: "unknown_member" }],
      audit: { rounds: 6 },
    });
    expect(calls.some((call) => call.method === "upsert")).toBe(false);
    expect(tables.wrapped_snapshots).toEqual([]);
    expect(buildWrapped.mock.calls[0][0].members.find((m: any) => m.userId === "u1").clubTeamId).toBe("t-ars");
  });

  it("saves snapshots and returns counts but never tokens or payloads", async () => {
    const response = await POST(request({ leagueSlug: "pes-bois", year: 2026, freezeAt: FREEZE_AT }));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.saved).toBe(3);
    expect(json.dryRun).toBe(false);
    expect(tables.wrapped_snapshots).toHaveLength(3);
    const text = JSON.stringify(json);
    for (const row of tables.wrapped_snapshots) expect(text).not.toContain(row.share_token);
    expect(text).not.toContain("payload");
  });

  it("resolves freezeAt from throughGw", async () => {
    const response = await POST(request({ leagueSlug: "pes-bois", year: 2026, throughGw: 1, dryRun: true }));
    expect(response.status).toBe(200);
    expect((await response.json()).freezeAt).toBe("2026-08-20T00:00:00.000Z");
  });

  it("409s when the gameweek is not settled or is recalculating", async () => {
    const unsettled = await POST(request({ leagueSlug: "pes-bois", year: 2026, throughGw: 3 }));
    expect(unsettled.status).toBe(409);
    expect(await unsettled.json()).toEqual({ error: "not_settled" });
    const dirty = await POST(request({ leagueSlug: "pes-bois", year: 2026, throughGw: 2 }));
    expect(dirty.status).toBe(409);
    expect(await dirty.json()).toEqual({ error: "recalculating" });
    expect(buildWrapped).not.toHaveBeenCalled();
  });

  it("404s an unknown league with a machine code", async () => {
    const response = await POST(request({ leagueSlug: "nope", year: 2026, freezeAt: FREEZE_AT }));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "unknown_league" });
  });
});
