import Link from "next/link";
import { WRAPPED_ENTRY_COPY } from "@/lib/wrapped-copy";

// Slim league-home entry point for Wrapped; rendered only when the viewer has a snapshot.
export function WrappedBanner({ slug, year }: { slug: string; year: number }) {
  return (
    <Link
      href={`/leagues/${slug}/wrapped`}
      className="cf-press mt-4 flex items-center justify-between gap-3 rounded-cs2-md border border-cs2-green-line bg-cs2-green-soft px-3.5 py-3"
    >
      <span className="min-w-0">
        <span className="block text-[10px] font-extrabold uppercase tracking-[0.1em] text-cs2-green">
          {WRAPPED_ENTRY_COPY.bannerKicker(year)}
        </span>
        <span className="mt-0.5 block truncate text-[13.5px] font-extrabold text-cs2-ink">{WRAPPED_ENTRY_COPY.bannerTitle}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-[12.5px] font-extrabold text-cs2-green">
        <span>{WRAPPED_ENTRY_COPY.bannerCta}</span>
        <span aria-hidden="true" className="font-mono">
          →
        </span>
      </span>
    </Link>
  );
}
