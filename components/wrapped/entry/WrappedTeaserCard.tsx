// League-home entry point for Cashford Wrapped: the "redacted teaser" card. An always-dark card
// at the top of the gameweek pane with two shorter cards peeking out behind it like a stack, a
// headline that promises one number and then blacks it out, the members' initials and a Reveal
// pill. The whole card is one link to the viewer's story. The year's net is never passed in, so
// it cannot leak into the DOM or the accessible name. Rendered on the server at its final size;
// the ease-in is opacity/transform only, so nothing below it moves.

import Link from "next/link";
import type { WrappedEntryTeaser } from "@/lib/wrapped-cards";
import { WRAPPED_ENTRY_COPY as E } from "@/lib/wrapped-copy";

// Initials chips on the dark card: other members take the warm accents, the viewer the light one.
const MEMBER_TONES = ["#e8b864", "#f28b82", "#7dd3fc", "#c4b5fd", "#fda4af"];
const VIEWER_TONE = "#e6eaf0";

function initial(name: string): string {
  const letter = name.trim().match(/\p{L}|\p{N}/u)?.[0];
  return (letter ?? "?").toUpperCase();
}

function PlayGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.5 2.6c0-.8.9-1.3 1.6-.9l8.2 5.1c.6.4.6 1.4 0 1.8l-8.2 5.1c-.7.4-1.6-.1-1.6-.9V2.6z" fill="currentColor" />
    </svg>
  );
}

export function WrappedTeaserCard({
  href,
  leagueName,
  year,
  teaser,
}: {
  href: string;
  leagueName: string;
  year: number;
  teaser: WrappedEntryTeaser;
}) {
  // Viewer last, so their chip sits on top of the overlap.
  const members = [...teaser.members.filter((m) => !m.isViewer), ...teaser.members.filter((m) => m.isViewer)].slice(-5);
  let tone = 0;
  return (
    <Link
      href={href}
      aria-label={E.linkLabel(leagueName, year, teaser.cards)}
      data-testid="wrapped-teaser"
      className="wrapped-entry-press relative mt-[22px] block rounded-[20px] outline-none focus-visible:ring-2 focus-visible:ring-[#34d399] focus-visible:ring-offset-2 focus-visible:ring-offset-cs2-canvas"
    >
      <span
        aria-hidden="true"
        className="wrapped-entry-layer absolute inset-x-[18px] -top-[10px] h-10 rounded-[20px] bg-[#2a5d4b]"
        style={{ ["--layer-i" as string]: 1 }}
      />
      <span
        aria-hidden="true"
        className="wrapped-entry-layer absolute inset-x-[9px] -top-[5px] h-10 rounded-[20px] bg-[#1d3a31]"
        style={{ ["--layer-i" as string]: 0 }}
      />
      <span className="wrapped-entry-card relative block overflow-hidden rounded-[20px] bg-[#0b0f14] px-[18px] pb-4 pt-[18px] text-[#e6eaf0] shadow-[0_14px_32px_-18px_rgba(11,15,20,.7)] dark:shadow-[inset_0_0_0_1px_#232b36]">
        <span
          aria-hidden="true"
          className="wrapped-entry-ring pointer-events-none absolute -right-[1.9rem] -top-[1.9rem] h-[9.4rem] w-[9.4rem] rounded-full border-[22px] border-[rgba(52,211,153,.12)]"
        />
        <span className="relative flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-[12px] font-extrabold text-[#34d399]">{E.kicker(leagueName, year)}</span>
          <span className="shrink-0 font-mono text-[11px] font-medium text-[#8b98a9] tabular">{E.cards(teaser.cards)}</span>
        </span>
        <span className="relative mt-3 block text-[25px] font-extrabold leading-[1.12] tracking-[-.02em]">{E.headlines[0]}</span>
        <span aria-hidden="true" className="relative mt-2 flex items-center gap-2">
          <span className="font-mono text-[30px] font-bold leading-none text-[#34d399]">₹</span>
          <span className="wrapped-entry-redact block h-[30px] w-[9.4rem] rounded-[6px]" />
        </span>
        <span className="relative mt-2.5 block text-[13.5px] leading-[1.4] text-[#cbd5e1]">{E.subs[0]}</span>
        <span className="relative mt-4 flex items-center justify-between gap-3">
          <span aria-hidden="true" className="flex min-w-0">
            {members.map((m, i) => (
              <span
                key={m.userId}
                className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-2 border-[#0b0f14] text-[11px] font-extrabold text-[#0b0f14] ${i ? "-ml-2" : ""}`}
                style={{ background: m.isViewer ? VIEWER_TONE : MEMBER_TONES[tone++ % MEMBER_TONES.length] }}
              >
                {initial(m.name)}
              </span>
            ))}
          </span>
          <span className="wrapped-entry-cta flex h-10 shrink-0 items-center gap-2 rounded-full bg-[#34d399] pl-4 pr-3.5 text-[14px] font-extrabold text-[#0b0f14]">
            <span>{E.cta}</span>
            <PlayGlyph />
          </span>
        </span>
      </span>
    </Link>
  );
}
