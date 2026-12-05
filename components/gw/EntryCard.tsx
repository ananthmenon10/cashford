import { C8, C9, GW_UI_COPY, STAR_PICK_COPY } from "@/lib/gw-copy";
import type { GameweekViewDTO } from "@/lib/gw-view";
import { StarIcon } from "./StarIcon";

export function EntryCard({
  fixtures,
  picks,
  starPick = false,
  starFixtureId = null,
}: {
  fixtures: GameweekViewDTO["fixtures"];
  picks: GameweekViewDTO["viewerPicks"];
  /** Star pick gameweek (lib/star-pick.ts). False renders exactly as before the feature. */
  starPick?: boolean;
  /** The viewer's own star — only they see this card, so it is shown before the deadline. */
  starFixtureId?: string | null;
}) {
  const byFixture = new Map(picks.map((pick) => [pick.fixtureId, pick]));
  const starredFixture = starPick && starFixtureId
    ? fixtures.find((fixture) => fixture.fixtureId === starFixtureId) ?? null
    : null;
  return (
    <div className="mt-4 rounded-cs2-md border border-cs2-green-line bg-cs2-green-soft p-4">
      <div className="text-[11px] font-extrabold uppercase tracking-[.1em] text-cs2-green">
        {GW_UI_COPY.picks}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {fixtures
          .filter((fixture) => fixture.state === "active")
          .map((fixture) => {
            const pick = byFixture.get(fixture.fixtureId);
            if (!pick) return null;
            const starred = starredFixture?.fixtureId === fixture.fixtureId;
            return starred ? (
              <span
                key={fixture.fixtureId}
                data-star-pick="true"
                className="inline-flex items-center gap-1.5 rounded-cs2-sm border border-cs2-green bg-cs2-green px-2.5 py-1 font-mono text-[12px] font-bold tabular text-white"
              >
                <StarIcon size={12} />
                {fixture.homeShort} {pick.predHome}–{pick.predAway} {fixture.awayShort}
                <span className="rounded-[4px] border border-white/80 px-1 text-[10px] leading-[14px]">
                  {STAR_PICK_COPY.multiplier}
                </span>
              </span>
            ) : (
              <span
                key={fixture.fixtureId}
                className="rounded-cs2-sm border border-cs2-green-line bg-cs2-paper px-2.5 py-1 font-mono text-[12px] font-bold tabular"
              >
                {fixture.homeShort} {pick.predHome}–{pick.predAway} {fixture.awayShort}
              </span>
            );
          })}
      </div>
      {starPick ? (
        starredFixture ? (
          <p className="mt-3 flex items-start gap-2 text-[12px] text-cs2-ink-2">
            <StarIcon size={13} className={starredFixture.state === "void" ? "mt-0.5 text-cs2-amber" : "mt-0.5 text-cs2-green"} />
            <span>
              {starredFixture.state === "void"
                ? STAR_PICK_COPY.entryCardLost(starredFixture.homeName, starredFixture.awayName)
                : STAR_PICK_COPY.entryCardChosen(starredFixture.homeName, starredFixture.awayName)}
            </span>
          </p>
        ) : (
          <p
            data-star-pick-missing="true"
            className="mt-3 flex items-start gap-2 rounded-cs2-sm border border-cs2-amber-line bg-cs2-amber-soft px-2.5 py-2 text-[12px] font-semibold text-cs2-amber"
          >
            <StarIcon size={13} filled={false} className="mt-0.5" />
            <span>{STAR_PICK_COPY.entryCardMissing}</span>
          </p>
        )
      ) : null}
      <p className="mt-3 text-[12px] text-cs2-ink-2">{C8}</p>
      <p className="mt-1 text-[11px] text-cs2-ink-3">{C9}</p>
    </div>
  );
}
