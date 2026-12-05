// Dev preview: the league-home Wrapped teaser card in the real league page chrome — the real
// LeagueShell (competition sheet off, so no database) around the card and a mocked open gameweek
// (real GameweekStrip + StateHeader). Same gating as the other app/dev/* harnesses (signed-in via
// middleware; no data access of its own). `?member=0|1|2` picks the viewer; `?thin=1` blanks the
// nullable stats to preview a thin-sample year.

import { entryTeaser, WRAPPED_STORY_YEAR } from "@/lib/wrapped-cards";
import { WRAPPED_ENTRY_COPY } from "@/lib/wrapped-copy";
import type { GameweekViewDTO, LeagueIdentity } from "@/lib/gw-view";
import { LeagueShell } from "@/components/gw/LeagueShell";
import { GameweekStrip } from "@/components/gw/GameweekStrip";
import { StateHeader } from "@/components/gw/StateHeader";
import { WrappedTeaserCard } from "@/components/wrapped/entry/WrappedTeaserCard";
import { devMemberIndex, devQuery, devWrappedPayloads } from "../sample";

export const dynamic = "force-dynamic";

const GW = 14;
const DEADLINE = "2026-12-05T11:00:00.000Z";

export default async function DevWrappedEntryPage({ searchParams }: { searchParams: Promise<{ member?: string; thin?: string }> }) {
  const query = await searchParams;
  const thin = query.thin === "1";
  const payloads = devWrappedPayloads(thin);
  const index = devMemberIndex(query.member, payloads.length);
  const payload = payloads[index];
  const teaser = entryTeaser(payload);

  const league = { id: "dev-league", name: payload.leagueName, slug: payload.leagueSlug, createdBy: payload.userId, status: "active" };
  const identity: LeagueIdentity = {
    league,
    participation: { status: "active", format: "gameweek", competitionName: WRAPPED_ENTRY_COPY.devCompetition },
  };
  const gwRef = { id: "dev-gw", number: GW, label: String(GW), lifecycle: "CL1" as const };
  // A minimal open-gameweek view: only the fields the strip and the state header read.
  const view = {
    league,
    gameweek: { id: "dev-gw", number: GW, name: String(GW), status: "open", deadlineAt: DEADLINE },
    gameweekAccess: { now: gwRef, last: { ...gwRef, id: "dev-gw-prev", number: GW - 1, label: String(GW - 1), lifecycle: "CL5" as const } },
    adjacentGameweeks: [],
    contest: { id: "dev-contest", status: "open", stakeInr: 100, deadlineAt: DEADLINE, inputVersion: 1 },
    lifecycle: "CL1",
    viewerParticipation: "VP1",
    fixtures: Array.from({ length: 10 }, (_, i) => ({ state: "active", status: "scheduled", id: `f${i}` })),
    standings: [],
    result: null,
    nudge: null,
  } as unknown as GameweekViewDTO;

  return (
    <LeagueShell identity={identity} active="gameweek" viewerName={payload.person.name} showCompetitionSheet={false} selectedGameweek={GW}>
      {teaser ? (
        <WrappedTeaserCard
          href={`/dev/wrapped${devQuery(index, thin)}`}
          leagueName={payload.leagueName}
          year={WRAPPED_STORY_YEAR}
          teaser={teaser}
        />
      ) : null}
      <GameweekStrip slug={league.slug} gameweek={view.gameweek} adjacent={view.adjacentGameweeks} gameweekAccess={view.gameweekAccess} />
      <StateHeader view={view} />
    </LeagueShell>
  );
}
