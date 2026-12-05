// Cashford Wrapped — the full stats page. Same access rule as the story: a league member who has a
// snapshot of their own. One RLS query loads all members' snapshots so the member switcher, the
// competition switch and the month filter are instant client state (mirrored into the URL).

import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadLeagueIdentity } from "@/lib/gw-view";
import { loadWrappedLeague } from "@/lib/wrapped-load";
import { WRAPPED_STORY_YEAR, parseStatsFilter, slimRoom } from "@/lib/wrapped-cards";
import { WRAPPED_STATS_COPY } from "@/lib/wrapped-copy";
import { WrappedStats } from "@/components/wrapped/WrappedStats";

export const dynamic = "force-dynamic";

export const metadata = { title: WRAPPED_STATS_COPY.title(WRAPPED_STORY_YEAR) };

export default async function WrappedStatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ as?: string; comp?: string; month?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();
  const identity = await loadLeagueIdentity(supabase, slug);
  if (!identity) notFound();

  const league = await loadWrappedLeague(supabase, identity.league.id, WRAPPED_STORY_YEAR);
  const mine = league.find((row) => row.userId === user.id);
  if (!mine) notFound();

  const room = slimRoom(mine.payload.room);
  const people = Object.fromEntries(league.map((row) => [row.userId, row.payload.person]));
  const storyHrefs = Object.fromEntries(
    league.map((row) => [row.userId, `/leagues/${slug}/wrapped${row.userId === user.id ? "" : `?as=${encodeURIComponent(row.userId)}`}`]),
  );
  const initialMemberId = query.as && people[query.as] ? query.as : user.id;
  return (
    <WrappedStats
      people={people}
      room={room}
      viewerId={user.id}
      initialMemberId={initialMemberId}
      initialFilter={parseStatsFilter(room, query)}
      storyHrefs={storyHrefs}
    />
  );
}
