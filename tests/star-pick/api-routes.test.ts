// Star pick — the /api/gw/enter and /api/gw/picks routes forward the star protocol to the
// routines, and refuse a star that is not one of the submitted predictions. The GW15 "star is
// required" and "no star before GW15" rules are enforced by the routine (proved against a real
// Postgres in scripts/disposable-db/star-pick-test.sql); here we prove what the route sends.
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    rpc,
  }),
}));

const { POST: enter } = await import("../../app/api/gw/enter/route");
const { POST: edit } = await import("../../app/api/gw/picks/route");

const L = "11111111-1111-4111-8111-111111111111";
const G = "22222222-2222-4222-8222-222222222222";
const F1 = "33333333-3333-4333-8333-333333333331";
const F2 = "33333333-3333-4333-8333-333333333332";
const F3 = "33333333-3333-4333-8333-333333333333";
const picks = [
  { fixtureId: F1, predHome: 1, predAway: 0 },
  { fixtureId: F2, predHome: 2, predAway: 2 },
];
const req = (body: unknown) =>
  new Request("http://x/api", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({
    data: { entry_id: "e1", status: "entered", picks: 2, created: true, star_fixture_id: F2 },
    error: null,
  });
});

describe.each([
  ["enter", enter, "enter_gameweek"],
  ["edit", edit, "update_gameweek_picks"],
] as const)("/api/gw/%s", (_name, handler, routine) => {
  it("sends is_star on every pick, true only for the starred fixture, and echoes the star", async () => {
    const res = await handler(req({ leagueId: L, gameweekId: G, picks, starFixtureId: F2 }));
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(routine, {
      p_league_id: L,
      p_gameweek_id: G,
      p_picks: [
        { fixture_id: F1, pred_home: 1, pred_away: 0, is_star: false },
        { fixture_id: F2, pred_home: 2, pred_away: 2, is_star: true },
      ],
    });
    expect((await res.json()).starFixtureId).toBe(F2);
  });

  it("without a star still speaks the star protocol (all false), so the routine can require one from GW15", async () => {
    await handler(req({ leagueId: L, gameweekId: G, picks }));
    const sent = rpc.mock.calls[0][1].p_picks;
    expect(sent.every((p: any) => p.is_star === false)).toBe(true);
    await handler(req({ leagueId: L, gameweekId: G, picks, starFixtureId: null }));
    expect(rpc.mock.calls[1][1].p_picks.every((p: any) => p.is_star === false)).toBe(true);
  });

  it("refuses a star that is not one of the predictions without calling the routine", async () => {
    const res = await handler(req({ leagueId: L, gameweekId: G, picks, starFixtureId: F3 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Star pick must be one of your predictions/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes the routine's GW15 refusal through to the player", async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "star one of your picks — a Star pick is part of your entry" },
    });
    const res = await handler(req({ leagueId: L, gameweekId: G, picks }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Star pick is part of your entry/);
  });

  it("rejects a malformed starFixtureId", async () => {
    const res = await handler(req({ leagueId: L, gameweekId: G, picks, starFixtureId: "nope" }));
    expect(res.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});
