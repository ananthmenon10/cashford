"use client";

import { useEffect, useRef, useState } from "react";
import { LocalTime } from "@/components/LocalTime";
import { MATCH_COPY } from "@/lib/match-copy";
import { ROOT_FOR_COPY, STAR_PICK_COPY } from "@/lib/gw-copy";
import { TeamBadge } from "@/components/gw/TeamBadge";
import { StarIcon } from "@/components/gw/StarIcon";
import type { PointGridCell, PointGridView } from "@/lib/point-grid";

const verdictClass: Record<NonNullable<PointGridCell["verdict"]>, string> = {
  exact: "border-cs2-green-line text-cs2-green",
  result: "border-cs2-amber-line text-cs2-amber",
  miss: "border-cs2-red-line text-cs2-red",
  void: "border-cs2-line text-cs2-ink-3",
};

const verdictBackgroundClass: Record<NonNullable<PointGridCell["verdict"]>, string> = {
  exact: "bg-cs2-green-soft",
  result: "bg-cs2-amber-soft",
  miss: "bg-cs2-red-soft",
  void: "bg-cs2-canvas",
};

const pinnedVerdictBackgroundClass: Record<NonNullable<PointGridCell["verdict"]>, string> = {
  exact: "before:bg-cs2-green-soft",
  result: "before:bg-cs2-amber-soft",
  miss: "before:bg-cs2-red-soft",
  void: "before:bg-cs2-canvas",
};

function fixtureTime({
  kickoffAt,
  status,
  minute,
}: PointGridView["rows"][number]["fixture"]) {
  if (status === "live") return MATCH_COPY.liveMinute(minute);
  if (kickoffAt) {
    return <LocalTime iso={kickoffAt} variant="time" relative={false} />;
  }
  return null;
}

export type PointGridRootFor = {
  winChance: Record<string, number>;
  bigSwingFixtureIds: string[];
  levelFixtureIds: string[];
};

export function PointGrid({ grid, rootFor }: { grid: PointGridView; rootFor?: PointGridRootFor }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [expandedEntrant, setExpandedEntrant] = useState<string | null>(null);
  const scrollable = grid.entrants.length >= 5;
  const [showEdgeCue, setShowEdgeCue] = useState(scrollable);
  const viewerIndex = grid.entrants.findIndex((entrant) => entrant.isViewer);
  const columns = scrollable
    // Keep the 4.75rem entrant tracks in sync with the cue's right-[4.75rem] offset below.
    ? `minmax(9.5rem, 1.5fr) repeat(${grid.entrants.length}, 4.75rem)`
    : `minmax(9.5rem, 1.5fr) repeat(${grid.entrants.length}, minmax(0, 1fr))`;

  const updateEdgeCue = () => {
    const scroll = scrollRef.current;
    if (!scroll || !scrollable) {
      setShowEdgeCue(false);
      return;
    }
    if (scroll.clientWidth === 0 || scroll.scrollWidth === 0) return;
    if (scroll.scrollWidth <= scroll.clientWidth) {
      setShowEdgeCue(false);
      return;
    }
    setShowEdgeCue(scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 1);
  };

  useEffect(() => {
    setShowEdgeCue(scrollable);
    updateEdgeCue();
  }, [scrollable]);

  if (grid.entrants.length === 0) {
    return (
      <section data-testid="point-grid" className="rounded-cs2-lg border border-dashed border-cs2-line p-5 text-center text-[12px] font-semibold text-cs2-ink-3">
        {MATCH_COPY.pointGridNoEntrants}
      </section>
    );
  }

  return (
    <section data-testid="point-grid" aria-label={MATCH_COPY.pointGridLabel} className="relative overflow-clip rounded-cs2-lg border border-cs2-line bg-cs2-paper">
      <div
        ref={scrollRef}
        data-testid="point-grid-scroll"
        data-scrollable={scrollable ? "true" : "false"}
        onScroll={updateEdgeCue}
        className={scrollable ? "overflow-x-auto" : "overflow-x-clip"}
      >
        <div
          className={`grid ${scrollable ? "min-w-[34rem]" : "w-full"}`}
          style={{ gridTemplateColumns: columns }}
        >
          <div
            data-testid="point-grid-fixture-header"
            className="sticky left-0 top-0 z-30 flex flex-col justify-between gap-1 border-b border-cs2-line bg-cs2-paper px-3 py-3 text-[10px] font-extrabold uppercase tracking-[.08em] text-cs2-ink-3"
          >
            <span>{MATCH_COPY.pointGridLabel}</span>
            {rootFor ? (
              <span className="text-[10px] font-semibold normal-case tracking-normal text-cs2-ink-3">{ROOT_FOR_COPY.gridHeader}</span>
            ) : null}
          </div>
          {grid.entrants.map((entrant, index) => {
            const expanded = expandedEntrant === entrant.entryId;
            const isViewer = index === viewerIndex && scrollable;
            const win = rootFor?.winChance[entrant.userId];
            const tinted = rootFor != null && entrant.isViewer;
            return (
              <button
                key={entrant.entryId}
                type="button"
                data-testid={isViewer ? "point-grid-viewer-header" : undefined}
                aria-label={expanded ? MATCH_COPY.pointGridHideName(entrant.name) : MATCH_COPY.pointGridShowName(entrant.name)}
                onClick={() => setExpandedEntrant(expanded ? null : entrant.entryId)}
                className={`sticky top-0 min-w-0 border-b border-l border-cs2-line px-2 py-2 text-center ${tinted ? "bg-cs2-green-soft" : "bg-cs2-paper"} ${isViewer ? "right-0 z-30" : "z-20"}`}
              >
                <span className={expanded
                  ? "block whitespace-normal break-words font-sans text-[10px] font-extrabold leading-tight text-cs2-ink"
                  : "block truncate font-sans text-[11px] font-extrabold text-cs2-ink"}
                >
                  {expanded ? entrant.name : entrant.initials}
                </span>
                <span className={rootFor
                  ? "mt-0.5 block font-mono text-[13px] font-extrabold tabular text-cs2-ink"
                  : "mt-0.5 block font-mono text-[10px] font-bold tabular text-cs2-ink-3"}
                >
                  {entrant.totalPoints == null
                    ? rootFor ? MATCH_COPY.pointGridPoints(0) : "—"
                    : MATCH_COPY.pointGridPoints(entrant.totalPoints)}
                </span>
                {win != null ? (
                  <span
                    data-testid="point-grid-win"
                    aria-label={ROOT_FOR_COPY.winBarAria(entrant.name, ROOT_FOR_COPY.pct(win))}
                    className="block"
                  >
                    <span className={`block whitespace-nowrap font-mono text-[10px] font-extrabold tabular ${tinted ? "text-cs2-green" : "text-cs2-ink-2"}`}>
                      {ROOT_FOR_COPY.winShort(ROOT_FOR_COPY.pct(win))}
                    </span>
                    <span className="mx-1.5 mt-1 block h-1 overflow-hidden rounded-full bg-cs2-line">
                      <span className={`block h-full ${tinted ? "bg-cs2-green" : "bg-cs2-ink-3"}`} style={{ width: `${Math.round(win * 100)}%` }} />
                    </span>
                  </span>
                ) : null}
              </button>
            );
          })}
          {grid.rows.map((row) => (
            <GridRow
              key={row.fixture.fixtureId}
              row={row}
              viewerIndex={viewerIndex}
              scrollable={scrollable}
              bigSwing={rootFor?.bigSwingFixtureIds.includes(row.fixture.fixtureId) ?? false}
              level={!scrollable && (rootFor?.levelFixtureIds.includes(row.fixture.fixtureId) ?? false)}
            />
          ))}
        </div>
      </div>
      {showEdgeCue ? (
        <div data-testid="point-grid-edge-cue" aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-[4.75rem] z-30 w-2 border-l border-cs2-green-line bg-cs2-paper" />
      ) : null}
      {scrollable ? <p className="border-t border-cs2-line px-3 py-2 text-[10px] font-semibold text-cs2-ink-3">{MATCH_COPY.pointGridScrollMore}</p> : null}
      {rootFor && rootFor.bigSwingFixtureIds.length ? (
        <p className="border-t border-cs2-line px-3 py-2 text-[10px] font-semibold text-cs2-ink-3">{ROOT_FOR_COPY.legendBigSwing}</p>
      ) : null}
      {grid.starPick ? (
        <p data-testid="point-grid-star-key" className="flex items-center gap-1.5 border-t border-cs2-line px-3 py-2 text-[10px] font-semibold text-cs2-ink-3">
          <StarIcon size={11} className="text-cs2-ink-2" />
          {STAR_PICK_COPY.gridKey}
        </p>
      ) : null}
    </section>
  );
}

function GridRow({
  row,
  viewerIndex,
  scrollable,
  bigSwing = false,
  level = false,
}: {
  row: PointGridView["rows"][number];
  viewerIndex: number;
  scrollable: boolean;
  bigSwing?: boolean;
  level?: boolean;
}) {
  const score = (row.fixture.status === "live" || row.fixture.status === "finished") &&
      row.fixture.homeScore != null && row.fixture.awayScore != null
    ? `${row.fixture.homeScore}–${row.fixture.awayScore}`
    : "—";
  return (
    <>
      <div className="sticky left-0 z-10 border-t border-cs2-line bg-cs2-paper px-3 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[12px] font-bold text-cs2-ink">
              {row.fixture.homeBadge ? <TeamBadge name={row.fixture.homeName} src={row.fixture.homeBadge} size={18} /> : null}
              <span className="truncate">{row.fixture.homeName}</span>
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[12px] font-bold text-cs2-ink">
              {row.fixture.awayBadge ? <TeamBadge name={row.fixture.awayName} src={row.fixture.awayBadge} size={18} /> : null}
              <span className="truncate">{row.fixture.awayName}</span>
            </p>
          </div>
          <span className="shrink-0 font-mono text-[13px] font-extrabold tabular text-cs2-ink">{score}</span>
        </div>
        <div className="mt-1 text-[10px] font-semibold text-cs2-ink-3">
          {fixtureTime(row.fixture)}
        </div>
        {bigSwing ? (
          <span data-testid="point-grid-big-swing" className="mt-1.5 inline-block rounded-[6px] bg-cs2-green-soft px-1.5 py-0.5 text-[10px] font-extrabold text-cs2-green">
            {"⚡ "}{ROOT_FOR_COPY.bigSwing}
          </span>
        ) : null}
      </div>
      {level && row.cells[0]?.pick ? (
        <div
          data-testid="point-grid-level"
          className={`flex min-h-[5.25rem] flex-col items-center justify-center border-l border-t border-cs2-line px-2 text-center ${row.cells[0].verdict ? verdictBackgroundClass[row.cells[0].verdict] : "bg-cs2-canvas"} ${row.cells[0].verdict ? verdictClass[row.cells[0].verdict] : "text-cs2-ink-2"}`}
          style={{ gridColumn: `span ${row.cells.length}` }}
        >
          <span className="text-[12px] font-bold">{ROOT_FOR_COPY.levelAll(row.cells[0].pick)}</span>
          <span className="text-[11px] font-semibold">
            {row.cells[0].points ? `+${row.cells[0].points} · ` : ""}{ROOT_FOR_COPY.levelNoGain}
          </span>
        </div>
      ) : null}
      {level && row.cells[0]?.pick ? null : row.cells.map((cell, index) => {
        const isViewer = scrollable && index === viewerIndex;
        const tone = cell.verdict ? verdictClass[cell.verdict] : "border-cs2-line text-cs2-ink-2";
        const background = cell.verdict
          ? isViewer
            ? `before:pointer-events-none before:absolute before:inset-0 before:z-0 ${pinnedVerdictBackgroundClass[cell.verdict]}`
            : verdictBackgroundClass[cell.verdict]
          : "";
        const lost = cell.starred === true && cell.verdict === "void";
        // Star pick cell: a ring in the verdict colour, a corner star and an "x2" tag. Colour is
        // never the only signal — the ring, glyph and tag carry it, and the aria-label names it.
        const swingOutline = bigSwing && index === viewerIndex;
        const starClass = swingOutline
          ? " relative ring-2 ring-inset ring-cs2-green"
          : cell.starred
            ? ` relative ring-[1.5px] ring-inset ${lost ? "ring-cs2-ink-3" : "ring-current"}`
            : "";
        return (
          <div
            key={`${row.fixture.fixtureId}-${index}`}
            data-testid={cell.verdict ? `point-grid-cell-${cell.verdict}` : undefined}
            data-star-pick={cell.starred ? (lost ? "lost" : "true") : undefined}
            aria-label={cell.starred ? (lost ? STAR_PICK_COPY.gridLostAria : STAR_PICK_COPY.gridStarAria) : undefined}
            className={`flex min-h-[5.25rem] flex-col items-center justify-center border-l border-t px-1.5 text-center ${isViewer ? "sticky right-0 z-10 bg-cs2-paper" : ""} ${background} ${tone}${starClass}`}
          >
            {cell.starred ? (
              <span className="absolute right-1.5 top-1.5 z-10">
                <StarIcon size={12} struck={lost} />
              </span>
            ) : null}
            <span
              data-testid={isViewer ? "point-grid-viewer-cell" : undefined}
              className={isViewer ? "relative z-10" : undefined}
            >
              <span className="font-mono text-[14px] font-extrabold tabular">
                {cell.pick ? `${cell.pick[0]}–${cell.pick[1]}` : "—"}
              </span>
              {lost ? (
                <span className="mt-1 inline-block rounded-[4px] border border-dashed border-current px-1 font-mono text-[10px] font-bold">
                  {STAR_PICK_COPY.gridLost}
                </span>
              ) : cell.points != null ? (
                cell.starred ? (
                  <span className="mt-1 flex items-center justify-center gap-1 font-mono text-[10px] font-bold tabular">
                    +{cell.points}
                    <span className="rounded-[4px] border border-current px-1 leading-[13px]">{STAR_PICK_COPY.multiplier}</span>
                  </span>
                ) : (
                  <span className="mt-1 block font-mono text-[10px] font-bold tabular">+{cell.points}</span>
                )
              ) : null}
            </span>
          </div>
        );
      })}
    </>
  );
}
