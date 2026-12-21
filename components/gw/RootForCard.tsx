import { ROOT_FOR_COPY } from "@/lib/gw-copy";
import type { RootForView, RootForViewRow } from "@/lib/root-for-view";
import { KickoffBox } from "./KickoffBox";
import { StarIcon } from "./StarIcon";
import { TeamBadge } from "./TeamBadge";

type Tone = "pre" | "exact" | "result" | "miss" | "landed";

const rowTone: Record<Tone, string> = {
  pre: "bg-cs2-paper",
  exact: "bg-cs2-green-soft",
  result: "bg-cs2-amber-soft",
  miss: "bg-cs2-red-soft",
  landed: "bg-cs2-green text-cs2-paper",
};

const nowBox: Record<Exclude<Tone, "pre" | "landed">, string> = {
  exact: "bg-cs2-green text-cs2-paper",
  result: "bg-cs2-amber text-cs2-paper",
  miss: "bg-cs2-red text-cs2-paper",
};

function ScoreBox({ label, value, className }: { label: string; value: string; className: string }) {
  return (
    <span className={`flex flex-col items-center justify-center rounded-[8px] py-1 ${className}`}>
      <span className="text-[9px] font-extrabold uppercase tracking-[.06em] opacity-80">{label}</span>
      <span className="font-mono text-[15px] font-extrabold tabular">{value}</span>
    </span>
  );
}

function ScoreBlock({ row, tone }: { row: RootForViewRow; tone: Tone }) {
  const pick = ROOT_FOR_COPY.score(row.pick);
  const f = row.fixture;
  const current = f.homeScore != null && f.awayScore != null ? ROOT_FOR_COPY.score([f.homeScore, f.awayScore]) : null;
  if ((tone === "exact" || tone === "landed") && current === pick) {
    const label = tone === "landed" ? `${ROOT_FOR_COPY.you} · ${ROOT_FOR_COPY.fullTime}` : `${ROOT_FOR_COPY.you} · ${ROOT_FOR_COPY.now}`;
    return (
      <ScoreBox
        label={label}
        value={`${pick} ✓`}
        className={`w-[100px] ${tone === "landed" ? "bg-cs2-ink/20 text-cs2-paper" : "bg-cs2-green text-cs2-paper"}`}
      />
    );
  }
  return (
    <span className="flex gap-1">
      <ScoreBox
        label={ROOT_FOR_COPY.you}
        value={pick}
        className={`w-12 bg-cs2-paper text-cs2-ink ring-1 ring-inset ring-cs2-line ${row.exactGone ? "[&>span:last-child]:line-through" : ""}`}
      />
      {tone === "pre" || current == null ? (
        f.kickoffAt ? <KickoffBox iso={f.kickoffAt} /> : null
      ) : (
        <ScoreBox label={ROOT_FOR_COPY.now} value={current} className={`w-12 ${nowBox[tone as keyof typeof nowBox]}`} />
      )}
    </span>
  );
}

function rowLine(row: RootForViewRow): string {
  const f = row.fixture;
  if (row.state === "landed") return ROOT_FOR_COPY.landedLine;
  if (row.state === "pre" || f.homeScore == null || f.awayScore == null) {
    return ROOT_FOR_COPY.rivals(row.rivals.map((r) => ({ name: r.name, score: r.pick, starred: r.starred === true })));
  }
  if (row.liveVerdict === "exact") return ROOT_FOR_COPY.onScore;
  if (row.exactGone) return row.winIfResult == null ? ROOT_FOR_COPY.resultGone(row.pick) : ROOT_FOR_COPY.exactGone(row.pick);
  return ROOT_FOR_COPY.needs(f.homeName, f.awayName, row.pick[0] - f.homeScore, row.pick[1] - f.awayScore);
}

function Row({ row, viewerWin }: { row: RootForViewRow; viewerWin: number }) {
  const tone: Tone = row.state === "landed" ? "landed" : row.state === "live" && row.liveVerdict ? row.liveVerdict : "pre";
  const f = row.fixture;
  const after = row.exactGone ? row.winIfResult : row.winIfPick;
  const prompt = row.exactGone ? ROOT_FOR_COPY.ifResult(row.pick, f.homeName, f.awayName) : ROOT_FOR_COPY.ifEnds(row.pick);
  const onDark = tone === "landed";
  return (
    <li data-testid="root-for-row" data-state={row.state} className={`flex items-center gap-3 border-t border-cs2-line px-3.5 py-3 ${rowTone[tone]}`}>
      <ScoreBlock row={row} tone={tone} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="flex shrink-0 items-center">
            <TeamBadge name={f.homeName} src={f.homeBadge} />
            <span className="-ml-1"><TeamBadge name={f.awayName} src={f.awayBadge} /></span>
          </span>
          <b className="text-[13px] leading-tight">{ROOT_FOR_COPY.fixture(f.homeName, f.awayName)}</b>
          {row.starred ? <StarIcon size={12} className={onDark ? "text-cs2-paper" : "text-cs2-amber"} /> : null}
        </span>
        <span className={`mt-0.5 block text-[12px] ${onDark ? "text-cs2-paper/85" : "text-cs2-ink-2"}`}>{rowLine(row)}</span>
        {after != null && tone !== "landed" ? (
          <span className="mt-1.5 flex items-center gap-2 rounded-[8px] bg-cs2-green-soft px-2 py-1 text-[12px] font-bold text-cs2-green">
            <span className="min-w-0">{prompt}</span>
            <span className="ml-auto shrink-0 whitespace-nowrap font-mono text-[13px] tabular">
              <span className="font-semibold text-cs2-ink-3">{ROOT_FOR_COPY.pct(viewerWin)}</span>
              {" → "}
              <span className="text-[15px] font-extrabold">{ROOT_FOR_COPY.pct(after)}</span>
            </span>
          </span>
        ) : null}
      </span>
    </li>
  );
}

export function RootForCard({ view }: { view: RootForView }) {
  if (view.viewerWin == null || (view.rows.length === 0 && view.dread.length === 0)) return null;
  const viewerWin = view.viewerWin;
  return (
    <section data-testid="root-for-card" className="mt-5 overflow-hidden rounded-cs2-lg border border-cs2-line bg-cs2-paper">
      <div className="px-3.5 pb-3 pt-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[15px] font-extrabold">{ROOT_FOR_COPY.title}</h2>
          <span className="text-[13px] font-extrabold">
            <span className="mr-1 text-[11px] font-semibold text-cs2-ink-3">{ROOT_FOR_COPY.winProbability}</span>
            <span className="font-mono tabular">{ROOT_FOR_COPY.pct(viewerWin)}</span>
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-cs2-canvas">
          <div className="h-full bg-cs2-ink" style={{ width: `${Math.round(viewerWin * 100)}%` }} />
        </div>
        <p className="mt-2 text-[11px] text-cs2-ink-2">{ROOT_FOR_COPY.explainer}</p>
      </div>
      <ul>
        {view.rows.map((row) => (
          <Row key={row.fixtureId} row={row} viewerWin={viewerWin} />
        ))}
      </ul>
      {view.dread.length ? (
        <p data-testid="root-for-dread" className="border-t border-cs2-line bg-cs2-red-soft px-3.5 py-2.5 text-[12px] font-bold text-cs2-red">
          {ROOT_FOR_COPY.dreadLabel}{" "}
          {view.dread
            .map((d) => ROOT_FOR_COPY.dread(d.fixture.homeName, d.fixture.awayName, d.score, d.names, d.starred === true))
            .join(" · ")}
        </p>
      ) : null}
    </section>
  );
}
