import { WRAPPED_CARD_KEYS, type WrappedCardKey } from "@/lib/wrapped-cards";
import { loadWrappedSnapshotByToken } from "@/lib/wrapped-load";
import { shareCardModel } from "@/lib/wrapped-share";
import { renderShareCard } from "@/lib/wrapped-share-image";
import { createServiceRoleClient } from "@/lib/supabase/service";

// Public share image for one Wrapped card: GET /api/wrapped/card/<share_token>/<card> → a
// 1080×1920 PNG. No session (the unguessable token is the capability). Card and token shape are
// validated before any database call; anything that is not a renderable card is an empty 404,
// and nothing but the image ever leaves this route.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

const IMAGE_HEADERS = {
  "Cache-Control": "public, max-age=3600, s-maxage=86400",
  "X-Robots-Tag": "noindex",
};

function empty(status: number): Response {
  return new Response(null, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

function isCardKey(value: string): value is WrappedCardKey {
  return (WRAPPED_CARD_KEYS as readonly string[]).includes(value);
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string; card: string }> }) {
  const { token, card } = await params;
  if (typeof card !== "string" || !isCardKey(card)) return empty(404);
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return empty(404);

  let payload;
  try {
    payload = await loadWrappedSnapshotByToken(createServiceRoleClient(), token);
  } catch {
    return empty(500);
  }
  if (!payload) return empty(404);

  const model = shareCardModel(payload, card);
  if (!model) return empty(404);

  try {
    return await renderShareCard(model, IMAGE_HEADERS);
  } catch {
    return empty(500);
  }
}
