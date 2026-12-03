// Cashford Wrapped — share-image RENDERER. Draws a ShareCardModel (lib/wrapped-share.ts) as a
// 1080×1920 portrait PNG with next/og (Satori + resvg). Satori supports a CSS subset: flexbox
// only, every element with more than one child needs display:flex, inline SVG for charts. No copy
// is written here: every visible string arrives in the model (lib/wrapped-share-copy.ts).
//
// Fonts are bundled TTFs in public/fonts (the same pattern as app/b/[id]/opengraph-image.tsx), so
// rendering needs no network. A font that fails to load is skipped, not fatal; with none at all,
// next/og falls back to its built-in Noto Sans.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import {
  SHARE_CANVAS,
  SHARE_CONTENT_WIDTH,
  type ShareCardModel,
  type ShareChart,
  type ShareHero,
  type ShareStat,
  type ShareTone,
} from "@/lib/wrapped-share";

// ── Palette (docs/design "Cashford System" §07 dark + html.dark tokens) ─────────────────────

export const SHARE_PALETTE = {
  bg: "#0B0F14",
  surface: "#131922",
  surface2: "#0F141B",
  border: "#232B36",
  text: "#E6EAF0",
  label: "#CBD5E1",
  muted: "#8B98A9",
  faint: "#475569",
  primary: "#15A66A",
  accent: "#34D399",
  win: "#4ADE80",
  loss: "#F87171",
  gold: "#F2C94C",
} as const;

const P = SHARE_PALETTE;
const SANS = "Hanken Grotesk";
const MONO = "Geist Mono";

const TONE: Record<ShareTone, string> = {
  win: P.win,
  loss: P.loss,
  accent: P.accent,
  gold: P.gold,
  text: P.text,
  muted: P.muted,
};

// ── Fonts ───────────────────────────────────────────────────────────────────────────────────

type FontSpec = { name: string; file: string; weight: 500 | 700 | 800 };

const FONT_FILES: FontSpec[] = [
  { name: SANS, file: "hanken-500.ttf", weight: 500 },
  { name: SANS, file: "hanken-700.ttf", weight: 700 },
  { name: SANS, file: "hanken-800.ttf", weight: 800 },
  { name: MONO, file: "geist-mono-500.ttf", weight: 500 },
  { name: MONO, file: "geist-mono-700.ttf", weight: 700 },
];

type LoadedFont = { name: string; data: ArrayBuffer; weight: 500 | 700 | 800; style: "normal" };

let fontsPromise: Promise<LoadedFont[]> | null = null;

async function loadOne(spec: FontSpec): Promise<LoadedFont | null> {
  try {
    const buf = await readFile(join(process.cwd(), "public/fonts", spec.file));
    return {
      name: spec.name,
      data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
      weight: spec.weight,
      style: "normal",
    };
  } catch {
    return null;
  }
}

/** Bundled fonts, loaded once. Missing files are dropped (non-fatal). */
export function loadShareFonts(): Promise<LoadedFont[]> {
  if (!fontsPromise) {
    fontsPromise = Promise.all(FONT_FILES.map(loadOne)).then((xs) => xs.filter((x): x is LoadedFont => x !== null));
  }
  return fontsPromise;
}

// ── Primitives ──────────────────────────────────────────────────────────────────────────────

function Caption({ children, color = P.muted, size = 26 }: { children: string; color?: string; size?: number }) {
  return (
    <div style={{ display: "flex", fontFamily: SANS, fontWeight: 700, fontSize: size, letterSpacing: 3, textTransform: "uppercase", color }}>
      {children}
    </div>
  );
}

function Panel({ children, gap = 24, padding = 36 }: { children: ReactNode; gap?: number; padding?: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap,
        padding,
        background: P.surface,
        border: `2px solid ${P.border}`,
        borderRadius: 32,
      }}
    >
      {children}
    </div>
  );
}

// ── Hero (the focal element; one kind per card family) ─────────────────────────────────────

function HeroCaption({ text }: { text: string }) {
  return <div style={{ display: "flex", fontFamily: SANS, fontWeight: 500, fontSize: 40, color: P.label, lineHeight: 1.25 }}>{text}</div>;
}

function Hero({ hero }: { hero: ShareHero }) {
  switch (hero.kind) {
    case "figure":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            style={{
              display: "flex",
              fontFamily: hero.font === "mono" ? MONO : SANS,
              fontWeight: hero.font === "mono" ? 700 : 800,
              fontSize: hero.value.size,
              lineHeight: 1,
              letterSpacing: hero.font === "mono" ? -hero.value.size * 0.04 : -2,
              color: TONE[hero.tone],
              whiteSpace: "nowrap",
            }}
          >
            {hero.value.text}
          </div>
          <HeroCaption text={hero.caption} />
        </div>
      );
    case "scoreline": {
      const box = (digit: string) => (
        <div
          style={{
            display: "flex",
            width: 330,
            height: 380,
            alignItems: "center",
            justifyContent: "center",
            background: P.surface,
            border: `2px solid ${P.border}`,
            borderRadius: 40,
            fontFamily: MONO,
            fontWeight: 700,
            fontSize: 300,
            color: P.accent,
            lineHeight: 1,
          }}
        >
          {digit}
        </div>
      );
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 40 }}>
            {box(hero.home)}
            <div style={{ display: "flex", width: 60, height: 14, borderRadius: 7, background: P.faint }} />
            {box(hero.away)}
          </div>
          <HeroCaption text={hero.caption} />
        </div>
      );
    }
    case "versus": {
      const side = (s: { name: string; value: string; tone: ShareTone }, align: "flex-start" | "flex-end") => (
        <div style={{ display: "flex", flexDirection: "column", alignItems: align, gap: 8, flex: 1 }}>
          <Caption color={P.muted} size={28}>{s.name}</Caption>
          <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 220, lineHeight: 1, letterSpacing: -10, color: TONE[s.tone] }}>{s.value}</div>
        </div>
      );
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 24 }}>
            {side(hero.left, "flex-start")}
            <div style={{ display: "flex", width: 4, height: 200, background: P.border, borderRadius: 2, marginBottom: 12 }} />
            {side(hero.right, "flex-end")}
          </div>
          <HeroCaption text={hero.caption} />
        </div>
      );
    }
    case "fixture": {
      const team = (short: string, name: string, align: "flex-start" | "flex-end") => (
        <div style={{ display: "flex", flexDirection: "column", alignItems: align, gap: 8, width: 240 }}>
          <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 84, color: P.text, lineHeight: 1 }}>{short}</div>
          <div style={{ display: "flex", fontFamily: SANS, fontWeight: 500, fontSize: 28, color: P.muted }}>{name}</div>
        </div>
      );
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <Panel padding={44} gap={36}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              {team(hero.homeShort, hero.homeName, "flex-start")}
              <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 150, color: P.accent, lineHeight: 1, letterSpacing: -6 }}>{hero.score}</div>
              {team(hero.awayShort, hero.awayName, "flex-end")}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
              <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 64, color: P.gold, lineHeight: 1 }}>{hero.badge}</div>
              <Caption color={P.gold} size={26}>{hero.badgeLabel}</Caption>
            </div>
          </Panel>
          <HeroCaption text={hero.caption} />
        </div>
      );
    }
    case "teams":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {hero.rows.map((r, i) => (
            <Panel key={i} padding={40} gap={14}>
              <Caption color={TONE[r.tone]} size={26}>{r.label}</Caption>
              <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 24 }}>
                <div style={{ display: "flex", fontFamily: SANS, fontWeight: 800, fontSize: r.name.size, color: P.text, lineHeight: 1.05, whiteSpace: "nowrap" }}>{r.name.text}</div>
                <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 40, color: P.faint, lineHeight: 1.3 }}>{r.short}</div>
              </div>
              <div style={{ display: "flex", fontFamily: MONO, fontWeight: 500, fontSize: 36, color: TONE[r.tone] }}>{r.value}</div>
            </Panel>
          ))}
        </div>
      );
    case "rivals":
      return hero.rivals.length === 2 ? <Triangle hero={hero} /> : <RivalRows hero={hero} />;
    case "titles":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {hero.titles.length === 0 && hero.empty ? (
            <div style={{ display: "flex", fontFamily: SANS, fontWeight: 800, fontSize: 130, color: P.faint, lineHeight: 1, letterSpacing: -3 }}>{hero.empty}</div>
          ) : null}
          {hero.titles.map((t, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 32 }}>
              <div style={{ display: "flex", width: 20, height: 112, borderRadius: 10, background: i === 0 ? P.gold : P.primary }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", fontFamily: SANS, fontWeight: 800, fontSize: 76, color: P.text, lineHeight: 1, letterSpacing: -2 }}>{t.name}</div>
                <div style={{ display: "flex", fontFamily: SANS, fontWeight: 500, fontSize: 34, color: P.muted }}>{t.detail}</div>
              </div>
            </div>
          ))}
          <HeroCaption text={hero.caption} />
        </div>
      );
  }
}

type RivalsHero = Extract<ShareHero, { kind: "rivals" }>;

function initial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "";
}

function Node({ name, me, x, y }: { name: string; me: boolean; x: number; y: number }) {
  const d = me ? 168 : 144;
  return (
    <div style={{ display: "flex", position: "absolute", left: x - 160, top: me ? y - d / 2 - 54 : y - d / 2, width: 320, flexDirection: me ? "column-reverse" : "column", alignItems: "center", gap: 12 }}>
      <div
        style={{
          display: "flex",
          width: d,
          height: d,
          borderRadius: d / 2,
          alignItems: "center",
          justifyContent: "center",
          background: me ? P.primary : P.surface,
          border: `4px solid ${me ? P.accent : P.border}`,
          fontFamily: SANS,
          fontWeight: 800,
          fontSize: d * 0.46,
          color: me ? P.bg : P.text,
        }}
      >
        {initial(name)}
      </div>
      <div style={{ display: "flex", fontFamily: SANS, fontWeight: 700, fontSize: 34, color: me ? P.text : P.label }}>{name}</div>
    </div>
  );
}

function EdgeLabel({ text, color, x, y, size = 46 }: { text: string; color: string; x: number; y: number; size?: number }) {
  return (
    <div style={{ display: "flex", position: "absolute", left: x - 180, top: y - 40, width: 360, justifyContent: "center" }}>
      <div
        style={{
          display: "flex",
          padding: "12px 26px",
          borderRadius: 999,
          background: P.bg,
          border: `2px solid ${P.border}`,
          fontFamily: MONO,
          fontWeight: 700,
          fontSize: size,
          color,
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
    </div>
  );
}

function Triangle({ hero }: { hero: RivalsHero }) {
  const W = SHARE_CONTENT_WIDTH;
  const H = 660;
  const top = { x: W / 2, y: 150 };
  const left = { x: 160, y: 500 };
  const right = { x: W - 160, y: 500 };
  const [a, b] = hero.rivals;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", position: "relative", width: W, height: H }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }}>
          <line x1={top.x} y1={top.y} x2={left.x} y2={left.y} stroke={TONE[a.tone]} strokeWidth={6} strokeOpacity={0.55} />
          <line x1={top.x} y1={top.y} x2={right.x} y2={right.y} stroke={TONE[b.tone]} strokeWidth={6} strokeOpacity={0.55} />
          <line x1={left.x} y1={left.y} x2={right.x} y2={right.y} stroke={P.border} strokeWidth={4} strokeDasharray="14 12" />
        </svg>
        <EdgeLabel text={a.money} color={TONE[a.tone]} x={(top.x + left.x) / 2 - 20} y={(top.y + left.y) / 2} />
        <EdgeLabel text={b.money} color={TONE[b.tone]} x={(top.x + right.x) / 2 + 20} y={(top.y + right.y) / 2} />
        {hero.between ? <EdgeLabel text={hero.between} color={P.muted} x={W / 2} y={left.y} size={30} /> : null}
        <Node name={hero.me} me x={top.x} y={top.y} />
        <Node name={a.name} me={false} x={left.x} y={left.y} />
        <Node name={b.name} me={false} x={right.x} y={right.y} />
      </div>
      <HeroCaption text={hero.caption} />
    </div>
  );
}

function RivalRows({ hero }: { hero: RivalsHero }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {hero.rivals.map((r, i) => (
        <Panel key={i} padding={36}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", fontFamily: SANS, fontWeight: 800, fontSize: 56, color: P.text }}>{r.name}</div>
            <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 60, color: TONE[r.tone] }}>{r.money}</div>
          </div>
        </Panel>
      ))}
      <HeroCaption text={hero.caption} />
    </div>
  );
}

// ── Stats, lines ────────────────────────────────────────────────────────────────────────────

function Stats({ stats }: { stats: ShareStat[] }) {
  if (!stats.length) return null;
  const valueSize = stats.length === 1 ? 72 : stats.length === 2 ? 60 : 48;
  return (
    <div style={{ display: "flex", gap: 20 }}>
      {stats.map((s, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            gap: 14,
            justifyContent: "space-between",
            padding: "30px 30px",
            background: P.surface,
            border: `2px solid ${P.border}`,
            borderRadius: 28,
          }}
        >
          <div style={{ display: "flex", fontFamily: SANS, fontWeight: 700, fontSize: 22, letterSpacing: 2, textTransform: "uppercase", color: P.muted, lineHeight: 1.2 }}>{s.label}</div>
          <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: valueSize, color: TONE[s.tone], lineHeight: 1, whiteSpace: "nowrap" }}>{s.value}</div>
        </div>
      ))}
    </div>
  );
}

function Lines({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {lines.map((l, i) => (
        <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 20 }}>
          <div style={{ display: "flex", width: 10, height: 10, borderRadius: 5, background: P.primary, marginTop: 17 }} />
          <div style={{ display: "flex", flex: 1, fontFamily: SANS, fontWeight: 500, fontSize: 34, color: P.label, lineHeight: 1.3 }}>{l}</div>
        </div>
      ))}
    </div>
  );
}

// ── Charts ──────────────────────────────────────────────────────────────────────────────────

function Chart({ chart, compact }: { chart: ShareChart; compact: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Caption size={22}>{chart.caption}</Caption>
      <ChartBody chart={chart} compact={compact} />
    </div>
  );
}

function ChartBody({ chart, compact }: { chart: ShareChart; compact: boolean }) {
  switch (chart.kind) {
    case "bars":
      return <Bars chart={chart} compact={compact} />;
    case "lines":
      return <LinesChart chart={chart} />;
    case "compare":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {chart.rows.map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 24 }}>
              <div style={{ display: "flex", width: 240, fontFamily: SANS, fontWeight: r.highlight ? 800 : 500, fontSize: 30, color: r.highlight ? P.text : P.muted }}>{r.name}</div>
              <div style={{ display: "flex", flex: 1, height: 30, borderRadius: 15, background: P.surface }}>
                <div
                  style={{
                    display: "flex",
                    width: `${Math.max(2, Math.round(r.ratio * 100))}%`,
                    height: 30,
                    borderRadius: 15,
                    background: r.tone === "muted" ? P.faint : r.highlight ? TONE[r.tone] : r.tone === "accent" ? P.faint : TONE[r.tone],
                    opacity: r.highlight || r.tone === "muted" || r.tone === "accent" ? 1 : 0.55,
                  }}
                />
              </div>
              <div style={{ display: "flex", width: 130, justifyContent: "flex-end", fontFamily: MONO, fontWeight: 700, fontSize: 34, color: r.highlight ? TONE[r.tone] : P.label }}>{r.display}</div>
            </div>
          ))}
        </div>
      );
    case "timeline": {
      const W = SHARE_CONTENT_WIDTH;
      const x = Math.round((chart.minute / chart.max) * W);
      const ticks = [0, 45, 90].filter((t) => t <= chart.max);
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", position: "relative", width: W, height: 120 }}>
            <div style={{ display: "flex", position: "absolute", left: 0, top: 70, width: W, height: 12, borderRadius: 6, background: P.surface }} />
            <div style={{ display: "flex", position: "absolute", left: 0, top: 70, width: x, height: 12, borderRadius: 6, background: P.faint }} />
            <div style={{ display: "flex", position: "absolute", left: Math.round((90 / chart.max) * W) - 2, top: 58, width: 4, height: 36, background: P.muted }} />
            <div style={{ display: "flex", position: "absolute", left: x - 22, top: 54, width: 44, height: 44, borderRadius: 22, background: P.loss, border: `6px solid ${P.bg}` }} />
            <div style={{ display: "flex", position: "absolute", left: Math.min(Math.max(x - 80, 0), W - 160), top: 0, width: 160, justifyContent: "center", fontFamily: MONO, fontWeight: 700, fontSize: 40, color: P.loss }}>{chart.label}</div>
          </div>
          <div style={{ display: "flex", position: "relative", width: W, height: 34 }}>
            {ticks.map((t) => (
              <div key={t} style={{ display: "flex", position: "absolute", left: Math.min(Math.round((t / chart.max) * W), W - 60), top: 0, fontFamily: MONO, fontWeight: 500, fontSize: 26, color: P.muted }}>
                {`${t}'`}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case "table":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 0, background: P.surface, border: `2px solid ${P.border}`, borderRadius: 28, padding: "12px 0" }}>
          <div style={{ display: "flex", padding: "14px 36px", fontFamily: SANS, fontWeight: 700, fontSize: 22, letterSpacing: 2, textTransform: "uppercase", color: P.muted }}>
            <div style={{ display: "flex", width: 70 }} />
            <div style={{ display: "flex", flex: 1 }}>{chart.head[0]}</div>
            <div style={{ display: "flex", width: 260, justifyContent: "flex-end" }}>{chart.head[1]}</div>
            <div style={{ display: "flex", width: 120, justifyContent: "flex-end" }}>{chart.head[2]}</div>
          </div>
          {chart.rows.map((r, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                padding: "22px 36px",
                borderTop: `2px solid ${P.border}`,
                background: r.highlight ? "rgba(21,166,106,0.14)" : "transparent",
              }}
            >
              <div style={{ display: "flex", width: 70, fontFamily: MONO, fontWeight: 700, fontSize: 40, color: r.highlight ? P.accent : P.muted }}>{r.rank}</div>
              <div style={{ display: "flex", flex: 1, fontFamily: SANS, fontWeight: r.highlight ? 800 : 700, fontSize: 42, color: P.text }}>{r.name}</div>
              <div style={{ display: "flex", width: 260, justifyContent: "flex-end", fontFamily: MONO, fontWeight: 700, fontSize: 40, color: TONE[r.moneyTone], whiteSpace: "nowrap" }}>{r.money}</div>
              <div style={{ display: "flex", width: 120, justifyContent: "flex-end", fontFamily: MONO, fontWeight: 500, fontSize: 40, color: P.label }}>{r.points}</div>
            </div>
          ))}
        </div>
      );
  }
}

function Bars({ chart, compact }: { chart: Extract<ShareChart, { kind: "bars" }>; compact: boolean }) {
  const n = Math.max(1, chart.bars.length);
  const H = compact ? 170 : 300;
  const gap = n > 12 ? 8 : 18;
  const showValues = n <= 8;
  const maxAbs = Math.max(...chart.bars.map((b) => Math.abs(b.value)), 1e-9);
  const colour = (b: Extract<ShareChart, { kind: "bars" }>["bars"][number]) => {
    if (chart.signed) return b.value >= 0 ? P.win : P.loss;
    return b.highlight ? P.accent : P.faint;
  };
  const labelFont = { fontFamily: MONO, fontWeight: 500, fontSize: 24, color: P.muted } as const;
  if (chart.signed) {
    const half = H / 2;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap, alignItems: "stretch" }}>
          {chart.bars.map((b, i) => {
            const h = Math.max(4, Math.round((Math.abs(b.value) / maxAbs) * (half - 34)));
            const opacity = b.highlight ? 1 : 0.6;
            return (
              <div key={i} style={{ display: "flex", flexDirection: "column", flex: 1, alignItems: "center" }}>
                <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", height: half, width: "100%" }}>
                  {b.value > 0 && showValues ? <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 21, color: P.win, marginBottom: 6, whiteSpace: "nowrap" }}>{b.display}</div> : null}
                  {b.value > 0 ? <div style={{ display: "flex", width: "100%", height: h, background: colour(b), opacity, borderRadius: "10px 10px 0 0" }} /> : null}
                </div>
                <div style={{ display: "flex", width: "100%", height: 3, background: P.border }} />
                <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-start", alignItems: "center", height: half, width: "100%" }}>
                  {b.value < 0 ? <div style={{ display: "flex", width: "100%", height: h, background: colour(b), opacity, borderRadius: "0 0 10px 10px" }} /> : null}
                  {b.value < 0 && showValues ? <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 21, color: P.loss, marginTop: 6, whiteSpace: "nowrap" }}>{b.display}</div> : null}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", gap }}>
          {chart.bars.map((b, i) => (
            <div key={i} style={{ display: "flex", flex: 1, justifyContent: "center", ...labelFont, color: b.highlight ? P.label : P.muted }}>{b.label}</div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap, alignItems: "flex-end", height: H }}>
        {chart.bars.map((b, i) => {
          const h = Math.max(4, Math.round((Math.abs(b.value) / maxAbs) * (H - (showValues ? 40 : 4))));
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", flex: 1, alignItems: "center", justifyContent: "flex-end", height: H }}>
              {showValues ? (
                <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 24, color: b.highlight ? P.accent : P.muted, marginBottom: 8 }}>{b.display}</div>
              ) : null}
              <div style={{ display: "flex", width: "100%", height: h, background: colour(b), borderRadius: n > 12 ? 6 : 10 }} />
            </div>
          );
        })}
      </div>
      {chart.ticks ? (
        <div style={{ display: "flex" }}>
          {chart.ticks.map((t, i) => (
            <div key={i} style={{ display: "flex", flex: 1, ...labelFont }}>{t}</div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", gap }}>
          {chart.bars.map((b, i) => (
            <div key={i} style={{ display: "flex", flex: 1, justifyContent: "center", ...labelFont, color: b.highlight ? P.label : P.muted }}>{b.label}</div>
          ))}
        </div>
      )}
    </div>
  );
}

const OTHER_LINE = [P.muted, P.faint, "#64748B", "#334155"];

function LinesChart({ chart }: { chart: Extract<ShareChart, { kind: "lines" }> }) {
  const W = SHARE_CONTENT_WIDTH;
  const H = 320;
  const pad = 10;
  const span = chart.max - chart.min || 1;
  const y = (v: number) => pad + (1 - (v - chart.min) / span) * (H - pad * 2);
  let other = 0;
  const coloured = chart.series.map((s) => ({ ...s, colour: s.highlight ? P.accent : OTHER_LINE[other++ % OTHER_LINE.length] }));
  const pts = (values: number[]) =>
    values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * (W - pad * 2) + pad).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const legend = [...coloured].sort((a, b) => Number(b.highlight) - Number(a.highlight));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <line x1={0} y1={y(0)} x2={W} y2={y(0)} stroke={P.border} strokeWidth={3} strokeDasharray="10 10" />
        {coloured.map((s, i) => (
          <polyline
            key={i}
            points={pts(s.values)}
            fill="none"
            stroke={s.colour}
            strokeWidth={s.highlight ? 8 : 4}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </svg>
      <div style={{ display: "flex", gap: 20 }}>
        {legend.map((s, i) => (
          <div key={i} style={{ display: "flex", flex: 1, flexDirection: "column", gap: 6, padding: "18px 22px", background: P.surface, borderRadius: 20, border: `2px solid ${s.highlight ? P.primary : P.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ display: "flex", width: 22, height: 8, borderRadius: 4, background: s.colour }} />
              <div style={{ display: "flex", fontFamily: SANS, fontWeight: 700, fontSize: 26, color: s.highlight ? P.text : P.label }}>{s.name}</div>
            </div>
            <div style={{ display: "flex", fontFamily: MONO, fontWeight: 700, fontSize: 34, color: TONE[s.tone], whiteSpace: "nowrap" }}>{s.final}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Card ────────────────────────────────────────────────────────────────────────────────────

export function ShareCardView({ model }: { model: ShareCardModel }) {
  const compact = model.charts.length > 1;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: SHARE_CANVAS.width,
        height: SHARE_CANVAS.height,
        background: P.bg,
        backgroundImage: `radial-gradient(circle at 100% 0%, rgba(21,166,106,0.20) 0%, rgba(21,166,106,0) 46%)`,
        padding: `88px ${SHARE_CANVAS.padX}px 72px`,
        color: P.text,
        fontFamily: SANS,
      }}
    >
      {/* Header: wordmark + index, league */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", width: 26, height: 26, borderRadius: 8, background: P.primary }} />
            <div style={{ display: "flex", fontFamily: SANS, fontWeight: 800, fontSize: 32, letterSpacing: 1, color: P.text }}>{model.wordmark}</div>
          </div>
          <div style={{ display: "flex", fontFamily: MONO, fontWeight: 500, fontSize: 28, color: P.muted }}>{model.index}</div>
        </div>
        <div style={{ display: "flex", fontFamily: SANS, fontWeight: 500, fontSize: 30, color: P.muted, whiteSpace: "nowrap" }}>{model.league}</div>
      </div>

      <div style={{ display: "flex", flex: 2, minHeight: 64 }} />

      {/* Kicker + member */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ display: "flex", width: 48, height: 6, borderRadius: 3, background: P.primary }} />
          <Caption color={P.accent} size={30}>{model.kicker}</Caption>
        </div>
        <div style={{ display: "flex", fontFamily: SANS, fontWeight: 800, fontSize: 64, color: P.text, letterSpacing: -1, lineHeight: 1.1 }}>{model.member}</div>
      </div>

      {/* Focal */}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 56 }}>
        <Hero hero={model.hero} />
      </div>

      {/* Supporting */}
      <div style={{ display: "flex", flexDirection: "column", gap: 44, marginTop: 56 }}>
        <Stats stats={model.stats} />
        <Lines lines={model.lines} />
        {model.charts.map((c, i) => (
          <Chart key={i} chart={c} compact={compact} />
        ))}
      </div>

      <div style={{ display: "flex", flex: 3, minHeight: 56 }} />

      {/* Footer */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 28, borderTop: `2px solid ${P.border}` }}>
        <div style={{ display: "flex", fontFamily: MONO, fontWeight: 500, fontSize: 26, color: P.muted }}>{model.footer}</div>
        <div style={{ display: "flex", gap: 10 }}>
          <div style={{ display: "flex", width: 14, height: 14, borderRadius: 7, background: P.primary }} />
          <div style={{ display: "flex", width: 14, height: 14, borderRadius: 7, background: P.faint }} />
          <div style={{ display: "flex", width: 14, height: 14, borderRadius: 7, background: P.faint }} />
        </div>
      </div>
    </div>
  );
}

/** Render a model to a 1080×1920 PNG response. `headers` are passed through to the response. */
export async function renderShareCard(model: ShareCardModel, headers?: Record<string, string>): Promise<ImageResponse> {
  const fonts = await loadShareFonts();
  return new ImageResponse(<ShareCardView model={model} />, {
    width: SHARE_CANVAS.width,
    height: SHARE_CANVAS.height,
    ...(fonts.length ? { fonts } : {}),
    ...(headers ? { headers } : {}),
  });
}
