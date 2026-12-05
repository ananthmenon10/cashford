// Sample payloads for the Wrapped share-image tests (model, route, preview render).
import { buildWrapped, snapshotPayload } from "@/lib/wrapped";
import type { WrappedSnapshotPayload } from "@/lib/wrapped-view";
import { WRAPPED_INPUT_SAMPLE, WRAPPED_MEMBERS } from "../fixtures/wrapped-input";

export const SHARE_GENERATED_AT = "2026-12-20T00:00:00.000Z";

let cache: Record<string, WrappedSnapshotPayload> | null = null;

/** One frozen payload per sample member (Asha, Bharat, Chitra — Chitra skipped rounds). */
export function samplePayloads(): Record<string, WrappedSnapshotPayload> {
  if (!cache) {
    const result = buildWrapped(WRAPPED_INPUT_SAMPLE);
    cache = Object.fromEntries(
      WRAPPED_MEMBERS.map((m) => [m.userId, snapshotPayload(WRAPPED_INPUT_SAMPLE, result, m.userId, SHARE_GENERATED_AT)!]),
    );
  }
  return JSON.parse(JSON.stringify(cache)) as Record<string, WrappedSnapshotPayload>;
}

/** A payload with most optional stats nulled — the thin-sample member. */
export function sparsePayload(userId = "user-c"): WrappedSnapshotPayload {
  const p = samplePayloads()[userId];
  const person = p.person;
  person.arc.bestMonth = null;
  person.arc.worstMonth = null;
  person.arc.peak = null;
  person.dna.goalOptimism = null;
  person.dna.drawCourage = null;
  person.odds.botTest = null;
  person.odds.bestUpset = null;
  person.teams.blindFaith = null;
  person.teams.clubBias = null;
  person.teams.worstRead = null;
  person.drama.latestHeartbreak = null;
  person.habits.deadline = null;
  person.totals.year.exactRate = null;
  person.totals.year.pointsPerPick = null;
  p.room.agreement = p.room.agreement.map((a) => ({ ...a, sameResultRate: null, sameExactRate: null }));
  p.room.botTest = null;
  for (const key of ["oracle", "maverick", "banker", "lastMinute", "heartbreaker", "botBeater"] as const) p.room.awards[key] = null;
  return p;
}

/** A payload where every card's essential stat is null. */
export function emptyPayload(userId = "user-a"): WrappedSnapshotPayload {
  const p = sparsePayload(userId);
  p.person.headline.picks = 0;
  p.person.money.roundsEntered = 0;
  p.room.race.steps = [];
  p.person.totals.year.resultRate = null;
  p.person.dna.mostCalled = null;
  p.person.teams.bestRead = null;
  p.person.drama.rightAtHalfTime = null;
  p.room.members = p.room.members.filter((m) => m.userId === userId);
  p.person.habits.bodyClock = null;
  p.room.luckVsSkill = [];
  return p;
}
