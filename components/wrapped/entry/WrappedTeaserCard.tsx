// League-home entry point for Cashford Wrapped: the "reveal" teaser card. An always-dark card at
// the top of the gameweek pane with two shorter cards peeking out behind it like a stack, a
// headline that promises one number, a blacked-out bar that shimmers once and then wipes away to
// the viewer's real year net, up to three of their best stats, the members' initials and a
// Reveal pill. The whole card is one link to the viewer's story; its accessible name carries the
// net. Server-rendered at its final size with the number already in the HTML: the reveal is pure
// CSS (fill-mode both/forwards), so it needs no JS, never sticks as a blank bar, and nothing
// below the card moves. Under prefers-reduced-motion the number is simply there.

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
  let toneIndex = 0;
  // Only happy numbers reach this card (lib/wrapped-cards.ts pickTeaser), so the hero is always
  // in the win colour — from the dark palette, set on .wrapped-entry-card (the card is always dark).
  const hero = teaser.hero ? E.hero(teaser.hero) : null;
  const chips = teaser.highlights.map((h) => E.highlight(h));
  const spoken = [...(teaser.hero ? [E.highlight(teaser.hero)] : []), ...chips];
  return (
    <Link
      href={href}
      aria-label={E.linkLabel(leagueName, year, spoken, teaser.cards)}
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
        {hero ? (
          <span aria-hidden="true" className="relative mt-1.5 block">
            <span className="grid font-mono text-[44px] font-bold leading-[1.15] tracking-[-.03em] tabular">
              <span className="invisible col-start-1 row-start-1 whitespace-nowrap">{E.heroReserve}</span>
              <span className="col-start-1 row-start-1 min-w-0 justify-self-start">
                <span className="relative inline-block max-w-full whitespace-nowrap">
                  <span data-testid="wrapped-teaser-hero" className="wrapped-entry-num inline-block text-win">{hero.figure}</span>
                  <span className="wrapped-entry-redact" />
                </span>
              </span>
            </span>
            <span className="relative block" style={{ ["--hl-i" as string]: -1 }}>
              <span className="wrapped-entry-hlbar absolute left-0 top-1/2 h-[9px] w-[38%] -translate-y-1/2 rounded-full bg-[#1c2530]" />
              <span data-testid="wrapped-teaser-hero-label" className="wrapped-entry-label relative block text-[14px] font-bold leading-[1.3] text-[#cbd5e1]">{hero.label}</span>
            </span>
          </span>
        ) : null}
        {teaser.highlights.length ? (
          <span aria-hidden="true" data-testid="wrapped-teaser-highlights" className="relative mt-3 flex flex-col gap-[7px]">
            {teaser.highlights.map((h, i) => (
              <span key={h.key} className="relative flex h-[21px] items-center" style={{ ["--hl-i" as string]: i }}>
                <span className="wrapped-entry-hlbar absolute left-0 top-1/2 h-[9px] -translate-y-1/2 rounded-full bg-[#1c2530]" style={{ width: `${[62, 50, 56][i] ?? 50}%` }} />
                <span data-key={h.key} className="wrapped-entry-hl flex min-w-0 items-center gap-2 whitespace-nowrap text-[14.5px] font-semibold leading-none text-[#e6eaf0]">
                  <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#34d399]" />
                  <span className="truncate">{chips[i]}</span>
                </span>
              </span>
            ))}
          </span>
        ) : (
          <span className="relative mt-2.5 block text-[13.5px] leading-[1.4] text-[#cbd5e1]">{E.subs[0]}</span>
        )}
        <span className="relative mt-4 flex items-center justify-between gap-3">
          <span aria-hidden="true" className="flex min-w-0">
            {members.map((m, i) => (
              <span
                key={m.userId}
                className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-2 border-[#0b0f14] text-[11px] font-extrabold text-[#0b0f14] ${i ? "-ml-2" : ""}`}
                style={{ background: m.isViewer ? VIEWER_TONE : MEMBER_TONES[toneIndex++ % MEMBER_TONES.length] }}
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
