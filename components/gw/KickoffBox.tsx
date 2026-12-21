"use client";

import { useEffect, useState } from "react";
import { getLocalTimeZone } from "@/lib/datetime";

// Weekday over 24-hour kick-off time, in the browser's timezone (the server cannot know it).
export function KickoffBox({ iso }: { iso: string }) {
  const [parts, setParts] = useState<{ day: string; time: string } | null>(null);
  useEffect(() => {
    const timeZone = getLocalTimeZone();
    const date = new Date(iso);
    setParts({
      day: new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone }).format(date),
      time: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(date),
    });
  }, [iso]);
  return (
    <time
      dateTime={iso}
      suppressHydrationWarning
      className="flex w-12 flex-col items-center justify-center rounded-[8px] bg-cs2-canvas py-1 text-cs2-ink-2"
    >
      <span className="text-[9px] font-extrabold uppercase tracking-[.06em] opacity-80">{parts?.day ?? "…"}</span>
      <span className="font-mono text-[15px] font-extrabold tabular">{parts?.time ?? "…"}</span>
    </time>
  );
}
