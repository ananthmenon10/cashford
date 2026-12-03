"use client";

// Cashford Wrapped — hand-rolled SVG / CSS-grid charts shared by the story cards and the full
// stats page. No chart library: geometry comes from lib/wrapped-charts.ts, colours from the
// semantic tokens (so the story's forced-dark scope and the stats page's light/dark theme both
// work), every series is labelled directly, and numerals are Geist Mono with tabular figures.

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MemberRef, GridCell, MoneyFlow, RaceMarker } from "@/lib/wrapped-cards";
import { linearScale, lastPoint, paddedDomain, segmentPaths, spreadLabels, stepPath } from "@/lib/wrapped-charts";
import { WRAPPED_COPY, wrappedFmt } from "@/lib/wrapped-copy";

/** Renders a chart at its container's real pixel width, so SVG text keeps its size at any width. */
export function Measured({ children, fallback = 340 }: { children: (width: number) => ReactNode; fallback?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="w-full min-w-0">
      {children(width)}
    </div>
  );
}

const SERIES = ["var(--color-cs2-green)", "var(--color-away)", "var(--color-cs2-amber)"];

/** The viewer's own series is always green; the other members take blue then amber. */
export function memberColor(m: MemberRef, all: readonly MemberRef[]): string {
  if (m.isSelf) return SERIES[0];
  const others = all.filter((x) => !x.isSelf);
  const i = others.findIndex((x) => x.userId === m.userId);
  return SERIES[1 + (Math.max(0, i) % 2)];
}

export function memberLabel(m: MemberRef): string {
  return m.isSelf ? WRAPPED_COPY.you : m.name;
}

function compactMoney(n: number): string {
  const a = Math.abs(n);
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  if (a >= 1000) return `${sign}₹${(a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `${sign}₹${a}`;
}

// ── multi-line chart (form by month, race) ──────────────────────────────────────────────────

export type LineSeries = {
  id: string;
  label: string;
  color: string;
  strong: boolean;
  points: { x: number; y: number | null }[];
};

export function LineChart({
  series,
  xDomain,
  yDomain,
  height = 170,
  xTicks = [],
  yTicks = [],
  markers = [],
  zeroLine = false,
  stepped = false,
  ariaLabel,
  animate = true,
  width = 340,
  highlightX = null,
}: {
  series: LineSeries[];
  xDomain: [number, number];
  yDomain: [number, number];
  height?: number;
  xTicks?: { x: number; label: string }[];
  yTicks?: { y: number; label: string }[];
  markers?: { x: number; y: number; color: string }[];
  zeroLine?: boolean;
  stepped?: boolean;
  ariaLabel: string;
  animate?: boolean;
  width?: number;
  highlightX?: number | null;
}) {
  const W = width;
  const L = yTicks.length ? 34 : 6;
  const R = 58;
  const T = 10;
  const B = xTicks.length ? 22 : 8;
  const sx = linearScale(xDomain[0], xDomain[1], L, W - R);
  const sy = linearScale(yDomain[0], yDomain[1], height - B, T);
  // draw the strong (viewer) series last so it sits on top
  const ordered = [...series].sort((a, b) => Number(a.strong) - Number(b.strong));
  const ends = series.map((s) => lastPoint(s.points));
  const labelYs = spreadLabels(
    ends.map((p) => (p ? sy(p.y as number) : height / 2)),
    13,
    T + 4,
    height - B - 2,
  );
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="block h-auto w-full overflow-visible" role="img" aria-label={ariaLabel}>
      {highlightX != null ? (
        <rect x={sx(highlightX) - 14} y={T - 4} width="28" height={height - B - T + 8} rx="6" fill="var(--color-cs2-line-2)" />
      ) : null}
      {yTicks.map((t) => (
        <g key={`y${t.y}`}>
          <line x1={L} x2={W - R} y1={sy(t.y)} y2={sy(t.y)} stroke="var(--color-cs2-line)" strokeDasharray="3 4" />
          <text x={L - 5} y={sy(t.y) + 3.5} textAnchor="end" className="fill-cs2-ink-3 font-mono" fontSize="9.5">
            {t.label}
          </text>
        </g>
      ))}
      {zeroLine ? <line x1={L} x2={W - R} y1={sy(0)} y2={sy(0)} stroke="var(--color-cs2-ink-3)" strokeWidth="1" opacity="0.6" /> : null}
      {xTicks.map((t) => (
        <text key={`x${t.x}`} x={sx(t.x)} y={height - 6} textAnchor="middle" className="fill-cs2-ink-3 font-mono" fontSize="9.5">
          {t.label}
        </text>
      ))}
      {ordered.map((s) => {
        const paths = stepped
          ? [
              stepPath(
                s.points.filter((p): p is { x: number; y: number } => p.y != null),
                sx,
                sy,
              ),
            ]
          : segmentPaths(s.points, sx, sy);
        return (
          <g key={s.id}>
            {paths.map((d, i) => (
              <path
                key={i}
                d={d}
                pathLength={1}
                fill="none"
                stroke={s.color}
                strokeWidth={s.strong ? 2.75 : 1.75}
                strokeOpacity={s.strong ? 1 : 0.85}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={animate ? "cf-wr-draw" : undefined}
              />
            ))}
          </g>
        );
      })}
      {markers.map((m, i) => (
        <circle
          key={`m${i}`}
          cx={sx(m.x)}
          cy={sy(m.y)}
          r="3.6"
          fill={m.color}
          stroke="var(--color-cs2-paper)"
          strokeWidth="1.6"
          className={animate ? "cf-wr-fade" : undefined}
        />
      ))}
      {series.map((s, i) => {
        const p = ends[i];
        if (!p) return null;
        return (
          <g key={`l${s.id}`} className={animate ? "cf-wr-fade" : undefined}>
            <circle cx={sx(p.x)} cy={sy(p.y as number)} r={s.strong ? 3.4 : 2.6} fill={s.color} />
            <text x={W - R + 7} y={labelYs[i] + 3.5} fontSize="11" fontWeight={s.strong ? 800 : 600} fill={s.color}>
              {s.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── monthly form lines (three members) ──────────────────────────────────────────────────────

export function FormLines({
  series,
  months,
  members,
  ariaLabel,
  height = 170,
  animate = true,
  width,
  highlightMonth = null,
}: {
  series: (MemberRef & { points: { month: string; value: number | null }[] })[];
  months: string[];
  members: MemberRef[];
  ariaLabel: string;
  height?: number;
  animate?: boolean;
  width?: number;
  highlightMonth?: string | null;
}) {
  const values = series.flatMap((s) => s.points.map((p) => p.value).filter((v): v is number => v != null));
  const [lo, hi] = paddedDomain(values, undefined, 0.15);
  const yLo = Math.max(0, Math.floor(lo * 2) / 2);
  const yHi = Math.ceil(hi * 2) / 2;
  const ticks: number[] = [];
  for (let v = yLo; v <= yHi + 1e-9; v += yHi - yLo > 1.5 ? 1 : 0.5) ticks.push(Math.round(v * 10) / 10);
  return (
    <LineChart
      series={series.map((s) => ({
        id: s.userId,
        label: memberLabel(s),
        color: memberColor(s, members),
        strong: s.isSelf,
        points: s.points.map((p, i) => ({ x: i, y: p.value })),
      }))}
      xDomain={[0, Math.max(1, months.length - 1)]}
      yDomain={[yLo, yHi]}
      xTicks={months.map((m, i) => ({ x: i, label: wrappedFmt.monthShort(m) }))}
      yTicks={ticks.map((t) => ({ y: t, label: t.toFixed(1) }))}
      ariaLabel={ariaLabel}
      height={height}
      animate={animate}
      width={width}
      highlightX={highlightMonth && months.includes(highlightMonth) ? months.indexOf(highlightMonth) : null}
    />
  );
}

// ── race (running net, lead-change markers) ─────────────────────────────────────────────────

export function RaceLines({
  series,
  markers,
  months,
  ariaLabel,
  height = 190,
  animate = true,
  width,
}: {
  series: (MemberRef & { points: { t: number; net: number }[] })[];
  markers: RaceMarker[];
  months: string[];
  ariaLabel: string;
  height?: number;
  animate?: boolean;
  width?: number;
}) {
  const ts = series.flatMap((s) => s.points.map((p) => p.t));
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const nets = series.flatMap((s) => s.points.map((p) => p.net));
  const [lo, hi] = paddedDomain(nets, 0, 0.1);
  const step = niceStep(hi - lo);
  const yTicks: { y: number; label: string }[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) yTicks.push({ y: v, label: compactMoney(v) });
  const monthTicks = months
    .map((m) => ({ x: Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 15), label: wrappedFmt.monthShort(m) }))
    .filter((m) => m.x >= t0 && m.x <= t1);
  const byId = new Map(series.map((s) => [s.userId, s]));
  return (
    <LineChart
      series={series.map((s) => ({
        id: s.userId,
        label: memberLabel(s),
        color: memberColor(s, series),
        strong: s.isSelf,
        points: s.points.map((p) => ({ x: p.t, y: p.net })),
      }))}
      xDomain={[t0, t1]}
      yDomain={[lo, hi]}
      xTicks={monthTicks}
      yTicks={yTicks}
      markers={markers.map((m) => {
        const s = byId.get(m.leaderId);
        return { x: m.t, y: m.net, color: s ? memberColor(s, series) : "var(--color-cs2-ink)" };
      })}
      zeroLine
      stepped
      ariaLabel={ariaLabel}
      height={height}
      animate={animate}
      width={width}
    />
  );
}

function niceStep(range: number): number {
  const raw = range / 4;
  const pow = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
  const n = raw / pow;
  return (n < 1.5 ? 1 : n < 3.5 ? 2.5 : n < 7.5 ? 5 : 10) * pow;
}

// ── monthly net bars ────────────────────────────────────────────────────────────────────────

export function NetBars({
  months,
  highlight = null,
  ariaLabel,
  height = 120,
  animate = true,
  width = 340,
}: {
  months: { month: string; netInr: number; rounds: number }[];
  highlight?: string | null;
  ariaLabel: string;
  height?: number;
  animate?: boolean;
  width?: number;
}) {
  const W = width;
  const T = 16;
  const B = 18;
  const max = Math.max(1, ...months.map((m) => Math.abs(m.netInr)));
  const anyNeg = months.some((m) => m.netInr < 0);
  const anyPos = months.some((m) => m.netInr > 0);
  const zeroY = anyNeg && anyPos ? T + (height - T - B) / 2 : anyNeg ? T + 2 : height - B;
  const span = anyNeg && anyPos ? (height - T - B) / 2 - 12 : height - T - B - 14;
  const slot = W / Math.max(1, months.length);
  const bw = Math.min(30, slot * 0.56);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="block h-auto w-full" role="img" aria-label={ariaLabel}>
      <line x1="0" x2={W} y1={zeroY} y2={zeroY} stroke="var(--color-cs2-line)" />
      {months.map((m, i) => {
        const cx = slot * i + slot / 2;
        const h = m.netInr === 0 ? 1.5 : Math.max(3, (Math.abs(m.netInr) / max) * span);
        const up = m.netInr >= 0;
        const y = up ? zeroY - h : zeroY;
        const dim = highlight && highlight !== m.month;
        const fill =
          m.rounds === 0
            ? "var(--color-cs2-line)"
            : m.netInr > 0
              ? "var(--color-cs2-green)"
              : m.netInr < 0
                ? "var(--color-cs2-red)"
                : "var(--color-cs2-ink-3)";
        const labelY = up ? y - 4 : y + h + 11;
        return (
          <g key={m.month} opacity={dim ? 0.35 : 1}>
            <rect
              x={cx - bw / 2}
              y={y}
              width={bw}
              height={h}
              rx="3"
              fill={fill}
              className={animate ? `cf-wr-grow ${up ? "cf-bar-up" : "cf-bar-down"}` : undefined}
              style={{ ["--bar-i" as string]: i }}
            />
            {m.rounds > 0 ? (
              <text x={cx} y={labelY} textAnchor="middle" fontSize="9.5" className="fill-cs2-ink-2 font-mono">
                {compactMoney(m.netInr)}
              </text>
            ) : null}
            <text
              x={cx}
              y={height - 4}
              textAnchor="middle"
              fontSize="9.5"
              className="fill-cs2-ink-3 font-mono"
              fontWeight={highlight === m.month ? 800 : 500}
            >
              {wrappedFmt.monthShort(m.month)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── horizontal comparison bars ──────────────────────────────────────────────────────────────

export function CompareBars({
  rows,
  members,
  format,
  thinLabel,
}: {
  rows: (MemberRef & { value: number | null })[];
  members: MemberRef[];
  format: (v: number) => string;
  thinLabel: string;
}) {
  const max = Math.max(0.0001, ...rows.map((r) => r.value ?? 0));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r) => (
        <div key={r.userId} className="grid grid-cols-[64px_1fr_auto] items-center gap-2.5">
          <span className={`truncate text-[12px] ${r.isSelf ? "font-extrabold text-cs2-ink" : "font-semibold text-cs2-ink-2"}`}>
            {memberLabel(r)}
          </span>
          <span className="h-2.5 overflow-hidden rounded-pill bg-cs2-line-2">
            {r.value != null ? (
              <span
                className="block h-full rounded-pill"
                style={{ width: `${Math.max(3, (r.value / max) * 100)}%`, background: memberColor(r, members) }}
              />
            ) : null}
          </span>
          <span className="font-mono text-[12px] font-bold tabular text-cs2-ink">{r.value != null ? format(r.value) : thinLabel}</span>
        </div>
      ))}
    </div>
  );
}

// ── scoreline fingerprint ───────────────────────────────────────────────────────────────────

export function ScorelineGridChart({
  size,
  cells,
  max,
  highlight,
  showCounts = true,
}: {
  size: number;
  cells: GridCell[];
  max: number;
  highlight?: { home: number; away: number } | null;
  showCounts?: boolean;
}) {
  const C = WRAPPED_COPY.signature;
  return (
    <div className="grid w-full gap-1" style={{ gridTemplateColumns: `14px repeat(${size}, minmax(0, 1fr))` }}>
      <span aria-hidden="true" />
      {Array.from({ length: size }, (_, a) => (
        <span key={`a${a}`} aria-hidden="true" className="text-center font-mono text-[10px] text-cs2-ink-3">
          {a}
        </span>
      ))}
      {Array.from({ length: size }, (_, h) => (
        <GridRow key={h} h={h} size={size} cells={cells} max={max} highlight={highlight} showCounts={showCounts} label={C.gridCell} />
      ))}
    </div>
  );
}

function GridRow({
  h,
  size,
  cells,
  max,
  highlight,
  showCounts,
  label,
}: {
  h: number;
  size: number;
  cells: GridCell[];
  max: number;
  highlight?: { home: number; away: number } | null;
  showCounts: boolean;
  label: (score: string, n: number) => string;
}) {
  return (
    <>
      <span aria-hidden="true" className="flex items-center font-mono text-[10px] text-cs2-ink-3">
        {h}
      </span>
      {Array.from({ length: size }, (_, a) => {
        const c = cells[h * size + a];
        const share = max > 0 ? c.called / max : 0;
        const isHi = highlight && highlight.home === h && highlight.away === a;
        const strong = share > 0.55;
        return (
          <span
            key={a}
            role="img"
            aria-label={label(wrappedFmt.score(h, a), c.called)}
            className={`flex aspect-square min-w-0 items-center justify-center rounded-[6px] font-mono text-[11px] font-bold tabular ${
              strong ? "text-cs2-canvas" : "text-cs2-ink-2"
            } ${isHi ? "ring-2 ring-cs2-ink ring-offset-1 ring-offset-cs2-paper" : c.hits > 0 ? "ring-1 ring-inset ring-cs2-green-line" : ""}`}
            style={{
              background: c.called
                ? `color-mix(in srgb, var(--color-cs2-green) ${Math.round(14 + share * 86)}%, transparent)`
                : "var(--color-cs2-line-2)",
            }}
          >
            {showCounts && c.called ? c.called : ""}
          </span>
        );
      })}
    </>
  );
}

// ── body clock (24 hourly bars) ─────────────────────────────────────────────────────────────

export function BodyClock({
  hours,
  peakHour,
  ariaLabel,
  height = 92,
  animate = true,
  width = 340,
}: {
  hours: number[];
  peakHour: number;
  ariaLabel: string;
  height?: number;
  animate?: boolean;
  width?: number;
}) {
  const W = width;
  const B = 16;
  const max = Math.max(1, ...hours);
  const slot = W / 24;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="block h-auto w-full" role="img" aria-label={ariaLabel}>
      <line x1="0" x2={W} y1={height - B} y2={height - B} stroke="var(--color-cs2-line)" />
      {hours.map((n, h) => {
        const bh = n === 0 ? 0 : Math.max(2, (n / max) * (height - B - 6));
        return (
          <rect
            key={h}
            x={h * slot + 1.5}
            y={height - B - bh}
            width={slot - 3}
            height={bh}
            rx="2"
            fill={h === peakHour ? "var(--color-cs2-green)" : "var(--color-cs2-ink-3)"}
            opacity={h === peakHour ? 1 : 0.45}
            className={animate ? "cf-wr-grow cf-bar-up" : undefined}
            style={{ ["--bar-i" as string]: h / 3 }}
          />
        );
      })}
      {[0, 6, 12, 18].map((h) => (
        <text
          key={h}
          x={h === 0 ? 1 : h * slot + slot / 2}
          y={height - 3}
          textAnchor={h === 0 ? "start" : "middle"}
          fontSize="9.5"
          className="fill-cs2-ink-3 font-mono"
        >
          {wrappedFmt.hour(h)}
        </text>
      ))}
    </svg>
  );
}

// ── money triangle ──────────────────────────────────────────────────────────────────────────

export function MoneyTriangle({
  members,
  flows,
  ariaLabel,
  animate = true,
}: {
  members: MemberRef[];
  flows: MoneyFlow[];
  ariaLabel: string;
  animate?: boolean;
}) {
  const W = 340;
  const H = 214;
  const ordered = [...members.filter((m) => m.isSelf), ...members.filter((m) => !m.isSelf)].slice(0, 3);
  const pos: Record<string, { x: number; y: number }> = {};
  const spots = [
    { x: W / 2, y: 30 },
    { x: 58, y: H - 34 },
    { x: W - 58, y: H - 34 },
  ];
  ordered.forEach((m, i) => (pos[m.userId] = spots[i]));
  const R = 24;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={ariaLabel}>
      <defs>
        <marker id="cf-wr-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--color-cs2-ink-2)" />
        </marker>
      </defs>
      {flows.map((f, i) => {
        const a = pos[f.from.userId];
        const b = pos[f.to.userId];
        if (!a || !b) return null;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const x1 = a.x + ux * (R + 4);
        const y1 = a.y + uy * (R + 4);
        const x2 = b.x - ux * (R + 6);
        const y2 = b.y - uy * (R + 6);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        // label sits off the edge, on the outside of the triangle
        const nx = -uy;
        const ny = ux;
        const cx = W / 2;
        const cy = H / 2 + 10;
        const out = (mx - cx) * nx + (my - cy) * ny > 0 ? 1 : -1;
        const lx = mx + nx * 14 * out;
        const ly = my + ny * 14 * out + 4;
        return (
          <g key={i}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              pathLength={1}
              stroke="var(--color-cs2-ink-2)"
              strokeWidth="1.6"
              markerEnd="url(#cf-wr-arrow)"
              className={animate ? "cf-wr-draw" : undefined}
            />
            <text x={lx} y={ly} textAnchor="middle" fontSize="12" fontWeight="700" className="fill-cs2-ink font-mono">
              {wrappedFmt.amount(f.amountInr)}
            </text>
          </g>
        );
      })}
      {ordered.map((m) => {
        const p = pos[m.userId];
        const color = memberColor(m, members);
        return (
          <g key={m.userId}>
            <circle cx={p.x} cy={p.y} r={R} fill="var(--color-cs2-paper)" stroke={color} strokeWidth={m.isSelf ? 3 : 2} />
            <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={color}>
              {truncate(memberLabel(m), 7)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

// ── agreement matrix ────────────────────────────────────────────────────────────────────────

export function AgreementMatrix({
  members,
  pairs,
  thinLabel,
}: {
  members: MemberRef[];
  pairs: { a: string; b: string; sameResultRate: number | null; sameExactRate: number | null }[];
  thinLabel: string;
}) {
  const find = (a: string, b: string) => pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `72px repeat(${members.length}, minmax(0, 1fr))` }}>
      <span />
      {members.map((m) => (
        <span key={`h${m.userId}`} className="truncate text-center text-[11px] font-bold" style={{ color: memberColor(m, members) }}>
          {memberLabel(m)}
        </span>
      ))}
      {members.map((row) => (
        <MatrixRow key={row.userId} row={row} members={members} find={find} thinLabel={thinLabel} />
      ))}
    </div>
  );
}

function MatrixRow({
  row,
  members,
  find,
  thinLabel,
}: {
  row: MemberRef;
  members: MemberRef[];
  find: (a: string, b: string) => { sameResultRate: number | null; sameExactRate: number | null } | undefined;
  thinLabel: string;
}) {
  return (
    <>
      <span className="flex items-center truncate text-[11px] font-bold" style={{ color: memberColor(row, members) }}>
        {memberLabel(row)}
      </span>
      {members.map((col) => {
        if (col.userId === row.userId) return <span key={col.userId} className="rounded-[8px] bg-cs2-line-2" aria-hidden="true" />;
        const p = find(row.userId, col.userId);
        const r = p?.sameResultRate ?? null;
        return (
          <span
            key={col.userId}
            className="flex flex-col items-center justify-center rounded-[8px] px-1 py-2"
            style={{
              background:
                r != null ? `color-mix(in srgb, var(--color-away) ${Math.round(8 + r * 50)}%, transparent)` : "var(--color-cs2-line-2)",
            }}
          >
            <span className="font-mono text-[14px] font-bold tabular text-cs2-ink">{r != null ? wrappedFmt.pct(r) : thinLabel}</span>
            {p?.sameExactRate != null ? (
              <span className="font-mono text-[10px] tabular text-cs2-ink-2">{wrappedFmt.pct(p.sameExactRate)}</span>
            ) : null}
          </span>
        );
      })}
    </>
  );
}
