// Dev preview data for Cashford Wrapped: the synthetic sample year (lib/wrapped-sample.ts) built
// through the real engine, so the story and stats pages can be seen without a database.

import { buildWrapped, snapshotPayload } from "@/lib/wrapped";
import { WRAPPED_INPUT_SAMPLE, blankWrappedPayload } from "@/lib/wrapped-sample";
import type { WrappedSnapshotPayload } from "@/lib/wrapped-view";

export const DEV_GENERATED_AT = "2026-12-20T00:00:00.000Z";

/** A share token of the real length; the image route will not find it, which is fine in dev. */
export const DEV_SHARE_TOKEN = "dev-preview-sample-share-token-00";

export function devWrappedPayloads(thin: boolean): WrappedSnapshotPayload[] {
  const result = buildWrapped(WRAPPED_INPUT_SAMPLE);
  return WRAPPED_INPUT_SAMPLE.members.flatMap((m) => {
    const payload = snapshotPayload(WRAPPED_INPUT_SAMPLE, result, m.userId, DEV_GENERATED_AT);
    if (!payload) return [];
    return [thin ? blankWrappedPayload(payload) : payload];
  });
}

export function devMemberIndex(raw: string | undefined, count: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n < count ? n : 0;
}

export function devQuery(index: number, thin: boolean): string {
  return `?member=${index}${thin ? "&thin=1" : ""}`;
}
