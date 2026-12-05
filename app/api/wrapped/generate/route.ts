import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { buildWrapped } from "@/lib/wrapped";
import {
  loadWrappedInputWithReport,
  resolveGameweekFreeze,
  saveWrappedSnapshots,
} from "@/lib/wrapped-load";

// Ops-only: compute a league's Wrapped once and freeze it as one snapshot row per member.
// Bearer CRON_SECRET only (never a ?secret= query param, which would land in request logs).
// Responses carry counts and the engine audit — never payloads or share tokens.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1"; // co-located with Supabase (ap-south-1)
export const maxDuration = 300;

const bodySchema = z
  .object({
    leagueSlug: z.string().trim().min(1).max(120),
    year: z.number().int().min(2000).max(2100),
    freezeAt: z.string().datetime({ offset: true }).optional(),
    throughGw: z.number().int().min(1).max(60).optional(),
    competitionSlug: z.string().trim().min(1).max(120).optional(),
    clubs: z.record(z.string().min(1).max(120), z.string().trim().min(1).max(120)).optional(),
    dryRun: z.boolean().optional(),
  })
  .strict()
  .refine((body) => (body.freezeAt === undefined) !== (body.throughGw === undefined), {
    message: "freeze_xor_through_gw",
  });

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time Bearer check. Hashing first makes the comparison length-independent. */
function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const body = parsed.data;
  const service = createServiceRoleClient();

  try {
    let freezeAt = body.freezeAt ? new Date(body.freezeAt).toISOString() : null;
    if (body.throughGw !== undefined) {
      const freeze = await resolveGameweekFreeze(service as any, {
        leagueSlug: body.leagueSlug,
        gwNumber: body.throughGw,
        competitionSlug: body.competitionSlug,
      });
      if (!freeze.ok) {
        const status = freeze.code === "not_settled" || freeze.code === "recalculating" ? 409 : 404;
        return NextResponse.json({ error: freeze.code }, { status });
      }
      freezeAt = freeze.freezeAt;
    }
    if (!freezeAt) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

    const { input, unresolvedClubs } = await loadWrappedInputWithReport(service as any, {
      leagueSlug: body.leagueSlug,
      year: body.year,
      freezeAt,
      clubs: body.clubs,
      competitionSlug: body.competitionSlug,
    });
    const result = buildWrapped(input);
    const summary = {
      freezeAt: input.freezeAt,
      counts: {
        members: input.members.length,
        fixtures: input.fixtures.length,
        picks: input.picks.length,
        rounds: input.rounds.length,
        transfers: input.transfers.length,
        payments: input.payments.length,
      },
      unresolvedClubs,
      audit: result.audit,
    };
    if (body.dryRun) return NextResponse.json({ dryRun: true, ...summary });

    const saved = await saveWrappedSnapshots(
      service as any,
      input,
      result,
      new Date().toISOString(),
    );
    return NextResponse.json({ dryRun: false, ...summary, saved });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("wrapped-league: unknown league")) {
      return NextResponse.json({ error: "unknown_league" }, { status: 404 });
    }
    console.error(`wrapped-generate: ${message || "failed"}`);
    return NextResponse.json({ error: "generate_failed" }, { status: 500 });
  }
}
