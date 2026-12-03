import { afterEach, describe, expect, it, vi } from "vitest";
import { samplePayloads } from "./share-fixtures";

const { createServiceRoleClient, loadWrappedSnapshotByToken } = vi.hoisted(() => ({
  createServiceRoleClient: vi.fn(() => ({ fake: "service" })),
  loadWrappedSnapshotByToken: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({ createServiceRoleClient }));
vi.mock("@/lib/wrapped-load", () => ({ loadWrappedSnapshotByToken }));

import { GET } from "../../app/api/wrapped/card/[token]/[card]/route";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz012345"; // 32 chars, base64url

function call(token: string, card: string) {
  return GET(new Request(`http://localhost/api/wrapped/card/${token}/${card}`), { params: Promise.resolve({ token, card }) });
}

afterEach(() => vi.clearAllMocks());

describe("GET /api/wrapped/card/[token]/[card]", () => {
  it("404s with an empty body on an unknown card, before any database call", async () => {
    for (const card of ["nope", "OPENER", "", "opener.png", "__proto__"]) {
      const res = await call(TOKEN, card);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("");
    }
    expect(createServiceRoleClient).not.toHaveBeenCalled();
    expect(loadWrappedSnapshotByToken).not.toHaveBeenCalled();
  });

  it("404s on a short or malformed token, before any database call", async () => {
    for (const token of ["short", TOKEN.slice(0, 31), `${TOKEN.slice(0, 31)}!`, `${TOKEN}/..`, "x".repeat(200)]) {
      const res = await call(token, "opener");
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("");
    }
    expect(createServiceRoleClient).not.toHaveBeenCalled();
    expect(loadWrappedSnapshotByToken).not.toHaveBeenCalled();
  });

  it("404s on an unknown token", async () => {
    loadWrappedSnapshotByToken.mockResolvedValue(null);
    const res = await call(TOKEN, "opener");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(loadWrappedSnapshotByToken).toHaveBeenCalledWith({ fake: "service" }, TOKEN);
  });

  it("404s when the card's model is null for this payload", async () => {
    const p = samplePayloads()["user-a"];
    p.person.odds.botTest = null;
    loadWrappedSnapshotByToken.mockResolvedValue(p);
    const res = await call(TOKEN, "bot");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
  });

  it("500s with an empty body when the read throws (no error detail leaks)", async () => {
    loadWrappedSnapshotByToken.mockRejectedValue(new Error("wrapped-snapshot-token: secret detail"));
    const res = await call(TOKEN, "opener");
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("");
  });

  it("200s with a PNG and the cache / robots headers (real ImageResponse render)", async () => {
    loadWrappedSnapshotByToken.mockResolvedValue(samplePayloads()["user-b"]);
    const res = await call(TOKEN, "bottom-line");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    const png = Buffer.from(await res.arrayBuffer());
    expect(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    // 1080×1920: IHDR width/height at bytes 16..24.
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1920);
  }, 30_000);
});
