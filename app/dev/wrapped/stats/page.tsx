// Dev preview: the Wrapped full stats page from the synthetic sample year (see ../page.tsx).
// `?member=0|1|2`, `?thin=1`, plus the page's own `comp` / `month` filters.

import { parseStatsFilter, slimRoom } from "@/lib/wrapped-cards";
import { WrappedStats } from "@/components/wrapped/WrappedStats";
import { devMemberIndex, devQuery, devWrappedPayloads } from "../sample";

export const dynamic = "force-dynamic";

export default async function DevWrappedStatsPage({
  searchParams,
}: {
  searchParams: Promise<{ member?: string; thin?: string; comp?: string; month?: string }>;
}) {
  const query = await searchParams;
  const thin = query.thin === "1";
  const payloads = devWrappedPayloads(thin);
  const index = devMemberIndex(query.member, payloads.length);
  const room = slimRoom(payloads[0].room);
  const people = Object.fromEntries(payloads.map((p) => [p.userId, p.person]));
  const storyHrefs = Object.fromEntries(payloads.map((p, i) => [p.userId, `/dev/wrapped${devQuery(i, thin)}`]));
  return (
    <WrappedStats
      people={people}
      room={room}
      viewerId={payloads[index].userId}
      initialMemberId={payloads[index].userId}
      initialFilter={parseStatsFilter(room, query)}
      storyHrefs={storyHrefs}
    />
  );
}
