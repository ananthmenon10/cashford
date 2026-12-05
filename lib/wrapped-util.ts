// Cashford Wrapped — small pure helpers shared by the stat families (time-zone bucketing,
// rates, medians, ranking, deterministic tie-breaks, the null log).

import type { NullNote, WrappedNullReason } from "./wrapped-view";

// ── Time zone bucketing ─────────────────────────────────────────────────────────────────────

export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const formatters = new Map<string, Intl.DateTimeFormat>();
const WEEKDAYS: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Calendar parts of an instant in `timeZone`. weekday: 0 = Monday … 6 = Sunday. */
export function zonedParts(iso: string, timeZone: string): ZonedParts {
  const parts = formatter(timeZone).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    weekday: WEEKDAYS[get("weekday")] ?? 0,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM" in `timeZone`. */
export function monthKey(iso: string, timeZone: string): string {
  const p = zonedParts(iso, timeZone);
  return `${p.year}-${pad(p.month)}`;
}

/** "YYYY-MM-DD" in `timeZone`. */
export function dayKey(iso: string, timeZone: string): string {
  const p = zonedParts(iso, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Every "YYYY-MM" from `from` to `to` inclusive. */
export function monthSpan(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${pad(m)}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/** The "YYYY-MM-DD" after `key` (pure calendar arithmetic). */
export function nextDay(key: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// ── Numbers ─────────────────────────────────────────────────────────────────────────────────

/** n / d, or null when d is below `min` (and never on d = 0). */
export function rate(n: number, d: number, min = 1): number | null {
  if (d <= 0 || d < min) return null;
  return n / d;
}

export function mean(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

export const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Competition ranking, descending by value: ties share the rank (1, 1, 3). Ids sorted for stability. */
export function competitionRank(values: Record<string, number>): Record<string, number> {
  const ids = Object.keys(values).sort(cmpStr);
  const out: Record<string, number> = {};
  for (const id of ids) out[id] = 1 + ids.filter((o) => values[o] > values[id]).length;
  return out;
}

/** The single id with the highest value (or lowest with dir = -1); null on a tie at the top or no entries. */
export function uniqueBest(
  values: readonly { id: string; value: number }[],
  dir: 1 | -1 = 1,
): { id: string; value: number; runnerUp: number | null } | null {
  if (!values.length) return null;
  const sorted = [...values].sort((x, y) => dir * (y.value - x.value) || cmpStr(x.id, y.id));
  if (sorted.length > 1 && sorted[1].value === sorted[0].value) return null;
  return { id: sorted[0].id, value: sorted[0].value, runnerUp: sorted.length > 1 ? sorted[1].value : null };
}

/** Longest run of consecutive items satisfying `pred`; earliest run wins a tie. */
export function longestRun<T>(items: readonly T[], pred: (t: T) => boolean): { start: number; end: number; length: number } | null {
  let best: { start: number; end: number; length: number } | null = null;
  let start = -1;
  for (let i = 0; i <= items.length; i++) {
    if (i < items.length && pred(items[i])) {
      if (start < 0) start = i;
      continue;
    }
    if (start >= 0) {
      const length = i - start;
      if (!best || length > best.length) best = { start, end: i - 1, length };
      start = -1;
    }
  }
  return best;
}

// ── Null log ────────────────────────────────────────────────────────────────────────────────

export type NullLog = NullNote[];

/** Build a stat only when its sample clears `min`; otherwise record why it is null. */
export function gate<T>(log: NullLog, scope: string, key: string, sample: number, min: number, build: () => T): T | null {
  if (sample < min || sample <= 0) {
    const reason: WrappedNullReason = sample <= 0 ? "no_data" : "thin_sample";
    log.push({ scope, key, reason, sample, min });
    return null;
  }
  return build();
}

/** Record a null that has no sample size of its own (e.g. a tie for an award). */
export function noteNull(log: NullLog, scope: string, key: string, reason: WrappedNullReason, sample = 0, min = 0): null {
  log.push({ scope, key, reason, sample, min });
  return null;
}
