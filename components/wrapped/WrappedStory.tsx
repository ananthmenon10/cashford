"use client";

// Cashford Wrapped — the story: a full-viewport, phone-width column of up to twelve cards.
// Always dark (the dark tokens are scoped to this container via .cf-theme-dark + .dark, so the
// global theme is untouched). Tap the right / left half, swipe, or use the arrow keys to move; the
// position lives in the URL hash so a refresh keeps it. Each card remounts on arrival so its
// count-ups and line draws replay; prefers-reduced-motion collapses all of that to the end state.

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type TouchEvent } from "react";
import type { WrappedSnapshotPayload } from "@/lib/wrapped-view";
import { cardIndexFromHash, cardModels, memberRefs, visibleCards, wrappedShareImagePath, type WrappedCardKey } from "@/lib/wrapped-cards";
import { WRAPPED_COPY } from "@/lib/wrapped-copy";
import { WrappedCardBody, type CardCtx } from "./WrappedCards";

const C = WRAPPED_COPY;

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={dir === "left" ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ShareGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 10V2M4.5 5.2 8 1.8l3.5 3.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M3 8.5V13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

async function shareCard(url: string, title: string, fileName: string): Promise<boolean> {
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (typeof nav.share !== "function") return false;
  try {
    if (typeof nav.canShare === "function" && typeof File !== "undefined") {
      const res = await fetch(url);
      if (res.ok) {
        const blob = await res.blob();
        const file = new File([blob], fileName, { type: blob.type || "image/png" });
        if (nav.canShare({ files: [file] })) {
          await nav.share({ files: [file], title });
          return true;
        }
      }
    }
    await nav.share({ url, title });
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return true;
    return false;
  }
}

export function WrappedStory({
  payload,
  shareToken,
  closeHref,
  statsHref,
  ownerIsViewer = true,
}: {
  payload: WrappedSnapshotPayload;
  shareToken: string | null;
  closeHref: string;
  statsHref: string | null;
  ownerIsViewer?: boolean;
}) {
  const keys = useMemo(() => visibleCards(payload), [payload]);
  const models = useMemo(() => cardModels(payload), [payload]);
  const ctx: CardCtx = useMemo(
    () => ({
      timeZone: payload.room.timeZone,
      members: memberRefs(payload.room, payload.person.userId),
      months: payload.room.months,
      year: payload.year,
    }),
    [payload],
  );
  const [index, setIndex] = useState(0);
  const moved = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const closeRef = useRef<HTMLAnchorElement>(null);
  const total = keys.length;
  const key: WrappedCardKey | undefined = keys[index];

  // Position from the hash on mount, and when the hash is edited by hand.
  useEffect(() => {
    const read = () => setIndex(cardIndexFromHash(window.location.hash, keys));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [keys]);

  const go = useCallback(
    (next: number) => {
      if (next < 0 || next >= total) return;
      moved.current = true;
      setIndex(next);
      try {
        window.history.replaceState(null, "", `#${next + 1}`);
      } catch {
        // a sandboxed preview can refuse history writes; the position still moves
      }
    },
    [total],
  );

  // Move focus to the new card's heading so screen readers announce it.
  useEffect(() => {
    if (!moved.current) return;
    document.getElementById(`wr-h-${index}`)?.focus({ preventScroll: true });
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        go(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(index - 1);
      } else if (e.key === "Escape") {
        closeRef.current?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index]);

  const onTap = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a, button, [data-no-tap]")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width / 2) go(index - 1);
    else go(index + 1);
  };
  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    touch.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touch.current;
    const t = e.changedTouches[0];
    touch.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      e.preventDefault();
      go(dx < 0 ? index + 1 : index - 1);
    }
  };

  const shareHref = key && shareToken ? wrappedShareImagePath(shareToken, key) : null;
  const title = key ? C.titles[key] : "";
  const onShare = async (e: MouseEvent<HTMLAnchorElement>) => {
    if (!shareHref || typeof navigator === "undefined" || typeof navigator.share !== "function") return;
    e.preventDefault();
    const url = new URL(shareHref, window.location.origin).toString();
    const done = await shareCard(url, C.shareTitle(payload.person.name, payload.year), `cashford-wrapped-${key}.png`);
    if (!done) window.open(url, "_blank", "noopener");
  };

  return (
    <div className="dark cf-theme-dark fixed inset-0 z-40 flex items-stretch justify-center bg-[#05080b] text-cs2-ink sm:items-center sm:py-6">
      <div
        role="region"
        aria-roledescription={C.storyRole}
        aria-label={C.storyLabel(payload.person.name, payload.year)}
        className="relative flex h-full w-full max-w-[440px] flex-col bg-cs2-canvas sm:h-[min(100%,900px)] sm:overflow-hidden sm:rounded-[28px] sm:border sm:border-cs2-line"
      >
        <div className="shrink-0 px-4 pt-[max(12px,env(safe-area-inset-top))]">
          <div
            role="progressbar"
            aria-label={C.progressLabel(index + 1, Math.max(1, total))}
            aria-valuemin={1}
            aria-valuemax={Math.max(1, total)}
            aria-valuenow={index + 1}
            className="flex gap-1"
          >
            {keys.map((k, i) => (
              <span key={k} className="h-[3px] flex-1 overflow-hidden rounded-pill bg-cs2-line">
                <span
                  className="block h-full rounded-pill bg-cs2-ink transition-[width] duration-300"
                  style={{ width: i <= index ? "100%" : "0%" }}
                />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-extrabold tracking-[-0.01em] text-cs2-ink">{payload.leagueName}</p>
              <p className="truncate text-[11px] font-semibold text-cs2-ink-3">
                {ownerIsViewer ? C.brand(payload.year) : C.viewingAs(payload.person.name)}
              </p>
            </div>
            <a
              ref={closeRef}
              href={closeHref}
              aria-label={C.close}
              className="cf-press flex h-9 w-9 items-center justify-center rounded-full border border-cs2-line text-cs2-ink-2"
            >
              <CloseGlyph />
            </a>
          </div>
        </div>

        <div
          className="relative min-h-0 flex-1 cursor-pointer select-none overflow-y-auto overscroll-contain px-5 pb-4 pt-5"
          onClick={onTap}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          data-testid="wrapped-card-area"
        >
          {key ? (
            <section
              key={`${key}-${index}`}
              aria-labelledby={`wr-h-${index}`}
              data-card={key}
              className="cf-rv-stagger in-view flex min-h-full flex-col justify-center gap-4 py-1"
            >
              <WrappedCardBody cardKey={key} models={models} ctx={ctx} headingId={`wr-h-${index}`} statsHref={statsHref} />
            </section>
          ) : (
            <p className="pt-10 text-[15px] font-semibold text-cs2-ink-2">{C.empty}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-cs2-line-2 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={index === 0}
            aria-label={C.previous}
            className="cf-press flex h-10 w-10 items-center justify-center rounded-full border border-cs2-line text-cs2-ink-2 disabled:opacity-30"
          >
            <Chevron dir="left" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-[12px] font-semibold tabular text-cs2-ink-3" aria-hidden="true">
            {C.cardCount(index + 1, Math.max(1, total))}
          </span>
          <div className="flex-1" />
          {shareHref ? (
            <a
              href={shareHref}
              target="_blank"
              rel="noopener"
              onClick={onShare}
              aria-label={C.shareLabel(title)}
              data-testid="wrapped-share"
              className="cf-press flex h-10 items-center gap-2 rounded-full bg-cs2-ink px-4 text-[13px] font-extrabold text-cs2-canvas"
            >
              <ShareGlyph />
              <span>{C.share}</span>
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={index >= total - 1}
            aria-label={C.next}
            className="cf-press flex h-10 w-10 items-center justify-center rounded-full border border-cs2-line text-cs2-ink-2 disabled:opacity-30"
          >
            <Chevron dir="right" />
          </button>
        </div>
      </div>
    </div>
  );
}
