// Cashford Wrapped — the story component in jsdom: renders, advances (button, key, tap), starts
// from the URL hash, skips null cards, and links each card's share image by token + card key.
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WrappedStory } from "../../components/wrapped/WrappedStory";
import { buildWrapped, snapshotPayload } from "../../lib/wrapped";
import { WRAPPED_INPUT_SAMPLE, blankWrappedPayload } from "../fixtures/wrapped-input";
import { visibleCards, WRAPPED_CARD_KEYS } from "../../lib/wrapped-cards";
import { WRAPPED_COPY } from "../../lib/wrapped-copy";

const RESULT = buildWrapped(WRAPPED_INPUT_SAMPLE);
const payload = snapshotPayload(WRAPPED_INPUT_SAMPLE, RESULT, "user-a", "2026-12-20T00:00:00.000Z")!;
const TOKEN = "share-token-for-asha-0123456789abcdef";

function renderStory(p = payload) {
  return render(<WrappedStory payload={p} shareToken={TOKEN} closeHref="/leagues/sample-league" statsHref="/leagues/sample-league/wrapped/stats" />);
}

const currentCard = () => document.querySelector("[data-card]")?.getAttribute("data-card");

beforeEach(() => window.history.replaceState(null, "", "/leagues/sample-league/wrapped"));
afterEach(() => cleanup());

describe("WrappedStory", () => {
  it("renders the first card with its heading, progress and close link", () => {
    renderStory();
    expect(currentCard()).toBe("opener");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(WRAPPED_COPY.opener.headline("Asha", 2026));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-label", WRAPPED_COPY.progressLabel(1, 12));
    expect(screen.getByRole("link", { name: WRAPPED_COPY.close })).toHaveAttribute("href", "/leagues/sample-league");
    expect(screen.getByRole("button", { name: WRAPPED_COPY.previous })).toBeDisabled();
  });

  it("advances with the next button, the arrow keys and a tap on the right half, and writes the hash", () => {
    renderStory();
    fireEvent.click(screen.getByRole("button", { name: WRAPPED_COPY.next }));
    expect(currentCard()).toBe("bottom-line");
    expect(window.location.hash).toBe("#2");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(currentCard()).toBe("race");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(currentCard()).toBe("bottom-line");
    // jsdom has no layout: the card area's rect is 0-wide, so any tap lands on the "next" half
    fireEvent.click(screen.getByTestId("wrapped-card-area"), { clientX: 10 });
    expect(currentCard()).toBe("race");
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2 }));
  });

  it("starts from the card named in the hash", () => {
    window.history.replaceState(null, "", "/leagues/sample-league/wrapped#5");
    renderStory();
    expect(currentCard()).toBe("signature");
  });

  it("links each card's share image by the viewed member's token and the card key", () => {
    renderStory();
    for (const key of WRAPPED_CARD_KEYS) {
      expect(currentCard()).toBe(key);
      const share = screen.getByTestId("wrapped-share");
      expect(share).toHaveAttribute("href", `/api/wrapped/card/${TOKEN}/${key}`);
      expect(share).toHaveAttribute("aria-label", WRAPPED_COPY.shareLabel(WRAPPED_COPY.titles[key]));
      fireEvent.keyDown(window, { key: "ArrowRight" });
    }
    // the last card links on to the full stats page
    expect(screen.getByRole("link", { name: new RegExp(WRAPPED_COPY.toStats) })).toHaveAttribute("href", "/leagues/sample-league/wrapped/stats");
    expect(screen.getByRole("button", { name: WRAPPED_COPY.next })).toBeDisabled();
  });

  it("skips null cards and never prints null / NaN / undefined on a thin year", () => {
    const thin = blankWrappedPayload(payload);
    const expected = visibleCards(thin);
    renderStory(thin);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-label", WRAPPED_COPY.progressLabel(1, expected.length));
    const seen: string[] = [];
    for (let i = 0; i < expected.length; i++) {
      seen.push(currentCard()!);
      const text = document.querySelector("[data-card]")!.textContent ?? "";
      expect(text).not.toMatch(/\b(null|NaN|undefined|Infinity)\b/);
      expect(text.trim().length).toBeGreaterThan(0);
      fireEvent.keyDown(window, { key: "ArrowRight" });
    }
    expect(seen).toEqual(expected);
    expect(seen).not.toContain("signature");
    expect(seen).not.toContain("bot");
  });

  it("hides the share button when there is no token", () => {
    render(<WrappedStory payload={payload} shareToken={null} closeHref="/" statsHref={null} />);
    expect(screen.queryByTestId("wrapped-share")).toBeNull();
  });
});
