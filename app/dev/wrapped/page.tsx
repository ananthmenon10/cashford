// Dev preview: the Wrapped story rendered from the synthetic sample year. Same gating as the other
// app/dev/* harnesses (signed-in via middleware; no data access of its own). `?member=0|1|2` picks
// the member; `?thin=1` blanks the nullable stats to preview a thin-sample year.

import { slimPayload } from "@/lib/wrapped-cards";
import { WrappedStory } from "@/components/wrapped/WrappedStory";
import { DEV_SHARE_TOKEN, devMemberIndex, devQuery, devWrappedPayloads } from "./sample";

export const dynamic = "force-dynamic";

export default async function DevWrappedStoryPage({ searchParams }: { searchParams: Promise<{ member?: string; thin?: string }> }) {
  const query = await searchParams;
  const thin = query.thin === "1";
  const payloads = devWrappedPayloads(thin);
  const index = devMemberIndex(query.member, payloads.length);
  return (
    <WrappedStory
      payload={slimPayload(payloads[index])}
      shareToken={DEV_SHARE_TOKEN}
      closeHref="/dev/foundations"
      statsHref={`/dev/wrapped/stats${devQuery(index, thin)}`}
    />
  );
}
