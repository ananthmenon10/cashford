// Local visual harness for the Wrapped share images — no database. Runs only with
// WRAPPED_SHARE_PREVIEW=1 and writes every card for every sample member (plus a sparse payload)
// to the scratchpad as PNGs for a human/agent design review:
//   WRAPPED_SHARE_PREVIEW=1 npx vitest run tests/wrapped/share-render.test.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WRAPPED_CARD_KEYS } from "@/lib/wrapped-cards";
import { shareCardModel } from "@/lib/wrapped-share";
import { renderShareCard } from "@/lib/wrapped-share-image";
import { samplePayloads, sparsePayload } from "./share-fixtures";

const OUT =
  process.env.WRAPPED_SHARE_OUT ??
  "/tmp/claude-0/-home-user/8df1cdb0-3b51-5bf2-bb2a-84af320d57c9/scratchpad/wrapped-share";

describe.skipIf(process.env.WRAPPED_SHARE_PREVIEW !== "1")("Wrapped share images — preview render", () => {
  it("renders all 12 cards for all 3 sample members and a sparse payload", async () => {
    mkdirSync(OUT, { recursive: true });
    const payloads = { ...samplePayloads(), "sparse-c": sparsePayload("user-c") };
    let written = 0;
    for (const [who, payload] of Object.entries(payloads)) {
      for (const card of WRAPPED_CARD_KEYS) {
        const model = shareCardModel(payload, card);
        if (!model) continue;
        const res = await renderShareCard(model);
        const png = Buffer.from(await res.arrayBuffer());
        expect(png.subarray(1, 4).toString()).toBe("PNG");
        writeFileSync(join(OUT, `${who}-${String(WRAPPED_CARD_KEYS.indexOf(card) + 1).padStart(2, "0")}-${card}.png`), png);
        written++;
      }
    }
    expect(written).toBeGreaterThan(36);
  }, 120_000);
});
