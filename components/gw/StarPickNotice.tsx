"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { STAR_PICK_COPY } from "@/lib/gw-copy";
import { StarIcon } from "./StarIcon";

// The one-time "New from Gameweek 15" notice (design frame 7a). Dismissal is a per-viewer
// convenience kept in localStorage; if storage is unavailable the notice simply shows. It renders
// nothing until mounted so a viewer who dismissed it never sees it flash.
const KEY = "cf-star-pick-notice-dismissed";

export function StarPickNotice({ gameweekNumber }: { gameweekNumber: number }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(window.localStorage.getItem(KEY) !== "1");
    } catch {
      setShow(true);
    }
  }, []);
  if (!show) return null;
  return (
    <div
      data-testid="star-pick-notice"
      className="mt-3 flex items-center gap-3 rounded-cs2-md border border-cs2-green-line bg-cs2-paper px-4 py-3"
    >
      <StarIcon size={18} className="text-cs2-green" />
      <p className="flex-1 text-[12px] text-cs2-ink-2">
        <span className="font-bold text-cs2-ink">{STAR_PICK_COPY.noticeLead(gameweekNumber)}</span>{" "}
        {STAR_PICK_COPY.noticeBody}
        <Link href="/rules" className="mt-0.5 block font-bold text-cs2-green">
          {STAR_PICK_COPY.noticeLink}
        </Link>
      </p>
      <button
        type="button"
        aria-label={STAR_PICK_COPY.noticeDismiss}
        onClick={() => {
          setShow(false);
          try {
            window.localStorage.setItem(KEY, "1");
          } catch {
            // Storage unavailable: hidden for this visit only.
          }
        }}
        className="flex h-8 w-8 items-center justify-center rounded-full text-cs2-ink-3"
      >
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
