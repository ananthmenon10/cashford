// Cashford Wrapped — the story route. Members only (league identity and snapshots are both RLS
// reads), and only once the viewer has a snapshot of their own. `?as=<userId>` shows another
// member's story to a member of the same league.

import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadLeagueIdentity } from "@/lib/gw-view";
import { loadWrappedLeague } from "@/lib/wrapped-load";
import { WRAPPED_STORY_YEAR, slimPayload } from "@/lib/wrapped-cards";
import { WRAPPED_COPY } from "@/lib/wrapped-copy";
import { WrappedStory } from "@/components/wrapped/WrappedStory";

export const dynamic = "force-dynamic";

export const metadata = { title: WRAPPED_COPY.brand(WRAPPED_STORY_YEAR) };

export default async function WrappedStoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ as?: string }>;
}) {
  const { slug } = await params;
  const { as } = await searchParams;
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
  const target = as ? league.find((row) => row.userId === as) : mine;
  if (!target) notFound();

  const own = target.userId === user.id;
  const statsHref = `/leagues/${slug}/wrapped/stats${own ? "" : `?as=${encodeURIComponent(target.userId)}`}`;
  return (
    <WrappedStory
      payload={slimPayload(target.payload)}
      shareToken={target.shareToken}
      closeHref={`/leagues/${slug}`}
      statsHref={statsHref}
      ownerIsViewer={own}
    />
  );
}
